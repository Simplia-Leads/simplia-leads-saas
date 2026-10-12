-- Local rollout preparation. Existing ambiguous leaves are intentionally kept
-- as end_branch, which the runtime interprets as handoff, never as billable SQL.
alter table bre.qualifying_options
    drop constraint if exists qualifying_options_outcome_check;
alter table bre.qualifying_options
    add constraint qualifying_options_outcome_check
    check (outcome in ('continue', 'qualify', 'handoff', 'disqualify', 'end_branch'));

alter table bre.qualifying_questions
    add column if not exists completion_outcome text,
    add column if not exists fallback_outcome text,
    add column if not exists fallback_question_id uuid references bre.qualifying_questions(id) on delete set null;

alter table bre.qualifying_questions
    add constraint qualifying_questions_completion_outcome_check
    check (completion_outcome is null or completion_outcome in ('qualify', 'handoff', 'disqualify')),
    add constraint qualifying_questions_fallback_outcome_check
    check (fallback_outcome is null or fallback_outcome in ('continue', 'qualify', 'handoff', 'disqualify')),
    add constraint qualifying_questions_fallback_destination_check
    check (
        (fallback_outcome is null and fallback_question_id is null)
        or (fallback_outcome = 'continue' and fallback_question_id is not null)
        or (fallback_outcome in ('qualify', 'handoff', 'disqualify') and fallback_question_id is null)
    ),
    add constraint qualifying_questions_fallback_no_self_loop
    check (fallback_question_id is null or fallback_question_id <> id);

-- Historic free-text leaves and optional questions must remain safe until a
-- business reviews their actual commercial outcome.
update bre.qualifying_questions
set completion_outcome = 'handoff'
where answer_kind = 'free_text' and next_question_id is null and completion_outcome is null;

update bre.qualifying_questions
set fallback_outcome = 'handoff'
where is_required = false and fallback_outcome is null;

create or replace function bre.assert_qualifying_question_tenant()
returns trigger language plpgsql security definer set search_path = bre, public as $$
declare target_project uuid;
begin
    if new.next_question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.next_question_id;
        if target_project is distinct from new.project_id then
            raise exception 'La pregunta apunta a otro proyecto.' using errcode = '23514';
        end if;
    end if;
    if new.fallback_question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.fallback_question_id;
        if target_project is distinct from new.project_id then
            raise exception 'La salida sin respuesta apunta a otro proyecto.' using errcode = '23514';
        end if;
    end if;
    return new;
end $$;

drop trigger if exists bre_qualifying_questions_tenant on bre.qualifying_questions;
create trigger bre_qualifying_questions_tenant
before insert or update on bre.qualifying_questions
for each row execute function bre.assert_qualifying_question_tenant();

alter table bre.prompt_versions
    add column if not exists qualifying_tree_snapshot jsonb,
    add column if not exists lead_fields_snapshot jsonb;

comment on column bre.prompt_versions.qualifying_tree_snapshot is
    'Árbol inmutable del candidato al crearlo; una solicitud conserva esta versión aunque se edite el borrador.';

comment on column bre.prompt_versions.lead_fields_snapshot is
    'Configuración de datos del lead al crear la versión; no se recalcula de tablas mutables durante una solicitud.';
