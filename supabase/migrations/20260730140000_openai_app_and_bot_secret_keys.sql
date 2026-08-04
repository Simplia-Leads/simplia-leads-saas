-- Dos claves de OpenAI por organización, con dueños de costo distintos
-- (SL-PMO-010, decidido 2026-07-30):
--
--   openai_api_key_app -> la crea SIMPLIA en un Project propio de OpenAI
--                         (uno por cliente) y la carga en /admin al activar
--                         Chatwoot. Cubre todo lo de la app: reportes del
--                         dashboard y Ajustes -> Bot. Simplia asume el costo.
--
--   openai_api_key_bot -> la crea y paga EL NEGOCIO en su propia cuenta de
--                         OpenAI, y la ingresa él mismo en el paso "API key de
--                         OpenAI" de su configuración inicial. Alimenta el bot
--                         conversacional de n8n (citas y reuniones).
--
-- La IA del onboarding (normalizador, AI Brain, validación, geo enricher) NO
-- usa ninguna de estas dos: corre con la OPENAI_API_KEY global de Simplia,
-- porque ocurre antes de que exista cualquiera de estas claves.
--
-- 'openai_api_key' (singular) queda en la lista permitida solo por
-- compatibilidad histórica: es el legado del modelo Opción B y ningún flujo lo
-- escribe ya. No usar en código nuevo.

alter table public.organization_integration_secrets
  drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
  add constraint organization_integration_secrets_secret_key_check
  check (secret_key = any (array[
    'chatwoot_api_token',
    'chatwoot_account_id',
    'chatwoot_webhook_secret',
    'openai_api_key',
    'openai_api_key_app',
    'openai_api_key_bot',
    'google_calendar_client_id',
    'google_calendar_client_secret',
    'google_oauth_refresh_token',
    'meta_ads_access_token',
    'meta_capi_access_token'
  ]));

comment on constraint organization_integration_secrets_secret_key_check
  on public.organization_integration_secrets is
  'Lista cerrada de secretos por organización. openai_api_key_app = clave de Simplia (Project por cliente, se carga en /admin). openai_api_key_bot = clave propia del negocio para el bot de n8n. openai_api_key = legado sin uso.';
