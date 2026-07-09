# Integración n8n — bot conversacional multi-negocio

Este documento existe porque el workflow que describe **no vive en este repositorio**: corre en una instancia de n8n externa y su única fuente de verdad escrita es este archivo. Si en el futuro alguien pega el JSON exportado del workflow para pedir una auditoría, el punto de partida es comparar ese JSON contra lo descrito aquí, no reconstruir el contexto desde cero.

> Ver [PROJECT_STATUS.md, sección 11](PROJECT_STATUS.md#11-jobs-periódicos-cron-y-cómo-se-mantiene-viva-la-data) para cómo esta parte "en vivo" (`public.*`) se relaciona con el archivo histórico (`cw.*`).

---

## 1. Qué es y qué hace

Workflow de n8n (nombre de referencia: **"TESTS Onboarding Appointment scheduling / CITAS MULTITENANT"**) que actúa como el bot de atención conectado a la cuenta de Chatwoot de cada negocio. Por cada conversación entrante:

1. Decide en qué etapa del embudo está el lead y qué responder (LangChain + OpenAI).
2. Guarda memoria de la conversación (`n8n_chat_histories`, nodo `Postgres Chat Memory1`).
3. Extrae y guarda datos del lead (nombre, teléfono, email, ciudad, edad, identificación) a medida que la conversación los revela.
4. Agenda, reprograma o cancela citas (`scheduled_appointments`).
5. Envía eventos de conversión a **Meta Conversions API (CAPI)** cuando corresponde (ej. cita agendada).
6. Notifica por Gmail cuando se agenda una cita.
7. Registra errores (`n8n_error_logs`) y follow-ups enviados (`n8n_followups_sent`).

Se dispara por **webhook entrante de Chatwoot** — el payload trae `body.account.id`, el identificador de cuenta de Chatwoot de ese negocio específico. Esa suscripción de webhook (evento `message_created`, apuntando a una de las dos URLs fijas de este workflow según objetivo operativo — citas o reuniones) ya no se configura a mano en Chatwoot: el dashboard la crea sola durante el onboarding del negocio (ver [PROJECT_STATUS.md, sección 6.3](PROJECT_STATUS.md#63-webhooks-automáticos-hacia-chatwoot-sincronización-y-bot-de-n8n)).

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

### Nodo "Variables"

Todo lo que devuelve "Resolve Business" se copia a un nodo `Set` llamado **Variables**, que es la única fuente que el resto del workflow debe leer (`$('Variables').first().json.*`). Ningún otro nodo debería tener un valor de negocio hardcodeado.

Campos que trae hoy:

| Campo | Origen | Uso |
|---|---|---|
| `url_chatwoot` | Resolve Business | Llamadas a la API de Chatwoot (labels, respuestas) |
| `project_id` (= `bre_project_id`) | Resolve Business | Filtro en **todas** las queries a `public.n8n_*`/`scheduled_appointments` |
| `conversation_id`, `contact_id` | Webhook | Identifican la conversación dentro del negocio |
| `chatwoot_api_token` | Vault (`get_organization_secret`) | Header `api_access_token` en llamadas a Chatwoot |
| `meta_capi_dataset_id`, `meta_capi_access_token` | `cw.meta_capi_configs` | Envío de eventos CAPI |
| `meta_event_source_url`, `meta_system_name` | `cw.meta_capi_configs` | Payload del evento CAPI |

**Pendiente (no agregado todavía)**: `meta_ads_account_id`, `meta_ads_access_token` — "Resolve Business" ya los trae (alias `mac.ad_account_id`/`mac.access_token`) pero el nodo Variables no los copia. Hoy es inconsecuente porque ningún nodo de n8n los consume (el consumo de Meta Ads Insights vive en el dashboard React, no aquí), pero conviene agregarlos por consistencia con el patrón.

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

### Dos credenciales de Postgres en juego — riesgo no confirmado

- `NTgYp5yuXRg5wAuG` ("simplia.social@gmail.com proyect simplia leads") — usada por ~15 nodos.
- `USjqlUaoL4zXCXFl` ("SUPABASE Org SImpla Leads Saas proyect Simplia Leads SaaS Production") — usada solo por "Resolve Business".

**No está confirmado si ambas apuntan al mismo proyecto Supabase** (`imfgvtcqisknzuyzhsur`, donde se aplicaron todas las correcciones de esquema de esta auditoría). Si apuntan a proyectos distintos, "Resolve Business" estaría resolviendo negocios contra una base y los otros 15 nodos leyendo/escribiendo contra otra — silenciosamente. Es el ítem de mayor riesgo pendiente de esta lista.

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

- `payload Meta CAPI` (nodo Code): construye el body del evento para la Conversions API.
- `CAPI meta` (nodo HTTP Request): hace el POST a `https://graph.facebook.com/v{version}/{dataset_id}/events`.

**Estado a la última auditoría (2026-07-03)**: la resolución automática por negocio (Resolve Business + Variables) ya está construida, pero estos dos nodos consumidores **todavía no la usan** — siguen con el dataset id, el access token y el `event_source_url`/`system_name` de Simplia hardcodeados en el código/URL. Mientras no se corrija, **todos los negocios envían sus eventos de conversión con las credenciales de Simplia**, no las suyas. La corrección exacta (qué reemplazar por qué expresión) quedó especificada en la última revisión — ver el punch list abajo.

---

## 6. Pendientes conocidos (última auditoría: 2026-07-08)

1. ~~`Postgres Chat Memory1` con `Table Name` = `n8n_chat_histories_test`~~ — **Resuelto** (verificado 2026-07-08): el campo ya dice `n8n_chat_histories`.
2. ~~`payload Meta CAPI`/`CAPI meta` no leían de `Variables`~~ — **Resuelto** (verificado 2026-07-08): ambos ya leen `meta_capi_dataset_id`/`meta_capi_access_token`/`meta_event_source_url`/`meta_system_name` desde `Variables`.
3. ~~`Variables` sin `meta_ads_account_id`/`meta_ads_access_token`~~ — **Resuelto** (verificado 2026-07-08): ya están presentes.
4. ~~Confirmar si las dos credenciales de Postgres apuntan al mismo proyecto Supabase~~ — **Resuelto** (verificado 2026-07-08): todos los nodos Postgres del workflow usan ya una sola credencial (`USjqlUaoL4zXCXFl`), confirmada contra `imfgvtcqisknzuyzhsur` vía MCP.
5. **Sticky Notes 11/36/37** — describen el flujo manual viejo ("cambiar url_chatwoot/project_id a mano") o dicen que Meta CAPI está "fuera de alcance", ya no es cierto — limpieza cosmética, no bloqueante.
6. ~~Contenido hardcodeado por negocio en Gmail ("Send a message"/"Send a message2": "Justin Clinic"/"Monte Midas")~~ — **Resuelto** (2026-07-08): `Resolve Business` ahora hace join con `public.organizations` y trae `organization_name`; `Variables` lo copia; ambos nodos Gmail (asunto y, en `Send a message2`, también la firma del HTML) usan `{{ $('Variables').first().json.organization_name }}`.
7. **Nodo deshabilitado `ai last messagges equals to second-to-last?1`** — tiene una query sin scope por negocio (`session_id` sin el prefijo `project_id::`). Como está `disabled` no urge, pero es una trampa si alguien lo reactiva sin corregirlo primero.
8. **OpenAI key del razonamiento del bot** (`OpenAI2`/`OpenAI Chat Model`, credencial "Testings") — sigue siendo global (paga Simplia para todos los negocios). Hacerla por-negocio requeriría reemplazar los nodos nativos de LangChain por nodos HTTP Request crudos (reescritura mayor) — decisión de producto pendiente, no técnica.

---

## 7. Reglas para trabajar sobre este workflow en el futuro

- Nunca reutilizar credenciales reales de un negocio para pruebas — solo datos sintéticos/desechables.
- Cualquier valor que cambie por negocio se resuelve vía `Resolve Business` → `Variables`; nunca se hardcodea en un nodo downstream, ni siquiera "temporalmente para probar".
- Al pedir una auditoría de una nueva versión del JSON, comparar explícitamente contra la sección 6 (pendientes) de este documento — la mayoría de las rondas de revisión son sobre si esos ítems ya se cerraron o no.
- Si se resuelve alguno de los pendientes de la sección 6, actualizar este archivo en el mismo cambio (no dejarlo desincronizado).
