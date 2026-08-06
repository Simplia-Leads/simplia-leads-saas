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
-- INV-5: identificación fiscal de todo billing_profile pasa is_valid_tax_id
-- (EC delega al validador SRI original; el resto usa el shape genérico).
-- Ecuador sigue el mismo validador de siempre — is_valid_ec_ruc no cambió.
select 'INV-5 tax_id billing_profile invalido', organization_id::text
from public.organization_billing_profiles
where tax_id is not null and not public.is_valid_tax_id(tax_id, tax_id_country)

union all
-- INV-6: paridad is_valid_ec_ruc()/is_valid_tax_id() con el dominio TS — muestras conocidas.
select 'INV-6 is_valid_ec_ruc/is_valid_tax_id paridad', label
from (values
    ('valido-juridico-1790010937001', public.is_valid_ec_ruc('1790010937001'), true),
    ('valido-natural-1727033092001',  public.is_valid_ec_ruc('1727033092001'), true),
    ('invalido-provincia-8827033092001', public.is_valid_ec_ruc('8827033092001'), false),
    ('invalido-longitud-123',          public.is_valid_ec_ruc('123'), false),
    ('invalido-sufijo-1727033092000',  public.is_valid_ec_ruc('1727033092000'), false),
    ('tax_id-ec-valido',    public.is_valid_tax_id('1790010937001', 'EC'), true),
    ('tax_id-ec-invalido',  public.is_valid_tax_id('1234567890123', 'EC'), false),
    ('tax_id-co-valido',    public.is_valid_tax_id('900123456-7', 'CO'), true),
    ('tax_id-co-invalido',  public.is_valid_tax_id('AB', 'CO'), false),
    ('tax_id-mx-valido',    public.is_valid_tax_id('ABC010101AB1', 'MX'), true),
    ('tax_id-vacio-rechazado', public.is_valid_tax_id('', 'EC'), false)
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
where max_redemptions is not null and redeemed_count > max_redemptions

union all
-- INV-9: todo pago PayPhone aprobado tiene EXACTAMENTE 1 tax_document (approveCheckoutPayment lo
--        crea al aprobar, aun antes de que el checkout se convierta — más fuerte que INV-1 aquí).
select 'INV-9 payphone aprobado sin/duplicado tax_document', p.id::text
from public.payment_intents p
where p.provider = 'payphone' and p.status = 'approved'
  and (select count(*) from public.tax_documents t where t.payment_intent_id = p.id) <> 1

union all
-- INV-10: todo pago PayPhone aprobado deja rastro de CÓMO se verificó (metadata.verified_by:
--         server / client / webhook_payload). Auditoría de la concesión del puente (SL-PMO-003).
select 'INV-10 payphone aprobado sin verified_by', p.id::text
from public.payment_intents p
where p.provider = 'payphone' and p.status = 'approved'
  and coalesce(nullif(p.metadata->>'verified_by', ''), '') = ''

union all
-- INV-11: ningún intent PayPhone huérfano — created/awaiting_payment con due_at vencido. Debe ser 0
--         gracias a expire_stale_payphone_intents() (cron 15 min + lazy al listar). Ver §13.8.
select 'INV-11 payphone intent huerfano vencido', p.id::text
from public.payment_intents p
where p.provider = 'payphone'
  and p.status in ('created', 'awaiting_payment')
  and p.due_at is not null and p.due_at < now()

union all
-- INV-12: todo pago aprobado deja rastro de decisión — al menos 1 payment_review (aplica también a
--         los auto-aprobados de PayPhone, que crean su review vía approveCheckoutPayment).
select 'INV-12 pago aprobado sin payment_review', p.id::text
from public.payment_intents p
where p.status = 'approved'
  and not exists (select 1 from public.payment_reviews r where r.payment_intent_id = p.id)

union all
-- INV-13: todo checkout 'converted' back-linkea a la organización que creó.
select 'INV-13 checkout converted sin converted_organization_id', c.id::text
from public.checkout_intents c
where c.status = 'converted' and c.converted_organization_id is null

union all
-- INV-14: toda factura 'issued' tiene número de documento y fecha de emisión (registro SRI completo).
select 'INV-14 tax_document issued sin numero/fecha', t.id::text
from public.tax_documents t
where t.status = 'issued'
  and (coalesce(t.document_number, '') = '' or t.issue_date is null)

union all
-- INV-15: toda suscripción activa tiene su perfil de facturación (identificación fiscal) — provisionado por handle_new_user.
select 'INV-15 subscription active sin billing_profile', s.organization_id::text
from public.organization_subscriptions s
where s.status = 'active'
  and not exists (select 1 from public.organization_billing_profiles b where b.organization_id = s.organization_id)

union all
-- INV-16: ningún comprobante huérfano (payment_proof sin su payment_intent).
select 'INV-16 payment_proof huerfano', pp.id::text
from public.payment_proofs pp
where not exists (select 1 from public.payment_intents p where p.id = pp.payment_intent_id)

union all
-- INV-17: una prueba no convertida todavía NO es cliente contable.
select 'INV-17 trial no convertido con subscription/billing_profile', t.organization_id::text
from public.organization_trials t
where t.status <> 'converted'
  and (
    exists (select 1 from public.organization_subscriptions s where s.organization_id = t.organization_id)
    or exists (select 1 from public.organization_billing_profiles b where b.organization_id = t.organization_id)
  )

union all
-- INV-18: conversión completa y única: subscription + perfil + pago aprobado + documento tributario.
select 'INV-18 trial convertido incompleto/duplicado', t.organization_id::text
from public.organization_trials t
where t.status = 'converted'
  and (
    (select count(*) from public.organization_subscriptions s where s.organization_id = t.organization_id) <> 1
    or (select count(*) from public.organization_billing_profiles b where b.organization_id = t.organization_id) <> 1
    or (
      select count(*)
      from public.checkout_intents c
      join public.payment_intents p on p.checkout_intent_id = c.id and p.status = 'approved'
      where c.organization_id = t.organization_id and c.checkout_kind = 'trial_conversion'
    ) <> 1
    or (
      select count(*)
      from public.tax_documents d
      join public.checkout_intents c on c.id = d.checkout_intent_id
      where c.organization_id = t.organization_id and c.checkout_kind = 'trial_conversion'
    ) <> 1
  )

union all
-- INV-19: un pago protegido jamás aparece entre candidatos de purga.
select 'INV-19 pago en revision candidato a purga', c.organization_id::text
from public.list_trial_cleanup_candidates() c
where exists (
    select 1
    from public.checkout_intents ci
    join public.payment_intents p on p.checkout_intent_id = ci.id
    where ci.organization_id = c.organization_id
      and ci.checkout_kind = 'trial_conversion'
      and p.status in ('approved', 'pending_review')
)

union all
-- INV-20: el registro antifraude guarda solo HMAC SHA-256 hex, nunca datos legibles.
-- email_fingerprint es LA llave desde 20260807130000 (docs/business/SL-PMO-012);
-- ruc_fingerprint queda nullable durante la coexistencia (columna eliminada en
-- 20260808120000_tax_id_contract.sql) — solo se exige el formato cuando existe.
select 'INV-20 fingerprint antifraude invalido/PII', id::text
from public.trial_identity_registry
where email_fingerprint !~ '^[0-9a-f]{64}$'
   or (ruc_fingerprint is not null and ruc_fingerprint !~ '^[0-9a-f]{64}$')
   or metadata ?| array['ruc', 'email', 'admin_email', 'billing_email', 'tax_id']

union all
-- INV-21: Produbanco es la única cuenta activa y tiene todos los datos aprobados.
select 'INV-21 cuenta bancaria activa distinta/incompleta', coalesce(id::text, 'bank-count')
from public.payment_bank_accounts
where is_active
  and (
    bank_name <> 'Produbanco'
    or account_type <> 'Cuenta Pro Pyme'
    or account_number <> '27059090729'
    or holder_name <> 'SIMPLIA SERVICIOS S.A.S.'
    or holder_tax_id <> '1793224254001'
    or email <> 'gerencia@simpliaconsulting.com'
    or phone <> '0981494424'
  )

union all
select 'INV-21 cuenta bancaria activa distinta/incompleta', 'active-count'
where (select count(*) from public.payment_bank_accounts where is_active) <> 1

union all
select 'INV-21 fallback bancario distinto/incompleto', key
from public.billing_settings
where key = 'payment_bank_account_public'
  and row(
    value ->> 'bank',
    value ->> 'account_type',
    value ->> 'account_number',
    value ->> 'account_holder',
    value ->> 'tax_id',
    value ->> 'email',
    value ->> 'phone'
  ) is distinct from row(
    'Produbanco',
    'Cuenta Pro Pyme',
    '27059090729',
    'SIMPLIA SERVICIOS S.A.S.',
    '1793224254001',
    'gerencia@simpliaconsulting.com',
    '0981494424'
  )

union all
select 'INV-21 fallback bancario distinto/incompleto', 'missing-setting'
where not exists (
    select 1 from public.billing_settings where key = 'payment_bank_account_public'
)

union all
-- INV-22: no se aceptan nuevos datos live de n8n sin trazabilidad completa.
select 'INV-22 n8n live sin organization/project', ref
from (
    select 'error:' || id::text as ref from public.n8n_error_logs where organization_id is null or bre_project_id is null
    union all
    select 'chat:' || id::text from public.n8n_chat_histories where organization_id is null or bre_project_id is null
    union all
    select 'followup:' || id::text from public.n8n_followups_sent where organization_id is null or bre_project_id is null
    union all
    select 'appointment:' || id::text from public.scheduled_appointments where organization_id is null or bre_project_id is null
) orphaned_n8n

union all
-- INV-23: el choke point operativo nunca concede acceso a una prueba vencida.
select 'INV-23 trial vencido conserva acceso operativo', t.organization_id::text
from public.organization_trials t
where t.status <> 'converted'
  and t.trial_started_at is not null
  and t.trial_ends_at <= now()
  and public.organization_has_operational_access(t.organization_id)

union all
-- INV-24: el número propio de comprobante (INV-000001...) siempre tiene el formato esperado.
-- NO es el número de la factura del SRI (document_number, texto libre, sin formato fijo).
select 'INV-24 invoice_number con formato invalido', id::text
from public.tax_documents
where invoice_number !~ '^INV-\d{6}$'

union all
-- INV-25: un comprobante de cliente fuera de Ecuador nunca lleva IVA (exportación de servicios).
select 'INV-25 tax_document no-EC con IVA', id::text
from public.tax_documents
where upper(coalesce(customer_tax_id_country, 'EC')) <> 'EC'
  and tax_usd <> 0

union all
-- INV-26: todo período cerrado hace más de 24h tiene su comprobante — generado sincrónicamente
-- por create_invoice_for_billing_period() dentro de close_due_billing_periods(); si falta, algo
-- rompió esa llamada (o generate_pending_invoices no ha corrido su barrido de las 05:20 UTC).
select 'INV-26 billing_period sin tax_document', p.id::text
from public.organization_billing_periods p
where p.created_at < now() - interval '24 hours'
  and not exists (select 1 from public.tax_documents t where t.billing_period_id = p.id);
