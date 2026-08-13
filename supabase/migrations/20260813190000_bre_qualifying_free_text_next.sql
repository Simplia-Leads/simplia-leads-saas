-- Una pregunta abierta también puede encadenar con la siguiente.
--
-- En 20260813130000 la continuación vivía solo en `qualifying_options`, así que
-- un nodo `free_text` (que por definición no tiene opciones) era forzosamente
-- una hoja: se podía preguntar "¿qué necesitas?" y guardar la respuesta, pero no
-- seguir preguntando después. Se detectó al escribir el dominio
-- (src/domain/bre/qualifyingTree.ts), no en producción.
--
-- La continuación de un nodo con opciones sigue viviendo en cada opción, que es
-- donde tiene sentido: depende de QUÉ respondió el usuario. En un nodo abierto
-- no hay tal bifurcación, así que la continuación es del nodo.

alter table bre.qualifying_questions
    add column if not exists next_question_id uuid references bre.qualifying_questions(id) on delete set null;

alter table bre.qualifying_questions drop constraint if exists qualifying_questions_next_only_free_text;
alter table bre.qualifying_questions add constraint qualifying_questions_next_only_free_text
    check (next_question_id is null or answer_kind = 'free_text');

alter table bre.qualifying_questions drop constraint if exists qualifying_questions_no_self_loop;
alter table bre.qualifying_questions add constraint qualifying_questions_no_self_loop
    check (next_question_id is null or next_question_id <> id);

-- Misma protección que en las opciones: un CHECK no puede mirar otra fila, y
-- encadenar con la pregunta de otro negocio es el único error de este modelo que
-- filtraría datos entre inquilinos.
create or replace function bre.assert_qualifying_question_tenant()
returns trigger
language plpgsql
security definer
set search_path = bre, public
as $$
declare
    target_project uuid;
begin
    if new.next_question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.next_question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La pregunta % encadena con una pregunta de otro proyecto.', new.node_key
                using errcode = '23514';
        end if;
    end if;
    return new;
end $$;

drop trigger if exists bre_qualifying_questions_tenant on bre.qualifying_questions;
create trigger bre_qualifying_questions_tenant
before insert or update on bre.qualifying_questions
for each row execute function bre.assert_qualifying_question_tenant();
