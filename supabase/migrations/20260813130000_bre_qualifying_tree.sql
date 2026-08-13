-- Preguntas filtro como ÁRBOL condicional, opcional y para AMBOS objetivos.
--
-- Situación previa: los dos objetivos estaban desalineados. `meetings` forzaba
-- dos filtros de calificación (`product_or_need`, `qualification_filters` en
-- onboarding-bre-api) sin ninguna forma de desactivarlos, y `appointments` no
-- tenía preguntas de calificación en absoluto — se agendaba una cita sin saber
-- para qué. Tampoco había manera de encadenar preguntas.
--
-- Este árbol lo unifica: el negocio decide SI quiere preguntas filtro (sí/no) y,
-- si dice que sí, arma un árbol donde cada opción de respuesta puede llevar a
-- otra pregunta, terminar la rama o descalificar. Las respuestas pueden capturar
-- variables que el prompt ya declara — sobre todo `producto_interes`, que acaba
-- en el atributo `producto` de Chatwoot y en `scheduled_appointments.product`.
--
-- `bre.filter_rules` y su `filters_block` NO se tocan: siguen mandando los gates
-- operativos (sede, datos obligatorios, disponibilidad, aviso legal).

create table if not exists bre.qualifying_config (
    project_id uuid primary key references bre.projects(id) on delete cascade,
    enabled boolean not null default false,
    -- Techo de preguntas por conversación: sin él, un árbol de 5 niveles
    -- convierte al bot en un interrogatorio antes de dejar agendar.
    max_questions_per_conversation smallint not null default 3
        check (max_questions_per_conversation between 1 and 5),
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists bre.qualifying_questions (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    -- Slug estable: si cambia el texto de la pregunta, el diff de publicación
    -- muestra la edición y no un renombrado.
    node_key text not null check (node_key ~ '^[a-z0-9_]{2,40}$'),
    question text not null check (char_length(trim(question)) between 5 and 300),
    help_text text check (help_text is null or char_length(help_text) <= 300),
    is_root boolean not null default false,
    is_required boolean not null default false,
    answer_kind text not null default 'single_choice'
        check (answer_kind in ('single_choice', 'multi_choice', 'free_text')),
    -- Solo para `free_text`: la respuesta literal del usuario se guarda aquí.
    -- En las preguntas de opciones la captura vive en cada opción, porque el
    -- valor canónico depende de cuál se eligió.
    capture_variable text check (capture_variable is null or capture_variable in (
        'producto_interes', 'necesidad_principal', 'volumen_o_frecuencia',
        'rango_inversion', 'lead_clasificacion'
    )),
    display_order integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (project_id, node_key),
    constraint qualifying_questions_capture_only_free_text
        check (capture_variable is null or answer_kind = 'free_text')
);

-- Una sola raíz por proyecto.
create unique index if not exists qualifying_single_root_idx
    on bre.qualifying_questions(project_id) where is_root;

create index if not exists qualifying_questions_project_idx
    on bre.qualifying_questions(project_id, display_order);

create table if not exists bre.qualifying_options (
    id uuid primary key default gen_random_uuid(),
    project_id uuid not null references bre.projects(id) on delete cascade,
    question_id uuid not null references bre.qualifying_questions(id) on delete cascade,
    option_key text not null check (option_key ~ '^[a-z0-9_]{1,40}$'),
    label text not null check (char_length(trim(label)) between 1 and 120),
    display_order integer not null default 0,
    next_question_id uuid references bre.qualifying_questions(id) on delete set null,
    outcome text not null default 'continue'
        check (outcome in ('continue', 'end_branch', 'disqualify')),
    -- Lista blanca deliberada: el árbol solo puede escribir en variables que el
    -- prompt YA declara (ver meetingVariables en onboarding-bre-api). Nombres
    -- arbitrarios obligarían al compilador y a n8n a tratar claves desconocidas.
    capture_variable text check (capture_variable is null or capture_variable in (
        'producto_interes', 'necesidad_principal', 'volumen_o_frecuencia',
        'rango_inversion', 'lead_clasificacion'
    )),
    capture_value text check (capture_value is null or char_length(trim(capture_value)) <= 120),
    catalog_item_id uuid references bre.catalog_items(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (question_id, option_key),
    constraint qualifying_options_no_self_loop
        check (next_question_id is null or next_question_id <> question_id),
    -- "continue" sin destino sería un callejón sin salida silencioso.
    constraint qualifying_options_continue_needs_next
        check (outcome <> 'continue' or next_question_id is not null),
    -- Capturar exige un valor canónico: el literal, o la ficha del catálogo de
    -- la que se toma el nombre.
    constraint qualifying_options_capture_needs_value
        check (capture_variable is null or capture_value is not null or catalog_item_id is not null)
);

create index if not exists qualifying_options_question_idx
    on bre.qualifying_options(question_id, display_order);
create index if not exists qualifying_options_next_idx
    on bre.qualifying_options(next_question_id);

-- ---------------------------------------------------------------------------
-- Aristas entre inquilinos: lo único que un CHECK no puede expresar
-- ---------------------------------------------------------------------------
-- Un CHECK no puede mirar otra fila, así que sin esto una opción podría apuntar
-- a una pregunta o a una ficha de catálogo de OTRO negocio. Es el único error de
-- este modelo que filtraría datos entre inquilinos.
create or replace function bre.assert_qualifying_option_tenant()
returns trigger
language plpgsql
security definer
set search_path = bre, public
as $$
declare
    target_project uuid;
begin
    if new.question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % apunta a una pregunta de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    if new.next_question_id is not null then
        select project_id into target_project from bre.qualifying_questions where id = new.next_question_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % encadena con una pregunta de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    if new.catalog_item_id is not null then
        select project_id into target_project from bre.catalog_items where id = new.catalog_item_id;
        if target_project is null or target_project <> new.project_id then
            raise exception 'La opción % referencia una ficha de catálogo de otro proyecto.', new.option_key
                using errcode = '23514';
        end if;
    end if;

    return new;
end $$;

drop trigger if exists bre_qualifying_options_tenant on bre.qualifying_options;
create trigger bre_qualifying_options_tenant
before insert or update on bre.qualifying_options
for each row execute function bre.assert_qualifying_option_tenant();

-- Ciclos, huérfanos y profundidad se validan en TypeScript sobre el payload
-- completo (src/domain/bre/qualifyingTree.ts y su espejo en _shared), no aquí:
-- un trigger recursivo no ve el árbol entero a media transacción y dispararía
-- una vez por fila. El guardado es delete-then-insert, igual que save_locations.

drop trigger if exists bre_qualifying_config_updated_at on bre.qualifying_config;
create trigger bre_qualifying_config_updated_at before update on bre.qualifying_config
for each row execute function bre.set_updated_at();

drop trigger if exists bre_qualifying_questions_updated_at on bre.qualifying_questions;
create trigger bre_qualifying_questions_updated_at before update on bre.qualifying_questions
for each row execute function bre.set_updated_at();

drop trigger if exists bre_qualifying_options_updated_at on bre.qualifying_options;
create trigger bre_qualifying_options_updated_at before update on bre.qualifying_options
for each row execute function bre.set_updated_at();

alter table bre.qualifying_config enable row level security;
alter table bre.qualifying_questions enable row level security;
alter table bre.qualifying_options enable row level security;

revoke all on bre.qualifying_config from public, anon, authenticated;
revoke all on bre.qualifying_questions from public, anon, authenticated;
revoke all on bre.qualifying_options from public, anon, authenticated;

grant all on bre.qualifying_config to service_role;
grant all on bre.qualifying_questions to service_role;
grant all on bre.qualifying_options to service_role;

-- ---------------------------------------------------------------------------
-- Backfill: que NADIE cambie de comportamiento al aplicar esta migración
-- ---------------------------------------------------------------------------
-- `appointments` nunca tuvo preguntas de calificación -> queda desactivado.
insert into bre.qualifying_config (project_id, enabled)
select oo.project_id, false
from bre.operational_objectives oo
where oo.objective = 'appointments'
on conflict (project_id) do nothing;

-- `meetings` sí las tenía forzadas -> queda activado, con un árbol de un solo
-- nodo que reproduce exactamente lo que el prompt ya hacía: detectar producto o
-- necesidad antes de pedir datos personales.
insert into bre.qualifying_config (project_id, enabled)
select oo.project_id, true
from bre.operational_objectives oo
where oo.objective = 'meetings'
on conflict (project_id) do nothing;

insert into bre.qualifying_questions (
    project_id, node_key, question, is_root, is_required, answer_kind, capture_variable, display_order
)
select
    oo.project_id,
    'producto_o_necesidad',
    '¿Qué producto o necesidad te trae? Cuéntame brevemente qué estás buscando.',
    true,
    true,
    'free_text',
    'producto_interes',
    0
from bre.operational_objectives oo
where oo.objective = 'meetings'
  and not exists (
      select 1 from bre.qualifying_questions q
      where q.project_id = oo.project_id
  )
on conflict (project_id, node_key) do nothing;
