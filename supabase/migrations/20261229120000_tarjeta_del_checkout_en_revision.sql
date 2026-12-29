-- Una tarjeta del primer pago (checkout) que el servidor no pudo confirmar con PayPhone queda «en verificación» y la
-- decide Simplia (antes se aprobaba con lo que decía el navegador, SL-PMO-003 §5.3). Si es el fin de una prueba, la
-- prueba queda en revisión igual que con un comprobante de transferencia: `submit_trial_payment_for_review` acepta ahora
-- un pago con tarjeta que ya está en `pending_review`. El resto de la función no cambia.
-- docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5 (C2). Prueba: tests/features/checkoutCardTrialReviewSql.test.mjs.

create or replace function public.submit_trial_payment_for_review(
    p_checkout_id uuid,
    p_payment_intent_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_checkout public.checkout_intents%rowtype;
    v_trial public.organization_trials%rowtype;
    v_payment public.payment_intents%rowtype;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede proteger una revisión.';
    end if;

    select * into v_checkout
    from public.checkout_intents
    where id = p_checkout_id
      and checkout_kind = 'trial_conversion';
    if v_checkout.id is null or v_checkout.organization_id is null then
        raise exception 'El checkout de conversión no existe.';
    end if;

    select * into v_trial
    from public.organization_trials
    where organization_id = v_checkout.organization_id
    for update;
    if v_trial.organization_id is null
       or v_trial.status in ('converted', 'cleanup_pending') then
        raise exception 'La prueba ya no admite enviar un pago a revisión.';
    end if;

    select * into v_payment
    from public.payment_intents
    where id = p_payment_intent_id
      and checkout_intent_id = p_checkout_id
    for update;
    -- Una tarjeta del checkout que el servidor no pudo confirmar con PayPhone ya quedó «en verificación» (pending_review,
    -- escrito por settleCheckoutCardPayment): la prueba se protege igual que con un comprobante, así no se borra mientras
    -- Simplia decide y el negocio no vuelve a pagar (docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5, C2).
    if v_payment.id is null
       or not (
           v_payment.status = 'proof_uploaded'
           or (v_payment.provider = 'payphone' and v_payment.status = 'pending_review')
       ) then
        raise exception 'El pago no tiene un comprobante listo para revisión.';
    end if;

    update public.payment_proofs
    set status = 'under_review',
        organization_id = v_checkout.organization_id
    where payment_intent_id = v_payment.id
      and status = 'uploaded';
    update public.payment_intents
    set status = 'pending_review',
        organization_id = v_checkout.organization_id
    where id = v_payment.id;
    update public.checkout_intents
    set status = 'pending_review'
    where id = v_checkout.id;
    update public.organization_trials
    set status = 'payment_review'
    where organization_id = v_checkout.organization_id;

    insert into public.trial_lifecycle_events (
        organization_id, checkout_intent_id, identity_fingerprint, event_name, details
    )
    values (
        v_checkout.organization_id,
        v_checkout.id,
        v_trial.email_fingerprint,
        'payment_submitted_for_review',
        jsonb_build_object('payment_provider', v_payment.provider)
    );
    return true;
end;
$function$;
