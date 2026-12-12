# Incidente: el equipo de cada negocio podía leer los secretos de sus bandejas de Chatwoot (2026-12-11)

**Estado:** corregido en la rama `fix/pruebas-funciones-elegidas` y desplegado en pruebas. Sube a producción con «a producción», o antes si el dueño lo trata como arreglo urgente (§5). Queda una decisión del dueño (§6).

## 1. Qué pasó

Se halló al copiar los negocios a pruebas: el ensayo de `scripts/pruebas/clonar-negocios.mjs` avisó de un token de Meta en `cw.inboxes_v2.raw_payload`.

El token de Chatwoot de cada negocio es de **administrador**, porque Simplia crea con él bandejas, webhooks y atributos. A un administrador, Chatwoot le devuelve en cada bandeja datos que solo un administrador debería ver:

| Clave | Bandeja | Qué es |
|---|---|---|
| `provider_config.api_key` | WhatsApp Cloud | El token permanente del número. Con él se envían mensajes y se administran plantillas a nombre del negocio |
| `provider_config.webhook_verify_token` | WhatsApp Cloud | El que valida el webhook de Meta |
| `hmac_token` | Sitio web y API | Firma la identidad del visitante en el widget |
| `secret` | API | Firma lo que Chatwoot le envía al sistema conectado |

Eso llegaba a la sesión de cualquier miembro del negocio, también de un asesor (`operator`) o un visor (`viewer`), por dos caminos:

1. **`chatwoot-proxy`** reenviaba tal cual la respuesta de Chatwoot. La app pide `GET /inboxes` al cargar el dashboard (`ChatwootClient.ts`), así que los secretos quedaban en la memoria del navegador de todo el equipo.
2. **`chatwoot-sync`** guardaba la bandeja entera en `cw.inboxes_v2.raw_payload`. La RLS de esa tabla (`tenant_isolation`) deja leer a todo miembro del negocio, y la app la lee con `select('*')` cuando falla el camino anterior (`DashboardDataContext.tsx`).

**No hubo fuga entre negocios:** cada miembro solo veía las bandejas de su negocio.

## 2. Qué había en producción (2026-12-11, solo lectura)

23 filas de `cw.inboxes_v2` con algún secreto. En otras tablas no había ninguno: se revisaron las columnas `raw_payload`/`payload` de `cw.*` y `bot_event_deliveries`.

| Negocio | Token de WhatsApp | `hmac_token` | `secret` | Quién más que el dueño podía leerlos |
|---|---|---|---|---|
| Metrovalores Casa de Valores (cliente real) | 1 | 3 | 0 | 3 asesores |
| Prodeseg (cliente real) | 0 | 2 | 0 | Nadie: solo tiene al dueño |
| Prodeseg Test | 3 | 2 | 0 | 1 asesor |
| Test 3 Leads SaaS | 5 | 4 | 1 | 1 administrador de proyecto y 4 asesores |
| Test 100, Test 4, testpayhone | 0 | 1 cada uno | 0 | Nadie |

En los mensajes, las etiquetas y las entregas al asistente sí aparece `contact_inbox.pubsub_token`. No se toca: es un token del lado del visitante que solo deja escuchar los eventos de esa conversación, y el equipo ya ve esa conversación.

## 3. Corrección

| Pieza | Qué hace |
|---|---|
| `supabase/functions/_shared/chatwoot-secrets.ts` | `CHATWOOT_SECRET_KEYS` y `redactChatwootSecrets()`: copia el JSON sin esas claves, a cualquier profundidad. `website_token` no está en la lista, porque es público (va en el script del widget) y la app lo usa |
| `chatwoot-proxy` | Devuelve `redactChatwootSecrets(responseData)`: ninguna respuesta de Chatwoot sale sin limpiar, sea cual sea la ruta o el rol |
| `chatwoot-sync` | Guarda `raw_payload: redactChatwootSecrets(inbox)` |
| Migración `20261211140000_redact_chatwoot_inbox_secrets.sql` | Limpia las filas ya guardadas, en el primer nivel y dentro de `provider_config`, que es donde aparecían. Una fila sin secretos no cambia |
| Copia de negocios (`clone-plan.mjs`) | `cw.inboxes_v2` se copia con el mismo helper, porque producción tendrá las filas viejas hasta que suba la migración |

Ningún lector necesitaba esas claves: la app no las usa, y las funciones que sí necesitan un secreto lo leen de Vault (`whatsapp_cloud_access_token`) o se lo piden a Chatwoot directamente (`_shared/chatwoot-webhooks.ts`, para el `secret` de un webhook).

**Guarda:** `tests/features/chatwootSecretsRedaction.test.mjs`.
- Prueba el helper.
- Exige que `chatwoot-sync` y `chatwoot-proxy` lo usen.
- Compara la lista de la migración con `CHATWOOT_SECRET_KEYS`.
- Corre la migración en PGlite.
- Comprueba que la copia a pruebas no lleve secretos.

Con las dos funciones viejas, 2 de sus 6 pruebas fallan.

## 4. Lo que no se arregló aquí

**`chatwoot-proxy` sigue siendo un passthrough sin lista de rutas.** Cualquier miembro del negocio puede pedir con el token de administrador cualquier `GET`, `POST`, `PUT` o `DELETE` bajo `/api/v1/accounts/{cuenta}`, también uno que no sea de su rol (por ejemplo, borrar una bandeja). La UI no ofrece esas acciones, pero el servidor no las frena. Cerrarlo exige una lista de rutas permitidas por rol, y conocer antes cada ruta que usa la app. Queda en `PROJECT_STATUS.md` §«Pendiente y planeado».

## 5. Cómo sube a producción

Con «a producción», o como arreglo urgente si el dueño lo decide:
1. `npx supabase db push --remote --yes`, que aplica la migración de limpieza.
2. Redesplegar `chatwoot-proxy` y `chatwoot-sync` con su `verify_jwt` vivo.
3. Comprobar con una lectura que ninguna fila de `cw.inboxes_v2` tenga esas claves.

Si se sube como urgente desde `main`, este cambio viaja solo: helper, dos funciones, migración y prueba. La regla de `clone-plan.mjs` vive solo en la rama de pruebas.

## 6. Decisión del dueño

**¿Rotar el token de WhatsApp Cloud de Metrovalores?** Tres de sus asesores podían leerlo desde su sesión, y llegaba a la memoria de sus navegadores al cargar el dashboard. No hay indicio de que alguien lo haya usado. Rotarlo es trabajo del negocio en su Business Manager. Después hay que guardar el token nuevo en su bandeja de Chatwoot y en Simplia (reconectar WhatsApp en Integraciones). Los tokens de los negocios de prueba no cambian nada.

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-12-11 | Hallazgo, corrección y pendientes |
