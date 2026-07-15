-- Habilita PayPhone como método de pago online en el catálogo del checkout público.
-- El frontend (CheckoutPage) muestra el botón "Pagar con PayPhone" sólo cuando
-- billing_settings.active_payment_provider.online incluye "payphone". El backend
-- (payments-onboarding-api) igual exige los secretos PAYPHONE_TOKEN/PAYPHONE_STORE_ID
-- (503 si faltan), así que esta bandera sólo controla la visibilidad en la UI.
update public.billing_settings
set value = value || '{"online":["payphone"]}'::jsonb
where key = 'active_payment_provider';
