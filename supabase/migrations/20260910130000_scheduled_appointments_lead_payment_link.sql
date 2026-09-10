-- Cobros en el Chat — Servicios (SL-PMO-016), Fase 6.
--
-- Enlace directo entre una reserva de cupo (scheduled_appointments en estado
-- pending_payment, ver 20260909120000) y el cobro que la sostiene. Sin esta
-- columna, "pasar la cita a scheduled cuando el pago se aprueba" exigiría
-- adivinar la fila por (bre_project_id, fecha, hora, contact_id) — la misma
-- clase de fragilidad que este producto ya pagó con `catalog_item_id` en
-- `bre.qualifying_options` (un campo derivable a mano que nadie mantenía).
alter table public.scheduled_appointments
    add column if not exists lead_payment_intent_id uuid references public.lead_payment_intents(id) on delete set null;

create index if not exists scheduled_appointments_lead_payment_intent_idx
    on public.scheduled_appointments (lead_payment_intent_id)
    where lead_payment_intent_id is not null;

comment on column public.scheduled_appointments.lead_payment_intent_id is
    'Fila de lead_payment_intents que reservó este cupo (status=pending_payment) mientras el cliente paga. NULL para toda cita que no pasó por Cobros.';
