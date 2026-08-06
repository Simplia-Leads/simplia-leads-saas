-- Customer-facing invoice / comprobante de cobro (WS3). See
-- docs/billing/FACTURACION_AL_CLIENTE.md for the full model.
--
-- Reuses `public.tax_documents` (it already has subtotal/tax/total, customer
-- identity, and an RLS policy that already lets an org member read its own
-- rows — nothing in src/ used it before this). This migration adds:
--   - our OWN sequential number (`invoice_number`, INV-000001...), independent
--     of the SRI's own factura number (the existing `document_number` field,
--     still filled in by hand via admin_mark_tax_document_issued);
--   - due/period dates, a `line_items` snapshot, a `seller_snapshot` (so a
--     later change to Simplia's own fiscal data never rewrites an already-
--     issued document), and email-delivery tracking;
--   - `create_invoice_for_billing_period()`, called both by
--     `close_due_billing_periods()` (BEFORE payment, so the customer sees
--     "Amount due" ahead of time — see the design doc) and by
--     `approve_recurring_billing_payment()` (which now UPDATEs the existing
--     row instead of inserting a second one).
--
-- "Two titles, one record": src/domain/billing/invoice.ts's
-- `resolveInvoiceStage()` is the single source of truth for switching between
-- "Comprobante de cobro" (no SRI number yet) and "Factura" (admin registered
-- one) — nothing here encodes that decision twice.

-- ============================================================
-- 1. Our own invoice numbering (independent of the SRI's document_number).
-- ============================================================
create sequence if not exists public.tax_document_number_seq start with 1;

alter table public.tax_documents
    add column if not exists invoice_number text,
    add column if not exists due_date date,
    add column if not exists period_start date,
    add column if not exists period_end date,
    add column if not exists line_items jsonb not null default '[]'::jsonb,
    add column if not exists seller_snapshot jsonb not null default '{}'::jsonb,
    add column if not exists issued_at timestamptz,
    add column if not exists emailed_at timestamptz,
    add column if not exists email_message_id text;

-- Backfill any pre-existing row (there is exactly one today: Test 2's initial
-- payment tax_document) before the column becomes NOT NULL + UNIQUE.
update public.tax_documents
set invoice_number = 'INV-' || lpad(nextval('public.tax_document_number_seq')::text, 6, '0')
where invoice_number is null;

alter table public.tax_documents
    alter column invoice_number set default
        ('INV-' || lpad(nextval('public.tax_document_number_seq')::text, 6, '0')),
    alter column invoice_number set not null;

alter table public.tax_documents
    drop constraint if exists tax_documents_invoice_number_key;
alter table public.tax_documents
    add constraint tax_documents_invoice_number_key unique (invoice_number);

comment on column public.tax_documents.invoice_number is
    'Our own sequential id (INV-000001...), always present. NOT the SRI factura number — that is document_number, filled in by hand via admin_mark_tax_document_issued once Simplia actually emits the factura.';

-- ============================================================
-- 2. Seller data — private (never shown raw to a business), snapshotted onto
--    each document at creation time so a later edit here never rewrites an
--    already-issued document's "De:" block.
-- ============================================================
insert into public.billing_settings (key, value, is_public)
values (
    'invoice_seller',
    '{
      "legal_name": "SIMPLIA SERVICIOS S.A.S.",
      "tax_id": "1793224254001",
      "tax_id_country": "EC",
      "address": "Av. 10 de Agosto N19-86 y Rio de Janeiro, Quito, Ecuador",
      "email": "gerencia@simpliaconsulting.com",
      "phone": "0981494424"
    }'::jsonb,
    false
)
on conflict (key) do update
set value = excluded.value,
    is_public = false,
    updated_at = now();

-- ============================================================
-- 3. Private storage bucket. Deliberately its OWN bucket, not a reuse of
--    'payment-proofs' — that bucket's cleanup job
--    (cleanup_stale_checkout_requests) deletes objects out from under it.
--    No storage.objects SELECT policy for `authenticated`: access is ONLY
--    through the signed URL the Edge Function mints on demand (same pattern
--    as support-attachments/payment-proofs — see PANEL_DE_CONVERSACION.md's
--    "never window.open(await …)" gotcha for why the URL must be resolved
--    up front on the frontend).
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tax-documents', 'tax-documents', false, 5242880, array['application/pdf', 'application/xml'])
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================
-- 4. create_invoice_for_billing_period — idempotent (relies on the existing
--    partial unique index tax_documents_billing_period_uidx from
--    20260719120000_billing_hardening.sql). Tax treatment: EC customers get
--    the 15% IVA back-out (tax = total - subtotal, never subtotal * rate —
--    that is what keeps subtotal+tax within tax_documents_total_identity_
--    check's half-cent tolerance); every other country is treated as an
--    export of services (subtotal = total, tax = 0). Mirrors
--    src/domain/billing/invoice.ts's resolveTaxTreatment exactly.
-- ============================================================
create or replace function public.create_invoice_for_billing_period(p_period_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    period_row public.organization_billing_periods%rowtype;
    profile_row public.organization_billing_profiles%rowtype;
    seller jsonb;
    existing_id uuid;
    new_id uuid;
    v_country text;
    v_subtotal numeric(10,2);
    v_tax numeric(10,2);
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede generar comprobantes de cobro.';
    end if;

    select id into existing_id
    from public.tax_documents
    where billing_period_id = p_period_id;
    if existing_id is not null then
        return existing_id;
    end if;

    select * into period_row
    from public.organization_billing_periods
    where id = p_period_id;
    if period_row.id is null then
        raise exception 'El período % no existe.', p_period_id;
    end if;

    select * into profile_row
    from public.organization_billing_profiles
    where organization_id = period_row.organization_id;
    if profile_row.organization_id is null then
        raise exception 'La organización % no tiene perfil de facturación; no se puede generar el comprobante.', period_row.organization_id;
    end if;

    select value into seller from public.billing_settings where key = 'invoice_seller';

    v_country := upper(coalesce(nullif(trim(profile_row.tax_id_country), ''), 'EC'));
    if v_country = 'EC' then
        v_subtotal := round(period_row.total_amount_usd / 1.15, 2);
        v_tax := round(period_row.total_amount_usd - v_subtotal, 2);
    else
        v_subtotal := period_row.total_amount_usd;
        v_tax := 0;
    end if;

    insert into public.tax_documents (
        organization_id, billing_period_id, document_type, status,
        customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
        concept, subtotal_usd, tax_usd, total_usd,
        due_date, period_start, period_end, seller_snapshot, metadata
    )
    values (
        period_row.organization_id, period_row.id, 'invoice', 'pending_issue',
        coalesce(profile_row.tax_id, profile_row.ruc), v_country,
        profile_row.razon_social, profile_row.billing_email, profile_row.direccion,
        format('Mensualidad SimpliaLeads - Plan %s', period_row.plan_code),
        v_subtotal, v_tax, period_row.total_amount_usd,
        period_row.period_end::date + 7, period_row.period_start::date, period_row.period_end::date,
        coalesce(seller, '{}'::jsonb),
        jsonb_build_object('source', 'create_invoice_for_billing_period')
    )
    on conflict (billing_period_id) where billing_period_id is not null do nothing
    returning id into new_id;

    if new_id is null then
        select id into new_id from public.tax_documents where billing_period_id = p_period_id;
    end if;

    return new_id;
end;
$$;

revoke execute on function public.create_invoice_for_billing_period(uuid) from public, anon, authenticated;
grant execute on function public.create_invoice_for_billing_period(uuid) to service_role;

-- ============================================================
-- 5. close_due_billing_periods() now generates the invoice at period close —
--    BEFORE payment, so the customer sees "Amount due" ahead of time, like
--    the OpenAI invoice this feature is modeled on. Wrapped in its own
--    exception sub-block: a bad/missing billing profile must NEVER roll back
--    the period close itself — a missing invoice is recoverable by the
--    05:20 sweep (generate_pending_invoices), but a subscription whose
--    next_renewal_at never advanced is not. Body otherwise IDENTICAL to
--    20260710120000_payments_onboarding_gate.sql's definition.
-- ============================================================
create or replace function public.close_due_billing_periods()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    period_mode text;
    wpp_mode text;
    sub record;
    plan record;
    leads_count integer;
    included_leads integer;
    extra_count integer;
    extras_amount numeric(10,2);
    wpp_count integer;
    included_wpp integer;
    wpp_extra_count integer;
    wpp_extras_amount numeric(10,2);
    base_amount numeric(10,2);
    next_interval interval;
    closed_count integer := 0;
    v_period_id uuid;
begin
    period_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'billing_period'),
        'subscription_anniversary'
    );
    if period_mode <> 'subscription_anniversary' then
        raise notice 'close_due_billing_periods: unsupported billing_period mode %, skipping', period_mode;
        return 0;
    end if;

    wpp_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'whatsapp_message_counting'),
        'outgoing_whatsapp'
    );

    perform public.run_qualified_leads_metering();

    for sub in
        select s.*
        from public.organization_subscriptions s
        where s.next_renewal_at <= now()
          and s.status in ('active', 'past_due')
        order by s.next_renewal_at
        for update of s skip locked
    loop
        select * into plan
        from public.subscription_plans
        where id = sub.plan_id;

        if plan is null then
            raise notice 'close_due_billing_periods: subscription % has no plan, skipping', sub.id;
            continue;
        end if;

        if coalesce(sub.billing_cycle, 'monthly') = 'annual' then
            next_interval := interval '1 year';
            base_amount := coalesce(
                plan.annual_price_usd,
                round(plan.monthly_price_usd * 12 * (1 - coalesce(plan.annual_discount_percent, 0) / 100), 2)
            );
            included_leads := plan.included_qualified_leads * 12;
            included_wpp := plan.included_whatsapp_messages * 12;
        else
            next_interval := interval '1 month';
            base_amount := plan.monthly_price_usd;
            included_leads := plan.included_qualified_leads;
            included_wpp := plan.included_whatsapp_messages;
        end if;

        select count(*) into leads_count
        from public.billing_qualified_leads bql
        where bql.organization_id = sub.organization_id
          and bql.first_qualified_at >= sub.current_period_start
          and bql.first_qualified_at < sub.next_renewal_at;

        extra_count := greatest(0, leads_count - included_leads);
        extras_amount := round(extra_count * plan.extra_lead_price_usd, 2);

        if wpp_mode = 'outgoing_whatsapp' then
            wpp_count := public.count_whatsapp_messages(sub.organization_id, sub.current_period_start, sub.next_renewal_at);
        else
            raise notice 'close_due_billing_periods: unsupported whatsapp_message_counting mode %, counting 0', wpp_mode;
            wpp_count := 0;
        end if;
        wpp_extra_count := greatest(0, wpp_count - included_wpp);
        wpp_extras_amount := round(wpp_extra_count * plan.extra_whatsapp_message_price_usd, 2);

        insert into public.organization_billing_periods (
            organization_id, period_start, period_end,
            plan_code, plan_snapshot,
            included_qualified_leads, qualified_leads_count, extra_leads,
            base_price_usd, extra_lead_price_usd, extras_amount_usd,
            included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages,
            extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd,
            total_amount_usd
        )
        values (
            sub.organization_id, sub.current_period_start, sub.next_renewal_at,
            plan.code, to_jsonb(plan) || jsonb_build_object('billing_cycle', coalesce(sub.billing_cycle, 'monthly')),
            included_leads, leads_count, extra_count,
            base_amount, plan.extra_lead_price_usd, extras_amount,
            included_wpp, wpp_count, wpp_extra_count,
            plan.extra_whatsapp_message_price_usd, wpp_extras_amount,
            round(base_amount + extras_amount + wpp_extras_amount, 2)
        )
        on conflict (organization_id, period_start) do nothing
        returning id into v_period_id;

        if v_period_id is null then
            select id into v_period_id
            from public.organization_billing_periods
            where organization_id = sub.organization_id and period_start = sub.current_period_start;
        end if;

        if v_period_id is not null then
            begin
                perform public.create_invoice_for_billing_period(v_period_id);
            exception when others then
                raise notice 'close_due_billing_periods: no se pudo generar el comprobante para el período % (org %): %',
                    v_period_id, sub.organization_id, sqlerrm;
            end;
        end if;

        update public.organization_subscriptions
        set current_period_start = sub.next_renewal_at,
            next_renewal_at = sub.next_renewal_at + next_interval,
            updated_at = now()
        where id = sub.id;

        closed_count := closed_count + 1;
    end loop;

    return closed_count;
end;
$$;

revoke execute on function public.close_due_billing_periods() from public, anon, authenticated;
grant execute on function public.close_due_billing_periods() to service_role;

-- ============================================================
-- 6. approve_recurring_billing_payment() now UPDATEs the invoice created at
--    period close instead of inserting a second one (the tax_documents row
--    already exists by the time a payment gets approved). Body otherwise
--    IDENTICAL to 20260725160000_recurring_dunning_v2.sql's definition.
-- ============================================================
create or replace function public.approve_recurring_billing_payment(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid default null,
    p_internal_comment text default null,
    p_source text default 'recurring_manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    payment_row public.payment_intents%rowtype;
    period_row public.organization_billing_periods%rowtype;
    subscription_row public.organization_subscriptions%rowtype;
    billing_profile_row public.organization_billing_profiles%rowtype;
    already_approved boolean := false;
    was_dunning_suspended boolean := false;
begin
    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if payment_row.id is null or payment_row.billing_period_id is null then
        raise exception 'El intento no pertenece a un período recurrente.';
    end if;

    select * into period_row
    from public.organization_billing_periods
    where id = payment_row.billing_period_id
    for update;
    if period_row.id is null then
        raise exception 'El período recurrente no existe.';
    end if;

    select * into subscription_row
    from public.organization_subscriptions
    where organization_id = period_row.organization_id
    for update;
    was_dunning_suspended := coalesce(
        subscription_row.status = 'suspended'
        and coalesce((subscription_row.metadata ->> 'billing_dunning')::boolean, false),
        false
    );

    already_approved := payment_row.status = 'approved' or period_row.payment_status = 'paid';
    if not already_approved then
        if payment_row.status <> 'pending_review'
           and not (
               payment_row.provider = 'payphone'
               and payment_row.metadata ->> 'verified_by' = 'server'
           ) then
            raise exception 'El pago no está listo para aprobación.';
        end if;

        update public.payment_intents
        set status = 'approved',
            approved_at = coalesce(approved_at, now()),
            updated_at = now()
        where id = payment_row.id;

        update public.payment_proofs
        set status = 'approved'
        where payment_intent_id = payment_row.id
          and status = 'under_review';

        update public.organization_billing_periods
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, p_reviewer_user_id),
            payment_note = coalesce(nullif(trim(p_internal_comment), ''), 'Pago recurrente aprobado por Simplia.')
        where id = period_row.id;

        if not exists (
            select 1 from public.payment_reviews
            where payment_intent_id = payment_row.id
              and review_status = 'approved'
        ) then
            insert into public.payment_reviews (
                payment_intent_id, checkout_intent_id, reviewed_by,
                review_status, internal_comment, visible_comment, metadata
            )
            values (
                payment_row.id, null, p_reviewer_user_id,
                'approved', nullif(trim(p_internal_comment), ''), null,
                jsonb_build_object('source', p_source)
            );
        end if;

        update public.billing_dunning_holds
        set status = 'released',
            released_at = now(),
            released_by = p_reviewer_user_id,
            release_reason = 'Pago aprobado.'
        where billing_period_id = period_row.id
          and status = 'active';

        update public.billing_notification_deliveries
        set status = 'suppressed',
            locked_at = null,
            next_attempt_at = null,
            last_error = 'Suprimido porque el pago fue aprobado.'
        where billing_period_id = period_row.id
          and status in ('queued', 'processing', 'failed');

        update public.billing_charge_attempts
        set result = 'canceled',
            executed_at = coalesce(executed_at, now()),
            error_message = 'Pago confirmado por otra vía.'
        where billing_period_id = period_row.id
          and result in ('scheduled', 'processing');

        select * into billing_profile_row
        from public.organization_billing_profiles
        where organization_id = period_row.organization_id;

        -- The invoice already exists (created at period close by
        -- create_invoice_for_billing_period). Link it to this payment; only
        -- fall back to inserting a fresh one for pre-existing periods that
        -- closed before this migration shipped and therefore have none.
        if exists (select 1 from public.tax_documents where billing_period_id = period_row.id) then
            update public.tax_documents
            set payment_intent_id = coalesce(payment_intent_id, payment_row.id),
                metadata = metadata || jsonb_build_object('approved_source', p_source)
            where billing_period_id = period_row.id;
        elsif not exists (
            select 1 from public.tax_documents where payment_intent_id = payment_row.id
        ) then
            insert into public.tax_documents (
                billing_period_id, payment_intent_id, organization_id, status,
                customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
                concept, subtotal_usd, tax_usd, total_usd, metadata
            )
            values (
                period_row.id, payment_row.id, period_row.organization_id, 'pending_issue',
                coalesce(billing_profile_row.tax_id, billing_profile_row.ruc),
                upper(coalesce(nullif(trim(billing_profile_row.tax_id_country), ''), 'EC')),
                billing_profile_row.razon_social,
                billing_profile_row.billing_email, billing_profile_row.direccion,
                format('Mensualidad SimpliaLeads - Plan %s', period_row.plan_code),
                payment_row.amount_subtotal_usd, payment_row.tax_usd,
                payment_row.total_amount_usd,
                jsonb_build_object('source', p_source)
            );
        end if;
    end if;

    return jsonb_build_object(
        'ok', true,
        'paymentIntentId', payment_row.id,
        'billingPeriodId', period_row.id,
        'organizationId', period_row.organization_id,
        'alreadyApproved', already_approved,
        'wasDunningSuspended', was_dunning_suspended
    );
end;
$$;

revoke execute on function public.approve_recurring_billing_payment(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.approve_recurring_billing_payment(uuid, uuid, text, text)
    to service_role;

-- ============================================================
-- 7. New cron, 10 minutes after billing-close-due-periods (05:10 UTC). A
--    Resend outage or a slow PDF render must never block period close — that
--    is why invoice EMAILING is a separate job from invoice GENERATION
--    (generation already happened synchronously inside close_due_billing_
--    periods; this sweep only catches stragglers and sends the emails).
--    Mirrors the enqueue_usage_alerts()/usage-alerts-sweep split.
-- ============================================================
do $unschedule$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'billing-generate-invoices'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end;
$unschedule$;

select cron.schedule(
    'billing-generate-invoices',
    '20 5 * * *',
    $cron$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url')
            || '/functions/v1/payments-onboarding-api',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer '
                || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{"action":"generate_pending_invoices","limit":25}'::jsonb,
        timeout_milliseconds := 120000
    ) as request_id;
    $cron$
)
where not exists (
    select 1 from cron.job where jobname = 'billing-generate-invoices'
);
