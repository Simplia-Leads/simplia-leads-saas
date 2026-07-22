-- Cobro recurrente manual (cont.): un comprobante de período recurrente cuelga del
-- payment_intent (que ya trae billing_period_id); no tiene checkout. Volvemos nullable
-- el checkout_intent_id del comprobante. Aditivo/idempotente.
alter table public.payment_proofs
    alter column checkout_intent_id drop not null;
