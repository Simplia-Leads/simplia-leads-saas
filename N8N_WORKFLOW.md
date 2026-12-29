# Integración n8n: bot conversacional multi-negocio

Cómo funciona hoy el bot de cada negocio. La fuente de verdad son los flujos versionados en `n8n/workflows/*.json`; este documento explica lo que el JSON no dice: por qué es así y qué se rompe si se cambia.

- **Comportamiento del asistente:** [`docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md`](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) y [`MAPA_DE_LA_CONVERSACION.md`](docs/qualification/MAPA_DE_LA_CONVERSACION.md).
- **Numeración:** los números `§N` son anclas estables, porque otros documentos y `verify:n8n` los citan. No siguen un orden temático ni se renumeran; las secciones que describían algo ya reemplazado se borraron y su número no se reutiliza.

---

## 0. Acceso y cómo editar

- **Instancia:** `https://n8n-padre.simpliaconsulting.com`, en el servidor de Vultr que comparte con los Chatwoot de prueba ([capacidad](docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §14).
- **API:** `/api/v1/`, con el header `X-N8N-API-KEY`. La clave está en `.env.qa` como `N8N_API_KEY`, y los scripts la leen de ahí (o de `N8N_API_KEY`/`N8N_API_TOKEN` del proceso) con `scripts/lib/environment.mjs`.
- **Entornos** (`docs/operacion/ENTORNO_DE_PRUEBAS.md` §14): todo script que escribe en n8n exige `--env=pruebas` o `--env=produccion --confirmar-produccion`. Sin `--env`, solo lee producción.
  - **Pruebas usa este mismo n8n** (decisión del dueño, 2026-12-10): sus 4 flujos son la variante de estos mismos archivos, en la carpeta «Simplia Leads SaaS Pruebas», con « - Entorno Pruebas» en el nombre, sus propias rutas de webhook (`webhookPaths` de `n8n/environments/pruebas.json` = `BOT_WEBHOOK_PATHS.staging`) y sus credenciales de Postgres, Supabase y cobros. Redis, Gmail y WhatsApp son compartidos.
  - **Un flujo « - Entorno Pruebas» nunca se edita a mano ni con un parche de producción:** se toca con `--env=pruebas`, que usa solo los ids del mapa. Los ids de la tabla de abajo son los de producción.
  - La API de pruebas es una segunda clave de este n8n, en `.env.pruebas.local`.

| Flujo | Id | Archivo |
|---|---|---|
| Citas | `AxLLw9gXslVlv4Mn` | `n8n/workflows/citas.json` |
| Reuniones | `wPpki2jnvFZNInw3` | `n8n/workflows/reuniones.json` |
| Campañas de seguimiento | `ATNXwyxqaiQCwUWG` | `n8n/workflows/campanas.json` |
| Errores técnicos | `lwvhKbhFCKEPXJth` | `n8n/workflows/soporte-tecnico.json` |

**Todo cambio a citas y reuniones pasa por un parche con `scripts/n8n_guarded_deploy.mjs`:**

```sh
node scripts/<parche>.mjs --write-local                  # aplica sobre n8n/workflows/*.json
node scripts/n8n_guarded_deploy.mjs --patch=scripts/<parche>.mjs --env=pruebas          # simula en pruebas
node scripts/n8n_guarded_deploy.mjs --patch=scripts/<parche>.mjs --env=pruebas --apply  # guarda respaldo y publica en pruebas
npm run verify:n8n -- --env=pruebas
# «a producción»: lo mismo con --env=produccion --confirmar-produccion, y después
npm run verify:n8n
node scripts/n8n_export_workflows.mjs                    # y luego --check
```

El despliegue se detiene si lo vivo más el parche no da lo versionado o si tocaría sticky notes, y `--restore=<respaldo> --env=<entorno> --apply` revierte. En pruebas, el parche se escribe igual, contra la forma de producción: el script pasa lo vivo por la inversa de la variante antes de aplicarlo. El parche exporta `patchWorkflow(workflow)`, comprueba que cada texto a reemplazar exista exactamente una vez y usa una función como reemplazo. «Igual» se compara con `scripts/n8n/workflow-shape.mjs` (nodos con todos sus campos y conexiones; las notas, aparte), la misma forma que usa `scripts/publicar.mjs`.

**El JSON versionado trae también `activeVersion`**: la copia que n8n guarda de la versión publicada, con todos sus nodos. Un parche cambia `nodes` en el JSON versionado y deja esa copia como estaba hasta la próxima exportación, así que puede quedar atrasada. **Una prueba que busca un texto del flujo mira `nodes`, nunca el archivo entero:** `conversationPreview.test.mjs` pasó hasta el 2026-12-29 leyendo en esa copia una línea que el código vivo ya no tenía (antes del parche del trato de tú o de usted), y falló apenas se exportó lo publicado.

**Si a un entorno le faltan varios parches** (el caso normal de «a producción»), `node scripts/publicar.mjs --env=<entorno>` busca qué versión de git está viva, encadena en memoria los parches agregados después y, con `--apply`, le pasa la cadena a `n8n_guarded_deploy` con todas sus guardas (`ENTORNO_DE_PRUEBAS.md` §4 política 12 y §14.10). `n8n_guarded_deploy.mjs` tiene efectos al cargarse: nunca se importa.

**Reglas de la API:**

- `PUT /workflows/{id}` solo acepta `{ name, nodes, connections, settings }`.
- `binaryMode` y `availableInMCP` no se envían: incluirlos da 400. Omitirlos los conserva, igual que `active`.
- **Al crear un flujo (`POST /workflows`), la API descarta `binaryMode` sin error** (comprobado el 2026-12-12: responde 200 y lo guarda sin esa clave). Un flujo creado por API queda sin `binaryMode: "separate"`, que citas y reuniones exigen (`verify:n8n`, «settings intactos»). Al crear no se puede poner, pero un `PUT` conserva el que el flujo ya tenga. Por eso un flujo nuevo que lo necesite se arma duplicando en la interfaz el de producción (la copia trae `"separate"`) y poniéndole encima el contenido por `PUT`: `scripts/n8n/environment-variant.mjs --adoptar` (`ENTORNO_DE_PRUEBAS.md` §14.2).
- Enviar `settings` con `executionOrder` y `errorWorkflow`.

**Otra instancia:** `primary-production-e5a3d8.up.railway.app` tiene flujos anteriores al SaaS, sin relación con este proyecto.

---

## 1. Qué hace

Un webhook de Chatwoot (`message_created`) entra al flujo del objetivo del negocio: citas presenciales o reuniones virtuales. El dashboard crea esa suscripción al activar el negocio.

Camino de un mensaje:

```text
Webhook → CAPTURE_RAW_BODY → Resolve Business → BUSINESS_RESOLVED_GATE → VERIFY_CHATWOOT_SIGNATURE
→ BILLING_AUTOMATION_ALLOWED → DURABLE_DELIVERY_SOURCE → BOT_DELIVERY_CLAIM → Variables
→ activation schedule → Agent? → (audio → BOT_WHISPER_TRANSCRIBE)
→ Save → Wait_0s → Get_Messages → Delete storage
→ BOT_LOAD_MEMORY → RAG_SEARCH → RENDER_PROMPT_FROM_DB → QUALIFICATION_RUNTIME_ADVANCE
→ BOT_BUILD_REQUEST → BOT_OPENAI_CHAT → BOT_PARSE_RESPONSE → BOT_SAVE_MEMORY
→ RESPONSE_CHUNKER_FINAL → Answer N → etiquetas, extracción y reserva
```

- **Quién decide:** el motor de calificación (`qualification-runtime-api`) es dueño del árbol de preguntas y de los datos del lead. El modelo redacta lo que el motor le permite.
- **Modelo:** lo entrega el motor (`billing_settings.bot_model`, o `qualification_runtime_rollouts.bot_model` para un negocio). Hoy, `gpt-4.1-mini`.
- **Sin memoria de LangChain ni agente:** `BOT_LOAD_MEMORY`, `BOT_BUILD_REQUEST` y `BOT_OPENAI_CHAT` son nodos propios, porque cada negocio paga con su clave (§11).

---

## 2. Nunca confundir negocios

**`Resolve Business`** resuelve el negocio con el token `?integration=<webhook_route_token>` de la URL más el `account.id`, con `queryReplacement` en forma de array. Sin token, solo resuelve si exactamente un negocio tiene ese id de cuenta (§53). **Nunca se resuelve un negocio solo por `account_id`:** dos Chatwoot autoalojados pueden numerar igual.

Todo lo que el resto del flujo necesita del negocio se lee de **`Variables`** (`$('Variables').first().json.*`). Ningún otro nodo lleva un valor de negocio fijo.

Campos que más se usan:

| Campo | Origen |
|---|---|
| `url_chatwoot` | `chatwoot_base_url` del negocio, con respaldo a Chatwoot Cloud |
| `project_id` | `bre.projects`; filtra todas las consultas a `public.n8n_*` y `scheduled_appointments` |
| `chatwoot_api_token`, `google_*`, `microsoft_*`, `openai_api_key_bot` | Vault, por negocio |
| `email_provider`, `calendar_provider`, `scheduling_mode` | Proveedores activos y modo de agenda (§10, §66) |
| `notification_email`, `error_email`, `doubts_email`, `cancellation_email`, `handoff_email` | Lo que el negocio configuró; si no, su dueño (§79) |
| `bot_enabled`, `service_hours`, `qualification_stage`, `plan_tier`, `emoji_mode`, `producto_valores` | Comportamiento por negocio |
| `meta_capi_enabled`, `meta_capi_dataset_id`, `bot_runtime_secret` | Meta CAPI (§5) |

**Suspensión de cobranza (§64):** `public.can_run_organization_automation` solo permite suscripciones `active` o `past_due`. Si no, `BILLING_AUTOMATION_ALLOWED` termina la ejecución antes de responder, sin llamar a OpenAI, correo, calendario ni Meta. Chatwoot conserva el mensaje.

---

## 3. Redis: buffer de mensajes

`Save`, `Get_Messages` y `Delete storage` guardan los mensajes mientras dura `Wait_0s`, la espera que agrupa los mensajes seguidos del cliente.

La clave debe llevar el negocio, porque en Chatwoot el número de conversación es por cuenta y dos negocios pueden tener la misma:

```text
{{ project_id }}::{{ conversation_id }}
```

Los dos flujos la usan, y la regla `3` de `verify:n8n` lo vigila. Reuniones usó solo `conversation_id` hasta el 2026-11-06 (`scripts/n8n_reuniones_redis_answer5_2026-11-06.mjs`).

---

## 4. Tablas que usa

Filtradas siempre por `bre_project_id`.

| Tabla | Uso |
|---|---|
| `public.n8n_chat_histories` | Memoria. `session_id` = `project_id::conversation_id`. Un trigger rellena `bre_project_id`, `organization_id` y `conversation_id` |
| `public.scheduled_appointments` | Reservas. La sede es `agency`. Cancelar es poner `status = 'cancelled'`, nunca borrar |
| `public.n8n_followups_sent`, `public.n8n_error_logs` | Seguimientos enviados y errores |
| `public.lead_sql_classifications`, `lead_appointment_status_events`, `lead_qualifying_answers` | Auditoría (§42-§44) |
| `public.qualification_requests`, `lead_request_values` | Motor de calificación |
| `bre.prompt_versions`, `bre.matcher_versions` | Versión publicada y clasificador de etapas |
| `public.bre_search_catalog` | Búsqueda en el catálogo (§21) |

Todos los nodos Postgres usan una sola credencial (`0bbeSrwCut57D5Gb`) y parámetros, nunca valores interpolados (§55).

**Formato de la memoria:** `BOT_SAVE_MEMORY` escribe `{"type":"ai","data":{"content":"…"}}`. Quien lea esa columna directamente debe mirar `message.data?.content` antes que `message.content`. Hay lectores en nodos y también en código generado (`bre.matcher_versions`): antes de cambiar la forma, búscalos todos (§12).

---

## 4.2. `RENDER_PROMPT_FROM_DB`: `$json` nunca es el lead

Este nodo evalúa los `{{ }}` del `compiled_prompt` antes de enviarlo al modelo. Ahí, `$json` es la fila de la versión publicada, no los datos del lead.

**Regla para el compilador:** nunca generar un `{{ }}` que dependa de `$json.<dato del lead>`, porque siempre se evalúa como vacío y el bot repite la pregunta. Lo que dependa de la conversación se escribe como instrucción para el modelo. Solo resuelven bien los `{{ }}` que leen nodos reales, como `$('Webhook')` o `$('Variables')`, y las claves de `Variables` deben estar en la lista blanca del nodo.

---

## 5. Meta CAPI

```text
create new appointment → META_CAPI_GATE
   ├─ sí → payload Meta CAPI → CAPI meta (meta-capi-bot)
   └─ no → fin limpio
```

`META_CAPI_GATE` usa `meta_capi_enabled` y `meta_capi_dataset_id`. n8n nunca lee el token de Meta: `meta-capi-bot` lo resuelve por organización, verifica plan y suscripción, consulta el clic de WhatsApp y registra cada respuesta. Sin puerta, un negocio sin Meta llamaría a `graph.facebook.com/v20.0/null/events` y dispararía una alerta falsa; por eso se rechazó `continueRegularOutput`, que además escondería fallos reales (§20).

---

## 6. Abierto

| Qué | Efecto | Estado |
|---|---|---|
| **Sticky notes con información antigua** | Solo confunden al leer el lienzo. No se editan por automatización | Aceptado |
| **`Wait` y tiempos de n8n** | Unos 26 s de cada respuesta están repartidos entre nodos, sin un solo cuello de botella | Manual §20 |

Lo que falta confirmar con un negocio real está en cada reporte de QA.

---

## 7. Reglas de trabajo

- Nada de credenciales reales de un negocio para probar.
- Lo que cambia por negocio sale de `Variables`, nunca fijo en un nodo.
- **Citas y reuniones se corrigen juntos**, salvo lo que solo exista en uno.
- Antes de ejecutar algo que llame a un modelo: plantilla y «aprobado» de [`BATERIA_CONVERSACIONAL.md`](docs/qa/BATERIA_CONVERSACIONAL.md).
- Los fallos de este flujo suelen verse como `success`: confirma en la base o en el chat. Una confirmación al cliente no prueba que exista la fila en `scheduled_appointments`.
- Una expresión de n8n sin `{{ }}` (`=$('Node').item.json.x`) se guarda como texto y no da error. `verify:n8n` lo vigila.
- Nodos con `alwaysOutputData` y salida de error activan las dos salidas al fallar, y n8n corre primero la rama más arriba del lienzo (§79).

---

## 8. Citas y reuniones: en qué se diferencian

Mismo esqueleto y mismo `Resolve Business`.

| | Citas | Reuniones |
|---|---|---|
| Lugar | Sede (`agency`) | Google Meet o Microsoft Teams |
| Reserva | `Appointment Email`, `PAYMENT_GATE` y `COBROS_*` | `Create an event`, `Delete an event`, `Meeting Email`, `Send meeting link`, `meeting_link`, `meeting_id` |
| Zona horaria | `appointment_timezone`, de la sede | `business_timezone` y `requester_timezone` (§13-§16, §38) |
| `EXTRACT_CONFIRMATION_TEMPLATE` | Emite plano | Emite anidado bajo `.output` |
| Reglas de ubicación | Su sede | `LOCATION_FACTS` (§79) |

**Orden en reuniones:** el evento y los correos van antes del insert para que una prueba gratuita también los reciba (§33). No lo «ordenes».

**Validador de n8n-mcp:** marca como error los `{{ }}` sin `=` en consultas Postgres. Es un falso positivo.

---

## 9. Apagado y horario de atención

Los evalúa `activation schedule` en cada mensaje y no forman parte del prompt ni de sus versiones:

- **`bot_enabled = false`:** no responde a nada.
- **Sin fila en `bre.service_hours`:** sin restricción de horario.
- **Con horario:** se compara la hora local del negocio con el rango de ese día. Un rango puede cruzar la medianoche.
- **Fuera de horario:** sale un aviso con la hora real de apertura, uno cada 12 horas por conversación (`OUT_OF_HOURS_NOTICE`, §79). Desde 2026-12-15 el negocio puede apagar ese aviso por canal («Avisar cuando estemos fuera de horario», Integraciones → Canales): `record_assistant_incident` responde `notify: false` y el nodo no envía; **n8n no cambió**. El aviso del canal con el asistente apagado no pasa por n8n: lo manda `chatwoot-label-webhook` (`docs/integraciones/CANALES_DE_CHATWOOT.md` §5.3 bis).

`Does it meet the schedule?` lee `allow`. `computeServiceHoursLiveStatus()`, en la app, replica esta lógica: si cambias una, cambia la otra.

### 9.1. Horario por día

Cada día tiene su propio rango: `monday_enabled/start/end` … `sunday_enabled/start/end`. **Las columnas `weekday_*` no las lee nadie y `update_service_hours` no las escribe:** no te fíes de ellas.

Hubo un incidente en que una edición manual en la interfaz de n8n revirtió este nodo y el bot se quedó callado sin ningún error (§17). Por eso los cambios van por parche y se comprueban con `verify:n8n`.

---

## 10. Correo y calendario por negocio: Google o Microsoft 365

Los correos salen del proveedor del propio negocio y las reuniones se crean en su calendario. Hay dos interruptores independientes: `email_provider` y `calendar_provider`. Sin nada conectado, se agenda en modo `no_email` (§66). Runbook: [`CORREO_Y_CALENDARIO_MICROSOFT365.md`](docs/integraciones/CORREO_Y_CALENDARIO_MICROSOFT365.md).

**Por qué nodos Code y no los nativos:** un nodo nativo de Gmail o Calendar queda atado a una credencial fija y n8n no permite elegirla por expresión. Por eso cada nodo cambia el `refresh_token` del negocio por un token y llama a la API.

**Por qué la bifurcación va dentro del mismo nodo y no con IF:** varios nodos leen `$('Create an event')` por nombre, y una rama no ejecutada deja ese nombre sin datos y hace fallar la lectura. `Create an event`, `Delete an event` y los nodos de correo bifurcan adentro y devuelven `hangoutLink`, `htmlLink` y `organizer.email` con cualquiera de los dos proveedores.

| Nodo | Destino |
|---|---|
| `Send a message` | `error_email` |
| `Send a message2` | `doubts_email` |
| `Send a message1` | `cancellation_email` |
| `Send meeting link` (reuniones) | El cliente |
| `Send business notification` (reuniones), `Send business appointment notification` (citas) | El negocio |
| `Send appointment confirmation` (citas) | El cliente |

Cada nodo de correo lee `to`, `subject` y `html` de un nodo previo. Si el negocio no conectó proveedor, el aviso no sale y la conversación sigue.

**Trampas:**

- El sandbox de los nodos Code no tiene `URLSearchParams`; sí tiene `Buffer`.
- Google: la Gmail API y la Calendar API deben estar habilitadas en el mismo proyecto de Google Cloud del cliente OAuth. Si no, da 403 «API disabled in project N».
- Microsoft: `sendMail` responde 202 con cuerpo vacío, así que no se debe parsear.
- El correo a Microsoft usa JSON plano, nunca el MIME base64 de Gmail.

---

## 11. Clave de OpenAI por negocio

El bot lo paga cada negocio con `openai_api_key_bot`, del Vault. No queda ninguna credencial `openAiApi` en los flujos. Modelo de costos: [`Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`](docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md).

**Excepción: toda corrida de QA la paga `openai_api_key_qa`** (2026-12-13, ampliado el 2026-12-14 por decisión del dueño; marcas `QA_OPENAI_KEY_2026_12_13` y `QA_OPENAI_KEY_TODA_QA_2026_12_14`). `Resolve Business` recibe un **tercer parámetro** con la marca del contacto que trae el propio webhook (`body.conversation.meta.sender.custom_attributes.simplia_prueba`, con `body.sender` y `body.conversation.messages[0].sender` como respaldo) y, si trae **cualquiera de las dos marcas de QA** y el negocio tiene esa clave cargada en `/admin`, la devuelve en lugar de la del negocio. En cualquier otro caso, la del negocio.

| Marca del contacto | Quién paga | Avisos al negocio |
|---|---|---|
| `qa` | clave de QA | **salen normales** (negocio de prueba: derivar y asignar es parte de lo que se comprueba) |
| `silenciosa` | clave de QA | **ninguno** (negocio real; lo decide `_shared/silent-test-conversation.ts`) |
| sin marca | clave del negocio | normales |

- **Las dos cosas son independientes a propósito.** Hasta el 2026-12-14 solo `silenciosa` cambiaba de clave, y el arnés solo la pone en los negocios reales: por eso la primera corrida en pruebas sobre Prodeseg Test la pagó entera la clave del negocio. Silenciar sigue siendo cosa de `silenciosa` sola.
- **El alias de la columna no cambia:** sigue siendo `openai_api_key_bot`, que es como la leen `Variables`, `BOT_BUILD_REQUEST` y los nodos de audio y embeddings. Cambiarlo obligaría a tocarlos todos sin ganar nada.
- **No se lee de la instantánea.** `_shared/silent-test-conversation.ts` lee la marca de `cw.conversations_current_v2`, que la recibe con el primer webhook: en el turno 1 puede no estar, y ese turno caería en la clave del negocio, que es justo lo que se quiere evitar.
- **Ni de `messages[0].sender`, que en el primer webhook viene `null`.** Esa fue la misma trampa un nivel más abajo: con la ruta del mensaje, el primer turno de **cada** conversación lo pagaba el negocio, también con la marca `silenciosa`; solo funcionaba del segundo mensaje en adelante. La ruta buena es el contacto de la conversación, `conversation.meta.sender`, que viene lleno desde el primer webhook. Lo cazó el guardián del arnés, con la entrega de `bot_event_deliveries` delante (2026-12-14).
- **El parámetro es una lista cerrada** (`silenciosa`, `qa` o vacío): `queryReplacement` se parte por comas, y ese atributo lo puede escribir cualquiera desde el widget. El texto del visitante nunca viaja a la consulta, y se comprueba con `Array.includes`, no con una búsqueda por clave en un objeto, que devolvería `constructor` y compañía.
- **El respaldo se queda:** sin clave de QA cargada, el `coalesce` cae en la del negocio y el asistente responde igual. Quien la exige es el arnés, que **aborta antes de mandar un solo mensaje** si el negocio no la tiene.
- Parches, en este orden, los tres por `n8n_guarded_deploy`: `scripts/n8n_qa_openai_key_2026-12-13.mjs`, `scripts/n8n_qa_openai_key_toda_qa_2026-12-14.mjs` y `scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs`. Guarda: `tests/features/qaOpenAiKey.test.mjs`.

**Por qué nodos HTTP y no LangChain:** la credencial de los nodos LangChain no acepta expresiones. **`options.baseURL` no sirve como atajo:** `lmChatOpenAi` lo ignora, incluso con una URL fija (probado).

**Contratos:**

1. `RESPONSE_CHUNKER_FINAL` lee `item.output ?? item.text ?? item.message`, así que `BOT_PARSE_RESPONSE` emite `{ output }` y `BOT_SAVE_MEMORY` lo reemite.
2. `BOT_SAVE_MEMORY` va antes de `Get Chat History1`, que lee el último mensaje `ai`.
3. Basta insertar `(session_id, message)`: el trigger deriva el resto.
4. El texto va por parámetros `$1..$3`, porque puede traer comillas.
5. `BOT_LOAD_MEMORY` lleva `alwaysOutputData`: sin historial, la rama seguiría sin items.
6. `BOT_WHISPER_TRANSCRIBE` usa la propiedad binaria `file` de `Download Audio1` y devuelve `{ text }`, que lee `Prepare Text1`.

**Para ubicar un cambio en el tiempo:** las ejecuciones guardan en `workflowData` una copia del flujo tal como estaba al correr.

---

## 12. Lectores de la memoria

`message.data.content` es el lugar del texto, y hay tres tipos de lector: `BOT_BUILD_REQUEST`, `EXTRACT_CONFIRMATION_TEMPLATE` con `EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL`, y el código generado por `buildMatcherCode()` en `bre.matcher_versions`.

Un lector desactualizado **no da ningún error**. El bot confirmó reuniones que nunca se crearon, porque la rama «no detectado» de esos nodos no tiene nada conectado, y el embudo dejó a todos los leads en `solicita_informacion`.

---

## 13. Zonas horarias en reuniones

- **La zona del negocio es `bre.agenda_configs.timezone`**, expuesta como `business_timezone`. `bre.service_hours.timezone` es la de Disponibilidad y por defecto vale `America/Guayaquil`: usarla corrió un evento 7 horas.
- **El correo al cliente muestra su hora** (`fecha_usuario`, `hora_usuario`), con su ciudad y país.
- `scheduled_appointments.appointment_time` guarda la hora **del negocio**.

---

## 14. `requester_timezone` y aviso al negocio

`requester_timezone` se deduce de la ciudad y el país del cliente con la misma tabla de `supabase/functions/_shared/timezone.ts`: **hay que mantener las dos listas iguales**. La fila guarda `appointment_timezone`, `business_timezone` y `requester_timezone`.

`Business Meeting Email` → `Send business notification` avisa al negocio con su propia hora, a `notification_email`, si `notify_appointments` lo permite.

---

## 15. El evento no depende del formato del modelo

`start_event` y `end_event` se arman por código en RFC3339 a partir de `fecha_negocio` y `hora_negocio`. Google Calendar responde 400 con cualquier otro formato, y lo que escribe el modelo varía.

---

## 16. Qué comprobar en una reunión de punta a punta

El evento en el instante correcto del calendario del negocio, cada correo en su hora, la fila con las tres zonas y el mismo enlace en evento, chat, correo y fila. La última comprobación completa está en [`REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md`](docs/qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md).

---

## 17. Prueba gratuita: no se guarda la reserva

`TRIAL_PERSIST_GATE`, justo antes de `create new appointment`: con `plan_tier = 'trial'` no se inserta la reserva ni se envía Meta CAPI. El bot confirma por chat y envía los correos, y reserva en modo `demo` (§66). `plan_tier` sale de `public.organization_plan_tier()`, que por defecto es `paid`, para no degradar nunca a un negocio por error.

**Para insertar un nodo**, busca su predecesor recorriendo `connections`, nunca por el nombre del vecino: varios nombres de nodos llevan caracteres invisibles (U+200B).

### 17.2. `npm run verify:n8n`

Comprueba las reglas críticas de los flujos vivos: horario por día, `errorWorkflow`, conexiones, reglas de cada sección. Sirve también para detectar una edición manual en la interfaz, que puede revertir un parche sin avisar.

### 17.3. Un nodo Code con la sintaxis rota no avisa al guardar

n8n lo acepta y falla solo al ejecutarse. Lo cubre la regla `todos los nodos Code compilan`, que nombra el nodo y su error. Los nodos que usan `await` en su nivel superior se compilan con `AsyncFunction`.

---

## 18. `Agent?`: el negocio silencia al bot por contacto

El IF `Agent?` lee el atributo de contacto `agente`: el bot solo responde si no está marcado. El panel de conversación lo expone como la casilla **«Seguimiento manual»** ([manual](docs/conversaciones/PANEL_DE_CONVERSACION.md)). No lo borres ni lo renombres: es parte del producto. `OUT_OF_HOURS_NOTICE` lo lee igual: fuera de horario, a un lead en seguimiento manual no se le manda el aviso.

- **Se lee del `Webhook`, nunca de un nodo posterior a `BOT_DELIVERY_CLAIM`** (`$('Webhook').first().json.body.sender.custom_attributes.agente`, o `conversation.meta.sender` si faltara; la expresión exacta vive en `scripts/n8n/agent-gate.mjs`). `BOT_DELIVERY_CLAIM` es un nodo de Postgres y su salida es solo `{ first_time }`: desde ahí ningún ítem trae `body`.
- **Incidente del 2026-12-23 (Metrovalores):** «el botón de seguimiento manual no funciona, pasa en todos los contactos». Desde el 2026-11-05 `Agent?` leía `$('Incoming Message?').first().json.body…`; `Incoming Message?` corre después del claim, la lectura daba `undefined` y n8n trata lo vacío como «falso»: el asistente nunca callaba, sin error ni aviso. En producción, con la casilla marcada, respondió tres mensajes seguidos en la conversación 90 y otros en la 23 y la 84 (a n8n le llegaba `agente = true` en `bot_event_deliveries.payload`). Arreglo: `scripts/n8n_agent_gate_from_webhook.mjs` (por `n8n_guarded_deploy.mjs`); la condición siempre evalúa un booleano. Guardas: `tests/features/agentHandoffGate.test.mjs` (evalúa la condición con el ítem que de verdad tiene cada nodo) y la regla de `verify:n8n`, que además falla si **cualquier** nodo lee `.json.body` de un nodo posterior al claim.
- **Antes de concluir «la casilla no funciona»:** `organization_action_log` (`toggle_agent_handoff`, con `seguimiento_manual`) dice cuándo se marcó y desmarcó, y `bot_event_deliveries.payload.sender.custom_attributes.agente` qué recibió n8n en cada mensaje. Una respuesta del asistente con la casilla apagada en ese momento no es la falla.

### 18.1. Correos Brand V2

Solo se cambian con `scripts/n8n_email_brand_v2.mjs`, que no toca credenciales, conexiones, `active`, `binaryMode` ni `errorWorkflow`. Los colores `#152252`, `#203885` y `#f8c630` están prohibidos.

---

## 19. Campañas de seguimiento y errores técnicos

| Flujo | Se genera con |
|---|---|
| `Follow-up Campaigns` (16 nodos) | `scripts/n8n_followup_campaigns_workflow.mjs` |
| `Technical Support Simplia Leads` | `scripts/n8n_technical_support_workflow.mjs` |

**No se editan a mano.**

**Campañas** ([manual](docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md)): Postgres decide a quién escribir (`claim_due_followups`) y n8n solo envía.

1. Nunca uses `splitInBatches`.
2. El token de Chatwoot sale del item, nunca de una credencial compartida.
3. Lee los datos con `.item`, no con `.first()`.
4. `claim_due_followups` **no es de solo lectura**: para inspeccionar, usa `begin; … rollback;`.

**Errores técnicos:** es el único flujo de errores; un flujo nuevo solo apunta `settings.errorWorkflow` aquí. Escribe en `public.n8n_error_logs`, con `organization_id` y `bre_project_id` nulos, y el payload entero del Error Trigger: si falló un nodo HTTP, trae el pedido con sus encabezados (`api_access_token`, `Authorization`, `x-bot-runtime-secret`). **La base los tapa al guardar** con el disparador `redact_secrets` (migración `20261209140000`, en su rama hasta subir; `docs/operacion/INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md`): un nodo nuevo que mande otro encabezado con credencial debe quedar cubierto por `is_sensitive_log_key`, y `n8nErrorLogRedaction.test.mjs` lo exige. Avisa por correo y WhatsApp a `public.n8n_alert_targets()`, configurable en `/admin` → Operación. **Nunca se queda sin destinatarios:** una lista vacía cae a los valores por defecto. Sus nodos usan `continueRegularOutput`, así que una ejecución en verde no prueba que el aviso salió: confirma con la fila y el correo real.

**Chatwoot de prueba apagado (en producción desde el 2026-12-13):**
- Después de registrar, si el pedido que falló iba a uno de los 5 hosts de `public.chatwoot_test_instances` (`request_url`, sacado de `error.context.request.uri`), el flujo sondea `GET /api` en ese momento.
- Solo calla el aviso si no responde. Cualquier otro destino avisa como siempre, y si la base o la sonda fallan, el aviso sale.
- No es el filtro por texto que §79 descartó: decide por el destino del pedido y una sonda, nunca por el mensaje.
- Se despliega con `node scripts/n8n_technical_support_workflow.mjs --env=produccion --confirmar-produccion --apply`, que se detiene si lo vivo no es igual a `n8n/workflows/soporte-tecnico.json` ni a una versión anterior suya en git (una copia vieja sin tocar a mano se actualiza), toma la identidad de cada nodo (`id`, `webhookId`) de lo versionado y, en un nodo nuevo, de su nombre (`stableNodeId`, igual en los dos entornos), conserva las sticky notes y guarda un respaldo para `--restore`.
- Detalle: `docs/operacion/ENTORNO_DE_PRUEBAS.md` §10.

---

## 20. `META_CAPI_GATE`

Ver §5. Comprueba `meta_capi_enabled` y `meta_capi_dataset_id`. La regla `§5` de `verify:n8n` protege que el evento salga de `Variables`, nunca de literales.

---

## §21 — Catálogo (RAG) en cada mensaje

Entre `BOT_LOAD_MEMORY` y `BOT_BUILD_REQUEST`:

| Nodo | Qué hace |
|---|---|
| `RAG_GATE` | `Variables.has_catalog === true` (`exists`, nunca `count(*)`: corre en cada mensaje) |
| `RAG_EMBED_QUERY` | Embedding con `text-embedding-3-small` y `openai_api_key_bot` |
| `RAG_SEARCH` | `public.bre_search_catalog`, umbral 0.30 ([manual](docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md)) |

**Un fallo aquí nunca deja mudo al bot:** sin catálogo, el gate va por la rama falsa; si falla el embedding, `continueErrorOutput` sigue directo a `BOT_BUILD_REQUEST`; sin coincidencias, `alwaysOutputData` deja un agregado nulo que se trata como «sin catálogo». Se rechaza `continueRegularOutput`. **Costo asumido:** `continueErrorOutput` no dispara el flujo de errores, así que una clave mala degrada en silencio.

### §21.1. `queryReplacement` se parte por comas

Un embedding de 1536 dimensiones es una lista de comas. Usa la forma de **array**.

### §21.2. Frontera entre negocios

n8n no tiene grants sobre `bre`. `bre_search_catalog` es `security definer` y el `where c.project_id = p_project_id` de su cuerpo es la frontera. El nodo no lleva `{{ }}`: todo va por parámetros.

---

## §22 — Citas emite plano; reuniones, anidado

`EXTRACT_CONFIRMATION_TEMPLATE` emite `json.product` en citas y `json.output.product` en reuniones. Confundirlos deja el atributo vacío **sin ningún error**, y por eso nunca se comparte una misma transformación entre los dos. `verify:n8n` §22 lo comprueba en ambos sentidos.

Cuando el árbol captura `producto_interes`, el compilador añade `Producto de interés: [producto]` a la confirmación; el extractor lo lee por etiqueta, `save data1` escribe el atributo y `create new appointment` la columna `product`.

---

## §23 — `producto` siempre es el valor canónico

`Resolve Business` expone `producto_valores` como **texto** (`json_agg(...)::text`, por la misma trampa de §21.1), con los valores del árbol y los nombres del catálogo. El extractor normaliza en tres intentos: igualdad tolerante, canónico contenido en lo extraído y, solo si el modelo omitió la línea, el canónico presente en la confirmación **si es exactamente uno**. Con dos, `null`: adivinar es peor.

`descripcion` alimenta la descripción del evento y **nunca** el producto. Pruebas: `tests/features/productoCanonicoReuniones.test.mjs`. **Lección:** antes de endurecer el prompt, comprueba que alguien lea el valor que el modelo escribe.

---

## §24 — Correos al agendar en citas

```text
create new appointment ─┬─ META_CAPI_GATE → …
                        └─ Appointment Email → Send appointment confirmation
                           → Business Appointment Email → Send business appointment notification
```

- La condición vive en el constructor, no en un IF: `to` vacío hace que el emisor devuelva `{sent:false}` sin fallar. Al negocio se le deja vacío con `notify_appointments === false`.
- La rama de CAPI va primero: un fallo de correo no se come el evento de conversión. No cuelgues los correos al final de la cadena, porque `META_CAPI_GATE` suele ir a falso.
- No se inventa un «qué llevar» por negocio: nadie lo aprobó.

---

## §25 — Troceo de la respuesta

`RESPONSE_CHUNKER_FINAL` entrega hasta 5 mensajes (`part_1..part_5`).

- Una tanda de viñetas va junta (`groupContiguousByCount(itemBlocks, 1)`).
- Tope objetivo de 350 caracteres, cortando por párrafo, línea, frase y espacio. **Es un objetivo, no una garantía:** con 5 huecos, truncar perdería texto del negocio, así que el exceso se deja pasar. Por eso `troceoRazonable` de la batería usa 700.
- La confirmación de reuniones sale antes (`isConfirmationMeeting`), como un solo mensaje y sin líneas internas. `verify:n8n` §25 vigila ese orden.
- **El código de citas y el de reuniones no es idéntico:** comparten nombre e implementaciones distintas.

Pruebas: `tests/features/chunkerLongitud.test.mjs`.

---

## §26 — El día de la semana lo calcula n8n

`buildOfficialCalendarBlock()` inyecta `CALENDARIO_OFICIAL`: la tabla `fecha = día` de los próximos 45 días, por zona horaria, con la regla de no deducir nunca un día. El modelo se equivocaba por uno y rechazaba días válidos.

**Trampa de prueba:** los saltos de las plantillas viajan escapados, así que `\b` no ve frontera tras `\n`. Normaliza antes de buscar.

**Un cambio en el compilador no llega solo a un negocio:** hay que desplegar `onboarding-bre-api` y regenerar su versión. Por eso lo urgente se corrige en n8n, que lee el prompt en cada mensaje.

---

## §27 — Una plantilla pesa más que una regla

Cuando una instrucción del prompt compite con una frase que el propio bot acaba de decir, **gana la frase**. Una bienvenida de citas que anunciaba «elegir la sede» hacía saltar el árbol la mitad de las veces. Dos refuerzos de la regla solo movieron el fallo de sitio, que es la señal de estar tratando el síntoma.

`buildAppointmentTemplates` recibe `hasQualifyingTree`, y con árbol la bienvenida anuncia las preguntas. Antes de endurecer una regla, comprueba si alguna plantilla la contradice.

---

## §28 — Contar el dato en `compiled_prompt`

Un bloque puede estar en `bre.prompt_blocks`, verse bien en Ajustes y en los diffs, y **no estar en el prompt que recibe el bot**, porque el compilado se arma aparte. Cuando el bot ignore un dato configurado, cuenta ese dato en `compiled_prompt`: es más rápido que cualquier teoría sobre el modelo.

`buildAgendaHoursBlock(agenda)` da zona, duración, intervalo, cupos y rangos por día, más «una hora dentro de estos rangos es VÁLIDA»: sin esa frase, el modelo trata la tabla como sugerencia. Pruebas: `tests/features/meetingPromptCompilation.test.mjs`.

---

## §29 — Instrucciones internas y viñetas sueltas

- Los bloques escritos en imperativo llevan `INSTRUCCIÓN INTERNA (no la copies…)`: el modelo no los distinguía de un mensaje para enviar.
- `REGLA DURA DEL HORARIO DE SEDE`: lo que cae dentro del horario es válido. Tener el dato no basta; hay que prohibir inventar restricciones.
- `pegarVinietasHuerfanas` une al bloque anterior un bloque de solo viñetas de hasta 120 caracteres.
- `bre.locations` **no tiene** horario estructurado, solo el texto libre `hours`.

---

## §30 — Mira `n8n_error_logs`, no solo el comportamiento

Las pruebas conversacionales no ven estos fallos: revisa `public.n8n_error_logs` después de cada corrida.

- **`save data1`:** cada valor va como `{{ JSON.stringify(valor ?? '') }}`, sin comillas alrededor. Interpolarlo crudo rompía el cuerpo con cualquier comilla o salto de línea.
- **Ocupación del hueco:** `Does that appointment already exist?` calcula también `ya_tiene_cita`, réplica de la clave del índice, y la rama «ya existe» responde al cliente distinguiendo «ya la tenía» de «se acaba de llenar».
- **Por qué no `onError` en el insert:** el cliente ya leyó que su cita está agendada. Tragarse el error lo dejaría con una cita que no existe.
- **Trampas:** el índice impide que la misma persona reserve el mismo hueco, no que tenga dos citas. `scheduled_appointments.contact_id` es `text`: un `::bigint` falla en producción.

---

## §31 — Ante una violación de restricción, mira las filas

Un `duplicate key` describe el estado de los datos, no la lógica que los escribió. Se gastaron tres diagnósticos en el código antes de encontrar una cita de una prueba manual que ocupaba el hueco.

- La clave del índice separa los espacios de ids (`c:` contacto, `v:` conversación): compara contacto contra contacto, nunca `coalesce(contact_id, conversation_id)` entre filas.
- Dentro de una expresión de n8n, un `\n` puede volverse un salto real y romper el literal: usa `String.fromCharCode(10)` y **ejecuta** la expresión, no la leas.

---

## §32 — Los datos del lead se guardan sin esperar a que agende

`SCORE UPDATE` → `EXTRAER_DATOS_TEMPRANO` → `save lead data early`. Es adicional: `save data1` sigue escribiendo todo al confirmar y su valor manda.

Sus dos guardas no son opcionales:

1. Solo escribe un campo **vacío**: un dato equivocado es peor que uno tardío.
2. Solo acepta lo inequívoco: `me llamo`, `mi nombre es`, `(le) habla`. **`soy X` se rechaza a propósito:** «soy de Quito» daría «de Quito».

`save lead data early` lleva `continueRegularOutput`, porque la respuesta al cliente ya salió. Eso lo hace frágil: si se desconecta, la captura desaparece sin error, y por eso existe la regla `§32` de `verify:n8n`. Un patrón nuevo entra con su guarda y su prueba (`tests/features/capturaTemprana.test.mjs`).

---

## §33 — En reuniones, el control del hueco va primero

```text
If6 → control de hueco → (ocupado) Answer reunion duplicada
                       → (libre) Create an event → correos → TRIAL_PERSIST_GATE → create new appointment
```

**No muevas el evento ni los correos detrás del insert:** `TRIAL_PERSIST_GATE` corta el insert en prueba gratuita y esos negocios se quedarían sin evento y sin correos. Dos conversaciones simultáneas las detiene el índice único.

**Trampas:**

- `That appointment already exists?` usa `or`: con `and`, un hueco lleno de otra persona llegaría al insert.
- Hay cuatro nodos que empiezan por `retrieve values` y sus nombres llevan U+200B. Resuélvelos por su papel: el correcto es el único que entra a `TRIAL_PERSIST_GATE`.

---

## §34 — En prueba gratuita, citas también envía sus correos

La rama falsa de `TRIAL_PERSIST_GATE` va a `Appointment Email`. Es seguro porque esos nodos solo leen `EXTRACT_CONFIRMATION_TEMPLATE` y `Variables`. Regla `§34` de `verify:n8n`.

**Para comprobarlo con un negocio en prueba:** agenda y mira 0 filas en `scheduled_appointments`, con `Send appointment confirmation` y `Send business appointment notification` en `sent: true`. Si el negocio no captura correo, el primero devuelve `{sent:false, reason:'sin destinatario configurado'}`, y es correcto. Ponerle prueba gratuita a un negocio ya activo le borra la suscripción, y el cron puede purgarlo: no lo hagas para probar.

---

## §35 — `BOT_OPENAI_CHAT` reintenta

`retryOnFail`, 3 intentos con 2 s entre ellos, porque OpenAI a veces devuelve un 5xx en HTML. Se rechazó `continueRegularOutput`: un item vacío haría que el bot contestara con la nada. Si los reintentos fallan, responde `ASSISTANT_FAILURE_NOTICE` (§79).

---

## §36 — Detectar la confirmación sin depender de lo decorativo

En reuniones, `has_confirmation_block` exige la frase ancla más otra marca, no todas: el modelo a veces omite «Plataforma: …», y sin esto se detiene sin evento, sin fila y sin error justo después de confirmar. Es intermitente, que es lo que lo hace peligroso. El ancla sola tampoco basta, porque se puede hablar de la confirmación sin confirmar.

**No se arregla endureciendo el prompt:** se arregla en la detección. En citas se exige `le esperamos el … a las … en …` porque ahí viajan los datos. Pruebas: `tests/features/deteccionConfirmacionReuniones.test.mjs`.

---

## §37 — Viñetas sin valor

El troceador quita las líneas como `• Teléfono:` o las que traen `N/A`, `null`, `no registrado` o `-`, en todas las plantillas. Sin dos puntos no toca nada: `• Nombre y Apellido` es un elemento de lista.

**Lo que el modelo incumple pese a una regla explícita se le quita con código.**

**Las barras invertidas se degradan en tránsito:** `/^\s*[•\-]\s+/` llegó como `/^s*[•-]s+/` y el filtro dejó de filtrar, con la verificación en verde. Escribe los parches con `String.raw`, evita barras cuando se pueda y prueba ejecutando (`tests/features/vinietaSinValor.test.mjs`).

---

## §38 — El cliente como invitado y el último inicio válido

- **`Create an event`** lleva `attendees: [{ email, displayName }]` y `sendUpdates=all`: sin ese parámetro, Google no avisa y el evento puede no aparecer. El cliente recibe dos avisos. Si rechaza el evento en su calendario, la fila **no** se cancela: la manda el bot.
- **La guarda del correo usa `indexOf`, sin regex**, por la misma degradación de §37: `[^@\s]` llegó como `[^@s]`, excluyó la letra «s» y dejó eventos sin invitado. La regla `§38` comprueba que el patrón degradado no esté.
- **`buildAgendaHoursBlock`** da el último inicio ya calculado con `duration_minutes` real: `- lunes: 08:00 a 18:00 (último inicio 17:30)`. Sin eso, ofrecía la hora de cierre como inicio.
- **La hora** se lee en `requester_timezone`, se convierte a `business_timezone` y se valida convertida. Quito 09:00 → Madrid 16:00 agenda; Quito 15:00 → Madrid 22:00 se rechaza nombrando las dos horas.

---

## §39 — Capturas del árbol al confirmar

Fuente única de etiquetas: `QUALIFYING_PERSISTED_CAPTURES` (`_shared/qualifying-tree.ts`).

1. `EXTRACT_CONFIRMATION_TEMPLATE` lee `Producto de interés`, `Necesidad principal`, `Volumen o frecuencia` y `Presupuesto estimado`.
2. `save data1` escribe los atributos de Chatwoot.
3. `create new appointment` guarda el resto en `metadata.qualifying`.

Si el compilador y el extractor se separan, el dato se pierde **sin error**: lo vigilan `tests/features/qualifyingCapturesParity.test.mjs` y la regla §39. `lead_clasificacion` no se persiste a propósito: la única vía sería un mensaje que lee el cliente.

**Trampas:**

- **El extractor tiene dos capas.** Agregar un campo solo a la interna compila y falla en producción con `ReferenceError`. Comprueba que cada campo esté declarado en la capa que lo usa.
- **`metadata` es jsonb.** Como string se guarda entrecomillado y `metadata->'qualifying'` da NULL, sin error. Arma el objeto en el nodo Code y no lo envuelvas en `JSON.stringify`.
- **Las anclas no se comparten entre flujos:** difieren en indentación y nombres.
- **Para quitar una columna que una consulta viva usa:** primero n8n, después la migración. Al revés, `Resolve Business` falla en cada mensaje de todos los negocios. Revisa también los triggers que la referencian.

Lo que el cliente responde antes de agendar queda en el motor (`lead_request_values`) y se ve en la ficha del lead (§79).

---

## §40 — El producto se detecta en cada turno

El lead se reparte a su asesor antes de confirmar, así que `producto` no puede esperar a la confirmación. `EXTRAER_DATOS_TEMPRANO` empareja el mensaje contra `producto_valores`, que une los valores del árbol y las fichas activas del catálogo.

- **`EXTRACT_CONFIRMATION_TEMPLATE` emite `producto || el actual del contacto`**, porque `save data1` escribe con `?? ''` y una confirmación sin producto lo borraría.
- **El `fold` de comparación está en tres sitios** (dominio, espejo Deno y `jsCode`) y debe ser idéntico: si difieren, el lead queda con un producto que la cola no sabe filtrar, sin error. `tests/features/assignableProductsParity.test.mjs`.
- **A propósito no detecta** un «2» suelto ni un mensaje con dos productos.

---

## §41 — Etiquetas: ver §83

Una sola etiqueta por conversación, y la decide el servidor, no n8n (§83). Cada `POST .../labels` de Chatwoot **reemplaza** el set completo: por eso ningún nodo escribe una lista.

---

## §42 — Auditoría de SQL y de agendamiento

Tablas insert-only, con `organization_id` resuelto por trigger desde `bre_project_id`.

| Nodo | Tabla | Se dispara |
|---|---|---|
| `sql classification gate` → `log sql classification` | `lead_sql_classifications` | `interesado`, `tiene_dudas`, `cita_agendada` o `PLANTILLA_NO_APLICA`, con su motivo (§52) |
| `log appointment status` | `lead_appointment_status_events` | Al confirmar (`scheduled`) |
| `log appointment status cancelled` | Igual | Desde `delete quote` |
| `appointment progress gate` → `log appointment progress` | Igual | `proposed` y `pending_data` (§43) |
| `log qualifying answers` | `lead_qualifying_answers` | Al confirmar (§44) |

---

## §43 — Estados de la cita

`proposed` y `pending_data` salen de una lista de plantillas en `appointment progress gate`. `completed` y `no_show` **no se pueden detectar**: los marca el asesor en Seguimiento (`record_appointment_status_event`).

---

## §44 — Respuestas auditadas

`log qualifying answers` inserta de 0 a 4 filas, una por captura con valor. Solo corre si el lead confirma. Rastrear cada pregunta aquí exigiría tocar `Resolve Business`; lo que se pregunta y responde en cada turno está en el motor (`qualification_turns`).

---

## §45 — `queryReplacement` siempre como un array único

```text
={{ [ valor1, valor2 ] }}
```

Varios `{{ }}` sueltos en texto concatenan un string que solo parece un array, y falla con `there is no parameter $N`. Estos nodos no escribieron ni una fila desde que se crearon hasta que se comprobó por SQL. **Después de agregar un nodo de auditoría, cuenta las filas.**

---

## §46 — Reforzar el prompt no arregla una regla de flujo

Tres refuerzos de texto para una pregunta bloqueante se quedaron en un 20-33 % de acierto, sin mejora medible. Una regla que debe cumplirse siempre se escribe en código, y por eso el árbol es del motor (§63).

---

## §47 — `QUALIFYING_ENFORCE_GATE`

Con `stage = enforce`, el motor manda y esta guarda no agrega nada (`qualifying_reinforcement` queda vacío). Solo aporta con el motor apagado para un negocio.

**Dos lecciones de cuando se agregó, que dejaron al bot mudo:**

1. **`BOT_BUILD_REQUEST` debe ejecutarse una vez.** Las salidas de un IF que reconvergen son un diamante, no ramas independientes. Una rama paralela de verdad lo dispara antes de que exista `compiled_prompt`. Inserta en serie, antes del fork.
2. **Una línea que solo corre en el caso raro esconde su error.** `systemContent` es `const`: reasignarlo solo fallaba cuando la guarda tenía algo que decir.

---

## §48 — Un `SELECT` sin filas detiene la rama

Sin `alwaysOutputData`, una consulta con 0 filas no emite items y todo lo que sigue no corre, con la ejecución en `success`. **Toda consulta en el camino de la respuesta cuyo resultado vacío sea normal lleva `alwaysOutputData`.** Señal: ejecuciones de 3 a 5 s, más rápidas que un turno con modelo.

---

## §49 — Ver §83

---

## §50 — Respuesta múltiple

Un solo número, sin coma, también es una respuesta completa.

---

## §51 — `PLANTILLA_LEAD_CALIFICADO`

Aceptar avanzar no reinicia el árbol. Solo se vuelve a P1 tras una reserva ya confirmada.

---

## §52 — Cada SQL facturado tiene su motivo

`billing_qualified_leads` lee los eventos de etiquetas, no esta auditoría: la facturación puede ser correcta sin que quede el porqué. Para comprobarlo, cruza las dos tablas. **Límite:** una confirmación que detecte solo `EXTRACT_CONFIRMATION_TEMPLATE`, sin que el matcher marque `cita_agendada`, no deja fila; en la app se ve «Sin registro de auditoría».

---

## §53 — El negocio se resuelve por token y cuenta

Post-mortem: [`INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md`](docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md).

- El webhook «SimpliaLeads Bot» lleva `?integration=<webhook_route_token>` (`_shared/n8n-bot-webhook.ts`).
- `alwaysOutputData` + `BUSINESS_RESOLVED_GATE`. Sin negocio: con un mensaje `incoming`, `Stop and Error` «Webhook sin negocio identificable», que avisa a Soporte técnico; con uno saliente, fin silencioso, porque los mensajes del propio bot también pasan por aquí.
- **Trampa:** `ensureChatwootWebhook` compara la URL exacta. Al cambiarla, borra todas las variantes viejas (`staleN8nBotWebhookUrls()`) o cada mensaje recibirá dos respuestas.

---

## §54 — Meta se une por negocio

`cw.meta_capi_configs` y `cw.meta_ads_configs` son únicas por `organization_id`, y `Resolve Business` las une por `oca.organization_id`, nunca por `chatwoot_account_id`.

---

## §55 — Ningún nodo Postgres interpola valores

Todo va como `$n::text` con `queryReplacement` en array (§45). Fecha, hora y sede salen del texto del modelo, así que un cliente podría empujar una comilla hasta la base. Toda búsqueda por `conversation_id` filtra también por `bre_project_id`, porque los ids se repiten entre instancias.

---

## §56 — Firma HMAC del webhook: exigida

`Webhook` (`rawBody: true`) → `CAPTURE_RAW_BODY` → `Resolve Business` → `BUSINESS_RESOLVED_GATE` → `VERIFY_CHATWOOT_SIGNATURE`. Una firma inválida o ausente hace fallar la ejecución y avisa a Soporte técnico. Revertir: `node scripts/n8n_set_signature_enforce.mjs --off --apply <flujo>`.

- `signature_status`: `valid`, `invalid`, `no_secret`, `missing_headers` o `no_raw_body`. Ventana de 300 s.
- Los bytes exactos están en `binary.data`, legibles con `this.helpers.getBinaryDataBuffer(0, 'data')` solo desde el nodo que recibe ese item.
- **El sandbox no tiene `crypto`**, ni `crypto.subtle`: el HMAC-SHA256 va en JS puro (`scripts/n8n/chatwoot-signature-code.mjs`, con prueba contra `node:crypto`).
- Volver a serializar el JSON no reproduce los bytes que firmó Ruby.
- Para probar sin modelo: una nota privada genera `message_created` y termina en `Incoming Message? → false`.

---

## §57 — La plataforma de la reunión se calcula

Cuatro puntos deben coincidir: la plantilla (`{{ … calendar_provider === 'microsoft' ? 'Microsoft Teams' : 'Google Meet' }}`), la lista blanca de `RENDER_PROMPT_FROM_DB`, `getMeetingPlatformLabel()` en `EXTRACT_CONFIRMATION_TEMPLATE` y `RESPONSE_CHUNKER_FINAL`, que conserva toda línea con «plataforma».

**El correo se corrige en runtime; el chat depende del prompt publicado.** Un negocio con una versión anterior sigue diciendo «Google Meet» en el chat hasta republicar. **Probar que la reunión se creó no prueba que el texto sea correcto.**

---

## §58 — Identidad y etiquetas

- **`BOT_BUILD_REQUEST`:** `identityRule`: nunca bot, asistente virtual ni agente, y no afirma ser una persona si se lo preguntan en serio.
- **`BOT_PARSE_RESPONSE`:** saneador de identidad (no toca «agente de seguros»), retira la oferta final del modelo y las copias de `PLANTILLA_BIENVENIDA_FALTAN_DATOS`.
- **`PIPELINE_STAGE_MATCHER`:** con `enforce`, la etapa sale del estado del motor y emite `label_intent` (§83). **Nunca confía en el `cita_agendada` del matcher por frases:** «¿coordinamos una reunión?» lo activaría; un turno así sube a `interesado`.
- **`Is there a stored poduct?`:** exige además `cita_agendada` en las etiquetas, porque `producto` se detecta temprano (§40).
- **`have doubts?`:** falso con `runtime_override`, porque el despachador ya avisa. Desde el 2026-11-30 sus **dos** salidas van a `TEAM_HANDOFF_GUARD` (§82), que decide si hay una promesa sin aviso; el nodo y su condición se quedan igual porque los vigilan `verify:n8n` y `conversationIdentityLabels`.

**Reforzar el prompt no evitó que cerrara con «¿Desea avanzar…?»: lo resolvió el recorte en `BOT_PARSE_RESPONSE`.**

---

## §59 — Bienvenida y etiquetas para todos

- Sin mensaje previo del asistente, una apertura recibe `PLANTILLA_BIENVENIDA` del negocio, leída del prompt renderizado.
- `Label "desinteesado"` y `Label "desinteesado"1` (imagen, sticker o enlace) mandan un turno `solicita_informacion`: sin etiqueta queda esa, y con una más alta la escalera la conserva. Enviar una imagen no es desinterés.
- En el troceador de citas, una pregunta que introduce una lista va antes de ella.

---

## §60 — Motor para todos y prompt cacheable

- **Motor:** `coalesce(stage, 'enforce')` en `Resolve Business`. Sin versión publicada con instantánea, responde `stage: off` y sigue el asistente normal.
- **Caché:** el primer mensaje de sistema es solo `modelPrompt + identityRule`. RAG, refuerzos e instrucciones del turno van en un mensaje de sistema después del historial. **No metas nada variable en el prefijo:** se pierde la caché.
- **Emojis** (`applyEmojiMode`): `none` quita todos sin juntar líneas; `moderate` nunca borra uno existente y añade uno coherente.
- **`CALENDARIO_OFICIAL`** lo resuelve `RENDER_PROMPT_FROM_DB`, que simula `$now` solo para `setZone().toFormat()`.
- **Con `ready_to_book`:** `knownFields` y `QUALIFIED_LINE`. Horarios libres por código: `FREE_SLOTS`.
- **Pregunta pendiente:** `PENDING_QUESTION` y `PENDING_DEDUPE`: el modelo responde y el código añade «Para continuar: …».
- **Catálogo:** `CATALOG_TURN` y `CATALOG_LIST`.
- **Primer mensaje:** `FIRST_KIND`, `FIRST_OPENING`, `FIRST_DIRECT`. Copia de `classifyFirstMessage`, con prueba de paridad.
- **Cancelar reuniones:** `MEETING_ANCHORS`, `CANCEL_INTENT_REGEX`. Si se edita una plantilla de cancelación, comprueba que el detector la reconozca.

Pruebas: `emojiAndCachePolicy`, `conversationIdentityLabels`, `agendaSlots`, `qualificationIntent`.

---

## §61 — Comportamiento de datos y cancelación

**Motor:** `explain_question` (nunca «Otro»), derivación reversible, nombre por partes (`full_name_partial`), `validateLeadValue` con `normalizePhone(value, country)`. Un dato opcional inválido se pide una vez y se salta. Banderas: `lopd`, `transition`, `lopdPending`, `notice`, `objective`, `product`, `handoffReason`. **`lopd: true` sale con el primer dato del lead** (2026-12-15, `_shared/lopd-notice.ts`): en `ask_field` de la etapa de datos, en la captura temprana de cualquier dato y antes de pedir el apellido; n8n no cambió, porque `QUALIFICATION_DIRECT_REPLY` ya la pega. Si todo llega junto, la pega `BOT_PARSE_RESPONSE` con `lopdPending`. **En `action: handoff`** (derivación tras «Pedir datos antes de pasar al equipo» con los datos completos en un solo mensaje) el runtime (`handoffAfterData`) reserva la marca y manda `lopdPending: true` solo si el aviso aún no salió; `QUALIFICATION_DIRECT_REPLY` (rama final, marca `LOPD_EN_DERIVACION_2026_12_15`) lo antepone a `handoffText` con el mismo `lopdText()`. Parche `scripts/n8n_lopd_en_derivacion_2026-12-15.mjs`: un solo nodo, idempotente, en citas y reuniones; aplicado en los dos entornos (en producción, el 2026-12-29); `verify:n8n` (§79 «puede seguir agendando») acepta la rama final con o sin `handoffLopd`.

**n8n:**

- **`QUALIFICATION_DIRECT_REPLY`:** LOPD desde `PLANTILLA_LOPDP`. Orden: apertura, saludo, LOPD, aviso, transición, error, pregunta.
- **`BOT_BUILD_REQUEST` (`SCHEDULING_RULES`):** horarios en vertical y reglas de fecha.
- **`FIELD_ASK_DEDUPE`:** retira la frase del modelo que pide el dato pendiente.
- **`CONFIRMATION_NOTICES` (troceador de reuniones):** el recorte conserva solo una lista de líneas. **Toda línea nueva en la confirmación debe entrar en esa lista o se borra sin error.**
- **Cancelar** (`label 'solicita_informacion'`) manda `{ kind: 'cancelled' }` (§83): baja `cita_agendada` a `interesado`, y el lead vuelve al Listado.
- **`CANCEL_LIST`:** el listado lo arma el código y debe seguir pasando `EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL`.
- **`CANCEL_YES`:** con una sola reserva, «sí» cuenta como «1»; «sí quiero agendar otra» no.
- **`SQL_AUDIT_FOLLOWS_LABELS`:** `sql_status` sigue a `pipeline_stage`, la etapa del turno (§83).

**Riesgo conocido (B16):** un mensaje que llega después de la espera lanza su propia ejecución y la respuesta puede llegar un turno tarde.

---

## §62 — Qué datos pedir lo decide el motor

No hay listas de campos en n8n. `QUALIFICATION_RUNTIME_ADVANCE` llama `advance`; con `ask_field`, `QUALIFICATION_DIRECT_REPLY` envía la pregunta; `BOT_BUILD_REQUEST` recibe `knownFields`; `QUALIFICATION_OFFER_GATE` y `QUALIFICATION_FINAL_BOOKING_GATE` llaman `authorize_booking`, que vuelve a evaluar condiciones antes de reservar. En reuniones, correo y ciudad son obligatorios en todas las ramas. Regla §62.

---

## §63 — El motor es dueño del árbol

`RUNTIME_TREE_BOUNDARY`: con `enforce`, `BOT_BUILD_REQUEST` quita de la copia enviada al modelo el bloque entre `PREGUNTAS FILTRO (ÁRBOL DE CALIFICACIÓN)` y la sección siguiente. El árbol sigue intacto en la base. Así el modelo no puede anunciar ni enumerar opciones. Sin vocabulario sectorial en el código: `qualificationInitialRouting`, `qualifyingRuntimeParity` y `qualificationN8nWiring` lo vigilan. Lo que decide cada turno está en §78.

---

## §64 — Suspensión de cobranza

Ver §2. Script: `scripts/billing/deploy-billing-suspension-gate-2026-10-23.mjs`. Regla §64.

---

## §65 — Todo turno deja un siguiente paso

`CONVERSATION_CONTINUITY_INVARIANT` en `BOT_PARSE_RESPONSE`, con `enforce` y sin él. Prioridad: pregunta o dato exacto del motor, pregunta presente en la respuesta y, como red de seguridad, «¿Desea que avancemos para coordinar una cita/reunión?». No corre con la conversación derivada, descalificada, reservada, confirmando, cancelando o si el cliente ya rechazó avanzar.

---

## §66 — Agendamiento sin correo

Producto: [`CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md`](docs/onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md).

`Resolve Business` calcula `scheduling_mode`: `demo` (prueba), `no_email` (falta el correo activo y, en reuniones, el calendario) o `real`. **La regla vive en tres sitios y cambia en los tres:** `resolveSchedulingMode`, `_shared/scheduling-integration.ts` y esta consulta.

Si no es `real`: los correos no se envían; `Create an event` devuelve un evento vacío dentro del mismo nodo; `send link meeting id` dice «Un asesor le compartirá el enlace…»; `BOT_PARSE_RESPONSE` quita invitación, plataforma y aviso de spam. `create new appointment` guarda `metadata.scheduling_mode`. El extractor acepta este caso con `MEETING_NO_EMAIL_BLOCK` (§75).

El troceador no separa una lista de una introducción terminada en «:».

---

## §67 — Emojis por dato pedido

Con «Moderado», `bulletPool` cubre los datos del lead antes que los temas de productos: 👤 nombre, 📱 contacto, ✉️ correo, 🪪 identificación, 📍 ciudad, 🎂 edad, 👨‍👩‍👧 edades y géneros, 🔢 placa. Marcador `LEAD_FIELD_EMOJIS`.

---

## §68 — El llamado a agendar solo sin otro paso

`CONTINUITY_ONLY_WHEN_IDLE`: cualquier pregunta en la respuesta cuenta como siguiente paso. Con una reserva confirmada no se ofrece agendar; se detecta recorriendo `BOT_LOAD_MEMORY`. **Si cambias el texto de la confirmación o de la cancelación, revisa estas frases.**

---

## §69 — Presentación de la pregunta

`polishQuestion` y `polishOption` muestran `¿…?` y mayúscula inicial sin cambiar la configuración. Solo `/start` suelto es una apertura: lo que venga detrás es el mensaje del cliente.

---

## §70 — Prueba gratuita activa

`can_run_organization_automation()` también vale con `trial_active` y `trial_ends_at` sin vencer. Campañas y Meta CAPI excluyen la prueba por su cuenta.

**Dos conversaciones para un contacto nuevo** con dos mensajes en el mismo segundo es una carrera de Chatwoot, no nuestra.

---

## §71 — Elegir horario se resuelve en código

`BOOKING_DIRECT` (`BOT_BUILD_REQUEST`): lee día y hora del mensaje, con tolerancia a errores de escritura; «sí» recupera la elección anterior. Compara con `runtime.freeSlots`:

| Caso | Respuesta |
|---|---|
| Hora libre y datos completos | Confirmación |
| Hora libre, falta un dato | Pide solo ese dato |
| Hora ocupada | Las 4 horas libres más cercanas del día |
| Día sin horarios | Los días que sí tienen |

`noWaitLine`: nunca dice que va a validar ni pide esperar.

**Zona horaria:** en reuniones, solo se resuelve en código si la zona del cliente es la del negocio; si no, convierte el modelo.

**LOPD una vez (`LOPD_ALWAYS`):** para no repetirla, se busca en la memoria la frase de la plantilla posterior a `[nombre]`.

**Límite:** sin versión publicada no hay `freeSlots`, y el modelo lleva la agenda.

---

## §72 — Confirmación y bienvenida

- **Sin correo ni calendario,** el cliente ve solo la reserva y «Un asesor le compartirá el enlace…». La memoria guarda la plantilla completa, porque de ahí se extrae la reserva.
- **Día mal escrito:** distancia de Damerau, hasta dos errores si comparte casi todas las letras. «ienres» es viernes; «tienes» no.
- **`shortBusinessSummary`:** primera frase de la propuesta de valor en la bienvenida. Una plantilla editada por el negocio se respeta (`applyTemplateOverride`).
- **`buildAppointmentLocationStrategy`:** `customerLine` es para plantillas; `instruction`, solo para el modelo.

---

## §73 — Confirmación de cita

`CITA_CONFIRMATION_CLEAN`: quita del envío la zona horaria y muestra la fecha legible. **La plantilla conserva «Zona horaria: [time_zone]» a propósito:** `EXTRACT_CONFIRMATION_TEMPLATE` la lee para guardar `appointment_timezone`.

---

## §74 — Sin preguntas filtro

`classifyTurn`: responde y ofrece agendar (`offerBooking`). Los datos se piden tras el «sí» (`wantsToBook`, `acceptsBookingConsent`). Sin esto, la solicitud nunca pasaba a `bypass` y repetía el pedido del nombre. Solo cambia con árbol vacío o desactivado.

---

## §75 — Guardas de reserva

Probado con `scripts/qa/widget-multi-business-suite.mjs` (un negocio a la vez, `--confirm-cost`).

- **`BOOKING_ANCHOR_GUARD`:** la confirmación solo vale para la fecha y hora que el cliente eligió o aceptó con «sí» a una propuesta concreta. Si no, pregunta «¿Confirma…?».
- **`SLOT_FULL_GUARD`:** un horario lleno recibe solo el aviso de «sin cupo», no «agendada» y luego «sin cupo».
- **`CANCEL_NUMBER_LENIENT`:** «cita número 1» elige la 1.
- **`wantsToDeclineField`:** «prefiero no dar mi número de teléfono» es rechazo.
- **`MEETING_NO_EMAIL_BLOCK`:** el extractor no exige plataforma ni invitación en `no_email`.

**Trampas del guion:** el arnés reancla las fechas a los próximos 7 días, salvo `keepDates: true`. Cancela las reservas entre corridas: un horario ocupado parece un fallo del modelo.

---

## §76 — Ventana de 30 días y datos opcionales

- **`freeSlots.window`** (`AVAILABILITY_WINDOW_DAYS = 30`, constante del motor): `list` para el código y `text` para el modelo. **Cambiar de modelo no resolvería un límite de ventana:** era una regla nuestra.
- **`slotDayFrom`** entiende «12 de noviembre», «jueves 12» y `dd/mm`. `AVAILABILITY_CONTEXT_DAY`: una única fecha concreta en el mensaje anterior manda sobre el día de la semana.
- **Un dato opcional no bloquea.** En reuniones, correo y ciudad siguen obligatorios.
- **`lead_email`:** la reserva conserva el correo aunque la confirmación no lo traiga.

**Límite:** el modelo a veces se contradice sobre una hora concreta.

---

## §77 — Calendario roto y desconexión

**`CALENDAR_FAILURE`:** si `Create an event` falla con cualquier proveedor, devuelve un evento vacío, avisa al cliente con honestidad, deja una nota privada en Chatwoot (por correo no se puede: es lo que falló), guarda `metadata.calendar_error` y registra `calendar_failure`. La reunión se guarda igual. `SchedulingModeBanner` y `/integraciones` lo muestran hasta reconectar o desconectar.

**Trampa:** una variable declarada dentro del `try` no existe en el `catch`, y un `try` interno se traga ese `ReferenceError`. Pruébalo ejecutando.

**Desconectar** (`disconnect_email_calendar_provider`): borra del Vault las claves de ese proveedor y el negocio pasa a `no_email`. **`openai_api_key_bot` no se puede quitar:** sin ella no hay asistente. La credencial antigua por negocio en n8n no se usa y no se borra.

---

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

**Única excepción: la cuenta de OpenAI del negocio (2026-12-02, marca `OPENAI_ACCOUNT_FAILURE_2026_12_02`, `scripts/n8n_openai_account_failure_2026-12-02.mjs`).** Metrovalores guardó la clave de una cuenta de OpenAI sin saldo, y cada mensaje terminaba en «You have no credits remaining» y en un WhatsApp + correo a Simplia (ejecuciones 231213 y 231237 de reuniones). Eso solo lo arregla el negocio. Ahora:

| Paso | Qué pasa |
|---|---|
| Nodo | `ASSISTANT_FAILURE_NOTICE` (si el nodo previo es `BOT_OPENAI_CHAT`), `BOT_PARSE_RESPONSE` (respuesta de error de OpenAI) y `AUDIO_FAILURE_NOTICE` (si el previo es `BOT_WHISPER_TRANSCRIBE`) mandan `source: 'openai'` a `record_assistant_incident` |
| Servidor | Responde `alertSimplia: false` solo si el texto es de sin saldo o clave inválida (textos literales de OpenAI, nunca un 401 suelto) **y** la clave es del negocio (`organization_openai_bot_key_state.key_source = 'customer'`). Con la clave de Simplia (prueba, Test 3/Test 4 sin registro) alerta como siempre. Regla: `_shared/openai-account-failure.ts` ↔ `src/domain/lead/openAiAccountFailure.ts`, copia exacta |
| n8n | Con `alertSimplia: false` el nodo termina con `[]` en vez de lanzar: la ejecución sale en verde y no corre el flujo de errores. Si la función no responde, lanza como siempre |
| Negocio | El cliente recibe su disculpa igual; el aviso de la app pasa a «Urgente: tu asistente no está respondiendo» con «Recargar saldo en OpenAI» o «Cambiar la clave»; el correo `model_failed` dice la causa y cómo arreglarla (`lead_team_notices.detail = 'openai_account:<causa>'`) |

**Terminar con `[]` solo es seguro porque `BOT_OPENAI_CHAT`, `BOT_PARSE_RESPONSE` y `BOT_WHISPER_TRANSCRIBE` no tienen `alwaysOutputData`:** al fallar solo se activa su salida de error y nada sigue con datos vacíos. Por eso el aviso general solo calla la alerta cuando el nodo previo es `BOT_OPENAI_CHAT`: los otros 30 nodos de la columna pueden tener `alwaysOutputData`. Lo vigilan `verify:n8n` y `noCustomerLeft.test.mjs`. **Se descartó filtrar en `Technical Support`:** el aviso de error de n8n no sabe de qué negocio era la ejecución ni de quién era la clave, y callar por texto habría silenciado también una clave de Simplia sin saldo.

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

## §80 — «Ofrecer contacto con un asesor sin agendar», opción de cada negocio · 2026-11-18

**Por qué.** Jorge (PRODESEG, punto 4) escribió «solo envíeme la cotización» y el asistente insistió en la reunión. Cada negocio, en citas o reuniones, ahora puede encender en Ajustes → Asistente de Ventas → Agenda que el asistente ofrezca, una vez por solicitud, que un asesor lo contacte sin agendar. Apagada por defecto. Comportamiento completo: [manual](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §8.

**Quién decide qué:**
- **El runtime decide y n8n solo pega la línea.** `qualification-runtime-api` (`presentLeadStep`) devuelve `offerContact` una sola vez por solicitud, con la marca `_contact_offered` en `lead_request_values`, igual que `_lopd_notified`. Lo hace en `ask_field` si el momento es «al pedir los datos», o en `ready_to_book` si es «al mostrar los horarios».
- **Aceptar es pedir una persona.** Mientras se piden los datos o se elige la hora, el runtime convierte en `human_request` frases como «solo envíeme la cotización», «sin agendar» o «que me contacten» (`acceptsContactOffer`, `_shared/contact-offer.ts`). Un «sí» suelto no cuenta.

**Qué cambió en n8n** (`scripts/n8n_contact_offer_2026-11-18.mjs`, marca `CONTACT_OFFER_2026_11_18`, citas y reuniones, sin nodos nuevos):

| Nodo | Cambio |
|---|---|
| `QUALIFICATION_DIRECT_REPLY` | `ask_field` y su variante pendiente agregan `r.offerContact` al final |
| `BOT_PARSE_RESPONSE` | Antes del `return` final: en `ready_to_book`, agrega `runtime.offerContact` a la respuesta del modelo, salvo que sea una confirmación o ya la traiga |

Sin la opción, `offerContact` no llega y nada cambia. Pruebas: `tests/features/contactOfferN8n.test.mjs` (el bloque y la idempotencia del parche) y las conversaciones de `goldens.test.mjs`.

**La guarda detuvo el primer intento, y con razón.** Lo vivo no coincidía con lo versionado. El 2026-11-11 alguien cambió a mano los dos flujos:
- el `jsonBody` de `CAPI meta` pasó de `={{ $json }}` a una expresión con un interruptor de pruebas `DRY_RUN = false`, que con `false` envía lo mismo;
- se agregó la sticky note `STICKY META CAPI`.

Se exportó lo vivo con `n8n_export_workflows.mjs`, que no encontró secretos, y el parche se aplicó encima. La misma comprobación mostró que el flujo de campañas tenía `retryOnFail` puesto a mano en `Claim Due Follow-ups (postgres)` y datos fijados de prueba en `Every 5 Minutes`. Desde el 2026-12-25 el generador (`scripts/n8n_followup_campaigns_workflow.mjs`) pone el `retryOnFail`, así que regenerar ya no lo quita; los datos fijados no los conoce y se pierden al regenerar, sin cambiar el comportamiento. **Trampa:** el generador no fija los `id` de los nodos, así que después de un `--apply` el `--check` marca DRIFT en `campanas` aunque el comportamiento sea el mismo; compara nodo por nodo antes de concluir que alguien lo cambió a mano.

## §81 — «Pedir datos antes de pasar al equipo», sin cobro de SQL · 2026-11-18

**Por qué.** Una respuesta del filtro configurada como «pasa a una persona» derivaba sin datos, como la rama de asesoría de PRODESEG. Ahora cada opción así puede pedirlos antes. Comportamiento: [manual](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §8.

**El problema de cobro y cómo se resolvió.** El motor pasa por la etapa de datos (`status: qualified`) con la marca `state.handoffAfterData`. `PIPELINE_STAGE_MATCHER` ponía `interesado`, que se cobra, a todo `status === 'qualified'`. Además, la derivación final lo conservaba por `qualifiedBefore`. El dueño decidió que **no se cobra** salvo que el cliente pida una persona:
- **Runtime:** no registra `qualified_branch` con la marca, y la devuelve como `handoffAfterData` en la respuesta.
- **n8n:** con esa marca, el turno es `solicita_informacion` mientras deja sus datos; al derivar, `gestion_humana` (§83).

**Qué cambió en n8n** (`scripts/n8n_handoff_after_data_2026-11-18.mjs`, marca `HANDOFF_AFTER_DATA_2026_11_18`, citas y reuniones):

| Nodo | Cambio |
|---|---|
| `PIPELINE_STAGE_MATCHER` | Con `runtime.handoffAfterData === true`, un turno `solicita_informacion`, antes de la regla que pone `interesado` por `status === 'qualified'` (desde §83; antes `tiene_dudas`) |
| `QUALIFICATION_DIRECT_REPLY` | Con la marca, la transición dice «Para que un asesor de nuestro equipo le contacte…», no «Para coordinar su reunión…» |

**Base de datos** (migración `20261118150000_handoff_after_data.sql`):
- Columna `bre.qualifying_options.collect_data_before_handoff`, solo con `outcome = 'handoff'`.
- `queue_qualification_handoff` da el motivo correcto al correo. El motivo salía de `node_key_before`, que en la etapa de datos es nulo, y decía «solicitó atención de una persona».

Pruebas: `tests/features/handoffAfterData.test.mjs` (motor, etiquetas, texto e idempotencia del parche) y la rama de asesoría de PRODESEG en `goldens.test.mjs`.

**Desde el 2026-11-19** la casilla está en cada salida que pasa al equipo, también «Si no responde ninguna opción clara» y la respuesta libre, y cada una elige sus datos (`state.handoffFieldKeys`). n8n no cambió: la salida «sin respuesta clara» que pide datos llega con `handoffAfterData: true` y `handoffReason: no_match`, así que al derivar queda `gestion_humana` (§83) y el texto de transición es el mismo («Para que un asesor de nuestro equipo le contacte…»).

---

## §82 — Toda promesa de una persona avisa al asesor y al negocio · 2026-11-30

**Por qué.** De 14 situaciones en que el asistente le promete al cliente que una persona actuará, solo 4 generaban el aviso. Dos de las que fallaban eran de n8n: con el asistente **sin versión publicada** (o después de reservar) el aviso salía por el Gmail del negocio, solo a `doubts_email`, solo con correo conectado y en modo real (nunca en prueba) y sin mirar `notify_doubts`; y con el motor encendido, si el **modelo** escribía `PLANTILLA_CLIENTE_TIENE_DUDAS` por su cuenta, `have doubts?` lo descartaba (`runtime_override`) y nadie se enteraba. Tabla completa y decisión del dueño: [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md) §6.

**Qué cambió** (`scripts/n8n_team_handoff_guard_2026-11-30.mjs`, marca `TEAM_HANDOFF_GUARD_2026_11_30`, citas y reuniones):

| Nodo | Cambio |
|---|---|
| `TEAM_HANDOFF_GUARD` (nuevo, Code) | Recibe las dos salidas de `have doubts?`. Motor apagado y `pipeline_stage = tiene_dudas` → runtime `notify_team` (`handoff_no_engine`). Motor encendido, `matcher_stage = tiene_dudas` y el runtime **no** derivó (`action` distinta de `handoff`, `handoff_pending`, `offer_handoff`, `handoff_configuration` y `status` distinto de `handoff`) → runtime `record_promised_handoff`. Después llama al despachador con el id que le devolvieron; si falla, el cron lo manda en menos de 2 minutos. **Nunca lanza:** corre después de responderle al cliente. |
| `link id2`, `Send a message2 Fields`, `Send a message2`, `No Operation, do nothing2` | **Borrados.** El aviso de «tiene dudas» lo manda el despachador por SES, al asesor y al negocio. `scripts/n8n_email_brand_v2.mjs` y `scripts/n8n_scheduling_mode.mjs` ya no los exigen. |
| `QUALIFICATION_HANDOFF_EMAIL` | Manda `productHint`: el producto que `EXTRAER_DATOS_TEMPRANO` detectó en este turno (o el del contacto en el webhook). Sin preguntas filtro es lo único que dice a qué asesor le toca. |
| `QUALIFICATION_BOOKING_INSERT_FAILURE` (solo reuniones) | Antes del `throw`, runtime `notify_team` (`booking_failed`): «Un asesor revisará tu solicitud» le llega a alguien. |

**Runtime** (`qualification-runtime-api`): `notify_team` encola en `public.lead_team_notices` sin pasar por la etapa del motor; `record_promised_handoff` (solo en `enforce`) confirma una derivación con motivo `model_promised` por el mismo `commit_qualification_turn` que cualquier otra, con id `<mensaje>#model_promised`; sin solicitud abierta, encola `handoff_no_engine`. `record_assistant_incident` con `model_failed` también encola un aviso (el nodo `ASSISTANT_FAILURE_NOTICE` no cambió).

**Etiqueta.** `model_promised` queda en `tiene_dudas`, como `human_request` (§83): la promesa la oyó el cliente. Ninguna derivación cobra (SQL v2). Los avisos de `lead_team_notices` no tocan etiquetas.

**Detector.** El guardia no lee el texto: confía en que el matcher solo devuelve `tiene_dudas` cuando la respuesta coincidió con la plantilla. Una promesa con otras palabras no se detecta (límite conocido).

Pruebas: `tests/features/teamHandoffGuard.test.mjs` (el código real del nodo compilado con `AsyncFunction`: motor apagado, promesa del modelo, ya derivado, respuesta normal, nunca lanza, e inventario versionado sin la cadena vieja) y `tests/features/handoffRecipients.test.mjs`. `verify:n8n` cuenta ahora **4** nodos de correo Gmail/Graph (antes 5, con `Send a message2`).

**Al desplegar (2026-11-30) el despliegue protegido se detuvo, y estaba bien que se detuviera.** Lo vivo tenía, desde el 2026-11-24, un cambio en `payload Meta CAPI` (manda el PSID/IGSID de Messenger e Instagram, tomado del `source_id` del contact_inbox) y en `STICKY META CAPI` que **nunca se exportó al repo**. Se resolvió sin pisarlo: `n8n_export_workflows.mjs` para traer lo vivo, el parche otra vez con `--write-local` encima, y recién entonces `--apply`. Si un parche choca con lo vivo, ese es el camino; forzarlo habría borrado el cambio de Meta en todos los negocios.

---

## §83 — Una sola etiqueta por conversación, y la decide el servidor · 2026-12-08

**Por qué.** n8n armaba la lista de etiquetas con las que traía el webhook y la escribía unos 90 s después. Eso causaba dos problemas:
- sumaba `interesado` a `cita_agendada` y a `tiene_dudas`: el 2026-12-07 había 73 conversaciones con dos etiquetas;
- podía pisar lo que una persona cambió en la app durante esa espera.

El dueño decidió **una sola etiqueta por conversación**, con dos etiquetas nuevas: `gestion_humana` y `fuera_de_horario`. Las reglas, las bandejas y quién pone cada etiqueta están en [`docs/operacion/BANDEJAS_Y_APROBACIONES.md`](docs/operacion/BANDEJAS_Y_APROBACIONES.md).

**Qué cambió en n8n** (`scripts/n8n_one_label_2026-12-08.mjs`, marca `ONE_LABEL_2026_12_08`, en citas y reuniones). Los siete nodos que escribían etiquetas ahora mandan **qué pasó** (una intención) a `qualification-runtime-api` con `action: 'apply_bot_labels'` y el encabezado `x-bot-runtime-secret`. Ninguno escribe una lista en Chatwoot.

| Nodo | Intención |
|---|---|
| `label lead` | `$json.label_intent`, la que calcula `PIPELINE_STAGE_MATCHER` |
| `label "Cita Agendada"1`, `label "CITA AGENDADA"`, `label "CITA AGENDADA" prueba` | `{ kind: 'booked' }` |
| `label 'solicita_informacion'` (cancelar) | `{ kind: 'cancelled' }` |
| `Label "desinteesado"`, `Label "desinteesado"1` (imagen, sticker o enlace) | `{ kind: 'turn', stage: 'solicita_informacion' }` |

**`PIPELINE_STAGE_MATCHER`** ya no emite `labels_override`, sino `label_intent`. Con el motor (`enforce`), la intención sale así:

| Situación del turno | Intención |
|---|---|
| `action === 'handoff'` | `handoff`, con su motivo |
| `status === 'handoff'` o `action === 'handoff_pending'` | `ensure` |
| Lead descalificado o que no quiere seguir | turno `desinteresado` |
| Bienvenida | turno `bienvenida` |
| `handoffAfterData` | turno `solicita_informacion` |
| `ready_to_book`, `qualified` o `bypass` | turno `interesado` |

**Solo el turno en que el motor deriva es una derivación.** Después, la solicitud sigue en `handoff` mientras el asistente responde. Si esos turnos se tomaran como derivación, devolverían a «Leads por atender» un lead que un administrador mandó al Listado. Por eso son `ensure`.

Sin el motor:
- el `tiene_dudas` del matcher pasa a derivación `human_request`;
- su `cita_agendada` por frases sube solo a `interesado`.

**`pipeline_stage` sigue siendo la etapa del turno**: `tiene_dudas`, `gestion_humana` o una de la escalera. La leen:
- `n8n_chat_histories`, para el seguimiento automático;
- `have doubts?`;
- `TEAM_HANDOFF_GUARD` (§82), que también lee `matcher_stage`;
- la auditoría `log sql classification`.

**Servidor** (`apply_bot_labels`, se atiende antes de comprobar el rollout):
- Lee las etiquetas y el atributo de conversación `en_historial` **vivos** de Chatwoot.
- Decide con `_shared/label-policy.ts`, copia exacta de `src/domain/lead/labelPolicy.ts`.
- Escribe solo si algo cambia.

La política:
- **Escalera** (`fuera_de_horario` < `bienvenida` < `solicita_informacion` = `desinteresado` < `interesado`): sube y no baja. `desinteresado` reemplaza hasta `interesado`.
- **Congeladas** (`tiene_dudas`, `gestion_humana`, `seguimiento_humano`): solo una reserva las cambia. Una derivación saca al lead de `seguimiento_humano`.
- **Intocables** (`cita_agendada_humano`, `venta_exitosa`, `venta_perdida` y todo `en_historial = true`): ningún escritor automático las toca.
- **Derivación:** si lo pidió el cliente (`human_request`, `model_promised` o sin motivo) → `tiene_dudas`. Si lo decidió el árbol (`configured_option`, `no_match`) → `gestion_humana`.
- **Cancelar** baja `cita_agendada` a `interesado`, o a `solicita_informacion` si el lead nunca calificó.
- **Fuera de horario:** lo marca `record_assistant_incident` (`out_of_hours`). Cualquier turno del asistente lo reemplaza.
- **Etiquetas del negocio:** las que un negocio creó por su cuenta en Chatwoot se conservan detrás de la de la política.

**Los otros escritores usan la misma política:**
- **`qualification-handoff-dispatcher`:** `handoffLabels` llama a `decideBotLabels`.
- **`chatwoot-label-webhook`:** ya no asigna a nadie por una etiqueta. Solo cierra la asignación cuando entra `seguimiento_humano` (Cola) o `cita_agendada`.
- **Flujo de campañas** (su generador): `Lead Still Eligible?` excluye toda etiqueta de otra bandeja y también `en_historial`. Desde 2026-12-21 (en el generador, sin aplicar): `en_historial` pasa solo si el reclamo trae `enrolled = true` (un lead del Historial inscrito en el seguimiento automático); con el reclamo anterior es idéntico. Procedimiento: `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md` «Encendido».

**Pruebas:**
- `labelPolicy.test.mjs`: paridad y todas las combinaciones de dos etiquetas con todas las intenciones.
- `conversationIdentityLabels.test.mjs`: corre el código real del matcher y pasa su `label_intent` por la política.
- `handoffAfterData.test.mjs`, `handoffRecipients.test.mjs` y `tests/conversation/units.test.mjs`.
- `verify:n8n` §83: ningún nodo escribe en `/labels`, el matcher no emite `labels_override`, y los siete nodos pasan por el runtime con su intención.

**Datos y Chatwoot** (cada script corre primero el ensayo, sin `--apply`):
- `scripts/chatwoot_catalog_backfill.mjs` crea `gestion_humana`, `fuera_de_horario` y `en_historial`, y reescribe las descripciones en los 7 negocios conectados.
- `scripts/migrate_single_label_2026-12-08.mjs` deja una etiqueta en las 73 conversaciones. Todas son de negocios de prueba. Se corre **después** de desplegar n8n: con el flujo anterior, el siguiente turno volvería a sumar `interesado`.

**Estado:** en producción desde el 2026-12-29, junto con las bandejas (en pruebas desde el 2026-12-13).

---

## §84 — La sede y su horario salen de las preguntas, no del modelo · 2026-12-21

**Por qué.** La sede de una cita salía del prompt y su horario era el de «Reglas de tiempo», que en citas el negocio ni ve (por defecto, lunes a viernes de 9 a 17). Ahora la sede es la respuesta que el cliente eligió y manda su horario. Comportamiento: [manual](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §21.

**Qué manda el runtime** (`qualification-runtime-api`, `advance`), solo en citas y solo si el cliente eligió una sede:
- `location` (nombre, dirección, horario, Maps, referencias) y `durationMinutes`; `freeSlots` ya viene con el horario y el cupo de esa sede;
- `action: location_info` con `text`: respuesta sin modelo a «¿dónde están?» o a una hora en que esa sede no atiende;
- en `authorize_booking`, `reason: outside_branch_hours` y `message` si la cita queda fuera.

**Qué cambió en n8n** (`scripts/n8n_sede_y_horario_2026-12-21.mjs`, marca `SEDE_Y_HORARIO_2026_12_21`):

| Nodo | Cambio |
|---|---|
| `QUALIFICATION_RUNTIME_ADVANCE` | `location_info` se responde directo. Manda `lastAssistant`: de ahí sale el día cuando el cliente solo da la hora |
| `QUALIFICATION_DIRECT_REPLY` | Redacta `location_info`. Si alguna respuesta tiene varias líneas, las opciones van separadas por una línea en blanco |
| `BOT_BUILD_REQUEST` | Una línea en las instrucciones del turno: «LA SEDE DE LA CITA YA ESTÁ ELEGIDA…». Es el único texto nuevo que ve el modelo |
| `BOT_PARSE_RESPONSE` | La confirmación lleva el nombre de esa sede y no confirma fuera de su horario. Va antes de `SLOT_FULL_GUARD` |
| `QUALIFICATION_PREPAY_GATE` (solo citas) y `QUALIFICATION_FINAL_BOOKING_GATE` | Mandan `appointmentDate` y `appointmentTime` a `authorize_booking` |
| `QUALIFICATION_BOOKING_BLOCKED` | Si el runtime trae `message`, el cliente recibe ese texto |
| `RESPONSE_CHUNKER_FINAL` (solo citas) | Los datos de una sede llegan enteros y tal cual, sin partirse entre mensajes. Su lista blanca no cambió: esas líneas se apartan antes |

Son 8 nodos en citas y 6 en reuniones, que nunca recibe `location`. Ninguna sticky note.

**Trampa.** `EXTRACT_CONFIRMATION_TEMPLATE` devuelve sus campos en la raíz en citas y dentro de `output` en reuniones: las barreras leen los dos.

**Orden al publicar:** migraciones, este parche y después `qualification-runtime-api`. Con la función nueva y el flujo viejo, `location_info` iría al modelo. Con el flujo nuevo y la función vieja no cambia nada.

**Sin sedes no cambia nada:** 20 900 turnos sobre los árboles publicados de todos los negocios, por los dos flujos, dan el mismo texto byte a byte que antes del parche.

**Pruebas:** `tests/features/branchHoursN8n.test.mjs` (código real de los nodos), `branchQuestions.test.mjs` y las conversaciones de sedes de `goldens.test.mjs`.

**Estado:** aplicado en los dos entornos; en producción, el 2026-12-29.

## §85 — El trato (de tú o de usted) lo elige el negocio · 2026-12-21

**Por qué.** El asistente hablaba siempre de usted. Ahora cada negocio elige en «Tono y emojis» si
trata de tú o de usted. Producto y catálogo: [docs/ajustes/TRATO_DE_TU_O_DE_USTED.md](docs/ajustes/TRATO_DE_TU_O_DE_USTED.md).

**Cómo lo sabe n8n.** No hay variable nueva ni consulta nueva: el trato viaja en el prompt
publicado, en la línea `TRATO AL CLIENTE: <tú|usted>.` Cada nodo que redacta texto propio lleva al
inicio un lector de tres líneas que la busca en `$('RENDER_PROMPT_FROM_DB').first().json.compiled_prompt`
(con `try/catch` que cae en `'usted'`) y el catálogo completo, emitido por `addressFormN8nSnippet()`.

**Qué cambió** (`scripts/n8n_address_form_2026-12-21.mjs`, marca `ADDRESS_FORM_2026_12_21`):

| Nodo | Cambio |
|---|---|
| `BOT_BUILD_REQUEST` | «y usa siempre trato de usted» pasa a «mantén SIEMPRE el trato (de tú o de usted) que indique la línea «TRATO AL CLIENTE» del prompt del negocio, sin mezclar los dos» |
| `QUALIFICATION_DIRECT_REPLY` | Lector + catálogo, y sus literales propios envueltos en `addressForm(...)`. Nunca lo que sale del prompt |
| `BOT_PARSE_RESPONSE` | Lo mismo, incluido el aviso de correo en Spam |
| `RESPONSE_CHUNKER_FINAL` | Los reconocedores aceptan los dos tratos: `/[st]u cita ha sido agendada/i`, `/[st]u reunion ha sido registrada/i`, `no olvide?s?` |

Son 4 nodos en cada flujo. Ninguna sticky note.

**Trampas.**
- **Copiar el catálogo no basta: hay que comprobar que traduce igual.** La primera versión del
  snippet reimplementaba el ajuste de mayúsculas a su manera y escribía «Con gusto **Te** ayudo».
  La prueba que comparaba el texto del nodo con el del generador pasaba igual. Ahora
  `addressForm.test.mjs` ejecuta el snippet y compara salida contra salida.
- **El flujo de reuniones se llama «Onborading Meeting scheduling»**, sin la palabra «reunión»:
  `patchWorkflow` lo detecta con `/reuni|meeting/i`. Detectarlo por «reunion» le aplicaba los
  reconocedores de citas.
- **El parche es idempotente**: si el nodo ya lleva la marca, `--write-local` solo reescribe el
  bloque del catálogo, para que una entrada nueva llegue al flujo sin revertir el inventario.

**Sin elegir no cambia nada:** con `compiled_prompt` sin esa línea, `ADDRESS_FORM` es `'usted'` y
el catálogo devuelve el texto sin tocar un byte. Lo comprueban las 184 conversaciones de
`goldens.test.mjs`, que corren contra el código real de los nodos.

**Orden al publicar:** la migración y `onboarding-bre-api`/`qualification-runtime-api` primero,
este parche después. Con el flujo nuevo y las funciones viejas no cambia nada (nadie escribe la
línea); con las funciones nuevas y el flujo viejo, los textos propios de los nodos se quedarían en
«usted» mientras el modelo ya trataría de tú.

**Pruebas:** `tests/features/addressForm.test.mjs` (corpus real de plantillas, motor y nodos en
«tú», sin dejar un «usted»; paridad de comportamiento app ↔ n8n; reconocimiento de la plantilla de
dudas en los dos tratos) y la conversación de `goldens.test.mjs` en los dos tratos.

**Estado:** aplicado en los dos entornos; en producción, el 2026-12-29. Un negocio que no eligió sigue de usted.
