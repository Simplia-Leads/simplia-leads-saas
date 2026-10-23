-- Separa los correos transaccionales de pago de la cadencia automática de
-- cobranza. Los recordatorios/suspensión permanecen en dry-run; comprobante
-- recibido, pedir información, rechazo y confirmación sí deben llegar cuando
-- una persona acaba de ejecutar esa acción.

update public.billing_settings
set value = coalesce(value, '{}'::jsonb)
    || jsonb_build_object('transactional_notifications_enabled', true),
    updated_at = now()
where key = 'billing_collection_features';

-- Si la instalación todavía no tiene la fila, conserva todos los switches de
-- riesgo apagados y habilita únicamente los mensajes transaccionales.
insert into public.billing_settings (key, value, is_public)
select
    'billing_collection_features',
    jsonb_build_object(
        'notifications_enabled', false,
        'transactional_notifications_enabled', true,
        'suspension_v2_enabled', false,
        'inbound_proof_enabled', false,
        'payphone_single_charge_enabled', false,
        'payphone_tokenized_enabled', false,
        'dry_run', true
    ),
    false
where not exists (
    select 1 from public.billing_settings where key = 'billing_collection_features'
);

-- La reversión administrativa es atómica: nunca puede quedar el intent en
-- pending_review mientras el comprobante o la pausa siguen en el estado viejo.
create or replace function public.admin_reopen_payment_review_state(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid,
    p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
    payment_row public.payment_intents%rowtype;
    period_row public.organization_billing_periods%rowtype;
    previous_status text;
    resolved_organization_id uuid;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_payment_intent_id is null or char_length(trim(coalesce(p_reason, ''))) < 4 then
        raise exception 'Payment and reason are required' using errcode = '22023';
    end if;

    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if not found then
        raise exception 'Payment not found' using errcode = 'P0002';
    end if;
    previous_status := payment_row.status;
    if previous_status not in ('requires_information', 'rejected') then
        raise exception 'Payment is not reopenable' using errcode = '23514';
    end if;
    if not exists (
        select 1 from public.payment_proofs where payment_intent_id = payment_row.id
    ) then
        raise exception 'Payment has no proof' using errcode = '23514';
    end if;

    update public.payment_intents
    set status = 'pending_review', rejected_at = null
    where id = payment_row.id;

    update public.payment_proofs
    set status = 'under_review'
    where payment_intent_id = payment_row.id
      and status in ('rejected', 'uploaded');

    if payment_row.billing_period_id is not null then
        select * into period_row
        from public.organization_billing_periods
        where id = payment_row.billing_period_id
        for update;
        if not found then
            raise exception 'Billing period not found' using errcode = 'P0002';
        end if;
        resolved_organization_id := coalesce(payment_row.organization_id, period_row.organization_id);

        update public.billing_dunning_holds
        set status = 'released',
            released_at = now(),
            released_by = p_reviewer_user_id,
            release_reason = 'Revisión reabierta: ' || trim(p_reason)
        where billing_period_id = period_row.id
          and status = 'active'
          and hold_type in ('requires_information', 'rejected_correction');

        if not exists (
            select 1 from public.billing_dunning_holds
            where billing_period_id = period_row.id
              and hold_type = 'proof_pending'
              and status = 'active'
        ) then
            insert into public.billing_dunning_holds (
                organization_id, billing_period_id, hold_type, reason,
                created_by, metadata
            ) values (
                resolved_organization_id, period_row.id, 'proof_pending',
                'Comprobante reabierto y pendiente de revisión administrativa.',
                p_reviewer_user_id,
                jsonb_build_object('payment_intent_id', payment_row.id, 'source', 'admin_reopen_review')
            );
        end if;
    elsif payment_row.checkout_intent_id is not null then
        update public.checkout_intents
        set status = 'pending_review'
        where id = payment_row.checkout_intent_id;
        resolved_organization_id := payment_row.organization_id;
    else
        raise exception 'Payment has no billing period or checkout' using errcode = '23514';
    end if;

    return jsonb_build_object(
        'paymentIntentId', payment_row.id,
        'organizationId', resolved_organization_id,
        'billingPeriodId', payment_row.billing_period_id,
        'previousStatus', previous_status,
        'status', 'pending_review'
    );
end;
$$;

revoke all on function public.admin_reopen_payment_review_state(uuid, uuid, text)
    from public, anon, authenticated;
grant execute on function public.admin_reopen_payment_review_state(uuid, uuid, text)
    to service_role;

