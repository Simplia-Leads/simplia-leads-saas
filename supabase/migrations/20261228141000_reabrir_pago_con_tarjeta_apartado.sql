-- «Reabrir revisión» acepta un pago con tarjeta que quedó sin decidir (2026-12-28).
--
-- Dos casos dejan una tarjeta que PayPhone pudo cobrar fuera de la revisión, con su número de transacción guardado:
--   - el negocio abre la tarjeta, después empieza otro pago del mismo cobro y al final la primera sí se cobra: los
--     índices `payment_intents_*open*` permiten un solo intento abierto por cobro. `payments-onboarding-api`
--     (recordCardPaymentForReview) cancela los intentos sin nada pagado y la pasa a revisión; si el otro ya tiene un
--     comprobante en revisión, la deja cancelada con su evidencia, pausa la cobranza y avisa a Simplia;
--   - nadie recibió la respuesta de PayPhone (`undetermined`): el intento queda como estaba (abierto, cancelado o
--     vencido), con `undetermined_return`, y Simplia recibe un aviso.
-- Esta versión deja que Simplia la reabra después de mirar la transacción en el panel de PayPhone:
--   - un intento de PayPhone con número de transacción en `canceled`, `expired`, `created` o `awaiting_payment` es
--     reabrible, y la transacción hace de comprobante;
--   - al reabrirlo, los intentos del mismo cobro sin nada pagado se cancelan (como al abrir una ventana de tarjeta);
--   - si el período ya está pagado, no se reabre: se devuelve la tarjeta;
--   - si otro pago sigue en revisión, el error lo dice en vez de un 23505 crudo.
-- Lo demás es igual a `20261215121000`.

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
    charge_row public.organization_one_time_charges%rowtype;
    previous_status text;
    resolved_organization_id uuid;
    card_evidence boolean;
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
    -- Un pago con tarjeta que PayPhone pudo cobrar y quedó fuera de la revisión (otro pago ocupaba el cobro, o nadie
    -- recibió la respuesta de PayPhone): su comprobante es la transacción de PayPhone.
    card_evidence := payment_row.provider = 'payphone'
        and nullif(btrim(coalesce(payment_row.external_transaction_id, '')), '') is not null;
    if previous_status not in ('requires_information', 'rejected')
       and not (previous_status in ('canceled', 'expired', 'created', 'awaiting_payment') and card_evidence) then
        raise exception 'Payment is not reopenable' using errcode = '23514';
    end if;
    if not card_evidence and not exists (
        select 1 from public.payment_proofs where payment_intent_id = payment_row.id
    ) then
        raise exception 'Payment has no proof' using errcode = '23514';
    end if;

    if card_evidence then
        if payment_row.billing_period_id is not null and exists (
            select 1 from public.organization_billing_periods
            where id = payment_row.billing_period_id and payment_status = 'paid'
        ) then
            raise exception 'Billing period is already paid' using errcode = '23514';
        end if;
        -- Los intentos del mismo cobro sin nada pagado le ceden el lugar (los mismos que reemplaza una ventana de
        -- tarjeta nueva). Uno con comprobante en revisión no: Simplia lo decide antes.
        update public.payment_intents
        set status = 'canceled'
        where id <> payment_row.id
          and status in ('created', 'awaiting_payment', 'requires_information', 'rejected')
          and (
              (payment_row.billing_period_id is not null and billing_period_id = payment_row.billing_period_id)
              or (payment_row.one_time_charge_id is not null and one_time_charge_id = payment_row.one_time_charge_id)
          );
    end if;

    begin
        update public.payment_intents
        set status = 'pending_review', rejected_at = null
        where id = payment_row.id;
    exception when unique_violation then
        raise exception 'Hay otro pago en revisión para este cobro: apruébalo o recházalo antes de reabrir este.'
            using errcode = '23505';
    end;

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
                case when card_evidence
                    then 'Pago con tarjeta reabierto y pendiente de revisión administrativa.'
                    else 'Comprobante reabierto y pendiente de revisión administrativa.' end,
                p_reviewer_user_id,
                jsonb_build_object('payment_intent_id', payment_row.id, 'source', 'admin_reopen_review')
            );
        end if;
    elsif payment_row.one_time_charge_id is not null then
        select * into charge_row
        from public.organization_one_time_charges
        where id = payment_row.one_time_charge_id
        for update;
        if not found then
            raise exception 'Charge not found' using errcode = 'P0002';
        end if;
        if charge_row.status in ('paid', 'void') then
            raise exception 'Charge is closed' using errcode = '23514';
        end if;
        resolved_organization_id := charge_row.organization_id;
        update public.organization_one_time_charges
        set status = 'in_review',
            dunning_paused_until = null
        where id = charge_row.id;
    elsif payment_row.checkout_intent_id is not null then
        update public.checkout_intents
        set status = 'pending_review'
        where id = payment_row.checkout_intent_id;
        resolved_organization_id := payment_row.organization_id;
    else
        raise exception 'Payment has no billing period, charge or checkout' using errcode = '23514';
    end if;

    return jsonb_build_object(
        'paymentIntentId', payment_row.id,
        'organizationId', resolved_organization_id,
        'billingPeriodId', payment_row.billing_period_id,
        'oneTimeChargeId', payment_row.one_time_charge_id,
        'previousStatus', previous_status,
        'status', 'pending_review'
    );
end;
$$;

revoke all on function public.admin_reopen_payment_review_state(uuid, uuid, text)
    from public, anon, authenticated;
grant execute on function public.admin_reopen_payment_review_state(uuid, uuid, text)
    to service_role;
