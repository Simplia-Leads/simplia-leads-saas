# Integración n8n — bot conversacional multi-negocio

Este documento existe porque el workflow que describe **no vive en este repositorio**: corre en una instancia de n8n externa y su única fuente de verdad escrita es este archivo. Si en el futuro alguien pega el JSON exportado del workflow para pedir una auditoría, el punto de partida es comparar ese JSON contra lo descrito aquí, no reconstruir el contexto desde cero.

> Ver [PROJECT_STATUS.md, sección 11](PROJECT_STATUS.md#11-jobs-periódicos-cron-y-cómo-se-mantiene-viva-la-data) para cómo esta parte "en vivo" (`public.*`) se relaciona con el archivo histórico (`cw.*`).

---

## 0. Acceso a la API de n8n (para auditar/editar los workflows sin abrir la UI)

Los workflows viven en una instancia n8n en Railway y se pueden **leer** (y en teoría escribir) por su **REST API pública**. No hay MCP de n8n; se usa `curl` con el token. Verificado 2026-07-17.

- **Host**: `https://n8n-padre.simpliaconsulting.com`
- **Base API**: `/api/v1/` — auth por header **`X-N8N-API-KEY: <token>`**.
- **Token**: es una **n8n API key** propia (distinta del token de Chatwoot y de Supabase). Es secreta — **no** se commitea en este repo. Guárdala en tu entorno local como `N8N_API_TOKEN` (o pídela al dueño de la instancia). La key que se usó en jul-2026 se compartió por chat y **debe rotarse**.
- **IDs de workflow**: citas = `AxLLw9gXslVlv4Mn`, reuniones = `wPpki2jnvFZNInw3`, campañas de seguimiento = `ATNXwyxqaiQCwUWG`, manejador de errores = `lwvhKbhFCKEPXJth` (ver §19).
- **Ojo con la instancia**: existe otra instancia de n8n (`primary-production-e5a3d8.up.railway.app`) con los flujos **single-tenant previos al SaaS** (Quski Oro, Monte Midas). El token de este documento **no abre esa**, y los JSON exportados de allí no se corresponden con nada de este proyecto. Si alguien pega un export cuya URL de ejecución apunta a `e5a3d8`, es de la instancia vieja.

**Leer / auditar (GET) — recomendado, sin riesgo:**
```sh
export N8N_HOST="https://n8n-padre.simpliaconsulting.com"
export N8N_TOKEN="<n8n api key>"
# Descarga un workflow completo (nodos, conexiones, settings)
curl -s -H "X-N8N-API-KEY: $N8N_TOKEN" "$N8N_HOST/api/v1/workflows/AxLLw9gXslVlv4Mn" -o citas.json
# Extraer un nodo (ej. la query de "Resolve Business")
node -e 'const w=require("./citas.json");console.log(w.nodes.find(n=>/resolve business/i.test(n.name)).parameters.query)'
```

**Escribir (PUT `/api/v1/workflows/{id}`) — SÍ se puede, con reglas estrictas.** La API pública:
1. Solo acepta `{ name, nodes, connections, settings, staticData }` y rechaza cualquier otro campo de nivel superior (`active`, `id`, `tags`, `meta`, `pinData`, …) con HTTP 400.
2. **Rechaza propiedades extra DENTRO de `settings`** (`request/body/settings must NOT have additional properties`): `binaryMode: "separate"` y `availableInMCP` **no** están en el schema público, así que **NO** se pueden incluir en el body (daría 400).
3. **Corrección verificada 2026-07-24** (contradice la nota vieja de "borraría esos settings"): sobre un workflow **que ya existe**, un PUT con `settings: { executionOrder: "v1" }` (omitiendo `binaryMode`/`availableInMCP`) **PRESERVA** los `binaryMode: "separate"`/`availableInMCP` existentes **y** el `active` (el PUT hace merge de settings y no toca `active` porque no está en el body). Probado editando AMBOS workflows reales y re-consultando por GET: `binaryMode` siguió `"separate"`, `reuniones` siguió `active: true`, y los 139/151 nodos + connections quedaron byte-idénticos salvo lo editado. El error anterior venía de probar sobre un workflow **recién creado** (que nunca tuvo `binaryMode`), no sobre uno existente.

**Regla práctica para editar por API sin romper nada:** GET → modificar sólo los nodos que tocan → PUT con `{ name, nodes, connections, settings: { executionOrder: "v1" } }` (sin `binaryMode`/`availableInMCP`/`active`) → GET para verificar que `binaryMode` sigue y `active` no cambió. Aun así, `reuniones` está **`active: true` (en vivo)**: validar primero en `citas` (`active: false`) y tener un backup del JSON para poder restaurar con otro PUT.

**Reconfirmado 2026-07-29**: un PUT que reenvía `settings` **con** `binaryMode`/`availableInMCP` (eco literal de un GET previo) sigue devolviendo 400 "must NOT have additional properties" en ambos workflows — no es un caso aislado de 2026-07-24.

**Corregido 2026-08-03 — sí se puede editar por API, y es el método recomendado.** La conclusión de "solo a mano en la UI" que arrastraba este documento era errónea: mezclaba dos cosas distintas. Lo que la API rechaza es **incluir** `binaryMode`/`availableInMCP` en el body; **omitirlos** funciona perfectamente y los preserva. Probado aplicando el cambio de horario por día (§9.1) a los dos workflows: `PUT` con `settings: { executionOrder: "v1" }` → **200**, y el `GET` posterior devolvió `{"executionOrder":"v1","binaryMode":"separate","availableInMCP":false}` intacto, mismo número de nodos, mismas conexiones, mismos nodos deshabilitados y `active` sin tocar, en ambos. Es exactamente lo que ya decía el punto 3 de arriba (verificado 2026-07-24); la nota contradictoria venía de un intento fallido que sí mandaba `binaryMode` en el body.

**Receta corta:** GET → respaldo a disco → modificar solo los nodos necesarios sobre una copia (con *assert* de que el texto a reemplazar existe, para abortar sin enviar nada si el workflow cambió) → PUT `{ name, nodes, connections, settings: { executionOrder: "v1" } }` → GET y comparar `settings`, nº de nodos, conexiones, nodos deshabilitados y `active` contra el respaldo. Aplicar siempre primero en `citas`, verificar, y solo entonces en `reuniones`.

---

## 1. Qué es y qué hace

Workflow de n8n (nombre de referencia: **"TESTS Onboarding Appointment scheduling / CITAS MULTITENANT"**) que actúa como el bot de atención conectado a la cuenta de Chatwoot de cada negocio. Por cada conversación entrante:

1. Decide en qué etapa del embudo está el lead y qué responder (LangChain + OpenAI).
2. Guarda memoria de la conversación (`n8n_chat_histories`, nodo `Postgres Chat Memory1`).
3. Extrae y guarda datos del lead (nombre, teléfono, email, ciudad, edad, identificación) a medida que la conversación los revela.
4. Agenda, reprograma o cancela citas (`scheduled_appointments`).
5. Envía eventos de conversión a **Meta Conversions API (CAPI)** cuando corresponde (ej. cita agendada).
6. Notifica por Gmail cuando se agenda, al cliente y al negocio, desde el Gmail del propio negocio (§24). **Ojo con el historial de este documento:** esta línea afirmaba lo mismo desde el principio y era **falsa para `citas`** — sólo `reuniones` enviaba correos; `citas` no enviaba ninguno hasta 2026-08-15.
7. Registra errores (`n8n_error_logs`) y follow-ups enviados (`n8n_followups_sent`).

Se dispara por **webhook entrante de Chatwoot** — el payload trae `body.account.id`, el identificador de cuenta de Chatwoot de ese negocio específico. Esa suscripción de webhook (evento `message_created`, apuntando a una de las dos URLs fijas según objetivo operativo — **citas** presenciales, este workflow, o **reuniones** virtuales, el workflow hermano de la sección 8) ya no se configura a mano en Chatwoot: el dashboard la crea sola durante el onboarding del negocio (ver [PROJECT_STATUS.md, sección 6.3](PROJECT_STATUS.md#63-webhooks-automáticos-hacia-chatwoot-sincronización-y-bot-de-n8n)).

---

## 2. El problema que resuelve: nunca confundir negocios

Antes de la auditoría de 2026-07 (ver [PROJECT_STATUS.md, sección 7](PROJECT_STATUS.md#7-fases-de-la-migración-todas-completas-y-probadas), fase 6), el workflow tenía credenciales y valores de negocio **editados a mano** en un nodo "Variables" cada vez que se quería probar o mover a producción con otro cliente. Eso es exactamente lo que se eliminó: hoy el negocio se resuelve **automáticamente** a partir del webhook entrante, nunca a mano.

### Patrón "Resolve Business"

Nodo Postgres al inicio del flujo. Entrada: `{{ $json.body.account.id }}` (el `chatwoot_account_id` que trae el webhook). Resuelve, en una sola query con joins:

```
organization_chatwoot_accounts (chatwoot_account_id → organization_id)
   → bre.projects (organization_id → bre_project_id, el proyecto BRE del negocio)
   → LEFT JOIN cw.meta_capi_configs   (por chatwoot_account_id, opcional)
   → LEFT JOIN cw.meta_ads_configs    (por chatwoot_account_id, opcional)
   → public.get_organization_secret(organization_id, 'chatwoot_api_token')  (vault)
```

Los `LEFT JOIN` son intencionales: un negocio puede no tener Meta Ads/CAPI configurado todavía y el flujo no debe romperse por eso.

### Corte por suspensión de cobranza (SL-PMO-007)

El esquema incluye `public.can_run_organization_automation(organization_id)`: devuelve `true`
únicamente para suscripciones `active` o `past_due`, y `false` para `suspended`, `canceled` o
una organización sin suscripción. El nodo **Resolve Business** de ambos workflows debe devolver:

```sql
s.status as subscription_status,
public.can_run_organization_automation(oca.organization_id) as billing_automation_allowed
```

Inmediatamente después de **Variables**, un nodo IF debe terminar la ejecución cuando
`billing_automation_allowed !== true`, antes de cualquier respuesta Chatwoot, follow-up,
llamada a OpenAI, Gmail o evento Meta CAPI. El branch bloqueado registra el motivo
`subscription_suspended` en el log técnico y finaliza sin marcar ni modificar la conversación.
Chatwoot sigue recibiendo el mensaje entrante y conserva el historial; Simplia mantiene el acceso
administrativo.

Esta edición quedó aplicada por GET → PUT → GET en **citas y reuniones** el 2026-10-23.
`Resolve Business` devuelve `subscription_status` y `billing_automation_allowed`; el nodo
`BILLING_AUTOMATION_ALLOWED` continúa únicamente cuando el RPC devuelve `true`. El branch
`SUBSCRIPTION_AUTOMATION_BLOCKED` registra `subscription_suspended` y termina sin responder,
marcar la conversación ni llamar OpenAI, correo, calendario o Meta. El script reproducible es
`scripts/billing/deploy-billing-suspension-gate-2026-10-23.mjs`.

### `url_chatwoot` — base URL por negocio (self-hosted), corregido 2026-07-17

**Antes** (bug): la línea que construye `url_chatwoot` tenía la base **hardcodeada** a `app.chatwoot.com`:

```sql
'https://app.chatwoot.com//api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot
```

Eso solo funciona si TODOS los negocios viven en Chatwoot Cloud. Con Chatwoot **self-hosted** (cada negocio en su propia instancia, ej. Railway), el bot llamaría a `app.chatwoot.com` en vez de la instancia del negocio → no podría responder ni etiquetar. Se agregó la columna `public.organization_chatwoot_accounts.chatwoot_base_url` (migración `20260717170000`, poblada en la activación por `organization-integrations-api`), y la línea ahora la lee con fallback al Cloud:

```sql
rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/') || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot
```

`coalesce` mantiene a los negocios Cloud (columna `NULL`) funcionando igual; solo los self-hosted (columna con su URL) apuntan a su instancia. **Este mismo cambio de una línea va en AMBOS workflows** (citas y reuniones) — sus nodos `Resolve Business` son idénticos. Se puede aplicar por API con la receta de la sección 0 (PUT omitiendo `binaryMode`/`availableInMCP`, que se preservan solos) o a mano en la UI.

### Nodo "Variables"

Todo lo que devuelve "Resolve Business" se copia a un nodo `Set` llamado **Variables**, que es la única fuente que el resto del workflow debe leer (`$('Variables').first().json.*`). Ningún otro nodo debería tener un valor de negocio hardcodeado.

Campos que trae hoy:

| Campo | Origen | Uso |
|---|---|---|
| `url_chatwoot` | Resolve Business | Llamadas a la API de Chatwoot (labels, respuestas) |
| `project_id` (= `bre_project_id`) | Resolve Business | Filtro en **todas** las queries a `public.n8n_*`/`scheduled_appointments` |
| `conversation_id`, `contact_id` | Webhook | Identifican la conversación dentro del negocio |
| `chatwoot_api_token` | Vault (`get_organization_secret`) | Header `api_access_token` en llamadas a Chatwoot |
| `meta_capi_dataset_id` | `cw.meta_capi_configs` | Envío de eventos CAPI |
| `meta_capi_enabled` | `cw.meta_capi_configs.enabled` | Gate por negocio; el token nunca viaja por n8n |
| `bot_runtime_secret` | Vault (`qualification_runtime_shared_secret`) | Autenticación del POST interno a `meta-capi-bot` |
| `meta_ads_access_token` | **Vault** (`get_organization_secret(oca.organization_id, 'meta_ads_access_token')`) desde 2026-07-29 | Resuelto por consistencia con el patrón; ningún nodo de n8n lo consume todavía (Meta Ads Insights vive en el dashboard React, no aquí) |

**Meta tokens → Vault:** Meta Ads conserva su lectura histórica en `Resolve Business`, pero CAPI dejó de leer el token en n8n el 12-oct-2026. `meta-capi-bot` lo resuelve por organización desde Supabase y usa la columna legacy solo como respaldo de transición. El workflow lleva únicamente estado, conjunto principal y secreto interno de servicio.

**Pendiente (no agregado todavía)**: `meta_ads_account_id` — "Resolve Business" ya lo trae (alias `mac.ad_account_id`) pero el nodo Variables no lo copia. Sigue siendo inconsecuente porque ningún nodo de n8n lo consume.

---

## 3. Redis: por qué las keys llevan el `project_id` adelante

Nodos `Get_Messages`, `Save`, `Delete storage` guardan estado de corto plazo de la conversación (buffer de mensajes mientras el bot "piensa"). La key es:

```
{{ $('Variables').first().json.project_id }}::{{ $('Variables').first().json.conversation_id }}
```

**Por qué no basta con `conversation_id` solo**: en Chatwoot, `conversation_id` es un entero autoincremental **por cuenta**, no global. Dos negocios distintos (dos cuentas de Chatwoot distintas) pueden tener ambos una conversación con `id = 42` al mismo tiempo. Sin el prefijo `project_id::`, el estado de un negocio se pisaría con el de otro en Redis.

---

## 4. Tablas de Postgres que este workflow toca directamente

Todas en el schema **`public`** (nunca `cw` — ver la distinción con el archivo histórico en la sección 11 de `PROJECT_STATUS.md`). Todas se filtran por `bre_project_id` (no `organization_id`; ese solo se usa dentro de "Resolve Business" para llegar a `bre_project_id`):

| Tabla | Para qué la usa n8n |
|---|---|
| `public.n8n_chat_histories` | Memoria de conversación (LangChain `Postgres Chat Memory1` + queries manuales de "últimos N mensajes"). `session_id` = `project_id::conversation_id`. `id` es `bigint generated always as identity` (no `uuid`) a propósito, para que `ORDER BY id DESC` = "más reciente" funcione. |
| `public.scheduled_appointments` | Crear/reprogramar/cancelar citas. Columna de sede es **`agency`** (no `location_name` — se renombró en la auditoría de 2026-07 para que coincidiera con lo que el nodo "create new appointment" ya esperaba). |
| `public.n8n_followups_sent` | Registro de follow-ups automáticos ya enviados (para no repetir). |
| `public.n8n_error_logs` | Errores del workflow. |
| `public.integration_project_ids` | Tabla puente histórica; usarla como referencia de solo lectura, no agregar lógica nueva sobre ella sin revisar primero si sigue vigente. |

### ~~Dos credenciales de Postgres en juego — riesgo no confirmado~~ → CERRADO (2026-08-05)

La versión anterior de esta sección advertía de dos credenciales Postgres distintas
(`NTgYp5yuXRg5wAuG` en ~15 nodos y `USjqlUaoL4zXCXFl` solo en "Resolve Business") y de que, si
apuntaran a proyectos distintos, el workflow resolvería negocios contra una base y leería/escribiría
contra otra, en silencio. Era el ítem de mayor riesgo de la lista.

**Ya no aplica.** Leídos los dos workflows por la API el 2026-08-05, **todos** los nodos Postgres de
`citas` (15) y de `reuniones` (15) usan **una sola** credencial: `0bbeSrwCut57D5Gb`
("Simplia Leads SaaS Production"). Ninguna de las dos credenciales antiguas aparece ya en ninguno de
los dos. El workflow de Campañas y el de soporte usan esa misma. Se deja escrito el hallazgo porque
la duda estuvo abierta meses y conviene que nadie la reabra sin datos.

---

## 4.1. Bug crítico corregido en 2026-07-08: `bre_project_id`/`organization_id` nunca se poblaban en `n8n_chat_histories`

**Síntoma reportado**: el nodo `Get Chat History1` (y `Get Chat History3`, `Get Chat History`) devolvía "No output data returned" pese a que `Postgres Chat Memory1` sí estaba guardando los mensajes correctamente.

**Causa raíz** (confirmada contra la base de producción, `imfgvtcqisknzuyzhsur`, no es una suposición): `Postgres Chat Memory1` es el nodo nativo de LangChain para memoria de conversación — solo sabe escribir `session_id` y `message`. Las columnas `bre_project_id`, `organization_id` y `conversation_id` de `public.n8n_chat_histories` existen en la tabla (se agregaron para poder filtrar por negocio) pero **no había ningún trigger que las rellenara**, así que quedaban `NULL` en cada fila nueva para siempre.

Todas las queries de este workflow que filtran `n8n_chat_histories` por `bre_project_id` (`Get Chat History1/3`, `Get Chat History`, `update data n8n_Chat_histories`, `appointment scheduled`, `appointment scheduled1`) devolvían 0 filas — y como n8n detiene una rama cuando un nodo Postgres no devuelve filas, esto dejaba **muertas** las ramas completas de: clasificación de `pipeline_stage`/etiquetas de Chatwoot (`PIPELINE_STAGE_MATCHER` → `label lead`), guardado de datos del lead (`update data n8n_Chat_histories`), aviso de "tiene dudas" por Gmail, y toda la confirmación de citas desde el chat (`Does it have >=3 'human' conversations?` en adelante, hasta `create new appointment`/`payload Meta CAPI`/`CAPI meta`).

Efecto colateral (no reportado, encontrado al validar): el cron horario `archive-onboarding-live-data` (`supabase/functions/archive-onboarding-live-data/index.ts`) también filtra `n8n_chat_histories` por `organization_id`, así que el archivado histórico de esta tabla hacia `cw.n8n_chat_histories` llevaba 0 filas copiadas siempre, para todos los negocios.

**Fix aplicado** (migración `n8n_chat_histories_tenant_backfill`, 2026-07-08): función + trigger `before insert` en `public.n8n_chat_histories` que desempaqueta `session_id` (formato `bre_project_id::conversation_id`) para poblar `bre_project_id`/`conversation_id`, y resuelve `organization_id` vía `bre.projects`. Mismo patrón que `bre.set_project_organization_id()` (`supabase/migrations/20260630120000_saas_tenancy_runtime.sql`). Se incluyó backfill de las filas ya existentes. No requirió ningún cambio en el canvas de n8n — `Postgres Chat Memory1` sigue igual, Postgres rellena el resto solo. Verificado con un insert de prueba (rollback) tras aplicar la migración.

---

## 4.2. Gotcha permanente: `RENDER_PROMPT_FROM_DB` — `$json` dentro de un `{{ }}` del `compiled_prompt` NUNCA es el lead

El nodo `RENDER_PROMPT_FROM_DB` evalúa las expresiones `{{ ... }}` que vienen embebidas en `compiled_prompt` (generado por `onboarding-bre-api`, ver `ONBOARDING_BRE_MIGRATION.md`) **antes** de que el texto llegue al `AI Agent Conversational` como `systemMessage` — su salida `.compiled_prompt` ya es el resultado evaluado, no el original (ver `compiled_prompt_original` para eso). Dentro de esa evaluación, `$json` está atado al **input del propio nodo** — es decir, la fila que devuelve "Bring BRE bot version" (metadata de `bre.prompt_versions`/`bre.matcher_versions`/`bre.projects`). **`$json` nunca contiene datos del lead** (nombre, celular, fecha, hora, correo, etc.) — esos viven en `body.sender.custom_attributes` del nodo `Webhook`, no en el item que fluye hacia este nodo.

Bug real que esto causó (encontrado 2026-07-09, ver `ONBOARDING_BRE_MIGRATION.md`): plantillas generadas con condicionales tipo `{{ !$json.hora ? '• La hora...' : '' }}` se evaluaban **siempre** como "falta" (porque `$json.hora` es `undefined` ahí, sin importar lo que el cliente ya haya dicho en la conversación), así que el bot repetía preguntas ya respondidas indefinidamente. Los únicos `{{ }}` que sí resuelven correctamente son los que leen `$('Webhook').first().json...` (por ejemplo el condicional de canal para pedir celular) — esos apuntan a un nodo real con los datos del webhook actual, no al item de paso de `RENDER_PROMPT_FROM_DB`.

**Regla para cualquier plantilla nueva que se agregue a `onboarding-bre-api`**: nunca generar un `{{ }}` que dependa de `$json.<campo-del-lead>` para decidir qué mostrar. Si la decisión depende de datos ya conversados por el lead, esa lógica debe ser una instrucción en lenguaje natural que el modelo interprete con su propia memoria de la conversación (ver bloque "MEMORIA Y CONTEXTO" en `onboarding-bre-api/index.ts`), no una expresión que n8n evalúe de antemano.

---

## 5. Meta CAPI: flujo de eventos de conversión

- `META_CAPI_GATE` (nodo IF): decide si hay algo que enviar. Ver **§20**.
- `payload Meta CAPI` (nodo Code): entrega organización, conversación y reserva al endpoint interno.
- `CAPI meta` (nodo HTTP Request): llama a `meta-capi-bot`, que construye el evento y llama a Graph con la configuración del negocio.

Cadena completa en ambos workflows:

```
create new appointment
      → META_CAPI_GATE
          ├─ true  → payload Meta CAPI → CAPI meta
          └─ false → (sin conectar: fin limpio)
```

**Estado actual (12-oct-2026):** los tres nodos están activos y el gate toma `meta_capi_enabled` y `meta_capi_dataset_id` desde `Resolve Business`/`Variables`. n8n no lee el token de Meta: `meta-capi-bot` lo resuelve desde la organización, verifica plan y suscripción, consulta el clic de WhatsApp y registra cada respuesta. `npm run verify:n8n` comprueba esta ruta. El evento ficticio del botón del SaaS es independiente.

> El párrafo que ocupaba este lugar decía que `payload Meta CAPI`/`CAPI meta` seguían con las credenciales de Simplia hardcodeadas. Eso se resolvió el 2026-07-08 (§6 punto 2) y la nota había quedado desactualizada.

---

## 6. Pendientes conocidos (última auditoría: 2026-07-08)

1. ~~`Postgres Chat Memory1` con `Table Name` = `n8n_chat_histories_test`~~ — **Resuelto** (verificado 2026-07-08): el campo ya dice `n8n_chat_histories`.
2. ~~`payload Meta CAPI`/`CAPI meta` no leían del negocio~~ — **Resuelto**: el gate lee estado y conjunto desde `Variables`; el endpoint interno resuelve el resto sin exponer el token a n8n (§5, actualización del 12-oct-2026).
3. ~~`Variables` sin `meta_ads_account_id`/`meta_ads_access_token`~~ — **Resuelto** (verificado 2026-07-08): ya están presentes.
4. ~~Confirmar si las dos credenciales de Postgres apuntan al mismo proyecto Supabase~~ — **Resuelto** (verificado 2026-07-08): todos los nodos Postgres del workflow usan ya una sola credencial (`USjqlUaoL4zXCXFl`), confirmada contra `imfgvtcqisknzuyzhsur` vía MCP.
5. **Sticky Notes 11/36/37** — describen el flujo manual viejo ("cambiar url_chatwoot/project_id a mano") o dicen que Meta CAPI está "fuera de alcance", ya no es cierto — limpieza cosmética, no bloqueante. **Desde 2026-08-13 desinforman por partida doble**: Meta CAPI no solo está dentro de alcance, además tiene su propio gate (§20).
6. ~~Contenido hardcodeado por negocio en Gmail ("Send a message"/"Send a message2": "Justin Clinic"/"Monte Midas")~~ — **Resuelto** (2026-07-08): `Resolve Business` ahora hace join con `public.organizations` y trae `organization_name`; `Variables` lo copia; ambos nodos Gmail (asunto y, en `Send a message2`, también la firma del HTML) usan `{{ $('Variables').first().json.organization_name }}`. **Nota 2026-07-10**: quedaban 2 "Monte Midas" residuales dentro del HTML de `Send a message2` (el `<title>` y la firma) que la corrección de 2026-07-08 no cubrió; se limpiaron manualmente y se verificó contra el workflow vivo — hoy el cuerpo usa `organization_name` en ambos puntos.
7. **Nodo deshabilitado `ai last messagges equals to second-to-last?1`** — tiene una query sin scope por negocio (`session_id` sin el prefijo `project_id::`). Como está `disabled` no urge, pero es una trampa si alguien lo reactiva sin corregirlo primero.
8. ~~**OpenAI key del razonamiento del bot** — sigue siendo global~~ → **RESUELTO el 2026-07-31**: efectivamente hubo que reemplazar los nodos LangChain por HTTP Request, y se hizo. Chat y transcripción de voz usan ya la clave del propio negocio. Ver sección 11.
9. ~~"Bring BRE bot version" debe pasar a leer la versión PUBLICADA~~ — **Resuelto y verificado (2026-07-29)**. La query en `citas` y `reuniones` pasó de `ORDER BY version_number DESC LIMIT 1` a `ORDER BY (status = 'published') DESC, version_number DESC LIMIT 1`, aplicado a mano en la UI de n8n (en su momento se creyó que la API lo bloqueaba; ver la corrección de método en la sección 0) y confirmado por lectura (`GET`) en ambos workflows. Con degradación segura: un proyecto sin ninguna versión `published` sigue tomando la última por número. **Verificación end-to-end pendiente**: a la fecha de este cambio, ningún negocio real tiene una versión `published` (confirmado por SQL) — o sea que "Publicar"/"Rollback" desde `/ajustes` nunca tuvieron efecto real hasta ahora, y todavía no se ha probado en vivo que el bot efectivamente responda con la versión publicada tras un publish/rollback.
10. ~~Kill switch + horario de atención configurables (módulo Ajustes) — pendiente de aplicar a mano~~ — **Resuelto**. Ver la sección 9 completa más abajo: los 3 nodos ya están aplicados, habilitados y verificados por lectura del grafo completo de conexiones en ambos workflows. Queda pendiente la prueba en vivo (mensaje real con el bot apagado/dentro y fuera de horario) y un endurecimiento no urgente del cálculo de zona horaria (ver el cierre de la sección 9).

---

## 7. Reglas para trabajar sobre este workflow en el futuro

- Nunca reutilizar credenciales reales de un negocio para pruebas — solo datos sintéticos/desechables.
- Cualquier valor que cambie por negocio se resuelve vía `Resolve Business` → `Variables`; nunca se hardcodea en un nodo downstream, ni siquiera "temporalmente para probar".
- Al pedir una auditoría de una nueva versión del JSON, comparar explícitamente contra la sección 6 (pendientes) de este documento — la mayoría de las rondas de revisión son sobre si esos ítems ya se cerraron o no.
- Si se resuelve alguno de los pendientes de la sección 6, actualizar este archivo en el mismo cambio (no dejarlo desincronizado).
- Estas reglas aplican por igual a la variante de reuniones (sección 8) — es el mismo patrón multitenant con otro objetivo operativo.

---

## 8. Variante de reuniones: "Onborading Meeting scheduling"

Workflow hermano en la misma instancia de n8n (id `wPpki2jnvFZNInw3`), la segunda de las "dos URLs fijas" de la sección 1. Mismo esqueleto que el de citas, pero en vez de agendar citas presenciales por sede (`agency`), agenda **reuniones virtuales con Google Meet**. El 2026-07-10 se alineó por completo al patrón multitenant del workflow de citas (vía n8n MCP, verificado nodo a nodo contra el workflow de citas vivo); antes de esa fecha arrastraba el patrón manual viejo entero.

### Qué comparte con el de citas (tras el alignment de 2026-07-10)

- `Resolve Business` → `Variables` idénticos (byte a byte).
- Una sola credencial Postgres en TODOS los nodos: `USjqlUaoL4zXCXFl` (producción SaaS, proyecto `imfgvtcqisknzuyzhsur`).
- Todos los llamados a Chatwoot con header `api_access_token = {{ $('Variables').first().json.chatwoot_api_token }}` — sin credenciales `httpHeaderAuth` fijas.
- Queries sobre `public.n8n_chat_histories` / `public.scheduled_appointments` reales, filtradas por `bre_project_id` + `status = 'scheduled'`, con la misma normalización de timezone (`appointment_timezone` → `business_timezone` → `America/Guayaquil`).
- Cancelación por soft-cancel (`status = 'cancelled'`), nunca DELETE físico.
- `RENDER_PROMPT_FROM_DB` con el mismo código auditado (2026-07-09) del workflow de citas.
- Gmail unificado en `simplia.social@gmail.com` con `organization_name` dinámico.

### Qué es propio de reuniones

- **Google Calendar**: `Create an event` crea el evento con Google Meet; `create new appointment` guarda `meeting_link` (desde `hangoutLink`/`htmlLink`) y `meeting_id` (el `id` del evento) en `scheduled_appointments`. La cancelación (`delete quote`) devuelve `meeting_id` en el RETURNING para que `Delete an event` elimine el Meet del calendario.
- **Envío del link**: `Send meeting link` (Gmail al cliente) + `send link meeting id` (mensaje en la conversación de Chatwoot).
- **Timezones**: guarda `business_timezone` y `requester_timezone` (no `appointment_timezone` ni `agency` — no hay sede física). La normalización de las queries cae entonces en `business_timezone`.
- `EXTRACT_CONFIRMATION_TEMPLATE` emite su resultado bajo `.json.output.*` (anidado), a diferencia del de citas que emite plano — respetar esa forma al tocar expresiones downstream.

### Bugs encontrados y corregidos en el alignment (2026-07-10)

1. Todas las queries apuntaban a `n8n_chat_histories_test` / `scheduled_appointments_test` con columna `project_id` — **tablas que no existen en producción**: el flujo habría fallado el 100% de las ejecuciones contra la base correcta.
2. `Send meeting link` referenciaba un nodo inexistente (`EXTRACT_AND_VALIDATE_APPOINTMENT_DATA`, ×3) — rompía toda confirmación de reunión.
3. `meeting_link`/`meeting_id` se insertaban **vacíos**, así que `Delete an event` nunca habría podido borrar el Meet al cancelar.
4. `RENDER_PROMPT_FROM_DB` estaba deshabilitado (el prompt llegaba al agente sin evaluar) y con una versión vieja del código.
5. ~15 nodos Postgres con la credencial legacy `NTgYp5yuXRg5wAuG` y ~23 nodos Chatwoot con credenciales `httpHeaderAuth` fijas de negocios de prueba.

### Pendientes propios de esta variante

1. **Google Calendar/Gmail por negocio** — ver la **sección 10**. El OAuth de Google por organización **ya existe** (onboarding + `google-calendar-oauth-callback`, validado 2026-07-15) y desde 2026-07-24 también guarda el `refresh_token` en el vault y pide el scope `gmail.send`. **Aplicado 2026-07-24 en `reuniones`**: `Create an event`, `Delete an event` y `Send meeting link` ya son nodos **Code** que resuelven el token OAuth del negocio (`Variables.google_*`) y llaman a las APIs de Google Calendar/Gmail directamente → cada negocio agenda en SU calendario y envía la confirmación desde SU Gmail. Falta la **prueba de ejecución real** (agendar/cancelar una reunión de prueba) y decidir si las notificaciones internas de `citas`/`reuniones` también salen desde el Gmail del negocio (hoy salen desde Simplia, más robusto).
2. **El workflow está inactivo**: falta la prueba end-to-end real (webhook de Chatwoot → agendar → cancelar una reunión de prueba) antes de activarlo en producción.

### Gotcha del validador de n8n-mcp (aplica a ambos workflows)

`n8n_validate_workflow` reporta como "error" que las queries Postgres con `{{ }}` no llevan el prefijo `=` ("Mixed literal text and expression requires = prefix"). Es un **falso positivo**: el workflow de citas activo en producción arroja exactamente los mismos 10 "errores" y funciona — el nodo Postgres evalúa `{{ }}` en el campo query sin ese prefijo. No "corregirlo": mantener las queries igual que el workflow de citas probado.

---

## 9. Kill switch + horario de atención configurables (módulo Ajustes) — aplicado y verificado

**Estado (2026-07-29): aplicado en ambos workflows.** Lo que sigue documenta el cambio (para referencia y para el próximo negocio que configure un horario) y dejó de ser una instrucción pendiente. Verificado por lectura completa del grafo de conexiones de ambos workflows el 2026-07-29: los 3 nodos (`Resolve Business` con `bot_enabled`/`service_hours`, `Variables` con los 2 campos nuevos, `activation schedule` con la lógica configurable) están presentes, habilitados y cableados exactamente como se describe abajo, en `citas` y `reuniones`.

Verificado por lectura (GET, solo lectura) de ambos workflows vía la API pública el 2026-07-24: **ambos ya tienen el mecanismo de gate que este cambio necesita**, solo estaba hardcodeado. El flujo real (idéntico en citas `AxLLw9gXslVlv4Mn` y reuniones `wPpki2jnvFZNInw3`):

```
Resolve Business → Variables → Incoming Message? → activation schedule → Does it meet the schedule? → Agent? (continúa) / No Operation, do nothing4 (no hace nada)
```

`activation schedule` (nodo Code) calcula un booleano `allow`; `Does it meet the schedule?` (nodo IF) lee `{{ $('activation schedule').first().json.allow }}` y decide si el flujo sigue o se detiene ahí — **exactamente el comportamiento que necesita tanto el kill switch como el horario de atención**. No hace falta tocar el nodo IF en absoluto.

Hoy la regla en `activation schedule` está **hardcodeada e invertida respecto a "horario de atención" normal** (sábado y domingo siempre permitido; lunes a viernes solo de 18:00 a 09:00, cruzando medianoche) — no lee nada de la base de datos. Este cambio la reemplaza por una regla **configurable por negocio desde `/ajustes`** (`bre.projects.bot_enabled` + `bre.service_hours`, migración `20260724120000_bot_kill_switch_and_service_hours.sql`), manteniendo el mismo contrato de salida (`allow` + `debug_schedule`) para no tocar el IF.

**Diseño de compatibilidad**: si un negocio nunca configuró horario de atención en Ajustes (`service_hours_configured = false`), **no se aplica ninguna restricción de horario** — solo manda el kill switch. Esto evita silenciar retroactivamente negocios que ya usan el bot (recordar: `reuniones` está `active: true`, en vivo) antes de que alguien toque esta pantalla nueva.

### Paso 1 — Nodo `Resolve Business` (Postgres): reemplazar la query completa

Reemplazar el contenido del campo *Query* por este texto completo (agrega `bot_enabled` + un `LEFT JOIN bre.service_hours`; todo lo demás es idéntico a la query actual):

```sql
select
  rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/') || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot,
  p.id as project_id,
  public.get_organization_secret(oca.organization_id, 'chatwoot_api_token') as chatwoot_api_token,
  public.get_organization_secret(oca.organization_id, 'chatwoot_webhook_secret') as chatwoot_webhook_secret,
  mcc.dataset_id as meta_capi_dataset_id,
  coalesce(mcc.enabled, false) as meta_capi_enabled,
  mac.ad_account_id as meta_ads_account_id,
  public.get_organization_secret(oca.organization_id, 'meta_ads_access_token')  as meta_ads_access_token,
  oca.organization_id,
  o.name as organization_name,
  p.bot_enabled,
  (sh.project_id is not null) as service_hours_configured,
  coalesce(sh.timezone, 'America/Guayaquil') as service_hours_timezone,
  coalesce(sh.weekday_enabled, false) as service_hours_weekday_enabled,
  sh.weekday_start as service_hours_weekday_start,
  sh.weekday_end as service_hours_weekday_end,
  coalesce(sh.saturday_enabled, false) as service_hours_saturday_enabled,
  sh.saturday_start as service_hours_saturday_start,
  sh.saturday_end as service_hours_saturday_end,
  coalesce(sh.sunday_enabled, false) as service_hours_sunday_enabled,
  sh.sunday_start as service_hours_sunday_start,
  sh.sunday_end as service_hours_sunday_end
from public.organization_chatwoot_accounts oca
join bre.projects p
  on p.organization_id = oca.organization_id
join public.organizations o
  on o.id = oca.organization_id
left join cw.meta_capi_configs mcc
  on mcc.account_id = oca.chatwoot_account_id
left join cw.meta_ads_configs mac
  on mac.account_id = oca.chatwoot_account_id
left join bre.service_hours sh
  on sh.project_id = p.id
where oca.chatwoot_account_id = {{ $('Webhook').first().json.body.account.id }}::bigint
order by p.created_at asc
limit 1;
```

> Nota (2026-07-29): las líneas `meta_capi_access_token`/`meta_ads_access_token` de arriba ya reflejan el cambio de la sección 2 ("Meta tokens → Vault") — este bloque muestra la query **actual** de `Resolve Business`, no solo lo que se pegó originalmente el 2026-07-24 para el kill switch. Los dos cambios (kill switch + Meta Vault) terminaron tocando el mismo nodo.

### Paso 2 — Nodo `Variables` (Set): agregar 2 campos nuevos

Con "+ Add field", agregar (dejar el resto de campos existentes intactos):

| Name | Type | Value |
|---|---|---|
| `bot_enabled` | Boolean | `={{ $('Resolve Business').first().json.bot_enabled }}` |
| `service_hours` | String | ver expresión completa abajo |

Valor completo del campo `service_hours` (una sola línea, cópiala tal cual — arma un JSON con los 3 rangos para que el Code node lo parsee con una sola variable en vez de 10 campos sueltos):

```
={{ JSON.stringify({ configured: $('Resolve Business').first().json.service_hours_configured, timezone: $('Resolve Business').first().json.service_hours_timezone, weekday: { enabled: $('Resolve Business').first().json.service_hours_weekday_enabled, start: $('Resolve Business').first().json.service_hours_weekday_start, end: $('Resolve Business').first().json.service_hours_weekday_end }, saturday: { enabled: $('Resolve Business').first().json.service_hours_saturday_enabled, start: $('Resolve Business').first().json.service_hours_saturday_start, end: $('Resolve Business').first().json.service_hours_saturday_end }, sunday: { enabled: $('Resolve Business').first().json.service_hours_sunday_enabled, start: $('Resolve Business').first().json.service_hours_sunday_start, end: $('Resolve Business').first().json.service_hours_sunday_end } }) }}
```

### Paso 3 — Nodo `activation schedule` (Code): reemplazar todo el código

Borrar el contenido actual del campo *JavaScript Code* y pegar esto completo:

```javascript
/**
 * Kill switch + horario de atención configurables por negocio (módulo Ajustes).
 * - bot_enabled = false -> allow = false siempre ("no entra nada de nada").
 * - Si el negocio no ha configurado horario de atención (configured = false),
 *   no se aplica ninguna restricción de horario (solo el kill switch manda),
 *   para no afectar negocios que todavía no usan esta función.
 * - Si configured = true, se evalúa el día actual contra weekday/saturday/sunday.
 */

const TZ_FALLBACK = 'America/Guayaquil';

const botEnabled = $('Variables').first().json.bot_enabled !== false;

let serviceHours;
try {
  serviceHours = JSON.parse($('Variables').first().json.service_hours || '{}');
} catch (e) {
  serviceHours = {};
}

if (!botEnabled) {
  return [{
    json: {
      ...$json,
      allow: false,
      debug_schedule: { reason: 'bot_disabled' },
    },
  }];
}

if (!serviceHours.configured) {
  return [{
    json: {
      ...$json,
      allow: true,
      debug_schedule: { reason: 'no_service_hours_configured' },
    },
  }];
}

const TZ = serviceHours.timezone || TZ_FALLBACK;
const now = new Date(new Date().toLocaleString('en-US', { timeZone: TZ }));
const day = now.getDay(); // 0=Sun ... 6=Sat
const hour = now.getHours();
const minute = now.getMinutes();
const minutes = hour * 60 + minute;

const toMinutes = (hhmm) => {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};

const isWithinRange = (startMinutes, endMinutes) => {
  if (startMinutes === null || endMinutes === null) return false;
  if (startMinutes <= endMinutes) {
    return minutes >= startMinutes && minutes < endMinutes;
  }
  // Rango que cruza medianoche (ej.: 18:00 -> 09:00).
  return minutes >= startMinutes || minutes < endMinutes;
};

let allow = false;
let windowUsed = null;

if (day === 0 && serviceHours.sunday?.enabled) {
  windowUsed = 'sunday';
  allow = isWithinRange(toMinutes(serviceHours.sunday.start), toMinutes(serviceHours.sunday.end));
} else if (day === 6 && serviceHours.saturday?.enabled) {
  windowUsed = 'saturday';
  allow = isWithinRange(toMinutes(serviceHours.saturday.start), toMinutes(serviceHours.saturday.end));
} else if (day >= 1 && day <= 5 && serviceHours.weekday?.enabled) {
  windowUsed = 'weekday';
  allow = isWithinRange(toMinutes(serviceHours.weekday.start), toMinutes(serviceHours.weekday.end));
}

return [{
  json: {
    ...$json,
    allow,
    debug_schedule: {
      tz: TZ,
      now_local: now.toString(),
      day, hour, minute, minutes,
      windowUsed,
      serviceHours,
    },
  },
}];
```

**Endurecimiento pendiente (no urgente, redactado pero no aplicado a 2026-07-29)**: el cálculo `new Date(new Date().toLocaleString('en-US', { timeZone: TZ }))` funciona pero depende de que el runtime soporte ese formato intermedio. Reemplazo determinista propuesto con `Intl.DateTimeFormat(...).formatToParts()` en vez de reparsear un string — no se aplicó porque ningún negocio real tiene todavía una fila en `bre.service_hours`, así que esa rama del código no se ejecuta hoy en producción. Aplicar junto con la primera vez que un negocio real configure horario de atención.

### Paso 4 — Nada más que tocar

- `Does it meet the schedule?` (IF): **no se toca**, sigue leyendo `{{ $('activation schedule').first().json.allow}}`.
- Repetir los 3 pasos en **ambos** workflows (citas y reuniones) — el código de `activation schedule` y la query de `Resolve Business` son byte-a-byte idénticos en los dos, así que el mismo texto sirve para ambos.
- Guardar cada workflow desde la UI de n8n, o por API con la receta de la sección 0 (PUT omitiendo `binaryMode`/`availableInMCP`: se preservan solos; incluirlos es lo que da 400).

### Verificación después de pegar los cambios

Estado a 2026-07-29: el punto 1 ya se verificó pasivamente con tráfico real de producción (ejecución de `citas` del 2026-07-28, `debug_schedule.reason = "no_service_hours_configured"`, llegó hasta el agente con normalidad). Los puntos 2-4 quedan como prueba en vivo pendiente, a ejecutar cuando convenga:

1. ~~Enviar un mensaje de prueba desde un negocio con `bot_enabled = true` y sin fila en `bre.service_hours`~~ — verificado con tráfico real (ver arriba).
2. Desde `/ajustes` → sección Bot, apagar el bot de un proyecto de prueba → enviar un mensaje → el workflow debe caer en "No Operation, do nothing4" (revisar la ejecución en n8n, no debe llegar a "Agent?").
3. Configurar un horario de atención acotado (ej. solo 10:00-11:00 de lunes a viernes) y probar un mensaje dentro y fuera de ese rango.
4. Reactivar el bot y quitar el horario de prueba antes de dejarlo en un negocio real.

---

## 9.1. Horario de atención por día individual (2026-08-03) — APLICADO Y VERIFICADO

**Motivo:** el horario de atención agrupaba lunes-viernes en un solo bloque (`weekday`). Un negocio no podía cerrar solo un día puntual (ej. miércoles) ni darle un horario distinto a cada día. Se pidió que fuera "súper robusto": los 7 días configurables de forma independiente, válido tanto para `citas` como para `reuniones`.

**Estado: cerrado el 2026-08-03.** Los tres cambios de abajo están aplicados en **ambos** workflows, por API (ver la nota de método al final de esta sección) y verificados por lectura independiente: los 7 días presentes en `Resolve Business` y `Variables`, `activation schedule` con lookup por día, cero rastro de `weekday_` legacy, `settings` intacto (`binaryMode: "separate"`), mismo número de nodos (citas 137, reuniones 150), mismas conexiones, mismos nodos deshabilitados, `active: true` sin cambios.

**Lado repo (previo):**
- Migración `20260730120000_service_hours_per_day.sql` — agrega `monday_enabled/start/end` … `friday_enabled/start/end` a `bre.service_hours` (aditivo; la tabla tenía 0 filas en producción, sin backfill que hacer).
- `onboarding-bre-api`: `get_bot_settings`/`update_service_hours` leen y escriben los 7 días individuales.
- UI de `/ajustes` → Bot → Disponibilidad del bot: un switch + rango por cada uno de los 7 días, con botón "Copiar horario del lunes a Lun-Vie".

> ⚠️ **Las columnas legacy `weekday_enabled/start/end` ya no las lee nadie, pero siguen en la tabla.** No fiarse de ellas: `update_service_hours` **no** las escribe, así que conservan su valor por defecto (`true`, 09:00-18:00) aunque el negocio configure otra cosa. Mientras `Resolve Business` las leía, un negocio con "miércoles cerrado" o "martes 14:00-20:00" habría sido atendido igual 09:00-18:00 de lunes a viernes — fallo silencioso, sin error en ningún lado. Se pueden dropear en una migración posterior.

**Cambios aplicados en AMBOS workflows (citas `AxLLw9gXslVlv4Mn` y reuniones `wPpki2jnvFZNInw3`):**

### Paso 1 — Nodo `Resolve Business`: reemplazar las 9 líneas del bloque `weekday`/`saturday`/`sunday`

Buscar estas 9 líneas (siguen exactamente iguales desde la sección 9):

```sql
  coalesce(sh.weekday_enabled, false) as service_hours_weekday_enabled,
  sh.weekday_start as service_hours_weekday_start,
  sh.weekday_end as service_hours_weekday_end,
  coalesce(sh.saturday_enabled, false) as service_hours_saturday_enabled,
  sh.saturday_start as service_hours_saturday_start,
  sh.saturday_end as service_hours_saturday_end,
  coalesce(sh.sunday_enabled, false) as service_hours_sunday_enabled,
  sh.sunday_start as service_hours_sunday_start,
  sh.sunday_end as service_hours_sunday_end
```

Y reemplazarlas por estas 21 (agrega monday-friday individuales, saturday/sunday quedan igual):

```sql
  coalesce(sh.monday_enabled, false) as service_hours_monday_enabled,
  sh.monday_start as service_hours_monday_start,
  sh.monday_end as service_hours_monday_end,
  coalesce(sh.tuesday_enabled, false) as service_hours_tuesday_enabled,
  sh.tuesday_start as service_hours_tuesday_start,
  sh.tuesday_end as service_hours_tuesday_end,
  coalesce(sh.wednesday_enabled, false) as service_hours_wednesday_enabled,
  sh.wednesday_start as service_hours_wednesday_start,
  sh.wednesday_end as service_hours_wednesday_end,
  coalesce(sh.thursday_enabled, false) as service_hours_thursday_enabled,
  sh.thursday_start as service_hours_thursday_start,
  sh.thursday_end as service_hours_thursday_end,
  coalesce(sh.friday_enabled, false) as service_hours_friday_enabled,
  sh.friday_start as service_hours_friday_start,
  sh.friday_end as service_hours_friday_end,
  coalesce(sh.saturday_enabled, false) as service_hours_saturday_enabled,
  sh.saturday_start as service_hours_saturday_start,
  sh.saturday_end as service_hours_saturday_end,
  coalesce(sh.sunday_enabled, false) as service_hours_sunday_enabled,
  sh.sunday_start as service_hours_sunday_start,
  sh.sunday_end as service_hours_sunday_end
```

Nada más de la query cambia (mismo `from`/`join`/`where`).

### Paso 2 — Nodo `Variables`: reemplazar el valor del campo `service_hours`

Sigue siendo un único campo `service_hours` (String) con `JSON.stringify(...)`. Reemplazar su valor completo por (una sola línea):

```
={{ JSON.stringify({ configured: $('Resolve Business').first().json.service_hours_configured, timezone: $('Resolve Business').first().json.service_hours_timezone, monday: { enabled: $('Resolve Business').first().json.service_hours_monday_enabled, start: $('Resolve Business').first().json.service_hours_monday_start, end: $('Resolve Business').first().json.service_hours_monday_end }, tuesday: { enabled: $('Resolve Business').first().json.service_hours_tuesday_enabled, start: $('Resolve Business').first().json.service_hours_tuesday_start, end: $('Resolve Business').first().json.service_hours_tuesday_end }, wednesday: { enabled: $('Resolve Business').first().json.service_hours_wednesday_enabled, start: $('Resolve Business').first().json.service_hours_wednesday_start, end: $('Resolve Business').first().json.service_hours_wednesday_end }, thursday: { enabled: $('Resolve Business').first().json.service_hours_thursday_enabled, start: $('Resolve Business').first().json.service_hours_thursday_start, end: $('Resolve Business').first().json.service_hours_thursday_end }, friday: { enabled: $('Resolve Business').first().json.service_hours_friday_enabled, start: $('Resolve Business').first().json.service_hours_friday_start, end: $('Resolve Business').first().json.service_hours_friday_end }, saturday: { enabled: $('Resolve Business').first().json.service_hours_saturday_enabled, start: $('Resolve Business').first().json.service_hours_saturday_start, end: $('Resolve Business').first().json.service_hours_saturday_end }, sunday: { enabled: $('Resolve Business').first().json.service_hours_sunday_enabled, start: $('Resolve Business').first().json.service_hours_sunday_start, end: $('Resolve Business').first().json.service_hours_sunday_end } }) }}
```

### Paso 3 — Nodo `activation schedule`: reemplazar solo el bloque final (día de la semana)

Todo el nodo queda igual (kill switch, `configured=false` → sin restricción, `TZ`, `now`, `toMinutes`, `isWithinRange`) **excepto** el bloque final que decide qué ventana aplica hoy. Reemplazar exactamente este bloque:

```javascript
let allow = false;
let windowUsed = null;

if (day === 0 && serviceHours.sunday?.enabled) {
  windowUsed = 'sunday';
  allow = isWithinRange(toMinutes(serviceHours.sunday.start), toMinutes(serviceHours.sunday.end));
} else if (day === 6 && serviceHours.saturday?.enabled) {
  windowUsed = 'saturday';
  allow = isWithinRange(toMinutes(serviceHours.saturday.start), toMinutes(serviceHours.saturday.end));
} else if (day >= 1 && day <= 5 && serviceHours.weekday?.enabled) {
  windowUsed = 'weekday';
  allow = isWithinRange(toMinutes(serviceHours.weekday.start), toMinutes(serviceHours.weekday.end));
}
```

Por este (más simple: un solo lookup por día en vez de 3 ramas):

```javascript
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const todayKey = DAY_KEYS[day];
const todayWindow = serviceHours[todayKey];

let allow = false;
let windowUsed = null;

if (todayWindow?.enabled) {
  windowUsed = todayKey;
  allow = isWithinRange(toMinutes(todayWindow.start), toMinutes(todayWindow.end));
}
```

El resto del nodo (incluido `debug_schedule` al final, que expone `windowUsed`) no necesita cambios — `windowUsed` ahora será el nombre del día en inglés (`monday`, `tuesday`, …) en vez de `weekday`/`saturday`/`sunday`.

### Método usado y verificación (2026-08-03)

Se aplicó **por API**, con el protocolo de la sección 0 (que resultó correcto y desmiente la nota previa de "solo a mano"):

1. `GET` de ambos workflows → respaldo íntegro con fecha en el scratchpad.
2. Reemplazo de los 3 puntos sobre una copia del JSON, con *assert* previo de que cada texto a sustituir existía exactamente (si no coincide, aborta sin enviar nada).
3. `PUT` con **`{ name, nodes, connections, settings: { executionOrder: "v1" } }`** — es decir, **omitiendo** `binaryMode`/`availableInMCP` en vez de intentar reenviarlos.
4. `GET` de verificación con asserts automáticos.

**Resultado clave:** el `PUT` devolvió **200** y `settings` quedó `{"executionOrder":"v1","binaryMode":"separate","availableInMCP":false}` en los dos workflows — `binaryMode` **se preserva solo**, no hay que mandarlo. Lo que la API rechaza con 400 es *incluirlo* en el body, no omitirlo. Se aplicó primero en `citas`, se verificó, y solo entonces en `reuniones`.

Verificación funcional real, no solo estructural: se configuró un horario de prueba en Test 1 (**martes 14:00-20:00, miércoles cerrado**, resto 09:00-18:00, fin de semana cerrado) y se ejecutó el **código real del nodo** `activation schedule` (descargado del workflow ya desplegado) contra ese horario:

| Caso | Responde | Esperado |
|---|---|---|
| Martes 15:00 (dentro de 14:00-20:00) | sí | sí ✅ |
| Martes 10:00 (antes de las 14:00) | no | no ✅ |
| Miércoles 12:00 (día cerrado) | no | no ✅ |
| Lunes 10:00 (dentro de 09:00-18:00) | sí | sí ✅ |
| Sábado 10:00 (día cerrado) | no | no ✅ |
| Martes 15:00 con el bot apagado | no | no ✅ (`reason: bot_disabled`) |

También se comprobó que la query de `Resolve Business` devuelve exactamente lo configurado (martes 14:00-20:00, miércoles `false`) en vez de los valores por defecto de las columnas legacy. El horario de prueba se **borró** al terminar: ambos negocios quedan sin restricción de horario, como estaban.

---

## 10. Google por negocio (Calendar + Gmail) + correo de notificación por negocio — APLICADO Y VERIFICADO

**Objetivo:** que cada negocio (a) reciba los avisos internos del bot en SU correo, (b) los correos salgan
DESDE SU proveedor activo (Gmail u Outlook) y (c) las reuniones se agenden en SU calendario activo
(Google Calendar/Meet o Outlook/Teams) — en vez de la única identidad Google de Simplia hardcodeada.

> **Estado a 2026-08-03: cerrado y verificado en vivo.** Los nodos HTTP descritos aquí están aplicados en
> ambos workflows, y la ejecución `414` lo demuestra de punta a punta: el evento se creó en el Calendar del
> propio negocio (organizador `justin.gomezcoello@simpliaconsulting.com`, no Simplia) y los dos correos —el
> del cliente y el de aviso al negocio— salieron desde el Gmail del negocio con `sent: true`. Ver §16.
> El texto de abajo se conserva porque explica **por qué** hubo que usar HTTP Request en vez de las
> credenciales nativas, que sigue siendo la razón de fondo del diseño.

### Por qué HTTP Request y no la credencial nativa (la pregunta de "que cambie sola la credencial por negocio")

Un nodo **nativo** Gmail / Google Calendar de n8n queda atado a **un `credentialId` fijo**; n8n **no** permite
elegir la credencial por expresión en runtime. Por eso, en un workflow compartido multitenant, la única forma
real per-ejecución es **reemplazar esos nodos por nodos HTTP Request** que llaman a las APIs REST de Google con
un **access token del propio negocio**, derivado en cada ejecución del `refresh_token` guardado de ese negocio
(mismo tipo de reescritura que anota el ítem 8 de la sección 6 para OpenAI). Existe infra a medio construir que
crea una credencial nativa de Calendar por negocio vía API e inyecta el token (`_shared/n8n.ts`,
`google-calendar-oauth-callback`), pero **no se puede cablear al workflow** por ese muro — queda como legacy.

### Microsoft 365 (2026-09-18): misma razón, mismo patrón

Microsoft 365 se implementa como segunda rama dentro de los mismos nodos `Code`, no como nodos IF/Switch
separados. Motivo concreto: varios nodos downstream leen por nombre `$('Create an event')`; si el evento de
Google y el de Microsoft estuvieran en ramas excluyentes, la rama no ejecutada deja ese nombre sin datos y n8n
revienta al leerlo. Por eso `Create an event`, `Delete an event` y los 10 nodos de correo bifurcan internamente
por `Variables.calendar_provider` / `Variables.email_provider` y normalizan la salida.

Campos nuevos resueltos en `Resolve Business` y copiados por `Variables`:

- `microsoft_client_id`
- `microsoft_client_secret`
- `microsoft_tenant_id`
- `microsoft_refresh_token`
- `email_provider`
- `calendar_provider`

La rama Outlook usa `POST https://graph.microsoft.com/v1.0/me/sendMail`. Graph responde `202` con cuerpo vacío:
nunca parsear la respuesta. La rama Teams crea eventos con `isOnlineMeeting: true` y
`onlineMeetingProvider: 'teamsForBusiness'`, y devuelve aliases compatibles (`hangoutLink`, `htmlLink`,
`organizer.email`) para no tocar `create new appointment`, `send link meeting id` ni los correos posteriores.

### Prerrequisitos del lado repo (ya hechos)

- `buildGoogleCalendarAuthUrl` pide los scopes `gmail.send` y `calendar` en ambos objetivos
  (`src/features/onboarding-bre/model/onboardingBreModel.ts`).
- El onboarding muestra la misma tarjeta **Google Calendar y Gmail** en **citas** y **reuniones**, permite
  guardar/conectar las credenciales en ambos casos y exige habilitar *Gmail API + Google Calendar API* en el
  mismo proyecto de Google Cloud.
- `google-calendar-oauth-callback` guarda el `refresh_token` en el vault del org como
  `google_oauth_refresh_token` (además del `google_calendar_client_id`/`google_calendar_client_secret` que ya
  guardaba). Estos tres son la fuente que lee `Resolve Business`.
- El correo destino ya existe: `public.organization_notification_settings.bot_events_email` (escrito desde
  `/ajustes` → Notificaciones).

### Cómo aplicar: por API SÍ (con la regla de la sección 0)

Corrección 2026-07-24: la API pública **sí** sirve para editar estos workflows si se omite
`binaryMode`/`availableInMCP`/`active` del body del PUT — se preservan solos (ver sección 0). Igual: validar en
**citas** (`active:false`) antes de **reuniones** (en vivo) y guardar backup del JSON.

**Estado 2026-07-24:**

- **Wave 1 (ambos workflows), aplicada por API:** `Resolve Business` trae `google_client_id/secret/refresh_token`
  + `notification_email` + toggles; `Variables` los copia; y `Send a message`/`Send a message1`/`Send a message2`
  envían a `={{ $('Variables').first().json.notification_email || 'justin.gomezcoello@gmail.com' }}`.
- **Wave 2 (solo `reuniones`), aplicada por API:** en vez de nodos HTTP Request separados (Pasos 3–4), se
  implementó como **3 nodos Code** que hacen token-exchange (`refresh_token`→`access_token`) + la llamada a la
  API de Google con `this.helpers.httpRequest`, **conservando el nombre de cada nodo** para no tocar
  connections ni las expresiones downstream (`$('Create an event').first().json.hangoutLink||htmlLink`/`.id`):
    - `Create an event` (Code): `POST calendar/v3/calendars/primary/events?conferenceDataVersion=1` con
      `conferenceData.createRequest` (Meet). Agenda en el calendario del negocio.
    - `Delete an event` (Code): `DELETE .../events/{meeting_id}` (corrige el mismatch de calendarios; no rompe
      la rama si el evento no existe).
    - `Send meeting link` (Code): arma el MIME base64url y hace `POST gmail/v1/users/me/messages/send` desde el
      Gmail del negocio. El `to`/`subject`/`html` los provee un nodo Set nuevo **`Meeting Email`** (preserva el
      HTML exacto con sus expresiones) insertado `Create an event → Meeting Email → Send meeting link`.
  Verificado por GET: `binaryMode` intacto, `reuniones` sigue `active:true`, 152 nodos.
- **Prerrequisito desplegado:** `google-calendar-oauth-callback` v8 (guarda `google_oauth_refresh_token` en el
  vault). Sin una conexión Google **nueva** (con el scope `gmail.send`), los nodos Code lanzan "Google del
  negocio no está conectado".
- **Fase 2 (2026-07-25), aplicada por API en AMBOS workflows + probada de punta a punta:** TODOS los nodos de
  correo son ahora **Code** que envían desde el Gmail del negocio. El `to` de los avisos internos es por tipo,
  configurable por negocio (`organization_notification_settings`, migración `20260725120000`):
  `Send a message`→`error_email`, `Send a message2`→`doubts_email`, `Send a message1`→`cancellation_email`
  (cada uno con `coalesce(... , bot_events_email, 'justin.gomezcoello@gmail.com')` en `Resolve Business`;
  desde el 2026-11-06, antes de esa dirección va el dueño del negocio: §79).
  Cada nodo de correo lee `to`/`subject`/`html` de un nodo Set previo (`<nodo> Fields`) y las credenciales
  OAuth del negocio de `Variables`. Degradación elegante: si el negocio no conectó Google, el correo interno
  no se envía (no rompe la conversación). `Send meeting link` sigue yendo al cliente. **Probado el 2026-07-25**
  con credenciales reales (token+Gmail+Calendar+Meet, todo 200) en el workflow de test `uYcRL9QO2sNhiTwT`.
- **Gotcha del sandbox de n8n Code:** NO existe `URLSearchParams` (usar concatenación con `encodeURIComponent`
  para el body form-urlencoded del token exchange); `Buffer` SÍ existe (para el base64 del MIME).
- **Gotcha de onboarding:** el negocio debe habilitar Gmail API + Calendar API **en el mismo proyecto de Google
  Cloud donde creó su cliente OAuth** (el número del `client_id` es el número del proyecto). Habilitarlas en
  otro proyecto da 403 "API … disabled in project N".
- **Repo (onboarding/Ajustes):** el onboarding pide los 3 correos (paso "Correos de notificación", obligatorio)
  y Ajustes → Notificaciones los edita (sin toggles). Ambos objetivos conectan Calendar + Gmail; el workflow
  de `citas` todavía agenda en base de datos/sedes sin crear un evento ni meeting link en Calendar.

### Paso 1 — `Resolve Business` (Postgres, ambos): agregar columnas + join

Agregar al `SELECT` (todo lo demás igual a la query actual — que ya incluye los cambios de la sección 9):

```sql
  public.get_organization_secret(oca.organization_id, 'google_calendar_client_id')     as google_client_id,
  public.get_organization_secret(oca.organization_id, 'google_calendar_client_secret') as google_client_secret,
  public.get_organization_secret(oca.organization_id, 'google_oauth_refresh_token')    as google_refresh_token,
  ons.bot_events_email                     as notification_email,
  coalesce(ons.notify_appointments, true)  as notify_appointments,
  coalesce(ons.notify_doubts, true)        as notify_doubts
```

Y el join (antes del `where`):

```sql
  left join public.organization_notification_settings ons
    on ons.organization_id = oca.organization_id
```

### Paso 2 — `Variables` (Set, ambos): agregar campos

| Name | Type | Value |
|---|---|---|
| `notification_email` | String | `={{ $('Resolve Business').first().json.notification_email }}` |
| `google_client_id` | String | `={{ $('Resolve Business').first().json.google_client_id }}` |
| `google_client_secret` | String | `={{ $('Resolve Business').first().json.google_client_secret }}` |
| `google_refresh_token` | String | `={{ $('Resolve Business').first().json.google_refresh_token }}` |

### Paso 3 — Nodo nuevo `Get Google Token` (HTTP Request) antes de cada rama que envía/agenda

- **Method** POST · **URL** `https://oauth2.googleapis.com/token`
- Body **Form-Urlencoded** con: `client_id`=`={{ $('Variables').first().json.google_client_id }}`,
  `client_secret`=`={{ $('Variables').first().json.google_client_secret }}`,
  `refresh_token`=`={{ $('Variables').first().json.google_refresh_token }}`, `grant_type`=`refresh_token`.
- Salida: `.access_token` (dura 1h; alcanza para toda la ejecución). Marcar **Continue On Fail** para que un
  negocio sin Google conectado no mate la rama (ahí se puede caer al fallback de Simplia si se decide mantenerlo).

### Paso 4 — Reemplazar nodos nativos por HTTP Request (`Authorization: Bearer {{ $('Get Google Token').first().json.access_token }}`)

- **Gmail** (`Send a message`, `Send a message1`, `Send a message2` en ambos; `Send meeting link` sólo
  reuniones): `POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send`, body JSON
  `{ "raw": <MIME base64url> }`. El MIME (nodo Code previo) arma un mensaje RFC822 con headers
  `To`, `Subject`, `Content-Type: text/html; charset=UTF-8`, y el cuerpo = el `message` HTML actual del nodo.
  Reutilizar el `subject`/`message` que ya tienen los nodos.
  - `Send a message` / `Send a message1` / `Send a message2`: **`To` = `notification_email`** (aviso interno al
    negocio; hoy son correos personales hardcodeados). Fallback opcional a un correo de Simplia si viene vacío.
  - `Send meeting link`: **`To` = correo del CLIENTE** (igual que hoy:
    `={{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.email }}`) — NO cambiar el destinatario.
- **Calendar** (sólo reuniones):
  - `Create an event` → `POST https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1`
    con `start`/`end`/`summary`/`description` actuales + `conferenceData.createRequest` (para el Meet). Seguir
    guardando `hangoutLink`/`id` en `create new appointment` igual que hoy.
  - `Delete an event` → `DELETE https://www.googleapis.com/calendar/v3/calendars/primary/events/{{ $('delete quote').first().json.meeting_id }}`.
    Usar `calendars/primary` corrige de paso el **mismatch actual** (Create usa `simplia.social@gmail.com`,
    Delete usa `justin.gomezcoello@simpliaconsulting.com` — dos calendarios distintos).

### Verificación
1. Onboarding de un negocio de prueba: client_id/secret → "Conectar con Google" (consent Gmail[+Calendar]) →
   confirmar `google_oauth_refresh_token` en el vault.
2. Mensaje real de Chatwoot que dispare un aviso interno → llega al `bot_events_email` del negocio, DESDE su
   Gmail. En reuniones: agendar y cancelar una reunión → evento en el calendario DEL negocio + link de Meet al
   cliente.
3. Validar 100% en **citas** antes de tocar **reuniones**. Confirmar por GET que `settings.binaryMode` sigue
   `"separate"` en ambos. Al terminar, actualizar este documento (marcar resuelto el ítem 1 de la sección 8).

---

## 11. API key de OpenAI por negocio: el bot deja de usar la clave de Simplia (2026-07-30)

Desde SL-PMO-010 el costo de IA se reparte por superficie, y **el bot conversacional lo paga el propio
negocio** con su cuenta de OpenAI. La clave vive en el vault por organización como `openai_api_key_bot` y la
carga el negocio en su configuración inicial (paso "API key de OpenAI"). Ver
`docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`.

### 11.1 Por qué hubo que reconstruir la sección de IA (y no bastó cambiar la credencial)

Los nodos LangChain (`@n8n/n8n-nodes-langchain.agent` y `.lmChatOpenAi`) guardan la credencial en un **campo
de tipo Credential**, que se elige de una lista en tiempo de DISEÑO y **no acepta expresiones**. No hay forma
de resolver la clave por negocio en runtime como sí se hace con Chatwoot, Meta y Google en `Resolve Business`.

**Hallazgo negativo verificado (2026-07-30)** — se probó el atajo de redirigir el endpoint con
`options.baseURL` hacia un proxy propio, en un workflow desechable (`ZZ TEST baseURL expr`, ya eliminado):

| Variante de `options.baseURL` | Resultado |
| --- | --- |
| Con expresión (`{{ $('Resolve Business')… }}`) | La petición fue a `api.openai.com` |
| **Estático** (URL literal del proxy) | La petición **también** fue a `api.openai.com` |

En ambos casos el error vino de OpenAI (`Incorrect API key provided: n8nbotpr…`), lo que prueba que el
tráfico nunca pasó por el proxy. Como falla **también sin expresión**, no es un problema de resolución de
expresiones en sub-nodos: `options.baseURL` simplemente es ignorado por `lmChatOpenAi` v1.2 en esta
instancia. **No volver a intentar ese camino.**

La única vía es controlar la petición completa con un nodo **HTTP Request**.

### 11.2 Estructura nueva

**Antes:**

```
RENDER_PROMPT_FROM_DB --main--> AI Agent Conversational --main--> RESPONSE_CHUNKER_FINAL
                                   ^ai_languageModel: OpenAI Chat Model     + Get Chat History1
                                   ^ai_memory:        Postgres Chat Memory1
```

**Después** (los 3 nodos de arriba se eliminan; ninguna expresión del workflow los referenciaba, verificado):

```
RENDER_PROMPT_FROM_DB
  -> BOT_LOAD_MEMORY    (Postgres)  últimos 30 turnos de n8n_chat_histories
  -> BOT_BUILD_REQUEST  (Code)      arma { model, messages } = system + historial + turno actual
  -> BOT_OPENAI_CHAT    (HTTP)      POST api.openai.com/v1/chat/completions con la clave del negocio
  -> BOT_PARSE_RESPONSE (Code)      emite { output }
  -> BOT_SAVE_MEMORY    (Postgres)  persiste turno humano + turno IA y reemite { output }
  -> RESPONSE_CHUNKER_FINAL + Get Chat History1
```

Además: `Resolve Business` gana la línea
`public.get_organization_secret(oca.organization_id, 'openai_api_key_bot') as openai_api_key_bot,`
y `Variables` la propaga como un campo más, igual que `chatwoot_api_token`.

### 11.3 Contratos que hay que respetar (verificados contra la BD y el código de los nodos)

1. **`RESPONSE_CHUNKER_FINAL` lee `item.output ?? item.text ?? item.message`.** Por eso
   `BOT_PARSE_RESPONSE` emite `{ output }` y `BOT_SAVE_MEMORY` lo reemite: si el último nodo de la cadena
   devolviera el resultado crudo del `INSERT`, el chunker se quedaría sin texto.
2. **`BOT_SAVE_MEMORY` va ANTES de `Get Chat History1`**, no en paralelo. Ese nodo consulta en la BD el
   último mensaje `ai` para la lógica de deduplicación; con la memoria del nodo LangChain la escritura ya
   había ocurrido dentro de la ejecución del agente, así que el orden debe preservarse.
3. **Basta insertar `(session_id, message)`.** El trigger `set_n8n_chat_history_tenant_columns` deriva
   `bre_project_id`, `conversation_id` y `organization_id` del `session_id` (formato
   `project_id::conversation_id`), e `id` es `GENERATED ALWAYS AS IDENTITY` (no se inserta).
4. **El `message` conserva el formato de LangChain** (`{"type":"human|ai","data":{"content":"…"}}`) porque
   `Get Chat History1` filtra por `message->>'type' = 'ai'`.
5. **El texto va por parámetros `$1..$3`, nunca interpolado en el SQL**: el contenido viene del usuario y del
   modelo y puede traer comillas. Se usa `options.queryReplacement`.
6. **`BOT_LOAD_MEMORY` lleva `alwaysOutputData: true`**: una conversación nueva no tiene historial y sin eso
   el nodo no emitiría items y la rama entera se detendría.
7. `BOT_BUILD_REQUEST` **falla con mensaje explícito en español** si el negocio no tiene
   `openai_api_key_bot`: es un problema de configuración del negocio, no un error técnico.

### 11.4 Whisper también migrado (2026-07-31)

El nodo de transcripción de notas de voz tenía la misma limitación de credencial fija y **también se migró**:

```
Download Audio1 -> BOT_WHISPER_TRANSCRIBE (HTTP) -> Prepare Text1
```

`OpenAI2` (`langchain.openAi`, credencial fija) fue reemplazado por un HTTP Request
`multipart/form-data` a `https://api.openai.com/v1/audio/transcriptions`, con
`Authorization: Bearer {{ $('Variables').first().json.openai_api_key_bot }}` y `model=whisper-1`.
Script: `scripts/n8n_migrate_whisper_to_http.py`.

Contratos verificados antes de tocar nada:

1. `Download Audio1` entrega el audio en la propiedad binaria **`file`** (su
   `options.response.outputPropertyName`), que es lo que consume `formBinaryData`.
2. `Prepare Text1` lee **`$json.text`**, y `POST /v1/audio/transcriptions` devuelve exactamente
   `{"text": "..."}` — reemplazo directo, sin nodo adaptador.
3. **`Variables` es ancestro de `Download Audio1`** (verificado recorriendo el grafo hacia atrás), así que
   la expresión de la clave resuelve en esa rama.
4. Cero expresiones referenciaban `$('OpenAI2')`, por eso se pudo renombrar.

**Con esto ya NO queda ninguna credencial `openAiApi` en ninguno de los dos workflows** (verificado por
`GET`: `raw.count('"openAiApi"') == 0`). Todo el consumo de OpenAI del bot —chat y audio— corre por cuenta
del negocio.

### 11.5 Cómo se aplica y cómo se verifica

El cambio está automatizado en un script que hace GET → modifica solo los nodos afectados → PUT con
`{ name, nodes, connections, settings: { executionOrder: "v1" } }` (sin `binaryMode`/`availableInMCP`/
`active`, que dan 400 — ver §0). Después del PUT, verificar por GET que:

- `settings.binaryMode` sigue `"separate"` y `availableInMCP` sigue presente en ambos workflows.
- `active` sigue `true` en ambos.
- Existen los 5 nodos `BOT_*` y ya no existen `AI Agent Conversational`, `OpenAI Chat Model` ni
  `Postgres Chat Memory1`.
- `Resolve Business` contiene `openai_api_key_bot`.

**Prueba end-to-end pendiente** (requiere un negocio real con Chatwoot conectado y su clave cargada):
mensaje entrante → el bot responde → la respuesta queda en `n8n_chat_histories` con `type` `human` y `ai` →
un segundo mensaje demuestra que el historial se está usando → el consumo aparece en la cuenta de OpenAI
**del negocio**, no en la de Simplia. Validar 100% en **citas** antes de dar por bueno **reuniones**.

### 11.6 Prueba end-to-end en producción — SUPERADA (2026-07-31)

Verificada con negocios reales en **ambos** workflows. Todas las ejecuciones en `success`, sin un solo nodo
en error:

| Workflow | Ejecuciones | Mensajes en `BOT_BUILD_REQUEST` | Negocio |
| --- | --- | --- | --- |
| Citas | #291, #298, #305, #309 | 2 → 4 → 6 → 8 | Test 1 |
| Reuniones | #299, #304, #310 | 2 → 4 → 6 | Test 2 |

Lo que demuestra esa progresión 2→4→6→8: **la memoria se escribe Y se lee**. Cada mensaje nuevo llega con
todos los turnos anteriores (`system, user, assistant, user, …`), reconstruidos por `BOT_LOAD_MEMORY` desde
`n8n_chat_histories`. En #309 el bot llegó a listar correctamente las 9 sedes cargadas en el onboarding, lo
que confirma que el `compiled_prompt` del negocio fluye completo.

Otros puntos confirmados:

- **Aislamiento multi-tenant real**: Test 1 usó `sk-svcacct-gk1…RLcA` y Test 2 `sk-svcacct-CGn…5qkA`. Claves
  distintas, resueltas por `Resolve Business` desde el vault de cada organización. Ninguna es la global de
  Simplia (`sk-svcacct-4Obd45…sFVDcA`).
- **Conversación nueva sin historial**: `BOT_LOAD_MEMORY` devuelve el item vacío por `alwaysOutputData` y la
  rama continúa (era el riesgo principal del diseño).
- **Tenencia derivada por el trigger**: las filas de `n8n_chat_histories` quedaron con `bre_project_id`,
  `organization_id` y `conversation_id` poblados insertando solo `(session_id, message)`.
- **Entrega a Chatwoot**: `RESPONSE_CHUNKER_FINAL` trocea el `{ output }` en `part_1…part_5` y los nodos
  `Answer 7`/`Answer 8` envían — todos en `success`.
- Consumo: ~19.5k tokens de prompt en citas (9 sedes en el prompt) vs ~7.9k en reuniones.

### 11.7 Limpieza de código muerto tras la reconstrucción

Al quedar sin uso el agente LangChain, el equipo eliminó a mano 7 nodos en cada workflow (2026-07-31,
confirmado por el propio autor del cambio). La auditoría contra el backup previo confirma que **eran código
muerto y su eliminación no tiene impacto funcional**:

- `ai last messagges equals to second-to-last?1` y `es igual?1`: ambos con **`disabled: true`** y la rama
  **sin nadie que la alimentara** (ningún nodo conectaba hacia ellos) — nunca se ejecutaban.
- `No Operation, do nothing1`: colgaba únicamente de `es igual?1`, ya deshabilitado.
- 4 sticky notes: comentarios del lienzo que documentaban el agente LangChain que ya no existe.

`Get Chat History1` conserva exactamente las mismas salidas que antes (`PIPELINE_STAGE_MATCHER` y
`Does it have >=3 'human' conversations?`) y **no hay ninguna conexión rota** en ninguno de los dos
workflows (verificado recorriendo todas las conexiones contra la lista de nodos).

> **Cómo se auditó**, por si vuelve a aparecer una diferencia de conteo: las ejecuciones de n8n guardan en
> `workflowData` una copia del workflow tal como estaba al correr. Comparar ese snapshot contra el backup
> permite ubicar en el tiempo cualquier alta o baja de nodos sin depender de la memoria de nadie.
> Conteo final: **citas 137, reuniones 150**.

## 12. Bug crítico corregido: ninguna cita ni reunión se confirmaba desde el 2026-07-31 (2026-08-03)

**Reportado por el negocio** tras una prueba real en Test 2 (ejecución `351`, reuniones): el bot le confirmó
al cliente "Listo, Juan Gomez. Su reunión ha sido registrada correctamente" con fecha, hora y enlace de Meet
— pero nada de eso se creó. Auditando las ejecuciones `335`/`339`/`351` que el negocio pasó, se confirmó que
`335` (kill switch apagado) y `339` (horario por día) están correctos — de hecho `339` es una prueba en vivo
real donde el negocio deshabilitó "lunes" a propósito y el bot correctamente no respondió, confirmando que
el cambio de la sección 9.1 funciona en producción. El problema real estaba en `351`.

### 12.1 Causa raíz

`EXTRACT_CONFIRMATION_TEMPLATE` (ambos workflows) lee el último mensaje "ai" de `n8n_chat_histories` con su
propio nodo `Get Chat History`, y en él, la función `getMessageContent()` buscaba el texto en
`message.content` (un nivel). Pero desde la reconstrucción de la sección 11 (2026-07-31), `BOT_SAVE_MEMORY`
guarda cada turno como:

```json
{ "type": "ai", "data": { "content": "..." } }
```

— el texto vive en `message.data.content`, un nivel más abajo. `BOT_BUILD_REQUEST` (el nodo que arma el
prompt para OpenAI) **ya tenía el fix correcto** desde esa misma reconstrucción
(`(m.data && m.data.content) || m.content`, línea 52) — pero `EXTRACT_CONFIRMATION_TEMPLATE` y
`EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL` (que detecta la plantilla de cancelación) se quedaron con la
versión antigua. Resultado: desde el 2026-07-31, **el bot sigue conversando y confirmando citas/reuniones
con normalidad, pero la detección de la plantilla de confirmación siempre falla** (`has_confirmation_block`
queda en `false`, `latest_message_content` vacío, `debug_text: "No latest AI message content was found."`) —
y como `If6`/su equivalente en citas solo tiene conectada la rama `true` (`Create an event` / el guardado en
`scheduled_appointments`), la rama `false` termina la ejecución **en silencio, sin error**. El cliente recibe
la confirmación completa (fecha, hora, Meet, invitación) porque esa parte la genera el LLM en su propia
respuesta de texto; lo que nunca ocurre es la creación real del evento de Calendar ni el guardado en base de
datos. Mismo bug, mismo helper, presente también en la detección de cancelaciones.

**Alcance real verificado**: a la fecha de este hallazgo solo "Test 1" y "Test 2" tienen Chatwoot activado en
producción — ningún negocio real ha intentado agendar una cita o reunión desde el 2026-07-31, así que no hay
ningún cliente real al que se le haya prometido una cita/reunión que no existe. El impacto quedó confinado a
las pruebas internas del propio negocio (ejecución `351`, sesión de "Test 2").

### 12.2 Fix aplicado y verificado

Se agregó `message.data?.content` como primera opción en `getMessageContent()` (`EXTRACT_CONFIRMATION_TEMPLATE`)
y en el bloque equivalente de `EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL`, en **ambos** workflows — mismo
patrón que ya usaba `BOT_BUILD_REQUEST`, no uno nuevo. Aplicado por API con la receta de la sección 0:
respaldo previo, `citas` primero, verificación por `GET` con comparación byte-a-byte de **todos los demás
nodos** contra el respaldo (no solo `settings`/conteo — para este cambio se comparó cada nodo no tocado
completo, confirmando que ninguno cambió), y solo entonces `reuniones`.

**Verificación funcional antes de tocar producción**: se descargó el input real que recibió la ejecución
`351` (el mensaje de confirmación real que el bot le generó a Juan Gomez) y se ejecutó localmente el código
ORIGINAL y el PARCHEADO contra ese mismo input:

| | Código original (roto) | Código parcheado |
|---|---|---|
| `has_confirmation_block` | `false` | `true` |
| `pipeline_stage` | `UNKNOWN` | `agenda_cita` |
| Nombre / correo extraídos | `null` / `null` | `Juan Gomez` / `simplia.social@gmail.com` |
| Inicio/fin de evento | `null` / `null` | `2026-08-07T17:00:00` / `2026-08-07T17:30:00` |
| Las 10 validaciones (`is_template_valid`, etc.) | todas `false` | todas `true` |

Con el código parcheado, `If6` habría dejado pasar a `Create an event` con los datos reales y correctos de
esa conversación. El respaldo previo a este cambio queda en el scratchpad de la sesión que lo aplicó.

**No se disparó un mensaje real a través del webhook para esta verificación** (crearía un evento de Calendar
real y enviaría una invitación a un correo real) — la verificación se hizo reproduciendo el código exacto ya
desplegado contra datos de una ejecución real, el mismo nivel de rigor usado para el cambio de horario por
día (sección 9.1). **Confirmado después en vivo** con una reunión real (ejecución `414`): el evento de Calendar
y la fila de `scheduled_appointments` se crean correctamente — ver §16.

### 12.3 Tercera víctima del mismo bug: `PIPELINE_STAGE_MATCHER` etiquetaba TODO igual

Al revisar por qué el negocio reportaba que "no está categorizando bien", se encontró que **el 100% de los
mensajes del bot quedaban con `pipeline_stage = solicita_informacion`** — incluida la confirmación de reunión
que debía ser `cita_agendada` y los saludos que debían ser `bienvenida`. Verificado por SQL sobre
`n8n_chat_histories`: 13 de 13 mensajes con la misma etiqueta.

**Es exactamente el mismo bug de §12.1, en un tercer lugar.** `PIPELINE_STAGE_MATCHER` en n8n solo ejecuta
código que viene de la base (`bre.matcher_versions.matcher_code`); ese código, generado por
`buildMatcherCode()` en `onboarding-bre-api`, armaba el transcript leyendo `messageObject.content`. Con el
formato nuevo `{type, data:{content}}` el contenido salía vacío, el `if (!content) continue;` descartaba
todos los mensajes, el transcript quedaba vacío, ninguna frase hacía match y **todo caía en el fallback**
`solicita_informacion`. Sin error, otra vez.

Consecuencia de negocio: el embudo del dashboard y las etiquetas de Chatwoot mostraban a todos los leads en
la misma etapa — imposible distinguir un interesado de uno que ya agendó.

**Corregido en el generador** (`buildMatcherCode`, lee `messageObject.data.content` primero) y **parcheado en
las filas ya generadas** de `bre.matcher_versions` (Test 1 y Test 2, únicas existentes, ambas `candidate`),
con respaldo previo en `bre._matcher_backup_20260803`.

Verificación sobre los 13 mensajes reales de producción, reproduciendo el matcher contra ellos:

| Mensaje | Antes | Después |
|---|---|---|
| "Bienvenido a Monte Midas… necesitamos los siguientes datos" | solicita_informacion | **bienvenida** ✅ |
| "¡Qué bueno saber que le interesa!" | solicita_informacion | **interesado** ✅ |
| "Me alegra que le interese… puedo mostrarle las sedes" | solicita_informacion | **interesado** ✅ |
| "Estas son nuestras sedes en Quito: …" | solicita_informacion | **interesado** ✅ |
| "Para continuar con el agendamiento… comparta algunos datos" | solicita_informacion | **interesado** ✅ |
| "Listo, Juan Gomez. Su reunión ha sido registrada correctamente" | solicita_informacion | **cita_agendada** ✅ |
| Preguntas filtro / consentimiento (2 mensajes) | solicita_informacion | solicita_informacion ✅ (correcto) |

11 de 13 hacen match con una plantilla concreta; los 2 restantes son texto ad-hoc del modelo y caen en el
fallback documentado, que es lo correcto.

> **Los 13 mensajes históricos conservan su etiqueta vieja** — no se recalcularon, porque sus conversaciones
> ya tienen aplicada en Chatwoot la etiqueta correspondiente y reescribir solo un lado dejaría los dos
> sistemas en desacuerdo. Los mensajes nuevos ya se etiquetan bien.

**Lección para el futuro**: la migración del formato de memoria del 2026-07-31 rompió, en silencio, TRES
consumidores distintos de `n8n_chat_histories.message` (`EXTRACT_CONFIRMATION_TEMPLATE`,
`EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL` y el matcher generado). Todos fallaron sin excepción visible
porque cada uno degrada a "no detecté nada" en vez de reventar. **Antes de cambiar la forma de esa columna,
buscar TODOS los lectores** — están repartidos entre nodos de n8n y código generado que vive en la base de
datos, no solo en el repo.

## 13. Zonas horarias en reuniones: el evento caía 7 horas corrido y el correo iba en la hora equivocada (2026-08-03)

Tras corregir §12, la ejecución `380` de `reuniones` **sí creó** el evento, envió el correo y guardó el
registro — el flujo funciona. Pero al revisar el resultado con un negocio en **Europe/Madrid** atendiendo a
un solicitante en **Quito (UTC-5, 7 horas de diferencia)**, aparecieron dos errores distintos de zona horaria.

### 13.1 Lo que sí estaba bien

- La confirmación se detectó y extrajo correctamente **ambas** horas: `hora_usuario` = `10:00` (Quito) y
  `hora_negocio` = `17:00` (negocio). El modelo hace bien la conversión.
- **El enlace de Meet es el mismo en los tres sitios**: `hangoutLink` del evento de Calendar, el cuerpo del
  correo (3 apariciones) y `scheduled_appointments.meeting_link`. No hay riesgo de que el cliente y el
  negocio entren a salas distintas.

### 13.2 Error 1 — `business_timezone` salía de la tabla equivocada

`getBusinessTimezone()` en `EXTRACT_CONFIRMATION_TEMPLATE` leía `service_hours.timezone`, que es la zona del
**horario de atención del bot** (Disponibilidad del bot), no la del negocio. Peor: `Resolve Business` ni
siquiera traía la zona real, que vive en **`bre.agenda_configs.timezone`**. Con Test 2 configurado en
`Europe/Madrid`, el flujo resolvía `America/Guayaquil` (el valor por defecto del horario de atención).

Como `Create an event` construye el evento con `start: { dateTime: out.start_event, timeZone: out.business_timezone }`,
el evento se creó como `2026-08-07T17:00:00` **en América/Guayaquil**:

| | Evento creado en la zona… | Hora real en Quito | Hora real en Madrid | ¿Es lo que pidió el usuario? |
|---|---|---|---|---|
| Antes | `America/Guayaquil` (mal) | 17:00 | 00:00 del día 8 | ❌ |
| Después | `Europe/Madrid` (real) | **10:00** | **17:00** | ✅ |

Es decir: el evento quedaba **7 horas corrido**, y para el negocio caía incluso al día siguiente.

**Corregido**: `Resolve Business` ahora hace `left join bre.agenda_configs ac` y expone
`coalesce(ac.timezone, sh.timezone, 'America/Guayaquil') as business_timezone`; `Variables` lo publica; y
`getBusinessTimezone()` lo usa, dejando la lectura vieja solo como respaldo.

### 13.3 Error 2 — el correo al cliente iba con la hora del negocio

`Meeting Email` componía asunto y cuerpo con `output.appointment_date` / `output.appointment_time`, que son
los valores **del negocio**. El cliente de Quito, que pidió las 10:00, recibía un correo que decía
`Hora: 17:00` — la hora de Madrid. Sin etiqueta de zona, así que era sencillamente incorrecto para quien lo
leía.

**Corregido**: el correo usa ahora `fecha_usuario` / `hora_usuario` (con respaldo a los del negocio si
faltaran) y añade la etiqueta de la ciudad/país del solicitante cuando existe:

```
Antes  -> Hora: 17:00
Después -> Hora: 10:00 (hora de Quito, Ecuador)
```

El evento de Calendar sigue creándose en la zona del negocio (es su agenda); Google se encarga de mostrarle a
cada invitado la hora en la suya.

### 13.4 Aplicación y verificación

Aplicado por API con el protocolo de la sección 0: respaldo íntegro previo, asserts de que cada texto a
reemplazar existía, `PUT`, y verificación por `GET` comparando **byte a byte todos los nodos no tocados**
(146 de 150) contra el respaldo, además de `settings`, conexiones, nodos deshabilitados y `active`.

Antes de aplicar se comprobó por SQL que la query nueva resuelve la zona correcta por negocio: Test 2 pasa de
`America/Guayaquil` a `Europe/Madrid`; Test 1 (que opera en Ecuador) no cambia. Y se recalculó el instante
real del evento de la ejecución `380` con ambas zonas, reproduciendo la interpretación de Google Calendar —
la tabla de §13.2 son esos números.

> ~~**Gap conocido, no corregido aquí**: `requester_timezone` se guarda como `null`.~~ **Cerrado en §14**: se
> deduce de la ciudad/país con la misma tabla que `_shared/timezone.ts`, con respaldo por desfase. Verificado
> en vivo en §16.

**Verificado en vivo (ejecución `414`)** — ver §16.

## 14. `requester_timezone` deducido + correo de aviso al negocio (2026-08-03)

Cierra el gap que quedó abierto en §13.4 y añade el aviso al negocio.

### 14.1 `requester_timezone`: de dónde sale

`PLANTILLA_PEDIR_UBICACION_REUNION` pide ciudad y país justamente para esto ("Si se encuentra en un país con
varios husos horarios, incluya también el estado, provincia o región"), pero el dato se descartaba:
`EXTRACT_CONFIRMATION_TEMPLATE` devolvía `requester_timezone: null` literal.

Ahora lo deduce `resolveRequesterTimezone(ciudad, pais, hora_usuario, hora_negocio, business_timezone, fecha_negocio)`:

1. **Tabla ciudad/país → IANA**, la **misma** que `supabase/functions/_shared/timezone.ts` (`timezoneHints`),
   ampliada con el resto de Latinoamérica. **Si se agrega un país en un lado, agregarlo en el otro.**
2. **Respaldo por desfase** cuando la ciudad no está en la tabla: compara `hora_usuario` con `hora_negocio` en
   la misma fecha, calcula el offset real del negocio para ese día y devuelve una zona de offset fijo
   (`Etc/GMT+N`, donde el signo va invertido por convención POSIX: `Etc/GMT+5` = UTC-5). No conoce horario de
   verano, pero deja la hora del cliente **correcta para esa reunión** en vez de perderla.

`buildEmptyOutput()` (cuando no se detectó plantilla) se deja en `null` a propósito: ahí no hay ciudad ni
horas de las que deducir nada.

### 14.2 Qué se guarda ahora en `scheduled_appointments`

| Columna | Contenido | Nota |
|---|---|---|
| `appointment_date` / `appointment_time` | Hora **del negocio** | Sin cambios: es la referencia operativa |
| `appointment_timezone` | Zona del negocio | **Nuevo** — antes `null`, así que nadie podía saber a qué instante correspondía la hora guardada |
| `business_timezone` | Zona real del negocio (`bre.agenda_configs`) | Corregido en §13 |
| `requester_timezone` | Zona del cliente | **Nuevo** — antes siempre `null` |

Con las dos zonas guardadas, `Bring records of all appointments already scheduled from the current date
onwards` y `RENDER_PROMPT_FROM_DB` pueden responderle al cliente **en su propia hora** aunque en la base esté
guardada la del negocio — que es justamente para lo que las variables `LISTA_MIS_REUNIONES_CONSULTA` y
`REUNIONES_AGENDADAS` ya traían la lógica de conversión.

### 14.3 Correo de aviso al negocio

Dos nodos nuevos encadenados **después** de `Send meeting link` (cliente) y antes de `send link meeting id`,
para no alterar el resto del flujo:

```
Meeting Email -> Send meeting link -> Business Meeting Email -> Send business notification -> send link meeting id
```

- `Business Meeting Email` (Set) arma el correo **en la hora del negocio**, con la zona explícita, e incluye
  como dato secundario la hora local del cliente. Trae también nombre, correo, motivo y el enlace de Meet.
- `Send business notification` (Code) es una copia exacta del sender existente: envía desde el **propio Gmail
  del negocio**, y degrada en silencio si no hay destinatario o Google no está conectado.
- **Destinatario**: `notification_email` (`organization_notification_settings.bot_events_email`, que el
  negocio configura en Ajustes → Notificaciones); si no hay ninguno, cae al Gmail con el que conectó Google
  (el `organizer.email` del evento recién creado). Respeta `notify_appointments`: si está en `false`, el `to`
  queda vacío y el sender no envía.

### 14.4 Verificación

Aplicado por API con respaldo previo. Verificado por `GET`: `settings` intacto, **152 nodos** (150 + 2),
`active` sin cambios, mismos nodos deshabilitados, los **148 nodos no tocados idénticos byte a byte**, y las
conexiones alteradas **solo** en las 3 claves de la cadena nueva.

Después se ejecutó el nodo **ya desplegado** contra el mensaje real de la ejecución `380`:

| Caso | `requester_timezone` |
|---|---|
| Quito, Ecuador (el real) | `America/Guayaquil` ✅ |
| Bogotá, Colombia | `America/Bogota` ✅ |
| Ciudad de México, México | `America/Mexico_City` ✅ |
| Buenos Aires, Argentina | `America/Argentina/Buenos_Aires` ✅ |
| Madrid, España | `Europe/Madrid` ✅ |
| Miami, Estados Unidos | `America/New_York` ✅ |
| Tombuctú, Malí (fuera de tabla) | `Etc/GMT+5` (respaldo por desfase) ✅ |

Y la comprobación que de verdad importa — que las dos zonas describan **el mismo instante**:

```
instante desde la hora del negocio (17:00 Europe/Madrid): 2026-08-07T15:00:00.000Z
instante desde la hora del cliente (10:00 America/Guayaquil): 2026-08-07T15:00:00.000Z
```

**Verificado en vivo (ejecución `414`)** — ver §16.

## 15. El evento dependía de que el modelo escribiera bien el ISO (2026-08-03)

Ejecución `409`: la confirmación se detectó bien (`has_confirmation_block: true`, `PLANTILLA_CONFIRMACION_REUNION`),
las zonas horarias se resolvieron bien (`Europe/Madrid` / `America/Guayaquil` — §13 y §14 funcionando), pero
`Create an event` murió con **`Request failed with status code 400`** de la API de Google.

### 15.1 Causa

`start_event` salía del texto que redactó el modelo, y esta vez escribió:

```
Inicio del evento: 2026-08-07 16:00      <- espacio, sin segundos
```

`cleanIsoDateTime()` solo reconocía el ISO ya perfecto (`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}`) y **devolvía
cualquier otra cosa tal cual**, así que a Google le llegaba `"2026-08-07 16:00"`, que no es RFC3339 → 400.

La comparación entre ejecuciones lo deja claro — mismo código, mismo negocio, solo cambia cómo redactó el modelo:

| Ejecución | `start_event` | Resultado |
|---|---|---|
| `380` | `2026-08-07T17:00:00` | ✅ evento creado |
| `409` | `2026-08-07 16:00` | ❌ 400 |

**El problema de fondo no era el formato, era la dependencia**: que se cree o no el evento no puede depender
de cómo un LLM decida escribir una fecha.

### 15.2 Corrección

`start_event` / `end_event` se construyen ahora **de forma determinista** desde `fecha_negocio` y
`hora_negocio`, que ya pasaron por `cleanDate()` / `cleanTime()` y no dependen de la redacción:

- `localIsoFromParts(fecha_negocio, hora_negocio)` → `YYYY-MM-DDTHH:mm:ss`
- La duración sale de la diferencia entre el inicio y el fin que escribió el modelo cuando ambos son
  parseables (acotada a 8 h); si no, **30 minutos**.
- `addMinutesToLocalIso()` calcula el fin. Usa `Date.UTC` solo como aritmética — no hay conversión de zona,
  el resultado sigue siendo hora local del negocio.
- `cleanIsoDateTime()` pasa a normalizar **siempre** a RFC3339 sin offset (acepta espacio o `T`, con o sin
  segundos, con o sin offset). El offset se descarta a propósito: la zona la manda `business_timezone` en el
  campo `timeZone`, y un offset inventado por el modelo que contradiga esa zona es peor que no tenerlo.
- El ISO del modelo queda solo como respaldo si faltaran fecha u hora del negocio.

Además, `Create an event` valida el formato antes de llamar a Google y lanza un error legible en español
nombrando el valor ofensor, en vez del `AxiosError 400` opaco que costó rastrear.

### 15.3 Verificación

Aplicado por API con respaldo previo; `GET` posterior: `settings` intacto, 152 nodos, conexiones idénticas,
`active` sin cambios, **150 nodos no tocados idénticos byte a byte**.

Ejecutado el nodo **ya desplegado** contra los mensajes reales de las dos ejecuciones:

| | Antes | Ahora |
|---|---|---|
| `409` (la que falló) | `2026-08-07 16:00` | `2026-08-07T16:00:00` ✅ |
| `380` (la que funcionó) | `2026-08-07T17:00:00` | `2026-08-07T17:00:00` ✅ (sin cambios) |

La que fallaba pasa a formato válido y la que ya funcionaba queda byte a byte igual — no hay regresión.

> **Nota**: `citas` no crea eventos de Calendar (sus citas son presenciales en sedes), así que este cambio es
> solo de `reuniones`.

## 16. Verificación end-to-end del agendamiento de reuniones (ejecución 414, 2026-08-03)

Cierra §12, §13, §14 y §15. Reunión real agendada de punta a punta con el escenario más exigente: **negocio en
`Europe/Madrid`, solicitante en Quito (`America/Guayaquil`)**, 7 horas de diferencia.

**Ejecución `414`: `success`, 58 nodos, sin errores.** Los 8 nodos críticos corrieron:
`EXTRACT_CONFIRMATION_TEMPLATE`, `Create an event`, `Meeting Email`, `Send meeting link`,
`Business Meeting Email`, `Send business notification`, `create new appointment`, `send link meeting id`.

### 16.1 El evento cae en el instante correcto

```
start.dateTime = 2026-08-07T09:00:00-05:00   timeZone = Europe/Madrid
instante real  = 2026-08-07T14:00:00Z
  visto desde Quito  -> 09:00   (lo que pidió el cliente)
  visto desde Madrid -> 16:00   (la hora del negocio)
```

Un solo instante que es simultáneamente las 09:00 del cliente y las 16:00 del negocio — que es exactamente el
comportamiento correcto y lo que estaba roto antes de §13.

### 16.2 Cada correo en su hora

| Correo | Destinatario | Hora que muestra |
|---|---|---|
| Cliente | el correo que dio el cliente | `09:00 (hora de Quito, Ecuador)` |
| Negocio | `organization_notification_settings.bot_events_email` | `16:00 (Europe/Madrid)` + "Hora del cliente: 09:00 (Quito, Ecuador)" |

Ambos con `sent: true`. El del negocio incluye además nombre, correo, motivo y el botón de Meet.

### 16.3 La fila guarda las tres zonas

```
appointment_date      2026-08-07
appointment_time      16:00:00            (hora del negocio)
appointment_timezone  Europe/Madrid       <- antes null
business_timezone     Europe/Madrid       <- antes America/Guayaquil (la del horario de atención)
requester_timezone    America/Guayaquil   <- antes null
```

Con esto, `Bring records of all appointments already scheduled from the current date onwards` y
`RENDER_PROMPT_FROM_DB` ya pueden responderle al cliente **en su propia hora** aunque la base guarde la del
negocio.

### 16.4 Un solo enlace de Meet en los cuatro sitios

`meet.google.com/ovp-fswo-rae` idéntico en el evento de Calendar, el correo del cliente, el correo del negocio
y `scheduled_appointments.meeting_link`. Nadie entra a una sala distinta.

### 16.5 Limpieza de datos de prueba

La reunión de la ejecución `380` (anterior a las correcciones) quedaba con el evento a las 17:00 de Quito —la
hora equivocada— y la fila con `business_timezone` incorrecto y las otras dos zonas en `null`. Se borraron
ambos: el evento vía API de Calendar (`DELETE` → `204`, comprobando antes qué era y después que el evento
bueno seguía intacto) y la fila por `id` + `full_name` + `meeting_id` a la vez para no poder tocar la otra.

> Las credenciales de Google del negocio se leyeron **dentro del script**, vía
> `rpc/get_organization_secret` con la service-role key; nunca se imprimieron. Si hay que repetir una limpieza
> así, seguir el mismo patrón: el `refresh_token` de un negocio no debe quedar en logs ni en transcripciones.

### 16.6 Resumen de lo que estaba roto y ya no

| # | Síntoma | Causa | Sección |
|---|---|---|---|
| 1 | El bot confirmaba la reunión pero nunca se creaba nada | `EXTRACT_CONFIRMATION_TEMPLATE` leía el formato viejo de la memoria | §12 |
| 2 | Todos los leads con la misma etiqueta | El matcher generado leía el formato viejo | §12.3 |
| 3 | Evento 7 h corrido | `business_timezone` salía de `service_hours` en vez de `agenda_configs` | §13.2 |
| 4 | Correo al cliente con la hora del negocio | `Meeting Email` usaba `appointment_time` | §13.3 |
| 5 | `requester_timezone` / `appointment_timezone` en `null` | Nunca se deducían ni se guardaban | §14 |
| 6 | El negocio no se enteraba de las reuniones | No existía el correo de aviso | §14.3 |
| 7 | 400 de Google al crear el evento | La fecha dependía de cómo la redactara el modelo | §15 |

## 17. Corte de persistencia en free trial (2026-08-04) — APLICADO Y VERIFICADO

Free trial vs pagado (`docs/business/SL-PMO-011_...md`): el onboarding y el prompt generado son **idénticos**
en trial y en pagado — eso no se toca. Lo único que cambia en tiempo de ejecución es que un negocio en trial
**no persiste** lo agendado ni dispara Meta CAPI, mientras que la confirmación por chat, el evento de Google
Calendar y los dos correos (lead + negocio) siguen funcionando exactamente igual.

### 17.1 Dónde va el corte y por qué ahí

Ambos workflows terminan su cadena de confirmación en el mismo punto:

```
... -> "That appointment already exists?" -> [false] -> "retrieve values​​from custom attributes"
    -> "create new appointment" (INSERT en public.scheduled_appointments)
    -> "payload Meta CAPI" -> "CAPI meta"
```

En `reuniones`, todo lo que **sí** debe seguir pasando en trial está **aguas arriba** de ese punto:
`If6 -> Create an event -> Meeting Email -> Send meeting link -> Business Meeting Email -> Send business
notification -> send link meeting id -> ...`. Cortar justo antes de `create new appointment` apaga el INSERT
y el evento de Meta CAPI **a la vez** (uno cuelga del otro) sin tocar nada de lo anterior.

### 17.2 `plan_tier`: misma fuente que usa el resto del producto

`Resolve Business` (ambos workflows) gana una columna:

```sql
public.organization_plan_tier(oca.organization_id) as plan_tier,
```

`public.organization_plan_tier(uuid)` (migración `20260804120000_plan_tier_and_channels.sql`) es la
**única** función que decide trial vs pagado en todo el producto — la usan también el frontend
(`AuthContext.planTier`, resuelto por `organizationId` view-as-aware) y los 403 de backend en
`organization-integrations-api` (Sitio web, cupo de Telegram) y `onboarding-bre-api` (editar el prompt en
Ajustes). `paid` es el default: una organización sin fila de prueba y sin suscripción nunca se degrada por
accidente. El guard de autorización incluye `auth.role() is null` — la rama que permite llamarla desde una
conexión Postgres directa como la de `Resolve Business` (sin sesión de PostgREST, `auth.role()` no tiene nada
que leer).

`Variables` la propaga como un campo más: `plan_tier` = `{{ $('Resolve Business').first().json.plan_tier }}`.

### 17.3 El nodo `TRIAL_PERSIST_GATE`

IF nuevo, insertado entre el predecesor real de `create new appointment` y `create new appointment`:

- Condición: `{{ $('Variables').first().json.plan_tier }}` **equals** `"paid"`.
- Salida `true` (pagado) → `create new appointment` (igual que antes).
- Salida `false` (trial) → sin conexión; la rama termina ahí. No se inserta la fila, no sale el evento CAPI.

### 17.4 Gotcha que condicionó cómo se escribió el script

El nodo que hoy alimenta a `create new appointment` se llama, literalmente,
`retrieve values​​from custom attributes` — con **dos caracteres U+200B (zero-width space)** entre `values` y
`from` (verificado con `codePointAt` antes de escribir nada), y existen variantes numeradas
(`...attributes1`, `...attributes3`, `...attributes4`) de nodos parecidos en el mismo workflow. Cualquier
script que busque ese nodo **por nombre retecleado** apunta al nodo equivocado o a ninguno, en silencio.

`scripts/n8n_add_trial_gate.py` nunca lo hace: encuentra al predecesor real recorriendo `connections` y
preguntando quién tiene `create new appointment` como destino (`create new appointment` sí es un nombre
estable, sin caracteres raros). Confirmó exactamente 1 predecesor en cada workflow antes de tocar nada.

### 17.5 Aplicación y verificación (2026-08-04)

Runbook de la sección 0: `GET` → respaldo a disco (`scripts/.n8n_backups/`, no versionado) → modificar copia
→ `PUT { name, nodes, connections, settings: { executionOrder: "v1" } }` (sin `binaryMode`/`availableInMCP`/
`active`, que se preservan solos) → `GET` y comparar. Primero `citas`, verificado, y solo entonces
`reuniones` (`active: true`, en vivo).

| | `citas` | `reuniones` |
|---|---|---|
| Nodos antes → después | 137 → 138 | 152 → 153 |
| `settings.binaryMode` | `separate` (sin cambios) | `separate` (sin cambios) |
| `active` | `true` (sin cambios) | `true` (sin cambios) |
| `TRIAL_PERSIST_GATE` presente | sí | sí |
| Cableado del gate | `(true) -> create new appointment`, `(false) -> []` | igual |

Verificado dos veces: por el propio script tras el `PUT`, y por una lectura independiente posterior
(`GET` fresco de ambos workflows) comparando nodos/`active`/`binaryMode`/cableado contra lo esperado.

**Pendiente de verificación en vivo** (no ejecutado en esta sesión — requiere una conversación real): agendar
una cita/reunión desde una organización con `plan_tier = 'trial'` (ej. `Test 1`, `6dddea4e-…`) y confirmar que
`scheduled_appointments` no crece y no sale evento CAPI, mientras que Calendar y los correos sí funcionan.
Ver `docs/guides/FREE_TRIAL_ROLLOUT.md` para el checklist completo.

---

## 18. El nodo `Agent?` es ahora una superficie de producto — NO borrarlo (2026-08-04)

Desde 2026-08-04 el dashboard expone, dentro del panel de conversación (pestaña **Conversaciones** →
"Historial de: …"), un checkbox **"Seguimiento manual"** que escribe el contact attribute **`agente`**.
Ese atributo ya existía y **este workflow ya lo evaluaba**; lo único nuevo es que ahora el negocio puede
marcarlo y desmarcarlo por sí mismo desde el producto, sin entrar a Chatwoot.

### Qué nodo lo implementa

En **ambos** workflows (citas `AxLLw9gXslVlv4Mn` y reuniones `wPpki2jnvFZNInw3`) existe un IF llamado
**`Agent?`**, colocado entre `Does it meet the schedule?` y `CHANNEL`:

```
Does it meet the schedule? --[out0]--> Agent? --[out0: agente = FALSE]--> CHANNEL (responde el bot)
                                             \--[out1: agente = TRUE ]--> No Operation, do nothing16
```

Condición exacta:

```
leftValue:  {{ $('Incoming Message?').first().json.body.sender.custom_attributes.agente }}
operator:   boolean / false (singleValue)
```

Es decir: **el bot solo contesta cuando `agente` es falso.** Marcado = atención 100% humana para ese lead.

### Por qué importa que no se toque

- `agente` es un atributo del **contacto**, no de la conversación: silencia al bot en todas las
  conversaciones de esa persona. Es lo correcto para un traspaso a un vendedor.
- El atributo se aprovisiona solo en cada activación de Chatwoot
  (`SIMPLIA_CONTACT_ATTRIBUTES` en `supabase/functions/_shared/chatwoot-provisioning.ts`), así que
  siempre existe en la cuenta del negocio.
- **Si alguien borra o deshabilita `Agent?`, el checkbox del dashboard deja de tener efecto y el bot
  contestará encima del vendedor delante del cliente**, sin ningún error visible. Es exactamente la
  clase de fallo silencioso que ya mordió a este proyecto con `EXTRACT_CONFIRMATION_TEMPLATE` (§12).
- Cambiar el nombre del nodo `Incoming Message?` también rompe la expresión, porque la condición lo
  referencia por nombre.

### Verificación

Marcar "Seguimiento manual" en un lead desde el dashboard, escribirle al bot desde el canal real y
comprobar en la ejecución de n8n que la rama termina en `No Operation, do nothing16` y que el cliente
no recibe respuesta automática. Desmarcarlo y confirmar que el bot vuelve a responder.

## 17. Una edición manual revirtió el horario por día y el bot se quedó callado (2026-08-04)

**Síntoma**: el negocio configuró martes y miércoles hasta las 23:00, pulsó "Guardar y aplicar" y a las 21:44
de un martes el bot no respondía. Ejecución `434`: `success` en 285 ms, terminando en `No Operation, do nothing4`.

**El guardado había funcionado**. En `bre.service_hours`, `tuesday_end = 23:00:00`, escrito 9 segundos antes
del mensaje. El fallo estaba en el otro lado: el `debug_schedule` de esa ejecución mostraba
`"windowUsed": "weekday"` y un `serviceHours` con la forma **vieja** (`weekday`/`saturday`/`sunday`).

Alguien había editado los workflows a mano desde la interfaz de n8n —hay una nota nueva en el lienzo,
"Change timezone flow to Guayaquil"— y en el proceso revirtió el cambio de §9.1 en `Resolve Business`,
`Variables` y `activation schedule`, dejando intacto el resto. El bot volvió a leer `weekday_*`, que
`update_service_hours` **nunca escribe** y por eso conserva su valor por defecto de 09:00-18:00. A las 18:01
dejó de contestar.

**Es exactamente el fallo que §9.1 anticipaba como riesgo** — «la pantalla diciendo una cosa y el bot haciendo
otra, sin error en ningún lado». Esta vez ocurrió de verdad.

### 17.1 Reparación

Se volvió a aplicar §9.1 solo a `reuniones` (en `citas` seguía intacto), con el protocolo de la sección 0.
Verificado que la reparación **no pisó nada de lo demás**: §12, §13, §14 y §15 siguen presentes, el conteo de
nodos no cambia (153) y la nota que había añadido el negocio se conserva.

Comprobado después con el horario real guardado en la base:

| Momento | ¿Responde? | |
|---|---|---|
| Martes 21:44 (el que falló) | sí | ✅ |
| Martes 23:30 (ya cerrado) | no | ✅ |
| Miércoles 22:00 | sí | ✅ |
| Lunes 21:44 (lunes cierra a las 18:00) | no | ✅ |

### 17.2 Protección: `npm run verify:n8n`

Los workflows viven **fuera del repo** y se editan a mano, así que ningún test del repositorio puede
protegerlos. `scripts/verify-n8n.mjs` (solo lectura) comprueba que los arreglos críticos siguen aplicados y
falla nombrando cuál falta **y qué se rompe si falta**:

```
N8N_API_TOKEN=... npm run verify:n8n
```

Cubre §9.1, §12, §13, §14, §15, que `settings.binaryMode` siga en `separate`, que los dos workflows sigan
apuntando al manejador de errores (§19), **que todo nodo Code compile** (§17.3) y las 4 reglas propias del
workflow de campañas. **Ejecutarlo siempre después de tocar un workflow a mano**, que es justo cuando esto se
rompe.

### 17.3 Un nodo Code con la sintaxis rota no se detecta al guardar

**n8n NO valida el JavaScript al guardar.** Un pegado accidental dentro del editor se guarda tal cual y solo
revienta cuando ese nodo se ejecuta — en producción, contra un cliente real.

Pasó el **2026-08-06**: la ejecución `575` de `reuniones` murió con
`SyntaxError: Unexpected identifier 'TZ_FALLBACK'` porque en `activation schedule` había quedado
`constTESTTTTTTT TZ_FALLBACK = 'America/Guayaquil';` en lugar de `const TZ_FALLBACK = ...`. Alguien escribió
"TESTTTTTTT" dentro de la palabra `const` sin darse cuenta. Ese nodo es el que decide si el bot contesta, así
que corta el flujo **en cada mensaje**: el bot se quedó completamente mudo, no en un caso raro.

Lo cubre ahora la regla `todos los nodos Code compilan` de `verify-n8n.mjs`, que nombra el nodo roto y su error.

**Detalle de implementación que importa:** n8n evalúa los nodos Code como cuerpo de una función **async**, así
que hay que compilarlos con el constructor `AsyncFunction`. Hacerlo con `new Function` a secas marca como
rotos todos los nodos que usan `await` de nivel superior — que son la mayoría de los que llaman a Gmail,
Calendar o Chatwoot — y la regla se vuelve inútil por ruido.

> **Recomendación operativa**: editar por API con la receta de la sección 0 en vez de a mano. La interfaz de
> n8n guarda el workflow **entero** tal como lo tenga cargado esa pestaña, así que una pestaña abierta desde
> antes de un cambio lo revierte al guardar, sin avisar y sin dejar rastro.

---

## 19. Campañas de seguimiento y manejador de errores común (2026-08-05/06)

Dos workflows nuevos, **generados desde el repo** y no dibujados a mano, **los dos en producción y
verificados de extremo a extremo**:

| Workflow | ID | Script | Estado |
|---|---|---|---|
| `Follow-up Campaigns` | `ATNXwyxqaiQCwUWG` | `scripts/n8n_followup_campaigns_workflow.mjs` | activo, **16 nodos** (13 hasta 2026-09-02), verificado en vivo (recordatorios + traspaso; y la salida terminal del 404 de conversación borrada — `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md` §8.ter) |
| `Technical Support Simplia Leads` | `lwvhKbhFCKEPXJth` | `scripts/n8n_technical_support_workflow.mjs` | activo, verificado en vivo (registro + correo + WhatsApp) |

**Manual completo: [`docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`](docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md).**
Aquí solo lo que hay que saber al tocar n8n:

1. **La lógica de campañas NO está en el lienzo.** Vive entera en `public.claim_due_followups()`.
   El workflow solo recorre lo que esa función devuelve. Si alguien mueve la decisión a n8n se pierde
   el reclamo atómico y dos ejecuciones solapadas mandarían el mismo mensaje dos veces. **No es de
   solo lectura**: ejecutarla a mano "para ver" reclama de verdad; envolver en `begin; … rollback;`.
2. **Nunca meter un `splitInBatches`.** El flujo antiguo iba de uno en uno y por eso no escalaba. Los
   datos del reclamo se leen con `$('Claim Due Follow-ups').item`, **no** con `.first()`: `.first()`
   devuelve siempre el primer lead del lote, así que sin bucle mandaría todos los mensajes a la misma
   persona con el texto de otra.
3. **El token de Chatwoot sale del item**, nunca de una credencial compartida. Es lo que lo hace
   multi-negocio.
4. **Toda expresión que use `$('Nodo').item...` va DENTRO de `{{ }}`.** Sin las llaves, n8n la guarda
   como texto literal y **no da error al desplegar** — pasó con las URLs de Chatwoot: 8 horas de
   ejecuciones en verde sin enviar nada, porque el `IF` de alcanzabilidad liberaba el reclamo como
   `failed` en cada tick. `npm run verify:n8n` lo comprueba ahora.
5. **Los parámetros de consulta van como array** (`={{ [a, b] }}`). n8n parte la cadena de
   `queryReplacement` por comas, y un mensaje de error o un motivo de omisión casi siempre lleva alguna.
6. **`settings.errorWorkflow` de `citas` y `reuniones` apunta al manejador común** desde el
   2026-08-05. Antes no apuntaba a ninguno: cuando el bot fallaba, no se enteraba nadie. Se aplicó con
   `scripts/n8n_set_error_workflow.mjs`, con respaldo previo y comprobando que nodos, conexiones,
   nodos deshabilitados, `binaryMode` y `active` quedaran idénticos (138 y 153 nodos, sin cambios).
7. **Un solo workflow de soporte sirve para todos los flujos.** El segundo parámetro de la plantilla
   `aviso_crash` se rellena con `$json.workflow.name`. Para vigilar un workflow nuevo basta con
   ponerle este en `Settings → Error Workflow`; **no** hay que duplicar nada.
8. **Los destinatarios del manejador de errores ya no están en el lienzo** — salen de
   `public.n8n_alert_recipients`, administrable desde `/admin` → Operación → "Avisos de errores de
   n8n" (RLS solo `platform_admin`; es lista de Simplia, no del negocio). Nunca se queda mudo: sin
   nadie activo cae a los valores por defecto. Detalle completo en el manual de campañas, §5.
9. **`Notify by Email` señaló una credencial de Gmail borrada** (`7Se3B6PKG2BmiMxM`, "does not
   exist") y `Log Error` chocaba con un CHECK que exigía negocio en todo error — los dos con
   `onError: continueRegularOutput`, así que la ejecución igual salía en verde. Corregidos el
   2026-08-06; ver el manual de campañas para el detalle.

## 18. Correos Brand V2 y actualización segura

Las seis variantes de citas/reuniones y el manejador técnico están catalogados como
`N8N-CANCELLATION-INTERNAL`, `N8N-DOUBT-INTERNAL`, `N8N-MEETING-BUSINESS`,
`N8N-MEETING-ERROR-INTERNAL`, `N8N-MEETING-LEAD` y `N8N-WORKFLOW-ERROR`. El contenido, audiencia,
asunto y evidencia se mantienen en `docs/email/email-catalog.json` y en el Manual Integral de
Comunicaciones Brand V2.

Una actualización editorial se realiza exclusivamente con `scripts/n8n_email_brand_v2.mjs`:
primero obtiene JSON fresco, crea snapshot y compara nodos; al aplicar, verifica que no cambiaron
credenciales, conexiones, cantidad de nodos, estado activo, `binaryMode` ni `errorWorkflow`. Requiere
`N8N_API_TOKEN` por variable de entorno y confirmación explícita. Sin token, el repositorio puede
generar y auditar el parche, pero no debe afirmar que el workflow vivo fue actualizado.

**Aplicado y revalidado en producción el 2026-08-12.** `citas` (`AxLLw9gXslVlv4Mn`) permanece activo con
138 nodos, snapshot verificado `2580bf1c08f0`; `reuniones` (`wPpki2jnvFZNInw3`) permanece activo con 153
nodos, snapshot `e474932f8a77`. Ambos conservan `binaryMode=separate`, credenciales, conexiones y
`errorWorkflow`. `npm run verify:n8n` pasa para los dos y para Campañas después de la actualización.

La función `public.n8n_alert_targets()` ya no es ejecutable por `anon`/`authenticated`/`PUBLIC`
(`20260812120000_secure_internal_rpc_boundaries.sql`). n8n no se rompe porque la conexión directa a
Postgres llega con `auth.role() is null`, caso autorizado de forma explícita dentro del cuerpo; `service_role`
conserva `EXECUTE`. La misma frontera protege `claim_due_followups`, `release_followup_claim`,
`expire_stale_payphone_intents` y `service_hours_open_at`. Nunca reabrir grants públicos para solucionar un
problema de conexión de n8n: verificar primero el usuario/rol de la credencial Postgres.

---

## 20. `META_CAPI_GATE`: Meta CAPI solo se llama si está configurado (2026-08-13)

**Actualización 12-oct-2026:** el segundo control del gate es ahora `meta_capi_enabled`, no la presencia del token en `Variables`. `CAPI meta` está activo y llama al endpoint interno `meta-capi-bot`; este comprueba el token y selecciona el conjunto web o el de WhatsApp según el clic real. La función registra los rechazos de Graph en `cw.meta_capi_events`; por eso el nodo puede continuar ante un error HTTP sin interrumpir los correos de una reserva ya confirmada. El procedimiento y las expresiones que siguen documentan la versión inicial de agosto; la implementación vigente se verifica con `npm run verify:n8n` y `scripts/n8n_enable_meta_capi_bot.mjs`.

**Contexto: SL-PMO-014.** Meta Ads Insights y Meta CAPI dejaron de ser obligatorios en la
configuración inicial y pasaron a configurarse desde `/integraciones` → pestaña «Meta Ads y CAPI».
Ver `docs/integraciones/META_ADS_Y_CAPI.md`.

### 20.1 El defecto que esto destapó

El nodo `CAPI meta` se disparaba **siempre** después de `create new appointment`, construyendo su URL
con `meta_capi_dataset_id`. Los `LEFT JOIN` de `Resolve Business` son intencionales (§2), así que un
negocio **sin** configuración Meta hace que ese campo llegue `null` y la URL salga:

```
https://graph.facebook.com/v20.0/null/events
```

Meta responde **400**, el nodo revienta y —desde que ambos workflows tienen `errorWorkflow`
(§19)— salta una alerta al manejador de soporte técnico. Con Meta obligatoria era un caso raro;
**con Meta opcional habría sido una alerta falsa por cada cita de cada negocio que no anuncia en Meta.**

### 20.2 El arreglo

Nodo IF `META_CAPI_GATE` insertado entre `create new appointment` y `payload Meta CAPI`, mismo patrón
que `TRIAL_PERSIST_GATE` (§17): la rama `false` **no conecta con nada**, así que la ejecución termina
limpia y sin error.

```
create new appointment
      → META_CAPI_GATE
          ├─ true  → payload Meta CAPI → CAPI meta
          └─ false → []
```

Condiciones (`combinator: and`, ambas `notEmpty`):

```
{{ String($('Variables').first().json.meta_capi_dataset_id ?? '').trim() }}
{{ String($('Variables').first().json.meta_capi_access_token ?? '').trim() }}
```

**El `String(... ?? '').trim()` no es adorno.** El nodo usa `typeValidation: "strict"`, que exige que
el valor SEA una cadena — y aquí puede llegar `null`, que es justo el caso a detectar. Normalizar
dentro de la expresión es preferible a relajar la validación del nodo entero.

Se descartó `onError: continueRegularOutput` en `CAPI meta`: silencia el error, sí, pero también
enmascara los fallos **reales** de Meta (token vencido, dataset mal escrito), que es exactamente lo
que la alerta debe cazar.

### 20.3 Cómo se aplicó y qué se verificó

`scripts/n8n_add_meta_capi_gate.mjs`, siguiendo la receta de §0
(`GET` → respaldo a disco → *asserts* sobre una copia → `PUT` de 4 claves → `GET` y comparar).
El punto de inserción se localiza **recorriendo `connections`**, nunca por nombre de nodo vecino: el
nodo `retrieve values​​from custom attributes` lleva dos U+200B y no se puede emparejar por texto (§17.4).

Aplicado el 2026-08-13, primero en `citas`, verificado, y solo entonces en `reuniones`:

| | `citas` | `reuniones` |
|---|---|---|
| Nodos antes → después | **138 → 139** | **153 → 154** |
| `active` | `true` (sin cambios) | `true` (sin cambios) |
| `settings.binaryMode` | `separate` (sin cambios) | `separate` (sin cambios) |
| `availableInMCP` / `errorWorkflow` | preservados | preservados |
| Cableado | `(true) -> payload Meta CAPI`, `(false) -> []` | igual |

Verificado dos veces: por el propio script tras el `PUT`, y por `npm run verify:n8n` en una lectura
independiente posterior. Respaldos en `scripts/.n8n_backups/{citas,reuniones}_pre_meta_capi_gate_*.json`.

### 20.4 Protección permanente

`npm run verify:n8n` gana dos reglas:

- **§20 Meta CAPI solo se llama si está configurado** — el gate existe, mira los dos campos, su rama
  `false` está vacía y es el **único** que alimenta a `payload Meta CAPI`.
- **§5 el evento Meta sale de Variables, no de literales** — protege lo arreglado el 2026-07-08: un
  literal ahí haría que todos los negocios mandaran sus conversiones a la cuenta de Meta de uno solo.

**Pendiente de verificación en vivo**: agendar una cita real desde un negocio SIN configuración Meta y
confirmar que la ejecución termina en `success`, que no hay llamada a `graph.facebook.com` y que
`public.n8n_error_logs` no crece. En el momento del despliegue los seis negocios de producción son de
prueba y **los cinco activados tienen Meta configurado**, así que ese camino no pudo ejercitarse.

---

## §21 — Consulta del catálogo (RAG) en cada mensaje · 2026-08-13

Tres nodos nuevos en **los dos** workflows, entre `BOT_LOAD_MEMORY` y
`BOT_BUILD_REQUEST` (citas 139→142 nodos, reuniones 154→157):

| Nodo | Tipo | Qué hace |
|---|---|---|
| `RAG_GATE` | IF | `Variables.has_catalog === true` |
| `RAG_EMBED_QUERY` | HTTP | `POST /v1/embeddings`, modelo `text-embedding-3-small`, con `openai_api_key_bot` |
| `RAG_SEARCH` | Postgres | `public.bre_search_catalog($1::uuid, $2::text, 6, 0.25)` |

`Resolve Business` gana `exists (select 1 from bre.catalog_chunks cc where
cc.project_id = p.id) as has_catalog` (`exists` cortocircuita; un `count(*)` por
mensaje entrante no) y `Variables` lo propaga. `BOT_BUILD_REQUEST` antepone el
bloque `CATALOGO_RELEVANTE` al mensaje de sistema.

**Degradación por tres caminos, deliberada.** La consulta está en el camino de
CADA mensaje, así que un fallo no puede cortar el flujo:

1. sin catálogo → el gate va por la rama falsa: cero llamadas, cero coste;
2. fallo de embedding → `onError: continueErrorOutput` lleva directo a `BOT_BUILD_REQUEST`;
3. cero coincidencias → `alwaysOutputData: true` deja un agregado nulo y el
   `try/catch` del Code lo trata como "sin catálogo".

Se **rechaza** `continueRegularOutput`: es el antipatrón ya vetado para
`CAPI meta`, porque enmascara una clave rota. Contrapartida asumida:
`continueErrorOutput` tampoco dispara el workflow de errores, así que una clave
sistemáticamente mala degrada en silencio.

### §21.1 Trampa: `queryReplacement` se parte por comas

Escribir el reemplazo como lista separada por comas **rompe** con un embedding:
1536 dimensiones **son** una lista de comas, así que n8n lo interpretaría como
1536 parámetros. Hay que usar la forma de **array**, la misma que ya usa
`Bring BRE bot version`:

```
={{ [ $('Variables').first().json.project_id, JSON.stringify($json.data[0].embedding) ] }}
```

### §21.2 Aislamiento entre inquilinos

n8n se conecta por Postgres directo (sin JWT de PostgREST, `auth.role()` NULL) y
**no tiene ningún grant sobre el esquema `bre`**. `bre_search_catalog` es
`security definer`, y el `where c.project_id = p_project_id` **dentro** de su
cuerpo es la frontera: n8n sólo puede preguntar por el `project_id` que le
entregó `Resolve Business`. El SQL del nodo no lleva `{{ }}`: todo va por
parámetros.

## §22 — `producto` también en citas · 2026-08-13

Hasta esta fecha el flujo de **citas** agendaba sin saber para qué: su
`EXTRACT_CONFIRMATION_TEMPLATE` devolvía `product: null` **cableado**, `save data1`
no escribía el atributo y el insert no guardaba la columna. Reuniones sí lo hacía.

Ahora, cuando el árbol de preguntas filtro captura `producto_interes`, el
compilador añade `Producto de interés: [producto]` a `PLANTILLA_CONFIRMACION` y
los tres puntos del flujo de citas lo recogen: el parser lo lee por etiqueta,
`save data1` escribe el atributo `producto` y `create new appointment` guarda
`product`.

**No se comparte una sola transformación entre workflows**, y es a propósito:
`EXTRACT_CONFIRMATION_TEMPLATE` emite **plano** en citas (`json.product`) y
**anidado** en reuniones (`json.output.product`). Confundirlos deja el atributo
vacío sin ningún error. `verify:n8n` §22 lo comprueba en las dos direcciones.

### Scripts

- `scripts/n8n_add_rag_nodes.mjs` — `--dry-run` / `--apply citas|reuniones`.
- `scripts/n8n_add_product_citas.mjs` — `--dry-run` / `--apply` (sólo citas).

Ambos: backup previo a `scripts/.n8n_backups/`, asserts que abortan **antes** del
PUT, cuerpo limitado a `{name, nodes, connections, settings:{executionOrder}}` y
verificación posterior de conteo de nodos, `active`, `binaryMode` y
`errorWorkflow`. Los nodos nuevos se **clonan de nodos vivos** para heredar
credenciales y `typeVersion` en vez de inventar JSON, y el predecesor se localiza
recorriendo `connections`, nunca por nombre (U+200B).

## §23 — El `producto` de reuniones era la descripción · 2026-08-15

**Síntoma.** En Ciudaris, `scheduled_appointments.product` guardaba
`"Reunión virtual para conocer detalles sobre el proyecto Proyecto Vista Alameda
- Surco"` en vez del valor canónico `"Proyecto Vista Alameda - Surco"`. En citas
salía exacto.

**Diagnóstico equivocado que costó dos rondas.** Se asumió que el modelo
"adornaba" el valor y se endureció dos veces la instrucción del compilador
(`buildQualifyingTreeBlock`). Mejoró sin cerrarlo, porque **la causa no estaba en
el prompt**: `EXTRACT_CONFIRMATION_TEMPLATE` de reuniones nunca leyó la línea
`• Producto de interés: [producto]` que el compilador sí emite. Tenía cableado
`product: descripcion` — aliasaba el campo *Descripción/Resumen*, que es prosa
por definición. Por bien redactada que estuviera la instrucción, el valor que el
modelo escribía en esa línea **no se estaba leyendo**.

Citas nunca lo tuvo porque su extractor sí lee la etiqueta (§22).

**Arreglo (`scripts/n8n_fix_reuniones_producto_canonico.mjs`).** Tres saltos:

1. `Resolve Business` expone `producto_valores`: los valores canónicos que
   `bre.qualifying_options` puede escribir en `producto_interes`, resueltos como
   `coalesce(capture_value, catalog_items.name)`. Se sirve como **texto**
   (`json_agg(...)::text`), no como array: una lista con comas dentro de una
   expresión de n8n ya nos mordió con `queryReplacement` (§21).
2. `Variables` lo propaga — el extractor lee de `Variables`, no de
   `Resolve Business`.
3. El extractor lee la etiqueta real y **normaliza** contra esa lista, en tres
   intentos: igualdad tolerante (sin tildes, mayúsculas ni puntuación); el
   canónico contenido dentro de lo extraído (el caso real de arriba); y, sólo si
   el modelo se saltó la línea entera, el canónico presente en toda la
   confirmación — **y sólo si es exactamente uno**, porque con dos sería adivinar
   cuál quería el cliente y para eso es mejor `null`.

`descripcion` no se toca: sigue alimentando la descripción del evento de
Calendar, que es su sitio.

**Sin lista canónica** (texto libre, o negocio sin árbol) se respeta lo que diga
la etiqueta. Lo que no puede volver a pasar es que llegue `descripcion`: prosa en
una columna que existe para filtrar no sirve para nada.

La lógica está probada fuera de n8n en
`tests/features/productoCanonicoReuniones.test.mjs` (7 casos, incluido el string
exacto que se guardó mal en producción) — el script exporta los helpers para que
el test los compile. `verify:n8n` §23 comprueba que siga aplicado y que ningún
campo de producto vuelva a leer `descripcion`.

## §24 — Correos de confirmación en citas · 2026-08-15

`citas` no enviaba **ningún** correo al agendar; sólo `reuniones` lo hacía. Se
añaden 4 nodos calcados de allí:

    create new appointment ─┬─> META_CAPI_GATE -> ... (rama existente)
                            └─> Appointment Email -> Send appointment confirmation
                                -> Business Appointment Email -> Send business appointment notification

**La condición vive en el constructor, no en un IF.** El emisor devuelve
`{sent:false, reason:'sin destinatario configurado'}` sin reventar, así que basta
con dejar `to` vacío:

- al cliente, `to` = el correo extraído. Se cumplen solas las dos condiciones del
  diseño (*`email` habilitado en `bre.lead_capture_fields` **y** el usuario lo
  dio*): si el campo no está activo la plantilla no imprime la línea y el
  extractor devuelve `null`.
- al negocio, `to` = `''` si `notify_appointments === false`, si no
  `notification_email`.

`Variables` no propagaba `notify_appointments` aunque la consulta de
`Resolve Business` ya la traía — sin eso el interruptor del negocio no se podía
respetar.

**Dos diferencias deliberadas con reuniones, las dos a mejor:**

1. Los correos cuelgan de `create new appointment` (el INSERT) como **segunda
   rama, detrás de la de CAPI**. En reuniones cuelgan de `Create an event`, que
   corre *antes* del INSERT — por eso allí un duplicado crea 2 eventos y 4
   correos. Aquí la fila ya existe cuando se envía, y como el orden de ejecución
   v1 respeta el orden del array, un fallo de Gmail no puede comerse el evento de
   conversión. Tampoco se cuelgan al final de la cadena: con Meta opcional
   `META_CAPI_GATE` va a falso a menudo y los correos no saldrían nunca.
2. Las expresiones usan la forma **plana** (`json.email`), no `.output.` — la
   misma trampa de §22.

Contenido: al cliente, sede/fecha/hora/motivo y una recomendación genérica de
llegar con antelación; al negocio, además cliente, teléfono, correo y producto.
Cada fila se omite entera si no hay valor. **No se inventa ningún "qué llevar"
por negocio**: no tenemos ese dato y ponerle a un cliente real una instrucción
que su negocio no aprobó sería peor que omitirla.

`verify:n8n` §24 comprueba que los 4 existan, sigan encadenados, que la rama de
CAPI siga siendo la primera, que usen la forma plana y que `notify_appointments`
se propague.

## §25 — Troceo: tope de longitud y un solo criterio de viñetas · 2026-08-15

**Medido** sobre 95 mensajes reales: viñetas huérfanas (`"• Nombre y Apellido"`
como mensaje propio) y bloques de **659 caracteres en 7 líneas**.

**El problema de fondo: los dos workflows ejecutaban CÓDIGO DISTINTO bajo el
mismo nombre de nodo** (`RESPONSE_CHUNKER_FINAL`). Citas era la variante "SMART"
(*Run Once for All Items*) y reuniones otra implementación (*Run Once for Each
Item*). No eran variantes de lo mismo: divergían justo en esto.

- La viñeta huérfana de citas era **deliberada**:
  `if (cleanTexts.length <= slots) return cleanTexts;` ⇒ con ≤4 viñetas cada una
  salía suelta. Reuniones agrupaba la tanda en un bloque.
- **Ninguno tenía tope de longitud.** El troceo era puramente semántico (línea,
  viñeta, interrogación), así que un párrafo largo sin viñetas ni `?` salía como
  UN mensaje. El "párrafo feo" era por **omisión**, no por un empaquetado roto.

**Arreglo (`scripts/n8n_fix_chunker.mjs`), el mismo código en los dos:**

1. Citas pasa a agrupar la tanda de viñetas en un solo mensaje. Se cambia la
   **llamada** (`groupContiguousByCount(itemBlocks, 1)`), no la función: pedir un
   solo hueco ya significa "todo junto" en esa función.
2. Tope de longitud con corte por frontera, de más limpia a menos: párrafo,
   línea, fin de frase, espacio. Nunca parte una palabra y `cabeza + resto`
   reconstruyen el original.

**El tope es un OBJETIVO, no una garantía — y es una decisión, no un descuido.**
La salida sólo tiene `part_1..part_5`, así que más de 5 mensajes es
estructuralmente imposible sin tocar los nodos de envío de aguas abajo, y
truncar perdería texto del negocio. Se reparte hasta agotar los huecos libres
atacando siempre la pieza más larga y, si aun así algo se pasa, **se deja
pasar**. Con el tope en 350 y 5 huecos caben 1750 caracteres: los bloques de 659
que motivaron esto entran de sobra.

Por eso el matcher `troceoRazonable` de la batería usa **700** (el doble del
tope) y no 350: exigir el tope exacto haría fallar la batería por un
comportamiento correcto.

**La confirmación de reuniones NO se toca.** Tiene un `return` temprano
(`isConfirmationMeeting`) antes del empaquetado general y su contrato es ser
**exactamente un mensaje**, sin las líneas internas. El tope entra sólo en el
camino general, después de ese return — `verify:n8n` §25 comprueba precisamente
ese orden.

Lógica probada fuera de n8n en `tests/features/chunkerLongitud.test.mjs` (10
casos: no se pierde texto, no se superan las 5 partes, se corta en frontera de
línea con listas de viñetas, y el bloque de 659 caracteres medido en producción).
Demostrado en vivo: la suite `entrega/` en verde antes y después del cambio.

## §26 — El día de la semana lo calcula n8n, no el modelo · 2026-08-16

**Síntoma (D5).** Dentalgreen rechazó una cita el **lunes** 2026-08-24 a las
08:30 con *"La sede no atiende el día seleccionado según su horario
confirmado"*, teniendo la sede horario **"Lunes a viernes 08:00-18:00"**. Es
decir, rechazaba clientes en días laborables válidos.

**Lo que NO era.** El prompt compilado llevaba el horario correcto, así que no
era un problema de datos ni del bloque SEDES. Tampoco venía de los correos de
§24: Hela Spa, mismo workflow y mismos cambios, agendó sin problema, y esta
decisión ocurre en el prompt, aguas arriba del INSERT.

**Causa raíz.** El prompt entregaba la fecha de hoy como
`{{ $now.setZone(...).toFormat('yyyy-MM-dd') }}` — **una fecha ISO pelada, sin
día de la semana** — y a la vez exigía *"valida día hábil de la sede"* contra un
horario escrito en texto libre. O sea, el modelo tenía que deducir por
aritmética que el 2026-08-24 era lunes. **Se equivocó en un día**: ofreció
disponibilidad "desde 2026-08-25", que es exactamente el siguiente día hábil si
crees que el 24 fue domingo.

Calcular el día de la semana de una fecha es determinista y no tiene por qué
pasar por un modelo de lenguaje. Misma política que §15 con las fechas del
evento de Calendar.

**Arreglo.** `buildOfficialCalendarBlock()` inyecta un bloque
`CALENDARIO_OFICIAL` con la tabla `fecha = día de la semana` de los próximos 45
días, resuelta por Luxon en n8n antes de llegar al AI Agent, más una regla dura:
*"nunca deduzcas ni calcules el día de la semana por tu cuenta"* y *"si la fecha
no aparece en la tabla, no confirmes"*. Se inyecta en **los dos objetivos** —
reuniones valida "día hábil" igual que citas, así que corría el mismo riesgo
aunque el fallo se observara en un negocio de citas. Una tabla por zona horaria
distinta, no por sede.

45 días cubre la ventana real de agendamiento y son ~1 KB de prompt.

Guardado por `tests/features/calendarioOficial.test.mjs`.

**De paso, tercera instancia de la concordancia del término de ubicación.**
`PLANTILLA_DIA_NO_HABIL` decía *"La sedes [agencia] no atiende…"* — precisamente
el mensaje con el que se rechaza una cita. El test que debía cazarlo daba verde
por un detalle que merece recordarse: **los saltos de línea de las plantillas
viajan escapados en el fuente** (`\n` son dos caracteres), así que en
`...\nLa ${locationTerm}` el determinante viene precedido por una `n` literal y
`\b` no ve frontera de palabra. El test ahora normaliza el escape antes de
buscar, y mira el texto como lo lee el cliente y no como está escrito.

**Recordatorio operativo:** ninguno de estos arreglos llega a un negocio hasta
`supabase functions deploy onboarding-bre-api` **y**
`node scripts/qa/republicar-prompts.mjs --apply`. La versión publicada quedó
compilada con las reglas viejas y ahí se queda.

## §27 — La bienvenida de citas se comía las preguntas filtro · 2026-08-16

**Síntoma.** Dentalgreen, con árbol de preguntas filtro configurado, unas veces
preguntaba «¿Qué tratamiento le interesa?» y otras se saltaba el árbol y pedía
directamente correo, fecha y hora — **con la misma entrada palabra por palabra**.
Cuando lo saltaba, el negocio perdía su calificación y `producto` se quedaba
vacío, sin ningún error.

**Dos diagnósticos que NO lo cerraron**, y merecen quedar escritos:

1. *"Falta el paso del árbol en el ORDEN FINAL OBLIGATORIO DEL FLUJO"*. Se añadió
   (la rama de reuniones sí lo listaba). Siguió fallando.
2. *"El bloque del árbol no declara precedencia sobre pedir datos"*. Se añadió la
   regla `PRIORIDAD`. Los fallos **se intercambiaron**: el caso que fallaba pasó
   y el otro empezó a fallar, y en una corrida el bot metió las dos preguntas en
   un solo mensaje.

Que un arreglo mueva el fallo de sitio en vez de eliminarlo es la señal de que se
está tratando el síntoma.

**Causa raíz.** `PLANTILLA_BIENVENIDA_CON_DATOS` de **citas** decía *"Ahora puedo
ayudarle a elegir la sede y revisar una fecha y hora disponible para su cita"* y
cerraba preguntando por la sede — **aunque el negocio tuviera árbol**. La de
reuniones dice *"Ahora puedo hacerle unas preguntas rápidas"*. Esa frase es lo
ÚLTIMO que el bot dice antes del turno siguiente, así que pesa más que una regla
enterrada a 26.000 caracteres dentro de un prompt de 70.000. De ahí la
apariencia de no-determinismo: el modelo unas veces obedecía la regla y otras
seguía su propia frase anterior.

**Por eso reuniones nunca lo tuvo.** No era que el objetivo fuera más robusto:
era que su bienvenida ya anunciaba las preguntas.

**Arreglo.** `buildAppointmentTemplates` recibe `hasQualifyingTree` (deliberadamente
distinto de `capturesProduct`: un árbol puede calificar sin llenar
`producto_interes` y aun así va primero) y, cuando hay árbol, la bienvenida
anuncia las preguntas antes que la sede y la fecha.

**La prueba de que se tocó lo justo:** al republicar, de los 5 negocios sólo
Dentalgreen cambió `templates_block` — el único de citas con árbol. Los otros
cuatro salieron byte a byte iguales.

**Lección general.** Cuando una instrucción del prompt compite con una frase que
el propio bot acaba de decir, gana la frase. Antes de endurecer una regla,
comprobar si alguna plantilla la está contradiciendo.

## §28 — El bot de reuniones nunca supo a qué hora atiende · 2026-08-16

**Síntoma.** Muebles Valencia tiene la agenda en **08:00-18:00 de lunes a
viernes**. El bot rechazó una reunión a las **08:30** con *"la agenda comercial
atiende únicamente dentro del horario configurado"* y ofreció 09:00 — una hora
que no sale de ninguna configuración. En otra corrida aceptó esa misma hora.

**Parecía no-determinismo del modelo. No lo era:** `08:00` aparecía **CERO
veces** en el `compiled_prompt`.

**Causa raíz.** El bloque `agenda_block` —zona horaria, intervalo, duración,
cupos y horario semanal— **sí se construye y sí se guarda** en
`bre.prompt_blocks` (498 caracteres, datos correctos). Pero el prompt compilado
se arma **aparte**, en `buildMeetingCompiledPrompt`, a partir de `compilerInput`
y no del array de bloques. Ese bloque nunca se incorporó. Como n8n sólo lee
`compiled_prompt`, el bot validaba "horario permitido" contra un dato que no
tenía y se lo inventaba en cada conversación.

**Citas no lo sufría** porque sus horarios viajan por sede dentro de SEDES Y
UBICACIONES. Otra vez la asimetría entre objetivos, como en §27.

**Cómo se encontró.** La batería falló 10 comprobaciones, todas en el mismo
negocio y todas del tipo "no hay ninguna fila que comprobar". Al leer la
transcripción se veía al bot rechazando una hora válida; al contar apariciones
de `08:00` en el prompt publicado, cero. Sin ese último paso el diagnóstico se
habría quedado otra vez en "el modelo es inconsistente".

**Arreglo.** `buildAgendaHoursBlock(agenda)` inyecta zona horaria, duración,
intervalo, cupos y los días habilitados con sus rangos, más una regla explícita:
*una hora dentro de estos rangos es VÁLIDA, no la rechaces ni ofrezcas otra*.
Sin esa frase el modelo trata la tabla como sugerencia y sigue inventando
franjas. Si no hay ningún día habilitado, el bloque lo dice y prohíbe confirmar.

Guardado por dos tests en `tests/features/meetingPromptCompilation.test.mjs`.

**Al republicar sólo cambiaron test4 y test5** — los dos de reuniones. Test 4
pasó de 0 a 5 apariciones de su horario.

**Lección, hermana de §27.** Un bloque puede existir en `prompt_blocks`, salir
correcto en la UI de Ajustes y en los diffs de publicación, y aun así **no estar
en el prompt que recibe el bot**, porque el compilado se arma por su cuenta.
Cuando el bot ignore un dato configurado, contar ese dato dentro de
`compiled_prompt` es más rápido y más concluyente que cualquier teoría sobre el
modelo.

## §29 — Instrucciones recitadas, horarios inventados y la viñeta sola · 2026-08-16

Tres defectos que sacó la pasada completa de la batería, cerrados juntos.

**D9 · El bot recitaba sus instrucciones internas.** Dentalgreen le dijo al
cliente, palabra por palabra: *"No preguntes ciudad ni sector para iniciar el
agendamiento. Invita directamente a agendar en esa sede. Si el usuario pregunta
si hay otras sedes, explica que…"*. Es el bloque "Estrategia de sedes" que
produce el AI Brain, insertado en CONTEXTO GENERAL. Está escrito **en imperativo
y en segunda persona**, así que era indistinguible de un mensaje a enviar. La
regla genérica *"no menciones al usuario términos internos"* NO lo cubría: ahí no
aparece ningún término técnico, solo una orden. Ahora va precedido de
`INSTRUCCIÓN INTERNA (no la copies, no la resumas y no la menciones al usuario;
solo cámbiala por comportamiento)`.

**D5-bis · Citas seguía rechazando días válidos.** Con `CALENDARIO_OFICIAL` (§26)
puesto y el horario de la sede presente, el bot rechazó igualmente un **lunes** a
las 08:30 con horario *"Lunes a viernes 08:00-18:00"*. Le faltaba exactamente lo
que sí cerró el mismo fallo en reuniones (§28): decir que **lo que cae dentro del
horario es VÁLIDO**. Tener el dato no basta; hay que prohibir explícitamente
inventar restricciones. Añadida `REGLA DURA DEL HORARIO DE SEDE`.

**D10 · Una viñeta sola separada de su frase.** Muebles Valencia envió
*"…necesitamos estos datos iniciales:"* y *"• Nombre y Apellido"* como dos
mensajes. Se escapó a §25 porque aquel unificó el criterio para que una **tanda**
de viñetas viajara junta, y aquí la tanda es **una sola viñeta**: no había nada
que agrupar. Agrupar no bastaba — hacía falta decidir si el bloque se sostiene
solo. `pegarVinietasHuerfanas` pega al bloque anterior todo bloque que sea
enteramente viñetas y quepa en 120 caracteres; una lista larga sigue separada,
que es lo que §25 buscaba.

**Código muerto eliminado, y no era inocuo.** El compilador tenía una rama que
leía un horario semanal de la sede para emitir "Horario semanal confirmado". Esa
columna **no existe** en `bre.locations`: el `Array.isArray(undefined)` daba
false en silencio. El coste real no era el rendimiento sino la lectura — hacía
creer que las sedes tienen horario estructurado cuando lo único que hay es el
texto libre de `hours`, y eso desvió el diagnóstico de D5-bis. Un test impide que
vuelva.

**Resultado tras estos tres arreglos: la batería completa en verde — 25 casos,
96 turnos, 702 comprobaciones, 0 fallos.**

## §30 — Los errores que sí registraba n8n · 2026-08-17

Hasta aquí la batería probaba **comportamiento**. Faltaba mirar
`public.n8n_error_logs`, donde había 15 filas acumuladas. Dos defectos reales
salieron de ahí, y ninguna prueba conversacional los habría encontrado.

**D12 · `save data1` se rompía con cualquier comilla.**

    The value in the "JSON Body" field is not valid JSON
    Expected ',' or '}' after property value at position 412   ← el campo `producto`

Los 11 campos del cuerpo se interpolaban **crudos** dentro de una cadena JSON
(`"producto": "{{ …json.output.product }}"`), así que una comilla doble o un
salto de línea en CUALQUIER valor rompía el cuerpo entero y tiraba el nodo: no se
escribía ni un atributo en Chatwoot y saltaba alerta de soporte. No es un caso de
laboratorio — `nombre_completo` lo escribe el propio cliente, y `producto` llevó
hasta §23 la descripción en prosa que redacta el modelo.

Arreglo: `{{ JSON.stringify(valor ?? '') }}` **sin comillas alrededor**; la
expresión ya emite la cadena entrecomillada y escapada. Aplicado a los dos
workflows, 11 campos cada uno, conservando la forma plana de citas y la anidada
de reuniones (§22). El `?? ''` importa: sin él un valor nulo dejaría el texto
`"null"` en el atributo.

**D11 + D13 · La cita duplicada reventaba, y la rama de "ya existe" no llevaba a
ningún sitio.** 9 de los 15 errores eran
`duplicate key value violates unique constraint "scheduled_appointments_activa_unica"`.
Dos causas encadenadas:

- El gate `Does that appointment already exist?` sólo contaba ocupación por
  fecha+hora+sede. **No** miraba si ese contacto ya tenía ese hueco, que es justo
  lo que protege el índice. El duplicado pasaba el gate y reventaba en el insert.
- El IF `That appointment already exists?` tenía la rama "sí existe" **conectada
  a nada**: con el cupo lleno, la conversación se cortaba en silencio. Llevaba
  así desde siempre, invisible porque la batería afirmaba el número de filas, no
  que se hubiera respondido.

Arreglo: el gate añade `ya_tiene_cita` (réplica exacta de la clave del índice,
leída de `pg_indexes`) y la rama pasa a responder por Chatwoot, distinguiendo los
dos motivos — *"ya tenía registrada esa misma cita"* vs *"ese horario acaba de
completarse"*, que para el cliente no son lo mismo.

**Dos trampas del camino, las dos verificadas contra la base antes de desplegar:**

1. La clave del índice es `(bre_project_id, appointment_date, appointment_time,
   coalesce(contact_id, conversation_id))` — impide que la misma persona reserve
   **el mismo hueco** dos veces, **no** que tenga dos citas distintas. El primer
   borrador comprobaba lo segundo, que es otra cosa.
2. `scheduled_appointments.contact_id` es **text**, no bigint. Un `::bigint`
   habría fallado en producción y no en ningún gate local.

**Por qué `onError` en el insert no era la respuesta:** el bot ya le dijo al
cliente "su cita ha sido agendada" antes de llegar aquí — el extractor lee la
confirmación que el modelo acaba de emitir. Tragarse el error dejaría al cliente
creyendo que tiene una cita que no existe. Había que responderle.

**Nota sobre la batería:** ese error del índice ya estaba contemplado a propósito
en `cupos/misma-persona` vía `salvo` — la sesión anterior lo tomó como prueba de
que el índice funciona, y como tal está bien. Lo que no se veía es que el dato se
protegía mientras la conversación se rompía.

## §31 — El día que el síntoma apuntaba al código y el fallo estaba en los datos · 2026-08-17

Vale la pena dejar escrito el proceso, no sólo el resultado: **cuatro diagnósticos,
los tres primeros equivocados**, sobre el mismo síntoma
`duplicate key value violates unique constraint`.

**Intento 1.** El nodo nuevo `Answer cita duplicada` fallaba con `invalid syntax`.
Causa: anidé `{{ }}` dentro de `{{ }}`. Corregido… y el error siguió.

**Intento 2.** Verifiqué "una sola expresión" y di por bueno. Al volcar el nodo
**en vivo** apareció lo real: los `\n` se habían convertido en **saltos de línea
reales dentro del literal de cadena JS**, y un literal JS no puede abarcar varias
líneas. Se resolvió generando el salto con `String.fromCharCode(10)` DENTRO de la
expresión, que no depende de cuántas capas de escapado atraviese el texto — y
esta vez **ejecutando** la expresión con los dos valores posibles, no leyéndola.

**Intento 3.** La condición `ya_tiene_cita` comparaba
`coalesce(contact_id, conversation_id)` contra un `contact_id`. En el índice ese
`coalesce` es un respaldo DENTRO de la misma fila; usarlo para comparar ENTRE
filas cruza dos espacios de identificadores distintos. Una fila con
`contact_id = NULL, conversation_id = '1'` casaba contra el contacto 1. **Eso sí
bloqueaba reservas legítimas** y estuvo en producción unas horas. Corregido a
contacto contra contacto, verificado contra la base con las dos versiones en la
misma consulta (`version_rota_casaba = true`, `corregida_casa = false`).

**Intento 4 — la causa real, y no era código.** Una cita de una prueba MANUAL del
14 de agosto ("Luis gomez", conversación 1 de Hela Spa, 2026-08-20 10:00) ocupaba
exactamente el hueco y la identidad que pide `cupos/citas-limite`. El índice hacía
lo correcto. `limpiarProyecto` sólo borra las filas de la persona QA, así que ese
dato llevaba ahí desde el 14 sin que nadie lo viera.

**Lo que queda de valor pese al rodeo:**

- El arreglo del gate (contacto contra contacto) era necesario por sí solo.
- La migración `20260817060000` separa los espacios de ids en la clave del índice
  (`c:` contacto, `v:` conversación). No era la causa de ese día, pero la colisión
  entre un contacto 1 y una conversación 1 es probable, no teórica.
- El preflight avisa ahora de las citas ajenas a la batería que ocupan huecos
  futuros. Convierte una hora de diagnóstico en una línea leída.

**La regla:** cuando el síntoma es una violación de restricción, **mirar las filas
antes de tocar el código**. Un `duplicate key` describe el estado de los datos,
no la lógica que los escribió.

## §32 — Los datos del lead se guardaban solo si agendaba · 2026-08-17

**Síntoma que reportó el negocio:** leads sin nombre en el dashboard y, en
Seguimiento, un equipo llamando a gente de la que no sabía nada.

**Causa.** Nombre, correo y celular se escribían en el contacto de Chatwoot desde
un único sitio, `save data1`, que cuelga de la etiqueta **`CITA AGENDADA`**: es
decir, sólo cuando la cita ya estaba confirmada. **El lead que conversa y no
agenda —la mayoría— no dejaba sus datos en ninguna parte**, que es justo el que
más persecución humana necesita. Efecto secundario: en conversaciones largas el
nombre vivía sólo en los 30 mensajes que carga `BOT_LOAD_MEMORY`; al salirse de
esa ventana, el bot lo volvía a pedir.

**Arreglo** (`scripts/n8n_add_captura_temprana.mjs`, aplicado a **los dos**
workflows): dos nodos colgando de `SCORE UPDATE`, que hasta entonces era
terminal.

```
SCORE UPDATE → EXTRAER_DATOS_TEMPRANO → save lead data early
```

**Es ADITIVO: `save data1` no se toca.** Al confirmar sigue escribiéndolo todo y
su valor manda, porque viene de la plantilla de confirmación, que es la fuente
fiable. Esto sólo rellena huecos antes.

**Las dos guardas que lo hacen seguro**, y ninguna es opcional:

1. **Sólo se escribe un campo si está VACÍO.** Un dato equivocado en el contacto
   es peor que uno tardío: sale en el dashboard, en los correos y en la
   confirmación, y lo lee el cliente.
2. **Sólo se acepta lo inequívoco.** `me llamo`, `mi nombre es`, `(le) habla`.
   **`soy X` se rechaza a propósito**: "soy de Quito" daría "de Quito" como
   nombre. Se pierden capturas —una respuesta con el nombre a secas no se
   detecta— y se prefiere perderlas, porque ese caso lo sigue cubriendo
   `save data1` al confirmar.

`save lead data early` lleva `onError: continueRegularOutput`: un fallo
escribiendo un dato opcional no puede tumbar la conversación, porque el mensaje
al cliente ya salió antes de este punto. **Eso es también lo que hace el arreglo
frágil**: si alguien vuelve a colgar algo de `SCORE UPDATE` o desconecta el
extractor, la captura desaparece **sin ningún error**. De ahí la regla `§32` de
`verify:n8n`, que comprueba el encadenado, la guarda de "sólo huecos" y el
`onError` — probada en las dos direcciones (desconectando la cadena, quitando la
guarda y cambiando el `onError`, la regla se pone en rojo en los dos workflows).

**Cómo crecen los patrones.** `habla X` no estaba en la primera versión: lo cazó
la batería, cuando `memoria/conversacion-larga` falló en el turno 17 con "Buenas,
habla Mariana Solis" —el atributo quedaba vacío y a los 30 mensajes el bot volvía
a pedir el nombre—. Es como se presenta media Latinoamérica. Si aparece otra
forma común se añade **con su guarda y su test**; las existentes no se relajan.

**Probado en vivo en los dos objetivos** (2026-08-17). El código del extractor es
byte a byte el mismo en ambos workflows, pero eso no bastaba: lo que diverge
entre workflows no es el nodo, es lo que lo rodea —el troceador vive bajo el
mismo nombre con dos implementaciones distintas (§25) y
`EXTRACT_CONFIRMATION_TEMPLATE` emite plano en citas y anidado bajo `.output` en
reuniones (§23)—. Los dos casos de la batería, `memoria/captura-temprana`
(Coriesgos, citas) y `memoria/captura-temprana-reuniones` (Muebles Valencia,
reuniones), afirman lo mismo: los tres atributos escritos en Chatwoot **y cero
filas en `scheduled_appointments`**. Esa segunda mitad es la que da valor a la
primera: sin ella el caso pasaría igual con la captura temprana rota, porque
`save data1` habría escrito esos mismos tres campos al confirmar.

Unidad del extractor: `tests/features/capturaTemprana.test.mjs`.

## §33 — En reuniones se enviaba todo antes de comprobar el hueco · 2026-08-17

El 2026-08-17 se arregló en citas que la rama *"ese hueco ya está ocupado"* del
IF no llevaba a ningún sitio (§30). **Reuniones se quedó fuera del arreglo**, y
allí el mismo defecto era mucho peor, porque su orden es el contrario:

```
If6 → Create an event → Meeting Email → Send meeting link →
Business Meeting Email → Send business notification → send link meeting id →
appointment scheduled1 → label "CITA AGENDADA" → save data1 →
[recién aquí] Does that appointment already exist? → IF → [ocupado] ✗ nada
```

Es decir, cuando el hueco ya era de otra persona el cliente **recibía el enlace y
el correo de una reunión que no existía**, el negocio recibía su aviso, el evento
quedaba en el Calendar del negocio y el lead quedaba etiquetado como agendado. Y
después, silencio: la rama del IF no estaba conectada.

**Reproducido en vivo**, no deducido — `cupos/reuniones-hueco-de-otro`: el bot
dijo *"Su reunión ha sido registrada correctamente"*, se entregó el mensaje con
el enlace, y en `scheduled_appointments` había **cero filas**. Sin ningún error
en n8n.

Además su consulta no calculaba `ya_tiene_cita`, así que el duplicado del propio
solicitante no se detectaba: pasaba el control de aforo y reventaba contra el
índice único en el insert.

**El arreglo** (`scripts/n8n_fix_reuniones_gate_duplicado.mjs`) mueve el gate al
principio, detrás de `If6`, y conecta la rama ocupada a `Answer reunion
duplicada`:

```
If6 → Does that appointment already exist? → That appointment already exists?
         ├─[ocupado] → Answer reunion duplicada
         └─[libre]   → Create an event → … → create new appointment
```

Adelantar el gate no le quita ningún dato: sólo lee `$('Variables')` y
`$('EXTRACT_CONFIRMATION_TEMPLATE')`, los dos aguas arriba de `If6`.

**Lo que NO se tocó, y es la decisión importante.** Es tentador mover los correos
y el evento *detrás* del insert, como en citas, para que no pueda salir un correo
sin fila. **Sería un error**: `TRIAL_PERSIST_GATE` corta el insert en las cuentas
de prueba gratuita, así que colgarlos del insert dejaría a esos negocios sin
evento y sin correos — y la diferencia documentada del trial (SL-PMO-011) es no
persistir y no disparar CAPI, nada más. Que en reuniones vayan por delante **no
era un descuido, era lo que hacía que el trial funcionase**. Con el gate delante,
el único resto teórico es que dos conversaciones simultáneas pasen el control a
la vez; eso lo para el índice único, y es exactamente el mismo resto que tiene
citas.

**Tres trampas del recableado**, las tres reales:

1. `That appointment already exists?` tenía `combinator: "and"` con una sola
   condición. Al añadir `ya_tiene_cita` hay que pasarlo a **`or`**: con `and`, un
   hueco lleno de *otra* persona no dispararía la rama y acabaría en el insert.
2. El extractor de reuniones emite **anidado bajo `.output`** (§23). Copiar la
   expresión plana de citas deja las fechas vacías y el gate diría "libre"
   siempre.
3. **Hay CUATRO nodos cuyo nombre empieza por `retrieve values`** (`…1`, `…3`,
   `…4` y el bueno), y además el nombre lleva dos caracteres de ancho cero
   (U+200B) incrustados. Buscarlo por prefijo devuelve el primero del array, que
   alimenta el scoring y no el insert: el primer intento dejó la cadena cortada.
   Lo cazó la verificación del propio script, que revirtió sola desde el
   respaldo. Ahora se resuelve por su **papel** — es el único que entra a
   `TRIAL_PERSIST_GATE`—, no por su nombre.

## §34 — El negocio en prueba gratuita no recibía ningún correo · 2026-08-17

Los 4 nodos de correo de citas (§24) cuelgan de `create new appointment`, y
`TRIAL_PERSIST_GATE` corta el insert cuando la organización está en prueba
gratuita (§17). Consecuencia no buscada: **en trial no salía ningún correo de
confirmación**, ni al cliente ni al negocio — justo en el periodo en el que el
negocio está evaluando el producto y comprobando si funciona.

La diferencia documentada del trial es no persistir la cita y no disparar Meta
CAPI. Nada más. Reuniones ya lo cumplía por accidente, porque allí los correos
van por delante del insert (§33).

**Arreglo** (`scripts/n8n_fix_trial_appointment_emails.mjs`): la rama *false* de
`TRIAL_PERSIST_GATE`, hasta ahora vacía, se conecta a `Appointment Email`. La
rama de pago no se toca, así que en un negocio de pago el correo se sigue
enviando **después** de que la fila exista, que es la razón por la que §24 los
puso ahí. Es seguro porque `Appointment Email` y `Business Appointment Email`
sólo referencian `EXTRACT_CONFIRMATION_TEMPLATE` y `Variables` — verificado, no
leen nada del nodo del insert—, así que funcionan igual por los dos caminos.

### Por qué esto no se puede probar en vivo hoy (y qué comprobar cuando se pueda)

La verificación observada —agendar en un negocio en prueba gratuita y ver llegar
los dos correos— **está bloqueada por el propio esquema**, no por prudencia:

- `organization_trials` está **vacía** en toda la base: no hay ningún negocio en
  trial contra el que conversar.
- El trigger `organization_subscriptions_require_trial_conversion` prohíbe la
  combinación que haría falta: con una prueba no convertida presente, cualquier
  `update` sobre `organization_subscriptions` revienta con *"Una prueba no
  convertida no puede tener suscripción ni perfil fiscal"*. Poner a un negocio
  ya activo en trial no es cambiar un estado, es **borrarle la suscripción**.
- Y aunque se hiciera: `list_trial_cleanup_candidates` pone el reloj desde el
  `email_confirmed_at` del creador, así que un negocio creado hace meses queda
  con el plazo en el pasado, y el cron de purga corre **cada 15 minutos**
  llamando a `purge_organization_data` — la función que ya borró dos negocios en
  producción. `mark_trial_cleanup_pending` sí protegería si la fila llevara
  `activation_requested_at`, `trial_started_at` y un `payment_grace_ends_at`
  futuro, pero eso no salva el punto anterior.

**Lo que sí está verificado**, y es lo que hace que el riesgo residual sea bajo:
la rama *false* de `TRIAL_PERSIST_GATE` llega a `Appointment Email`, los cuatro
nodos de correo referencian **sólo** `Variables` y `EXTRACT_CONFIRMATION_TEMPLATE`
—ninguno lee nada del nodo del insert, comprobado uno por uno—, y la regla `§34`
de `verify:n8n` vigila que la rama no se desconecte. Lo único que queda sin
observar es el enrutado del IF, que es comportamiento del propio n8n.

**Punto de control, cuando un negocio real entre en trial** (cuesta cero, sólo
hay que acordarse): agendar una cita y comprobar las dos mitades a la vez —

1. `select * from public.scheduled_appointments where bre_project_id = …` → **0 filas**.
2. En la ejecución de n8n, `Send appointment confirmation` y
   `Send business appointment notification` devuelven `sent: true` con su
   `gmail.id`. Si el negocio no captura `email`, el primero devuelve
   `{sent:false, reason:'sin destinatario configurado'}` y eso también es
   correcto (§24).

Si (1) da 0 filas y (2) da `sent:false` en los dos, la rama está rota.

## §35 — La llamada al modelo no reintentaba · 2026-08-17

`BOT_OPENAI_CHAT` no tenía reintento. Cuando OpenAI devuelve un 5xx con una
página HTML en lugar de JSON, el nodo muere con *"Response body is not valid
JSON"*, **el cliente se queda sin respuesta** y salta una alerta de soporte.
Ocurrió en producción (ejecución 11382 de citas, 2026-08-17).

Es la única llamada del flujo cuyo fallo nota el cliente de inmediato: todo lo
demás (CAPI, correos, atributos) puede degradar sin que se entere.

`retryOnFail: true`, 3 intentos, 2 s entre ellos
(`scripts/n8n_add_openai_retry.mjs`). **`onError: continueRegularOutput` se
rechazó**: dejaría pasar un item vacío y el bot contestaría con la nada, que es
peor que no contestar — el cliente ve un mensaje en blanco y cree que le han
respondido. Mismo criterio con el que se rechazó para `CAPI meta` (§20). Aquí
hace falta volver a intentarlo, no seguir adelante.

## §36 — La confirmación de reuniones dependía de una línea decorativa · 2026-08-17

`EXTRACT_CONFIRMATION_TEMPLATE` decidía `has_confirmation_block` exigiendo **tres
marcas a la vez**: el ancla (*"su reunión ha sido registrada correctamente"*),
`"google meet"` y `"invitación enviada a"`. El comentario del propio nodo
justificaba el AND así: *"las tres señales son texto fijo de la plantilla, así
que exigirlas juntas es robusto"*.

**En producción no lo son.** Ejecución 11742, Muebles Valencia: el modelo emitió
la confirmación entera **sin la línea `Plataforma: Google Meet`**. Con eso
`has_confirmation_block` quedó en `false`, `If6` en falso y el flujo se detuvo
ahí mismo — sin evento de Calendar, sin correos, sin fila y **sin error**. El
cliente acababa de leer que su reunión estaba confirmada.

Es **intermitente**, que es lo que lo hace peligroso: depende de lo que decida
escribir el modelo en ese turno, así que pasa la mayoría de las veces. Se
comprobó primero lo que manda la regla — **contar el dato dentro del
`compiled_prompt`**—: los dos negocios de reuniones llevan la línea en su
plantilla publicada, exactamente una vez. El prompt estaba bien; lo que falla es
depender de que el modelo lo copie entero.

**Arreglo:** ancla **y al menos una** de las otras dos marcas
(`scripts/n8n_fix_deteccion_confirmacion.mjs`, con el bloque exportado y
ejecutado por `tests/features/deteccionConfirmacionReuniones.test.mjs`, cuyas
transcripciones son las reales de esas ejecuciones).

Dos cosas que se descartaron, y por qué:

- **Endurecer el prompt** ("acuérdate de poner la línea de la plataforma") es la
  lección de D7 otra vez: una instrucción enterrada en un prompt de 50k pierde
  contra lo que el modelo decide escribir. Se arregla el lado que sí
  controlamos, la detección.
- **Dejar el ancla sola** no vale: es una frase, y se puede hablar *de* la
  confirmación sin estar confirmando. La segunda marca cierra esa puerta, y hay
  dos tests dedicados a ese falso positivo.

**Citas se deja como está, a propósito.** Su segunda marca es la línea
`le esperamos el … a las … en …`, que **sí lleva los datos** que hay que
extraer: sin ella no habría fecha, hora ni sede que sacar, así que exigirla no
es decorativo. Aflojarla sin evidencia sólo añadiría falsos positivos.

## §37 — Una viñeta sin valor, y el prompt ya lo prohibía · 2026-08-18

La batería lo cazó en `reuniones/camino-feliz-con-arbol`: Ciudaris emitió

```
• Ciudad: Quito
• Producto de interés: Proyecto Vista Alameda - Surco
• Número celular:
```

en un negocio donde el teléfono **es campo activo** y el cliente nunca lo dio.
El compilador ya emite la regla, y es explícita: *"nunca escribas '• Campo:'
seguido de nada, de un espacio vacío o de un placeholder sin resolver"*. El
modelo la incumplió igual.

**Por qué no se había visto.** El camino de la confirmación de reuniones limpia
las líneas internas antes de entregar (§25), así que esa viñeta **no llegó al
cliente**. Pero esa limpieza es de *ese* camino: en cualquier otra plantilla —una
bienvenida con datos, un resumen a media conversación— habría llegado tal cual.
La batería lo vio porque la invariante mira la salida cruda del modelo, no lo
entregado.

**Arreglo:** filtro determinista en el troceador
(`scripts/n8n_fix_vinietas_sin_valor.mjs`), encadenado donde el texto se parte en
líneas, así que vale para **todas** las plantillas y en los dos objetivos. Es la
regla de esta ronda aplicada tal cual: **no basta con pedírselo al modelo, hay
que quitárselo** — endurecer una regla que ya existe y ya es explícita no habría
cambiado nada.

Tres detalles que importan:

- **Sin dos puntos no se toca.** `• Nombre y Apellido` o `• Hela Spa Polanco` son
  elementos de lista, no campos; filtrarlos dejaría al cliente sin saber qué le
  están pidiendo. Hay dos tests dedicados a eso.
- **Los placeholders cuentan como vacío**: `N/A`, `null`, `no registrado`, `-`.
- **El filtro no lleva ni una barra invertida, a propósito.** La primera versión
  usaba `/^\s*[•\-]\s+/` y el patrón llegó al fichero como `/^s*[•-]s+/` — las
  barras se degradaron por el camino y el filtro dejó de reconocer viñetas, sin
  que nada avisara. Lo cazó el test; si se hubiera aplicado a ciegas, la regla de
  `verify:n8n` habría dado verde sobre un filtro que no filtraba nada.

Vigilado por la regla `§37` de `verify:n8n` (ambos flujos) y por
`tests/features/vinietaSinValor.test.mjs` (5 tests, vistos fallar con el filtro
roto a propósito).

## §38 — El cliente ahora entra como invitado, y el último inicio válido · 2026-08-18

Dos cambios pedidos por el negocio tras verificar reuniones reales a mano.

### El evento no llegaba al calendario del cliente

`Create an event` creaba el evento con `attendees` vacío: quedaba en el Calendar
**del negocio** y al cliente le llegaba sólo el enlace de Meet **por correo**.
Comprobado en vivo (evento `6unafsdk3s6aaj4e361jrf764k`, `attendees: null`): el
correo llegaba, el evento no.

Ahora se añade `attendees: [{ email, displayName }]` con el correo del
solicitante, y **`sendUpdates=all`** en la URL — sin ese parámetro Google añade
al invitado pero no le avisa, y el evento puede no aparecerle.

Consecuencias aceptadas: el cliente recibe **dos** avisos (el correo del bot y la
invitación de Google) y puede rechazar el evento desde su calendario; eso **no**
cancela la fila de `scheduled_appointments`, que la manda el bot.

**La guarda del correo no lleva ni una barra invertida, y ese es el punto.** La
primera versión validaba con `/^[^@\s]+@[^@\s]+\.[^@\s]+$/` y llegó al nodo como
`/^[^@s]+@[^@s]+.[^@s]+$/`: las barras se degradaron por el camino, la clase
pasó a excluir **la letra "s"**, y `justingomezcoello@gmail.com` dejó de casar.
Resultado: el evento se creaba sin invitado **y la verificación del script daba
verde**, porque sólo comprobaba que la línea existiera. Segunda vez que ocurre lo
mismo (§37). Ahora se valida con `indexOf`, la regla `§38` comprueba
explícitamente que el patrón degradado **no** esté, y hay tests con ese correo
exacto — el que lleva una ese.

### El último inicio válido de cada día

Con el rango "08:00 a 18:00" a secas, el bot ofrecía **las 18:00 como hora de
comienzo**: una reunión de 30 minutos que empieza al cierre termina a las 18:30,
fuera de horario. Medido en vivo, entre las alternativas que propuso a un cliente
en Quito.

`buildAgendaHoursBlock` emite ahora el dato **ya calculado** por día —
`- lunes: 08:00 a 18:00 (último inicio 17:30)` — más la regla de que la reunión
debe terminar dentro del rango. Es la misma lección que §26 con el día de la
semana: darle el número hecho en vez de pedirle que reste.

Se calcula con `duration_minutes` real, no con 30 fijos.
`tests/features/meetingPromptCompilation.test.mjs` **ejecuta** el compilador en
vez de buscar cadenas en el fuente. De paso se arregló un test vecino que cortaba
el fuente a 1400 caracteres fijos y se puso en rojo en cuanto la función creció.

**Requiere desplegar `onboarding-bre-api` y republicar** (`republicar-prompts.mjs
--apply`). Al republicar cambiaron sólo test4 y test5, los dos de reuniones, que
es la precisión esperada.

### Verificado en vivo

- Quito 09:00 → Madrid 16:00, reunión creada, evento con invitado
  (`responseStatus: needsAction`), correo al cliente y al negocio.
- Quito 15:00 → Madrid 22:00: rechazada, con el motivo explicado en las dos
  horas y alternativas ofrecidas en la hora del cliente. Cero filas.

## §39 — Las capturas del árbol se guardaban a medias, y citas nunca canonicalizó · 2026-08-24

**Dos cosas a la vez, porque comparten los mismos tres nodos.**

### Lo que se persistía y lo que no

El árbol de preguntas filtro podía capturar **cinco** variables, pero sólo
`producto_interes` llegaba a algún sitio. `necesidad_principal`,
`volumen_o_frecuencia` y `rango_inversion` se configuraban en el editor, viajaban
al prompt y se evaporaban: el negocio creía haber guardado algo que no existía en
ninguna parte, y nada fallaba.

La cadena completa ahora es, en **los dos** workflows:

1. `EXTRACT_CONFIRMATION_TEMPLATE` lee las tres etiquetas nuevas
   (`Necesidad principal`, `Volumen o frecuencia`, `Presupuesto estimado`).
2. `save data1` escribe los tres atributos de contacto de Chatwoot.
3. `create new appointment` guarda todo junto en `metadata.qualifying`.

Las etiquetas salen de `QUALIFYING_PERSISTED_CAPTURES`
(`_shared/qualifying-tree.ts`), que es la fuente única. Si el compilador y el
extractor se separan, el modelo escribe la línea, n8n busca otra etiqueta y el
dato se pierde **sin error**: lo cubre
`tests/features/qualifyingCapturesParity.test.mjs` y la regla §39 de `verify:n8n`.

`lead_clasificacion` queda deliberadamente fuera: la única vía de persistencia es
un mensaje que **lee el cliente**, y esa variable es el fit comercial A/B/C que el
prompt marca "No mostrar al usuario".

### El extractor tiene DOS capas, y esa fue la trampa

Una función interna (`extractAppointmentConfirmationData` /
`extractMeetingConfirmationData`) arma un objeto, y una capa externa lo lee y
construye el retorno final. **Insertar las capturas sólo en la interna compila
igual y revienta en producción con un `ReferenceError`.** El primer intento hizo
exactamente eso y los asserts lo dieron por bueno, porque comprobaban que las
anclas existieran, no que los nombres estuvieran en ámbito.

Por eso el script parchea las dos capas y, antes del PUT, comprueba que **cada
campo del retorno externo esté declarado en esa misma capa** y que el resultado
compile. Las anclas no se comparten entre workflows: la indentación y los nombres
difieren (`      product,` en citas, `  product: producto_interes,` en reuniones).

### `metadata` es jsonb: objeto, nunca string

Comprobado contra PostgREST real, no supuesto:

| Lo que se manda | Lo que se guarda |
|---|---|
| string `'{"qualifying":…}'` | `"{\"qualifying\":…}"` — un **string entrecomillado**. `metadata->'qualifying'` devuelve NULL. |
| objeto | `{"qualifying": {…}}` — bien. |

Ninguna de las dos rompe el insert, así que esto no puede dejar a un negocio sin
cita, pero la primera degrada en silencio. Por eso el objeto se arma **en el nodo
Code** (`qualifying_metadata`) y la expresión del nodo Supabase sólo lo
referencia. Envolverlo en `JSON.stringify` lo rompe sin que falle nada: hay una
regla de `verify:n8n` para eso.

### Y citas nunca canonicalizó el producto (§23 portado)

Reuniones normaliza `producto` contra los valores canónicos de
`bre.qualifying_options` desde el §23. **Citas no lo hacía**: leía la etiqueta con
`cleanGeneric` y guardaba lo que saliera. Verificado sobre los workflows vivos —
`producto_valores` no estaba ni en `Resolve Business`, ni en `Variables`, ni en el
extractor.

Solía salir bien porque la instrucción del prompt es fuerte ("copiado tal cual"),
pero **la lección del §23 es justo que la instrucción no sustituye a normalizar al
leer**, y con tres variables más entrando por el mismo camino la probabilidad de
que algo entre como prosa sube.

Medido fuera de n8n con el extractor ya parcheado: el bot escribió
`seguro de vehiculo todo riesgo` (minúsculas, sin tildes) y el canonicalizador
devolvió `Seguro de Vehículo Todo Riesgo`, el nombre exacto de la ficha del
catálogo. Sin esto, esa fila no casa con ninguna ficha.

Se reutilizan el SQL (`COLUMNA_SQL`) y los helpers (`HELPERS_JS`) exportados por
`scripts/n8n_fix_reuniones_producto_canonico.mjs` para que las dos ramas no
puedan divergir.

### Límite conocido: sólo se guarda si el lead AGENDA

El único punto que n8n parsea es la confirmación, así que un lead que responde el
árbol y se cae antes de agendar **no deja rastro** — incluido `producto_interes`,
que ya funcionaba así. Se evaluó enganchar `EXTRAER_DATOS_TEMPRANO`, que sí corre
en cada turno, y **no sirve**: trabaja con regex sobre el mensaje crudo, y una
respuesta como «2» no se puede resolver al valor canónico sin saber qué pregunta
estaba activa. La alternativa (nota privada por turno) queda pendiente.

### Script

`scripts/n8n_persist_qualifying_captures.mjs` (`--dry-run` / `--apply`), mismo
patrón de siempre: backup previo a `scripts/.n8n_backups/`, asserts que abortan
antes del PUT, cuerpo limitado a `{name, nodes, connections, settings}` y
verificación posterior de conteo, `active`, `binaryMode` y `errorWorkflow`.

### Después, el mismo día: se retiró `catalog_item_id`

Al terminar lo de arriba se revisó si `bre.qualifying_options.catalog_item_id`
(pensada para vincular una opción con una ficha del catálogo por id) era
necesaria. Verificado: **0 de 11 filas en producción**, 11 días después de
creada — ninguna UI la escribió nunca; el editor sólo ofrece texto libre con
`<datalist>` de sugerencia. Es la misma clase de landmine que este repo ya
documenta pisar varias veces: un campo con lectura/escritura completa que
parece vivo, pero que nadie llena.

Se decidió quitarla en vez de terminarla — el riesgo que mitigaba (desalineación
si el negocio renombra una ficha del catálogo) ya tiene un fallback seguro sin
ella (cae al literal, no corrompe).

**Verificación antes de tocar nada**: `producto_valores` en `Resolve Business`
hacía `left join bre.catalog_items on ci.id = qo.catalog_item_id`. Como esa
columna siempre era null, se comparó fila a fila en los 6 proyectos reales el
resultado CON y SIN el join — idéntico en los seis. La simplificación es
behavior-preserving, no una apuesta.

**Orden crítico, al revés del habitual**: para *añadir* algo a n8n se cambia
primero el compilador/dominio y se toca n8n al final. Para *quitar* una columna
que una consulta SQL en vivo referencia, el orden se invierte: **n8n primero**
(`scripts/n8n_drop_qualifying_catalog_link.mjs`, deja de referenciar la
columna), **migración después** (`20260824130000`, la dropea). Al revés,
`Resolve Business` habría fallado en cada mensaje, en los dos workflows, hasta
que alguien lo notara y corrigiera — el nodo más caliente de todo el sistema.

La migración también actualiza `bre.assert_qualifying_option_tenant()` (el
trigger de aristas entre inquilinos), porque referenciaba `new.catalog_item_id`
— si se hubiera dropeado la columna sin tocar la función primero, cualquier
insert/update sobre `qualifying_options` habría fallado con
`record "new" has no field "catalog_item_id"`.

## §40 — El producto se detecta en cada turno, no solo al confirmar · 2026-08-25

**Por qué hizo falta.** El lead se reparte a su asesor cuando entra en
`seguimiento_humano`, mucho antes de confirmar una cita. Pero `producto` solo se
escribía al confirmar (§39), así que en el momento del reparto estaba vacío
**siempre** y todos los leads caían en la bandeja del admin: el reparto por
producto existía sobre el papel y no repartía nada.

### Lo que ya estaba y no se usaba

`producto_valores` —los valores canónicos del negocio— **ya viajaba a
`Variables` en cada mensaje entrante**, en los dos workflows. Se calculaba por
turno y se leía una sola vez, al final. Y `EXTRAER_DATOS_TEMPRANO` ya corre en
cada turno con la guarda de "solo rellena huecos". Juntar las dos cosas no añade
ni una llamada.

### Los tres cambios

1. **`Resolve Business`**: `producto_valores` pasa a unir los `capture_value` del
   árbol **y los nombres de las fichas activas del catálogo**. Antes solo leía el
   árbol, así que un negocio con catálogo pero sin preguntas filtro no tenía nada
   contra lo que emparejar y su producto no se detectaba nunca. Con la unión, los
   cuatro escenarios de configuración quedan cubiertos por el mismo mecanismo.
2. **`EXTRAER_DATOS_TEMPRANO`**: empareja el mensaje crudo del usuario contra esa
   lista, con el mismo `fold` (sin tildes, sin mayúsculas) que usa
   `canonicalizeProducto` y que el dominio en
   `src/domain/products/assignableProducts.ts`. Los tres tienen que coincidir: si
   el bot empareja distinto que la app, el lead queda asignado a un producto que
   la cola no sabe filtrar, sin ningún error.
3. **`EXTRACT_CONFIRMATION_TEMPLATE`**: emite `producto || el actual del
   contacto`.

### El punto 3 no es cosmético

`save data1` escribe `producto` con `?? ''` **de forma incondicional**. En cuanto
se detecta temprano, una confirmación que no traiga producto lo **borraría**, y
el lead perdería a su asesor justo al agendar. Es la misma clase de trampa que
§39 documentó al revés.

### Lo que NO resuelve, a propósito

Una respuesta «2» a secas no se mapea: sin saber qué pregunta del árbol estaba
activa, un número no significa nada. Se acepta perder ese subconjunto, igual que
`extraerNombre` acepta perder «Juan» a secas. Cuando el lead confirme, la
plantilla lo recupera.

Y si el mensaje menciona **dos** productos, se deja vacío. Adivinar cuál quiere
el cliente es peor que no saberlo.

### Verificado ejecutando el código vivo

Con la lista real de Coriesgos, contra el `jsCode` descargado de producción:

| Mensaje | Atributo actual | Resultado |
|---|---|---|
| «quiero cotizar el seguro de vehiculo todo riesgo» | vacío | `Seguro de Vehículo Todo Riesgo` |
| «busco un plan de salud prepagada» | vacío | `Plan de Salud Prepagada` |
| «hola, buenas» | vacío | no escribe nada (no gasta llamada) |
| «quiero el seguro de vehiculo…» | `Plan de Salud Prepagada` | no escribe nada (no pisa) |

Reglas §40 en `verify:n8n`. Script:
`scripts/n8n_detectar_producto_temprano.mjs` (`--dry-run` / `--apply`), con
backup previo, asserts que abortan antes del PUT y verificación posterior de
conteo, `active`, `binaryMode` y `errorWorkflow`.

## §41 — `interesado` también en dudas y como red de seguridad al confirmar · 2026-08-25

`DEFINICION_OPERATIVA_SQL_v1.0.md` (que reemplaza a
`PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`, ver `docs/ajustes/`) pide que
`PLANTILLA_CLIENTE_TIENE_DUDAS` (el usuario pidió hablar con un asesor —
intención comercial explícita por definición) también deje aplicada la etiqueta
`interesado`, y que la confirmación de cita/reunión lo garantice como red de
seguridad, por si ningún turno anterior la aplicó.

### Por qué esto no vive en `PIPELINE_STAGE_MATCHER`

`buildMatcherCode()`/`bre-matcher.ts` solo pueden devolver **una** etapa
(`pipeline_stage`) por turno — no hay forma de que el clasificador diga
"tiene_dudas Y también interesado". El ajuste tenía que ir donde de verdad se
decide qué se escribe en Chatwoot.

### Hallazgo verificado en vivo antes de tocar nada (GET-only, 2026-08-25)

Ningún nodo que escribe etiquetas en Chatwoot lee las etiquetas actuales antes
de escribir — cada `POST .../labels` manda un array que **reemplaza** el set
completo. Confirmado en los dos workflows (149/160 nodos): `label lead`
(alimentado por el matcher vía `thank you template?`), `label "Cita
Agendada"1` y `label "CITA AGENDADA"` (dos ramas de confirmación distintas,
ninguna pasa por el matcher) son los tres nodos relevantes. Esto significa que
NO hace falta un mecanismo general de lectura-fusión: basta con que la MISMA
escritura incluya dos etiquetas en vez de una.

### Cambios exactos

- **`label lead`** (citas y reuniones): pasó de un body con
  `"labels": ["{{ $json.pipeline_stage }}"]` a un IIFE (mismo patrón ya usado
  en `phoneConfirmationLine`, `onboarding-bre-api/index.ts`) que agrega
  `'interesado'` cuando `pipeline_stage === 'tiene_dudas'`:
  ```js
  ={{ (function () {
    var stage = $json.pipeline_stage;
    var labels = stage === 'tiene_dudas' ? [stage, 'interesado'] : [stage];
    return JSON.stringify({ labels: labels });
  })() }}
  ```
- **`label "Cita Agendada"1`** y **`label "CITA AGENDADA"`** (citas y
  reuniones, 4 nodos): cambio estático, `["cita_agendada"]` →
  `["cita_agendada", "interesado"]`.

### Lo que NO cambió

Ningún nodo nuevo, ninguna conexión nueva — es edición de contenido de nodos
existentes. `pipeline_stage` sigue siendo una sola etapa por turno;
`bre-matcher.ts` y `buildMatcherCode()` no se tocaron para este cambio. El
resto de escrituras de etiquetas (`desinteresado`, `solicita_informacion` en
reuniones) queda igual — el pedido era específicamente para `tiene_dudas` y la
confirmación, no un rediseño general del mecanismo de etiquetado.

Reglas `§41` en `verify:n8n`. Script:
`scripts/n8n_add_interesado_safety_net.mjs` (`--dry-run` / `--apply`), con
backup previo, asserts que abortan antes del PUT si el contenido del nodo no
es exactamente el esperado, y verificación posterior de conteo de nodos
(sin cambio — no se agregan nodos), `active`, `binaryMode` y `errorWorkflow`.

## §42 — Auditoría de clasificación SQL y estado de agendamiento · 2026-08-25

`DEFINICION_OPERATIVA_SQL_v1.0.md` §5/§8 pide poder explicar y reconstruir
cada clasificación SQL (qué la disparó, con qué razón, en qué versión de
regla) y llevar `appointment_status` como campo independiente de `sql_status`.
Nada de esto existía — ni en Postgres ni en n8n.

### Tabla nueva (Postgres, no n8n)

`supabase/migrations/20260825120000_lead_sql_audit_trail.sql`:
`public.lead_sql_classifications` y `public.lead_appointment_status_events`,
ambas insert-only. `organization_id` se resuelve por trigger
(`resolve_organization_id_from_bre_project`) desde `bre_project_id`, porque
n8n solo tiene `project_id` disponible en el nodo `Variables` — nunca
`organization_id` directamente.

### Nodos nuevos en n8n (4 por workflow, todos fan-out puro — cero conexiones existentes tocadas)

- **`sql classification gate`** (IF nuevo): `pipeline_stage === 'interesado'`
  O `matched_template === 'PLANTILLA_NO_APLICA'` (proxy de descalificación —
  el matcher no distingue "descalificado por el árbol" de "consulta fuera de
  alcance", ambos usan esa plantilla). Alimentado en paralelo desde `thank you
  template?` (misma rama falsa que ya alimenta `label lead`).
- **`log sql classification`** (Postgres INSERT): un evento en
  `lead_sql_classifications` por cada turno que pasó la compuerta.
- **`log appointment status`** (Postgres INSERT, status `'scheduled'`):
  alimentado en paralelo desde LAS DOS ramas de confirmación (`appointment
  scheduled` y `appointment scheduled1`), sin tocar sus conexiones hacia
  `label "Cita Agendada"1`/`label "CITA AGENDADA"`.
- **`log appointment status cancelled`** (Postgres INSERT, status
  `'cancelled'`): alimentado en paralelo desde `delete quote` — el nodo real
  de cancelación (`UPDATE public.scheduled_appointments SET status =
  'cancelled' WHERE id = ...`), verificado en vivo con el mismo nombre y la
  misma query en citas y reuniones. Este era el pendiente explícito que
  `n8n_add_sql_audit_log.mjs` había dejado fuera por no tener el nodo
  identificado con certeza al momento de escribir ese script.

### Alcance reducido a propósito

`appointment_status` cubre `not_started` (default, sin fila) / `scheduled` /
`cancelled` — los tres únicos con un punto de disparo verificado en el
workflow. `proposed`, `pending_data`, `completed` y `no_show` quedan fuera: no
existe en el producto ningún mecanismo que sepa detectarlos hoy (en
particular, `no_show`/`completed` necesitarían saber si el cliente
efectivamente llegó a la cita). `sql_reason`/el resultado de cada filtro se
reducen a `trigger_template` (la plantilla que disparó la decisión) — el
matcher no tiene acceso estructurado al resultado de cada pregunta del árbol
de calificación.

**`trigger_message_id` — cerrado el mismo día.** Se agregó `chatwoot_message_id`
al nodo `Variables` (`body.conversation.messages[0].id`, el mismo path de
campo que ya usa `chatwoot-label-webhook/index.ts` para identificar un mensaje
de Chatwoot desde su propio webhook) y `log sql classification` pasa a
insertarlo. Script: `scripts/n8n_add_sql_classification_message_id.mjs`.

Reglas `§42` en `verify:n8n`. Scripts: `scripts/n8n_add_sql_audit_log.mjs`
(compuerta + `log sql classification` + `log appointment status`),
`scripts/n8n_add_appointment_cancelled_log.mjs` (`log appointment status
cancelled`) y `scripts/n8n_add_sql_classification_message_id.mjs`
(`trigger_message_id`), todos `--dry-run`/`--apply`, mismo patrón de backup +
asserts + verificación posterior que el resto de scripts de esta serie.

## §43 — `appointment_status` completo: `proposed` y `pending_data` · 2026-08-25

`DEFINICION_OPERATIVA_SQL_v1.0.md` §5 define 7 estados de cita. §42 ya cubrió
`not_started`/`scheduled`/`cancelled`. Este cierre agrega los dos que sí tienen
una señal automática confiable en el flujo — `proposed` (el usuario ya
propuso o compartió fecha/hora) y `pending_data` (el usuario ya está
entregando los datos para agendar) — reusando el MISMO punto de enganche que
`sql classification gate` (§42): `thank you template?`, rama falsa, que ya
expone `matched_template`/`pipeline_stage` por turno sin nodo previo.

Nodos nuevos (2 por workflow, fan-out puro): **`appointment progress gate`**
(IF; true cuando `matched_template` es una de 12 plantillas — 8 de "fecha/hora
propuesta" + 4 de "datos entregándose", lista combinada de citas y reuniones,
inofensiva de compartir porque una plantilla de un objetivo nunca aparece en
el catálogo del otro) → **`log appointment progress`** (Postgres INSERT en
`lead_appointment_status_events`, con el status resuelto por `CASE` dentro de
la misma query según qué plantilla disparó — sin necesidad de un Switch).

`completed`/`no_show` **no** tienen aquí ninguna señal automática — no existe
en el producto forma de saber si el cliente llegó a la cita. Se marcan a mano
por el asesor desde el dashboard (Seguimiento), documentado aparte con la
migración `20260825140000_appointment_status_full_states.sql` (agrega los 4
estados restantes al CHECK + columna `created_by`) y el feature de frontend
correspondiente.

Regla `§43` en `verify:n8n`. Script: `scripts/n8n_add_appointment_progress_log.mjs`.

## §44 — eventos granulares por pregunta del árbol de calificación · 2026-08-25

`DEFINICION_OPERATIVA_SQL_v1.0.md` §8 pide auditar qué pregunta filtró o
descalificó a un lead, no solo la plantilla final (`trigger_template` en
`lead_sql_classifications`, §42). **Alcance real, no el ideal — decisión de
ingeniería explícita**: el árbol de preguntas filtro vive ENTERO dentro del
razonamiento del modelo (el prompt numera P1..Pn pero nada en n8n rastrea qué
nodo está activo turno a turno). Saber "qué pregunta cualquiera del árbol de
un negocio se está respondiendo" exigiría tocar `Resolve Business` — el nodo
más crítico del sistema, corre en CADA mensaje de CADA negocio — para
exponer el catálogo de opciones de cada pregunta, sin poder verificarlo con
la batería conversacional real en esta sesión. Se descarta por
riesgo/beneficio.

Lo que sí es determinístico y ya está probado en producción: las 4 variables
"wired" de `QUALIFYING_PERSISTED_CAPTURES`
(`producto_interes`/`necesidad_principal`/`volumen_o_frecuencia`/`rango_inversion`)
ya las extrae `EXTRACT_CONFIRMATION_TEMPLATE` en cada confirmación exitosa
(§39) y `save data1` ya las escribe en el contacto de Chatwoot — sin dejar
ningún rastro de auditoría por variable hasta ahora.

Nodo nuevo (1 por workflow, fan-out puro): **`log qualifying answers`**
(Postgres INSERT en `public.lead_qualifying_answers`, nueva tabla — migración
`20260825160000_lead_qualifying_answers.sql`), alimentado desde el MISMO
punto que ya alimenta `save data1` (`label "CITA AGENDADA"`, rama 0) — no
toca `Resolve Business` ni `EXTRACT_CONFIRMATION_TEMPLATE`, no cambia ninguna
conexión existente. Un único `INSERT ... SELECT ... FROM (VALUES ...)` con
`WHERE coalesce(v.captured_value, '') <> ''` inserta entre 0 y 4 filas por
confirmación, según qué variables llegaron con valor. Lee los mismos campos
que `save data1` ya lee: citas vía `.first().json.<campo>`, reuniones vía
`.item.json.output.<campo>` (misma diferencia de forma ya documentada en
§39/§23).

**Limitación heredada, no un olvido**: solo se registra si el lead llega a
CONFIRMAR — quien responde el árbol y abandona antes no deja rastro aquí
tampoco, igual que ya le pasa a `producto_interes` hoy ("Límite conocido" en
`CLAUDE.md`).

Nodos tras este cambio: **citas 156, reuniones 167**. Regla `§44` en
`verify:n8n`. Script: `scripts/n8n_add_qualifying_answers_log.mjs`.

## §45 — Los 5 nodos de auditoría de §42-§44 nunca escribieron una fila · 2026-08-25

Probando el reparto por producto (§40) contra Test 3 aparecieron 2 ejecuciones
fallidas en `Technical Support Simplia Leads` (`.../executions/22499` y
`22503`). Antes de tocar nada se comprobó el alcance real por SQL: las tres
tablas de §42-§44 (`lead_sql_classifications`, `lead_qualifying_answers`,
`lead_appointment_status_events`) estaban en **0 filas cada una**, en los dos
workflows, para todos los negocios — no eran las dos ejecuciones puntuales
reportadas, los 5 nodos fallaban siempre desde que existen.

**Causa**: los 5 nodos (`log sql classification`, `log appointment status`,
`log appointment status cancelled`, `log appointment progress`,
`log qualifying answers`) escribían `queryReplacement` como una lista de
`{{ }}` sueltos incrustados en texto literal:

```
=[
  "{{ $('Variables').first().json.project_id }}",
  "{{ $('Variables').first().json.conversation_id }}"
]
```

Ese patrón concatena texto — cada `{{ }}` se resuelve y se pega al texto de
alrededor —, así que el resultado es un STRING que solo parece un array JSON,
no un array real. El nodo Postgres termina enviando menos parámetros de los
que la consulta necesita: `there is no parameter $N`.

**El patrón correcto ya existía en el mismo workflow**: `RAG_SEARCH` resuelve
exactamente este problema para un embedding de 1536 números con un solo
`{{ }}` envolviendo un array literal de JS real, sin comillas ni `{{ }}` por
elemento:

```
={{ [ $('Variables').first().json.project_id, JSON.stringify($json.data[0].embedding) ] }}
```

**Fix**: `scripts/n8n_fix_lead_logging_queryreplacement.mjs` reescribe los 5
nodos, en los dos workflows, a esa misma forma de array único. Aplicado y
verificado (conteo de nodos, `active`, `binaryMode` y `errorWorkflow`
preservados) y **confirmado con una conversación real** (Test 3, Maria Lopez,
Seguro de Vehículo Todo Riesgo): las tres tablas recibieron sus filas
correctamente tras el fix. Detalle completo y capturas del reparto en
`docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md`.

Nodos sin cambio (el fix solo reescribe una expresión, no la topología):
**citas 156, reuniones 167**.

## §46 — Pregunta bloqueante + respuesta ajena: 3 refuerzos de prompt sin mejora medible · 2026-08-25

Ver detalle técnico completo en `docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md`
§10 y `docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md` §3.7-3.8.

Resumen: una pregunta BLOQUEANTE del árbol de preguntas filtro, ante una
respuesta que no coincide con ninguna opción, debía reformular y repetir la
lista (insistiendo hasta dos veces antes de usar `PLANTILLA_NO_APLICA`) —
pero a veces el modelo se despedía con `PLANTILLA_NO_APLICA` en el PRIMER
intento. Se probaron 3 refuerzos de texto sucesivos en el prompt compilado
(`onboarding-bre-api/index.ts` + `src/domain/bre/qualifyingTree.ts`/espejo
`_shared/`), cada uno desplegado, regenerado (v68→v70 en
`bre.prompt_versions`), publicado de verdad y medido con conversaciones
reales nuevas: **~20-33% de acierto, sin mejora estadísticamente clara entre
la v68 y la v70**. Se dejaron los 3 refuerzos (no son dañinos) pero el
arreglo real necesitaría una guarda determinística con estado explícito de
"qué pregunta está pendiente" por conversación — un cambio de arquitectura,
no de texto, evaluado y **no implementado** por alcance y riesgo frente al
tiempo disponible.

También verificado en la misma sesión: el resolver de etapa del embudo
(`src/domain/lead/stage.ts`, `resolveLeadStage`) ya maneja correctamente
múltiples etiquetas coexistiendo a la vez (algo que pasó a ser más frecuente
desde que §42-44 empezaron a agregar/quitar etiquetas individuales en vez de
reemplazar) — resuelve por una cascada de prioridad explícita, no por "última
etiqueta" ni por una sola etiqueta activa. No se necesitó ningún cambio ahí.

## §47 — Guarda determinista para pregunta bloqueante con respuesta ajena (fix real de §46)

A pedido explícito del usuario ("encara ese cambio de arquitectura"), tras
confirmar en §46 que 3 refuerzos de texto en el prompt estático no
resolvían el problema de forma confiable.

**Diseño**: dos nodos nuevos por workflow, `QUALIFYING_BLOQUEANTE_NODES`
(Postgres) y `QUALIFYING_ENFORCE_GATE` (Code), que corren en cada turno y son
deterministas — sin IA:

1. `QUALIFYING_BLOQUEANTE_NODES` trae, para el proyecto actual, las preguntas
   BLOQUEANTE del árbol con sus opciones (0 filas si el negocio no tiene árbol
   o no tiene preguntas bloqueantes — el nodo siguiente lo detecta y no hace
   nada, mismo principio "ausencia nunca deja mudo al bot" que ya usa el RAG).
2. `QUALIFYING_ENFORCE_GATE`:
   - ¿La ÚLTIMA respuesta del bot fue justo una de esas preguntas? (sus
     opciones aparecen todas, por texto folded, en ese mensaje — el compilador
     ya exige reproducirlas literal, y en la práctica el modelo siempre lo
     hace).
   - ¿El mensaje del cliente coincide por texto (número, texto exacto o casi)
     con alguna opción? Si sí, no hace nada — se confía en que el LLM ya lo
     maneja bien (es el caso que YA funcionaba).
   - Si no coincide por texto: cuenta cuántas veces esa pregunta ya apareció
     en la conversación. Construye una instrucción DINÁMICA (no la misma
     siempre — solo cuando aplica) que **primero le pide al modelo considerar
     si el mensaje expresa esa opción con otras palabras** (no le quita el
     juicio semántico — evita romper paráfrasis legítimas, ver el caso
     simulado "el de mi carro" en el script) y, si de verdad no aplica,
     prohíbe expresamente cualquier plantilla de cierre/fuera de alcance ese
     turno y exige reformular. Si ya se reformuló una vez y volvió a fallar,
     instruye usar `PLANTILLA_NO_APLICA` directamente.
3. `BOT_BUILD_REQUEST` agrega ese texto al final del system prompt — mismo
   patrón ya probado que usa para `CATALOGO_RELEVANTE` (RAG): un campo que si
   viene vacío no cambia nada.

Script: `scripts/n8n_add_qualifying_bloqueante_gate.mjs`. Regla `§47` en
`verify:n8n`.

**Dos bugs reales encontrados y corregidos ANTES de que esto quedara estable
— los dos rompieron producción en el momento y se revirtieron de inmediato**:

1. **Primer intento: rama paralela, no en serie.** Se conectó
   `Variables -> QUALIFYING_BLOQUEANTE_NODES -> QUALIFYING_ENFORCE_GATE ->
   BOT_BUILD_REQUEST` como una 4ta entrada, junto a las 3 que ya tenía
   (`RAG_GATE`/`RAG_EMBED_QUERY`/`RAG_SEARCH`). Esas 3 parecían "ramas
   paralelas" pero en realidad son las DOS SALIDAS de un mismo IF (`RAG_GATE`)
   reconvergiendo — un diamante, no independientes —, así que
   `BOT_BUILD_REQUEST` solo se disparaba una vez por ejecución. La nueva rama
   SÍ era genuinamente paralela e incondicional: al ser más corta, llegaba
   primero y disparaba `BOT_BUILD_REQUEST` ANTES de que `RENDER_PROMPT_FROM_DB`
   (aguas abajo de la rama RAG) hubiera corrido, y la ejecución fallaba con
   "no entregó compiled_prompt" — **el bot se quedó mudo en producción**
   durante los pocos minutos que tardó en detectarse y revertirse desde el
   backup automático del script. Fix: insertar los nodos nuevos EN SERIE,
   antes del fork (`BOT_LOAD_MEMORY -> QUALIFYING_BLOQUEANTE_NODES ->
   QUALIFYING_ENFORCE_GATE -> RAG_GATE`, reemplazando la conexión directa
   `BOT_LOAD_MEMORY -> RAG_GATE`), dejando intactas las 2 salidas propias de
   `RAG_GATE`. Con esto vuelve a haber un solo camino por ejecución.
2. **Reasignación de un `const`.** El parche a `BOT_BUILD_REQUEST` hacía
   `systemContent += ...`, pero `systemContent` está declarado `const` en el
   original — `TypeError: Assignment to constant variable`, y como esa línea
   solo se ejecuta cuando `qualifying_reinforcement` viene con contenido,
   **el error solo aparecía justo en los casos donde la guarda tenía algo que
   corregir** (los casos vacíos, la mayoría, pasaban sin tocarla). Fix: calcular
   un `finalSystemContent` aparte, nunca reasignar el original.

**Medido en vivo tras el fix, contra Test 3 (Coriesgos)**: 10 de 10
conversaciones nuevas reformularon correctamente ante una respuesta ajena a
una pregunta bloqueante (antes: ~20-33%); la escalada al segundo intento
fallido también se probó y cerró con `PLANTILLA_NO_APLICA` como corresponde.
Sin regresiones: respuesta válida por número, opción de descalificar,
pregunta NO bloqueante que no debe insistir, y una cita completa de punta a
punta (con captura de `producto`/`necesidad_principal`/`rango_inversion`
correcta) — todo verificado de nuevo después del fix. 0 errores en las
últimas 40 ejecuciones de producción tras estabilizar.

Nodos tras este cambio: **citas 158, reuniones 169**.

## §48 — Emergencia: `QUALIFYING_BLOQUEANTE_NODES` (§47) dejaba mudo al bot sin árbol bloqueante · 2026-08-25

Probando **Test 4** (reuniones, sin ningún árbol de preguntas filtro configurado), el bot no contestaba
absolutamente nada. Las ejecuciones de n8n reportaban `success` en 3-5 segundos (mucho más rápido que un
turno real con LLM) — se cortaban justo después de `QUALIFYING_BLOQUEANTE_NODES`, sin llegar nunca a
`RAG_GATE`/`BOT_OPENAI_CHAT`/el envío de la respuesta.

**Causa**: `QUALIFYING_BLOQUEANTE_NODES` es un SELECT en Postgres que devuelve 0 filas cuando el negocio no
tiene preguntas marcadas bloqueante (`is_required=true`) — un caso NORMAL, no un error (incluye "sin árbol
en absoluto", el caso de Test 4). Sin `alwaysOutputData: true`, n8n no propaga NINGÚN item a
`QUALIFYING_ENFORCE_GATE` cuando la consulta devuelve 0 filas, así que todo lo que sigue en la cadena nunca
se ejecuta. El propio código de `QUALIFYING_ENFORCE_GATE` ya maneja bien el caso de 0 filas (documentado en
§47 como "el nodo siguiente lo detecta y no hace nada") — el bug es que nunca llegaba a correr, no que lo
manejara mal. Exactamente la misma clase de problema que `RAG_SEARCH` ya resuelve con `alwaysOutputData: true`
(regla `§21` de `verify:n8n`, "el RAG degrada en vez de dejar mudo al bot") — el nodo nuevo de §47 no heredó
esa protección.

**Alcance del impacto**: cualquier negocio de citas o reuniones SIN árbol de preguntas filtro, o con árbol
pero sin ninguna pregunta marcada bloqueante, quedaba sin respuesta del bot en TODO mensaje, desde que se
desplegó §47 esa misma tarde (~90 minutos de ventana de exposición). **Verificado por SQL que ningún negocio
REAL (no de prueba) en producción carecía de pregunta bloqueante durante esa ventana** — el impacto real en
clientes fue cero — pero el riesgo era real para cualquier negocio nuevo que activara ese flujo.

**Fix**: `alwaysOutputData: true` en `QUALIFYING_BLOQUEANTE_NODES`, en los dos workflows — mismo patrón que
`RAG_SEARCH`. Script: `scripts/n8n_fix_qualifying_bloqueante_silences_bot.mjs`. Verificado con una
conversación nueva contra Test 4 justo después del fix: el bot volvió a responder con normalidad.

## §49 — `label lead` podía borrar el `interesado` que la confirmación de cita acababa de aplicar · 2026-08-25

Probando una cita completa de punta a punta contra Test 3, el estado final de las etiquetas en Chatwoot
quedó en `["cita_agendada"]` — sin `interesado`, pese a que unos segundos antes sí se había aplicado
correctamente. Verificado por SQL: `cw.conversation_label_events` registró un evento con
`removed_labels: ["interesado"]`, y el estado real en Chatwoot (consultado directo por API) confirmó
`["cita_agendada"]` solo.

**Causa (confirmada leyendo las ejecuciones de n8n directamente)**: `PLANTILLA_CONFIRMACION`/
`PLANTILLA_CONFIRMACION_REUNION` clasifican a `pipeline_stage='cita_agendada'` en el matcher
(`bre-matcher.ts:240-241`) — **no solo** a través de `EXTRACT_CONFIRMATION_TEMPLATE`. Un mensaje de
confirmación real dispara DOS ramas independientes en la misma ejecución: (1) `EXTRACT_CONFIRMATION_TEMPLATE`
→ `label "CITA AGENDADA"` escribe `["cita_agendada", "interesado"]` (correcto, §41); (2)
`PIPELINE_STAGE_MATCHER` → `thank you template?` → `label lead`, cuyo IIFE solo agregaba `interesado` cuando
`stage==='tiene_dudas'` — para `stage==='cita_agendada'` escribía SOLO `["cita_agendada"]`. Como Chatwoot
reemplaza el set completo de etiquetas (no fusiona), si `label lead` corre DESPUÉS de `label "CITA AGENDADA"`
en la misma ejecución, borra el `interesado` que la otra rama acababa de aplicar — sin ningún error, sin
ninguna alerta.

**Fix**: mismo patrón defensivo ya probado para `tiene_dudas` — `label lead` agrega `interesado` también
cuando `stage==='cita_agendada'`. No hace falta resolver el orden de ejecución entre las dos ramas: con esto,
cualquiera de las dos que corra última deja el mismo resultado correcto. Script:
`scripts/n8n_fix_label_lead_cita_agendada_race.mjs`. Verificado con una cita completa nueva de punta a punta:
etiquetas finales `{cita_agendada, interesado}`, `lead_sql_classifications`/`lead_appointment_status_events`/
`lead_qualifying_answers` todos correctos.

## §50 — Multi-choice no aceptaba un número suelto como respuesta completa · 2026-08-25

Una pregunta de opción múltiple del árbol de calificación (`answerKind: multi_choice`) no reconocía "1" a
secas como respuesta válida — el bot repetía la lista de opciones en vez de avanzar, aunque el texto exacto
de la opción ("Pérdida total por hurto") sí funcionaba. Reproducido dos veces con metodología correcta
(memoria intacta entre turnos, un solo proceso).

**Causa**: la regla general "CÓMO LEER LA RESPUESTA" (`qualifying-tree.ts`) ya permite un número suelto para
cualquier pregunta, pero la instrucción específica de las preguntas multi_choice ("puede elegir varias,
indíqueme los números separados por comas") hacía sonar la coma como obligatoria, y esa frase — más cercana
al contexto de la pregunta — competía y ganaba.

**Fix**: aclarado explícitamente en la instrucción de tipo de respuesta que un solo número sin coma también
es una respuesta completa y válida (significa "eligió solo esa opción"). Cambio de solo texto en
`buildQualifyingTreeBlock` (`_shared/qualifying-tree.ts` y su espejo `src/domain/bre/qualifyingTree.ts`), no
toca n8n. Verificado con una regeneración de Test 3 y una conversación nueva: "1" aceptado correctamente.

## §51 — `PLANTILLA_LEAD_CALIFICADO`: aceptar avanzar podía volver a P1 · 2026-08-25

Tras enviar `PLANTILLA_LEAD_CALIFICADO` (§9 de `DEFINICION_OPERATIVA_SQL_v1.0.md`) y que el usuario aceptara
avanzar ("Sí, me gustaría agendar la cita"), el bot a veces volvía a mostrar la primera pregunta del árbol
(P1) en vez de continuar con datos del lead, sede, fecha u hora — pese a que el árbol ya estaba completo
(FIN DE RAMA).

**Causa probable**: la instrucción de `PLANTILLA_LEAD_CALIFICADO` menciona "se activa en el turno siguiente
si el usuario acepta avanzar", vocabulario parecido al de la regla "OTRO AGENDAMIENTO EN LA MISMA
CONVERSACIÓN" (que sí debe volver a P1, pero solo tras una cita/reunión ya CONFIRMADA) — el modelo parecía
confundir "aceptar avanzar con esta calificación" con "pedir agendar otra".

**Fix**: nueva línea explícita inmediatamente después de la instrucción de `PLANTILLA_LEAD_CALIFICADO`: "el
árbol de esta solicitud YA está completo... no vuelvas a P1 ni repitas ninguna pregunta del árbol". Cambio de
solo texto en los dos archivos (`_shared/qualifying-tree.ts` y `src/domain/bre/qualifyingTree.ts`). Verificado
con una conversación nueva de punta a punta: tras aceptar avanzar, el bot pidió directamente fecha/hora, sin
volver al árbol.

## §52 — La auditoría SQL no registraba el motivo cuando se calificaba por dudas o por confirmar · 2026-08-25

Encontrado cruzando `public.billing_qualified_leads` (lo que realmente se factura) contra
`public.lead_sql_classifications` (el porqué, §42) para conversaciones reales de Test 3: de 35 leads
facturados como SQL en el período actual, más de la mitad — incluida la cita completa verificada de punta a
punta ese mismo día — no tenían NINGUNA fila de auditoría que explicara el motivo. Detalle completo con la
tabla de evidencia real: `docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md` §7.

**Causa**: `label lead` (§41/§49) agrega `interesado` también cuando `pipeline_stage` es `tiene_dudas` (pidió
un asesor) o `cita_agendada` (confirmó una cita/reunión) — la ETIQUETA queda correcta, por eso
`billing_qualified_leads` (que lee `cw.conversation_label_events`, no depende de esta auditoría) factura
bien. Pero `sql classification gate` — el nodo que decide si se escribe la fila de auditoría — solo miraba
`pipeline_stage === 'interesado'` directo, dejando `tiene_dudas` y `cita_agendada` sin ningún rastro de
POR QUÉ se facturaron.

**Fix**: se amplió la condición de `sql classification gate` (de 2 a 4 condiciones, mismo combinador `or`)
para incluir también `tiene_dudas` y `cita_agendada`, y `log sql classification` ahora da una razón
específica por caso: `interesado` → "Intencion comercial explicita detectada"; `tiene_dudas` → "Solicito
hablar con un asesor o tiene dudas que requieren atencion humana"; `cita_agendada` → "Cita o reunion
confirmada por el cliente". Cambio de solo condición y texto, sin nodos nuevos.
Script: `scripts/n8n_fix_sql_audit_missing_confirmations.mjs`. Regla `§52` en `verify:n8n`.

Verificado con dos conversaciones nuevas contra Test 3: una que pide asesor (queda registrada como
`PLANTILLA_CLIENTE_TIENE_DUDAS`) y una cita completa nueva (queda registrada como `PLANTILLA_CONFIRMACION`,
además de la fila ya existente de cuando el lead aceptó avanzar) — ambas con su fila de auditoría correcta
esta vez.

**No cierra el 100% de los casos**: una confirmación detectada solo por `EXTRACT_CONFIRMATION_TEMPLATE`, en
una ejecución donde el matcher no haya clasificado también `cita_agendada` en paralelo, seguiría sin fila —
no se encontró ningún caso real así en las conversaciones probadas, pero no está descartado por diseño.

## §53 — `Resolve Business` resolvía el negocio solo por `account_id`: un negocio respondía con los datos del otro · 2026-09-24

Post-mortem completo: `docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md`.

**Síntoma**: en Test 3 (citas) la bienvenida salió dos veces; en Test 4 (reuniones) el bot no respondió y
el segundo chat "ni entró". **Causa**: el filtro era
`where oca.chatwoot_account_id = {{ body.account.id }}::bigint order by p.created_at asc limit 1`. Test 3 y
Test 4 viven en dos Chatwoot self-hosted distintos (`chatwoot-test1`/`chatwoot-test2`) y ambos numeran su
cuenta como `1`, así que la consulta siempre elegía al más antiguo (Test 3). La ejecución 44289 (reuniones,
mensaje "info" de Test 4) respondió "Bienvenido a Coriesgos" dentro de la conv #1 de **Test 3**, con la clave
OpenAI y la memoria de Test 3; la 44292 hizo un PUT a un contacto de `chatwoot-test1` que no existía → 404 →
Test 4 nunca recibió nada.

**Arreglo** (`scripts/n8n_route_bot_by_integration_token.mjs`, aplicado a citas y luego a reuniones):

- El webhook "SimpliaLeads Bot" de cada negocio lleva `?integration=<webhook_route_token>` (lo crean
  `organization-integrations-api` y `onboarding-bre-api` vía `_shared/n8n-bot-webhook.ts`).
- `Resolve Business` filtra `oca.webhook_route_token::text = $1 and oca.chatwoot_account_id = $2`, con los
  dos valores por `queryReplacement` **en forma de array** (la consulta ya no tiene ningún `{{` — antes
  `body.account.id` entraba crudo al SQL de un webhook público). Sin token, solo resuelve si **exactamente
  una** organización tiene ese `account_id`; ambiguo ⇒ cero filas.
- `alwaysOutputData: true` + `BUSINESS_RESOLVED_GATE` (IF sobre `project_id`): resuelto → `Variables`
  (flujo intacto); no resuelto → `UNRESOLVED_INCOMING?`: si el mensaje es `incoming` → `Stop and Error`
  "Webhook sin negocio identificable" (dispara Technical Support); si es saliente → fin silencioso, porque los
  mensajes que el propio bot envía también pasan por `Resolve Business` y alertar por ellos sería spam.
- Nodos: citas 168 → 171, reuniones 169 → 172. Reglas `§53` en `verify:n8n`.

Verificado sin costo antes de aplicarlo, corriendo la cláusula nueva directo en la base: token de Test 3 +
cuenta 1 → Test 3; token de Test 4 + cuenta 1 → Test 4; sin token + cuenta 1 → nada (ambiguo); token de
Test 3 + cuenta 2 → nada; token basura → nada.

**Trampa para quien vuelva a tocar esto**: `ensureChatwootWebhook` compara la URL **exacta**. Al cambiar la
URL del bot hay que borrar todas las variantes viejas (sin token, y la del otro objetivo) o quedan dos
webhooks del bot y cada mensaje recibe dos respuestas — `staleN8nBotWebhookUrls()` las enumera.

## §54 — La configuración de Meta se une por negocio · 2026-09-24

`cw.meta_capi_configs` / `cw.meta_ads_configs` pasaron a ser únicas por `organization_id` (migración
`20260924130000`). `Resolve Business` une `mcc`/`mac` por `oca.organization_id`, no por
`chatwoot_account_id`. Antes, Test 4 (cuenta 1 en su propio Chatwoot) leía el dataset y el token de Meta
de Test 3 (cuenta 1 en el otro Chatwoot).

- **Verificado** corriendo la consulta real con cada token: Test 3 recibe su dataset y sus tokens; Test 4,
  nulos.
- Script: `scripts/n8n_meta_joins_by_organization.mjs`.
- Regla `§54`.

## §55 — Ningún nodo Postgres interpola valores · 2026-09-24

Los 21 nodos Postgres de citas y reuniones que metían `'{{ … }}'` dentro del SQL pasaron a `$n::text` +
`queryReplacement` en forma de array (`scripts/n8n_parameterize_postgres_nodes.mjs`). Motivo: fecha, hora y
sede salen del texto del modelo (`EXTRACT_CONFIRMATION_TEMPLATE`), así que un cliente podía empujar por
prompt una comilla hasta la base.

- **`COBROS_CHECK_EXISTING`:** buscaba citas solo por `conversation_id` y ahora filtra también por
  `bre_project_id`, porque los ids de conversación se repiten entre instancias.
- **`update data n8n_Chat_histories`:** ya tenía `$1..$7` en la forma string del array; el proyecto se
  agregó como `$8`.
- **Verificado:** las 21 consultas se ejecutaron con `PREPARE`/`EXECUTE` dentro de `begin`/`rollback`,
  incluida una sede con comilla.
- **Trampa:** la regla del cupo (§31) ya no puede buscar `capacity_per_slot` solo dentro del SQL; ahora
  mira también `queryReplacement`.

## §56 — Firma HMAC del webhook del bot, exigida desde el 2026-09-28 · 2026-09-24

`Webhook` (`options.rawBody: true`) → `CAPTURE_RAW_BODY` → `Check if the message arrives…` … →
`Resolve Business` (+ `chatwoot_bot_webhook_secret`) → `BUSINESS_RESOLVED_GATE` →
`VERIFY_CHATWOOT_SIGNATURE` → `Variables`. Nodos: citas 171 → 173, reuniones 172 → 174.

**Hallazgos del spike** (workflow desechable, creado y borrado):

- `rawBody` conserva `json.body` igual y agrega los bytes exactos en `binary.data`, legibles solo con
  `this.helpers.getBinaryDataBuffer(0, 'data')` desde el nodo que recibe ese item.
- **El sandbox no tiene `crypto`, ni siquiera `crypto.subtle`**. El HMAC-SHA256 va en JS puro.
- Re-serializar el JSON **no** reproduce los bytes que firmó Ruby.

**Cómo funciona:**

- `VERIFY_CHATWOOT_SIGNATURE` anota `signature_status` (`valid` | `invalid` | `no_secret` |
  `missing_headers` | `no_raw_body`) y `signature_timestamp_stale` (ventana de 300 s).
- Con `ENFORCE = false` no bloquea.
- El código fuente está en `scripts/n8n/chatwoot-signature-code.mjs`, y
  `tests/features/n8nChatwootSignatureCode.test.mjs` ejecuta ese mismo string contra `node:crypto`.

**Verificado con tráfico real sin modelo:**

- Una nota privada genera `message_created`, pero termina en `Incoming Message? → false` sin efectos.
- Test 3 y Test 4 dieron `valid`, cada uno resuelto a su propio proyecto.

**Exigida el 2026-09-28**: `--report` mostró 28/28 y 44/44 ejecuciones en `valid`, ninguna inválida.
`--on --apply citas` y `--on --apply reuniones` (`node scripts/n8n_set_signature_enforce.mjs`) — los dos
nodos quedaron con `ENFORCE = true`. Desde entonces una firma inválida o ausente hace fallar la ejecución
(alerta a Technical Support) en vez de solo anotarse. Revertir con `--off --apply <workflow>` si hiciera
falta.
- Regla `§56` (el §53 ahora exige el nodo intermedio).

## §57 — La reunión confirmaba con enlace correcto pero seguía diciendo "Google Meet" con Teams · 2026-09-28

Reportado por el usuario probando en vivo: un negocio con `calendar_provider = 'microsoft'` (Teams) agenda
una reunión, el evento y el enlace se crean bien (`Create an event`/`hangoutLink` ya normalizaban esto
correctamente desde el §18 — ver el bullet "correo y calendario del negocio" de `CLAUDE.md`), pero tanto el
mensaje del bot en el chat como el correo de confirmación seguían diciendo "Google Meet". La prueba QA del
2026-09-18 solo había verificado la creación técnica del evento, nunca el texto.

**Causa: dos literales hardcodeados que se anulaban entre sí, más un filtro y una lista blanca desalineados.**

1. `PLANTILLA_CONFIRMACION_REUNION` (`buildMeetingTemplates`, `onboarding-bre-api/index.ts`) tenía
   `🎥 Plataforma: Google Meet` escrito a mano — el modelo copia la plantilla character-por-character
   (regla del §... de `CLAUDE.md`, "el negocio manda sobre el resto del prompt"), así que nunca podía decir
   otra cosa.
2. `EXTRACT_CONFIRMATION_TEMPLATE` (reuniones) devolvía `meeting_platform: "Google Meet"` como literal, en
   las DOS ramas (la de datos completos y la de fallback vacío). Como es un string siempre truthy, el
   fallback de `Meeting Email` (`meeting_platform || (calendar_provider === 'microsoft' ? 'Microsoft Teams'
   : 'Google Meet')`) nunca llegaba a evaluarse — el correo también decía "Google Meet" sin importar el
   proveedor.
3. `RESPONSE_CHUNKER_FINAL` solo conservaba la línea "Plataforma: …" del mensaje final si contenía
   literalmente el substring `"google meet"` — con la plantilla ya corregida, una línea
   "Plataforma: Microsoft Teams" se habría descartado igual al recortar la respuesta.
4. `RENDER_PROMPT_FROM_DB`'s `isAllowedRuntimeExpression` (el evaluador de bloques `{{ ... }}` dentro del
   `compiled_prompt` — ver §12 y el mecanismo de `fecha_base_oficial`) no incluía `calendar_provider`/
   `email_provider` en la lista blanca de campos permitidos tras `Variables`, así que un bloque runtime que
   los usara habría quedado sin evaluar, literal, en el prompt.

**Fix, los 4 puntos:**

- La plantilla ahora dice `🎥 Plataforma: {{ $('Variables').first().json.calendar_provider === 'microsoft'
  ? 'Microsoft Teams' : 'Google Meet' }}`.
- `RENDER_PROMPT_FROM_DB` admite `calendar_provider`/`email_provider` en la lista blanca (junto a
  `business_timezone`/`requester_timezone`/etc.).
- `EXTRACT_CONFIRMATION_TEMPLATE` reemplaza los dos literales por un nuevo `getMeetingPlatformLabel()`
  (misma forma que `getBusinessTimezone()`): lee `$('Variables').first().json.calendar_provider`, con
  fallback a `'Google Meet'` si la lectura falla.
- `RESPONSE_CHUNKER_FINAL` ya no exige el substring "google meet" — conserva cualquier línea que contenga
  "plataforma".

**Efecto por capa (importante para no confundirse verificando)**:

- **Correo de confirmación**: corregido de inmediato para TODOS los negocios — `Meeting Email` lee
  `EXTRACT_CONFIRMATION_TEMPLATE.output.meeting_platform` en runtime, sin depender de ningún prompt
  publicado.
- **Mensaje del bot en el chat**: depende del `compiled_prompt` ya publicado en `bre.prompt_versions`. Un
  negocio con un prompt publicado ANTES de este fix sigue diciendo "Google Meet" en el chat hasta que
  regenere ("Generar" en Asistente de Ventas) y publique una versión nueva — mismo comportamiento que
  cualquier otro ajuste de plantilla de este repo (§ver el patrón ya documentado para la reclasificación
  SQL/`interesado`).

**Auditado y descartado como bug** (mismo pase de investigación): `citas.json`/`PLANTILLA_CONFIRMACION` no
menciona ninguna plataforma de reunión (cita presencial, sin enlace de videollamada), y ningún correo de
ninguno de los dos workflows muestra "Gmail"/"Outlook" en texto visible al cliente — los 5 nodos de correo
por workflow ya bifurcan la llamada a la API correcta (Gmail vs Graph) dentro del mismo `Code`, sin texto
distinto por proveedor, así que la elección de proveedor de correo ya era transparente para el cliente.

Verificado con `npm run verify:n8n` (0 fallos), `typecheck:functions` y `typecheck:functions:full` (26/26)
tras el cambio en `onboarding-bre-api`. `onboarding-bre-api` redesplegado (`--no-verify-jwt`). No se
regeneró ni publicó el prompt de ningún negocio de prueba en esta sesión — el usuario lo hace manualmente.

## §58 — Identidad, bienvenida determinista, etiquetas por el motor, «producto guardado» ≠ cita y gpt-4.1-mini · 2026-10-13

Prueba real del usuario en Prodeseg Test. Detalle funcional, causas y QA en vivo: `docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md` §"Corrección del 13 de octubre (noche)". Nodos cambiados en **citas y reuniones**:

- `BOT_BUILD_REQUEST`:
  - `MODEL = 'gpt-4.1-mini'` y `TEMPERATURE = 0.3` (antes `o3-mini`), para todos los negocios.
  - `identityRule` añadido al sistema, también para todos los negocios y sin regenerar prompts: nunca bot, asistente virtual ni agente, y no afirma ser una persona si se lo preguntan en serio.
  - Instrucciones para `welcome_answer`: el sistema añade la pregunta del dato, así que el modelo no pregunta, no ofrece agendar y no usa las plantillas de bienvenida.
  - Instrucción para conversaciones derivadas: no ofrecer reuniones.
- `BOT_PARSE_RESPONSE`:
  - Saneador de identidad («asistente virtual», «chatbot», «soy un bot», «uno de nuestros agentes»; no toca «agente de seguros»).
  - Con el motor en `enforce`, compone la bienvenida y el recordatorio «🔒 Para continuar, aún necesito:».
  - Retira la oferta final del modelo y cualquier copia de `PLANTILLA_BIENVENIDA_FALTAN_DATOS`.
- `QUALIFICATION_RUNTIME_ADVANCE`: envía y reemite `firstContact` (no hay mensaje previo del asistente en `BOT_LOAD_MEMORY`).
- `QUALIFICATION_DIRECT_REPLY`: todos los textos en usted; bienvenida única; «Mucho gusto, {nombre}.»; `ask_field` con `fieldPrompt: 'pending'`.
- `PIPELINE_STAGE_MATCHER` (cola): con `enforce`, la etapa sale del estado del motor y emite `labels_override`. Nunca retrocede y conserva las etiquetas humanas. **Nunca confía en el `cita_agendada` del matcher**: «¿coordinamos una reunión?» lo activaba. Esa etiqueta solo la ponen los nodos de reserva, cuya rama corre después de esta en `executionOrder v1`. `label lead` usa `labels_override` cuando existe.
- `have doubts?`: falso cuando hay `runtime_override`, porque el despachador ya envía el aviso de derivación.
- **`Is there a stored poduct?` — fallo heredado que afectaba a TODOS los negocios.**
  - Antes: si el contacto tenía `producto`, se marcaba `cita_agendada` en cada turno (`appointment scheduled` → `label "Cita Agendada"1`).
  - El problema: desde el §40, `producto` se detecta temprano en `EXTRAER_DATOS_TEMPRANO`, así que cualquier lead que nombraba un producto quedaba como «cita agendada».
  - Ahora: el IF exige además `conversation.labels` con `cita_agendada`, es decir, una reserva real ya etiquetada.
- `RESPONSE_CHUNKER_FINAL` (los dos troceadores son distintos):
  - Una línea «…, ¿pregunta?» ya no se parte en el «¿».
  - El recordatorio 🔒 va en su propia burbuja.

Scripts:

- `scripts/qualification/fix-identity-welcome-labels-2026-10-13.mjs`: parche idempotente del JSON versionado.
- `scripts/qualification/deploy-identity-welcome-labels.mjs`: PUT acotado con respaldo; sin `--apply` es simulación.

Regla `verify:n8n` **§58**.

**Hallazgo negativo:** reforzar el texto del prompt no bastó para que el modelo dejara de cerrar con «¿Desea avanzar con el agendamiento?». Lo resolvió el recorte determinista en `BOT_PARSE_RESPONSE`. El modelo imita los `\n` literales de las plantillas, así que el recorte también contempla `\n` escrito.

## §59 — Bienvenida del negocio y etiquetas coherentes para TODOS los negocios · 2026-10-14

El §58 solo cubría a los negocios con el motor de calificación en `enforce`. Ahora, en citas y reuniones (`scripts/qualification/fix-welcome-labels-all-businesses-2026-10-14.mjs`, despliegue completo con `deploy-welcome-labels-all-businesses.mjs`, que solo hace el PUT si lo vivo coincide con git HEAD):

- **Bienvenida**: el primer mensaje de cualquier conversación (sin mensaje previo del asistente en `BOT_LOAD_MEMORY`) recibe la `PLANTILLA_BIENVENIDA` **del negocio**, extraída del prompt renderizado (`RENDER_PROMPT_FROM_DB`) y enviada tal cual por `QUALIFICATION_DIRECT_REPLY` — sin modelo, respetando lo que el negocio editó en Ajustes. Si el primer mensaje trae una pregunta (`welcome_answer`), `BOT_PARSE_RESPONSE` arma saludo de la plantilla + respuesta del modelo + bloque de datos de la plantilla. Aplica también cuando el runtime responde `stage: off` (negocio sin versión publicada).
- **Etiquetas** (cola de `PIPELINE_STAGE_MATCHER` para todos): `pipeline_stage` = etapa de este turno (motor si `enforce`, si no el matcher); `labels_override` = etiqueta que escribe `label lead`, sin retroceso y conservando las humanas. El texto del bot **nunca** pone `cita_agendada`; solo los nodos que corren tras una reserva real (`label "CITA AGENDADA"`, `label "Cita Agendada"1` y el nuevo `label "CITA AGENDADA" prueba` en la rama de prueba gratuita de `TRIAL_PERSIST_GATE`, que antes quedaba sin etiqueta). Esos nodos ahora conservan `seguimiento_humano`/`cita_agendada_humano`/`venta_exitosa`.
- **Cancelación en citas**: `delete scheduled appointment fields` → nuevo `label 'solicita_informacion'` (reuniones ya lo tenía).
- **`Label "desinteesado"` / `Label "desinteesado"1`** (imagen, sticker o enlace recibido): escribían la etiqueta con errata `desinteesado` y borraban todas las demás. Ahora conservan las etiquetas actuales — enviar una imagen no es desinterés.
- **Troceador de citas**: una pregunta que **introduce** una lista («¿Qué le gustaría proteger?» + opciones) queda antes de la lista; solo la pregunta que va después (CTA de sedes) se mueve al final.

## §60 — Motor para todos, prompt cacheable y política de emojis del negocio · 2026-10-14

- **Motor para todos**: `Resolve Business` usa `coalesce(stage, 'enforce')`; migración `20261014100000_qualification_enforce_default.sql` pasa las filas existentes a `enforce`. Sin versión publicada con instantánea, `qualification-runtime-api` responde `stage: off` (asistente normal) en vez de derivar. Una fila `off`/`observe` sigue siendo el interruptor de reversión por negocio.
- **Caché de OpenAI** (`BOT_BUILD_REQUEST`): el primer mensaje de sistema es solo `compiled_prompt + identityRule` (fijo por negocio → prefijo cacheable, entrada cacheada a ~25 % del precio); RAG, refuerzos e instrucciones del turno van en un mensaje de sistema **al final**, después del historial. Medido en la comparativa: 81 % de los tokens de entrada salieron cacheados.
- **Emojis** (`applyEmojiMode` en ambos troceadores): `none` quita todos —también los del negocio— sin juntar líneas (antes `\s{2,}` aplastaba los saltos y rompía las viñetas); `moderate` nunca borra un emoji existente y añade uno coherente a opciones en viñetas solo si el tema es claro; `commercial_only` conserva los emojis que aparecen en el prompt del negocio o en la pregunta activa y quita los demás fuera de lo comercial. El emparejador acepta como respuesta el emoji de una opción («🚗»).

- **Calendario** (`RENDER_PROMPT_FROM_DB`): `CALENDARIO_OFICIAL` nunca se resolvía —el renderizador simula `$now` solo con `setZone().toFormat()`— y el modelo calculaba los días por su cuenta (dijo que el jueves 15/10/2026 era miércoles). Ahora la tabla de 45 días se calcula en código, a mediodía UTC, con el día de la semana en español.
- **Datos ya capturados** (`BOT_BUILD_REQUEST`): con `ready_to_book` el runtime devuelve `knownFields` (nombre, teléfono, correo, ciudad…) y el turno se los pasa al modelo, que ya no vuelve a pedir la ciudad. Además, **`QUALIFIED_LINE_2026_10_14`** le dice que las preguntas filtro ya están respondidas, y **`QUALIFIED_ANNOUNCE_2026_10_14`** (`BOT_PARSE_RESPONSE`) retira cualquier línea que anuncie «preguntas rápidas»: el modelo usaba la `PLANTILLA_BIENVENIDA_CON_DATOS` del negocio («Ahora puedo hacerle unas preguntas rápidas…») justo después de terminarlas.
- **Pregunta pendiente** (`PENDING_QUESTION_2026_10_14` + `PENDING_DEDUPE_2026_10_14`): si el visitante pregunta algo con una pregunta filtro abierta, el modelo solo responde y el código añade «Para continuar: <pregunta> • opciones». Si el modelo la repite igual, su copia se corta antes de añadir la nuestra (QA en vivo: salía dos veces).
- **Después de agendar** (`qualification-runtime-api`): la reserva cierra la solicitud (`reserved`). Antes, el mensaje siguiente («quiero cancelar mi reunión») abría una solicitud nueva que volvía a pedir el nombre y secuestraba la cancelación. Ahora, sin solicitud abierta y con la última `reserved`, el runtime responde `stage: off` y el asistente normal atiende cancelación, cambio de hora y dudas. Solo una nueva reserva (`wantsAnotherBooking`: «otra reunión», «agendar otra») o pedir una persona abren solicitud nueva, que **hereda** los datos del lead de la anterior.
- **Catálogo** (`CATALOG_TURN_2026_10_14`, `CATALOG_LIST_2026_10_14`): «Bring BRE bot version» trae también las fichas activas (`catalog_items`). Si el cliente pide ver qué venden, `BOT_PARSE_RESPONSE` reemplaza el texto del modelo por la lista armada en código (nombre + precio, por categoría, sin descripciones): en la QA el modelo ignoró la lista y resumió el negocio. Si pregunta por un producto concreto, `BOT_BUILD_REQUEST` pasa su ficha completa al modelo. Las fichas se indexan además en el RAG (`docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md` §2).
- **Bienvenida no obligatoria** (`FIRST_KIND_2026_10_14`, `FIRST_OPENING_2026_10_14`, `FIRST_DIRECT_2026_10_14`): antes cualquier primer mensaje recibía la plantilla de bienvenida, incluidos «¿cuánto cuesta X?» y «quiero agendar». Ahora `classifyFirstMessage` (runtime y una copia idéntica en `QUALIFICATION_RUNTIME_ADVANCE`, con prueba de paridad) distingue cuatro casos. Apertura sin tema → plantilla. «Qué hacen» → saludo + respuesta. Pregunta concreta → respuesta directa. Agendar → «Con gusto le ayudo a agendar.» + flujo. El modelo recibe la instrucción de no usar la bienvenida en esos dos últimos casos, y `BOT_PARSE_RESPONSE` la retira si la copia igualmente.
- **Horarios libres calculados en código** (`FREE_SLOTS_2026_10_14`): el modelo calculaba la disponibilidad a partir del horario y de la lista de reuniones, y se equivocaba. Dijo «12:00 no está disponible, ya hay una reunión» con solo 10:00 y 11:00 ocupadas, y después agendó 09:00 ante un «sí, confirmo» que no elegía ninguna hora. Ahora, en `ready_to_book`, `qualification-runtime-api` devuelve `freeSlots`: hasta 6 días abiertos en un horizonte de 14, calculados con `_shared/agenda-slots.ts` (`computeFreeSlots`). El cálculo sale de `bre.agenda_configs` (horario por día, intervalo, duración y cupo) menos las reservas `scheduled`/`pending_payment` que se solapan, con 60 minutos de margen para el mismo día. El turno se los pasa al modelo con tres reglas: solo ofrece y acepta esas horas; una hora de la lista nunca está ocupada; y no da la reunión por agendada sin día y hora explícitos («sí» no basta). Si falla la lectura, la respuesta va sin `freeSlots` y el flujo sigue como antes.
- **Cancelar reuniones** (`MEETING_ANCHORS_2026_10_14` + `CANCEL_INTENT_REGEX_2026_10_14`): además de las frases de reuniones, el detector acepta cualquier cierre que pida el número o qué cancelar/eliminar/reprogramar («indique el número de la reunión que desea cancelar»), siempre junto al ancla «sus reuniones/citas agendadas», un listado numerado y Fecha/Hora.

Pruebas: `tests/features/emojiAndCachePolicy.test.mjs`, `tests/features/conversationIdentityLabels.test.mjs`, `tests/features/agendaSlots.test.mjs` y `tests/domain/qualificationIntent.test.mjs`; reglas `verify:n8n` §59 y §60. Parche: `scripts/qualification/fix-welcome-labels-all-businesses-2026-10-14.mjs` (idempotente) y despliegue con `deploy-welcome-labels-all-businesses.mjs` (`BASELINE_DIR` = foto de lo vivo tomada con `fetch`; `curl` en Git Bash truncó la foto de 540 KB y el primer intento falló al parsearla, sin desplegar nada).

## §61 — Auditoría de las pruebas del 15-oct: explicar, LOPD, datos, agenda con resumen y spam · 2026-10-16

Origen: pruebas manuales del 15-oct en Prodeseg Test (conversaciones 58-66), 20 fallos B01-B20. Matriz completa, causas y QA en vivo en `docs/qualification/CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md` § Cuarta ronda. Todo aplica a **todos** los negocios.

**Runtime (`qualification-runtime-api` + `_shared/qualification-intent.ts`):**

- `looksLikeConfusion` → acción nueva **`explain_question`** (respuesta directa, sin modelo): explica la pregunta filtro y repite las opciones. «No entendí» nunca cuenta como intento fallido ni como «Otro»; el clasificador (`_shared/qualification-classifier.ts`) también lo dice.
- **Derivación reversible:** «no quiero/quería … asesor/ayuda/persona» justo después de una derivación que no vino de elegir una opción → turno `resume` en `commit_qualification_turn` y vuelta a la pregunta.
- **Nombre por partes:** `parsePersonNameParts`; el nombre suelto se guarda como `full_name_partial` en `lead_request_values` y se combina con el apellido. `titleCaseName` al guardar.
- **Validaciones** (`validateLeadValue`): correo por forma; teléfono con `normalizePhone(value, country)` (país desde `organization_billing_profiles.tax_id_country` o la zona horaria); identificación 5-20 alfanuméricos; ciudad con letras.
- **Datos opcionales:** `wantsToDeclineField` los salta; un valor inválido se pide una vez con «Es opcional…» (marca `_invalid_<campo>`) y al segundo se salta. Un mensaje que no es un dato (`looksLikeFieldAttempt` falso) se responde con `answer_catalog` + el mismo dato. Un teléfono válido suelto mientras se pide otro dato se guarda.
- Banderas nuevas en la respuesta: `lopd` (enviar LOPD tras el nombre), `transition` (primer pedido de datos tras calificar), `lopdPending` (en `ready_to_book`, si aún no se envió), `notice`, `objective`, `product`. Las claves internas `_*` y `full_name_partial` no llegan a `knownFields`.

**n8n (ambos workflows; parche `fix-welcome-labels-all-businesses-2026-10-14.mjs`, paso 4j):**

- `QUALIFICATION_RUNTIME_ADVANCE`: `explain_question` en `directActions` (en la ronda 4 faltaba y la explicación la escribía el modelo).
- `QUALIFICATION_DIRECT_REPLY` (`LOPD_2026_10_15`): LOPD leída de `PLANTILLA_LOPDP` del prompt publicado (fallback genérico), línea de transición, rama `explain_question`. Orden: apertura, saludo, LOPD, aviso, transición, error, pregunta.
- `BOT_BUILD_REQUEST` (`SCHEDULING_RULES_2026_10_15`): horarios preformateados en vertical (2 días × 6 horas), reglas de fecha («la próxima semana»), hora fuera del intervalo, resumen + «¿Confirmo su reunión?»; `confirmedLine` (el bot resumió y el cliente confirmó → emitir la plantilla ya); `noDataAskLine`; `ctaLine` (invitar a agendar tras una duda); `virtualLine` (reuniones virtuales).
- `BOT_PARSE_RESPONSE`: `BOOKING_CONFIRMATION_2026_10_15` (LOPD antes de la confirmación si `lopdPending` y no está en la memoria; aviso de spam). **`FIELD_ASK_DEDUPE_2026_10_16`**: con un dato pendiente, se retira la frase del modelo que pide nombre/correo/teléfono/ciudad/identificación antes de añadir el pedido del sistema (QA: «¿parqueadero?» salía con dos pedidos del nombre).
- `RESPONSE_CHUNKER_FINAL` (solo reuniones): **`CONFIRMATION_NOTICES_2026_10_16`**. El recorte de la confirmación completa (`isConfirmationMeeting`) conserva solo una lista de líneas reconocidas y borraba el aviso de spam y la LOPD; ahora los conserva. citas no tiene ese recorte.
- Nodo «label 'solicita_informacion'» de cancelación (`CANCEL_KEEPS_INTERESADO`): vuelve a `interesado` si el lead tenía `interesado`, `tiene_dudas` o `cita_agendada`.
- Lista del catálogo: el detector acepta también el singular («qué vende», «qué ofrece», «qué maneja»).

**Riesgo conocido sin cambio (B16):** un mensaje que llega después de la espera de agrupación (40 s en Prodeseg Test) lanza su propia ejecución y la respuesta puede llegar un turno tarde.

Pruebas: `tests/domain/qualificationIntent.test.mjs` (confusión, nombre por partes, teléfono, negativa) y `tests/features/conversationIdentityLabels.test.mjs` (explicación, LOPD, transición, spam en la confirmación —que falla con el recorte anterior—, doble pedido, cancelación). Regla `verify:n8n` §61.

**Cierre del 19-oct (mismo §61):**

- **`CANCEL_LIST_2026_10_19`** (`BOT_PARSE_RESPONSE`, ambos): con intención de cancelar («cancelar/anular/eliminar», no «reprogramar/cambiar») y reservas futuras de esa conversación (`Bring records of all appointments…`, filtrado por `conversation_id`), la respuesta del modelo se reemplaza por un listado armado en código («📅 Estas son sus reuniones/citas agendadas:», numerado, fecha `es-EC`, hora, sede en citas, «Responda únicamente con el número»). Lo reconoce el detector real `EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL` (lo comprueba una prueba). Sin reservas, queda la respuesta del modelo.
- **`CANCEL_YES_2026_10_19`** (`Which appointment do you want to delete?`) + regex de `Does it contain only one number?`: con una sola reserva listada, «sí» / «confirmo» / «sí, cancélela» cuentan como «1». «sí quiero agendar otra» no.
- **`HANDOFF_SQL_2026_10_19`** (`PIPELINE_STAGE_MATCHER`, plantilla `MATCHER_TAIL_V2` del script): `tiene_dudas` suma `interesado` solo si `runtime.handoffReason === 'human_request'`, si la acción es `handoff_pending`, si ya había `interesado`/`cita_agendada` o si el turno califica. Sin motor (`stage` ≠ `enforce`) sigue igual. Antes toda derivación era SQL facturable.
- **`SQL_AUDIT_FOLLOWS_LABELS_2026_10_19`** (`log sql classification`): `sql_status` = `labels_override` incluye `interesado`.
- Runtime: `handoffReason` (`human_request` | `configured_option` | `no_match`) en la respuesta de derivación y en `handoff_pending`; `resolveNameTurn` unifica el nombre por partes al inicio y en los datos antes de agendar.

Reglas `verify:n8n` §61 ampliadas con los cuatro marcadores.

## §62 — Campos del lead condicionados por respuestas filtro · 2026-10-22

La selección de campos es responsabilidad exclusiva de
`qualification-runtime-api`, no de una lista duplicada en n8n. Tanto **citas**
como **reuniones** ya usan el mismo contrato:

1. `QUALIFICATION_RUNTIME_ADVANCE` llama `action: advance` en cada turno.
2. Si el resultado es `ask_field`, `QUALIFICATION_DIRECT_REPLY` envía la pregunta
   del campo devuelto (`r.prompt || r.field?.question`).
3. `BOT_BUILD_REQUEST` solo recibe `knownFields` para no volver a solicitar datos
   ya capturados; el prompt estático no decide qué campo condicionado corresponde.
4. `QUALIFICATION_OFFER_GATE` y `QUALIFICATION_FINAL_BOOKING_GATE` llaman
   `action: authorize_booking`; el runtime y los RPC de Postgres vuelven a evaluar
   la condición antes de permitir la reserva.

Así, un extra configurado para «Seguro Vehicular» se pide únicamente cuando la
captura filtro correspondiente coincide, tanto en citas como en reuniones. Los
requisitos globales propios del objetivo —correo y ciudad en reuniones— siguen
aplicando a todas sus ramas.

La auditoría del 22-oct leyó los dos workflows activos mediante la API de n8n y
confirmó este cableado. No se hizo PUT porque no había divergencia que corregir.
`verify:n8n` incluye desde ahora la regla §62 para detectar si una edición futura
reintroduce una lista estática o elimina alguna de las dos autorizaciones.

Para **PRODESEG real**, prompt y matcher v1 se publicaron el 22-oct-2026 después
de validar el snapshot: tres campos dependen de «Seguro Vehicular» y uno de
«Seguro Médico». La revisión técnica quedó aprobada, el rollout está en `enforce`
y la clave del bot ya existe. Por tanto, las conversaciones nuevas sí pasan por
este contrato; una versión meramente `candidate` no habría sido suficiente.

## §63 — El runtime es dueño exclusivo del árbol de preguntas filtro · 2026-10-23

> **Superado en parte por §78 (2026-11-04).** El clasificador ya no puede consumir una pregunta sin mostrar, y sin mostrar ni siquiera se le consulta: elegía una opción por adivinar. El runtime sigue siendo el dueño exclusivo del árbol.

La corrección del inicio no usa palabras de un negocio ni una tabla global de
intenciones. `qualification-runtime-api` resuelve el primer turno contra la P1
de `tree_snapshot`: matcher determinista, seguido del clasificador semántico con
`questionState: unasked_root`. Si encuentra una opción única, el motor la consume
y avanza; si solo detecta voluntad de continuar, muestra P1; si es una consulta
informativa, responde sin cambiar de rama.

En ambos workflows, `BOT_BUILD_REQUEST` aplica
`RUNTIME_TREE_BOUNDARY_2026_10_23`: cuando el rollout está en `enforce`, conserva
el prompt publicado pero retira de la copia enviada al modelo el bloque entre
`PREGUNTAS FILTRO (ÁRBOL DE CALIFICACIÓN)` y la siguiente sección estable. El
árbol no se borra ni se modifica en BRE. Así el modelo no puede anunciar,
parafrasear o enumerar opciones antes de que `QUALIFICATION_RUNTIME_ADVANCE` las
obtenga del runtime. La instrucción de turno refuerza la frontera y
`BOT_PARSE_RESPONSE` retira cualquier pregunta final improvisada antes de P1.

`advanceOffered` solo reconoce lenguaje conversacional genérico de continuar;
ya no contiene términos de productos, cotizaciones, asesorías, reservas ni
horarios. Las pruebas `qualificationInitialRouting`, `qualifyingRuntimeParity` y
`qualificationN8nWiring` protegen la ausencia de vocabulario sectorial, la
consumición única de una opción configurada y la misma conducta en citas y
reuniones.

## §64 — Suspensión de cobranza corta las automatizaciones · 2026-10-23

La cobranza automática solo se habilitó después de cerrar el corte operativo en
los dos workflows. `Resolve Business` consulta en cada webhook, sin caché:

```sql
public.can_run_organization_automation(oca.organization_id)
    as billing_automation_allowed
```

Después de `BUSINESS_RESOLVED_GATE`, el nodo `BILLING_AUTOMATION_ALLOWED`
permite continuar únicamente para suscripciones `active` o `past_due`. Si el
resultado es falso, `SUBSCRIPTION_AUTOMATION_BLOCKED` registra
`subscription_suspended` y termina sin responder en Chatwoot, marcar la
conversación, usar OpenAI, enviar correos, tocar el calendario o disparar Meta.
El mensaje entrante y su historial permanecen en Chatwoot.

El cambio se despliega de forma reproducible mediante
`scripts/billing/deploy-billing-suspension-gate-2026-10-23.mjs`, que exige que
lo vivo coincida con `HEAD`, toma respaldo, hace PUT y vuelve a leer ambos
workflows. `verify:n8n` §64 comprueba el SQL, los dos branches y el final sin
salidas. La activación de los flags en base es la migración
`20261023180000_enable_billing_collections_automation.sql`.

## §65 — Todo turno no terminal conserva el siguiente paso comercial · 2026-10-23

El objetivo transversal del asistente es conducir a una cita o reunión según el
objetivo configurado por el negocio. No es una regla exclusiva para consultas
informativas: respuestas libres, catálogo, objeciones, aclaraciones y casos no
clasificados tampoco pueden dejar el turno sin una acción siguiente.

La garantía tiene dos capas y no depende de que el modelo recuerde un CTA:

1. Si la solicitud todavía está antes de P1 y llega una consulta informativa,
   `qualification-runtime-api` inicia y persiste el nodo raíz con
   `commit_qualification_turn`. Devuelve `answer_catalog`/`welcome_answer` junto
   con la pregunta exacta y sus opciones. Para un negocio sin preguntas filtro,
   devuelve el siguiente dato configurado o `continueToBooking`.
2. `BOT_PARSE_RESPONSE`, en Citas y Reuniones, aplica
   `CONVERSATION_CONTINUITY_INVARIANT_2026_10_23` a **todo turno procesado por el
   modelo**, tanto con el motor publicado (`enforce`) como sin él (`off`). La
   prioridad es: (a) pregunta/dato exacto del runtime, (b) siguiente pregunta o
   instrucción interactiva ya presente y (c), solo como red de seguridad, «¿Desea
   que avancemos para coordinar una cita/reunión?». En `ready_to_book` el respaldo
   invita específicamente a revisar horarios.
3. `BOT_BUILD_REQUEST` refuerza el mismo contrato con
   `CONTINUITY_PROMPT_2026_10_23`, pero el cumplimiento no depende del modelo: el
   saneador de salida es la garantía determinista.

La red de seguridad no se ejecuta cuando la conversación ya fue derivada a una
persona, quedó descalificada, ya se reservó, está confirmando una reserva o el
cliente está cancelando/reprogramando o rechazó explícitamente avanzar. Si existe
una pregunta filtro o dato pendiente, se conserva ese paso exacto y no se añade un
CTA paralelo. La información comercial sigue saliendo únicamente de la ficha,
FAQ, catálogo y RAG del negocio; esta regla no inventa productos ni servicios.

Pruebas: `tests/features/qualificationN8nWiring.test.mjs` y
`tests/features/conversationIdentityLabels.test.mjs`. Despliegue reproducible:
`scripts/n8n_enforce_commercial_continuation_2026-10-23.mjs`; regla viva:
`verify:n8n` §65.

## §66 — Agendamiento sin correo y datos en un solo mensaje · 2026-10-26

Script: `scripts/n8n_scheduling_mode.mjs` (con respaldo previo en `scripts/.n8n_backups/`; sin `--apply` solo informa). Detalle de producto: `docs/onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md`.

- `Resolve Business` calcula `scheduling_mode`. Valores: `demo` (prueba), `no_email` (falta el correo activo y, en reuniones, el calendario) o `real`. La señal es la misma que usa la app: `integration_project_ids.metadata.status = 'connected'`. `Variables` lo expone, con `real` por defecto.
- Si el modo no es `real`:
  - los 5 nodos Code de correo de cada workflow no envían;
  - en reuniones, `Create an event` devuelve un evento vacío dentro del mismo nodo (otros lo leen por nombre), y `send link meeting id` dice «Un asesor le compartirá el enlace de la reunión antes de la hora»;
  - `BOT_PARSE_RESPONSE` quita «Invitación enviada a…», «Plataforma…» y el aviso de spam de la confirmación; el troceador de reuniones conserva la línea del asesor.
- `create new appointment` guarda `metadata.scheduling_mode`.
- `RESPONSE_CHUNKER_FINAL` ya no separa una lista de una introducción terminada en «:». Los datos del lead ahora se piden todos juntos desde `qualification-runtime-api`, que mantiene `ask_field` con la pregunta agrupada, así que `QUALIFICATION_DIRECT_REPLY` no cambió.
- Al implementarlo, los 4 negocios activos quedaban en `real`: ninguno cambió de comportamiento al agendar.

## §67 — Un emoji por cada dato pedido al lead · 2026-10-26

Con el modo de emojis «Moderado», `RESPONSE_CHUNKER_FINAL` añade un emoji a cada viñeta que no tiene. Su tabla (`bulletPool`) solo conocía temas de productos, así que en la lista de datos pedidos juntos (§66) únicamente «Placa o RAMV del vehículo» recibía 🚗, por la palabra «vehículo», y el resto no recibía ninguno. Lo detectó el usuario en una conversación real de PRODESEG.

`scripts/n8n_lead_field_emojis.mjs` agrega patrones para los datos del lead **antes** que los de productos: 👤 nombre, 📱 contacto, ✉️ correo, 🪪 identificación/cédula, 📍 ciudad, 🎂 edad, 👨‍👩‍👧 edades y géneros, 🔢 placa/RAMV, 💵 valor/monto. Así la placa deja de llevar el emoji del auto, y las opciones de producto («Seguro Vehicular» → 🚗) siguen igual. «Sin emojis» y «Solo comercial» no cambian. Aplicado a citas y reuniones, con `verify:n8n` 117/117.

## §68 — El CTA de agendar, solo cuando la conversación no tiene otro paso · 2026-10-27

Corrige la red de seguridad del §65. En vivo (VISIT360 Ecuador, reuniones) el bot añadía «¿Desea que avancemos para coordinar una reunión?» **en cada pregunta filtro**. Ese negocio no tiene versión publicada con instantánea (`reason: no_published_snapshot`), así que el motor de calificación queda en `off` y el modelo hace las preguntas por su cuenta. La red solo contaba como «ya pregunta algo» una respuesta que **terminaba** en `?`. «¿…a qué región…? Puede ser la Costa, la Sierra o la Amazonía.» no terminaba así, y recibía el CTA.

`scripts/n8n_continuity_only_when_idle_2026-10-27.mjs` (marcador `CONTINUITY_ONLY_WHEN_IDLE_2026_10_27`, en `BOT_PARSE_RESPONSE` de citas y reuniones):

- **Cualquier pregunta de la respuesta cuenta como siguiente paso**, aunque después venga una aclaración. El CTA queda solo para respuestas que no preguntan nada: información suelta, «gracias», etc. Así la conversación no muere.
- **Con una cita/reunión ya confirmada no se vuelve a ofrecer agendar.** El nodo recorre `BOT_LOAD_MEMORY` del mensaje más reciente al más antiguo:
  - si encuentra «ha sido agendada», «ha sido registrada correctamente» o «se mantiene como estaba agendada», hay reserva vigente;
  - si antes encuentra «quedó marcada para cancelación», «ha sido cancelada» o «fue cancelada», no la hay.

  Con el motor en `enforce` esto ya lo cubría `runtime.reason === 'booked'`. Lo nuevo cubre los negocios en `off`. **Si se cambia el texto de `PLANTILLA_CONFIRMACION`, `PLANTILLA_CONFIRMACION_REUNION` o de las plantillas de cancelación, revisar estas frases.**

Pruebas: `tests/features/conversationIdentityLabels.test.mjs` cubre los dos casos con las frases reales de esa conversación, y la confirmación seguida de cancelación. Regla viva: `verify:n8n` §68. Desplegado en citas y reuniones y exportado a `n8n/workflows/*.json`.

Que este negocio haga las preguntas filtro con el modelo, y no con el motor determinista, se debe a que no ha publicado una versión. Al publicar desde Asistente de Ventas, el motor toma el control de las preguntas (§63).

## §69 — Pregunta filtro bien presentada y saludos que no rompen el flujo · 2026-10-27

> **Superado en parte por §78 (2026-11-04).** Solo `/start` suelto es una apertura; lo que venga detrás es el mensaje del cliente.

Visto en vivo en VISIT360 Ecuador (reuniones), justo después de publicar la v1. Al publicar, el motor pasó a `enforce` y quedaron a la vista tres defectos de presentación:

1. **«/start» contaba como «intención».** Por eso, en vez de la bienvenida del negocio, salía «Con gusto le ayudo.» y la pregunta. Ahora `classifyFirstMessage` trata `/start` como apertura (`greeting`). El cambio se hizo en las dos copias, `_shared/qualification-intent.ts` y la de `QUALIFICATION_RUNTIME_ADVANCE`, porque la prueba de paridad las compara.
2. **La pregunta salía tal como la escribió el negocio**: «A donde quieres viajar», sin signos, y opciones en minúscula («sierra», «amazonia»). `QUALIFICATION_DIRECT_REPLY` y la línea «Para continuar:» de `BOT_PARSE_RESPONSE` usan ahora `polishQuestion`/`polishOption`. Si la pregunta no termina en `?`, `.`, `:` o `!`, le añaden «¿…?», y ponen mayúscula inicial a la pregunta y a las opciones. **Solo cambia la presentación**: la configuración guardada y el emparejamiento de respuestas, que hace `qualification-runtime-api` contra la base, no cambian. Una pregunta bien escrita sale igual que antes.
3. **Un «hola» a mitad de la pregunta** recibía «Disculpe, no logré identificar su respuesta». Ahora un saludo (o `/start`) en un `clarify` responde «¡Hola! 😊 Con gusto seguimos.» y repite la pregunta.

Script: `scripts/n8n_qualifying_question_polish_2026-10-27.mjs`. Regla viva: `verify:n8n` §69. Pruebas: `tests/features/conversationIdentityLabels.test.mjs`. También se redesplegó `qualification-runtime-api`, por su copia del clasificador.

## §70 — Una prueba gratuita activa vuelve a tener bot · 2026-10-27

**Las pruebas gratuitas activas estuvieron sin bot entre el 2026-10-23 y el 2026-10-27.** La compuerta de cobranza del §64 corta el flujo cuando `can_run_organization_automation()` devuelve false (nodo `SUBSCRIPTION_AUTOMATION_BLOCKED`). Esa función solo aceptaba suscripciones `active`/`past_due`, y una prueba gratuita no tiene suscripción. En vivo, «Test 100» (`trial_active`) no respondió a ningún mensaje.

Migración `20261027130000_active_trial_can_run_automation.sql`: ahora también vale una prueba en `trial_active` con `trial_ends_at` sin vencer. Campañas y Meta CAPI ya excluyen las pruebas por su cuenta con `organization_plan_tier()`, así que el cambio solo vuelve a encender el bot. Las pruebas en `onboarding` siguen en false, porque todavía no tienen Chatwoot.

**Dos conversaciones para un mismo contacto nuevo no es un fallo nuestro.** En la misma prueba, «/start» y «hola» llegaron en el mismo segundo, y Chatwoot abrió dos conversaciones (IDs 1 y 2) para el mismo contacto: una carrera propia de Chatwoot ante un contacto que todavía no existe. Las dos llegaron a n8n (HTTP 200 en `bot_event_deliveries`). El bot no respondió por la compuerta de arriba, no por la duplicación.

## §71 — Agendar directo, con la hora resuelta en código, y LOPDP una vez · 2026-10-27

Visto en vivo en VISIT360 Ecuador (reuniones, motor en `enforce`), cuando el cliente ya había dado todos sus datos:

- Pidió «el viernes a las 10» y **el modelo contestó que no estaba disponible**. El runtime sí la tenía en `freeSlots`, y no había ninguna reserva.
- Eligió 10:30 y el bot preguntó «¿confirmo su reunión?». Contestó «se» (por «sí»), el bot no lo entendió y **volvió a ofrecer horarios desde cero**. Con «ya te dije pues», otra vez lo mismo.
- **El aviso LOPDP nunca salió.** Solo se añadía en la confirmación final, y con los datos pedidos todos juntos (§66) el nombre llega en el mismo mensaje que el resto; la respuesta siguiente es del modelo.

`scripts/n8n_booking_direct_and_lopd_2026-10-27.mjs` cambia citas y reuniones en tres puntos:

1. **La elección de horario se resuelve en código** (`BOT_BUILD_REQUEST`, marcador `BOOKING_DIRECT_2026_10_27`).
   - Se lee el día del mensaje del cliente: día de la semana, con tolerancia a errores de escritura como «vienres»; «hoy», «mañana» o «pasado mañana»; o una fecha dd/mm.
   - Se lee la hora: «10», «10:30», «a las 3», «3 pm», «15h30».
   - Si el mensaje solo trae la hora, el día sale del último que ofreció el asistente.
   - Si el cliente dice «sí», «se», «ok» o «ya te dije», se recupera la última elección del historial.
   - Luego se compara con `runtime.freeSlots`:
     - **hora libre y datos completos** → se ordena la plantilla de confirmación de inmediato, sin resumen previo ni «¿Confirmo…?»;
     - **hora libre pero falta algún dato** → se pide solo ese dato;
     - **hora ocupada** → se ofrecen las 4 horas libres más cercanas de ese mismo día;
     - **día sin horarios** → se informa y se ofrecen los días que sí tienen.

   El paso 3 de «PASOS PARA AGENDAR» ya no pide «¿Confirmo…?». Para todos los turnos se añade `noWaitLine`: el bot nunca dice que «va a validar la disponibilidad» ni pide que espere.
2. **Límite de zona horaria:** en reuniones la hora la escribe el cliente en su propia zona. Solo se resuelve en código si es la misma del negocio: citas, cliente sin ciudad, o negocio en `America/Guayaquil` con una ciudad ecuatoriana. En cualquier otro caso, el modelo convierte la hora como antes (§38).
3. **LOPDP una sola vez** (`BOT_PARSE_RESPONSE`, marcador `LOPD_ALWAYS_2026_10_27`):
   - **Con motor:** va en la primera respuesta después de recibir los datos (`ready_to_book` con `lopdPending`), con el nombre del cliente.
   - **Sin motor:** va cuando el modelo pide datos personales o confirma.
   - **En la confirmación:** sigue saliendo si todavía faltaba.
   - Para no repetirla, se busca en la memoria la frase de la plantilla del negocio que va **después** de `[nombre]`; con el nombre ya puesto, la parte anterior no coincide.
   - El pedido de datos del motor (`QUALIFICATION_DIRECT_REPLY`) no cambia.

Pruebas: `tests/features/conversationIdentityLabels.test.mjs`, que corre el bloque real del nodo con los mensajes de esa conversación. Regla viva: `verify:n8n` §71.

**Límite conocido:** en un negocio sin versión publicada («Test 100»), el agendamiento lo sigue llevando el modelo con el prompt, sin `freeSlots`. Ahí solo aplican `noWaitLine` y la LOPDP. Para el flujo determinista completo hay que publicar la versión.

## §72 — Confirmación sin enlace, derivación reversible, día mal escrito y bienvenida con descripción · 2026-10-27

> **Superado en parte por §78 (2026-11-04).** Retomar ya no vuelve siempre a la pregunta donde derivó: vuelve a la última que sí llega a agenda, con un máximo de dos reaperturas.

Visto en vivo en VISIT360 Ecuador (reuniones, sin correo) y en Test 100 (citas, prueba):

1. **Confirmación de reunión sin enlace.** Sin correo ni calendario (modo `no_email`/`demo`, §66), la confirmación se enviaba entera: «Para el equipo», «Inicio/Fin del evento» en formato ISO y «Descripcion». El troceador de reuniones solo la reconocía si traía Google Meet e invitación, y esas líneas se quitan en ese modo. Ahora `RESPONSE_CHUNKER_FINAL` arma un mensaje corto:
   - «✅ ¡Listo, Luis! Ya tenemos sus datos y su reunión quedó registrada para el viernes 30/10/2026 a las 10:30 (hora de Quito, Ecuador).»
   - «💻 Un asesor le compartirá el enlace de la reunión antes de la hora.»

   Si la LOPDP va antes, se conserva. La memoria guarda la plantilla completa, así que la extracción de la reserva no cambia.
2. **«ienres» no era «viernes».** El resolutor del §71 toleraba un solo error. Ahora usa la distancia de Damerau: hasta dos errores, pero solo si la palabra comparte casi todas las letras del día. «ienres» es viernes; «tienes» no.
3. **La derivación se deshace si el cliente pide agendar** (`qualification-runtime-api`, `wantsToBook` en `_shared/qualification-intent.ts`).
   - En Test 100, la opción «Necesito orientación primero» derivaba a una persona. Después, el cliente pidió agendar cinco veces y el bot siempre contestó que lo atendería una persona.
   - Ahora, si el mensaje pide agendar (incluso mal escrito: «ahendar», «agedame», «agendame») y no pide una persona, el embudo vuelve a la pregunta donde se derivó.
   - Esa respuesta empieza con «Con gusto le ayudo a agendar.» (`offer_declined` con `reason: booking_requested`).
4. **Instrucción interna filtrada al cliente.** `PLANTILLA_CLIENTE_INTERESADO` (citas) incluía el texto de `buildAppointmentLocationStrategy().instruction`, que es para el modelo: «Existe una sola sede confirmada… No preguntes ciudad ni sector…». La estrategia tiene ahora `customerLine` («Le atendemos en Sede norte.»), y es lo único que llega a la plantilla.
5. **La bienvenida generada dice qué hace el negocio.**
   - `shortBusinessSummary` toma la primera frase de la propuesta de valor, con un máximo de 220 caracteres. Si empieza con un verbo («Ayuda a…»), le antepone el nombre del negocio.
   - Esa frase entra en `PLANTILLA_BIENVENIDA` (citas y reuniones), en `PLANTILLA_CLIENTE_INTERESADO` y en «Le contamos que…».
   - Si el negocio editó su plantilla en Asistente de Ventas, se respeta su texto tal cual (`applyTemplateOverride`).
   - Solo aplica a versiones compiladas desde hoy. VISIT360 y Test 100 se recompilaron sin IA (`regenerate_bot_settings`) y se publicaron.

Script de n8n: `scripts/n8n_friendly_confirmation_2026-10-27.mjs`. Pruebas: `tests/features/conversationIdentityLabels.test.mjs` y `tests/domain/qualificationIntent.test.mjs`.

## §73 — Confirmación de cita más amigable · 2026-10-27

Visto en vivo en Test 100 (citas): la confirmación que lee el cliente mostraba tres cosas de más:
- «Zona horaria: America/Guayaquil»;
- «Por favor, no olvide llevar los requisitos o documentos indicados para su cita.». La mayoría de los negocios no pide requisitos, y la frase hace que el cliente pregunte cuáles;
- la fecha en formato técnico: «2026-10-28».

- **`RESPONSE_CHUNKER_FINAL` de citas** (`scripts/n8n_cita_confirmation_clean_2026-10-27.mjs`, marcador `CITA_CONFIRMATION_CLEAN_2026_10_27`) quita la línea de zona horaria y la de requisitos de lo que se **envía**, y muestra la fecha legible: «miércoles 28/10/2026».
- **La plantilla conserva «Zona horaria: [time_zone]» a propósito.** `EXTRACT_CONFIRMATION_TEMPLATE` lee esa línea desde la memoria para guardar `appointment_timezone`, así que quitarla de la plantilla dejaría la reserva sin zona horaria. No quitarla de `PLANTILLA_CONFIRMACION`.
- **La frase de requisitos se quitó también de la plantilla** generada (`buildAppointmentTemplates` en `onboarding-bre-api`), porque nadie la lee. Test 100 se recompiló sin IA y se publicó la v4.

## §74 — Negocio sin preguntas filtro: ofrecer agendar y leer los datos después del «sí» · 2026-10-28

**Síntoma (Test 3 / Coriesgos, citas, 0 preguntas filtro, 2 datos: nombre + teléfono).** El asistente respondía y pedía el nombre, pero al recibirlo no lo entendía, volvía a pedir lo mismo y nunca agendaba. En la base, todas las solicitudes de Coriesgos seguían `status=active`, `state=null`, `early_capture_started=false`, con solo turnos `welcome`/`answer_catalog` y ninguna fila en `qualification_field_turns`.

**Causa raíz (`qualification-runtime-api`, `classifyTurn`).** Con estado nulo y sin pregunta raíz (árbol vacío o desactivado) devolvía **siempre** `intent: "information"`. La rama «información» confirma `answer_catalog` con `state = null` (para un árbol vacío `advanceQualifyingTurn` devuelve `bypass` con estado nulo), así que la solicitud **nunca pasa a `bypass`**; el bloque que lee nombre/teléfono solo corre en `qualified`/`bypass` o con `early_capture_started`. Cada mensaje volvía a entrar por «información» y repetía la pregunta. VISIT360 y Test 100 tienen árbol con preguntas, por eso nunca lo vieron.

**Corrección (solo afecta a negocios sin árbol con preguntas).**
- `classifyTurn`: sin árbol y sin estado, un mensaje que no es consulta y pide agendar (`wantsToBook`) o consiente (`acceptsBookingConsent`, nuevo en `_shared/qualification-intent.ts`: «sí», «claro, con gusto», «dale»…; nunca con `?`, «no», «luego» ni más de 8 palabras) pasa a `advance` → `bypass` → `presentLeadStep` pide los datos agrupados.
- Rama «información» sin árbol: si quedan datos por pedir, responde **sin pedirlos** (`offerBooking: true`, sin `field`) y n8n cierra con el CTA «¿Desea agendar su cita?» (`ctaLine` de `BOT_BUILD_REQUEST` + red de seguridad de `BOT_PARSE_RESPONSE`, §68). Los datos se piden solo tras el «sí». Sin datos pendientes se conserva el comportamiento anterior (`continueToBooking`).
- Sin cambios en n8n ni en la base. Prueba: `tests/domain/qualificationIntent.test.mjs`.

**Desplegada:** `qualification-runtime-api` v32 con `--no-verify-jwt` (`verify_jwt=false` verificado en vivo). Los negocios con preguntas filtro no pasan por estas ramas.

## §75 — QA multi-negocio por el widget de Chatwoot: tres guardas de reserva y una cancelación tolerante · 2026-10-28

**Cómo se probó.** `scripts/qa/widget-multi-business-suite.mjs` + `widget-multi-business-scenarios.mjs`: cada turno es un mensaje real de un visitante por la API pública del widget de Chatwoot (pasa por el webhook firmado, n8n y el motor), con un visitante simulado (`gpt-4.1-mini`, clave QA) para los escenarios abiertos y evidencia leída de `qualification_requests`, `scheduled_appointments` y las etiquetas. Exige `--confirm-cost`, `--max-turns` y corre **un negocio a la vez** (cuatro suites en paralelo saturaron los Chatwoot autoalojados: 500/502/404 que parecían fallos del asistente y no lo eran). Coriesgos (Test 3) con 21 escenarios; VISIT360, Test 100, Prodeseg Test y Test 4 con un escenario de reserva completa cada uno como regresión.

**Dos trampas del propio guion, no del asistente.** (a) La agenda solo ofrece horarios de la semana próxima: pedir «el 11 de noviembre» daba un «no disponible» correcto. El arnés reancla toda fecha «día D de mes» al siguiente día de esa semana (`reanchor`). (b) La evidencia se busca por `conversation_id`, y los Chatwoot de prueba reinician su numeración: aparecían citas viejas de otras corridas. Limpiar las citas de la corrida antes de repetir (cupo 1 por horario).

**Defectos reales encontrados y corregidos.**
- **Se confirmaba una fecha que el cliente no eligió** (Coriesgos C02/C06, Test 100 T01 y una conversación real de reuniones de VISIT360): ante «sí, revisemos los horarios» o «la alternativa más cercana», el modelo emitía la plantilla de confirmación con el primer hueco de la lista. Una persona llegó a tener dos citas. Guarda `BOOKING_ANCHOR_GUARD_2026_10_28` en `BOT_PARSE_RESPONSE` (`scripts/n8n_booking_anchor_guard_2026-10-28.mjs`): antes de enviar una confirmación, su fecha y hora tienen que salir del mensaje del cliente (el actual o, si ahí no hay, el más reciente que la trae, hasta 8 atrás) o de una propuesta concreta del asistente a la que el cliente responde «sí»; si no, no se agenda y se pregunta «¿Confirma que desea su cita el … a las …?». Entiende «mañana», «miércoles 4», «4/11», «a las 3 de la tarde» y descarta lo negado («no el 28»). Un «sí» a una **lista** de horas no vale. Si no hay contexto legible o falla algo, deja la respuesta intacta.
- **Confirmación seguida de «sin cupo»** (C06): la comprobación de cupo existía pero corría después de enviar la confirmación, así que el cliente leía «agendada» y luego «Ese horario acaba de completarse». No hubo doble reserva (la frenaban el SQL y el índice único). Guarda `SLOT_FULL_GUARD_2026_10_28` (`scripts/n8n_slot_full_guard_2026-10-28.mjs`): si el horario y la sede ya tienen el cupo lleno por **otras** conversaciones, la respuesta pasa a ser el aviso de «sin cupo» y la memoria guarda ese aviso. La coincidencia de sede es estricta («Quito» no es «Quito Norte»); cupo 0 desactiva la comprobación igual que el SQL.
- **Cancelar en bucle** (C16): tras «¿Cuál desea cancelar? Responda únicamente con el número», «Quiero cancelar la cita número 1» repetía la lista. `CANCEL_NUMBER_LENIENT_2026_10_28` (`scripts/n8n_cancel_number_lenient_2026-10-28.mjs`): el filtro `Does it contain only one number?` acepta hasta seis palabras de relleno y un número de 1-2 dígitos, y el selector toma ese número. «cita 2026» o «el 30 de octubre» siguen sin contar; el filtro solo recibe mensajes cuando el turno anterior fue la lista.
- **Rechazo largo de un dato** (`wantsToDeclineField`, `_shared/qualification-intent.ts`): «prefiero no dar mi número de teléfono» se leía como pregunta y se volvía a pedir. Ahora cuenta como rechazo (nunca con «?», el verbo de rechazo abre la frase y nombra el dato). Prueba en `tests/domain/qualificationIntent.test.mjs`. `qualification-runtime-api` v33, `--no-verify-jwt` (`verify_jwt=false` verificado).

**C03: no era un fallo del modelo, era una regla (superada el mismo día, §76).** Coriesgos tiene el teléfono marcado opcional pero el asistente lo exigía: la regla de contacto de `leadFieldProgress` (`qualification-runtime-api`) **promovía a obligatorio** el primer campo de contacto cuando no había correo ni teléfono obligatorios, y la base tenía un segundo candado (`authorize_qualification_booking` exigía `v_contactable`). Decisión de producto del 2026-10-28: un dato opcional no bloquea. Ambos candados se quitaron (§76).

**Verificado en vivo con la guarda desplegada.** C02: agenda el 29/10 10:00 como pidió el cliente. C05/C06 (colisión): con el 4/11 15:00 ocupado, la segunda persona recibe solo «Ese horario acaba de completarse», pide la alternativa más cercana, elige las 14:00 y esa queda agendada; sin citas dobles ni fechas no elegidas. Pruebas offline en `tests/features/bookingGuards.test.mjs` (citas y reuniones).

**Reuniones.** `scripts/n8n_booking_guards_reuniones_2026-10-28.mjs` aplica las tres correcciones a `reuniones` importando la lógica de citas; solo cambia dónde lee la fecha (la plantilla trae «Reunión agendada: <fecha> a las <hora>, hora de <ciudad>» para el cliente y «Para el equipo: …, hora del negocio»): lo elegido se compara con la línea del cliente, el cupo con la del equipo (sin sede, igual que su SQL) y «mañana» se resuelve en la zona del cliente. **Estado: desplegado en `reuniones` el 2026-10-28** (con respaldo en `scripts/.n8n_backups/`; `errorWorkflow` y `binaryMode` intactos).

**Reuniones sin correo ni calendario no guardaban NINGUNA reunión (regresión del 2026-10-26, §66).** Visto con VISIT360 (360world, de pago, sin Google ni Microsoft): el asistente confirmaba «Su reunión ha sido registrada correctamente» y `scheduled_appointments` seguía vacía; el negocio no tenía ni una reserva desde que existe el modo `no_email`. Causa: `EXTRACT_CONFIRMATION_TEMPLATE` de reuniones solo reconocía la confirmación con el ancla **más** «Plataforma: Google Meet» o «Invitación enviada a», y en modo `no_email`/`demo` `BOT_PARSE_RESPONSE` quita justo esas dos líneas **antes** de guardar la respuesta en la memoria (el extractor lee de ahí). `has_confirmation_block` salía falso, `If6` cerraba la rama y la reunión se perdía en silencio (misma clase que el 2026-08-17, ejecución 11742). Arreglo `MEETING_NO_EMAIL_BLOCK_2026_10_28` (`scripts/n8n_meeting_no_email_extractor_2026-10-28.mjs`): la línea «Reunión agendada: <aaaa-mm-dd> a las <hh:mm>» cuenta como segunda marca (ojo: `normalizeText` ya cambió los «:» por espacios, la expresión se escribe contra el texto normalizado). El ancla se sigue exigiendo y `is_template_valid` no se toca porque ningún nodo lo lee (solo `If6` mira `has_confirmation_block`). Verificado en vivo: la reunión de Valeria Ortiz quedó guardada (29/10 10:00, ciudad Quito, `metadata.scheduling_mode = no_email`). Pruebas: `tests/features/meetingNoEmailExtractor.test.mjs`. **Citas no tiene esta exigencia** (su ancla no pide Meet ni invitación).

**Límites que siguen (los dos primeros se resolvieron en §76).** (1) ~~La ventana de la agenda es de unos 7 días~~: ahora es de 30 días (§76). (2) ~~Una reunión guardada en modo `no_email` queda con `email = NULL`~~: ahora se guarda el correo que el motor tiene del lead (§76). (3) Un 👍 u otro mensaje de **solo emojis** no se responde **a propósito**: `Detect if it is only emojis` → `emojis check` → «No Operation». No es un fallo.

## §76 — Disponibilidad a 30 días, datos opcionales que no bloquean y correo guardado sin credencial · 2026-10-28

Decisiones de producto del 2026-10-28 y lo que se hizo para cumplirlas. Todo desplegado: `qualification-runtime-api` **v34** (`--no-verify-jwt`), migración `20261028120000` y los parches de `citas` (189 nodos) y `reuniones` (191), con respaldo en `scripts/.n8n_backups/`.

**1. Ventana de disponibilidad de 30 días** (`scripts/n8n_availability_window_2026-10-28.mjs`, marcadores `AVAILABILITY_WINDOW_2026_10_28` y `AVAILABILITY_CONTEXT_DAY_2026_10_28`).
- *Antes:* el motor devolvía los seis primeros días abiertos (`computeFreeSlots`: `maxDays 6`, `horizonDays 14`) y `BOT_BUILD_REQUEST` le decía al modelo «solo puedes ofrecer y aceptar estas horas». Con hoy = miércoles 28/10, una cita para el jueves 12/11 se rechazaba con «esa fecha no está disponible» aunque el día estuviera vacío. Era una regla nuestra, no del modelo: **cambiar de modelo no la habría resuelto**.
- *Ahora:* `freeSlots.window` (`AVAILABILITY_WINDOW_DAYS = 30`, constante del motor) trae `list` (los días completos, para el código) y `text` (una línea por día en rangos de hora de inicio, `renderAvailabilityWindow` en `_shared/agenda-slots.ts`, unos 25 tokens por día). La lista corta de seis días sigue siendo lo que el asistente **ofrece**; lo que **acepta** es cualquier hora libre de la ventana.
- El resolutor determinista del día pedido (`slotDayFrom`, que fija «EL CLIENTE ELIGIÓ… ESA HORA ESTÁ LIBRE») busca en la ventana y ahora entiende «12 de noviembre», «jueves 12» y `dd/mm`; «jueves» a secas sigue siendo el próximo jueves. Una fecha más allá de la ventana recibe su propia frase («solo se agenda hasta el jueves 26 de noviembre») y un día cerrado o lleno ofrece las horas libres más cercanas.
- **Trampa que apareció al alargarla (C24):** con la ventana larga, el contexto «a las 10:30» tras «el jueves 12 de noviembre no está disponible…» se resolvía al **primer** jueves de la ventana (29/10). Ahora, si el mensaje anterior del asistente nombra **una sola** fecha concreta, esa manda; con varias (una lista de días) se conserva la regla de un único día de la semana. La guarda de fecha elegida (§75) ya había atrapado ese error antes del arreglo.
- Verificado en vivo: C22 (12/11 10:00, fuera de la lista corta) se agenda; C23 (3/12, más allá de 30 días) responde «solo podemos agendar hasta el jueves 26 de noviembre» y agenda el 26/11; C24 (12/11 10:00 ocupada) ofrece las horas cercanas del mismo día y agenda las 10:30. Pruebas: `tests/features/agendaSlots.test.mjs`, `availabilityWindow.test.mjs`.

**2. Un dato opcional no bloquea** (`qualification-runtime-api` + migración `20261028120000_booking_without_required_contact.sql`).
- Había **dos candados** de «al menos un medio de contacto»: `leadFieldProgress` promovía a obligatorio el primer campo de contacto habilitado, y `authorize_qualification_booking` exigía `v_contactable` (correo o teléfono recibido). Con solo el nombre, el asistente confirmaba la cita y **la reserva no se guardaba** (C03). Se quitaron ambos; `contactable` se sigue devolviendo como dato informativo.
- Efecto: el teléfono opcional se pide una vez en el mensaje agrupado y, si no lo dan, se omite. **En reuniones el correo y la ciudad siguen siendo obligatorios** (los exige la misma función y `leadFieldProgress`): aunque el negocio no tenga correo conectado, un asesor que entra al chat puede ver los datos y agendar a mano. `wantsToDeclineField` además entiende rechazos largos («prefiero no dar mi número de teléfono»).

**3. El correo del lead se guarda aunque no haya credencial** (`scripts/n8n_lead_email_fallback_2026-10-28.mjs`).
- El extractor lee el correo de la **confirmación**, y la plantilla de un negocio sin correo conectado no trae esa línea: la fila quedaba con `email = NULL` aunque el cliente lo dio. Ahora `Does that appointment already exist?` devuelve también `lead_email` (el último correo que el motor guardó para esa conversación, de `lead_request_values`) y `create new appointment` lo usa cuando la confirmación no trae uno. Parámetro de la conversación: `$6` en citas, `$5` en reuniones. Verificado en vivo: 360world (VISIT360, modo `no_email`) y Prodeseg Test guardan `soporte@simpliaconsulting.com`.

**4. Hallazgos del entorno (no son fallos de estas correcciones).**
- **Test 4 (reuniones, de pago, Microsoft conectado):** `Create an event` devuelve **404** (Graph `POST /me/events`; típico de una cuenta sin buzón de Exchange). La ejecución se corta ahí: el cliente ya recibió «registrada correctamente», pero **no hay fila ni evento**. n8n avisa por `errorWorkflow`, el cliente no. Es la misma clase que el §75 (la confirmación sale antes de crear nada). Pendiente de decisión: si el evento falla, guardar la reserva igual y avisar al cliente y al asesor (degradar como `no_email`) en vez de perderla.
- **R08 (Test 4) no es evidencia:** su persona se negó a dar identificación y edad, que ese negocio exige.
- Los escenarios con fechas literales llevan `keepDates: true` (C22–C24, P07, R08); el arnés reancla el resto a los próximos 7 días.

**Pendientes y límites que quedan.** (a) ~~El caso del calendario roto de arriba~~: resuelto el mismo día en §77. (b) El modelo a veces se contradice sobre una hora concreta («15:00 no está disponible» y luego «sí está disponible»); ahora lo corrige el resolutor de código cuando el cliente nombra día y hora, pero no hay guarda para frases sueltas. (c) La ventana es una constante (30) en el motor, no una opción por negocio. (d) Cambiar de modelo (p. ej. un GPT más nuevo) exige correr la batería completa con el modelo nuevo antes: el modelo del bot está en `BOT_OPENAI_CHAT` y el del clasificador de opciones en `qualification-runtime-api`; hoy ambos son `gpt-4.1-mini` (`docs/qualification/COMPARATIVA_MODELOS_2026-10-14.md`).

## §77 — Calendario roto: la reunión se guarda y se avisa; desconectar correo y calendario desde la app · 2026-10-28

Cierra el hallazgo abierto de §76. Todo desplegado: `qualification-runtime-api` **v35**, `organization-integrations-api` **v144**, `google-calendar-oauth-callback` v55, `microsoft-oauth-callback` v10 (todas con `--no-verify-jwt`, bandera leída en vivo), `reuniones` (191 nodos) y el frontend en el Worker `simplia-leads-saas`.

**1. Si el calendario falla, la reunión se guarda igual** (`scripts/n8n_calendar_failure_degrade_2026-10-28.mjs`, marcador `CALENDAR_FAILURE_2026_10_28`).
- *Qué pasaba:* con la suscripción de Microsoft vencida (Test 4), `Create an event` devolvía 404, la ejecución se cortaba y la reserva no se guardaba, aunque el cliente ya tenía «Su reunión ha sido registrada correctamente». Le puede pasar a cualquier negocio: token vencido, suscripción cancelada, cuenta sin buzón.
- *Por qué basta con un nodo:* en reuniones **solo `Create an event` va antes de guardar la reserva** (`create new appointment`); los correos (`Send meeting link`, `Send business notification`) van después y ya degradan sin lanzar error. En citas la reserva se guarda antes que los correos, así que no lo necesita.
- *Qué hace ahora el nodo si el proveedor falla* (Google o Microsoft, cualquier error, incluida una fecha mal formada): (1) devuelve un evento vacío con la misma forma que en `no_email` más `calendar_error`; (2) manda al cliente un aviso honesto («no pudimos generar la invitación automática… un asesor le compartirá el enlace antes de la hora»), porque la confirmación ya salió diciendo «invitación enviada»; (3) deja una **nota privada en la conversación de Chatwoot** (la ve el asesor donde ya atiende y no depende de la credencial rota: por correo no se puede avisar, es justo lo que falló); (4) llama a `qualification-runtime-api::record_calendar_failure`, que escribe `integration_project_ids.metadata.calendar_failure` (`at`, `provider`, `message`, `conversationId`) para el aviso fijo de la app. La fila queda con `metadata.calendar_error`.
- *Trampa que casi pasa:* `calendarProvider` estaba declarado dentro del `try` y no existe en el `catch`; el registro del fallo se enviaba con un `ReferenceError` que el `try` interno tragaba, o sea **nunca**. Lo atrapó la prueba (`tests/features/calendarFailureDegrade.test.mjs`); el `catch` toma el proveedor de `Variables`. Regla: dentro de un `catch` solo se puede usar lo que se declaró fuera del `try`.
- `record_calendar_failure` va antes del chequeo de etapa del motor, así que funciona también en un negocio sin versión publicada. Reconectar (los dos callbacks de OAuth) o desconectar borran `calendar_failure`.
- *Aviso en la app:* `SchedulingModeBanner` (barra roja fija para quien administra el negocio) y una alerta arriba de `/integraciones` → Correo y Calendario, hasta reconectar o desconectar. El estado de `getStatusForOrg` trae `calendarFailure`.

**2. Desconectar correo y calendario desde la app** (`organization-integrations-api::disconnect_email_calendar_provider`; `/integraciones` → Correo y Calendario → «Desconectar correo y calendario»).
- Borra del vault **todas** las claves de ese proveedor (`PROVIDER_SECRET_KEYS`: Google = client id, client secret y refresh token; Microsoft = client id, client secret, tenant id y refresh token), deja `integration_project_ids.metadata.status = 'disconnected'` (sin cuenta conectada ni último fallo) y, si el otro proveedor sigue conectado, lo deja como activo (`providersAfterDisconnect`). Solo administradores del negocio, auditado en `organization_action_log`.
- Efecto: el negocio pasa a agendar en modo `no_email` (§66): guarda la cita o reunión en el dashboard sin evento ni correos, y `SchedulingModeBanner` lo explica. No bloquea nada: el correo y el calendario son opcionales desde el 2026-10-26.
- **La clave de OpenAI del bot (`openai_api_key_bot`) NO se puede quitar desde aquí, a propósito**: sin ella el asistente no responde. La prueba `emailCalendarDisconnect.test.mjs` vigila que ninguna acción de desconexión la mencione.
- Solo está en `/integraciones`; `ConnectStep` (onboarding) no recibe `onDisconnect`, así que ahí no aparece.
- *Credencial legacy en n8n:* hasta 2026-07 el callback de Google creaba una credencial por negocio en n8n (`external_project_id`); hoy el bot lee todo del vault y esa credencial no se usa. Desconectar no la borra.

**3. Verificado en vivo.** P07 (VISIT360, sin correo conectado): reunión a 15 días (jueves 12/11 10:00) agendada y guardada con el correo del lead. Test 4 (Microsoft con la suscripción vencida) probado con R02 tras el despliegue (resultado en el informe del 2026-10-28).

## §78 — Lo que el cliente dice se conserva y una derivación se retoma, para todos los negocios · 2026-11-04

**Qué pasó.** El dueño de PRODESEG probó su asistente (conversación 8, cuenta 186609) y nunca llegó a agendar, aunque lo pidió. Su configuración estaba bien: en la ruta de cotización, «Seguro Médico» sí lleva a la Pregunta 4. El asistente nunca entró a esa ruta.

| # | Cliente | Asistente | Causa |
|---|---|---|---|
| 1 | `/start` + «Hola, estoy buscando un seguro» | Bienvenida genérica | §69: `/start` delante convertía todo en saludo |
| 2 | «Estoy buscando un seguro médico» | Eligió «Quiero asesoría» en una P1 que nunca mostró | §63: el clasificador podía consumirla |
| 3 | «Seguro médico» | Volvió a preguntar y derivó | Nombrar lo que busca contaba como intento fallido |
| 4 | — | «Ya le avisé a nuestro equipo», sin nadie a quien avisar | Sin fila de avisos: `no_recipient` |
| 5 | «necesito una cotización para mi vehículo» | Siguió derivado e inventó «marca, modelo, año» | Solo «agendar» o «no quiero asesor» deshacían la derivación |
| 6 | «Quiero agendar una cita» | Volvió a P3, donde todo deriva: bucle | §72 reabría la pregunta donde derivó, llegara o no a agenda |

**Por qué «arreglo uno y se daña otro».** Los fallos 1, 2 y 6 vienen de arreglos anteriores, cada uno validado contra un solo negocio. El flujo es compartido: cada parche llega a todos al instante. Evidencia del 2: en 40 días hubo 12 elecciones en una P1 sin mostrar; las 8 del código son correctas y las 4 del modelo son adivinanzas o dudosas («Recibir notificaciones por correo» agendó en Test 100).

**Qué cambió, sin ninguna regla por negocio:**

- **Motor** (`_shared/qualifying-runtime.ts` y su espejo): `state.mentions` guarda las palabras del cliente que nombran una opción de una pregunta posterior, y se usan al llegar a ella. Solo etiquetas completas, sin negación, sin números y sin opciones tipo «Otro»; un «2» de P1 nunca elige en P2. `canReachBooking` y `resolveReentry` calculan a dónde se puede volver, recortando `path` y recalculando `captures` para que no queden datos de la rama abandonada. Una opción redactada como negación («No estoy seguro») solo se elige con su texto exacto, y `state.handoffReason` guarda el motivo.
- **Política de turnos** (`_shared/qualification-turn-policy.ts`, nuevo y puro: lo usan el runtime y el simulador). Pregunta sin mostrar: solo la consumen las palabras del cliente; un número no elige nada y **el modelo no se consulta**. Pregunta mostrada: código → mención → modelo, y el modelo solo cuenta con `confidence: high`.
- **Retomar una derivación:** se dispara al pedir agendar, al decir que no quería un asesor, o al nombrar una opción de la ruta (esto último no si pidió una persona). Vuelve a la última pregunta visitada que llega a agenda, **nunca elige la opción por el cliente** porque es un dato suyo, y lo hace dos veces como máximo. Después responde `booking_unreachable`: el equipo coordina, sin volver a preguntar.
- **`/start`:** se quita y se clasifica el resto, en `classifyFirstMessage` y en su copia de n8n.
- **n8n** (`scripts/n8n_conversation_reentry_2026-11-04.mjs`, `scripts/n8n_model_questions_and_effort_2026-11-04.mjs`): textos de `QUALIFICATION_DIRECT_REPLY`; en derivación `BOT_BUILD_REQUEST` prohíbe inventar requisitos y plazos, y `BOT_PARSE_RESPONSE` quita cualquier pregunta del modelo mientras haya una pendiente.
- **Aviso al equipo** (`qualification-handoff-dispatcher`): `doubts_email` → `bot_events_email` → correo del dueño; `notify_doubts = false` se sigue respetando.
- **Modelo en datos:** `billing_settings.bot_model`, con `qualification_runtime_rollouts.bot_model` por encima para un negocio. El runtime lo devuelve a n8n, con `gpt-4.1-mini` de respaldo. **`gpt-6-luna` se evaluó y no se adoptó** (2026-11-05): redacta su propio rechazo en vez de usar la plantilla y el lead no queda en `desinteresado`. Todos siguen con `gpt-4.1-mini`. Datos en `docs/qualification/COMPARATIVA_MODELOS_2026-11-04.md`.

**Trampas que encontró este trabajo:**

1. **El despachador facturaba toda derivación con correo enviado.** Agregaba `interesado` sin condición, lo que anulaba en silencio `HANDOFF_SQL_2026_10_19` para cualquier negocio con correos configurados. Solo agregar el correo del dueño como respaldo habría puesto a PRODESEG a facturar SQLs falsos. Ahora sigue la misma regla que n8n, y no toca las etiquetas si el cliente ya retomó.
2. **El simulador no ve lo que redacta el modelo.** Con todo en verde, la primera conversación real mostró a `gpt-4.1-mini` leyendo «estoy buscando un seguro» como consulta y escribiendo su propia pregunta encima de P1. Por eso una pregunta sin mostrar ya no llega al modelo. La QA en vivo sigue siendo necesaria.
3. **Un número a una bienvenida derivaba.** En Test 100, un «2» sin ninguna pregunta visible elegía «Necesito orientación primero» (conversación 11). Mismo arreglo.
4. **`supabase functions deploy` no despliega sin `--yes` cuando corre un agente:** responde un error dentro de un JSON. Comprobar siempre la versión viva después.
5. **`TaskStop` detiene el envoltorio de un proceso en segundo plano, no sus hijos.** Un `node` de la QA siguió escribiendo a PRODESEG, y el resto del guion siguió corriendo en paralelo con la corrida nueva: mensajes de más, reservas duplicadas y latencias contaminadas. Tras detener una corrida, comprobar que no quede ningún proceso, y usar un candado en el guion.
6. **Una reunión confirmada con la fecha en palabras no se guardaba** (`scripts/n8n_meeting_confirmation_long_date_2026-11-05.mjs`, solo reuniones). En un negocio sin correo conectado (§66) no están «Plataforma» ni «Invitación enviada a», así que la única segunda marca del extractor era la línea «Reunión agendada» con fecha ISO (§75). El modelo escribió «jueves, 5 de noviembre de 2026 a las 10:30»: el cliente recibió «registrada» y no se creó ninguna fila, sin ningún error (testpayhone, conversación 25, ejecución 93415). Ahora también vale «Para el equipo: 2026-11-05 a las 10:30», que sigue en ISO y es la fecha que se guarda. Lo encontró la QA en vivo, no el simulador, que se detiene al pedir datos. Comprobado después en vivo: fila guardada y etiqueta `cita_agendada`. Citas no tiene el problema: reconoce la fecha en cualquier formato.

**Cambiar de idea (2026-11-05, `planRouteChange` en `_shared/qualification-turn-policy.ts` y `resolveRouteChange` en el motor).** «busco un seguro médico» tras elegir vehicular se respondía, pero seguía pidiendo la placa. Ahora la ruta sigue al cliente, tanto durante los datos como en una pregunta:

- **Qué lo dispara:** un deseo claro («quiero», «busco», «prefiero», «mejor», «en realidad») más el nombre completo de otra opción de una pregunta ya respondida. En una pregunta de texto libre solo cuentan las palabras de cambio, porque su respuesta puede nombrar una opción de paso.
- **Qué no lo dispara:** una etiqueta suelta, que puede ser el valor de un dato; una pregunta («¿y el médico qué cubre?»); una negación, y pedir una persona.
- **Qué hace:** vuelve a esa pregunta, recorta la ruta, recalcula las capturas, borra los datos que solo aplicaban a la rama abandonada (`forgetAbandonedRouteValues`) y pide lo que falte de la nueva, dos veces como máximo por solicitud. Conserva nombre, correo y lo demás que siga aplicando.
- **Producto de la reserva:** salía de lo que redactó el modelo, que lee todo el historial. Ahora manda lo que el cliente eligió (`productoDelMotor` en `EXTRACT_CONFIRMATION_TEMPLATE`, `scripts/n8n_route_change_2026-11-05.mjs`), y `knownFields` lleva «producto de interés». Sin preguntas filtro no cambia nada.

Comprobado en vivo en Prodeseg Test (conversación 96): de vehicular a médico durante los datos, «Perfecto, cambiamos a Médico», sus preguntas, reserva y fila con producto Seguro Médico. Que deje de pedir la placa se prueba solo en el simulador con el árbol real de PRODESEG, porque ningún negocio de prueba tiene datos por ruta.

**Pedir una persona gana en cualquier etapa (2026-11-05).** Mientras el cliente daba su nombre o sus datos, `qualification-runtime-api` respondía dentro de esas ramas y nunca llegaba al motor: el modelo contestaba que alguien le atendería y nadie recibía aviso (Prodeseg Test, conversación 97). Es la misma falsa promesa del fallo 4 de la tabla. Ahora esa petición se resuelve antes que cualquier rama. `state.handoffFromData` recuerda que venía de los datos, así que pedir agendar después vuelve a los datos sin repetir ninguna pregunta; un negocio sin preguntas filtro vuelve a `bypass`. Comprobado contra el motor desplegado, sin modelo: pasa a `handoff` con motivo `human_request`.

**Texto inexacto en el aviso, sin corregir:** `queue_qualification_handoff` dice «el visitante solicitó atención de una persona» siempre que no había pregunta activa, también cuando eligió una opción que deriva. Solo afecta al texto del correo: las etiquetas usan `state.handoffReason`.

**Protección** (detalle en `docs/qa/CONTRATO_CONVERSACIONAL.md`): simulador en `npm run check` con los árboles reales de todos los negocios (con el código anterior fallan 18 de 20 conversaciones fijas y 76 reglas), monitor diario `conversation_health_findings()` —que desde el 2026-11-05 también reporta confirmaciones sin reserva— y despliegue con respaldo `scripts/n8n_guarded_deploy.mjs`. **Todo parche de n8n debe pasar por ese script de ahora en adelante.**

**Desplegado:** migraciones `20261104120000` y `20261105120000`, `qualification-runtime-api` v39, `qualification-handoff-dispatcher` v5, `cron-heartbeat-monitor` v22, y citas y reuniones sin cambios en el número de nodos (189 y 191).

## §79 — Mapa de la conversación: una decisión por etapa y tipo de mensaje, para todos los negocios · 2026-11-05

**Referencia vigente: `docs/qualification/MAPA_DE_LA_CONVERSACION.md`.** Aquí queda lo que se tocó en n8n y por qué.

**Por qué.** Los fallos aparecían de uno en uno. Al recorrer cada etapa con todo lo que un cliente escribe, salieron de golpe: «hola» en la Pregunta 2 de PRODESEG elegía Seguro de Hogar y lo calificaba, dos «gracias» derivaban y mandaban correo, una pregunta abierta guardaba «no me interesa» como respuesta, un «gracias» podía quedar guardado como la ciudad y «no me interesa» nunca llegaba a `desinteresado`. No se puede saber si les pasó a clientes reales: el motor no guarda el mensaje en los turnos `ask`.

**Fase 1, desplegada.** El motor decide (`_shared/visitor-message.ts`, `planVisitorTurn`, `fieldFillerKind`, `asksForPerson`) y n8n redacta. `scripts/n8n_conversation_map_2026-11-05.mjs`, marca `CONVERSATION_MAP_2026_11_05`:

| Nodo | Cambio |
|---|---|
| `QUALIFICATION_RUNTIME_ADVANCE` | Acciones directas nuevas: `declined_interest`, `postponed`, `no_booking_to_manage`. La copia de `classifyFirstMessage` deja de leer «cancelar mi cita» como pedir una cita |
| `QUALIFICATION_DIRECT_REPLY` | `PLANTILLA_NO_INTERES` leída del prompt publicado, `KIND_PREFIX` según `messageKind`, «Disculpe las molestias» si `reason === 'complaint'`, y un texto propio para reformular una pregunta abierta, que no tiene opciones que nombrar |
| `PIPELINE_STAGE_MATCHER` | `declined_interest` → `desinteresado`, después de la comprobación de derivación: con una persona ya avisada se queda `tiene_dudas` |
| `BOT_BUILD_REQUEST`, `BOT_PARSE_RESPONSE` | `reason === 'manage_booking'` se trata como `booked`: no invita a agendar otra al final |

**Orden de despliegue: n8n primero, función después,** para que n8n ya sepa redactar lo que el motor empiece a mandar.

**Hallazgos al revisar la primera versión, antes de desplegar:**

- **Una lista de frases para «queja» se comía respuestas reales.** «Mi sistema no funciona» es lo que el cliente necesita. Ahora una queja solo cuenta si es el mensaje completo (`COMPLAINT`, anclada).
- **«Necesito ayuda con un seguro vehicular» habría perdido la respuesta** si toda duda ofreciera una persona. Solo ofrece la duda sin nada más (`standsAloneAsDoubt`). «Tengo dudas sobre los deducibles» se responde.
- **«Persona» a secas deriva, salvo que una opción lleve esa palabra entera.** «Persona natural» es muy común en Ecuador, y derivar ahí habría sido un fallo nuevo.
- **«3» a «¿Cuántas personas?» se rechazaba** y, repetido, derivaba (`pregunta_7` de Prodeseg Test). Un dígito suelto sigue sin valer frente a «Describa su necesidad».
- **Una lista de palabras «que no son errores de escritura» no alcanzaba.** La prueba de palabras comunes encontró «costo» → Costa, «tierra» → Sierra y «medio» → Médico. Se reemplazó la lista por una regla: a menor longitud, menos cambios admitidos. Lo que queda sin leer va al clasificador.
- **La oferta de una persona duraba 30 minutos:** un «sí» a cualquier otra cosa derivaba. Ahora solo vale para el mensaje siguiente.
- **Insistir en agendar derivaba** a la tercera vez, por contar como respuesta equivocada.

**Trampa de `verify:n8n`.** Dos reglas §78 buscaban `'booking_unreachable']` y `routeChangedLine, transitionLine` literalmente, y fallaron al ampliar esas líneas. Fallaban por cómo estaban escritas, no por el comportamiento. Una regla de verificación debe buscar lo que importa, no la forma exacta.

**Comprobado en vivo, sin modelo:** 22 mensajes directos al motor en una conversación ficticia de Prodeseg Test, con 0 avisos al equipo, el nombre guardado bien y sin restos en la base: `docs/qa/evidencia_mapa_conversacion_2026-11-05/fase1_motor_vivo.txt`. Con el código anterior fallaban 26 pruebas: `fase1_pruebas_en_rojo_antes_de_corregir.txt`, misma carpeta.

**Desplegado:** `qualification-runtime-api` v40, y citas y reuniones sin cambios en el número de nodos (189 y 191). Commit `54fc655`.

**Fase 2, desplegada.** Que siempre siga lo más lógico. `scripts/n8n_conversation_map_fase2_2026-11-05.mjs`, marca `CONVERSATION_MAP_FASE2_2026_11_05`:

| Nodo | Cambio |
|---|---|
| `QUALIFICATION_DIRECT_REPLY` | El aviso de derivación agrega «Si prefiere agendar ahora mismo, dígamelo y seguimos por aquí» cuando `bookingAvailable` es verdadero |
| `BOT_BUILD_REQUEST` | Si un derivado pregunta si puede agendar, el modelo puede decir que sí. Tenía prohibido ofrecer agendamiento y habría contradicho el aviso |

El resto vive en el motor: `planHandoffReentry` (también cubre a los descartados y guarda lo que nombran), `planAfterBooking`, `canResumeBooking`, `extractHeldValues` y `withoutHeldValues`.

**Hallazgos al construirlo:**

- **Un nombre, un teléfono y un correo ocupaban el lugar de «quiero cotizar».** El emparejador admite hasta 6 palabras con contenido, y con los datos se pasaba, así que no se elegía nada. Lo que quiere el cliente se lee sin sus datos, y solo el paso de datos lee el mensaje completo.
- **«Ana Pérez» a secas no se guarda como nombre.** «Toyota Corolla» también lo parece. Solo si se presenta («soy Ana Pérez»). Como máximo se le pide el nombre una vez más, que no hace daño.
- **Guardar directo en `lead_request_values`,** no en el estado: `record_qualification_field_turn` rechaza datos mientras la solicitud está activa, y `leadFieldProgress` y `authorize_qualification_booking` leen filas sin importar quién las escribió.
- **A un descartado no se le puede prometer que alguien coordinará:** nadie fue avisado. `booking_unreachable` solo aplica a una derivación real.
- **Cambiar de ruta sí conserva lo que aplica.** Antes se borraban las menciones, y pasar de asesoría a cotización volvía a preguntar el producto. Quedan como menciones y solo cuentan donde la ruta nueva pregunte. Efecto: «Quiero cotizar un seguro vehicular» y luego «mejor quiero asesoría» deriva de inmediato, porque en asesoría esa opción deriva.

**Trampa de esta sesión:** un heredoc (`cat <<'EOF'`) degradó `"\s+"` a `"\s+"` dentro de un `RegExp` armado con texto, y `withoutHeldValues` dejó de quitar el nombre sin ningún error. Se notó solo por probar las frases una por una. Usa `Write` o `Edit` para código con barras invertidas.

**Comprobado en vivo, sin modelo:** 20 comprobaciones con la derivación y la reserva simuladas escribiendo el estado, para no mandar correos: `docs/qa/evidencia_mapa_conversacion_2026-11-05/fase2_motor_vivo.txt`. Sin avisos al equipo, sin eventos de facturación y sin restos en la base.

**Desplegado:** `qualification-runtime-api` v41. Commit `1552089`.

**Fase 3, desplegada.** Trazabilidad en la app, para todos los negocios. Migración `20261105140000`, y en n8n `scripts/n8n_lead_link_in_booking_email_2026-11-05.mjs`: `Business Meeting Email` y `Business Appointment Email` ganan un botón «Ver datos del lead» (`?tab=chats&conversation=`), el mismo enlace que ya llevaba el correo de derivación. Sin correos nuevos.

**Hallazgo: «Marcar SQL» no aparece.** `qualification-runtime-api` no respondía a la consulta previa de CORS, así que `human_eligibility` fallaba en el navegador. Se notó por el error en consola al probar la ficha en un navegador real. **Corregido el mismo día (v44), y lo que se anotó aquí estaba incompleto:** el botón también exige una hora de corte en `qualification_billing_cutovers`, y ningún negocio la tiene, así que sigue oculto (`new_rule_not_active`, comprobado en vivo). Crear esa hora cambia la regla de cobro de ese negocio, de etiquetas a eventos explícitos, y `docs/qualification/ROLLOUT.md` dice que solo se hace al aprobar el criterio. Esa es la decisión pendiente, no el CORS.

**Comprobado:** `scripts/qa/ui-smoke-lead-card.mjs` en producción, como el dueño de Prodeseg Test y sin cambiar datos, con la lista, la ficha, el recorrido, el enlace del correo y el teléfono (`docs/qa/evidencia_mapa_conversacion_2026-11-05/fase3_capturas/`). Las funciones nuevas se probaron con datos reales de 4 negocios.

**Desplegado:** migración `20261105140000`, `qualification-handoff-dispatcher` v6, `cron-heartbeat-monitor` v23, frontend y ambos workflows. Commit `32adca9`.

**Fase 4, desplegada.** Que ningún cliente se quede sin respuesta. `scripts/n8n_no_customer_left_2026-11-05.mjs`, marca `NO_CUSTOMER_LEFT_2026_11_05`, migraciones `20261105150000` y `20261105160000`:

| Nodo | Cambio |
|---|---|
| `BOT_PARSE_RESPONSE` | Si OpenAI rechaza la petición o responde vacío, escribe al cliente y registra `model_failed` antes de lanzar el error |
| `ASSISTANT_FAILURE_NOTICE` (nuevo) | Salida de error de `BOT_OPENAI_CHAT`: lo mismo cuando la llamada ni siquiera responde |
| `AUDIO_FAILURE_NOTICE` (nuevo) | Salida de error de `Download Audio1` y `BOT_WHISPER_TRANSCRIBE`: le pide que lo escriba y registra `audio_failed` |
| `OUT_OF_HOURS_NOTICE` (nuevo) | Rama falsa de `Does it meet the schedule?`, junto al NoOp. Calcula la próxima apertura y avisa solo si el motor responde `notify: true` |

Todos registran con `record_assistant_incident` en `qualification-runtime-api`, que va antes de leer la etapa del motor para que también aplique a un negocio sin versión publicada. `Agent?` y `activation schedule` no cambiaron.

**Por qué el error sigue su curso:** los nodos vuelven a lanzarlo para que `Technical Support Simplia Leads` avise a Simplia. `continueRegularOutput` sigue vetado, porque enmascararía el fallo. **Una ejecución fallida no se reintenta,** así que no hay disculpas repetidas: la cola durable solo reintenta si n8n no acepta el evento, y el `Webhook` responde al recibir (`onReceived`).

**Hallazgos al construirlo:**

- **La primera versión de `leads_to_attend` marcaba de más.** Soltaba el incidente solo con un turno posterior en `qualification_turns`, pero la etapa de datos escribe en `qualification_field_turns` y tras reservar no se escribe nada. Un lead ya atendido habría seguido como «El asistente no pudo responder» hasta 3 días. Ahora mira `cw.messages_v2`: un mensaje saliente después del incidente, con 30 segundos de margen para no contar el aviso mismo (`20261105160000`).
- **El aviso mandaba a la pestaña equivocada.** La clave de OpenAI está en «Cuenta y objetivo», no en «Disponibilidad». Hay una prueba que lo vigila. `CLAUDE.md` decía lo mismo desde que se movió.
- **«Ya lo estamos revisando» prometía de más.** Ahora dice que Simplia recibió el aviso, que es lo que se sabe.
- **Las pruebas que compilan `BOT_PARSE_RESPONSE` entero deben usar `AsyncFunction`.** Ahora tiene `await` en su nivel superior, que n8n permite, y `new Function` lo rechaza.
- **Tiempo de respuesta:** 48 segundos con 20 de espera. El modelo son 2. Desglose en el manual §20.

**Trampa de esta sesión:** un reemplazo que contenía `$'` en `String.replace` insertó el final del archivo en mitad de `bookingGuards.test.mjs`, porque ese es un patrón especial. Usa una función como reemplazo, o `Edit`.

**Comprobado en vivo, sin modelo:**

- **Motor y base:** 24 comprobaciones sobre el aviso único, el enmascarado de la clave, la lista, la señal de «alguien ya respondió» con una conversación real y la lectura por negocio: `docs/qa/evidencia_mapa_conversacion_2026-11-05/fase4_motor_vivo.txt`.
- **Nodos reales de n8n:** en Test 3 (citas) y testpayhone (reuniones), con el horario cerrado un momento y mensajes por el widget real. Llega un aviso con la hora correcta, el segundo mensaje no recibe otro, el motor no corre y no salta ninguna alerta. Los horarios quedaron como estaban: `fase4_horario_n8n_vivo.txt`.
- **App:** `scripts/qa/ui-smoke-assistant-incident.mjs`, como el dueño de Prodeseg Test, en escritorio y teléfono, y sin aviso en una prueba gratuita: `fase4_aviso_app.txt` y `fase4_capturas/`.
- **PRODESEG real:** un mensaje «Prueba 2» de un tercero, ya con este despliegue, se respondió bien.

**Clave rechazada y audio:** comprobados en vivo la noche del 5-nov, con una clave falsa que OpenAI rechaza con 401, en Test 100 (citas, también con un audio) y testpayhone (reuniones). Una sola disculpa, incidente con la clave enmascarada y alerta a Simplia, con costo $0: `docs/qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md`.

**Desplegado en esa parte:** `qualification-runtime-api` v42, citas 192 nodos y reuniones 194, migraciones y frontend. Commits `21ce3e6` y `b92609b`. **Hoy:** v44, citas 194 y reuniones 196, por lo que encontró la prueba por el chat (al final de esta sección).

**Fase 4, segunda parte: también si falla otra cosa.** Quedaba un hueco real. Si fallaba el motor, la base o un nodo de código, el cliente no recibía nada, y `n8n_error_logs` muestra que pasó en los últimos 45 días: `QUALIFICATION_RUNTIME_ADVANCE` el 13-oct, `BOT_BUILD_REQUEST` dos veces por falta de clave, `Save` por un timeout. `scripts/n8n_no_customer_left_spine_2026-11-05.mjs`, marca `NO_CUSTOMER_LEFT_SPINE_2026_11_05`: los 31 nodos de `SPINE`, todo lo que puede fallar entre `Agent?` y la primera respuesta, llevan su salida de error a `ASSISTANT_FAILURE_NOTICE`. Una prueba recorre el grafo: un nodo nuevo en ese camino sin salida de error la hace fallar. Ningún nodo falla de forma rutinaria en esos 45 días, así que no hay disculpas falsas.

**Comprobado en el n8n real con flujos desechables, porque no se deduce de la documentación:**

| Qué | Resultado |
|---|---|
| Un nodo con `alwaysOutputData` y `continueErrorOutput`, al fallar | **Activa las dos salidas.** La normal recibe `{}`. Seis nodos de la columna lo tienen, entre ellos `BOT_LOAD_MEMORY` |
| Qué rama corre primero | La de más arriba del lienzo. Aviso arriba: `PG falla > Aviso`, y la rama normal no corre. Aviso abajo: `PG falla > Siguiente normal > Después de normal > Aviso` |
| Dónde viene el error | Code: `error`, texto con « [line N]» al final. Postgres: `message`; `error` es un objeto sin `message`. HTTP: `error.message` |
| `$prevNode.name` en la salida de error | Funciona: da el nodo que falló |

**Por eso `ASSISTANT_FAILURE_NOTICE` está arriba de todo (`y = -400`).** Si alguien lo mueve hacia abajo en el editor, el asistente responde sin memoria ni prompt y después se disculpa, sin ningún error. Lo vigilan `verify:n8n` y `noCustomerLeft.test.mjs`. Leer `error?.message` a secas, como hacía el primer parche, habría guardado `[object Object]` en los fallos de Postgres.

**`RAG_SEARCH` también avisa, no degrada.** Tiene `alwaysOutputData`, así que apuntar su salida de error al siguiente nodo lo ejecutaría dos veces y daría dos respuestas. Si falla esa consulta, lo más probable es que la base esté caída.

**Comprobado en vivo con los nodos reales, sin modelo:** se hizo fallar el motor de verdad, dañando el estado de una solicitud de prueba, en Test 100 (citas) y testpayhone (reuniones). El cliente recibe una sola disculpa, la rama normal no corre, queda el incidente con el nodo que falló, soporte técnico registra `Falló QUALIFICATION_RUNTIME_ADVANCE: Request failed with status code 500` y el lead aparece en la lista. Un «hola» normal sigue respondiéndose sin pasar por el aviso. `docs/qa/evidencia_mapa_conversacion_2026-11-05/fase4_columna_n8n_vivo.txt`.

**Dos errores de esa prueba, y una llamada al modelo que no estaba aprobada.** En la primera corrida en testpayhone, la sonda directa usó un texto distinto al del mensaje real. Con ese mensaje el motor no falló, y el flujo llegó al modelo: ejecución #97638, 11 039 tokens de entrada y 69 de salida, **$0.0045** con la clave de ese negocio de prueba. Además, «NO siguió con la rama normal» dio OK porque no encontró la ejecución (`!failed?.x` es verdadero con `failed` nulo). En la segunda corrida, la sonda manda exactamente lo que manda n8n y la comprobación exige haber encontrado la ejecución. **Regla:** una sonda que protege de una llamada al modelo tiene que enviar lo mismo que va a enviar el mensaje real.

**¿La columna hace más lento el flujo? No.** Recién desplegada, los nodos se veían de 3 a 13 veces más lentos: 44.8 s hasta la primera respuesta, sin contar la espera ni el modelo, contra 19 s en la mañana. Había que descartarlo, porque habría empeorado justo la queja de PRODESEG:

| Medición | Resultado | Archivo en `docs/qa/evidencia_mapa_conversacion_2026-11-05/` |
|---|---|---|
| A/B con flujos desechables iguales, con y sin salida de error | 0.083 s por nodo sin ella, 0.093 s con ella: dentro del ruido | `fase4_ab_salida_de_error.txt` |
| `campañas`, que no se tocó, a lo largo del día | De 620 ms a 1419 ms en esa misma franja | `fase4_control_campanas.txt` |
| Con la columna en vivo, tras 12 minutos sin consultas pesadas | **15.1 s**, mejor que en la mañana. `campañas` volvió a 690 ms | `fase4_medicion_en_silencio.txt` |

**Trampa: cualquier carga sobre ese servidor hace más lento el bot de todos los negocios.** Corregido esa misma noche: la lentitud se atribuyó primero solo a las lecturas repetidas de `GET /executions/:id?includeData=true`, que aparecieron y se fueron con ella. Esas lecturas suman, pero la causa de fondo es que **n8n comparte servidor con los cinco Chatwoot de prueba** (al final de esta sección). La prueba por el chat lo volvió a provocar con suites y navegadores, sin leer ejecuciones en bucle. Durante una medición, o con tráfico real, se lee una vez al final, nunca en bucle. Un A/B alternando versiones en el flujo real se bloqueó por permisos y no hizo falta.

**Otra prueba que esto rompió:** `qualificationN8nWiring.test.mjs` exige que `QUALIFYING_ENFORCE_GATE` solo conecte con el motor, para que nada se lo salte. Ahora ignora solo el destino `ASSISTANT_FAILURE_NOTICE`, no todas las salidas de error: si alguien conecta una a otra parte, sigue fallando.

**La prueba final por el chat (noche del 5-nov): cinco fallos que ninguna prueba sin modelo podía ver.** 72 turnos, 14 casos, $0.14: `docs/qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md`. `qualification-runtime-api` v44, `scripts/n8n_qa_chat_fixes_2026-11-05.mjs` (marca `QA_CHAT_FIXES_2026_11_05`), citas 194 nodos y reuniones 196, migración `20261105170000`.

| Fallo | Dónde | Corrección | ¿Comprobado en vivo? |
|---|---|---|---|
| «el primer horario disponible» se guardó como nombre y el cliente leyó «¡Recuerde El!» | `extractPersonName` | Rechaza el vocabulario de agendar y un artículo seguido de minúscula | Sí, al inicio y en la etapa de datos |
| «…un seguro médico para mí» volvía a preguntar «Para mí» | `matchMentionedOptionKey` | Una etiqueta de palabras genéricas cuenta si el mensaje termina exactamente en ella | Sí. «para mi esposa» no la elige |
| Un reintento de la cola procesaba el mismo mensaje dos veces | `BOT_DELIVERY_CLAIM` y `BOT_DELIVERY_FIRST_TIME`, nuevos | La primera ejecución marca la entrega y las demás terminan sin responder | Sí, forzando un reintento real, en los dos flujos |
| «Aún necesito» sobre datos opcionales | `BOT_BUILD_REQUEST` | Con los datos completos, no usar `PLANTILLA_DATOS_INCOMPLETOS` ni `PLANTILLA_DATOS_REUNION_INCOMPLETOS` | Sí, por el chat (M32). Lo redacta el modelo: es un solo caso |
| «¿Desea que revisemos los horarios?» tras listarlos | `BOT_PARSE_RESPONSE` | Con dos horas o más en la respuesta, «¿Cuál horario prefiere para su cita?» | Sí, por el chat (M31 y M32) |

**Cómo se comprobó el reintento:** tras un «hola» real por el widget, se devolvió su fila de `bot_event_deliveries` a `pending`. La cola la reenvió (`attempts` 2, HTTP 200), la ejecución terminó en `BOT_DELIVERY_FIRST_TIME` con `first_time = false`, a los 10 nodos y sin llegar a `Variables`, y Chatwoot no recibió otro mensaje: `docs/qa/evidencia_mapa_conversacion_2026-11-05/qa_chat/arreglos_en_vivo.txt`.

**Por qué esos nodos van antes de `Variables`:** es el primer punto donde se puede cortar sin romper nada, porque `Variables` no lee su entrada. Después no se puede: `Agent?` lee `body` de `Incoming Message?`. La compuerta compara `first_time !== false`, y `onError: continueRegularOutput` deja pasar el mensaje si la consulta falla: un duplicado es mejor que un cliente sin respuesta. `public.claim_bot_event_execution` devuelve `true` sin identificador de entrega (webhook directo) y si la fila no existe. `verify:n8n` exige ese cableado en los dos flujos. **Precio aceptado:** si n8n cae justo después de marcar y antes de responder, el reintento ya no la procesa.

**n8n comparte servidor con los cinco Chatwoot de prueba, y el dueño confirmó que esa es la arquitectura:** en Vultr están n8n y los Chatwoot de prueba, y cada negocio real usa Chatwoot Cloud, como PRODESEG. `n8n-padre` y `chatwoot-test1` a `chatwoot-test5` resuelven a 149.28.111.219. Con 3 suites y 2 navegadores con el panel, que hace más de 50 llamadas a `chatwoot-proxy`, un turno tardó unos 2 minutos con 10 s de espera, y hubo 33 timeouts de Supabase y errores 500 de Chatwoot. Sin los navegadores bajó a 30-40 s. **Esa carga solo la generan nuestras pruebas, pero frena el asistente de todos,** porque n8n es el mismo. El reintento duplicado es efecto de esa carga: las 37 entregas de PRODESEG revisadas tienen `attempts = 1`. Por ahora no se mueve nada: `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md` §14.

**Un mensaje repetido solo se ve en los Chatwoot de prueba.** `Answer 7` tiene `retryOnFail`: en M31 tardó 18 s, Chatwoot creó el #2149, n8n no lo dio por bueno y reintentó, así que la confirmación salió dos veces, con una sola prueba corriendo. En 30 días: PRODESEG, en Cloud, 0 repetidos de 44 mensajes; los negocios de prueba, 9 de 2 300. Quitar el reintento podría dejar un mensaje sin enviar, así que no se cambió.

**La reunión completa, con Google conectado (M31):** fila, evento, invitación y aviso reales, y al cancelar `Delete an event` borró el evento (`status: cancelled` en Google). Una fila cancelada a mano por SQL deja el evento vivo: así quedó la reunión de prueba del 19-nov, ya borrada.

**Los avisos del asistente van al negocio (2026-11-06).** `Resolve Business` hacía `coalesce(ons.cancellation_email, ons.bot_events_email, 'justin.gomezcoello@gmail.com')`, y lo mismo para dudas y errores. PRODESEG no tenía fila, así que «un lead solicita ayuda», «una cita fue cancelada» y «necesita revisión manual» salían de su buzón hacia ese Gmail, con datos de sus leads. Además, en citas el aviso de reserva no le llegaba a nadie sin esa fila; en reuniones sí, porque `Business Meeting Email` usa `notification_email || organizer.email`. Ahora el orden es: lo que configuró el negocio, su dueño, y Simplia solo si no tuviera ninguno, para que el aviso no se pierda. `handoff_email` no cambió: lo resuelve `qualification-handoff-dispatcher`, que ya usaba al dueño. PRODESEG además tiene su fila, con el correo de su dueño.

Migración `20261106120000` (`public.organization_owner_email`, `security definer`, solo `service_role` y el rol de n8n, que es `postgres`) y `scripts/n8n_owner_email_fallback_2026-11-06.mjs`. **La función tiene que existir antes que el nodo:** sin ella, `Resolve Business` falla en cada mensaje de todos los negocios. Por eso va en una función y no leyendo `auth.users` en el nodo: `service_role` no puede leer esa tabla y así no depende de la conexión. Lo vigilan `verify:n8n` y `qualificationN8nWiring.test.mjs`.

**Comprobado:** antes de desplegar, la consulta vieja y la nueva contra los datos reales de los 6 negocios, en los dos flujos: los que tienen correos no cambian, los que no pasan al dueño y ninguna otra columna se mueve (`respaldo_correos_consulta.txt`). Después, un «hola» real en Test 100 (citas) y testpayhone (reuniones), sin modelo: `Variables` recibe al dueño en los cuatro avisos (`respaldo_correos_en_vivo.txt`).

**Sin corregir, a propósito:** las consultas de `pg_timezone_names` tardaron 15 a 19 s bajo carga alta y sin ella no se notan.

**Lo que afirma sin datos (2026-11-06, `scripts/n8n_location_facts_2026-11-06.mjs`; `citas` y `reuniones`, sin nodos nuevos).** `BOT_BUILD_REQUEST`: `LOCATION_FACTS` (reuniones: reemplaza en memoria «no existen sedes físicas», `virtualLine` usa FAQ o información y luego «no tengo una dirección…», plataforma por `calendar_provider` y `scheduling_mode`) y `FACTS_LINE` (ambos: no deducir precios, coberturas ni condiciones). `BOT_PARSE_RESPONSE`: `MODEL_QUESTION_TAIL`, `NO_FAREWELL` y `NO_ADDRESS_FIRST_PERSON`. `RESPONSE_CHUNKER_FINAL`: `EMOJI_NOT_ON_OPTION` y, en citas, `OPTIONS_TOGETHER`. El reemplazo alcanza a las versiones publicadas sin regenerarlas; `onboarding-bre-api` v165 ya compila el texto nuevo. Regla de `verify:n8n` en la §79. Resultados: [reporte](docs/qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md#lo-que-dice-sin-datos-corregido-2026-11-06).
