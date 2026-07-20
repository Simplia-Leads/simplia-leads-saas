-- White-box billing/payments invariants — READ-ONLY, seguro en producción.
--
-- Cada fila devuelta por la UNION es una violación. El resultado esperado es CERO filas.
-- Ejecutar con service-role (MCP execute_sql / SQL editor). No modifica datos.
--
-- Las pruebas de FUNCIONES con efectos (close_due_billing_periods, run_qualified_leads_metering,
-- count_whatsapp_messages con datos sembrados) NO van aquí: requieren seed + cleanup y deben
-- correr en STAGING, no en prod. Ver docs/BILLING_PAYMENTS_TEST_PLAN.md §caja blanca SQL.

-- INV-1: todo pago aprobado sobre un checkout convertido tiene EXACTAMENTE 1 tax_document.
select 'INV-1 approved payment sin/duplicado tax_document' as invariant, p.id::text as ref
from public.payment_intents p
join public.checkout_intents c on c.id = p.checkout_intent_id and c.status = 'converted'
where p.status = 'approved'
  and (select count(*) from public.tax_documents t where t.payment_intent_id = p.id) <> 1

union all
-- INV-2: toda suscripción con source_checkout_intent_id apunta a un checkout 'converted'
--        que back-linkea a la MISMA organización.
select 'INV-2 subscription<->checkout back-link roto', s.organization_id::text
from public.organization_subscriptions s
join public.checkout_intents c on c.id = s.source_checkout_intent_id
where s.source_checkout_intent_id is not null
  and (c.status <> 'converted' or c.converted_organization_id is distinct from s.organization_id)

union all
-- INV-3: ninguna organización con más de una suscripción (garantizado por UNIQUE, regresión).
select 'INV-3 org con >1 subscription', organization_id::text
from public.organization_subscriptions
group by organization_id having count(*) > 1

union all
-- INV-4: comprobante fiscal debe cuadrar total = subtotal + IVA (garantizado por CHECK nuevo).
select 'INV-4 tax_document no cuadra', id::text
from public.tax_documents
where abs(total_usd - (subtotal_usd + tax_usd)) > 0.005

union all
-- INV-5: RUC de todo billing_profile pasa el validador SRI de la BDD.
select 'INV-5 RUC billing_profile invalido', organization_id::text
from public.organization_billing_profiles
where not public.is_valid_ec_ruc(ruc)

union all
-- INV-6: paridad is_valid_ec_ruc() con el dominio TS — muestras conocidas.
select 'INV-6 is_valid_ec_ruc paridad', label
from (values
    ('valido-juridico-1790010937001', public.is_valid_ec_ruc('1790010937001'), true),
    ('valido-natural-1727033092001',  public.is_valid_ec_ruc('1727033092001'), true),
    ('invalido-provincia-8827033092001', public.is_valid_ec_ruc('8827033092001'), false),
    ('invalido-longitud-123',          public.is_valid_ec_ruc('123'), false),
    ('invalido-sufijo-1727033092000',  public.is_valid_ec_ruc('1727033092000'), false)
) as t(label, got, want)
where got is distinct from want

union all
-- INV-7: todo payment_intent aprobado con org tiene esa org existente (FK), y su checkout NOT NULL.
select 'INV-7 payment aprobado con checkout/org inconsistente', p.id::text
from public.payment_intents p
where p.status = 'approved'
  and (p.checkout_intent_id is null
       or (p.organization_id is not null and not exists (select 1 from public.organizations o where o.id = p.organization_id)))

union all
-- INV-8: descuentos nunca por encima de su tope (garantizado por CHECK nuevo).
select 'INV-8 discount sobre tope', id::text
from public.billing_discounts
where max_redemptions is not null and redeemed_count > max_redemptions;
