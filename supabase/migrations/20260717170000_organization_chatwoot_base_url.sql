-- Per-organization Chatwoot instance base URL, to support self-hosted Chatwoot
-- (each business on its own instance, e.g. a dedicated Railway deployment).
-- NULL means the shared default (Chatwoot Cloud / the CHATWOOT_BASE_URL env).
--
-- Populated on activation by organization-integrations-api's
-- saveChatwootCredentialsForOrg (parsed from the URL the admin pastes in
-- /admin -> Conexion Chatwoot), and read by the n8n bot's "Resolve Business"
-- node (coalesced with the app.chatwoot.com default) so the bot talks to the
-- business's OWN instance instead of the shared one.
alter table public.organization_chatwoot_accounts
    add column if not exists chatwoot_base_url text;

comment on column public.organization_chatwoot_accounts.chatwoot_base_url is
    'Base URL of the business''s Chatwoot instance (self-hosted, no trailing slash). NULL = shared default (Cloud). Read by the n8n Resolve Business node and edge functions.';
