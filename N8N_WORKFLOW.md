# Integración n8n — bot conversacional multi-negocio

Este documento existe porque el workflow que describe **no vive en este repositorio**: corre en una instancia de n8n externa y su única fuente de verdad escrita es este archivo. Si en el futuro alguien pega el JSON exportado del workflow para pedir una auditoría, el punto de partida es comparar ese JSON contra lo descrito aquí, no reconstruir el contexto desde cero.

> Ver [PROJECT_STATUS.md, sección 11](PROJECT_STATUS.md#11-jobs-periódicos-cron-y-cómo-se-mantiene-viva-la-data) para cómo esta parte "en vivo" (`public.*`) se relaciona con el archivo histórico (`cw.*`).

---

## 0. Acceso a la API de n8n (para auditar/editar los workflows sin abrir la UI)

Los workflows viven en una instancia n8n en Railway y se pueden **leer** (y en teoría escribir) por su **REST API pública**. No hay MCP de n8n; se usa `curl` con el token. Verificado 2026-07-17.

- **Host**: `https://primary-production-407f7.up.railway.app`
- **Base API**: `/api/v1/` — auth por header **`X-N8N-API-KEY: <token>`**.
- **Token**: es una **n8n API key** propia (distinta del token de Chatwoot y de Supabase). Es secreta — **no** se commitea en este repo. Guárdala en tu entorno local como `N8N_API_TOKEN` (o pídela al dueño de la instancia). La key que se usó en jul-2026 se compartió por chat y **debe rotarse**.
- **IDs de workflow**: citas = `AxLLw9gXslVlv4Mn`, reuniones = `wPpki2jnvFZNInw3`.

**Leer / auditar (GET) — recomendado, sin riesgo:**
```sh
export N8N_HOST="https://primary-production-407f7.up.railway.app"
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

### `url_chatwoot` — base URL por negocio (self-hosted), corregido 2026-07-17

**Antes** (bug): la línea que construye `url_chatwoot` tenía la base **hardcodeada** a `app.chatwoot.com`:

```sql
'https://app.chatwoot.com//api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot
```

Eso solo funciona si TODOS los negocios viven en Chatwoot Cloud. Con Chatwoot **self-hosted** (cada negocio en su propia instancia, ej. Railway), el bot llamaría a `app.chatwoot.com` en vez de la instancia del negocio → no podría responder ni etiquetar. Se agregó la columna `public.organization_chatwoot_accounts.chatwoot_base_url` (migración `20260717170000`, poblada en la activación por `organization-integrations-api`), y la línea ahora la lee con fallback al Cloud:

```sql
rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/') || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot
```

`coalesce` mantiene a los negocios Cloud (columna `NULL`) funcionando igual; solo los self-hosted (columna con su URL) apuntan a su instancia. **Este mismo cambio de una línea va en AMBOS workflows** (citas y reuniones) — sus nodos `Resolve Business` son idénticos. Se aplica **a mano en la UI de n8n**, no por la API pública (ver sección "Acceso a la API de n8n": la API pública rechaza preservar `settings.binaryMode`, crítico para audios).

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

## 4.3. Bug crítico corregido en 2026-07-28: ninguna cita/reunión se guardaba en `scheduled_appointments` desde el 2026-07-24

**Síntoma reportado**: el bot confirmaba la cita al cliente por Chatwoot ("¡Su cita ha sido agendada con éxito!...") pero el nodo `create new appointment` fallaba con `Bad request` y el error de Postgres `new row for relation "scheduled_appointments" violates check constraint "scheduled_appointments_tenant_linkage_required"` (ver ejecución citas `#104`).

**Causa raíz**: la migración `20260724160000_free_trial_lifecycle.sql` agregó, el 2026-07-24, un CHECK `NOT VALID` a cuatro tablas (`n8n_error_logs`, `n8n_chat_histories`, `n8n_followups_sent`, `scheduled_appointments`) exigiendo `organization_id is not null and bre_project_id is not null` en cada fila. De esas cuatro, solo `n8n_chat_histories` tiene un trigger `before insert` que rellena ambas columnas solo (`n8n_chat_histories_set_tenant_columns`, ver sección 4.1) — `scheduled_appointments` no tiene ningún trigger equivalente, y el nodo `Variables` (Set) de **ambos** workflows nunca copiaba `organization_id` desde `Resolve Business` (sí copiaba `organization_name`, pero no el id), así que el nodo `create new appointment` (Supabase) solo enviaba `bre_project_id`, nunca `organization_id`. Resultado: **ninguna fila se pudo insertar en `scheduled_appointments` desde el 2026-07-24** — confirmado contra producción: la tabla está completamente vacía (0 filas, cualquier organización). El cliente veía su cita "confirmada" en el chat, pero no quedaba ningún registro real — ni para "Mis citas"/cancelación, ni para reportes, ni para el negocio.

**Fix aplicado (por API, verificado con GET después de cada PUT — `binaryMode`/`active`/conteo de nodos intactos en ambos):**
- **`Variables`** (Set, ambos workflows): se agregó `organization_id` = `={{ $('Resolve Business').first().json.organization_id }}` (ese campo ya lo devolvía "Resolve Business" desde siempre — solo faltaba copiarlo).
- **`create new appointment`** (Supabase, ambos workflows): se agregó el campo `organization_id` = `={{ $('Variables').first().json.organization_id }}` a `fieldsUi.fieldValues`.
- Se aplicó primero en **citas** (`AxLLw9gXslVlv4Mn`) y se verificó, y recién después en **reuniones** (`wPpki2jnvFZNInw3`, que está `active: true` en vivo).

**Pendiente de verificar (no cerrado en este mismo cambio)**: si `n8n_error_logs`/`n8n_followups_sent` tienen el mismo problema — ningún nodo de los workflows de citas/reuniones escribe hoy en esas dos tablas (no hay ninguna referencia a ellas en ninguno de los dos JSON), así que ninguna automatización activa depende de ellas ahora mismo, pero si algo empieza a escribirles en el futuro, replicar este mismo fix (agregar `organization_id` al insert) antes de asumir que van a funcionar.

---

## 4.4. Bug crítico corregido en 2026-07-28: el nodo "Does that appointment already exist?" ignoraba los cupos (`capacity_per_slot`) del onboarding

**Síntoma reportado**: al agendar una cita/reunión para una fecha+hora+sede donde YA existía una cita de **otra persona**, el bot confirmaba el mensaje de éxito al cliente por Chatwoot pero nunca creaba la fila real — el nodo `create new appointment` simplemente no se ejecutaba. Ejemplo real: ejecución citas `#172` — Stefan Jativa intentó agendar en sede Quitumbe, 2026-08-03 10:00, la misma sede/fecha/hora donde Paul Duran ya tenía una cita confirmada (de una prueba anterior); el negocio (Test 1) tiene `capacity_per_slot = 2` (2 cupos por bloque), así que la cita de Stefan sí debía crearse — y no se creó.

**Causa raíz**: el nodo `Does that appointment already exist?` (Postgres, ambos workflows) hacía un `select exists(...)` que solo comprobaba si **ya existía alguna** fila en `scheduled_appointments` con `bre_project_id` + `status = 'scheduled'` + `appointment_date` + `appointment_time` (+ `agency` en citas). No filtraba por identidad del lead/conversación ni comparaba contra ningún límite — cualquier cita ya guardada en ese slot, sin importar de quién, bloqueaba la creación de una nueva. El límite real por slot (`capacity_per_slot`, configurado en el paso "Agenda" del onboarding, `bre.agenda_configs`) nunca se leía en ninguno de los dos workflows.

**Fix aplicado (por API, verificado con GET después de cada PUT — `binaryMode`/`active`/conteo de nodos/`connections` intactos en ambos):**
- **`Resolve Business`** (Postgres, ambos): se agregó `coalesce(ac.capacity_per_slot, 1) as capacity_per_slot` al `select`, con `left join bre.agenda_configs ac on ac.project_id = p.id`. El `coalesce(...,1)` solo cubre el caso defensivo de un proyecto sin fila de agenda (no debería pasar en producción); la columna en sí es `not null` en la tabla.
- **`Variables`** (Set, ambos): se agregó `capacity_per_slot` = `={{ $('Resolve Business').first().json.capacity_per_slot }}`.
- **`Does that appointment already exist?`** (Postgres, ambos): la query pasó de `select exists(...)` a un `with slot_capacity as (...), slot_count as (select count(*) ...)` que compara `slot_count.booked >= slot_capacity.capacity`, devolviendo el mismo alias `exists` (el nodo IF `That appointment already exists?` no necesitó ningún cambio). `capacity_per_slot = 0` significa "cupos ilimitados" (así lo trata la UI de onboarding) y el `and capacity > 0` de la query lo respeta — nunca bloquea en ese caso. Citas conserva el filtro `and sa.agency = ...`; reuniones no lo tiene (no existe el concepto de sede ahí).
- Verificado contra la base real antes de desplegar: para Test 1 (`capacity_per_slot = 2`, 1 cita ya guardada en ese slot) la nueva query da `exists = false` (deja agendar); con 2 ya guardadas da `true` (bloquea correctamente); con `capacity_per_slot = 0` y 5 guardadas da `false` (nunca bloquea).

**Limitación conocida, no resuelta en este cambio**: hay una ventana de condición de carrera (TOCTOU) entre el `select count(*)` y el `insert` de `create new appointment` — dos mensajes casi simultáneos para el mismo slot podrían, en teoría, pasar ambos el check y sobre-reservar un cupo. Esto ya existía en la versión anterior (con `capacity=1` implícito) y no es distinto en severidad; resolverlo de raíz requeriría una constraint a nivel de base de datos (p. ej. un índice único parcial contando reservas por slot) o serializar la escritura, lo cual está fuera del alcance de este fix puntual.

---

## 4.5. Bug crítico corregido en 2026-07-28: `EXTRACT_CONFIRMATION_TEMPLATE` de **reuniones** nunca detectó una sola confirmación — ninguna reunión llegó jamás a `scheduled_appointments`, Google Calendar ni el correo de confirmación

**Síntoma reportado**: el bot confirmaba la reunión al cliente por Chatwoot con el mensaje completo ("Listo, {nombre}. Su reunión ha sido registrada correctamente...") pero la ejecución terminaba en el nodo `If6` sin crear nada (ver ejecución reuniones `#213`). Consultando `public.scheduled_appointments` se confirmó que **nunca existió una sola fila con objetivo "reuniones"** — solo hay filas de Test 1 (citas); el bug lleva presente desde que este nodo se creó.

**Causa raíz (dos bugs independientes, ambos bloqueantes):**

1. **Detección**: el código de `EXTRACT_CONFIRMATION_TEMPLATE` en el workflow de reuniones era una copia sin adaptar del de citas. Buscaba anclas de texto exclusivas de citas — `"su cita ha sido agendada con éxito"`, `"le esperamos el ... en la agencia ..."` — que **nunca existen** en la plantilla real de reuniones (que dice "Su reunión ha sido registrada correctamente" y no tiene concepto de sede/agencia). El código incluso conservaba anclas de depuración de un negocio de pruebas ajeno y no relacionado ("cédula de identidad física", "joyas de oro"), evidencia de que se copió tal cual sin revisar. Resultado: `has_confirmation_block` era `false` siempre, `pipeline_stage` se quedaba en `"UNKNOWN"` para siempre, y el nodo `If6` (que depende de eso) nunca dejaba pasar la ejecución.
2. **Forma de la salida**: incluso si la detección hubiera funcionado, **seis nodos posteriores** (`save data1`, `Does that appointment already exist?`, `create new appointment`, `Create an event`, `Meeting Email`, y el nombre del evento) leen `$('EXTRACT_CONFIRMATION_TEMPLATE').json.output.*` — pero el código de este nodo nunca devolvía un objeto `output` anidado, solo campos planos en la raíz. Cualquier lectura de `.output.appointment_date`, `.output.start_event`, etc. resolvía a `undefined`. Esto incluye datos que **nunca se extraían en absoluto** (`start_event`/`end_event`/`titulo_reunion`/`descripcion`, necesarios para crear el evento real de Google Calendar en `Create an event`).

**Fix aplicado (reescritura completa del nodo, por API, verificado con GET después del PUT — `binaryMode`/`active`/conteo de nodos/`connections` intactos, único nodo modificado):**
- Anclas de detección reescritas para la plantilla real de reuniones: `"su reunión ha sido registrada correctamente"` + `"google meet"` + `"invitación enviada a"` (las tres son texto fijo de la plantilla, no campos opcionales/condicionales como Identificación/Edad/Número celular — así que exigir las tres juntas es robusto sin depender de lo que el bot decida omitir).
- Extracción de nombre reescrita (`"Listo, {nombre}. Su reunión ha sido registrada correctamente"` — el patrón de citas, "le agradecemos mucho...", no aplica aquí).
- Nuevas extracciones que antes no existían en absoluto: fecha/hora/ciudad/país del usuario y fecha/hora del negocio (parseadas de las dos líneas "a las ... hora de ..."/"a las ... hora del negocio"), `Ciudad` como línea propia (el bot a veces la usa en vez de Identificación/Edad cuando esos campos no aplican al negocio), `Inicio del evento`/`Fin del evento` (ISO 8601 tal cual, sin reformatear) y `Descripcion` (usado como `product`/`descripcion`/`product_interest`).
- `business_timezone` se resuelve desde `Variables.service_hours` (que ya trae `service_hours_timezone` resuelto por `Resolve Business`), **no** del texto del mensaje — la plantilla nunca nombra el IANA timezone, solo dice "hora del negocio".
- Toda la salida ahora se anida bajo `output: {...}`, cubriendo exactamente los campos que los 6 nodos posteriores ya esperaban (incluidos `titulo_reunion`/`start_event`/`end_event` para `Create an event`, y `meeting_platform`/`product_interest`/`producto_interes` para `Meeting Email`, que antes nunca se producían).
- Probado localmente contra el mensaje real de la ejecución `#213` (recreado con `new Function` simulando el runtime de un nodo Code de n8n) y una batería adversarial de 12 casos antes de desplegar: detecta correctamente con/sin el bloque opcional de teléfono, **no** detecta una respuesta genérica del bot, **no** detecta la plantilla de confirmación de *citas* (evita contaminación cruzada), detecta el bloque con placeholders `[sin resolver]` pero deja esos campos en `null` y marca `is_template_valid: false` (nunca inventa datos), y no detecta si por algún motivo la plataforma no dice "Google Meet".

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
6. ~~Contenido hardcodeado por negocio en Gmail ("Send a message"/"Send a message2": "Justin Clinic"/"Monte Midas")~~ — **Resuelto** (2026-07-08): `Resolve Business` ahora hace join con `public.organizations` y trae `organization_name`; `Variables` lo copia; ambos nodos Gmail (asunto y, en `Send a message2`, también la firma del HTML) usan `{{ $('Variables').first().json.organization_name }}`. **Nota 2026-07-10**: quedaban 2 "Monte Midas" residuales dentro del HTML de `Send a message2` (el `<title>` y la firma) que la corrección de 2026-07-08 no cubrió; se limpiaron manualmente y se verificó contra el workflow vivo — hoy el cuerpo usa `organization_name` en ambos puntos.
7. **Nodo deshabilitado `ai last messagges equals to second-to-last?1`** — tiene una query sin scope por negocio (`session_id` sin el prefijo `project_id::`). Como está `disabled` no urge, pero es una trampa si alguien lo reactiva sin corregirlo primero.
8. **OpenAI key del razonamiento del bot** (`OpenAI2`/`OpenAI Chat Model`, credencial "Testings") — sigue siendo global (paga Simplia para todos los negocios). Hacerla por-negocio requeriría reemplazar los nodos nativos de LangChain por nodos HTTP Request crudos (reescritura mayor) — decisión de producto pendiente, no técnica.
9. **"Bring BRE bot version" debe pasar a leer la versión PUBLICADA** (pendiente, bloqueado por el rollout del módulo Ajustes — ver `docs/ajustes/ESTADO_Y_PENDIENTES_AJUSTES.md`). Contexto: hoy la query toma la última `bre.prompt_versions` por `version_number`, sin filtrar `status` — funcionaba porque todas las versiones quedaban `candidate`. El módulo Ajustes introduce el ciclo real `candidate → published → archived` (migración `20260723170000` + acciones `publish_prompt_version`/`rollback_prompt_version` en `onboarding-bre-api`): el negocio edita módulos y crea borradores que **NO** deben llegar al bot hasta que pulse "Publicar". **Cambio requerido en AMBOS workflows (citas y reuniones), a mano en la UI de n8n** (no por API — ver sección 0): la query debe preferir `status = 'published'` y, como fallback transitorio para proyectos sin backfill, caer a la última versión por número. Ejemplo de forma (adaptar a la query real del nodo): `ORDER BY (status = 'published') DESC, version_number DESC LIMIT 1`. **Orden estricto del rollout**: primero la migración `20260723170000` (backfill de `published` para todos los negocios activados) + verificación SQL de que cada proyecto activado tiene exactamente una versión `published`, y solo después este cambio de query. Aplicar el mismo criterio a la lectura del matcher (`bre.matcher_versions`) si la query lo trae. Al hacerlo, actualizar este documento.
10. **Kill switch + horario de atención configurables (módulo Ajustes) — pendiente de aplicar a mano.** Ver la sección 9 completa más abajo con el SQL, los campos de `Variables` y el reemplazo exacto del nodo `activation schedule` para AMBOS workflows.

---

## 7. Reglas para trabajar sobre este workflow en el futuro

- Nunca reutilizar credenciales reales de un negocio para pruebas — solo datos sintéticos/desechables.
- Cualquier valor que cambie por negocio se resuelve vía `Resolve Business` → `Variables`; nunca se hardcodea en un nodo downstream, ni siquiera "temporalmente para probar".
- Al pedir una auditoría de una nueva versión del JSON, comparar explícitamente contra la sección 6 (pendientes) de este documento — la mayoría de las rondas de revisión son sobre si esos ítems ya se cerraron o no.
- Si se resuelve alguno de los pendientes de la sección 6, actualizar este archivo en el mismo cambio (no dejarlo desincronizado).
- Estas reglas aplican por igual a la variante de reuniones (sección 8) — es el mismo patrón multitenant con otro objetivo operativo.

---

## 8. Variante de reuniones: "Onborading Meeting scheduling"

Workflow hermano en la misma instancia de n8n (id `1ESJSXCcefmPz3Ez`), la segunda de las "dos URLs fijas" de la sección 1. Mismo esqueleto que el de citas, pero en vez de agendar citas presenciales por sede (`agency`), agenda **reuniones virtuales con Google Meet**. El 2026-07-10 se alineó por completo al patrón multitenant del workflow de citas (vía n8n MCP, verificado nodo a nodo contra el workflow de citas vivo); antes de esa fecha arrastraba el patrón manual viejo entero.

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

## 9. Kill switch + horario de atención configurables (módulo Ajustes) — cambio manual pendiente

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
  mcc.access_token as meta_capi_access_token,
  mcc.event_source_url as meta_event_source_url,
  mcc.system_name as meta_system_name,
  mac.ad_account_id as meta_ads_account_id,
  mac.access_token as meta_ads_access_token,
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

### Paso 4 — Nada más que tocar

- `Does it meet the schedule?` (IF): **no se toca**, sigue leyendo `{{ $('activation schedule').first().json.allow}}`.
- Repetir los 3 pasos en **ambos** workflows (citas y reuniones) — el código de `activation schedule` y la query de `Resolve Business` son byte-a-byte idénticos en los dos, así que el mismo texto sirve para ambos.
- Guardar cada workflow desde la UI de n8n (no usar la API pública — ver sección 0: rompe `settings.binaryMode`/`availableInMCP`, crítico para audios).

### Verificación después de pegar los cambios

1. Enviar un mensaje de prueba desde un negocio con `bot_enabled = true` y sin fila en `bre.service_hours` (caso por defecto de todos los negocios hoy) → debe responder igual que antes (sin restricción de horario).
2. Desde `/ajustes` → sección Bot, apagar el bot de un proyecto de prueba → enviar un mensaje → el workflow debe caer en "No Operation, do nothing4" (revisar la ejecución en n8n, no debe llegar a "Agent?").
3. Configurar un horario de atención acotado (ej. solo 10:00-11:00 de lunes a viernes) y probar un mensaje dentro y fuera de ese rango.
4. Reactivar el bot y quitar el horario de prueba antes de dejarlo en un negocio real.

---

## 10. Google por negocio (Calendar + Gmail) + correo de notificación por negocio — cambio manual pendiente

**Objetivo:** que cada negocio (a) reciba los avisos internos del bot en SU correo, (b) los correos salgan
DESDE SU Gmail y (c) las reuniones se agenden en SU Google Calendar — en vez de la única identidad Google de
Simplia hardcodeada hoy. Estado a 2026-07-24: el lado **repo** (abajo) ya está hecho y desplegado; el lado
**workflow** (nodos) es el cambio manual descrito aquí.

### Por qué HTTP Request y no la credencial nativa (la pregunta de "que cambie sola la credencial por negocio")

Un nodo **nativo** Gmail / Google Calendar de n8n queda atado a **un `credentialId` fijo**; n8n **no** permite
elegir la credencial por expresión en runtime. Por eso, en un workflow compartido multitenant, la única forma
real per-ejecución es **reemplazar esos nodos por nodos HTTP Request** que llaman a las APIs REST de Google con
un **access token del propio negocio**, derivado en cada ejecución del `refresh_token` guardado de ese negocio
(mismo tipo de reescritura que anota el ítem 8 de la sección 6 para OpenAI). Existe infra a medio construir que
crea una credencial nativa de Calendar por negocio vía API e inyecta el token (`_shared/n8n.ts`,
`google-calendar-oauth-callback`), pero **no se puede cablear al workflow** por ese muro — queda como legacy.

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
  (cada uno con `coalesce(... , bot_events_email, 'justin.gomezcoello@gmail.com')` en `Resolve Business`).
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
