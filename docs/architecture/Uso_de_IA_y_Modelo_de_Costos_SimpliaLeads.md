# Uso de IA en SimpliaLeads — estado vigente

Referencia canónica del runtime actual: modelos, claves, responsabilidades y componentes determinísticos. Este documento describe únicamente lo que está activo; las pruebas y decisiones anteriores viven en `docs/qualification/COMPARATIVA_*.md` y no definen producción.

| Campo | Valor |
| --- | --- |
| Código | SIMPLIA-IA-DEC-001 |
| Versión | 4.2 |
| Estado | Vigente |
| Actualizado | 2026-12-14 |
| Responsable | Simplia - Producto y Tecnología |
| Audiencia | Tecnología, Operaciones |
| Resumen ejecutivo | `docs/business/SL-PMO-010_Modelo_Responsabilidad_Costo_IA_SimpliaLeads_v1.0.md` |

## 1. Resumen de modelos activos

| Modelo | Uso activo |
| --- | --- |
| `gpt-5.4` | Normalización del contexto scrapeado y AI Brain del onboarding. |
| `gpt-5.4-mini` | Validación del onboarding, Geo Enricher y reportes de la app. |
| `gpt-4.1-mini` | Conversación del bot de n8n, clasificación de respuestas ambiguas a preguntas filtro y extracción de datos del lead. Se configura en `billing_settings.bot_model`. |
| `text-embedding-3-small` | Indexación y consulta del RAG de documentos y catálogo. |
| `whisper-1` | Transcripción de notas de voz en los bots de Citas y Reuniones. |

No hay otro modelo OpenAI activo en el runtime del producto. Los nombres que aparecen en comparativas o propuestas (`o3-mini`, modelos `nano`, `gpt-4o-mini`) no describen producción.

## 2. Modelo de cuatro claves

| Clave | Propietario del costo | Superficie | Almacenamiento |
| --- | --- | --- | --- |
| `OPENAI_API_KEY` | Simplia | Toda la IA del onboarding | Supabase Secrets y GCP Secret Manager |
| `openai_api_key_app` | Simplia, Project separado por cliente | Reportes de la app y Geo Enricher desde Asistente de Ventas | Vault por organización |
| `openai_api_key_bot` | Simplia durante demo; cliente después de contratar | Bot n8n, clasificador, RAG de consulta y audio | Vault por organización |
| `openai_api_key_qa` | Simplia | Lo mismo que `_bot`, pero en **toda** conversación marcada como de QA, más el visitante simulado del arnés | Vault por organización |

Reglas:

- Onboarding usa exclusivamente la clave global.
- IA ejecutada dentro de la app usa `openai_api_key_app` y puede caer a `OPENAI_API_KEY` si la clave por organización no está disponible.
- Todo lo ejecutado por el bot o por su motor de calificación usa `openai_api_key_bot`.
- **Salvo en QA.** Si la conversación está marcada como de QA (`simplia_prueba`, la marca que pone el arnés en cada contacto que crea) y el negocio tiene `openai_api_key_qa` cargada, el bot usa esa. Si no la tiene, usa la del negocio.
  - **Por qué existe** (2026-12-13, pedido del dueño): el arnés de QA nunca llama a OpenAI por su cuenta. Manda el mensaje por Chatwoot como un cliente más, así que quien pagaba cada turno era el propio negocio: una corrida sobre Prodeseg, Test 3 o Metrovalores le cobraba al cliente. La regla de aprobación limita **cuánto** se gasta; esta clave decide **de quién sale**.
  - **Toda corrida de QA, no solo las silenciosas** (decisión del dueño, 2026-12-14). La marca tiene dos valores, y hacen cosas distintas:

    | Marca | Quién paga | Avisos al negocio |
    | --- | --- | --- |
    | `silenciosa` | clave de QA | ninguno (negocio real) |
    | `qa` | clave de QA | salen normales (negocio de prueba) |

    Nació atada solo a `silenciosa`, que el arnés pone únicamente en los negocios reales; por eso la primera corrida en pruebas sobre Prodeseg Test la pagó entera la clave del negocio. Silenciar los avisos lo sigue decidiendo `silenciosa` sola.
  - **Es obligatoria para correr la batería:** el arnés la lee del vault antes de crear nada y aborta con el motivo si falta, también en `--solo-preflight`. El flujo conserva un respaldo que cae en la clave del negocio, para no dejar mudo al asistente si alguien escribe la marca a mano desde el widget.
  - **También paga el visitante simulado** de los escenarios con `persona`, que es la única parte que el arnés sí le pide a OpenAI directamente.
  - **Quién la elige:** el nodo `Resolve Business` de `citas` y `reuniones`, con la marca que trae el propio webhook. No se lee de `cw.conversations_current_v2`, porque esa copia la recibe con el primer webhook y el turno 1 habría caído en la clave del negocio.
  - **Dónde se carga:** `/admin` → la empresa → Conexiones técnicas → «API key de QA». Se prueba contra OpenAI al guardar, igual que la del bot, y se puede quitar.
  - **El alias no cambia:** la consulta sigue devolviendo la columna `openai_api_key_bot`, que es como la leen `Variables`, `BOT_BUILD_REQUEST` y los nodos de audio y embeddings.
- En demo, la clave del bot puede ser temporal de Simplia y se registra como `simplia_trial`.
- Al convertir una demo a pago, `customer_openai_bot_key_required()` bloquea la app hasta que el negocio guarde una clave propia marcada como `customer`.
- El secreto legacy `openai_api_key` no participa en el runtime.

## 3. Inventario completo por superficie

### 3.1 Onboarding y enrichers

| Componente | Modelo/configuración | Clave | Cuándo se ejecuta |
| --- | --- | --- | --- |
| Normalizador de contexto | `BRE_NORMALIZATION_MODEL`, default `gpt-5.4` | Global | Después del scraping; convierte contenido público en contexto comercial estructurado. |
| AI Brain | `BRE_BRAIN_MODEL`, default `gpt-5.4` | Global | Al generar una versión del asistente; produce decisiones estructuradas. |
| Validación de campo | `BRE_VALIDATION_MODEL`, default `gpt-5.4-mini` | Global | Al validar respuestas editadas en el onboarding. |
| Geo Enricher: alta de sedes | `BRE_GEO_ENRICHER_MODEL`, default `gpt-5.4-mini` | Global | Al guardar ubicaciones durante el onboarding. |
| Geo Enricher: refresco | Igual al anterior | Global | Al generar el asistente si las referencias geográficas requieren actualización. |
| Indexación RAG | `text-embedding-3-small` | Global | Al indexar documentos, contexto o catálogo desde onboarding. |

El scraper web/social no llama a un LLM para recorrer las fuentes. Primero extrae contenido y después el normalizador usa `gpt-5.4`. El compilador del prompt, el matcher y las recomendaciones determinísticas no llaman a OpenAI.

Ubicaciones del código:

- `workers/onboarding-bre/app/normalizer.py`
- `workers/onboarding-bre/app/main.py`
- `supabase/functions/onboarding-bre-api/index.ts`
- `supabase/functions/_shared/catalog-item-chunks.ts`

### 3.2 Asistente de Ventas dentro de la app

De los nueve módulos configurables, solo `locations` (Sedes) consume IA:

| Módulo | IA |
| --- | --- |
| `locations` | Geo Enricher con `BRE_GEO_ENRICHER_MODEL`, default `gpt-5.4-mini`; usa la clave app y la global como respaldo. |
| `internal_data`, `behavior`, `faqs`, `templates`, `filters`, `lead_fields`, `agenda`, `restrictions` | No. Guardan configuración y recompilan candidatos de forma determinística. |

El guardado de catálogo desde la app genera embeddings con `text-embedding-3-small` usando la clave app, con respaldo global. Publicar o revertir una versión no consume IA.

### 3.3 Reportes de la app

Los reportes manuales y programados usan `gpt-5.4-mini` por defecto. La resolución del modelo es:

1. `OPENAI_REPORT_MODEL_<PERFIL>_<FORMATO>`.
2. `OPENAI_REPORT_MODEL_PDF` o `OPENAI_REPORT_MODEL_TABLE`.
3. `OPENAI_REPORT_MODEL`.
4. Default `gpt-5.4-mini`.

Configuración adicional:

- `OPENAI_REPORT_REASONING_EFFORT`: default `low`.
- `OPENAI_REPORT_MAX_OUTPUT_TOKENS`: default `8000`.
- Clave: `openai_api_key_app`, con `OPENAI_API_KEY` como respaldo.
- Entrada: estadísticas agregadas y una muestra limitada; no se envían conversaciones completas.
- CSV/XLSX/PDF se construyen localmente. El modelo produce el análisis narrativo.

Implementación: `supabase/functions/_shared/ai-reporting.ts`, `generate-ai-report` y `send-scheduled-reports`.

### 3.4 Bot conversacional, calificación, RAG y audio

Los workflows activos son:

| Workflow | ID | Nodos en el snapshot versionado |
| --- | --- | --- |
| Citas | `AxLLw9gXslVlv4Mn` | 189 |
| Reuniones | `wPpki2jnvFZNInw3` | 191 |

| Componente | Modelo | Ajustes | Clave |
| --- | --- | --- | --- |
| Conversación `BOT_OPENAI_CHAT` | `gpt-4.1-mini` (`bot_model`) | `temperature: 0.3`; un modelo de razonamiento lleva `reasoning_effort` en su lugar | Bot |
| Clasificador de respuestas filtro | `gpt-4.1-mini` (`bot_model`) | `temperature: 0`, JSON | Bot |
| Embedding de consulta `RAG_EMBED_QUERY` | `text-embedding-3-small` | Consulta limitada por el workflow | Bot |
| Audio `BOT_WHISPER_TRANSCRIBE` | `whisper-1` | HTTP multipart a `/v1/audio/transcriptions` | Bot |

El chat y el audio usan llamadas HTTP con la clave resuelta para la organización. No queda ninguna credencial compartida `openAiApi` ni un nodo `OpenAI2` activo en Citas o Reuniones.

El clasificador se invoca únicamente cuando el matcher determinístico no logra resolver una respuesta. Números, ordinales, texto exacto, errores tipográficos cubiertos y emojis se resuelven sin modelo.

Los workflows versionados están en `n8n/workflows/citas.json` y `n8n/workflows/reuniones.json`. El clasificador está en `supabase/functions/_shared/qualification-classifier.ts`.

## 4. Componentes sin IA

Los siguientes comportamientos son de código, SQL o servicios externos y no deben contabilizarse como llamadas a modelos:

- scraping y descarga de fuentes públicas;
- compilación y publicación del prompt;
- recorrido de preguntas filtro y rutas;
- solicitud condicional de datos del lead;
- bienvenida, recordatorios, deduplicación y textos de traspaso controlados por runtime;
- cálculo y autorización de horarios;
- creación/cancelación de citas y reuniones;
- etiquetas, estados, facturación, soporte y notificaciones;
- memoria conversacional en Postgres;
- ayuda contextual del onboarding “¿Te ayudo?”, basada en búsqueda local;
- render de archivos CSV, XLSX y PDF.

Los identificadores `deterministic-ai-brain-v1`, `deterministic-geo-enricher-v1` y `deterministic-matcher-builder-v1` son nombres de fallbacks o artefactos determinísticos; no son modelos contratados.

## 5. Modelos que aparecen en el repositorio pero no están activos

| Modelo | Contexto |
| --- | --- |
| `o3-mini` | Modelo anterior del bot. Solo debe aparecer en documentos históricos de cambio o comparación. |
| `gpt-4.1-nano`, `gpt-5.4-nano` | Candidatos evaluados y descartados. |
| `gpt-6-luna` | Evaluado el 2026-11-05 y no adoptado: redacta su propio rechazo en vez de usar la plantilla, y el lead no queda en `desinteresado`. Cuesta cinco veces menos. Ver `docs/qualification/COMPARATIVA_MODELOS_2026-11-04.md`. |
| `gpt-5.4-mini` como bot principal | Candidato evaluado; no es el modelo conversacional activo. Sí está activo en onboarding/reportes. |
| `gpt-4o-mini` | Propuesta de visión en un documento de una funcionalidad no implementada; no es runtime. |
| `gpt-image-1` | Generación puntual de ilustraciones de documentación; no es runtime. |
| `gpt-4o-mini-tts` | Herramienta interna de narración de videos; no es runtime de la app ni del bot. |

## 6. Runbook de modelos

| Uso | Cómo se cambia | Requiere despliegue |
| --- | --- | --- |
| Normalizador | `BRE_NORMALIZATION_MODEL` en Cloud Run Job; mantener el mismo valor en Supabase para auditoría | Actualizar configuración del Job |
| AI Brain | Supabase Secret `BRE_BRAIN_MODEL` | No |
| Validación | Supabase Secret `BRE_VALIDATION_MODEL` | No |
| Geo Enricher | Supabase Secret `BRE_GEO_ENRICHER_MODEL` | No |
| Reportes | Variables `OPENAI_REPORT_MODEL*` | No |
| Bot conversacional, clasificador y extracción de datos del lead | `billing_settings.bot_model` para todos; `qualification_runtime_rollouts.bot_model` para un negocio, que tiene prioridad. El runtime lo entrega a n8n. Si cambia para todos, actualizar también `billing_settings.bot_cost_estimate` | No |
| RAG | Constante `text-embedding-3-small` en indexación y ambos workflows | Sí, si se modifica |
| Audio | Campo `model=whisper-1` en `BOT_WHISPER_TRANSCRIBE` de ambos workflows | Publicar ambos workflows |

`BRE_NORMALIZATION_MODEL` tiene dos lecturas: el worker selecciona el modelo real y la Edge Function lo usa para etiquetar auditoría. Cambiar solo Supabase no cambia la ejecución del worker y deja telemetría incorrecta.

## 7. Runbook de claves

### Global

La clave global debe mantenerse sincronizada en Supabase Secrets y GCP Secret Manager. La rotación segura es: crear clave nueva, cargarla en ambos lugares, verificar onboarding y reportes, y después revocar la anterior.

### App

Se rota por organización desde `/admin` → Empresas → Activaciones → Conexiones técnicas. Debe pertenecer a un Service Account dentro del Project de OpenAI creado para ese cliente.

### Bot

Durante demo la carga Simplia desde `/admin`. Después del pago, el negocio debe guardar su propia clave en el paso obligatorio “API key de OpenAI”. La clave se aplica inmediatamente sin redeploy.

## 8. Observabilidad

`bre.ai_runs` registra IA del onboarding con `project_id`, `purpose`, `model`, estado, hashes, resultado/error y tiempos. Propósitos vigentes:

- `normalize_context`
- `ai_brain`
- `validate_answer`
- `geo_enricher`
- `geo_enricher_refresh_on_generate`
- `geo_enricher_settings_update`
- `matcher_config_builder` — determinístico, no IA

La tabla no registra tokens/costo y no cubre reportes ni n8n. El costo por organización se controla mediante el Project de OpenAI de la app y la cuenta/clave del bot.

## 9. Fuentes de verdad

En caso de diferencia documental, comprobar en este orden:

1. Código y JSON versionado que ejecuta la llamada.
2. Este inventario canónico.
3. Manual funcional específico de la superficie.
4. Comparativas y documentos fechados, que son evidencia histórica y no configuración vigente.

Los defaults configurables documentan el comportamiento del código. Un valor secreto definido en el entorno puede sobrescribirlos; los secretos nunca deben copiarse a Markdown.
