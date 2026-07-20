-- Legacy backfill: negocio "Test" (org 2650867b-88f8-4b53-9843-90d31817719a)
--
-- Contexto: "Test" se creó (2026-07-07) por el registro directo antiguo (handle_new_user
-- pre-checkout), ANTES del módulo de pagos/checkout. Tiene suscripción active + billing
-- profile, pero le faltaba TODO el linaje que el flujo moderno espera:
-- checkout_intents -> payment_intents -> payment_reviews -> tax_documents, más el back-link
-- organization_subscriptions.source_checkout_intent_id.
--
-- Este script SINTETIZA ese linaje para dejar a "Test" idéntico a un negocio nativo del
-- flujo moderno (referencia: negocio "Steve"). Replica exactamente la math de
-- createCheckoutIntent + approveCheckoutPayment (supabase/functions/payments-onboarding-api/index.ts).
--
-- Montos (Plan Starter $149 mensual, fee onboarding "single" $800 + IVA 15%, sin descuento):
--   subscription = 149, onboarding = 800, onboarding IVA = 120
--   subtotal = 949, tax = 120, total = 1069   (949 + 120 = 1069)
--
-- IDEMPOTENTE: si ya existe un checkout_intent convertido para la org, no hace nada.
-- Ejecutar con service-role (Supabase SQL editor / MCP execute_sql).

do $$
declare
  v_org uuid := '2650867b-88f8-4b53-9843-90d31817719a';  -- Test
  v_owner uuid := '6e821a54-25c7-4857-a217-127912996ec5'; -- organizations.created_by
  v_plan uuid := '175dffa4-868c-461a-9038-b9e00a3c3ba7';  -- subscription_plans starter
  v_ts timestamptz;
  v_checkout uuid;
  v_payment uuid;
  v_admin uuid;
begin
  if exists (select 1 from public.checkout_intents where converted_organization_id = v_org) then
    raise notice 'Backfill ya aplicado para Test; no se crea nada.';
    return;
  end if;

  select subscribed_at into v_ts from public.organization_subscriptions where organization_id = v_org;
  select id into v_admin from public.user_profiles where role = 'platform_admin' limit 1;

  -- 1) checkout_intents (estado terminal 'converted')
  insert into public.checkout_intents (
    public_token_hash, plan_id, plan_code_snapshot, plan_name_snapshot, billing_cycle,
    onboarding_fee_option_code, onboarding_fee_snapshot, discount_id, discount_snapshot,
    annual_discount_percent, business_name, ruc, razon_social, direccion, telefono,
    admin_email, billing_email, currency, amount_subtotal_usd, tax_usd, total_amount_usd,
    status, converted_auth_user_id, converted_organization_id, converted_at, expires_at, metadata,
    created_at, updated_at
  )
  values (
    md5(v_org::text || '-legacy-checkout') || md5(v_org::text || '-legacy-token'),
    v_plan, 'starter', 'Starter', 'monthly',
    'single',
    '{"code":"single","label":"1 pago único de $800 + IVA","payments":1,"plus_iva":true,"amount_usd":800}'::jsonb,
    null, '{}'::jsonb,
    0, 'Test', '1727033092001', 'Simplia S.A', 'Avenida Simon Bolivar', '0980267544',
    'simplia.social@gmail.com', 'simplia.social@gmail.com', 'USD', 949, 120, 1069,
    'converted', v_owner, v_org, v_ts, v_ts + interval '30 days',
    '{"source":"legacy_backfill","subscription_amount_usd":149,"onboarding_amount_usd":800,"discount_amount_usd":0}'::jsonb,
    v_ts, v_ts
  ) returning id into v_checkout;

  -- 2) payment_intents (pago inicial aprobado, manual_bank)
  insert into public.payment_intents (
    checkout_intent_id, organization_id, provider, status, provider_reference,
    currency, amount_subtotal_usd, tax_usd, total_amount_usd, approved_at, due_at, metadata,
    created_at, updated_at
  )
  values (
    v_checkout, v_org, 'manual_bank', 'approved', 'SL-BACKFILL-' || upper(substr(md5(v_org::text), 1, 10)),
    'USD', 949, 120, 1069, v_ts, v_ts + interval '7 days', '{"source":"legacy_backfill"}'::jsonb,
    v_ts, v_ts
  ) returning id into v_payment;

  -- 3) payment_reviews (aprobado)
  insert into public.payment_reviews (checkout_intent_id, payment_intent_id, review_status, reviewed_by, reviewed_at, metadata)
  values (v_checkout, v_payment, 'approved', v_admin, v_ts, '{"source":"legacy_backfill"}'::jsonb);

  -- 4) tax_documents (comprobante del pago inicial, pending_issue)
  insert into public.tax_documents (
    organization_id, checkout_intent_id, payment_intent_id, document_type, status,
    customer_ruc, customer_name, customer_email, customer_address, concept, currency,
    subtotal_usd, tax_usd, total_usd, metadata, created_at, updated_at
  )
  values (
    v_org, v_checkout, v_payment, 'invoice', 'pending_issue',
    '1727033092001', 'Simplia S.A', 'simplia.social@gmail.com', 'Avenida Simon Bolivar',
    'Pago inicial SimpliaLeads - Plan Starter', 'USD', 949, 120, 1069,
    '{"source":"legacy_backfill"}'::jsonb, v_ts, v_ts
  );

  -- 5) back-link suscripción + metadata de la organización
  update public.organization_subscriptions
     set source_checkout_intent_id = v_checkout,
         initial_payment_approved_at = coalesce(initial_payment_approved_at, v_ts)
   where organization_id = v_org;

  update public.organizations
     set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('source_checkout_intent_id', v_checkout::text)
   where id = v_org;

  raise notice 'Backfill de Test completado: checkout=%, payment=%', v_checkout, v_payment;
end $$;
