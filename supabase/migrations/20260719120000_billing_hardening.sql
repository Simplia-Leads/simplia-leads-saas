-- Billing/payments schema hardening
--
-- El esquema de facturación ya es sólido (estados con CHECK, FKs, uniques anti-duplicado).
-- Esta migración cierra los huecos reales encontrados en la auditoría. Todos los cambios son
-- ADITIVOS y se verificó contra los datos de producción que 0 filas los violan antes de aplicar.
-- Idempotente: guards por catálogo (pg_constraint / IF NOT EXISTS) para re-ejecución segura.

-- 1) tax_documents: sin unicidad por pago -> permitía doble emisión a nivel BDD
--    (el bug de re-aprobación sólo estaba guardado en app). Índices parciales únicos.
create unique index if not exists tax_documents_payment_intent_uidx
    on public.tax_documents (payment_intent_id)
    where payment_intent_id is not null;

create unique index if not exists tax_documents_billing_period_uidx
    on public.tax_documents (billing_period_id)
    where billing_period_id is not null;

-- 2) tax_documents: identidad contable de un comprobante fiscal emitido (total = subtotal + IVA).
--    Sólo se aplica a tax_documents (documento fiscal que SIEMPRE debe cuadrar), NO a
--    checkout_intents/payment_intents, donde la math de descuentos con clamp max(0,...) puede
--    recortar subtotal y total de forma asimétrica (ver createCheckoutIntent). Tolerancia de
--    redondeo de medio centavo.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tax_documents_total_identity_check') then
    alter table public.tax_documents
      add constraint tax_documents_total_identity_check
      check (abs(total_usd - (subtotal_usd + tax_usd)) <= 0.005);
  end if;
end $$;

-- 3) organization_billing_periods: a diferencia de checkout/payment, sus montos/contadores no
--    tenían CHECK >= 0, ni orden temporal period_end > period_start.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'organization_billing_periods_nonneg_check') then
    alter table public.organization_billing_periods
      add constraint organization_billing_periods_nonneg_check
      check (
        base_price_usd >= 0 and extra_lead_price_usd >= 0 and extras_amount_usd >= 0
        and total_amount_usd >= 0 and whatsapp_extras_amount_usd >= 0
        and extra_whatsapp_message_price_usd >= 0
        and included_qualified_leads >= 0 and qualified_leads_count >= 0 and extra_leads >= 0
        and included_whatsapp_messages >= 0 and whatsapp_messages_count >= 0 and extra_whatsapp_messages >= 0
      );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'organization_billing_periods_span_check') then
    alter table public.organization_billing_periods
      add constraint organization_billing_periods_span_check
      check (period_end > period_start);
  end if;
end $$;

-- 4) billing_discounts: no había tope de canje a nivel BDD.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'billing_discounts_within_cap_check') then
    alter table public.billing_discounts
      add constraint billing_discounts_within_cap_check
      check (max_redemptions is null or redeemed_count <= max_redemptions);
  end if;
end $$;

-- 4b) Endurecer el RPC de canje: nunca incrementa por encima del tope (no depende de que el
--     CHECK levante error, que createCheckoutIntent sólo loguea). Respeta la firma/grants previos.
create or replace function public.increment_discount_redemption(p_discount_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
    update public.billing_discounts
    set redeemed_count = redeemed_count + 1, updated_at = now()
    where id = p_discount_id
      and (max_redemptions is null or redeemed_count < max_redemptions);
$$;

revoke execute on function public.increment_discount_redemption(uuid) from public, anon, authenticated;
grant execute on function public.increment_discount_redemption(uuid) to service_role;

-- 5) subscription_plans: las columnas de WhatsApp no tenían CHECK >= 0 (las de leads sí).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'subscription_plans_whatsapp_nonneg_check') then
    alter table public.subscription_plans
      add constraint subscription_plans_whatsapp_nonneg_check
      check (included_whatsapp_messages >= 0 and extra_whatsapp_message_price_usd >= 0);
  end if;
end $$;
