-- Supabase protects storage.objects from direct SQL deletion. The previous
-- cleanup RPC only failed when a stale checkout still had a proof, leaving PII
-- and the whole cleanup transaction untouched. cleanup-expired-trials now
-- removes proof objects through the Storage API before calling this RPC.
create or replace function public.cleanup_stale_checkout_requests()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    retention_cutoff timestamptz := now() - interval '90 days';
    stale_ids uuid[] := '{}'::uuid[];
    expired_count integer := 0;
    token_count integer := 0;
    proof_count integer := 0;
    acceptance_count integer := 0;
    review_count integer := 0;
    checkout_count integer := 0;
begin
    update public.checkout_intents
    set status = 'expired'
    where expires_at <= now()
      and status in ('checkout_created', 'terms_accepted', 'awaiting_payment', 'proof_uploaded', 'pending_review', 'rejected', 'requires_information');
    get diagnostics expired_count = row_count;

    select coalesce(array_agg(id), '{}'::uuid[])
    into stale_ids
    from public.checkout_intents
    where status in ('rejected', 'expired', 'canceled')
      and converted_at is null
      and updated_at < retention_cutoff
      and metadata ->> 'pii_anonymized_at' is null;

    delete from public.checkout_access_tokens t
    where t.checkout_intent_id = any(stale_ids);
    get diagnostics token_count = row_count;

    -- The Edge Function already removed these paths through storage.remove().
    delete from public.payment_proofs p
    where p.checkout_intent_id = any(stale_ids);
    get diagnostics proof_count = row_count;

    update public.terms_acceptances ta
    set ip_address = null,
        user_agent = null,
        metadata = ta.metadata || jsonb_build_object('pii_anonymized_at', now())
    where ta.checkout_intent_id = any(stale_ids);
    get diagnostics acceptance_count = row_count;

    update public.payment_reviews pr
    set visible_comment = null,
        internal_comment = null
    where pr.checkout_intent_id = any(stale_ids);
    get diagnostics review_count = row_count;

    update public.checkout_intents ci
    set business_name = 'Solicitud anonimizada',
        razon_social = 'Solicitud anonimizada',
        tax_id = '0999999999001',
        tax_id_country = 'EC',
        direccion = null,
        telefono = null,
        admin_email = concat('anon+', left(ci.id::text, 8), '@simplia.invalid'),
        billing_email = null,
        metadata = ci.metadata || jsonb_build_object('pii_anonymized_at', now(), 'retention_days', 90)
    where ci.id = any(stale_ids);
    get diagnostics checkout_count = row_count;

    return jsonb_build_object(
        'expired_count', expired_count,
        'deleted_access_tokens', token_count,
        'deleted_storage_objects', 0,
        'deleted_payment_proofs', proof_count,
        'anonymized_terms_acceptances', acceptance_count,
        'anonymized_payment_reviews', review_count,
        'anonymized_checkouts', checkout_count
    );
end;
$function$;

revoke all on function public.cleanup_stale_checkout_requests() from public, anon, authenticated;
grant execute on function public.cleanup_stale_checkout_requests() to service_role;

-- Retire the SQL-only job. cleanup-expired-trials already runs daily through
-- pg_net with a verified service-role JWT and now performs both Storage and DB
-- cleanup in the correct order.
do $do$
begin
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'cleanup-stale-checkout-requests';
end;
$do$;

