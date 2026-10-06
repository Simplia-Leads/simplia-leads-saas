# Migración de n8n: Railway → n8n-padre.simpliaconsulting.com

**Fecha de inicio:** 2026-10-05. **Estado:** en curso (ver §3).
**Instrucción del dueño:** migrar todo el SaaS a `n8n-padre.simpliaconsulting.com` y dejar de usar `primary-production-407f7.up.railway.app`.

## 1. Qué es el cambio

Los workflows del SaaS (citas, reuniones, campañas de seguimiento y soporte técnico) corrían en la instancia de Railway. Tienen los mismos IDs, webhook UUIDs y credenciales en `n8n-padre`, así que la migración es un cambio de dominio, no una reimportación. Los webhooks de Chatwoot de cada negocio incluyen el dominio, por eso hay que repuntarlos.

## 2. Qué se cambió en el repo

- `supabase/functions/_shared/n8n.ts`: `N8N_BASE_URL` apunta al dominio nuevo. Lo usan `_shared/n8n-bot-webhook.ts`, `organization-integrations-api` y `google-calendar-oauth-callback`.
- `supabase/functions/cleanup-expired-trials/index.ts`: fallback al dominio nuevo.
- `scripts/` y `supabase/`: la URL de Railway se reemplazó por la nueva (fallbacks de `process.env.N8N_BASE_URL`).
- `N8N_WORKFLOW.md`, `CLAUDE.md` y `docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`: host actual.
- `n8n/workflows/*.json`: re-exportados desde `n8n-padre` con `scripts/n8n_export_workflows.mjs` (173/174/16/8 nodos, todos activos).
- `scripts/n8n_repoint_chatwoot_bot_webhooks.mjs` (nuevo): repunta los webhooks de bot en Chatwoot. Sin `--apply` solo muestra cambios.
- `docs/architecture/Decision_Tecnica_Docker_Microservicios_2026-08-28.md`: se dejó con la URL de Railway a propósito, es una decisión histórica.

## 3. Operaciones en vivo

| Paso | Estado |
|---|---|
| Activar citas, reuniones y errores técnicos en `n8n-padre` | Hecho |
| Secreto `N8N_API_KEY` de Supabase con el token de `n8n-padre` | Hecho |
| `.env.qa` con el token y la URL nuevos (archivo ignorado por git) | Hecho |
| Desplegar `organization-integrations-api`, `google-calendar-oauth-callback` y `cleanup-expired-trials` | Hecho (`verify_jwt` verificado: `true`, `false`, `false`) |
| UPDATE de `integration_project_ids.metadata.webhookUrl` (5 filas) | Hecho (0 filas con la URL vieja) |
| Repuntar webhooks de Chatwoot de citas (3 negocios) | Hecho |
| Apagar en Railway `citas` (`AxLLw9gXslVlv4Mn`) | Hecho |
| Activar en `n8n-padre` y apagar en Railway la campaña de seguimiento (`ATNXwyxqaiQCwUWG`) | Hecho |
| Reconectar Test 3 (`d9df8297`) a `chatwoot-test1` cuenta 1 con token nuevo | Hecho (guardado 2026-10-05 18:29 UTC, token termina en `bYoi`) |
| Reconectar Test 4 (`50721c72`) a `chatwoot-test2` cuenta **2** | Hecho (token termina en `duZ9`, cuenta 2) |
| Conectar PRODESEG (`9defe45f`) a Chatwoot Cloud, cuenta `186609` | Hecho (tras ejecutar a mano la función corregida, ver §4.2) |
| Eliminar el webhook de bot obsoleto (Railway) de Test 3 (id 2) | Hecho: quedaba duplicado con el de `n8n-padre` (id 3) |
| Apagar en Railway `reuniones` (`wPpki2jnvFZNInw3`) y `errores técnicos` (`lwvhKbhFCKEPXJth`) | Hecho |

**Verificación de tráfico (2026-10-06 01:46 UTC):** citas y campañas tienen ejecuciones exitosas en `n8n-padre`, y Railway no tiene ninguna desde el cambio. Reuniones no tiene tráfico en ninguna de las dos instancias (la última en Railway es del 25 de septiembre), así que su procesamiento en `n8n-padre` queda por confirmar con el primer mensaje real de reunión.

**Estado final (2026-10-05):** ningún webhook de Chatwoot de los negocios mapeados apunta a Railway. Los 4 workflows del SaaS están activos en `n8n-padre` y apagados en Railway. `n8n-padre` es la única instancia de n8n del SaaS.

Mapeo de negocios verificado contra la base el 2026-10-05: Test 3 Leads SaaS = `d9df8297`, Test 4 = `50721c72`, Bolsa De Valores Quito = `f2a8bf27`, Seguros Suarez = `edd92cc3`, PRODESEG = `9defe45f`.

## 4. Pendientes y cómo resolverlos

Las dos reconexiones se hacen desde `/admin` con la sesión y el MFA del dueño. El flujo es el mismo que ya funcionó con Test 3, y como las Edge Functions están desplegadas con la URL nueva, los webhooks se crean apuntando a `n8n-padre`.

1. **Test 4.** `/admin` → Empresas → Suscripciones → Test 4 → "Conexión de Chatwoot" → "Cambiar conexión". URL: `https://chatwoot-test2.simpliaconsulting.com/app/accounts/2/profile/settings`. Token: el token de Test 4 que se entregó para esta migración. Si la UI rechaza el guardado, copiar el mensaje exacto de error.
2. **PRODESEG (bloqueado).** Mismo flujo con la instancia por defecto de Cloud (URL vacía), account ID `186609` y el token de Cloud. Al guardar falla con `duplicate key value violates unique constraint "secrets_name_idx"`. Causa, verificada en la base el 2026-10-05:
   - Los nombres de secretos en Vault son `org:<organization_id>:<clave>` y son únicos. El secreto `org:9defe45f…:openai_api_key_app` (creado 2026-09-18) está mapeado a **Test 4** (`50721c72`), no a PRODESEG. Por eso PRODESEG no puede crear el suyo.
   - Dos secretos huérfanos de PRODESEG (`chatwoot_api_token` y `chatwoot_webhook_secret`, sin fila de mapeo) ocupan sus nombres y bloquearán el paso de Chatwoot aunque la clave de OpenAI se resuelva.
   - Arreglo propuesto, solo metadatos (no cambia valores), a ejecutar por el dueño en el SQL Editor de Supabase: renombrar el secreto mapeado a Test 4 con su nombre correcto, y renombrar los dos huérfanos con prefijo `orphan:` y la fecha, para conservarlos. Después, repetir el guardado en `/admin`.
   - Nota: el asistente no pudo ejecutar este cambio porque el clasificador de seguridad lo denegó (escritura en el almacén de secretos).
3. Cuando ambos estén guardados: correr `node scripts/n8n_repoint_chatwoot_bot_webhooks.mjs` (dry-run) y, si lista webhooks, luego con `--apply`. Después apagar `reuniones` y `soporte-tecnico` en Railway y verificar que las ejecuciones nuevas aparecen en `n8n-padre` y ninguna en Railway.
4. Tokens que se pegaron en el chat durante la migración: conviene rotarlos en Chatwoot una vez terminada la migración.
### 4.bis Causa raíz del fallo de Vault y cómo evitarlo

**Qué falló.** El guardado de la clave de OpenAI de PRODESEG respondió `duplicate key value violates unique constraint "secrets_name_idx"`. Hay tres cosas mal en la base, medidas con `scripts/check_organization_secrets_integrity.mjs` (solo lectura):

1. **Dos huérfanos de PRODESEG** en `vault.secrets` (`chatwoot_api_token`, `chatwoot_webhook_secret`, creados 2026-09-18 20:37:09) sin fila en `organization_integration_secrets`. Nada los referencia, pero ocupan el nombre `org:<id>:<clave>`.
2. **Un desajuste:** la fila de `openai_api_key_app` de **Test 4** (`50721c72`) apunta a un secreto de Vault llamado `org:9defe45f…` (PRODESEG). El valor es el de Test 4 y funciona; solo el nombre es de otro negocio. Creado el mismo segundo que los huérfanos (20:37:08), lo que sugiere un SQL manual de ese día que no quedó en el repo. El historial no se puede reconstruir desde la base.
3. **El diseño lo permite:** `set_organization_secret` decide crear o actualizar por la fila de mapeo, pero el nombre en Vault es único. Cualquier secreto con ese nombre que no esté mapeado bloquea el guardado para siempre, sin mensaje útil.

**Qué lo corrige de raíz.** La migración que cambia `set_organization_secret` para que el nombre de los secretos nuevos lleve un sufijo `gen_random_uuid()` (el nombre deja de ser una restricción). La versión aplicada a mano está en el SQL Editor; falta versionarla. Ver punto 5 abajo.

**Qué queda pendiente y por qué no se hizo aquí.** Borrar los dos huérfanos y renombrar el secreto de Test 4 son escrituras sobre el almacén de secretos, y el clasificador de seguridad las denegó dos veces. No se intentaron por otra vía. Lo que se necesita del dueño:
- Borrar los huérfanos: `delete from vault.secrets where id in ('d2c27447-43cf-415c-93b8-80c912e274fa','c107b705-66b3-4d87-9221-d7ab33fd890d');` (o darle permiso al asistente para ejecutarlo).
- Renombrar el de Test 4 a `org:50721c72-15b7-446d-991c-91b8eba96b64:openai_api_key_app` (solo nombre, valor intacto). Es cosmético: la clave funciona.

**Prevención.** Reglas nuevas para esta área:
- Nunca editar `organization_integration_secrets` a mano ni mover un `vault_secret_id` entre organizaciones. Usar `set_organization_secret` / `delete_organization_secret`, que siempre borran el secreto y su mapeo juntos.
- Antes de desplegar cambios de secretos, correr `node scripts/check_organization_secrets_integrity.mjs`; debe salir con `OK`.

5. **Función `set_organization_secret` corregida y versionada.** Migración `supabase/migrations/20261005120000_organization_secret_unique_vault_name.sql`, aplicada a producción con `supabase db push --include-all` (ledger local = remoto). Verificado en la base: la definición viva incluye el sufijo `gen_random_uuid()`. Los secretos nuevos ya no pueden chocar con un nombre existente.
6. **Huérfanos de PRODESEG borrados (2026-10-05).** Antes de borrar se comprobó que ningún mapeo los referenciaba. Después el chequeo ya no reporta huérfanos.
7. **Pendiente: nombre del secreto de OpenAI de Test 4.** La fila es correcta y la clave funciona, pero el secreto se llama `org:9defe45f…:openai_api_key_app`. El renombrado falló con `permission denied for table secrets` (42501) desde el rol de gestión, y no se forzó por otra vía. Es solo cosmético. Queda pendiente un renombrado por SQL con un rol que tenga permiso sobre `vault.secrets`.
8. **Control automático (2026-10-06).** La función `public.organization_secrets_integrity_problems()` (migración `20261006120000_organization_secrets_integrity_check.sql`, solo `service_role`) la llama `cron-heartbeat-monitor` cada 15 minutos, y avisa por correo una vez al día a las 13:00 UTC si hay huérfanos o desajustes. La versión desplegada es v14 con `verify_jwt=true`, igual que antes. Prueba real: con `forceIntegrityCheck: true` devolvió 1 problema (Test 4) y envió el aviso. Para repetir la prueba: `POST /functions/v1/cron-heartbeat-monitor` con la service role y el cuerpo `{"forceIntegrityCheck": true}`. El script manual `scripts/check_organization_secrets_integrity.mjs` sigue disponible.

## 5. Negativos y lecciones

- **Instancias de Chatwoot caídas**: `chatwoot-test2/3/4` respondieron 503 "no available server" al inicio. Mientras estuvieron caídas no se pudo repuntar nada. No apagar Railway antes de repuntar.
- **Token de Chatwoot recreado**: al recrear el contenedor cambió el token, y el repuntado devuelve 401. Es el caso documentado en `CLAUDE.md` (reconectar desde `/admin`).
- **Forma de respuesta de Chatwoot**: `GET /webhooks` devuelve `payload.webhooks`, no un arreglo en la raíz.

## 6. Verificación

- `npm run verify:n8n` contra `n8n-padre`: todos los checks en verde en citas, reuniones, campañas y soporte.
- `npm run test:unit`: pasa.
- `npm run typecheck:functions`: pasa (99 archivos).
- Pendiente tras cerrar §4: confirmar con un mensaje real de prueba que la respuesta sale desde `n8n-padre`.
