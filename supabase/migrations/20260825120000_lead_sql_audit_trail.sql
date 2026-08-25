-- Auditoría de clasificación SQL y estado de agendamiento — DEFINICION_OPERATIVA_SQL_v1.0.md.
--
-- Contexto: `interesado`/`cita_agendada` ya son suficientes para facturar
-- (public.billing_qualified_leads cuenta el evento vía cw.conversation_label_events,
-- ver docs/ajustes/DEFINICION_OPERATIVA_SQL_v1.0.md), pero no explican NI permiten
-- reconstruir por qué se clasificó un lead como SQL: no hay mensaje disparador, no
-- hay razón, no hay versión de regla. La definición oficial (§8, "Datos mínimos de
-- auditoría") pide justamente eso.
--
-- Los nodos Postgres que ya existen en n8n para escribir `pipeline_stage`
-- (`appointment scheduled` / `appointment scheduled1`) hacen
-- `UPDATE n8n_chat_histories SET pipeline_stage = $1 WHERE bre_project_id = $2 AND
-- session_id = $3` SIN filtrar por una fila puntual (verificado en vivo 2026-08-25) —
-- sobreescriben la columna en TODAS las filas de esa conversación, no en la del
-- mensaje que disparó el cambio. No sirven de base para una auditoría real (no
-- distinguen qué mensaje disparó qué decisión). Por eso esto es una tabla nueva de
-- eventos insert-only, no una columna más en n8n_chat_histories.
--
-- organization_id se resuelve por trigger desde bre.projects y nunca lo escribe
-- n8n directamente: los nodos Postgres de n8n solo tienen `project_id` disponible
-- (mismo patrón que los nodos "appointment scheduled" ya existentes), no
-- organization_id.
--
-- Alcance reducido a propósito (ver docs/ajustes/DEFINICION_OPERATIVA_SQL_v1.0.md,
-- nota de implementación 2026-08-25): el resultado de cada pregunta filtro no se
-- guarda estructurado (el matcher solo ve el texto de la respuesta del bot, no el
-- estado del árbol de preguntas filtro) — se guarda la plantilla disparadora como
-- proxy (`trigger_template`). `appointment_status` cubre solo 3 de los 7 estados de
-- la definición oficial (not_started/scheduled/cancelled) — proposed/pending_data/
-- completed/no_show no tienen hoy ningún mecanismo de detección en el producto.

create or replace function public.resolve_organization_id_from_bre_project()
returns trigger
language plpgsql
as $$
begin
    if new.organization_id is null then
        select organization_id into new.organization_id
        from bre.projects
        where id = new.bre_project_id;
    end if;
    if new.organization_id is null then
        raise exception 'No se pudo resolver organization_id para bre_project_id=%', new.bre_project_id;
    end if;
    return new;
end;
$$;

comment on function public.resolve_organization_id_from_bre_project() is
    'n8n solo tiene bre_project_id (project_id) disponible al escribir; resuelve organization_id server-side para que las filas de auditoría SQL siempre queden tenant-linked sin que n8n tenga que conocerlo.';

-- =============================================================================
-- 1. Auditoría de clasificación SQL
-- =============================================================================
create table if not exists public.lead_sql_classifications (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid not null references bre.projects(id) on delete cascade,
    conversation_id text not null,
    trigger_message_id bigint,
    trigger_template text,
    pipeline_stage text not null,
    sql_status boolean not null,
    qualified_at timestamptz,
    sql_reason text,
    rule_version text not null,
    created_at timestamptz not null default now(),
    constraint lead_sql_classifications_qualified_at_check check (
        (sql_status and qualified_at is not null) or (not sql_status and qualified_at is null)
    )
);

comment on table public.lead_sql_classifications is
    'Log insert-only de cada clasificación SQL (auditoría exigida por DEFINICION_OPERATIVA_SQL_v1.0.md §8): qué mensaje/plantilla la disparó, con qué razón, bajo qué versión de regla. No reemplaza a cw.conversation_label_events (eso ya factura correctamente vía public.billing_qualified_leads) — explica el POR QUÉ, no solo el QUÉ.';

create index if not exists lead_sql_classifications_conversation_idx
    on public.lead_sql_classifications (bre_project_id, conversation_id, created_at desc);

drop trigger if exists resolve_org_lead_sql_classifications on public.lead_sql_classifications;
create trigger resolve_org_lead_sql_classifications
before insert on public.lead_sql_classifications
for each row execute function public.resolve_organization_id_from_bre_project();

alter table public.lead_sql_classifications enable row level security;

drop policy if exists lead_sql_classifications_read on public.lead_sql_classifications;
create policy lead_sql_classifications_read
on public.lead_sql_classifications
for select
to authenticated
using (
    public.check_is_platform_admin()
    or public.is_organization_member(organization_id)
);

revoke all on public.lead_sql_classifications from anon;
revoke insert, update, delete on public.lead_sql_classifications from authenticated;
grant select on public.lead_sql_classifications to authenticated;
grant all on public.lead_sql_classifications to service_role;

-- =============================================================================
-- 2. Estado de agendamiento (campo separado de SQL, DEFINICION_OPERATIVA_SQL_v1.0.md §5)
-- =============================================================================
create table if not exists public.lead_appointment_status_events (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    bre_project_id uuid not null references bre.projects(id) on delete cascade,
    conversation_id text not null,
    appointment_status text not null check (appointment_status in ('not_started', 'scheduled', 'cancelled')),
    created_at timestamptz not null default now()
);

comment on table public.lead_appointment_status_events is
    'Log insert-only del estado de agendamiento, campo independiente de sql_status (DEFINICION_OPERATIVA_SQL_v1.0.md §5 — un lead puede ser SQL sin tener cita agendada todavía). Cubre solo 3 de los 7 estados de la definición oficial: proposed/pending_data/completed/no_show quedan fuera a propósito, sin mecanismo de detección en el producto hoy (ver comentario de cabecera de esta migración).';

create index if not exists lead_appointment_status_events_conversation_idx
    on public.lead_appointment_status_events (bre_project_id, conversation_id, created_at desc);

drop trigger if exists resolve_org_lead_appointment_status_events on public.lead_appointment_status_events;
create trigger resolve_org_lead_appointment_status_events
before insert on public.lead_appointment_status_events
for each row execute function public.resolve_organization_id_from_bre_project();

alter table public.lead_appointment_status_events enable row level security;

drop policy if exists lead_appointment_status_events_read on public.lead_appointment_status_events;
create policy lead_appointment_status_events_read
on public.lead_appointment_status_events
for select
to authenticated
using (
    public.check_is_platform_admin()
    or public.is_organization_member(organization_id)
);

revoke all on public.lead_appointment_status_events from anon;
revoke insert, update, delete on public.lead_appointment_status_events from authenticated;
grant select on public.lead_appointment_status_events to authenticated;
grant all on public.lead_appointment_status_events to service_role;
