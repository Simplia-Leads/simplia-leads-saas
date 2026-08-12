-- A recurring billing payment belongs to organization_billing_periods and has
-- no checkout_intent. The recurring approval RPC has inserted NULL here since
-- 20260725160000, but the original NOT NULL from the prepaid checkout schema
-- was never relaxed. That made the first recurring approval fail at runtime.

alter table public.payment_reviews
    alter column checkout_intent_id drop not null;

comment on column public.payment_reviews.checkout_intent_id is
    'Checkout origin for prepaid/trial payments; NULL for recurring billing-period payments.';
