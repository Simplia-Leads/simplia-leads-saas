-- Clave de OpenAI de QA en la lista blanca de secretos (2026-12-14).
--
-- QUÉ PASÓ. La tarjeta «OpenAI de QA» de /admin se construyó el 2026-12-13 y al guardar la clave la base la
-- rechazaba: `organization_integration_secrets` tiene un CHECK con la lista de nombres de secreto permitidos, y
-- `openai_api_key_qa` no estaba. Se buscó una lista blanca en `set_organization_secret` —que no la tiene— y no en
-- la tabla, que es donde vive. Falla en vivo y no en ningún gate: ninguna prueba leía esa lista.
--
-- La lista se repite entera a propósito, como en las migraciones anteriores (la última,
-- 20261109190000_campaigns_window_and_templates.sql): un CHECK no se puede extender, se reemplaza.
--
-- Guarda: `tests/features/qaOpenAiKey.test.mjs` comprueba que todo nombre de secreto que el código escribe esté
-- en esta lista, para que el siguiente no se entere en producción.

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret', 'chatwoot_bot_webhook_secret',
        'chatwoot_admin_password', 'chatwoot_platform_api_key',
        'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot', 'openai_api_key_qa',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token',
        'payphone_link_token', 'payphone_link_store_id',
        'onboarding_telegram_bot_token',
        'whatsapp_cloud_access_token'
    ]));
