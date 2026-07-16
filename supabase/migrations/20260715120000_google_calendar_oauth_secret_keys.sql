-- Widen organization_integration_secrets to allow storing a per-organization
-- Google Calendar OAuth2 client id/secret (self-service, "meetings" objective
-- only), alongside the existing Chatwoot/OpenAI secret keys.
alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key in (
        'chatwoot_api_token',
        'chatwoot_account_id',
        'chatwoot_webhook_secret',
        'openai_api_key',
        'google_calendar_client_id',
        'google_calendar_client_secret'
    ));
