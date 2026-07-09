-- Security advisor remediation, follow-up to 20260706120000.
--
-- Two issues introduced by the billing feature (20260706124000/20260707120000),
-- added after the 2026-07-06 security pass and never covered by it:
--
-- 1. public.count_whatsapp_messages(p_organization_id, from, to) is
--    SECURITY DEFINER with no authorization check at all -- unlike every
--    sibling helper (has_organization_secret, has_organization_role, etc.),
--    which all guard with `auth.role() = 'service_role' or
--    is_organization_member(...) or check_is_platform_admin()`. Any
--    authenticated user of ANY business could call this RPC directly with
--    an arbitrary p_organization_id and read another business's WhatsApp
--    usage/billing volume (cross-tenant leak). Add the same guard used
--    everywhere else; unauthorized calls now return 0 instead of the real
--    count, matching how has_organization_secret degrades to false.
--
-- 2. public.set_n8n_chat_history_tenant_columns() is a trigger function
--    (already fires on public.n8n_chat_histories) that was left callable by
--    anon/authenticated via /rest/v1/rpc/. Calling it outside a trigger
--    context errors out (no NEW/OLD), so it isn't directly exploitable, but
--    it has no business being on the public API surface -- same class as
--    handle_new_user/bre.set_project_organization_id, already revoked in
--    20260706120000. Revoking EXECUTE does not affect trigger firing:
--    Postgres invokes trigger functions internally, independent of the
--    firing role's EXECUTE grant.

create or replace function public.count_whatsapp_messages(
    p_organization_id uuid,
    p_from timestamptz,
    p_to timestamptz
)
returns integer
language sql
stable
security definer
set search_path to 'public', 'cw'
as $function$
    select case
        when auth.role() = 'service_role'
          or public.is_organization_member(p_organization_id)
          or public.check_is_platform_admin()
        then (
            select count(*)::integer
            from cw.messages m
            join cw.conversations_current c on c.chatwoot_conversation_id = m.chatwoot_conversation_id
            join public.organization_chatwoot_accounts oca on oca.chatwoot_account_id = m.chatwoot_account_id
            where oca.organization_id = p_organization_id
              and m.message_direction = 'outgoing'
              and not coalesce(m.is_private, false)
              and coalesce(c.canal, '') ilike '%whatsapp%'
              and coalesce(m.created_at_chatwoot, m.created_at) >= p_from
              and coalesce(m.created_at_chatwoot, m.created_at) < p_to
        )
        else 0
    end;
$function$;

revoke execute on function public.set_n8n_chat_history_tenant_columns() from public, anon, authenticated;
