-- Fundaciones de RBAC interno para /admin (Fase A de
-- docs/admin/RBAC_INTERNO_SIMPLIALEADS.md).
--
-- Hoy `public.user_profiles.role = 'platform_admin'` es el ÚNICO rol interno:
-- acceso total o nada. Esta migración añade 11 roles internos FINOS por
-- ENCIMA de ese gate (nunca lo reemplaza — nada que ya compruebe
-- `role === 'platform_admin'` deja de funcionar). Un usuario puede tener
-- varios roles internos activos a la vez.
--
-- Se usa el schema `public` (con prefijo `internal_`) en vez de un schema
-- nuevo `admin`: exponer un schema nuevo a PostgREST requiere un cambio en la
-- configuración del proyecto (Dashboard → API → Exposed schemas) que no se
-- puede aplicar vía migración SQL ni CLI. `public` ya está expuesto y es
-- donde vive la mayoría de las tablas de identidad/tenancy del proyecto.
create table public.internal_roles (
    role_code text primary key,
    name_es text not null,
    description_es text not null,
    created_at timestamptz not null default now()
);

comment on table public.internal_roles is
    'Catálogo de roles internos de Simplia (RBAC del portal /admin). Ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md.';

insert into public.internal_roles (role_code, name_es, description_es) values
    ('platform_owner', 'Propietario de plataforma', 'Gobierno general del producto y aprobación de acciones de máximo riesgo.'),
    ('security_admin', 'Administrador de seguridad', 'Identidad, accesos, sesiones, MFA y auditoría.'),
    ('finance_admin', 'Administrador financiero', 'Pagos, facturación y condiciones comerciales.'),
    ('operations_admin', 'Administrador de operaciones', 'Ciclo de vida operativo de cada cliente.'),
    ('technical_admin', 'Administrador técnico', 'Integraciones, automatizaciones y salud de servicios.'),
    ('support_lead', 'Líder de soporte', 'Calidad y administración del soporte.'),
    ('support_agent', 'Agente de soporte', 'Atención y resolución de tickets.'),
    ('sales_onboarding_admin', 'Administrador comercial y onboarding', 'Conversión de pruebas y preparación del cliente.'),
    ('marketing_admin', 'Administrador de marketing', 'Estrategia, configuración y aprobación operativa de campañas.'),
    ('marketing_operator', 'Operador de marketing', 'Preparación y ejecución cotidiana de comunicaciones.'),
    ('auditor', 'Auditor', 'Revisión independiente de configuración, solicitudes y auditoría.');

create table public.internal_role_assignments (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    role_code text not null references public.internal_roles(role_code),
    assigned_by uuid references auth.users(id),
    assigned_at timestamptz not null default now(),
    revoked_at timestamptz,
    revoked_by uuid references auth.users(id)
);

comment on table public.internal_role_assignments is
    'Asignación de roles internos finos a usuarios platform_admin. revoked_at is null = asignación activa.';

-- Un mismo usuario no puede tener dos asignaciones ACTIVAS del mismo rol
-- (una revocada y una nueva sí es válido: revocar + reasignar).
create unique index internal_role_assignments_active_unique
    on public.internal_role_assignments (user_id, role_code)
    where revoked_at is null;

create index internal_role_assignments_user_idx
    on public.internal_role_assignments (user_id)
    where revoked_at is null;

create table public.audit_events (
    id uuid primary key default gen_random_uuid(),
    actor_user_id uuid references auth.users(id),
    action text not null,
    resource_type text,
    resource_id text,
    organization_id uuid references public.organizations(id),
    previous_value jsonb,
    new_value jsonb,
    reason text,
    risk_level text not null default 'N0' check (risk_level in ('N0', 'N1', 'N2', 'N3')),
    approval_request_id uuid,
    ip inet,
    user_agent text,
    result text not null default 'success' check (result in ('success', 'failure', 'denied')),
    correlation_id uuid,
    created_at timestamptz not null default now()
);

comment on table public.audit_events is
    'Auditoría inmutable de acciones administrativas de staff interno de Simplia (no confundir con cw.commercial_audit_events / bre.audit_logs, que son auditoría de datos de negocio del cliente). Solo se inserta vía service_role (_shared/audit-log.ts).';

create index audit_events_actor_idx on public.audit_events (actor_user_id, created_at desc);
create index audit_events_action_idx on public.audit_events (action, created_at desc);
create index audit_events_org_idx on public.audit_events (organization_id, created_at desc);

-- ¿Tiene el usuario autenticado al menos uno de estos roles internos ACTIVOS?
create or replace function public.check_has_internal_role(p_role_codes text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.internal_role_assignments ira
        where ira.user_id = auth.uid()
          and ira.revoked_at is null
          and ira.role_code = any(p_role_codes)
    );
$$;

-- Expuesta al frontend para que calcule su propia matriz de capacidades justo
-- después de iniciar sesión, sin una vuelta a una Edge Function — mismo
-- patrón que organization_plan_tier/get_my_access_state.
create or replace function public.get_my_internal_roles()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(array_agg(role_code order by role_code), array[]::text[])
    from public.internal_role_assignments
    where user_id = auth.uid()
      and revoked_at is null;
$$;

alter table public.internal_roles enable row level security;
alter table public.internal_role_assignments enable row level security;
alter table public.audit_events enable row level security;

-- Catálogo: lectura para cualquier staff interno (se necesita para mostrar
-- nombres de rol en "Usuarios internos"). Sin política de escritura para
-- authenticated: se siembra una sola vez arriba, no es editable por la app.
create policy internal_roles_read on public.internal_roles
for select to authenticated
using (public.check_is_platform_admin());

-- Cualquier platform_admin puede ver QUIÉN tiene QUÉ rol (necesario para el
-- listado de "Usuarios internos" y para que cada quien calcule sus propias
-- capacidades). Sin política de escritura para authenticated: asignar/revocar
-- pasa siempre por internal-admin-api (service_role) — deliberadamente
-- restringido a platform_owner ahí hasta que exista el motor de aprobaciones
-- (Fase C), nunca un INSERT/UPDATE directo del cliente.
create policy internal_role_assignments_read on public.internal_role_assignments
for select to authenticated
using (public.check_is_platform_admin());

-- Rastro de auditoría: solo platform_owner/security_admin/auditor pueden
-- leerlo. Sin política de escritura para authenticated — se inserta
-- exclusivamente vía service_role (logAuditEvent), nunca desde una sesión de
-- admin comprometida.
create policy audit_events_read on public.audit_events
for select to authenticated
using (
    public.check_is_platform_admin()
    and public.check_has_internal_role(array['platform_owner', 'security_admin', 'auditor'])
);

grant select on public.internal_roles to authenticated;
grant select, insert, update on public.internal_roles to service_role;
grant select on public.internal_role_assignments to authenticated;
grant select, insert, update on public.internal_role_assignments to service_role;
grant select on public.audit_events to authenticated;
grant select, insert on public.audit_events to service_role;
grant execute on function public.check_has_internal_role(text[]) to authenticated, service_role;
grant execute on function public.get_my_internal_roles() to authenticated, service_role;

-- Backfill: todo platform_admin existente recibe platform_owner de inmediato,
-- para que nadie pierda acceso a /admin cuando fases posteriores empiecen a
-- exigir el rol fino (gate de MFA en Fase B, capacidades por pestaña en
-- Fase D).
insert into public.internal_role_assignments (user_id, role_code, assigned_by)
select up.id, 'platform_owner', up.id
from public.user_profiles up
where up.role = 'platform_admin'::public.app_role
  and not exists (
      select 1
      from public.internal_role_assignments ira
      where ira.user_id = up.id
        and ira.role_code = 'platform_owner'
        and ira.revoked_at is null
  );
