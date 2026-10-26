# Inventario comercial de agentes SimpliaLeads

Fecha de auditoria técnica: 2026-10-23
Regla de conteo: defendible amplio. Cuenta IA generativa, automatizaciones autonomas y motores deterministas cuando cada uno tiene una responsabilidad operativa completa.

Los modelos vigentes no se infieren del nombre comercial de cada agente. La fuente canónica es `docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`: bot y clasificador `gpt-4.1-mini`, audio `whisper-1`, RAG `text-embedding-3-small`, onboarding fuerte `gpt-5.4`, y validación/enriquecimiento/reportes `gpt-5.4-mini`.

## Cifra recomendada

SimpliaLeads puede presentarse como una plataforma con **24 agentes especialistas**.

Formula comercial sugerida:

> SimpliaLeads combina 24 agentes especialistas de IA y automatizacion comercial para atender leads, calificarlos, agendar citas, enriquecer el contexto del negocio, generar reportes y vigilar la operacion.

Cifra conservadora alternativa: **18 agentes activos de operacion directa**. Esta cifra excluye piezas internas de soporte/monitoreo/facturacion y deja solo agentes ligados al bot, onboarding, scoring, reportes y campañas de seguimiento.

No usar una cifra mayor sin cambiar la regla de conteo. Por ejemplo, contar cada nodo de n8n como agente inflaria el numero, pero seria dificil de defender comercialmente.

## Inventario

| # | Agente especialista | Tipo | Que hace | Evidencia tecnica | Frase corta para landing |
|---:|---|---|---|---|---|
| 1 | Agente Conversacional de Citas | IA | Atiende conversaciones entrantes, entiende la intencion del lead y guia hacia una cita presencial. | `n8n/workflows/citas.json`, `N8N_WORKFLOW.md` seccion 1, nodos `BOT_BUILD_REQUEST` y `BOT_OPENAI_CHAT`. | Atiende leads en WhatsApp y los lleva hasta una cita. |
| 2 | Agente Conversacional de Reuniones | IA | Atiende leads cuyo objetivo es una reunion virtual y coordina el flujo hasta Google Meet. | `n8n/workflows/reuniones.json`, `N8N_WORKFLOW.md` seccion 8, nodos `BOT_OPENAI_CHAT`, `Create an event`, `Send meeting link`. | Convierte conversaciones en reuniones virtuales agendadas. |
| 3 | Agente de Memoria Conversacional | Operativo | Reconstruye y guarda historial por conversacion para que el bot recuerde datos entregados por el lead. | `n8n/workflows/citas.json` y `reuniones.json`, nodos `BOT_LOAD_MEMORY` y `BOT_SAVE_MEMORY`; `N8N_WORKFLOW.md` seccion 11. | Recuerda cada conversacion para no pedir lo mismo dos veces. |
| 4 | Agente de Transcripcion de Audios | IA | Convierte notas de voz en texto antes de pasarlas al bot. | Nodos `BOT_WHISPER_TRANSCRIBE` en `citas.json` y `reuniones.json`; OpenAI `whisper-1`. | Entiende audios de clientes y los transforma en acciones. |
| 5 | Agente RAG de Catalogo | IA + Operativo | Busca fragmentos relevantes de catalogos, precios y documentos del negocio para responder sin inventar. | `workers/onboarding-bre/app/catalog.py`, `bre.catalog_chunks`, `public.bre_search_catalog`, nodos `RAG_EMBED_QUERY` y `RAG_SEARCH`. | Responde usando el catalogo real de cada empresa. |
| 6 | Agente de Scraping Web BRE | Operativo | Recorre sitio web y fuentes publicas para capturar informacion comercial del negocio. | `workers/onboarding-bre/app/site_spider.py`, `workers/onboarding-bre/app/main.py`, acciones `start_scrape` y `retry_source` en `onboarding-bre-api`. | Lee la presencia publica del negocio para acelerar el onboarding. |
| 7 | Agente Social BRE | Operativo | Extrae contexto de redes sociales soportadas como Instagram, YouTube y TikTok. | `workers/onboarding-bre/app/social.py`, pruebas `workers/onboarding-bre/tests/test_social.py`. | Aprovecha redes sociales como fuente de contexto comercial. |
| 8 | Agente Normalizador de Contexto | IA | Convierte documentos publicos en campos estructurados: oferta, industria, ICP, beneficios, FAQs y tono. | `workers/onboarding-bre/app/normalizer.py`, modelo `BRE_NORMALIZATION_MODEL`, salida `NormalizedContext`. | Transforma informacion dispersa en una ficha comercial lista para usar. |
| 9 | Agente AI Brain de Onboarding | IA | Decide filtros, gates, recomendaciones y estructura auditable del asistente segun el negocio. | `supabase/functions/onboarding-bre-api/index.ts`, contrato `aiBrainContract`, llamadas "AI Brain" con structured outputs. | Disena el cerebro comercial del asistente por negocio. |
| 10 | Agente Compilador de Prompt | Operativo | Ensambla el prompt final publicado que consume n8n, con reglas, horarios, sedes, filtros, catalogo y plantillas. | `onboarding-bre-api/index.ts`, `compiled_prompt`, `prompt_versions`, acciones `publish_prompt_version` y `rollback_prompt_version`. | Convierte la configuracion del negocio en instrucciones listas para el bot. |
| 11 | Agente Matcher de Etapa e Intencion | Operativo | Clasifica cada turno en etapa comercial usando plantillas y reglas generadas desde el prompt. | Nodo `PIPELINE_STAGE_MATCHER`; `buildMatcherCode` en `onboarding-bre-api/index.ts`; `_shared/bre-matcher.ts`. | Detecta si el lead esta interesado, tiene dudas, agenda o no aplica. |
| 12 | Agente de Scoring de Lead | Operativo | Calcula y actualiza el puntaje de interes del lead y lo sincroniza con Chatwoot. | Nodo `Calculate Customer Score - Quality Lead`, nodo `SCORE UPDATE`, `src/features/scoring/`, `src/domain/lead/score.ts`. | Prioriza leads por calidad e intencion comercial. |
| 13 | Agente de Preguntas Filtro | Operativo | Aplica arboles de calificacion, preguntas bloqueantes y capturas estructuradas antes de agendar. | `src/domain/bre/qualifyingTree.ts`, `_shared/qualifying-tree.ts`, `QUALIFYING_ENFORCE_GATE`, `lead_qualifying_answers`. | Hace preguntas clave antes de pasar un lead a ventas. |
| 14 | Agente de Agenda y Cancelaciones | Operativo | Crea, reprograma o cancela citas y reuniones; evita duplicados y valida disponibilidad. | Tablas `scheduled_appointments`; nodos `create new appointment`, `delete quote`, `Does that appointment already exist?`, `Create an event`. | Agenda sin friccion y evita dobles reservas. |
| 15 | Agente de Google Calendar y Gmail | Operativo | Crea eventos de Google Meet, invita al cliente y envia confirmaciones desde el Gmail autorizado del negocio. | Workflow `reuniones.json`, nodos `Create an event`, `Send meeting link`; `google-calendar-oauth-callback`. | Lleva la reunion al calendario real del negocio y del cliente. |
| 16 | Agente Meta CAPI | Operativo | Construye y envia eventos de conversion a Meta cuando hay una cita o hito valido. | Nodo `payload Meta CAPI`, `meta-capi`, `META_CAPI_GATE`, docs `N8N_WORKFLOW.md` secciones 5 y 20. | Reporta conversiones reales para mejorar medicion publicitaria. |
| 17 | Agente de Seguimiento Automatico | Operativo | Reclama follow-ups vencidos, verifica elegibilidad y envia mensajes de reactivacion o handoff. | `n8n/workflows/campanas.json`, `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`, funcion `claim_due_followups`. | Reactiva oportunidades sin depender de memoria humana. |
| 18 | Agente de Reporte Gerencial IA | IA | Genera analisis ejecutivo de embudo, tendencias, performance y decisiones gerenciales. | Perfil `management` en `supabase/functions/_shared/ai-report-profiles.ts`; `generate-ai-report`. | Resume el negocio para gerencia con lectura accionable. |
| 19 | Agente de Reporte de Operacion Comercial IA | IA | Produce reportes operativos sobre seguimiento, scoring, chats y disciplina comercial. | Perfil `daily_operations` en `ai-report-profiles.ts`; `ai-reporting.ts`. | Convierte la operacion diaria en tareas y alertas claras. |
| 20 | Agente de Reporte de Rendimiento de Equipo IA | IA | Analiza responsables, productividad, citas, SQLs y ventas por asesor. | Perfil `team_performance` en `ai-report-profiles.ts`; secciones de ranking en `ai-reporting.ts`. | Mide rendimiento comercial por persona y equipo. |
| 21 | Agente de Reporte de Calidad de Leads IA | IA | Evalua calidad, canales, campañas y score para marketing y ventas. | Perfil `marketing_quality` en `ai-report-profiles.ts`; `src/features/reporting/`. | Identifica que fuentes traen mejores leads. |
| 22 | Agente de Soporte Tecnico n8n | Operativo interno | Captura errores de workflows, registra evidencia y notifica por correo/WhatsApp. | `n8n/workflows/soporte-tecnico.json`, `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md` seccion soporte tecnico. | Avisa cuando una automatizacion falla para reaccionar rapido. |
| 23 | Agente de Monitoreo de Proveedores | Operativo interno | Consulta estado publico de proveedores, persiste incidentes y habilita avisos internos/clientes. | `supabase/functions/provider-status-api`, `docs/provider-status/MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md`. | Vigila proveedores criticos antes de que el cliente lo note. |
| 24 | Agente de Confiabilidad Operativa | Operativo interno | Revisa heartbeats de cron jobs, detecta tareas silenciosas y envia alertas. | `supabase/functions/cron-heartbeat-monitor`, `docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md`. | Vigila que las automatizaciones sigan vivas. |

## Agentes auxiliares que se pueden mencionar sin sumarlos dos veces

Estos existen, pero conviene tratarlos como capacidades dentro de los 24 para no inflar el conteo.

| Capacidad | Donde vive | Como venderla |
|---|---|---|
| Recordatorios operativos internos | `supabase/functions/operational-reminders-sweep` | Recordatorios internos para activaciones y pagos pendientes. |
| Facturacion recurrente y dunning | `payments-onboarding-api`, `send-billing-reminders`, migraciones de billing cron | Control de cobros, facturas y avisos recurrentes. |
| Activacion Chatwoot/OpenAI por negocio | `organization-integrations-api`, portal `/admin` | Activacion controlada y multitenant de cada cliente. |
| Sync y reparacion Chatwoot | `chatwoot-sync`, `chatwoot-repair-conversations`, `chatwoot-label-webhook` | Sincronizacion continua de conversaciones y estados. |
| Marketing interno de Simplia | `marketing-api`, `docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md` | No es feature del cliente; usar solo en material interno. |
| Soporte y Help Center | `support-api`, `src/features/help-center` | Ticketing y base de ayuda; no vender como chatbot de soporte todavia. |

## Copy listo para landing

### Headline

24 agentes especialistas para convertir conversaciones en ventas medibles.

### Subtitulo

SimpliaLeads combina IA conversacional, scoring, agenda automatizada, reportes ejecutivos y monitoreo operativo para que cada lead tenga seguimiento, contexto y accion.

### Seccion: Agentes especialistas

**Conversacion y agenda**
- Agentes de citas y reuniones que entienden mensajes, audios e intencion comercial.
- Memoria conversacional para no repetir preguntas y mantener continuidad.
- Agenda automatizada con validacion de cupos, Google Calendar, Gmail y confirmaciones.

**Calificacion y conversion**
- Scoring de interes para priorizar leads calientes.
- Preguntas filtro configurables para calificar antes de pasar a ventas.
- Clasificacion de etapas, handoff humano y auditoria de decisiones.
- Meta CAPI para registrar conversiones relevantes.

**Contexto del negocio**
- Scraping web y social para construir el contexto inicial.
- AI Brain para generar filtros, reglas y prompt del asistente.
- RAG de catalogo para responder con productos, precios y condiciones reales.

**Reportes inteligentes**
- Reporte gerencial IA.
- Reporte de operacion comercial IA.
- Reporte de rendimiento de equipo IA.
- Reporte de calidad de leads IA.

**Operacion y soporte**
- Seguimientos automaticos para oportunidades pendientes.
- Monitoreo de proveedores e incidentes.
- Vigilancia de cron jobs y tareas criticas.
- Alertas tecnicas cuando una automatizacion falla.

## Frases cortas alternativas

- "24 agentes de IA y automatizacion trabajando sobre cada etapa del ciclo comercial."
- "Del primer mensaje al reporte gerencial: una capa de agentes especialistas para operar ventas con trazabilidad."
- "No es solo un chatbot: es un sistema comercial con agentes para conversar, calificar, agendar, reportar y vigilar la operacion."
- "Cada negocio recibe un asistente entrenado con su contexto, catalogo, reglas de agenda y criterios de calificacion."

## Honestidad comercial

- **Defendible para landing:** "24 agentes especialistas de IA y automatizacion" o "24 agentes IA + automatizacion".
- **Evitar por ahora:** "24 agentes de IA" a secas. Varios son deterministas o de monitoreo, no LLMs.
- **Tambien evitar:** vender el Help Center como chatbot de soporte. La documentacion lo deja como roadmap/post-MVP, no como feature activa.
- **Internos vs cliente:** soporte tecnico, monitoreo de proveedores y confiabilidad operativa son agentes internos. Aportan valor porque sostienen la plataforma, pero no son botones visibles para el cliente.
- **Cifra conservadora:** usar 18 si la landing debe mencionar solo capacidades directamente ligadas al cliente.
- **Secretos:** los tokens compartidos en la conversacion deben rotarse. No se copiaron en este documento ni se usaron para ejecutar acciones externas.

## Evidencia revisada

- `README.md`: resumen del SaaS, onboarding BRE, bot n8n, reportes y arquitectura.
- `N8N_WORKFLOW.md`: funcionamiento de citas/reuniones, memoria, OpenAI, Whisper, RAG, Meta CAPI, agenda y Gmail/Calendar.
- `n8n/workflows/citas.json`: workflow activo, 189 nodos en el snapshot versionado.
- `n8n/workflows/reuniones.json`: workflow activo, 191 nodos en el snapshot versionado.
- `n8n/workflows/campanas.json`: workflow activo, 13 nodos.
- `n8n/workflows/soporte-tecnico.json`: workflow activo, 8 nodos.
- `workers/onboarding-bre/app/`: scraping, normalizacion, social y catalogo/RAG.
- `supabase/functions/onboarding-bre-api/index.ts`: AI Brain, prompt compiler, matcher, settings y activacion del onboarding.
- `supabase/functions/_shared/ai-report-profiles.ts`: 4 perfiles oficiales de reportes IA.
- `supabase/functions/_shared/ai-reporting.ts`: generacion, dataset, prompt y salida PDF/Excel/CSV de reportes IA.
- `docs/provider-status/MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md`: monitoreo de proveedores.
- `docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md`: dead man's switch y cobertura de cron jobs.
- `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md`: campañas de seguimiento del cliente.
- `docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md`: marketing interno, excluido del conteo principal para landing cliente.
