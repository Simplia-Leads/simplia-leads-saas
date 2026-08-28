-- Auditoría interna de clicks y trazabilidad + Registro de cambios (Fase 1
-- de docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md).
--
-- Contexto: public.audit_events (20260826120000_internal_admin_rbac_foundation.sql)
-- audita SOLO acciones del staff interno de Simplia (RBAC, break-glass,
-- aprobaciones, view-as) — su propio comentario en
-- supabase/functions/_shared/audit-log.ts lo deja explícito y su RLS solo
-- permite leer a platform_owner/security_admin/auditor. No existía ningún
-- registro de las acciones que un USUARIO DE NEGOCIO (company_owner,
-- company_admin, agente...) ejecuta dentro de su propia organización —
-- cambiar credenciales, conectar un canal, subir un comprobante de pago,
-- pedir la activación. Sin eso, ni el negocio puede ver su propio historial
-- ni Simplia puede verificar un reclamo ("el cliente dice que no hizo X").
--
-- Se crea una tabla nueva y de propósito acotado (no se reutiliza
-- audit_events, mezclarla rompería esa frontera documentada) siguiendo el
-- mismo patrón insert-only ya usado en lead_sql_classifications /
-- lead_appointment_status_events: sin update ni delete, RLS que deja leer al
-- propio miembro de la organización (autoservicio del cliente) y a
-- platform_admin (portal interno).
--
-- Alcance reducido a propósito (fase 1): solo escriben aquí las acciones de
-- autoservicio ya instrumentadas en organization-integrations-api y
-- payments-onboarding-api (ver docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md) —
-- extender a más Edge Functions es trabajo de una fase posterior, documentado
-- explícitamente, no un olvido.

create table if not exists public.organization_action_log (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    actor_user_id uuid references auth.users(id) on delete set null,
    actor_role text,
    source text not null,
    action text not null,
    resource_type text,
    resource_id text,
    previous_value jsonb,
    new_value jsonb,
    result text not null default 'success' check (result in ('success', 'failure', 'denied')),
    error_message text,
    ip inet,
    user_agent text,
    correlation_id uuid,
    duration_ms integer,
    created_at timestamptz not null default now()
);

comment on table public.organization_action_log is
    'Log insert-only de acciones de autoservicio ejecutadas por usuarios de negocio dentro de su organización (auditoría de clicks + registro de cambios). NO confundir con public.audit_events, que audita solo acciones del staff interno de Simplia — ver supabase/functions/_shared/audit-log.ts y docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md.';

create index if not exists organization_action_log_org_created_idx
    on public.organization_action_log (organization_id, created_at desc);

create index if not exists organization_action_log_actor_created_idx
    on public.organization_action_log (actor_user_id, created_at desc);

create index if not exists organization_action_log_action_created_idx
    on public.organization_action_log (action, created_at desc);

alter table public.organization_action_log enable row level security;

drop policy if exists organization_action_log_read on public.organization_action_log;
create policy organization_action_log_read
on public.organization_action_log
for select
to authenticated
using (
    public.check_is_platform_admin()
    or public.is_organization_member(organization_id)
);

revoke all on public.organization_action_log from anon;
revoke insert, update, delete on public.organization_action_log from authenticated;
grant select on public.organization_action_log to authenticated;
grant all on public.organization_action_log to service_role;
