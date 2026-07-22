-- Dedup idempotente de recordatorios de cobro recurrente: qué offsets de día (desde el cierre)
-- ya se enviaron para cada período. Evita reenviar el mismo recordatorio si el cron corre 2 veces.
alter table public.organization_billing_periods
    add column if not exists reminders_sent integer[] not null default '{}'::integer[];
