-- §11 — eventos granulares por pregunta del árbol de calificación.
--
-- Contexto: DEFINICION_OPERATIVA_SQL_v1.0.md §8 pide auditar "qué pregunta
-- filtró/descalificó a un lead", no solo la plantilla final disparadora que
-- ya guarda lead_sql_classifications.trigger_template (20260825120000).
--
-- Alcance real, no el ideal (decisión de ingeniería explícita, 2026-08-25):
-- el árbol de preguntas filtro vive ENTERO dentro del razonamiento del modelo
-- (el prompt numera P1..Pn pero nada en n8n rastrea "qué nodo está activo"
-- turno a turno) — no hay forma determinística de saber, para una pregunta
-- cualquiera del árbol de un negocio, cuál se está respondiendo en un
-- momento dado sin tocar "Resolve Business" (el nodo más crítico del
-- sistema, corre en CADA mensaje de CADA negocio) para exponer el catálogo
-- de opciones de cada pregunta y sin verificación por batería conversacional
-- disponible en esta sesión. Ese cambio se descarta por riesgo/beneficio.
--
-- Lo que SÍ es determinístico y ya está probado en producción: las 4
-- variables "wired" de bre.QUALIFYING_PERSISTED_CAPTURES
-- (producto_interes/necesidad_principal/volumen_o_frecuencia/rango_inversion)
-- ya las extrae EXTRACT_CONFIRMATION_TEMPLATE en cada confirmación exitosa
-- (N8N_WORKFLOW.md §39) y "save data1" ya las escribe en el contacto de
-- Chatwoot — hoy sin dejar ningún rastro de auditoría por variable. Esta
-- tabla registra esas mismas 4 capturas, en el mismo punto donde ya se
-- confía en ellas, como filas de evento independientes.
--
-- Limitación heredada, ya documentada en CLAUDE.md ("Límite conocido: sólo
-- se guarda si el lead AGENDA"): un lead que responde el árbol y se cae
-- antes de confirmar no deja rastro aquí tampoco — el único punto que n8n
-- parsea la respuesta es la confirmación. No es un olvido, es la misma
-- limitación estructural que ya tiene producto_interes hoy.

create table if not exists public.lead_qualifying_answers (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid not null references bre.projects(id) on delete cascade,
    conversation_id text not null,
    variable text not null check (variable in (
        'producto_interes', 'necesidad_principal', 'volumen_o_frecuencia', 'rango_inversion'
    )),
    captured_value text not null,
    rule_version text not null,
    created_at timestamptz not null default now()
);

comment on table public.lead_qualifying_answers is
    'Log insert-only de las capturas del árbol de preguntas filtro que llegaron a confirmarse (DEFINICION_OPERATIVA_SQL_v1.0.md §8, alcance reducido — ver comentario de cabecera de esta migración). Una fila por variable capturada, no una fila por conversación: un lead puede tener hasta 4.';

create index if not exists lead_qualifying_answers_conversation_idx
    on public.lead_qualifying_answers (bre_project_id, conversation_id, created_at desc);

drop trigger if exists resolve_org_lead_qualifying_answers on public.lead_qualifying_answers;
create trigger resolve_org_lead_qualifying_answers
before insert on public.lead_qualifying_answers
for each row execute function public.resolve_organization_id_from_bre_project();

alter table public.lead_qualifying_answers enable row level security;

drop policy if exists lead_qualifying_answers_read on public.lead_qualifying_answers;
create policy lead_qualifying_answers_read
on public.lead_qualifying_answers
for select
to authenticated
using (
    public.check_is_platform_admin()
    or public.is_organization_member(organization_id)
);

revoke all on public.lead_qualifying_answers from anon;
revoke insert, update, delete on public.lead_qualifying_answers from authenticated;
grant select on public.lead_qualifying_answers to authenticated;
grant all on public.lead_qualifying_answers to service_role;
