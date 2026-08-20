-- Close advisor findings that are not intentional API contracts.

alter function public.set_campaign_enabled_at()
    set search_path = public, pg_catalog;

-- Trigger-only SECURITY DEFINER functions must never be callable as RPCs.
revoke all on function bre.assert_qualifying_option_tenant()
    from public, anon, authenticated;
revoke all on function bre.assert_qualifying_question_tenant()
    from public, anon, authenticated;
revoke all on function public.log_campaign_settings_change()
    from public, anon, authenticated;

grant execute on function bre.assert_qualifying_option_tenant() to service_role;
grant execute on function bre.assert_qualifying_question_tenant() to service_role;
grant execute on function public.log_campaign_settings_change() to service_role;
