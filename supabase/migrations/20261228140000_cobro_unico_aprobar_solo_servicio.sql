-- Aprobar el pago de la segunda cuota comprueba dentro quién la llama y congela el emisor de su factura
-- (Codex, PR #167, 2026-12-28).
--
-- `approve_one_time_charge_payment` es security definer y solo se concedía a service_role, pero, a diferencia de sus
-- vecinas (`issue_one_time_charge`, `void_one_time_charge`, `admin_reopen_payment_review_state`), no comprobaba
-- `auth.role()` en el cuerpo. Si alguien vuelve a conceder EXECUTE a `authenticated` (un `grant ... to authenticated`
-- olvidado, un cambio de privilegios por defecto), cualquier usuario con sesión podría marcar pagado un cobro con un
-- intento ya en revisión. Esta migración copia la función de 20261215121000 tal cual y le agrega la misma guarda que
-- sus vecinas. Con `auth.role()` nulo (pg_cron o Postgres directo) la condición es nula y la llamada sigue, igual que
-- en ellas.
--
-- Además, la factura que crea la aprobación guarda el emisor (`seller_snapshot`) con las claves que lee la app
-- (legalName, taxId, taxIdCountry, address, email, phone), como el pago inicial: antes quedaba `{}` y la factura
-- mostraba los datos fiscales de Simplia del momento en que se abre, no los del día en que se creó. Lo que falte en
-- billing_settings.invoice_seller se completa al leer, con los mismos respaldos de siempre.
--
-- No se edita la migración original: pruebas ya la aplicó.

create or replace function public.approve_one_time_charge_payment(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid default null,
    p_internal_comment text default null,
    p_source text default 'one_time_manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    payment_row public.payment_intents%rowtype;
    charge_row public.organization_one_time_charges%rowtype;
    subscription_row public.organization_subscriptions%rowtype;
    billing_profile_row public.organization_billing_profiles%rowtype;
    already_approved boolean := false;
    was_dunning_suspended boolean := false;
    seller_setting jsonb;
begin
    -- Solo el servidor aprueba un pago: la llamada directa de un usuario con sesión queda fuera aunque alguien
    -- vuelva a conceder EXECUTE por error (security definer no está protegida por RLS).
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if payment_row.id is null or payment_row.one_time_charge_id is null then
        raise exception 'El intento no pertenece a un cobro único.';
    end if;

    select * into charge_row
    from public.organization_one_time_charges
    where id = payment_row.one_time_charge_id
    for update;
    if charge_row.id is null then
        raise exception 'El cobro no existe.';
    end if;

    select * into subscription_row
    from public.organization_subscriptions
    where organization_id = charge_row.organization_id
    for update;
    was_dunning_suspended := coalesce(
        subscription_row.status = 'suspended'
        and coalesce((subscription_row.metadata ->> 'billing_dunning')::boolean, false),
        false
    );

    already_approved := payment_row.status = 'approved' or charge_row.status = 'paid';
    if not already_approved then
        if charge_row.status = 'void' then
            raise exception 'El cobro fue anulado; este pago no se puede aprobar.';
        end if;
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

        update public.organization_one_time_charges
        set status = 'paid',
            paid_at = coalesce(paid_at, now()),
            dunning_paused_until = null
        where id = charge_row.id;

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

        update public.billing_notification_deliveries
        set status = 'suppressed',
            locked_at = null,
            next_attempt_at = null,
            last_error = 'Suprimido porque el pago fue aprobado.'
        where one_time_charge_id = charge_row.id
          and status in ('queued', 'processing', 'failed');

        select * into billing_profile_row
        from public.organization_billing_profiles
        where organization_id = charge_row.organization_id;

        select value into seller_setting from public.billing_settings where key = 'invoice_seller';

        if not exists (
            select 1 from public.tax_documents
            where one_time_charge_id = charge_row.id or payment_intent_id = payment_row.id
        ) then
            insert into public.tax_documents (
                one_time_charge_id, payment_intent_id, organization_id, status,
                customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
                concept, subtotal_usd, tax_usd, total_usd, seller_snapshot, metadata
            )
            values (
                charge_row.id, payment_row.id, charge_row.organization_id, 'pending_issue',
                billing_profile_row.tax_id,
                upper(coalesce(nullif(trim(billing_profile_row.tax_id_country), ''), 'EC')),
                billing_profile_row.razon_social,
                billing_profile_row.billing_email, billing_profile_row.direccion,
                'Onboarding SimpliaLeads - Segunda cuota (entrega de MVP)',
                payment_row.amount_subtotal_usd, payment_row.tax_usd,
                payment_row.total_amount_usd,
                jsonb_build_object(
                    'legalName', nullif(trim(seller_setting ->> 'legal_name'), ''),
                    'taxId', nullif(trim(seller_setting ->> 'tax_id'), ''),
                    'taxIdCountry', nullif(trim(seller_setting ->> 'tax_id_country'), ''),
                    'address', nullif(trim(seller_setting ->> 'address'), ''),
                    'email', nullif(trim(seller_setting ->> 'email'), ''),
                    'phone', nullif(trim(seller_setting ->> 'phone'), '')
                ),
                jsonb_build_object('source', p_source, 'one_time_charge_id', charge_row.id)
            );
        end if;
    end if;

    return jsonb_build_object(
        'ok', true,
        'paymentIntentId', payment_row.id,
        'oneTimeChargeId', charge_row.id,
        'organizationId', charge_row.organization_id,
        'totalAmountUsd', payment_row.total_amount_usd,
        'alreadyApproved', already_approved,
        'wasDunningSuspended', was_dunning_suspended
    );
end;
$$;

revoke execute on function public.approve_one_time_charge_payment(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.approve_one_time_charge_payment(uuid, uuid, text, text)
    to service_role;
