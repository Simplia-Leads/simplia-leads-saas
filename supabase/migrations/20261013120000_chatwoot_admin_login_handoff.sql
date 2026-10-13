-- Reemplaza la creación de agentes en el flujo de conexión de canales
-- (Facebook/Instagram/TikTok/WhatsApp Embedded Signup) por el login real con
-- la cuenta administradora que Simplia ya usa en cada Chatwoot del negocio.
--
-- Self-hosted: Platform API de Chatwoot (GET /platform/api/v1/users/{id}/login)
-- -- solo necesita el correo del admin, nunca el password (POST .../users con
-- un correo YA existente lo adopta sin duplicar ni mandar invitación).
-- Documentado por Chatwoot como exclusivo de self-hosted.
--
-- Cloud: no hay Platform API, así que se guarda el password real de la misma
-- cuenta administradora para el caso (poco frecuente) en que la sesión del
-- navegador haya expirado -- nunca se crea un agente nuevo.

alter table public.organization_chatwoot_accounts
    add column if not exists chatwoot_admin_email text;

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret', 'chatwoot_bot_webhook_secret',
        'chatwoot_admin_password', 'chatwoot_platform_api_key',
        'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token',
        'payphone_link_token', 'payphone_link_store_id'
    ]));
