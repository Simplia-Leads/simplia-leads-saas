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

## 5. Meta CAPI: flujo de eventos de conversión

- `payload Meta CAPI` (nodo Code): construye el body del evento para la Conversions API.
- `CAPI meta` (nodo HTTP Request): hace el POST a `https://graph.facebook.com/v{version}/{dataset_id}/events`.

**Estado a la última auditoría (2026-07-03)**: la resolución automática por negocio (Resolve Business + Variables) ya está construida, pero estos dos nodos consumidores **todavía no la usan** — siguen con el dataset id, el access token y el `event_source_url`/`system_name` de Simplia hardcodeados en el código/URL. Mientras no se corrija, **todos los negocios envían sus eventos de conversión con las credenciales de Simplia**, no las suyas. La corrección exacta (qué reemplazar por qué expresión) quedó especificada en la última revisión — ver el punch list abajo.

---

## 6. Pendientes conocidos (última auditoría: 2026-07-03)

1. **`Postgres Chat Memory1`** — el parámetro `Table Name` sigue en `n8n_chat_histories_test`; debe ser `n8n_chat_histories`.
2. **`payload Meta CAPI`** y **`CAPI meta`** — no leen de `Variables` todavía (sección 5). Sin esto, el trabajo de "Resolve Business"/"Variables" para Meta CAPI no tiene efecto real.
3. **`Variables`** — le faltan `meta_ads_account_id`/`meta_ads_access_token` (sección 2), inconsecuente hoy pero inconsistente con el patrón.
4. **Confirmar** si las dos credenciales de Postgres (sección 4) apuntan al mismo proyecto Supabase.
5. **Sticky Notes 11/36/37** — describen el flujo manual viejo ("cambiar url_chatwoot/project_id a mano") o dicen que Meta CAPI está "fuera de alcance", ya no es cierto — limpieza cosmética, no bloqueante.
6. **Contenido hardcodeado por negocio** en nodos de Gmail ("Send a message" / "Send a message2"): asunto y HTML con "Justin Clinic" / "Monte Midas" — nunca se generalizó a `{{ $('Variables').first().json.* }}`.
7. **Nodo deshabilitado `ai last messagges equals to second-to-last?1`** — tiene una query sin scope por negocio y una tercera credencial Postgres distinta. Como está `disabled` no urge, pero es una trampa si alguien lo reactiva sin corregirlo primero.
8. **OpenAI key del razonamiento del bot** (`OpenAI2`/`OpenAI Chat Model`, credencial "Testings") — sigue siendo global (paga Simplia para todos los negocios). Hacerla por-negocio requeriría reemplazar los nodos nativos de LangChain por nodos HTTP Request crudos (reescritura mayor) — decisión de producto pendiente, no técnica.

---

## 7. Reglas para trabajar sobre este workflow en el futuro

- Nunca reutilizar credenciales reales de un negocio para pruebas — solo datos sintéticos/desechables.
- Cualquier valor que cambie por negocio se resuelve vía `Resolve Business` → `Variables`; nunca se hardcodea en un nodo downstream, ni siquiera "temporalmente para probar".
- Al pedir una auditoría de una nueva versión del JSON, comparar explícitamente contra la sección 6 (pendientes) de este documento — la mayoría de las rondas de revisión son sobre si esos ítems ya se cerraron o no.
- Si se resuelve alguno de los pendientes de la sección 6, actualizar este archivo en el mismo cambio (no dejarlo desincronizado).
