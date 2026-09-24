-- Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md):
-- el webhook "SimpliaLeads Bot" (Chatwoot -> n8n) pasa a llevar el
-- webhook_route_token de cada organización en su URL, y el secreto de firma que
-- Chatwoot genera para ese webhook deja de descartarse: se guarda en el vault
-- como 'chatwoot_bot_webhook_secret' para poder verificar la firma HMAC en n8n.
--
-- Lista idéntica a la viva (verificada con pg_get_constraintdef el 2026-09-24)
-- más la clave nueva; nada se quita.

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret', 'chatwoot_bot_webhook_secret',
        'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token',
        'payphone_link_token', 'payphone_link_store_id'
    ]));
