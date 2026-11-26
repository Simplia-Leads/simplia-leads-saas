-- Onboarding del checkout a 2 modalidades únicas + override de cuota por código de
-- descuento (2026-11-26).
--
-- 1) billing_settings.onboarding_fee_options pasa de 3 a 2 modalidades para TODOS los
--    negocios sin descuento: se quita "installments_12" (12 cuotas de $85). Quedan
--    "single" ($800 + IVA) y "two_payments" (2 cuotas de $450 + IVA cada una, inicio +
--    entrega MVP) — decisión de negocio 2026-11-26.
--
-- 2) billing_discounts.onboarding_fee_overrides (jsonb, nueva columna): mapa
--    {fee_option_code: monto_por_cuota_antes_de_iva}. Cuando un descuento lo trae,
--    createCheckoutIntent (payments-onboarding-api) sólo permite elegir los códigos
--    presentes como llave y cobra ESE monto por cuota en vez del monto de lista —
--    independiente por modalidad, a diferencia del antiguo onboarding_price_usd (un
--    solo valor, forzando una sola modalidad vía onboarding_fee_option_code). Espejo
--    TS en getCheckoutCatalog/computeCheckoutCharges (src/domain/billing/checkoutPricing.ts).
--
--    FUNDADOR15 y FUNDADOR100 quedan con {"single": 300, "two_payments": 150}: onboarding
--    de $300 en un pago o dos cuotas de $150, cobradas por separado entre sí y de las
--    mensualidades siguientes (igual que ya cobra "two_payments" para el resto: la
--    primera cuota se cobra junto al mes 1 en el checkout; la segunda, aparte, cuando
--    corresponda). Se limpia su onboarding_fee_option_code ('single' forzado) para que
--    ambas modalidades queden seleccionables. onboarding_price_usd se deja igual (sigue
--    siendo el valor de la modalidad "single", por si algo lo lee de forma legacy).
--
--    PAYPHONE1 no se toca: su onboarding_fee_option_code ya es null y su
--    onboarding_price_usd=0.87 converge a los mismos $1,00 totales con cualquier
--    modalidad de onboarding (el override de 0.87 es menor que el monto de lista de
--    las dos modalidades que quedan), así que nunca dependió de forzar una sola.

update public.billing_settings
set value = '[
    {"code": "single", "payments": 1, "amount_usd": 800, "plus_iva": true, "label": "1 pago único de $800 + IVA"},
    {"code": "two_payments", "payments": 2, "amount_usd": 450, "plus_iva": true, "label": "2 pagos de $450 + IVA (inicio + entrega MVP)"}
]'::jsonb,
    updated_at = now()
where key = 'onboarding_fee_options';

alter table public.billing_discounts
    add column if not exists onboarding_fee_overrides jsonb;

comment on column public.billing_discounts.onboarding_fee_overrides is
    'Mapa {fee_option_code: monto_por_cuota_antes_de_iva}. Presente y no vacío: sólo esos '
    'códigos de onboarding son seleccionables para este descuento y cada uno cobra ese monto '
    'por cuota (reemplaza, por código, a onboarding_price_usd + onboarding_fee_option_code '
    'para descuentos que ofrecen más de una modalidad). Ver docs/admin/CODIGOS_DESCUENTO_INTERNOS.md.';

update public.billing_discounts
set onboarding_fee_option_code = null,
    onboarding_fee_overrides = '{"single": 300, "two_payments": 150}'::jsonb,
    updated_at = now()
where code in ('FUNDADOR15', 'FUNDADOR100');
