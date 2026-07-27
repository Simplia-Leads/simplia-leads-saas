-- Bug encontrado 2026-07-27: google-calendar-oauth-callback intenta guardar
-- 'google_oauth_refresh_token' vía set_organization_secret, pero la whitelist
-- de organization_integration_secrets.secret_key nunca se amplió para
-- incluirla (se agregó el código en la Fase 2 de Google por-negocio, pero no
-- esta migración) — cada intento de conectar Google fallaba silenciosamente
-- con "violates check constraint organization_integration_secrets_secret_key_check".

alter table public.organization_integration_secrets
  drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
  add constraint organization_integration_secrets_secret_key_check
  check (secret_key = any (array[
    'chatwoot_api_token',
    'chatwoot_account_id',
    'chatwoot_webhook_secret',
    'openai_api_key',
    'google_calendar_client_id',
    'google_calendar_client_secret',
    'google_oauth_refresh_token'
  ]));
