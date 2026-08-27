-- Break-glass: acceso de emergencia autoservicio a una capacidad interna
-- puntual, sin aprobación previa (esa es la naturaleza de "romper el
-- vidrio"), pero con guardas fuertes: máximo 30 minutos, jamás para las
-- capacidades que controlan quién tiene poder sobre el propio sistema
-- (manage_internal_staff, approve_critical_action, view_audit_log — nunca
-- autoconcedibles), notificación inmediata a quien pueda revisarlo, y campo
-- de revisión posterior obligatorio en el flujo (no en el CHECK, para no
-- bloquear la concesión en sí).
-- docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §18 (Fase F).
create table if not exists public.break_glass_grants (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    capability text not null check (capability in (
        'manage_clients', 'edit_clients_commercial', 'manage_finance', 'manage_plans',
        'manage_discounts', 'manage_operations', 'manage_support', 'agent_support',
        'manage_marketing', 'operate_marketing', 'view_analytics'
    )),
    reason text not null check (char_length(trim(reason)) >= 10),
    started_at timestamptz not null default now(),
    expires_at timestamptz not null,
    revoked_at timestamptz,
    revoked_by uuid references auth.users(id),
    revoke_reason text,
    reviewed_at timestamptz,
    reviewed_by uuid references auth.users(id),
    review_notes text,
    created_at timestamptz not null default now(),
    constraint break_glass_grants_max_30_min check (expires_at <= started_at + interval '30 minutes')
);

alter table public.break_glass_grants enable row level security;

-- Lectura de la propia historia (autoservicio); el resto (listar TODAS,
-- revocar, revisar) pasa por internal-admin-api con service_role y su propio
-- chequeo de capacidad (view_audit_log / manage_internal_staff) — mismo
-- patrón que audit_events, que tampoco expone un "ver todo" por RLS directa.
drop policy if exists break_glass_grants_self_read on public.break_glass_grants;
create policy break_glass_grants_self_read on public.break_glass_grants
    for select to authenticated
    using (user_id = auth.uid());

grant select on public.break_glass_grants to authenticated;
grant all on public.break_glass_grants to service_role;

create index if not exists break_glass_grants_user_active_idx
    on public.break_glass_grants (user_id, expires_at)
    where revoked_at is null;

comment on table public.break_glass_grants is
    'Acceso de emergencia autoservicio (Fase F). Nunca para manage_internal_staff/approve_critical_action/view_audit_log — auto-concederse control sobre el propio sistema anularía el RBAC entero.';
