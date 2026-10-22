# Uso de IA (OpenAI) en SimpliaLeads — Manual técnico y operativo

Inventario exhaustivo de cada punto del producto que llama a un modelo de OpenAI: qué hace, con qué modelo, con qué clave, dónde se cambia la clave, dónde se cambia el modelo, y quién asume el costo.

| Campo | Valor |
| --- | --- |
| Código | SIMPLIA-IA-DEC-001 |
| Versión | 3.3 |
| Estado | Vigente — implementado en producción el 2026-07-30 |
| Fecha | 2026-07-30 |
| Responsable | Simplia - Producto y Tecnología |
| Audiencia | Tecnología, Operaciones |
| Documento hermano | `docs/business/SL-PMO-010_...md` (versión ejecutiva para Dirección) |

## Control documental

| Versión | Fecha | Cambio |
| --- | --- | --- |
| 1.0 | 2026-07-30 | Documento base. |
| 2.0 | 2026-07-30 | Inventario exhaustivo, runbooks y escenario de clave por cliente. |
| 3.0 | 2026-07-30 | **Modelo de 3 claves decidido por Dirección e implementado**, incluida la reconstrucción del bot de n8n con HTTP. Incorpora el hallazgo negativo sobre `options.baseURL`. |
| 3.1 | 2026-10-13 | El bot (punto 9) y el clasificador de preguntas filtro (punto 9c, nuevo) pasan de `o3-mini` a **`gpt-4.1-mini`** para todos los negocios. Las reglas estrictas (bienvenida, nombre, opciones, derivación, etiquetas) se resuelven con código determinista; el modelo solo responde dudas e interpreta respuestas ambiguas. |
| 3.2 | 2026-10-14 | Comparativa real de modelos (`gpt-4.1-mini` se mantiene en asistente y clasificador), mensaje de sistema cacheable, y reparto IA vs código. Ver §10. |
| 3.3 | 2026-10-22 | En demo Simplia carga una clave temporal del bot; al convertir a pago, el cliente debe reemplazarla por su clave propia antes de recuperar acceso. |

---

## 1. El modelo de 3 claves (vigente)

Desde el 2026-07-30 el producto usa **tres claves de OpenAI distintas, con dueños de costo distintos**:

| Clave | Quién la crea y la paga | Qué alimenta | Dónde vive | Dónde se carga |
| --- | --- | --- | --- | --- |
| **Global** (`OPENAI_API_KEY`) | **Simplia** | Toda la IA de la **configuración inicial** (onboarding) | Supabase Secrets + GCP Secret Manager | Por consola, ver §5 |
| **App** (`openai_api_key_app`) | **Simplia** — Project propio por cliente | Todo lo de la **app**: reportes del dashboard y Asistente de Ventas. Y cualquier IA futura de la plataforma. | Vault por organización | `/admin` → Empresas → Activaciones → **Conexiones técnicas** |
| **Bot** (`openai_api_key_bot`) | **Simplia durante la demo; EL NEGOCIO al contratar** | El **bot conversacional de n8n** (citas y reuniones) | Vault por organización + procedencia en `organization_openai_bot_key_state` | Demo: `/admin` al activar. Pago: paso obligatorio **"API key de OpenAI"** |

Regla de oro para código nuevo: **si corre en la app, usa la clave `app` con la global como respaldo; si corre en n8n, usa la clave `bot`.** La IA del onboarding se queda en la global porque ocurre *antes* de que exista ninguna de las otras dos.

La excepción temporal es la prueba gratuita: Simplia financia `openai_api_key_bot` para que el prospecto pruebe el asistente sin abrir una cuenta de OpenAI. Esa clave se marca `simplia_trial`; una suscripción `active`/`past_due` con esa marca activa `customer_openai_bot_key_required()`, que fuerza el reemplazo por una clave `customer`. El valor secreto nunca se copia ni se muestra.

> El registro declarativo de este reparto vive en `public.billing_settings`, fila `openai_billing`:
> `{"mode":"split_by_surface","onboarding":"simplia_global_key","app":"simplia_per_client_key","bot":"client_own_key"}`

---

## 2. Inventario completo: los 9 puntos de IA

No hay ningún otro lugar del proyecto que llame a un LLM (verificado por búsqueda exhaustiva en `src/`, `supabase/functions/`, `workers/` y en el JSON de ambos workflows de n8n).

| # | Área | Punto | Modelo (variable → default) | Clave | Volumen |
| --- | --- | --- | --- | --- | --- |
| 1 | Onboarding | Normalizador de contexto | `BRE_NORMALIZATION_MODEL` → `gpt-5.4` | Global | 1 por negocio (reintentable) |
| 2 | Onboarding | AI Brain | `BRE_BRAIN_MODEL` → `gpt-5.4` | Global | 1 por versión de bot generada |
| 3 | Onboarding | Validación de campo | `BRE_VALIDATION_MODEL` → `gpt-5.4-mini` | Global | ~11 por onboarding |
| 4 | Onboarding | Geo Enricher (alta de sedes) | `BRE_GEO_ENRICHER_MODEL` → `gpt-5.4-mini` | Global | 1 por guardado de sedes |
| 5 | Onboarding | Geo Enricher (refresco al generar bot) | idem #4 | Global | Solo si las referencias vencieron |
| 6 | **Asistente de Ventas** | Geo Enricher (edición de Sedes) | idem #4 | **App** | 1 por guardado del módulo Sedes |
| 7 | Dashboard | Reporte IA manual | `OPENAI_REPORT_MODEL*` → `gpt-5.4-mini` | **App** | 1 por clic |
| 8 | Dashboard | Reporte IA programado | idem #7 | **App** | Máx. 1/día por negocio |
| 9 | **Bot n8n** | Agente conversacional | `gpt-4.1-mini` (antes `o3-mini`, cambiado 2026-10-13), `temperature 0.3` | **Bot** (del negocio) | **Por cada mensaje entrante** que no se resuelve con una respuesta determinista |
| 9c | **Motor de calificación** (`qualification-runtime-api`) | Interpretar una respuesta a pregunta filtro que el emparejador determinista no resolvió (sinónimos, «Otro») | `gpt-4.1-mini`, `temperature 0`, JSON | **Bot** (del negocio) | Solo respuestas ambiguas; números, ordinales y errores de escritura no llaman al modelo |
| 9b | **Bot n8n** | Transcripción de audio | `whisper-1` | **Bot** (del negocio) | Solo notas de voz |

**El punto 9 es el único cuyo costo escala con la actividad comercial diaria.** Los puntos 1-5 son costo de venta (una vez por negocio, cubierto por el *onboarding fee*) y los 6-8 son de volumen bajo.

---

## 3. Detalle por área

### 3.1 Onboarding — puntos 1 a 5 (clave global de Simplia)

Todos tienen **fallback determinístico**: si la clave no está, el sistema no se cae, sigue sin IA (`deterministic_no_openai_key`).

| Punto | Archivo | Qué hace |
| --- | --- | --- |
| 1 · `normalize_context` | `workers/onboarding-bre/app/normalizer.py:233-281` | Convierte hasta ~120.000 caracteres de contenido scrapeado en los 11 campos del contexto comercial + FAQs, exigiendo cita textual de evidencia. **La llamada más grande del sistema.** Corre en el worker Python (Cloud Run Job), no en Supabase. |
| 2 · `ai_brain` | `onboarding-bre-api/index.ts:4594-4619` | Decide filtros, *gates*, texto legal LOPDP y recomendaciones de FAQ. Devuelve JSON estructurado; **tiene prohibido escribir el texto final del prompt** (eso lo hace el compilador determinístico). |
| 3 · `validate_answer` | `onboarding-bre-api/index.ts:4783-4804` | Valida/corrige cada campo dinámico que el operador confirma. |
| 4-5 · Geo Enricher | `onboarding-bre-api/index.ts:1270-1290` | Enriquece las sedes con referencias geográficas para que el bot pueda orientar al cliente. |

### 3.2 Dashboard — Reportes IA, puntos 7 y 8 (clave app)

- Lógica compartida en `supabase/functions/_shared/ai-reporting.ts`; prompts por perfil en `_shared/ai-report-prompts.ts` (4 perfiles: `management`, `daily_operations`, `team_performance`, `marketing_quality`).
- Cascada de modelo (`resolveOpenAiReportModel`, `ai-reporting.ts:249-260`):
  1. `OPENAI_REPORT_MODEL_<PERFIL>_<FORMATO>` → 2. `OPENAI_REPORT_MODEL_PDF` / `_TABLE` → 3. `OPENAI_REPORT_MODEL` → 4. `gpt-5.4-mini`.
- Otros ajustes: `OPENAI_REPORT_REASONING_EFFORT` (default `low`), `OPENAI_REPORT_MAX_OUTPUT_TOKENS` (default `8000`).
- **Qué datos se envían**: *no* las conversaciones completas. Solo estadísticas agregadas + una muestra de 40 filas. El archivo real (xlsx/pdf/csv) se arma localmente.
- **Resolución de clave** (implementada 2026-07-30) — en `generate-ai-report/index.ts` y `send-scheduled-reports/index.ts`:

  ```ts
  const { data: appOpenAiKey } = await supabase.rpc("get_organization_secret", {
      p_organization_id: organizationId,
      p_secret_key: "openai_api_key_app",
  });
  const openAiApiKey = cleanText(appOpenAiKey) || globalOpenAiApiKey;
  ```

### 3.3 Asistente de Ventas — punto 6 (clave app)

De los **9 módulos** que acepta `update_bot_settings_module`, **solo uno consume IA**:

| Módulo | ¿IA? |
| --- | --- |
| `internal_data`, `behavior`, `faqs`, `templates`, `filters`, `lead_fields`, `agenda`, `restrictions` | **No** |
| **`locations` (Sedes)** | **Sí** — Geo Enricher |

En los 8 sin IA el flujo es: escribir en tablas → `createSettingsCandidate()`, una función **síncrona y sin ninguna llamada de red** que recompila el `compiled_prompt` de forma determinística reutilizando `filter_rules`, `lopdp_config` y las FAQs ya generadas en el onboarding. `publish_prompt_version` / `rollback_prompt_version` son cambios de estado en BD, sin IA.

### 3.4 Bot conversacional en n8n — punto 9

Instancia externa: `https://n8n-padre.simpliaconsulting.com`

| Workflow | ID | Nodos |
| --- | --- | --- |
| Citas | `AxLLw9gXslVlv4Mn` | 137 |
| Reuniones | `wPpki2jnvFZNInw3` | 150 |

Estructura vigente desde la reconstrucción del 2026-07-30 (idéntica en ambos):

```
Webhook (cada mensaje entrante de Chatwoot)
  → Resolve Business (Postgres: resuelve TODAS las credenciales del negocio por SQL,
                      incluida openai_api_key_bot)
  → Variables → … → Bring BRE bot version → RENDER_PROMPT_FROM_DB
  → BOT_LOAD_MEMORY    (Postgres)  últimos 30 turnos de n8n_chat_histories
  → BOT_BUILD_REQUEST  (Code)      system + historial + turno actual
  → BOT_OPENAI_CHAT    (HTTP)      api.openai.com/v1/chat/completions · gpt-4.1-mini
                                   Authorization: Bearer <clave DEL NEGOCIO>
  → BOT_PARSE_RESPONSE (Code)      emite { output }
  → BOT_SAVE_MEMORY    (Postgres)  persiste turno humano + turno IA, reemite { output }
  → RESPONSE_CHUNKER_FINAL  +  Get Chat History1

OpenAI2 (Whisper) — rama aparte, transcribe notas de voz.
  Sigue con la credencial compartida de Simplia (`a9zya7uKchhYWR1a`), ver §6.3.
```

- Los nodos LangChain `AI Agent Conversational`, `OpenAI Chat Model` y `Postgres Chat Memory1` **fueron eliminados**: su credencial era fija y no permitía resolver la clave por negocio (§6.1).
- El agente no tenía herramientas (*tools*) conectadas — solo modelo + memoria + prompt de sistema —, lo que hizo viable reemplazarlo sin reimplementar un ciclo de *tool calling*.
- Nodos: citas 137, reuniones 150 (el equipo eliminó después 7 nodos de código muerto por workflow — ver `N8N_WORKFLOW.md §11.7`).

---

## 4. Runbook — Cambiar / rotar una clave de OpenAI

### 4.1 Clave GLOBAL (onboarding)

Vive en **2 lugares** y los dos deben quedar con el valor nuevo.

> **Orden obligatorio: agregar la clave nueva en ambos → verificar → recién ahí revocar la vieja.** Nunca revocar primero.

1. Crear la clave nueva en OpenAI (no revocar la anterior todavía).
2. **Supabase Secrets** (puntos 2, 3, 4, 5 y respaldo de 6, 7, 8):
   ```sh
   npx supabase secrets set OPENAI_API_KEY="sk-nueva..." --project-ref imfgvtcqisknzuyzhsur
   ```
   Aplica en la siguiente invocación. **No requiere redeploy.**
3. **GCP Secret Manager** (punto 1, el worker):
   ```sh
   printf '%s' 'sk-nueva...' | gcloud secrets versions add OPENAI_API_KEY \
     --project=simplia-leads-bre-worker --data-file=-
   ```
   El Cloud Run Job lee `:latest`; la próxima ejecución la toma. **No requiere redeploy.**
4. Verificar: correr un scrape de onboarding y generar un reporte IA.
5. Revocar la clave vieja en OpenAI.

### 4.2 Clave APP de un negocio

Se rota **por negocio**, sin afectar a los demás: en OpenAI se crea la clave nueva dentro del Project `Simplia Leads SaaS - <Negocio>` y se vuelve a guardar desde `/admin` → Empresas → Suscripciones → Detalle → **Cambiar conexiones** (el formulario la sobrescribe en el Vault). Aplica de inmediato, sin redeploy.

### 4.3 Clave BOT de un negocio

La cambia **el propio negocio** desde su configuración inicial, paso **"API key de OpenAI"**: pega la nueva y guarda. Si Simplia necesita hacerlo por él, se puede desde `/admin` con "Entrar como administrador".

### 4.4 ⚠️ Corrección a `CLAUDE.md`

El runbook de rotación de `CLAUDE.md` decía (ya corregido, igual que `AGENTS.md`) actualizar *«la credencial de n8n llamada **"Testings"**»*. **Esa credencial no existe en ninguno de los dos workflows.** El inventario real de credenciales de n8n es:

| Tipo | ID | Nombre | Nodos |
| --- | --- | --- | --- |
| `openAiApi` | `a9zya7uKchhYWR1a` | `Simplia Leads SaaS Production   n8n/ dashboard` | 4 |
| `postgres` | `0bbeSrwCut57D5Gb` | `Simplia Leads SaaS Production` | 30 |
| `redis` | `IqPbGnXkW8ColeTy` | `justin.gomezcoello@simpliaconsulting.com` | 6 |
| `supabaseApi` | `RfnT0Jyory1JVv2b` | `Simplia Leads SaaS Production` | 2 |

Quien siga el runbook viejo rotaría una credencial que no se usa, y el bot seguiría con la clave anterior — rompiéndose recién al revocarla.

---

## 5. Runbook — Cambiar el modelo de cada punto

Ninguno requiere tocar código, salvo los de n8n.

| Punto(s) | Variable | Default | Dónde se define |
| --- | --- | --- | --- |
| 1 — Normalizador | `BRE_NORMALIZATION_MODEL` | `gpt-5.4` | **Cloud Run Job** (ver gotcha ↓) |
| 2 — AI Brain | `BRE_BRAIN_MODEL` | `gpt-5.4` | Supabase Secrets |
| 3 — Validación | `BRE_VALIDATION_MODEL` | `gpt-5.4-mini` | Supabase Secrets |
| 4, 5, 6 — Geo Enricher | `BRE_GEO_ENRICHER_MODEL` | `gpt-5.4-mini` | Supabase Secrets |
| 7, 8 — Reportes (global) | `OPENAI_REPORT_MODEL` | `gpt-5.4-mini` | Supabase Secrets |
| 7, 8 — Por formato | `OPENAI_REPORT_MODEL_PDF` / `_TABLE` | cae al global | Supabase Secrets |
| 7, 8 — Por perfil+formato | `OPENAI_REPORT_MODEL_<PERFIL>_<FORMATO>` | cae al de formato | Supabase Secrets |
| 9 — Bot (texto) | *(no es variable)* constante `MODEL` del nodo Code `BOT_BUILD_REQUEST` | `gpt-4.1-mini` | Script versionado (`scripts/qualification/fix-identity-welcome-labels-2026-10-13.mjs` como ejemplo) + `n8n/workflows/*.json`, en CADA workflow (2 veces) |
| 9c — Clasificador de preguntas filtro | constante `QUALIFICATION_CLASSIFIER_MODEL` en `supabase/functions/qualification-runtime-api/index.ts` | `gpt-4.1-mini` | Código + redeploy de la función |
| 9 — Bot (audio) | *(no es variable)* nodo `OpenAI2` → `options` | default del nodo | **UI de n8n, en CADA workflow (2 veces)** |

```sh
npx supabase secrets set BRE_BRAIN_MODEL="..." --project-ref imfgvtcqisknzuyzhsur
```

> ⚠️ **Gotcha de `BRE_NORMALIZATION_MODEL`.** Se lee en **dos lugares con propósitos distintos**:
> - `normalizer.py:235` — el worker, donde **realmente se elige el modelo**.
> - `onboarding-bre-api/index.ts:5188` — solo para **etiquetar el registro** en `bre.ai_runs`.
>
> Si se cambia solo en Supabase, el modelo real no cambia y encima la auditoría queda mintiendo. **El cambio efectivo va en el Cloud Run Job**; conviene poner el mismo valor en ambos.

---

## 6. Punto 9 (bot de n8n): reconstruido con HTTP

**Estado: implementado en ambos workflows el 2026-07-30 y verificado por `GET`. Falta la prueba en vivo** (requiere un negocio real con Chatwoot conectado; ver §6.4).

### 6.1 Hallazgo verificado: el atajo por `baseURL` NO funciona

Se intentó la vía de bajo riesgo —dejar intactos el agente y la memoria, y solo redirigir el endpoint del modelo hacia un proxy que resolviera la clave del negocio— apuntando `options.baseURL` del nodo `OpenAI Chat Model` a una Edge Function.

**Resultado: no funciona en esta instancia de n8n.** Probado el 2026-07-30 en un workflow desechable (`ZZ TEST baseURL expr`, ya eliminado), con las dos variantes:

| Variante de `options.baseURL` | Resultado |
| --- | --- |
| Con expresión (`{{ $('Resolve Business')… }}`) | La petición fue a `api.openai.com` |
| **Estático** (URL literal del proxy) | La petición **también** fue a `api.openai.com` |

En ambos casos el error devuelto fue de OpenAI (`Incorrect API key provided: n8nbotpr…`), lo que prueba que el tráfico nunca pasó por el proxy: `options.baseURL` es ignorado por `lmChatOpenAi` v1.2 aquí. Como el problema aparece **también sin expresión**, no es un tema de resolución de expresiones en sub-nodos, sino del propio parámetro.

Los dos workflows de producción **no se tocaron** en esta prueba (verificado por `GET`: 142/155 nodos, `active: true`, `settings` con `binaryMode`/`availableInMCP` intactos).

> Se llegó a construir y desplegar una Edge Function `openai-bot-proxy` para ese atajo. Al confirmarse que `baseURL` no funciona, quedó sin uso y **se eliminó** (función, directorio y el secreto `N8N_BOT_PROXY_SECRET`), para no dejar código muerto ni un reenviador autenticado expuesto. Si algún día se quiere medir tokens por negocio, ese es el diseño a recuperar.

### 6.2 Lo que se construyó: 5 nodos que reemplazan al agente

Script reproducible: `scripts/n8n_rebuild_bot_openai_key.py` (lee el token de `N8N_API_TOKEN`; hace GET → modifica solo los nodos afectados → PUT → se verifica por GET).

```
RENDER_PROMPT_FROM_DB
  → BOT_LOAD_MEMORY    (Postgres)  últimos 30 turnos de n8n_chat_histories
  → BOT_BUILD_REQUEST  (Code)      arma { model, messages } = system + historial + turno actual
  → BOT_OPENAI_CHAT    (HTTP)      POST api.openai.com/v1/chat/completions con la clave DEL NEGOCIO
  → BOT_PARSE_RESPONSE (Code)      emite { output }
  → BOT_SAVE_MEMORY    (Postgres)  persiste turno humano + turno IA y reemite { output }
  → RESPONSE_CHUNKER_FINAL + Get Chat History1
```

Se eliminaron `AI Agent Conversational`, `OpenAI Chat Model` y `Postgres Chat Memory1` (verificado antes: **cero** expresiones del workflow los referenciaban). `Resolve Business` gana `openai_api_key_bot` y `Variables` lo propaga, igual que `chatwoot_api_token`.

Contratos respetados (todos verificados contra la BD y el código de los nodos vecinos) y detalle completo: **`N8N_WORKFLOW.md §11`**.

### 6.3 Whisper también migrado

La transcripción de notas de voz recibió el mismo tratamiento el 2026-07-31: `OpenAI2` fue reemplazado por `BOT_WHISPER_TRANSCRIBE`, un HTTP Request `multipart/form-data` a `/v1/audio/transcriptions` con la clave del negocio. **Ya no queda ninguna credencial `openAiApi` en ninguno de los dos workflows**: todo el consumo del bot —chat y audio— corre por cuenta del negocio. Detalle en `N8N_WORKFLOW.md §11.4`.

### 6.4 Verificación

Hecho y confirmado por `GET` en ambos workflows: `active: true`, `settings.binaryMode = "separate"` y `availableInMCP` preservados, los 5 nodos `BOT_*` presentes, los 3 viejos ausentes, `Resolve Business` y `Variables` con la clave, `OpenAI2` intacto. Citas pasó de 142 a 144 nodos; reuniones de 155 a 157. (Conteo actual tras la limpieza posterior de código muerto: 137 y 150.)

**Prueba en vivo: SUPERADA (2026-07-31).** Verificada en ambos workflows con negocios reales (citas #291/#298/#305/#309 con Test 1; reuniones #299/#304/#310 con Test 2), todas en `success` y sin ningún nodo en error. La memoria se escribe y se lee (los mensajes enviados a OpenAI crecen 2→4→6→8 turno a turno) y cada negocio usó **su propia clave**, distinta de la global. Detalle completo en `N8N_WORKFLOW.md §11.6`.

> **Nota de seguridad**: la clave del negocio viaja en los datos de ejecución de n8n, igual que ya ocurre con `chatwoot_api_token`, los tokens de Meta y los secretos de Google que resuelve `Resolve Business`. Es consistente con el patrón existente del workflow, pero implica que quien tenga acceso a n8n puede ver esas claves.

---

## 7. Estándar de Projects y API keys en OpenAI

### 7.1 Estructura: un Project para la plataforma + un Project POR CLIENTE

**Por qué un Project por cliente y no todo junto:** en OpenAI el **límite de gasto se fija por Project, no por API key**. El consumo sí se puede desglosar por key, pero el tope no. Si todas las claves de clientes vivieran en un solo Project, se podría *ver* el gasto de cada uno pero no ponerle techo a ninguno — un cliente desbocado se comería el presupuesto de todos.

**En la cuenta de OpenAI de Simplia:**

| Project | API key | Cubre |
| --- | --- | --- |
| `Simplia Leads SaaS` | `Simplia Leads SaaS - Onboarding BRE` | La global (`OPENAI_API_KEY`): onboarding de **todos** los negocios |
| `Simplia Leads SaaS` | `Simplia Leads SaaS - Dev` *(opcional)* | Pruebas y desarrollo |
| `Simplia Leads SaaS - <Negocio>` | `Simplia Leads SaaS - <Negocio> - App` | Reportes + Asistente de Ventas de ese cliente |

Ejemplo: Project `Simplia Leads SaaS - Monte Midas`, key `Simplia Leads SaaS - Monte Midas - App`.
`<Negocio>` es el nombre de la organización tal como aparece en `/admin` — el formulario de activación lo muestra ya calculado, no hay que recordarlo. A cada Project de cliente se le fija un **límite de gasto** acorde a su plan.

**En la cuenta de OpenAI del negocio** (la crea y paga el cliente; el nombre es sugerencia, no se puede imponer):

| Project | API key |
| --- | --- |
| `Simplia Leads - Bot` | `Simplia Leads - Bot` |

Es el nombre que el paso "API key de OpenAI" del onboarding le indica al cliente, para que soporte lo reconozca.

> "BRE" es jerga interna que se eliminó de todo lo visible al cliente (SL-PMO-009 C09), pero aquí solo aparece en el panel de OpenAI de Simplia, así que se conserva.

### 7.2 ⚠️ Propiedad de las claves: Service account, no cuenta personal

Al crear una clave, OpenAI ofrece **"Owned by: You"** o **"Service account"**. Una clave creada como *You* queda atada a ese usuario, y la propia pantalla advierte: *"If you are removed from the organization or project, this key will be disabled."*

No caduca ni hay que renovarla: **se desactiva sola** el día que esa persona salga de la organización de OpenAI. Si las claves de producción de Simplia están a su nombre, ese día se caen a la vez el onboarding y los reportes de **todos** los clientes, sin aviso previo y con un síntoma confuso (todo devolviendo 401 simultáneamente).

Con *Service account* la clave pertenece al Project, no a una persona: sobrevive a cualquier cambio de equipo, deja el consumo auditable sin nombre humano detrás, y permite dar de baja a alguien sin tocar producción.

**Regla: si la clave la usa un servidor, es de `Service account`. Solo las de prueba desde una máquina propia pueden ser personales.**

### 7.3 Ciclo de vida de un negocio

**Alta (activación):**
1. Crear el Project `Simplia Leads SaaS - <Negocio>` en la organización de OpenAI de Simplia.
2. Ponerle un **límite de gasto mensual** acorde al plan contratado.
3. Crear la clave `Simplia Leads SaaS - <Negocio> - App` con `Owned by: Service account`.
4. Cargarla en `/admin` → Empresas → Suscripciones → Detalle → **Cambiar conexiones** → OpenAI. El formulario muestra ambos nombres ya calculados para ese negocio.

**Baja (churn):** revocar la clave y **archivar** el Project. Los Projects de OpenAI no se eliminan (la plataforma conserva el histórico de facturación), así que el consumo pasado queda disponible para auditoría.

---

## 8. Observabilidad de IA — lo que hay y lo que falta

**Lo que existe**: `bre.ai_runs` registra las corridas de IA del onboarding con `project_id`, `purpose`, `model`, `status`, `input_hash`, `output_payload`, `error_message`, `created_at`, `completed_at`.

Valores de `purpose` que escribe el código: `normalize_context`, `ai_brain`, `validate_answer`, `geo_enricher`, `geo_enricher_refresh_on_generate`, `geo_enricher_settings_update`, y `matcher_config_builder` (este último **no es IA**: es determinístico, `deterministic-matcher-builder-v1`).

Los tres `geo_enricher*` son deliberadamente distintos: identifican **en qué superficie** corrió el enriquecedor (alta de sedes en el onboarding / refresco automático al generar el bot / edición desde Ajustes → Bot → Sedes). Es lo que permite atribuir el consumo por superficie. No colapsarlos en uno solo.

> ⚠️ **Gotcha resuelto el 2026-08-06 — la columna `purpose` está bajo CHECK constraint, y llevaba desalineada desde el 2026-06-16.** `ai_runs_purpose_check` se definió una sola vez, en `20260616174635_onboarding_bre_operational_mvp.sql`, con **5** valores. El código creció hasta escribir **7**, y los dos que faltaban (`geo_enricher_refresh_on_generate`, `geo_enricher_settings_update`) reventaban el INSERT con **23514** en dos caminos reales:
>
> - **Configuración inicial → paso "Generar"**: abortaba la generación del bot antes de compilar el prompt. El negocio de prueba `ef` quedó bloqueado ahí, con 0 versiones de prompt.
> - **Ajustes → Bot → Sedes**: abortaba después de guardar sedes y referencias pero **antes** de crear la versión candidata del prompt, así que las sedes cambiaban y el bot seguía con las viejas, sin señal de error útil.
>
> Corregido en `20260808130000_ai_runs_purpose_check.sql` (los 7 valores) y blindado por partida doble: `logAiRun()` en `onboarding-bre-api` hace que un fallo escribiendo telemetría **nunca** aborte el flujo de negocio, y `tests/features/aiRunPurposeParity.test.mjs` compara la lista del SQL contra los literales `purpose:` del código y falla si vuelven a divergir. **Añadir un `purpose` nuevo exige migración** — no basta con tocar el código.
>
> **Hallazgo negativo asociado, cerrado el 2026-08-12:** lo que convirtió el error puntual en un bloqueo *permanente* fue el heurístico `shouldRefreshReferences` de `generate_bot_version`, que decidía si había que re-enriquecer buscando los literales `Parroquia o barrio:` / `Intersección exacta:` / `Centro comercial o plaza:`. Cuando la dirección era ambigua, la IA respondía correctamente sin esos campos y el heurístico interpretaba que nunca había corrido. Ahora la decisión se basa en evidencia operativa: un `bre.ai_runs` con cualquiera de los tres `purpose` de Geo Enricher; la frase legacy `Resumen geográfico:` queda solo como compatibilidad. La prueba real del proyecto `ef` generó prompt, matcher y revisión técnica y confirmó que un reintento no repite Geo Enricher. La regla está fijada en `tests/features/aiRunPurposeParity.test.mjs`.

**Lo que falta:**
1. `bre.ai_runs` **no tiene columnas de tokens ni de costo**: se sabe qué modelo corrió y si funcionó, no cuánto consumió.
2. Está scopeada a `project_id`, no a `organization_id`.
3. **No cubre reportes ni el bot de n8n.**

Con el modelo de 3 claves, el costo por negocio ya es visible en el panel de OpenAI (Project por cliente para la app; la cuenta del propio negocio para el bot). Registrar tokens en la base solo hace falta si en el futuro se quiere **mostrar o cobrar** el consumo de IA dentro del dashboard. Si se hace, el lugar natural para instrumentarlo es `openai-bot-proxy` (para el bot) y `_shared/ai-reporting.ts` (para la app).

---

## 9. Qué se implementó el 2026-07-30

| Cambio | Archivo(s) |
| --- | --- |
| Vault acepta `openai_api_key_app` y `openai_api_key_bot` | `supabase/migrations/20260730140000_openai_app_and_bot_secret_keys.sql` |
| Copy de planes + `billing_settings.openai_billing` alineados al modelo real | `supabase/migrations/20260730130000_ai_cost_copy_cleanup.sql` |
| Acción `save_bot_openai_key` (cliente) y carga de la clave `app` en la activación | `supabase/functions/organization-integrations-api/index.ts` |
| Estado expone `openaiBotConfigured` / `openaiAppConfigured` | idem + `src/infrastructure/supabase/OrganizationIntegrationsClient.ts` |
| La clave del bot es requisito bloqueante de `request_activation` | `organization-integrations-api/index.ts` |
| Reportes resuelven la clave `app` con respaldo global | `generate-ai-report/index.ts`, `send-scheduled-reports/index.ts` |
| Ajustes → Sedes resuelve la clave `app` | `onboarding-bre-api/index.ts` |
| Paso nuevo "API key de OpenAI" en la configuración inicial, con instrucciones | `src/features/onboarding-bre/ui/OnboardingBreRoute.tsx`, `.../model/onboardingBreModel.ts` (hoy la tarjeta es `src/shared/ui/integrations/OpenAiBotKeyCard.tsx`, montada en `ui/steps/ConnectStep.tsx` y en Asistente de Ventas) |
| Pestaña `/admin` renombrada a **"Conexiones técnicas"**; la clave `app` se puede rotar también desde el detalle del negocio | `src/features/admin/ui/ActivationsTab.tsx`, `OrganizationConnectionsSection.tsx` |
| Bot de n8n reconstruido con HTTP + clave del negocio (ambos workflows) | `scripts/n8n_rebuild_bot_openai_key.py`, `N8N_WORKFLOW.md §11` |
| Cobertura de tests del paso nuevo | `tests/features/onboardingBreModel.test.mjs` |

Desplegado a producción: `organization-integrations-api`, `generate-ai-report`, `send-scheduled-reports`, `onboarding-bre-api`. Migraciones aplicadas y verificadas. Ambos workflows de n8n reconstruidos y verificados por `GET`.

## 10. IA vs código en el asistente y comparativa de modelos (2026-10-14)

**Reparto.** Las reglas estrictas se resuelven con código, sin costo:

- bienvenida (plantilla del negocio);
- pedir y validar datos, y recordatorios;
- opciones de preguntas filtro (números, ordinales, errores de escritura, emojis);
- derivación y textos de traspaso;
- etiquetas, identidad y emojis;
- la lista del catálogo (nombre + precio), la ficha del producto por el que preguntan y los horarios libres de la agenda.

**Indexar las fichas del catálogo en el RAG** (desde 2026-10-14) es una llamada de embeddings `text-embedding-3-small` por guardado del catálogo, con todas las fichas juntas (máximo 60): fracciones de centavo. En el onboarding la paga la clave global y en Ajustes la `openai_api_key_app` del negocio, igual que el resto de su IA. El embedding de cada consulta del visitante lo paga, como siempre, su `openai_api_key_bot`.

El modelo solo interviene en dos casos:

- (a) responder dudas libres con el catálogo/RAG y conversar la agenda;
- (b) interpretar una respuesta ambigua a una pregunta filtro (sinónimos, «Otro») cuando el código no decide.

Cada respuesta determinista ahorra una llamada completa de unos 13–16k tokens.

**Caché.** `BOT_BUILD_REQUEST` envía primero solo el prompt fijo del negocio y la regla de identidad, y deja lo variable del turno al final. OpenAI cachea ese prefijo y cobra la entrada cacheada a ~25 % del precio. En la comparativa, el 81 % de los tokens de entrada salieron cacheados.

**Comparativa.** Se hizo con `scripts/qualification/model-benchmark.mjs` sobre el prompt real de Prodeseg Test: 16 casos de asistente con puntuación determinista y 25 casos del clasificador. Los informes están en `docs/qualification/COMPARATIVA_MODELOS_2026-10-14.md` y `docs/qualification/COMPARATIVA_CLASIFICADOR_2026-10-14.md`. Costo total: ≈ USD 0,12.

| Modelo | Asistente (fallos) | Clasificador | Observación |
|---|---|---|---|
| `gpt-4.1-mini` | 0 | 25/25 con el prompt mejorado (22/25 antes) | **Elegido**: mejor cumplimiento por costo |
| `gpt-4.1-nano` | 0 detectados, pero tutea | 6–15/25 (devuelve etiquetas en vez de claves) | Descartado |
| `gpt-5.4-nano` | 2 (cierra con pregunta y vuelve a hacer preguntas filtro) | 20–22/25 | Descartado |
| `gpt-5.4-mini` | 0 | 25/25 | Misma calidad, pero cuesta entre 1,2 y 3 veces más y tarda más porque razona |

Costo por turno que llega al modelo con `gpt-4.1-mini`: ≈ USD 0,0035 con caché (≈ USD 0,0083 sin caché). El prompt del clasificador vive en `supabase/functions/_shared/qualification-classifier.ts` y la comparativa usa ese mismo archivo, así que mide exactamente lo que corre en producción.
