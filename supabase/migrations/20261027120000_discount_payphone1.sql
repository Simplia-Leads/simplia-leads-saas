-- Código PAYPHONE1 (2026-10-27): probar PayPhone en producción con un cobro real
-- de $1,00, con cualquier plan, ciclo y forma de pago del onboarding.
--
-- Cómo da $1,00 exacto: el plan del primer periodo queda al 100 % y el
-- onboarding a $0,87. Como todas las opciones de onboarding llevan IVA
-- (15 %), el IVA es $0,13 y el total $1,00.
--
-- Las mensualidades siguientes quedan al 100 % (alcance «total», sin fin) y
-- nacen `waived`, igual que con SIMPLIA100. Si se dejaran en $1, cada negocio de
-- prueba tendría un periodo `pending` que entra a cobranza y a suspensión,
-- porque el cobro recurrente no está automatizado.
--
-- Sin fecha de fin y sin límite de usos (max_redemptions null).

insert into public.billing_discounts (
    code, label, discount_type, value, applies_to, is_active,
    onboarding_price_usd, onboarding_fee_option_code, recurring_plan_discount_percent,
    recurring_discount_scope, recurring_ends_at, max_redemptions, metadata
) values (
    'PAYPHONE1', 'Prueba de PayPhone: cobro real de $1', 'fixed_amount', 0, 'initial_total', true,
    0.87, null, 100,
    'total', null, null,
    jsonb_build_object('internal', true, 'created_for', 'payphone_production_test_2026_10_27', 'initial_total_usd', 1)
)
on conflict (code) do update set
    label = excluded.label,
    discount_type = excluded.discount_type,
    value = excluded.value,
    applies_to = excluded.applies_to,
    onboarding_price_usd = excluded.onboarding_price_usd,
    onboarding_fee_option_code = excluded.onboarding_fee_option_code,
    recurring_plan_discount_percent = excluded.recurring_plan_discount_percent,
    recurring_discount_scope = excluded.recurring_discount_scope,
    recurring_ends_at = excluded.recurring_ends_at,
    max_redemptions = excluded.max_redemptions,
    is_active = true,
    metadata = public.billing_discounts.metadata || excluded.metadata,
    updated_at = now();
