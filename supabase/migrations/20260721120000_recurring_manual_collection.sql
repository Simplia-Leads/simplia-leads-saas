-- Cobro recurrente manual — fundación (Parte A del plan de cobros recurrentes).
--
-- Hoy `payment_intents` cuelga SIEMPRE de un `checkout_intents` (pago inicial). Para cobrar los
-- períodos recurrentes reusando TODA la maquinaria existente (subir comprobante -> revisar ->
-- aprobar -> tax_document -> correo), modelamos cada período vencido como un `payment_intents`
-- que, en vez de checkout, apunta a un `organization_billing_periods`. Aprobar ese intent marca
-- el período `paid` y crea su `tax_document` (que ya soporta `billing_period_id` desde 20260714).
--
-- Todo aditivo e idempotente. Verificado: 0 filas violan los nuevos CHECK antes de aplicar
-- (todo payment_intents actual tiene checkout_intent_id NOT NULL y ningún billing_period_id).

-- 1) checkout_intent_id deja de ser obligatorio: un intent recurrente no tiene checkout.
alter table public.payment_intents
    alter column checkout_intent_id drop not null;

-- 2) Nuevo origen: el período de facturación. Excluyente con checkout_intent_id.
alter table public.payment_intents
    add column if not exists billing_period_id uuid
    references public.organization_billing_periods(id) on delete cascade;

-- 3) Exactamente uno de los dos orígenes (checkout inicial XOR período recurrente).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'payment_intents_single_origin_check') then
    alter table public.payment_intents
      add constraint payment_intents_single_origin_check
      check (num_nonnulls(checkout_intent_id, billing_period_id) = 1);
  end if;
end $$;

-- 4) Un solo intent recurrente "abierto" por período (evita duplicar cobros del mismo mes).
--    Los estados terminales (approved/rejected/canceled/expired) no cuentan como abiertos, así
--    un reintento tras rechazo puede abrir uno nuevo (mismo criterio que el pago inicial).
create unique index if not exists payment_intents_open_billing_period_uidx
    on public.payment_intents (billing_period_id)
    where billing_period_id is not null
      and status in ('created', 'awaiting_payment', 'proof_uploaded', 'pending_review');

-- 5) Índice para listar el intent de un período rápido.
create index if not exists payment_intents_billing_period_idx
    on public.payment_intents (billing_period_id)
    where billing_period_id is not null;

-- 6) Parámetros de morosidad/recordatorios del recurrente (leídos por los crons y por el espejo
--    puro en src/domain/billing). Parametrizable sin desplegar. Defaults conservadores.
insert into public.billing_settings (key, value)
values (
    'recurring_dunning',
    jsonb_build_object(
        'past_due_after_days', 5,      -- período impago pasada la fecha -> subscription 'past_due'
        'suspend_after_days', 15,      -- sigue impago -> 'suspended' (ProtectedRoute bloquea)
        'reminder_days', jsonb_build_array(0, 3, 7, 12)  -- días tras el cierre en que se recuerda
    )
)
on conflict (key) do nothing;
