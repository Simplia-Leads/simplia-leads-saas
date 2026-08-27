-- Fase C del RBAC interno (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md):
-- aprobaciones maker/checker para acciones críticas (doc §9, §14.3).
--
-- Una sola tabla, no las tres del modelo de datos original del documento
-- (`approval_requests`/`approval_decisions`/`approval_executions`): en este
-- alcance una solicitud tiene COMO MUCHO una decisión y una ejecución (no un
-- historial de múltiples aprobadores), así que separarlas en tablas aparte
-- sería una abstracción sin uso real todavía — decisión y ejecución quedan
-- como columnas de la misma fila, que ya es plenamente auditable por sí
-- misma. Si en el futuro se necesita más de un aprobador por solicitud, ahí
-- sí se separa.
create table public.approval_requests (
    id uuid primary key default gen_random_uuid(),
    action_type text not null,
    resource_type text,
    resource_id text,
    payload jsonb not null,
    payload_hash text not null,
    risk_level text not null default 'N2' check (risk_level in ('N1', 'N2', 'N3')),
    requested_by uuid not null references auth.users(id),
    request_step_up_challenge_id uuid references public.step_up_challenges(id),
    reason text not null,
    evidence jsonb,
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired', 'canceled', 'executed', 'failed')),
    decided_by uuid references auth.users(id),
    decided_at timestamptz,
    decision_step_up_challenge_id uuid references public.step_up_challenges(id),
    executed_at timestamptz,
    execution_result jsonb,
    execution_error text,
    expires_at timestamptz not null default (now() + interval '24 hours'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table public.approval_requests is
    'Maker/checker para acciones críticas del RBAC interno (Fase C). Regla dura: decided_by nunca puede ser igual a requested_by — se aplica en internal-admin-api, no aquí, porque necesita leer el JWT del decisor.';

create index approval_requests_status_idx on public.approval_requests (status, created_at desc);
create index approval_requests_requested_by_idx on public.approval_requests (requested_by, created_at desc);

alter table public.approval_requests enable row level security;

-- El solicitante ve sus propias solicitudes; quien puede aprobar
-- (platform_owner) o auditar (security_admin/auditor) las ve todas. Sin
-- política de escritura para authenticated: crear/decidir/ejecutar pasa
-- siempre por internal-admin-api (service_role), nunca un INSERT/UPDATE
-- directo del cliente.
create policy approval_requests_read on public.approval_requests
for select to authenticated
using (
    requested_by = auth.uid()
    or public.check_has_internal_role(array['platform_owner', 'security_admin', 'auditor'])
);

grant select on public.approval_requests to authenticated;
grant select, insert, update on public.approval_requests to service_role;
