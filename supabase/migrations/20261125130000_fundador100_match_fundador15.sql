-- FUNDADOR100: igualar a FUNDADOR15 + mantener plan_leads_overrides (2026-11-25).
--
-- FUNDADOR15: onboarding $300 (single), 15 % permanente en base del plan.
-- FUNDADOR100 = FUNDADOR15 + 100 SQLs incluidos en Starter en lugar de 30.

update public.billing_discounts
set label                           = 'Fundadores: onboarding USD 300 + 15% permanente en el plan + 100 SQLs en Starter',
    onboarding_price_usd            = 300.00,
    onboarding_fee_option_code      = 'single',
    recurring_plan_discount_percent = 15,
    recurring_discount_scope        = 'base',
    recurring_ends_at               = null,
    updated_at                      = now()
where code = 'FUNDADOR100';
