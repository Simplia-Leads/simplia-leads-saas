-- Métricas Financieras (/admin → Finanzas → Métricas) — churn real requiere
-- saber CUÁNDO cambió organization_subscriptions.status, no solo cuál es hoy.
-- organization_subscriptions.updated_at se pisa con CUALQUIER UPDATE de la
-- fila (trigger genérico public.update_updated_at(), ver
-- 20260706122000_subscription_billing_model.sql), incluido el avance
-- rutinario de next_renewal_at en cada cierre de ciclo por
-- close_due_billing_periods() — no sirve para reconstruir cuándo pasó de
-- active a suspended/canceled.
--
-- Esta migración añade una columna dedicada + un trigger que SOLO la toca
-- cuando status realmente cambia (`old.status is distinct from new.status`),
-- a diferencia de update_updated_at().
--
-- LIMITACIÓN ACEPTADA Y DOCUMENTADA: el churn anterior a esta migración NO es
-- reconstruible — status_changed_at arranca en now() para todas las filas
-- existentes en el momento del ALTER (no hay forma de saber retroactivamente
-- cuándo cambiaron). El cálculo de churn real solo es confiable a partir de
-- la fecha de despliegue de esta migración. Ver
-- docs/admin/METRICAS_FINANCIERAS_SIMPLIALEADS.md.

alter table public.organization_subscriptions
    add column if not exists status_changed_at timestamptz not null default now();

comment on column public.organization_subscriptions.status_changed_at is
    'Última vez que cambió organization_subscriptions.status (no cualquier UPDATE de la fila). Churn histórico anterior a 2026-09-03 no es reconstruible: esta columna arrancó en now() para las filas ya existentes.';

create or replace function public.set_organization_subscription_status_changed_at()
returns trigger
language plpgsql
as $$
begin
    new.status_changed_at := now();
    return new;
end;
$$;

drop trigger if exists set_organization_subscriptions_status_changed_at on public.organization_subscriptions;
create trigger set_organization_subscriptions_status_changed_at
    before update of status on public.organization_subscriptions
    for each row
    when (old.status is distinct from new.status)
    execute function public.set_organization_subscription_status_changed_at();

-- Índice para las agregaciones de churn/aging por antigüedad de estado que
-- usa /admin → Finanzas → Métricas → Suscripciones.
create index if not exists organization_subscriptions_status_changed_at_idx
    on public.organization_subscriptions(status, status_changed_at desc);
