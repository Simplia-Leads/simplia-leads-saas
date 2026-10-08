-- Canales conectados por OAuth real de Chatwoot (Facebook, Instagram, TikTok,
-- WhatsApp Embedded Signup) solo funcionan si la instancia de Chatwoot tiene
-- una Meta App / TikTok App registrada:
--   * Chatwoot Cloud compartido (chatwoot_base_url NULL) ya trae la suya.
--   * Self-hosted NO la trae por defecto -- hay que registrarla a mano en el
--     /super_admin de esa instancia antes de que el canal exista como opción.
--
-- Estos dos flags son el único lugar donde SimpliaLeads registra si ese
-- trabajo ya se hizo para una instancia self-hosted concreta. Se marcan desde
-- /admin (ChatwootConnectionSection) una vez Simplia confirma el registro.
-- Para Cloud compartido se ignoran -- se tratan como listos siempre.
alter table public.organization_chatwoot_accounts
    add column if not exists meta_oauth_app_ready boolean not null default false,
    add column if not exists tiktok_oauth_app_ready boolean not null default false;

comment on column public.organization_chatwoot_accounts.meta_oauth_app_ready is
    'Solo aplica a self-hosted: true cuando Simplia ya registró FB_APP_ID/FB_APP_SECRET/IG_VERIFY_TOKEN en el /super_admin de esa instancia. Cloud compartido lo ignora (siempre listo).';

comment on column public.organization_chatwoot_accounts.tiktok_oauth_app_ready is
    'Solo aplica a self-hosted: true cuando Simplia ya registró la TikTok Developer App de esa instancia. Cloud compartido lo ignora (siempre listo).';
