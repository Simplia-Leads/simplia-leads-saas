-- Horario de atención por día individual (en vez de un solo bloque
-- "lunes a viernes"). Pedido explícito tras la revisión SL-PMO-009: el
-- negocio debe poder deshabilitar un día puntual (ej. miércoles cerrado) o
-- darle un horario distinto a cada día, tanto para citas como para
-- reuniones (ambos flujos de n8n leen esta misma tabla).
--
-- Aditivo y seguro: bre.service_hours tiene 0 filas en producción (ningún
-- negocio real ha configurado horario de atención todavía, confirmado por
-- SQL antes de esta migración), así que no hay backfill que hacer.
--
-- Las columnas legacy `weekday_enabled/start/end` se CONSERVAN sin tocar:
-- el nodo "Resolve Business" de n8n (citas y reuniones) todavía las lee, y
-- ese cambio se aplica a mano en la UI de n8n (ver N8N_WORKFLOW.md — la API
-- pública rechaza el PUT que preserva settings.binaryMode). Recién cuando
-- ambos workflows queden verificados leyendo las columnas nuevas se dropean
-- las legacy en una migración posterior.

alter table bre.service_hours
    add column if not exists monday_enabled boolean not null default true,
    add column if not exists monday_start time not null default '09:00',
    add column if not exists monday_end time not null default '18:00',
    add column if not exists tuesday_enabled boolean not null default true,
    add column if not exists tuesday_start time not null default '09:00',
    add column if not exists tuesday_end time not null default '18:00',
    add column if not exists wednesday_enabled boolean not null default true,
    add column if not exists wednesday_start time not null default '09:00',
    add column if not exists wednesday_end time not null default '18:00',
    add column if not exists thursday_enabled boolean not null default true,
    add column if not exists thursday_start time not null default '09:00',
    add column if not exists thursday_end time not null default '18:00',
    add column if not exists friday_enabled boolean not null default true,
    add column if not exists friday_start time not null default '09:00',
    add column if not exists friday_end time not null default '18:00';

comment on column bre.service_hours.weekday_enabled is
    'Legacy (pre 2026-07-30): reemplazado por monday_enabled..friday_enabled. Se conserva solo mientras n8n (Resolve Business) no se actualice a mano en ambos workflows. No usar en código nuevo.';
comment on column bre.service_hours.weekday_start is
    'Legacy (pre 2026-07-30): reemplazado por monday_start..friday_start. No usar en código nuevo.';
comment on column bre.service_hours.weekday_end is
    'Legacy (pre 2026-07-30): reemplazado por monday_end..friday_end. No usar en código nuevo.';
