-- Secretos de Chatwoot en cw.inboxes_v2.raw_payload.
--
-- chatwoot-sync guardaba ahí la respuesta entera de GET /inboxes, y como el token del negocio es de administrador,
-- Chatwoot incluye el token permanente de WhatsApp Cloud (provider_config.api_key), el
-- provider_config.webhook_verify_token, el hmac_token del sitio web y el secret de un canal API. La RLS deja leer
-- esa tabla a todo el equipo del negocio, también a un asesor o un visor. Desde esta versión chatwoot-sync los
-- quita al guardar (supabase/functions/_shared/chatwoot-secrets.ts) y esto limpia lo que ya estaba.
--
-- Foto de producción del 2026-12-11: 23 filas (api_key y webhook_verify_token en 9 bandejas de WhatsApp,
-- hmac_token en 14 de sitio web y API, secret en 1 de API). Las claves solo aparecían en el primer nivel y dentro
-- de provider_config. La lista es la misma de CHATWOOT_SECRET_KEYS: chatwootSecretsRedaction.test.mjs las compara.
--
-- Docs: docs/operacion/INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md

with secret_keys as (
    select array[
        'api_key',
        'webhook_verify_token',
        'hmac_token',
        'secret',
        'access_token',
        'page_access_token',
        'user_access_token',
        'bot_token',
        'auth_token',
        'imap_password',
        'smtp_password'
    ]::text[] as k
)
update cw.inboxes_v2 i
set raw_payload = case
        when jsonb_typeof(i.raw_payload -> 'provider_config') = 'object'
            then jsonb_set(i.raw_payload - s.k, '{provider_config}', (i.raw_payload -> 'provider_config') - s.k)
        else i.raw_payload - s.k
    end
from secret_keys s
where jsonb_typeof(i.raw_payload) = 'object'
  and (
      i.raw_payload ?| s.k
      or (jsonb_typeof(i.raw_payload -> 'provider_config') = 'object' and (i.raw_payload -> 'provider_config') ?| s.k)
  );
