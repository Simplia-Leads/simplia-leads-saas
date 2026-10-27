-- Simplia entrando como administrador puede configurar Campañas de cualquier
-- negocio, también en prueba gratuita (2026-10-27). El negocio conserva sus
-- restricciones: en prueba sigue sin poder guardar, y claim_due_followups sigue
-- sin enviar nada a un negocio en prueba.
--
-- Mismo patrón que organization_payment_settings_write, que ya admitía
-- check_is_platform_admin().

drop policy if exists organization_campaign_settings_admin_insert on public.organization_campaign_settings;
create policy organization_campaign_settings_admin_insert on public.organization_campaign_settings
    for insert to authenticated
    with check (
        public.check_is_platform_admin()
        or (public.has_organization_role(organization_id, array['company_owner'::app_role, 'company_admin'::app_role])
            and public.organization_plan_tier(organization_id) = 'paid')
    );

drop policy if exists organization_campaign_settings_admin_update on public.organization_campaign_settings;
create policy organization_campaign_settings_admin_update on public.organization_campaign_settings
    for update to authenticated
    using (
        public.check_is_platform_admin()
        or public.has_organization_role(organization_id, array['company_owner'::app_role, 'company_admin'::app_role])
    )
    with check (
        public.check_is_platform_admin()
        or (public.has_organization_role(organization_id, array['company_owner'::app_role, 'company_admin'::app_role])
            and public.organization_plan_tier(organization_id) = 'paid')
    );
