-- Cobros en el Chat — Servicios (SL-PMO-016), Fase 3: amplía la lista blanca
-- de claves de organization_integration_secrets con las credenciales de
-- PayPhone Links POR NEGOCIO — dirección opuesta a PAYPHONE_TOKEN/
-- PAYPHONE_STORE_ID (esos son globales, de Simplia, para sus propios planes).

alter table public.organization_integration_secrets
    drop constraint organization_integration_secrets_secret_key_check,
    add  constraint organization_integration_secrets_secret_key_check
         check (secret_key = any (array[
             'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret',
             'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot',
             'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
             'meta_ads_access_token', 'meta_capi_access_token',
             'payphone_link_token', 'payphone_link_store_id'
         ]));
