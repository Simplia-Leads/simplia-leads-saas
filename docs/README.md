# Documentación — SimpliaLeads

Índice central de toda la documentación del proyecto. Los `.md` operativos del **repo raíz**
(`CLAUDE.md`, `PROJECT_STATUS.md`, `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `DEVELOPMENT_GUIDE.md`,
`N8N_WORKFLOW.md`, `ONBOARDING_BRE_MIGRATION.md`) **no** viven aquí — son la fuente de verdad del
estado del código y se mantienen junto al código.

### Estado de cada documento
- 🟢 **Vivo** — se mantiene actualizado; es fuente válida hoy.
- 📄 **Referencia / histórico** — útil como contexto; no se actualiza activamente (puede describir decisiones o planes ya ejecutados).
- ⚠️ **Desactualizado** — NO usar como fuente; se conserva solo por trazabilidad.

> Regla de paridad: los docs **vivos/clave** se mantienen en `.md` (+ `.docx` cuando aplica). Los históricos se conservan en su formato original.

---

## `business/` — Estrategia y PMO (🟢 vivos)
Documentos de dirección/PMO. Códigos **SL-PMO**. Fuente canónica (antes vivían en una carpeta externa; ahora centralizados aquí).

| Documento | Código | Qué es | Estado |
|---|---|---|---|
| `Plan_Maestro_Integral_SimpliaLeads_MVP_v1.0.md` / `.docx` | SL-PMO-001 | Plan maestro integral del MVP SaaS | 🟢 |
| `SL-PMO-002_Estrategia_Pagos_Conciliacion_Facturacion_..._v1.0.md` / `.docx` | SL-PMO-002 | Estrategia de pagos, conciliación y facturación (incl. PayPhone) | 🟢 |
| `SL-PMO-003_Desbloqueo_PayPhone_GeoRestriccion_v1.0.md` / `.docx` | SL-PMO-003 | Geo-bloqueo de PayPhone: por qué el servidor puente (VPS Ecuador), cuál, cuánto cuesta, cómo verificarlo, y decisión de Dirección (v1.2) | 🟢 |
| `SL-PMO-004_Paso_a_Produccion_PayPhone_v1.0.md` / `.docx` | SL-PMO-004 | Runbook para pasar PayPhone de pruebas a producción | 🟢 |
| `SL-PMO-005_Guia_Operativa_Pagos_Facturacion_v1.0.md` / `.docx` | SL-PMO-005 | Guía operativa del equipo para cada pago y su facturación | 🟢 |
| `SL-PMO-006_Cobro_Recurrente_Tokenizado_PayPhone_v1.0.md` | SL-PMO-006 | Diseño + runbook del cobro recurrente automático con tarjeta (tokenización PayPhone); dormido hasta habilitación + proxy (SL-PMO-003). **v1.1 (9-sep-2026)**: política de reintentos cerrada (2 intentos automáticos, luego cobranza existente con link de pago nuevo por correo — nunca reintento ciego); §4-ter deja un plan de prueba completo, diferido a propósito, para verificar si `/api/transaction/web` está libre del mismo geo-bloqueo que se confirmó ausente en la API de Links (SL-PMO-016) — de estarlo, se elimina el VPS para este flujo | 🟢 |
| `SL-PMO-007_Implementacion_Modulo_Cobranzas_MVP_v1.2.md` / `.docx` | SL-PMO-007 | Política v2, outbox, comprobantes recurrentes web/inbound, suspensión, administración, correos y compuertas PayPhone | 🟢 |
| `SL-PMO-008_Arquitectura_Chatwoot_Cloud_vs_SelfHosted_v1.0.md` / `.docx` | SL-PMO-008 | Decisión Cloud vs self-hosted, costos, dashboard propio, asistente IA y control operativo del estado oficial de Chatwoot | 🟢 |
| `SL-PMO-009_Revision_Funcional_Control_Cambios_Soporte_SimpliaLeads_v1.0.md` / `.docx` | SL-PMO-009 | Resolución de las 12 decisiones de jefatura (C01–C12) sobre Soporte, Facturación y Roles; registra dónde Dirección resolvió distinto a lo propuesto (roles, canal de soporte) | 🟢 |
| `SL-PMO-010_Modelo_Responsabilidad_Costo_IA_SimpliaLeads_v1.0.md` | SL-PMO-010 | Reparto por superficie del costo de OpenAI (onboarding/app/bot) entre Simplia y el negocio | 🟢 |
| `SL-PMO-011_Diferenciacion_Free_Trial_vs_Pagado_v1.0.md` | SL-PMO-011 | Qué distingue a un negocio en prueba gratuita de uno pagado: persistencia de agendamiento, Meta Ads/CAPI, canales en Integraciones, edición del prompt, panel de conversación. v1.2 corrige la premisa de «5 integraciones obligatorias» tras SL-PMO-014 | 🟢 |
| `SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md` | SL-PMO-012 | El free trial deja de pedir RUC/identificación fiscal; antifraude por correo normalizado + dominios desechables + límite por IP + Turnstile; identificación fiscal generalizada por país donde sí se pide | 🟢 |
| `SL-PMO-013_Conexion_Asistida_Canales_Meta_v1.0.md` | SL-PMO-013 | Facebook/Instagram/TikTok no son creables por la API de Chatwoot: los conecta Simplia a petición (ticket de soporte). WhatsApp sí es autoservicio. Por qué se descartó una Meta App propia | 🟢 |
| `SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md` | SL-PMO-014 | Meta Ads Insights y Meta CAPI dejan de ser obligatorias en el onboarding (de 5 integraciones a 3) y se configuran desde `/integraciones`. Incluye el defecto de n8n que obligó a arreglar y por qué se descartó `onError: continue` | 🟢 |
| `SL-PMO-015_Definicion_y_Clasificacion_de_SQL_Vision_de_Producto_v1.0.md` | SL-PMO-015 | Visión de producto de largo plazo para SQL: calificación configurable por cliente, clasificación basada en lo que dijo/hizo el usuario (no solo la plantilla del bot), y visualización con motivo/filtros/auditoría separada del estado de la cita. Parcialmente implementada el 2026-08-25 (auditoría con alcance reducido) — ver `docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md` (definición oficial vigente) y `docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md` (registro técnico) | 🟢 |
| `SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md` / `.docx` | SL-PMO-016 | Cobrar al cliente final por cuenta del negocio, dentro del chat, antes de confirmar una cita o reunión. El valor real no es "vender" sino recuperar el ~23 % de citas que no se presentan. Módulo sobre citas/reuniones, no un tercer objetivo. 52 casos de uso, 27 reglas de negocio. **En construcción real en producción desde 2026-09-09 (Fase 1/datos lista); consulta legal de §19.1 sigue pendiente antes de cobrar a un cliente real** | 🟢 en construcción |
| `SL-PMO-017_Venta_de_Productos_en_el_Chat_v1.0.md` / `.docx` | SL-PMO-017 | Vender productos físicos: carrito propio, reserva de stock con expiración, entrega y devoluciones. El bloqueante es el inventario, no la conversación: una API de solo lectura no puede evitar la sobreventa. Sí sería un tercer objetivo (`ventas`). 62 casos de uso. **No recomendado para ahora** | 🟡 diseño |
| `SL-PMO-018_Recordatorios_de_Pago_v1.0.md` / `.docx` | SL-PMO-018 | Recordar un pago pendiente sin cruzar a cobranza. **Meta prohíbe la cobranza de deudas en WhatsApp**, sin importar las licencias del negocio; la vía legítima sería utility de primera parte. **Pospuesto en su totalidad el 9-sep-2026**: SL-PMO-016 adoptó la regla de no enviar nada fuera de la ventana de 24 h de WhatsApp, así que este módulo entero (validador, motor propio, plantillas) no hace falta para la v1. Queda como diseño de referencia — incluido el hallazgo de cómo crearlas por API sin que cada negocio entre a Meta (§4-bis) — para cuando se retome | ⏸️ fase 2 |

## `billing/` — Facturación al cliente (🟢 vivo)

| Documento | Qué es | Estado |
|---|---|---|
| `README.md` | Índice y fuentes de verdad del módulo | 🟢 |
| `FACTURACION_AL_CLIENTE.md` | Comprobante de cobro / factura: modelo de datos, numeración propia, regla de los dos títulos, IVA por país, renderizador de PDF server-side, cron y runbooks | 🟢 |

## `email/` — Comunicaciones Brand V2 (🟢 vivo)

| Documento | Qué es | Estado |
|---|---|---|
| `Manual_Integral_Correos_SimpliaLeads_Brand_V2.md` / `.docx` | Catálogo integral de 69 variantes y 11 familias: proceso, disparador, audiencia, asunto, contenido, CTA, código fuente, evidencia QA, mantenimiento y rollback | 🟢; entrega real pendiente de bandeja QA |
| `email-catalog.json` / `email-evidence-manifest.json` | Fuentes estructuradas y reproducibles del manual y de sus 79 evidencias | 🟢 |
| `deployment-2026-08-06.json` | Revisiones previas y actuales del Worker/Edge Functions, hashes Auth, smoke tests y límites externos verificados | 🟢; n8n y entrega de bandeja QA pendientes por credenciales dedicadas |
| `MIGRACION_RESEND_A_SES.md` | Migración del transporte de correo de Resend a Amazon SES (SMTP), retirada de Resend y runbook de alta manual de dominios remitentes | 🟢 |
| `ENTREGABILIDAD_Y_SPAM.md` | Por qué un correo cae en Correo no deseado pese a SPF/DKIM/DMARC en `pass`, cómo leer el `SCL` de Microsoft, y las 7 causas reales con su estado | 🟢 |

## `admin/` — RBAC interno del portal `/admin` (🟢 vivo)

| Documento | Qué es | Estado |
|---|---|---|
| `RBAC_INTERNO_SIMPLIALEADS.md` | 11 roles internos finos por encima del gate `platform_admin`, capacidades, 2FA/step-up, aprobaciones maker/checker en las acciones de mayor riesgo, break-glass, política de sesión y QA de los 11 roles — Fases A-D y F completas y cerradas | 🟢 |
| `METRICAS_FINANCIERAS_SIMPLIALEADS.md` | Finanzas → Métricas: MRR/ARR, tendencia de ingresos por ciclo real, cartera vencida, salud de suscripciones/trial, uso facturable y descuentos, documentos fiscales — fórmulas, fuentes de datos y limitaciones conocidas | 🟢 |
| `CODIGOS_DESCUENTO_INTERNOS.md` | Códigos SIMPLIA100 y PRODESEG4: descuento recurrente con precio real tachado y total $0, checkout sin pago y reescritura del historial (2026-10-26) | 🟢 |
| `CONEXION_CHATWOOT_NEGOCIO_ACTIVO.md` | Suscripciones → sección "Conexión de Chatwoot": revisar y reconectar la instancia/token de un negocio YA activo (antes solo existía para la primera activación), token mostrado por sus últimos 4 caracteres, API key de OpenAI ya no obligatoria al reconectar | 🟢 backend verificado en vivo · recorrido visual pendiente de confirmar |
| `../campaigns/MARKETING_INTERNO_SIMPLIALEADS.md` | Fase E: plataforma de marketing por correo de Simplia hacia sus propios prospectos/clientes (contactos, segmentos, plantillas, campañas, aprobación de campañas masivas, webhook de Resend) — no confundir con `CAMPANAS_DE_SEGUIMIENTO.md`, que es del negocio cliente | 🟢 |
| `PARTNERS_PROGRAMA_REFERIDOS.md` | Programa de referidos de partners: vincular un registro de partner (landing pública, proyecto Supabase externo) a un negocio, detección del 3er mes pagado (alineado a la permanencia mínima de 3 meses de SL-LEGAL-001 v1.1), decisión de recompensa (maker/checker) y, desde v1.9, aprobación del perfil público antes de publicarse en `simpliaconsulting.com/partnernetwork` | 🟢 |

## `operacion/` — Operación de la plataforma (🟢 vivo)

| Documento | Qué es | Estado |
|---|---|---|
| `ENTORNO_DE_PRUEBAS.md` | Entorno de pruebas aparte de producción: decisiones del dueño, arquitectura (`pruebas.simplialeads.com`, segundo proyecto de Supabase, y los flujos « - Entorno Pruebas» en su carpeta del mismo `n8n-padre`), costos de Supabase Pro (US$35/40 al mes) y cómo cobra, políticas, cómo se entra a cada cosa, las 5 fases con la lista del dueño, y **«Seguridad: quién entra como servicio»**: el arreglo urgente del 2026-12-09 (6 funciones con `verify_jwt = false` aceptaban un token inventado) con su evidencia y hallazgos negativos | 🟡 Fase 0 en producción · Fases 1-5 pendientes |
| `CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md` | Cómo viaja un cambio: rama desde `staging` → PR con «Verificación» (lo mismo que `npm run check`, en trabajos paralelos de GitHub Actions; el mismo código no se verifica dos veces) y la revisión de Codex → `staging` (pruebas) → «a producción» → `main`, que Cloudflare Workers Builds publica solo en ~4 min (medido). Reglas de `main`/`staging`, ramas que se borran al unirse (la remota, la local y su carpeta), qué es Codex, un correo por publicación a producción (Release de GitHub) y sin marcas de IA | 🟢 |
| `BORRADO_DE_NEGOCIO.md` | Purga de una organización: qué borra, qué conserva a propósito (memoria antiabuso), los dos llamadores (borrado manual desde `/admin` y cron de pruebas), runbook de verificación de huérfanos y el post-mortem del bug que dejaba residuos en 10 tablas y 3 buckets | 🟢 |
| `BORRADO_INTEGRAL_DE_CONTACTOS.md` | Borrado de un contacto (Herramientas de Simplia) y de todos los contactos de un negocio (`scripts/ops/purge-all-contacts.mjs`): qué borra `purge_lead_rows`, qué se conserva a propósito, ventas manuales (ID negativo), restos de conversaciones ya borradas y la prueba de cobertura que obliga a decidir cada tabla nueva | 🟢 |
| `REINICIO_CONVERSACIONES_POR_NEGOCIO.md` | Reinicio de conversaciones de prueba por organización en Chatwoot y Supabase, sin tocar credenciales, integraciones, pagos ni facturación | 🟢 |
| `INCIDENTE_PRODESEG_TEST_2026-10-13.md` | Causa y reparación del bucle de agenda, publicación del árbol, captura de datos y reglas de emojis de Prodeseg Test | 🟢 |
| `PERFILES_DE_ASESOR_EN_LA_APP.md` | El selector «Mis leads \| Lukas \| Paolo \| Todas»: un asesor arranca en los suyos y puede ver y atender los de otro, con registro de quién hizo qué sobre el lead de quién. Incluye el hallazgo de que `LabelEventClient` nunca ha podido escribir (falta su `grant`) y por qué el registro va en el servidor y no en el navegador | 🟢 |
| `BANDEJAS_Y_APROBACIONES.md` | Una sola etiqueta por conversación (`gestion_humana`, `fuera_de_horario`), la política que decide el servidor en lugar de n8n, el atributo de conversación `en_historial`, el catálogo de Chatwoot y los scripts de datos (hecho); las tres bandejas de Conversaciones, la Cola y Citas de Seguimiento, el lead extra y el módulo «Aprobaciones» (especificación, en construcción) | 🟡 en construcción |
| `TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md` | Las dos tarjetas de Seguimiento: los dos relojes (espera del cliente / tiempo del asesor), las tres cubetas de resultado y por qué son tres, de dónde sale «quién respondió» (`lead_human_replies`, escrita por `chatwoot-proxy`) y los **hallazgos negativos** medidos: los mensajes de Chatwoot no distinguen bot de humano ni a una persona de otra, y el cruce con `n8n_chat_histories` solo identifica 5 de 27 | 🟢 |
| `REPARTO_DE_LEADS_POR_PRODUCTO.md` | Cada asesor ve solo los leads de sus productos: cómo se derivan los productos asignables del catálogo y del árbol, el reparto rotatorio sin contador, la bandeja "Sin asignar", el traspaso al eliminar un asesor y los límites conocidos | 🟢 |
| `RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md` | Política de retención por clase de dato (telemetría que se purga; auditoría, facturación/legal y estado vivo que nunca se purgan por antigüedad), barrido diario `log-retention-sweep`, alerta de capacidad frente al límite de 500 MB del plan Free, runbook de `VACUUM FULL` y hallazgos negativos. Origen: el 2026-09-30 `cron.job_run_details` era el 54 % de la base | 🟢 |
| `CONFIABILIDAD_CRON_Y_SOPORTE.md` | Dead man's switch para cron/Edge Functions que fallan en silencio (`cron_job_heartbeats`, 19 de 19 `cron.job` cubiertos, "quién vigila al vigilante" cerrado con healthchecks.io), expiración real de `approval_requests` + aviso al crearse, y recordatorios repetibles para `request_activation`/pagos en revisión atascados | 🟢 |
| `SESION_POR_PESTANA.md` | Cada pestaña del navegador tiene ahora su propia sesión de login (`sessionStorage` + `storageKey` único por pestaña) — corrige que iniciar sesión en una pestaña pisara silenciosamente la de otra (2 negocios en onboarding a la par, o negocio + `/admin`), incluye el hallazgo de que `sessionStorage` solo no bastaba por el `BroadcastChannel` interno de supabase-js. Además, el onboarding con un `projectId` ajeno/viejo en la URL se autocorrige solo en vez de mostrar un callejón sin salida | 🟢 verificado en vivo con 2 pestañas reales |
| `MIGRACION_DOMINIO_SIMPLIALEADS.md` | ✅ **CERRADO 2026-10-21**: la app vive en **`simplialeads.com`** (dominio raíz), junto con todo el correo saliente del producto — remitente, enlaces e imágenes en un solo dominio, que era la última señal de desalineación para los filtros de spam. El dominio anterior `leads.simpliaconsulting.com` **no se apagó**: devuelve 301 al nuevo (Worker aparte, `infra/legacy-redirect/`), porque hay correos ya enviados que apuntan ahí. Incluye la migración de 2026-09-01 como historia (§8), la auditoría de residuos (§6) y la verificación end-to-end con un registro real (§6.5). **Regla que deja**: cambiar de dominio no es solo DNS — Turnstile, Grafana Faro y PayPhone validan el hostname por su cuenta y rompen **en silencio** | 🟢 cerrado y verificado en vivo |
| `INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md` | Post-mortem: dos Chatwoot self-hosted con `account_id = 1` hicieron que el bot de un negocio respondiera con los datos del otro (bienvenida doble en Test 3, Test 4 mudo). Tres fases el mismo día: webhook del bot por token; Meta, facturación de SQLs/WhatsApp, reportes e importaciones por negocio (se borraron 2 SQLs facturados de más); tablas `cw.*` legacy congeladas y luego borradas; SQL parametrizado en n8n; firma HMAC exigida en producción. Incluye los hallazgos del spike (sin `crypto` en n8n) y las reglas que deja | 🟢 cerrado del todo (2026-09-28: firma HMAC exigida, tablas legacy dropeadas) |
| `INCIDENTE_SATURACION_BD_2026-12-01.md` | Post-mortem: el refresco automático del dashboard (detalle de 250 conversaciones cada 2 min, ventana en vivo en pestañas ocultas, tiempo real sin filtro por negocio) llevó a una sola computadora a 90 llamadas/min a `chatwoot-proxy` y saturó la base del plan gratuito: la app no cargaba para nadie hasta reiniciar el proyecto. Arreglo: presupuesto de llamadas en `DashboardDataContext`, vigilado por `dashboardRefreshBudget.test.mjs` | 🟢 |
| `INCIDENTE_WEBHOOKS_HUERFANOS_CHATWOOT_2026-10-27.md` | Webhooks de un negocio borrado seguían en su Chatwoot y disparaban «sin negocio identificable» en n8n; ahora se retiran al borrar, al conectar y en el barrido diario | 🟢 |
| `INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md` | `n8n_error_logs.error_payload` guardaba el encabezado `api_access_token` de Chatwoot en claro (4 filas, una vigente; solo las leía Simplia). Un disparador (`redact_secrets`) limpia todo lo que entra a la tabla y a su archivo; `n8nErrorLogRedaction.test.mjs` exige que cada encabezado de los flujos lo cubra la regla | 🟡 en rama `fix/n8n-error-logs-secretos`; falta subirlo y rotar el token de Test 3 |
| `INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md` | El token de Chatwoot es de administrador, y Chatwoot le devuelve en cada bandeja el token de WhatsApp Cloud, `webhook_verify_token`, `hmac_token` y `secret`. `chatwoot-proxy` los pasaba al navegador y `chatwoot-sync` los guardaba en `cw.inboxes_v2.raw_payload`, que lee todo el equipo (23 filas; Metrovalores con 3 asesores). `_shared/chatwoot-secrets.ts` los quita en las dos salidas y la migración `20261211140000` limpia lo guardado; `chatwootSecretsRedaction.test.mjs` | ✅ en pruebas y en producción (urgente, 2026-12-12); Metrovalores no rota su token |
| `INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md` | A una asesora de Metrovalores se le quitó el acceso y se la invitó otra vez con el mismo correo: su cuenta ya existía, `handle_new_user` no volvió a correr, la membresía siguió desactivada y, al entrar, la app le mostró «Pago inicial pendiente». Ahora «Invitar» decide con una cuenta existente (`accept_member_invitation`), `get_my_access_state()` acepta al entrar una invitación atascada y responde `no_access` en vez de un error (por eso quitar el acceso revoca las invitaciones pendientes de esa persona), y quien no paga nunca ve un botón de pago (`resolveBlockScreen`) | ✅ en producción (2026-12-28, PR #166) |
| `INCIDENTE_CONVERSACIONES_DUPLICADAS_TELEGRAM_2026-09-30.md` | Post-mortem: un contacto de Telegram enviando mensajes casi simultáneos (dos `/start` + uno más, sin conversación abierta todavía) hizo que Chatwoot creara 3 conversaciones reales por un find-or-create no atómico — el bot respondió bien en cada una, pero el cliente vio la bienvenida 3 veces. Fix: `chatwoot-label-webhook` resuelve (cierra) cualquier conversación abierta que no sea la más antigua del mismo contacto+inbox en cuanto nace. Verificando ese fix se encontró una regresión separada, más seria en potencia: una llamada seguía escribiendo en `cw.raw_ingest` (tabla legacy borrada el 2026-09-28), abortando CADA webhook con 400 antes de sincronizar nada — medido: 0 eventos en Prodeseg (sin Chatwoot conectado todavía), 5 eventos en una sola ráfaga en Test 3. No tocó n8n: el bug vive entero en la Edge Function | 🟢 cerrado, ambos fixes verificados en vivo |

## `security/` — Evidencia de seguridad para terceros (🟢 vivo)

| Documento | Qué es | Estado |
|---|---|---|
| `INFORME_SEGURIDAD_ISO27001_SIMPLIALEADS_v1.0.md` (+ `.docx`) | Autoevaluación técnica de controles de seguridad mapeada contra el Anexo A de ISO/IEC 27001:2022 — declara explícitamente que NO es una certificación formal, documenta los 3 gaps conocidos (WAF parcial, backups/PITR pendientes, sin staging para n8n) sin maquillar. Pensado para mostrarse a un tercero (banco, cliente, auditor) que pida evidencia | 🟢 |

## `provider-status/` — Monitoreo de proveedores e incidentes (🟢 vivo)

| Documento | Qué es | Estado |
|---|---|---|
| `README.md` | Índice, fuentes de verdad y mapa documental del módulo | 🟢 |
| `MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md` / `.docx` | Manual funcional, técnico y operativo de inicio a fin: estados, arquitectura, datos, seguridad, correo, avisos, despliegue, runbook, rollback, pruebas y evidencia productiva | 🟢 |

## `qa/` — Batería conversacional contra los bots reales (🟢 vivo)
| Documento | Qué es | Estado |
|---|---|---|
| `BATERIA_CONVERSACIONAL.md` | Cómo correr los **30 casos** contra los 2 negocios de prueba (test3 y test4; el banco bajó de 5 a 2 el 2026-09-02, con la cobertura retirada documentada caso por caso) en producción, la tabla de trazabilidad requisito→caso, qué cierra cada suite, las trampas que cuestan tiempo si se redescubren (perfil Wait, republicar prompts, restaurar `restrictions`, la limpieza por nombre), y la **política de costo/aprobación obligatoria** (`--confirm-cost`, umbrales $1/$5, plantilla de aprobación) desde el incidente de $46.66 de 2026-08 | 🟢 |
| `CONTRATO_CONVERSACIONAL.md` | **Léelo antes de corregir el asistente.** Reglas que todo negocio debe cumplir y cómo usar el simulador (`tests/conversation/`, dentro de `npm run check`, sin modelo ni costo), las conversaciones fijas, el monitor diario y el despliegue con respaldo de n8n. |
| `REPORTE_QA_ETIQUETA_UNICA_PRUEBAS_2026-12-14.md` | Las tres corridas conversacionales del día en el **entorno de pruebas** (Prodeseg Test): la etiqueta única pasa —una sola etiqueta en cada conversación—, el hallazgo de que la corrida la pagó la clave del negocio y no la de QA, y el segundo, más grave: **el primer mensaje de cada conversación lo pagaba el negocio, también con `silenciosa`**, porque la marca solo se leía de `messages[0].sender`. Causa, arreglo y evidencia en `evidencia_etiqueta_unica_pruebas_2026-12-14/`. | 🟢 vivo |
| `REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md` | Prueba final del mapa de la conversación por el chat real (72 turnos, $0.14): reunión y cita de punta a punta, cinco fallos corregidos, clave rechazada comprobada en vivo y por qué n8n compartir servidor con los Chatwoot de prueba frena a todos los negocios. Evidencia en `evidencia_mapa_conversacion_2026-11-05/qa_chat/`. |
| `REPORTE_QA_CONVERSACION_8_PRODESEG_2026-11-04.md` | Conversación 8 de PRODESEG: causas, corrección para todos los negocios y QA en vivo. Evidencia en `evidencia_conversacion_8_prodeseg_2026-11-04/`. |
| `REPORTE_QA_PLAN6_PRODESEG_TEST_2026-11-19.md` | Prueba en vivo por el widget de las opciones del Plan 6 (alias, datos en dos mensajes, contacto sin agendar, datos antes de pasar al equipo) y de la conversación 19 de Jorge, sobre Prodeseg Test con la configuración de PRODESEG: 10/10 turnos, E sin cobro de SQL comprobado. | 🟢 vivo |
| `REPORTE_QA_PLAN7_PRODESEG_TEST_2026-11-19.md` | Prueba en vivo por el widget del Plan 7 sobre Prodeseg Test: cada salida al equipo pide sus propios datos (P1 sin respuesta clara → solo celular, P2 «Otro seguro» → solo nombre), datos en varios mensajes y «prefiero que me contacten» junto a los horarios: 15/15 turnos, sin reservas |
| `REPORTE_QA_SALTO_DIRECTO_A_LA_RAMA_METROVALORES_2026-12-10.md` | Ir directo a la rama de las preguntas filtro, sobre el árbol real de Metrovalores: 14 escenarios (conversaciones 25 y 26 literales, ambigüedad entre Comprar y Vender, cambio de rama, sinónimos) en el simulador y en vivo en modo silencioso, con la evidencia de que al negocio no le llegó nada |
| `REPORTE_QA_WIDGET_MULTINEGOCIO_2026-10-28.md` | Informe de la sesión de QA en vivo por el widget de Chatwoot (500 turnos, 5 negocios): 7 defectos reales corregidos, ventana de agenda de 30 días, calendario roto que ya no pierde reservas, desconectar correo y calendario desde la app, y qué no era un fallo. Evidencia en `qa/evidencia_widget_multinegocio_2026-10-28/` | 🟢 vivo |
| `WAR_ROOM_CASOS_DE_PRUEBA.md` | Catálogo de 54 casos de prueba de toda la app (no solo el bot), war room interactivo publicado (Artifact con disputas persistentes), Excel exportable, y `scripts/qa/ui-smoke-full.mjs` | 🟢 |

## `legal/` — Documentos legales que el cliente acepta (🟢 vivo)
| Documento | Qué es | Estado |
|---|---|---|
| `README.md` | Cómo se publica un documento legal (`.md` → migración → `terms_documents` → checkout/`/terminos`, o el modal dentro de la app para el de SQL calificado), dónde se ve cada uno, qué evidencia de aceptación se guarda y las trampas del renderizador | 🟢 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.2.md` | Términos y Condiciones de Uso y Contratación (49 secciones, permanencia mínima de 3 meses en todos los planes desde v1.1), documento controlado y fuente de la migración. v1.2 reescribe la sección 13 para que SL-LEGAL-002 prevalezca sobre ella en qué cuenta como SQL calificado | 🟢 vigente 2026-12-21, aprobado por el dueño (2026-12-22) |
| `SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md` | Qué cuenta como SQL calificado y se cobra: la salida del árbol de preguntas hacia la cita, la reunión o el equipo humano. Documento controlado propio (`simplialeads-sql-calificado`), **aceptado al mantener activa la cuenta** (§11), sin casilla ni checkout; rige desde una sola fecha global y se lee al final de «Qué preguntar antes» | 🟢 vigente 2026-12-21, aprobado por el dueño (2026-12-22) |

## `payments-qa/` — Pruebas de pagos y facturación (🟢 vivos)
| Documento | Qué es | Estado |
|---|---|---|
| `BILLING_PAYMENTS_TEST_PLAN.md` / `.docx` | Plan de pruebas (caja negra/blanca) + matriz de ejecución §8 con resultados | 🟢 |
| `QA_CHECKLIST_MANUAL_PAGOS.md` / `.docx` | Checklist manual (navegador) previo a producción | 🟢 |
| `CHECKOUT_UI_4_PASOS.md` | UI del checkout público: acordeón de 4 pasos, T&C separados del pago, y las trampas (`required` + paso plegado, la Cajita que no se puede desmontar) | 🟢 |
| `PAGOS_CON_TARJETA_QUE_FALLAN.md` | Qué pasa cuando un pago con tarjeta (PayPhone) falla en el primer pago (checkout), la segunda cuota y la mensualidad: caso por caso, el servicio mientras tanto, cómo revisa Simplia un pago dudoso, lo que se arregló en el checkout (C1–C6) y el aviso automático de PayPhone que no llega (C7) | 🟢 |
| `SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md` | Cobro de la segunda cuota del onboarding desde `/admin` (tabla `organization_one_time_charges`, COB-15, mora) y pago con tarjeta (Cajita) de los negocios con sesión, para esa cuota y para las mensualidades; reglas de confirmación y qué no se probó | 🟡 construido en `feat/segunda-cuota`, sin desplegar |

## `help-center/` — Centro de Ayuda, soporte y videos (🟢 vivos)
| Documento | Qué es | Estado |
|---|---|---|
| `README.md` | Índice canónico, reglas de fuente y resumen del alcance | 🟢 |
| `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md` / `.docx` | Plan formal, catálogo de 26 videos (20 originales + 6 añadidos 2026-09-04 para Campañas/Canales/Asistente de Ventas/Catálogo+RAG/Preguntas filtro/Reparto de leads), guiones completos (incl. Video 18 aprobado) y FAQs candidatas — sustituye a la versión MVP | 🟢, pendiente de aprobación editorial |
| `IMPLEMENTACION_TECNICA_CENTRO_AYUDA_SOPORTE.md` | Arquitectura implementada, API, datos, seguridad, despliegue y pruebas | 🟢 |
| `OPERACION_SOPORTE_SLA_Y_CANALES.md` | Runbook: matriz de SLA, pausas/cierre, proceso del grupo de WhatsApp por empresa, escalamiento | 🟢 |
| `OPERACION_APROBACION_PUBLICACION_CONTENIDO.md` | Flujo de revisión, grabación, Loom, QA, publicación y mantenimiento | 🟢 |
| `ESTADO_Y_PENDIENTES_CENTRO_AYUDA.md` | Estado real, pendientes, riesgos y siguiente hito | 🟢 |
| `PRODUCCION_DE_VIDEOS.md` | Pipeline `scripts/video/` que compila un video desde su ficha (narración IA, láminas Brand V2, capturas reales, R2) | 🟢 |

## `ajustes/` — Ajustes + módulo independiente Asistente de Ventas (🟢 vivos)
Diseño canónico del módulo `/ajustes` (shell Cuenta/Notificaciones/Bot). La sección Bot
implementa la Fase 5 pendiente de Onboarding Break: settings editables + regeneración controlada +
versionado/publicación/rollback del prompt.

| Documento | Qué es | Estado |
|---|---|---|
| `README.md` | Índice canónico y reglas clave del módulo | 🟢 |
| `PLAN_MODULO_AJUSTES_SETTINGS_BOT.md` | Diseño completo: secciones, módulos del bot, ciclo de regeneración, modelo de datos, API, integración n8n | 🟢 |
| `ESTADO_Y_PENDIENTES_AJUSTES.md` | Estado real por fase, checklists y siguiente hito | 🟢 |
| `TRATO_DE_TU_O_DE_USTED.md` | El negocio elige si su asistente trata de tú o de usted: el catálogo único, los dos canales de runtime, el reconocimiento de plantillas y el parche de n8n | 🟢 |

## `integraciones/` — El módulo `/integraciones` (🟢 vivo)
Cuatro pestañas. **Canales**: los 6 canales del negocio — WhatsApp, Telegram y Sitio web se conectan solos; Facebook, Instagram y TikTok los conecta Simplia a petición (SL-PMO-013); incluye salud por canal y reconexión. **Correo y Calendario**: Google y/o Microsoft 365 para correos del bot y reuniones. **Meta Ads y CAPI**: publicidad y eventos de conversión, ambos opcionales (SL-PMO-014). **Cobros**: configuración de cobros al lead dentro del chat.

| Documento | Qué es | Estado |
|---|---|---|
| `CANALES_DE_CHATWOOT.md` | Runbook: catálogo de canales, los dos mecanismos de autoservicio (API directa y enlace OAuth a Chatwoot, sin tickets desde v3.0), modelo de salud, reconexión y límites por tier | 🟢 |
| `CORREO_Y_CALENDARIO_MICROSOFT365.md` | Contrato operativo de Google/Microsoft 365: OAuth, proveedores activos, n8n, Graph Mail/Calendar/Teams y riesgos conocidos | 🟢 |
| `META_ADS_Y_CAPI.md` | Manual del módulo: qué es cada uno, la credencial única, Graph v25.0, los permisos 1/3/6, los dos destinos, el panel de prueba, el catálogo de subcódigos de error, el gate de plan y el contrato con n8n (`META_CAPI_GATE`) | 🟢 |
| `fuentes_meta_v9/` | Material de origen de la edición v9 (2026-12-14): los manuales del dueño y los subtítulos de las 5 videoguías. **Fuente, no runbook** | 🟢 |
| `MANDATO_MCP_GOOGLE_WORKSPACE_2027.md` | Evaluación de impacto del mandato MCP de Google Workspace (1-feb-2027): por qué **no deja de funcionar nada** y por qué migrar es hoy imposible (el servidor MCP de Gmail no tiene herramienta de envío, y ambos están en Developer Preview). Incluye las cuotas reales contra nuestro uso, los huecos que Google no documenta, la deuda de cumplimiento vigente y el expediente de que nunca leemos datos de Google. **Caduca: revisar en enero de 2027** | 🟢 |

## `conversaciones/` — Atención al lead desde el dashboard (🟢 vivos)
Panel que permite responder, etiquetar y pausar el bot sin salir de SimpliaLeads, y el estándar fijo de
configuración comercial que lo sostiene.

| Documento | Qué es | Estado |
|---|---|---|
| `PANEL_DE_CONVERSACION.md` | Manual funcional y técnico: responder al lead, cambiar estado, checkbox `agente` (pausa del bot), ventana de 24 h de WhatsApp, gating por plan y arquitectura compartida entre las 3 pestañas | 🟢 |
| `ESTANDAR_EMBUDO_Y_FLUJO_HUMANO.md` | Decisión de convertir embudo/flujo humano/scoring en estándar no editable + post-mortem del bug que dejó esa configuración vacía para todos los negocios | 🟢 |

## `onboarding-cliente/` — Alta de un negocio nuevo después del pago (🟢 vivos)
Qué se le pide al cliente **antes** de su configuración inicial y cómo se conduce la sesión de 120
minutos en la que la llena. Supersede operativamente el §7 "Reunión de alta" de `journey/` (histórico),
que era de 45-60 min y anterior al wizard actual.

| Documento | Código | Qué es | Estado |
|---|---|---|---|
| `KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md` / `.docx` | SL-ONB-001 v1.7 | Entregable al **cliente** y paquete completo: qué preparar bloque por bloque, ramas citas/reuniones, guía de cálculo de ticket/LTV/CAC, los requisitos reales de Meta para WhatsApp/Facebook/Instagram, los checklists de credenciales, qué paso de la plataforma corresponde a cada sección (§0.5) y las guías paso a paso (Anexo B) | 🟢 |
| `GUIA_QUE_NECESITAS_ARRANQUE_SL-ONB-004_v1.0.html` | SL-ONB-004 v1.0 | Entregable al **cliente** y el primero que recibe: qué temas y datos se le van a pedir en su sesión, para que los tenga listos. No se escribe nada en él, solo se marcan temas (8 bloques, 25 temas, cada uno con «qué tienes que tener listo»). Lleva los **cinco videos guía** de las cuentas que hay que crear antes — OpenAI, Google, Microsoft 365/Teams, Meta Ads y Meta CAPI (`guias/v1/*-completo.mp4`) — y deliberadamente ninguno del panel. Publicado en `https://claude.ai/artifact/6Be1UV5oZTufZuQ2dr3iYB` | 🟢 |
| `FORMULARIO_DATOS_ARRANQUE_SL-ONB-003_v3.0.html` | SL-ONB-003 v3.0 | Entregable al **cliente**, versión interactiva del kit SL-ONB-001: **formulario que el negocio llena antes de su sesión** con los mismos datos que pide el wizard (identidad, FAQ, ticket/LTV/CAC, catálogo, árbol de preguntas, sedes, agenda, datos del lead, cuentas). Ramas condicionales reales: citas/reuniones abre sedes u horario semanal, Gmail/Outlook abre los pasos de Google o de Azure, un país distinto de Ecuador abre protección de datos. «Copiar todo» exporta texto legible **más un bloque JSON** pensado para cargar la configuración sin teclearla. No pide ninguna clave, a propósito. Publicado como artifact en `https://claude.ai/artifact/1UV1PAMZfGxQQwuiRu5LYb` (capacidad `downloads`); el HTML de esta carpeta es la fuente de esa publicación | 🟢 |
| `GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md` / `.docx` | SL-ONB-002 v1.2 | **Interno**: gate de entrada, agenda de los 120 minutos, guion de conducción con plan B por bloque, acta que se llena en vivo (preguntas **y respuestas** del cliente) y métricas de mejora continua | 🟢 |
| `public/plantillas/Plantilla_Catalogo_SimpliaLeads.xlsx` | — | **Solo productos y servicios**: es el archivo que el negocio sube en ese paso del wizard. Vive en `public/` porque la app lo ofrece como descarga desde el editor de catálogo | 🟢 |
| `guias-simples-integraciones/` (9 `.html` + índice) | — | **Cliente**: una página simple por integración (Meta Ads, Meta CAPI, Gmail, Outlook, WhatsApp, Telegram, Facebook, Instagram, TikTok) — qué es, para qué sirve, checklist y pasos, en lenguaje llano, mismo tono que el deck comercial de referencia. Fuente de las guías «Ver guía paso a paso» de la app | 🟢 |
| `REDISENO_ONBOARDING_UI_UX.md` | 1.1 | **Equipo**: rediseño UI/UX del onboarding, **en producción desde el 2026-10-15** (3 partes, `?paso=`, borradores locales, calculadora, vistas simuladas, «¿Te ayudo?» sin LLM), las 9 guías de integraciones dentro de la app servidas desde R2 (`guias/v1/`) y los 25 clips por pantalla grabados con dos negocios ficticios que se conservan (`scripts/onboarding-demo/`) | 🟢 |
| `PREGUNTAS_Y_DATOS_POR_RUTA.md` | 1.0 | **Equipo**: «Qué preguntar antes» y «Datos que pedirá» como un solo flujo (2026-10-26): orden nuevo del embudo, datos generales + datos por ruta (`condition_exit_refs`), «Crear nueva pregunta» con pila de edición, archivo al desactivar, cambios de runtime y lo descartado. En producción desde el 2026-10-26 | 🟢 |
| `SCRAPER_CAMPOS_Y_LECTORES.md` | 1.0 | **Equipo**: qué extrae el scraper del onboarding (100 campos, documentos, `metadata`, `rawContent`), quién lee cada uno, cómo se ofrecen las sedes encontradas al marcar una respuesta como sede y qué queda por decidir (2026-12-21) | 🟢 |
- [Cierre por plan, agendamiento sin correo y datos en un solo mensaje](onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md)
| `Future_1_Meta_Campaigns_Insights_Guia.md` / `.docx`, `Future_2_Meta_CAPI_Email_Events_Guia.md` / `.docx`, `Guia_Chatwoot_Cloud_Integraciones_RedesSociales_General.md` / `.docx` | — | **Interno**: validaciones técnicas (Postman/Chatwoot Cloud) que son la fuente de las guías simples de Meta Ads, Meta CAPI y los 4 canales sociales | 🟢 |

Los `.md` son la fuente: los `.docx` se regeneran con `scripts/docs_generation/generate_onboarding_cliente_docs.py`
y el `.xlsx` con `scripts/docs_generation/build_catalog_template_xlsx.py`. Ver el `README.md` de la carpeta.

## `onboarding-break/` — Docs fuente del módulo Onboarding Break (📄 referencia)
Especificación y roadmap originales (jun-2026) del onboarding con IA, implementado como la feature
`onboarding-bre`. El `README.md` de la carpeta trae el mapa doc→realidad (qué se implementó, con qué
variaciones, y que la Fase 5 "Settings" es el módulo Ajustes). Los `.docx` son el master visual
(los `.md` convertidos no incluyen imágenes).

| Documento | Qué es | Estado |
|---|---|---|
| `Documento_Onboarding_Break_SimpliaLeads.md` / `.docx` | Spec funcional/técnica/operativa v2.0 del módulo | 📄 (implementado con variaciones) |
| `Roadmap_Onboarding_Break_SimpliaLeads.md` / `.docx` | Roadmap de implementación por días/fases | 📄 (ejecutado con variaciones; Fase 5 → `ajustes/`) |

## `cobros/` — Cobros: el cliente final le paga al negocio (🟢 en construcción, Fase 1 en producción desde 2026-09-09)
El lead paga al negocio dentro de la conversación. **No confundir con `billing/`**, que es lo que el
negocio le paga a Simplia: son dos direcciones opuestas del dinero, y por eso las tablas
llevan prefijo `lead_payment_*` frente a `payment_*`.

| Documento | Qué es | Estado |
|---|---|---|
| `README.md` | Índice de la carpeta, los 4 hallazgos que condicionan cualquier decisión, y los 5 puntos que hay que resolver **fuera** del código (consulta legal, revisión de Meta, validación con clientes) | 🟡 |
| `CONTRATO_API_NEGOCIO_PRODUCTOS.md` | **Entregable a clientes**, autocontenido: el contrato HTTP que un negocio debe implementar para vender con garantía de stock (catálogo + reservar/confirmar/liberar), con lista de verificación | 🟡 |

El análisis completo vive en `business/` (SL-PMO-016/017/018). Los `.docx` se regeneran con
`python scripts/docs_generation/generate_sl_pmo_cobros_docx.py`; el Markdown es la fuente canónica.

## `qualification/` — Asistente de ventas: motor de calificación y comportamiento del bot (🟢 vivo)
| Documento | Qué es | Estado |
|---|---|---|
| `MANUAL_DEL_ASISTENTE_DE_VENTAS.md` | **Referencia vigente de cómo actúa hoy el asistente**, de punta a punta y para todos los negocios: qué resuelve el código y qué el modelo, la bienvenida (solo para aperturas sin tema), los datos iniciales, las preguntas filtro, el catálogo (lista con nombre + precio y la ficha de cada producto), la agenda (horarios libres calculados en código), qué pasa tras agendar y al cancelar, la derivación, las etiquetas, la identidad, los emojis, el estado por negocio, cómo se prueba y dónde está cada pieza | 🟢 |
| `PREGUNTAS_FILTRO_EN_ACCION.html` | Página para abrir en el navegador: un negocio de ejemplo (Seguros Andina), su árbol y 27 conversaciones mensaje por mensaje sacadas del simulador, con lo que pasa por dentro. Muestra cuándo el asistente va directo a la rama y cuándo pregunta por ambigüedad (2026-12-10) | 🟢 |
| `MAPA_DE_LA_CONVERSACION.md` | **Qué hace el asistente con cada tipo de mensaje en cada etapa**, cuándo descarta, cuándo deriva, qué recibe el cliente si algo falla o está cerrado y cómo corrige errores de escritura. Lo comprueba `tests/conversation/matrix.test.mjs`: una combinación sin decisión falla | 🟢 |
| `RESUMEN_CAMBIOS_PRODESEG_PLAN6_PLAN7_2026-11-19.md` | **Registro fechado de qué se cambió** tras la segunda prueba de Jorge (PRODESEG): correcciones, las opciones por negocio y cómo quedaron (sinónimos, datos en varios mensajes, contacto sin agendar, datos por salida al equipo, «Cómo conversa el asistente» en el onboarding), migraciones, versiones desplegadas, configuración de PRODESEG (v6, horario 18:00–09:00, espera 10 s) y pruebas | 🟢 |
| `CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md` | Historial y evidencia de los cambios del 13-14 oct: causas, correcciones y resultados de la QA en vivo, con la lista de conversaciones de prueba que quedaron en Chatwoot | 🟢 |
| `ROLLOUT.md` | Activación y reversión del motor por negocio (`qualification_runtime_rollouts`) | 🟢 |
| `COMPARATIVA_MODELOS_2026-11-04.md` | `gpt-4.1-mini` contra `gpt-6-luna`, con el prompt y el árbol real de PRODESEG: aciertos, latencia, costo y decisión. |
| `COMPARATIVA_MODELOS_2026-10-14.md` · `COMPARATIVA_CLASIFICADOR_2026-10-14.md` | Comparativa real de `gpt-4.1-mini`, `gpt-4.1-nano`, `gpt-5.4-nano` y `gpt-5.4-mini` sobre el prompt de Prodeseg Test (por qué se mantiene `gpt-4.1-mini`) | 🟢 |
| `COMPORTAMIENTO_Y_CAMBIOS_2026-10-12.md` | Diseño del recorrido comercial al 12 oct (historial; manda el manual) | 📄 |

## `catalogo/` — Catálogo de productos/servicios con RAG y preguntas filtro (🟢 vivo)

- `CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md` — los dos pasos nuevos del onboarding y sus
  módulos en Ajustes. Explica el reparto prompt/RAG (índice corto en el prompt,
  detalle por búsqueda vectorial), **por qué NO hay índice vectorial** aunque
  pgvector esté instalado, el árbol condicional de preguntas filtro y el contrato
  con n8n (§21 RAG, §22 captura de producto). Desde el 2026-10-14 las fichas escritas
  a mano también se indexan en el RAG (antes nunca), «¿qué venden?» responde con la lista
  completa (nombre + precio) armada en código y una pregunta por un producto recibe su ficha completa.

## `campaigns/` — Módulo Campañas: seguimiento automático y campañas puntuales (🟢 vivo)
Recupera al lead que dejó de responder: dos recordatorios configurables y traspaso a seguimiento
humano. Es el submódulo «Campañas Activas de Seguimiento» de la spec de `outbound/`, ya construido.

| Documento | Qué es | Estado |
|---|---|---|
| `CAMPANAS_DE_SEGUIMIENTO.md` | Manual completo: por qué la lógica vive en Postgres y no en n8n (escala a 500 clientes), modelo de datos, los 3 candados del plan gratuito, el workflow de n8n, el manejador de errores común y su runbook de diagnóstico | 🟢 |
| `CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md` | Campañas puntuales: ventana abierta (‑24 h) por Chatwoot con contador en vivo, plantillas de WhatsApp (+24 h) por Graph API, importación de Excel, envío por tandas en `campaign-dispatch-worker` (no n8n), insights de respuesta, planes y runbook | 🟢 en producción (2026-11-09), pendiente de QA en vivo |
| `CAMPANAS_POR_CORREO.md` | Campañas por correo desde el Gmail o Microsoft 365 del propio negocio (decisión del dueño 2026-11-20: sin SES y por qué), límites y costo por proveedor con fuentes, cupo diario con calentamiento, plantillas por bloques con vista previa, audiencia del dashboard o Excel con consentimiento declarado, baja en un clic, pausa automática si la conexión falla, runbook y hallazgos | 🟢 en producción (2026-11-23), pendiente de QA en vivo |
| `COSTOS_Y_TARIFAS_WHATSAPP.md` | Costos de WhatsApp: cómo cobra Meta (por país del destinatario y categoría; servicio cobrado desde 2026-10-01), tarifas por país editables en `/admin` → Finanzas, instantánea de precio por envío, estimación en el editor y pestaña `/campanas?tab=costos`. Evidencia: `evidencia_tarifas_meta_2026-11-09/` (hoja oficial de Meta) | 🟢 construido (2026-11-09) |
| `MARKETING_INTERNO_SIMPLIALEADS.md` | **Módulo distinto** (Fase E del RBAC interno): marketing de SIMPLIA hacia sus propios prospectos/clientes — no confundir con el de arriba, que es del negocio cliente hacia sus leads | 🟢 |
| `GUIA_MARKETING_SIMPLIALEADS_v1.0.md` / `.docx` | Guía de uso "de cero" del módulo anterior, en lenguaje llano: orden de configuración, cómo importar contactos, cómo se personaliza un correo, remitentes, aprobación de envíos masivos y dónde va el código del autenticador | 🟢 |

## `outbound/` — Módulo Outbound / Campañas puntuales (🟢 spec viva, parcialmente implementada)
| Documento | Qué es | Estado |
|---|---|---|
| `Documentacion_Modulo_Outbound_SimpliaLeads_v2.md` / `.docx` | Spec v0.2 auditada: campañas puntuales + campañas activas de seguimiento (Email/WhatsApp), auditoría end-to-end, modelo de datos, roadmap 5 fases | 🟢 (las **activas de seguimiento** ya están construidas → `campaigns/`; las **puntuales por WhatsApp** también → `campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`; las **puntuales por correo** también → `campaigns/CAMPANAS_POR_CORREO.md`) |

## `architecture/` — Arquitectura y decisiones técnicas
| Documento | Qué es | Estado |
|---|---|---|
| `Arquitectura_Dashboard.md` | Arquitectura del dashboard | 📄 |
| `Arquitectura_Final_Dashboard_SimpliaLeads.docx` | Arquitectura final del dashboard | 📄 |
| `Manual_Arquitectura_Contrato.md` | **Contrato de arquitectura (v3.0, 2026-12-27):** las capas de `src/` y qué puede importar cada una, la regla del cliente de Supabase y el tope de 1 000 líneas, todo vigilado por `tests/features/architectureBoundaries.test.mjs`. Patrones con ejemplos del código y por qué se eligió cada cosa | 🟢 ley |
| `REVISION_ARQUITECTURA_2026-12-27.md` | Revisión con números de antes y después (109 → 71 dependencias que rompían una capa), qué se movió y por qué, lo que queda por grupos y los hallazgos negativos (lecturas sin paginar, imports `@/` que rompen `jiti`) | 🟢 evidencia |
| `ACTUALIZACION_DE_LA_APP_EN_EL_NAVEGADOR.md` | Una pestaña abierta se entera de una publicación nueva: pregunta por el HTML (solo a la vista, sin Supabase), avisa «Hay una versión nueva» y se recarga sola al cambiar de pantalla. Cómo sirve Cloudflare el HTML (medido) y lo que se descartó (service worker, recarga inmediata) | 🟢 en pruebas |
| `PAGINACION_DE_LISTAS.md` | Regla global: ninguna lista que crece se pinta completa — 20 filas por página con `buildWindowedListState` + `TablePaginationControls`. Qué NO se pagina (resúmenes «top N», gráficas, exportaciones), dónde está aplicada y el pendiente de paginar contra el servidor | 🟢 |
| `Decision_Estrategica_Arquitectura_SaaS_SimpliaLeads.md` / `.docx` | Decisión estratégica de arquitectura SaaS | 📄 (implementado — ver `PROJECT_STATUS.md`) |
| `Decision_Arquitectura_SaaS_Multiempresa_SimpliaLeads.md` | Decisión de multi-tenancy | 📄 (implementado) |
| `Plan_Implementacion_SaaS_Multiempresa_SimpliaLeads.md` / `.docx` | Plan de implementación multi-empresa | 📄 (implementado) |
| `Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md` | Qué IA usa cada superficie, con qué clave y quién la paga (las 3 claves de OpenAI); runbooks de rotación y de cambio de modelo | 🟢 |
| `Decision_Tecnica_Google_Cloud_Run_Onboarding_BRE.docx` | Decisión de desplegar el worker BRE en Cloud Run | 📄 (implementado) |
| `Informe_Comparativo_Chatwoot_Cloud_vs_Railway.docx` | Comparativo Chatwoot Cloud vs self-hosted | 📄 |
| `Historical_Trends_Developer_Report (1).docx` | Reporte de tendencias históricas (dev) | 📄 |
| `Decision_Tecnica_Docker_Microservicios_2026-08-28.md` | Por qué NO se recomienda migrar a microservicios ahora; **corregido 2026-09-01**: n8n ya corre en modo cola (Primary+Worker+Redis+Postgres), no es la instancia única que se asumía — ver `CAPACIDAD_Y_RESILIENCIA_N8N.md` para el análisis completo | 🟢 |
| `ESCALABILIDAD_Y_CAPACIDAD.md` | Plan para que la app aguante 1.000+ sesiones sin caerse (tras el incidente del 2026-12-01): por qué hoy la carga crece con las pestañas, prioridades 0/1/2 (Supabase Pro, alertas de disponibilidad, límite de ritmo, leer de Supabase y no de Chatwoot, entorno y pruebas de carga, KPI en SQL) y reglas para todo código nuevo | 🟡 plan |
| `CAPACIDAD_Y_RESILIENCIA_N8N.md` | Cuántos negocios/mensajes simultáneos soporta n8n (medido, no estimado), qué pasa si n8n falla y runbook de recuperación, proyección a 100 negocios, costos reales, y si conviene un n8n separado para un segundo producto (Simplia Collect) | 🟢 |
| `Decision_Tecnica_Observabilidad_OpenTelemetry_2026-08-28.md` | Grafana Cloud (plan gratuito) EJECUTADO: OTLP directo desde el Worker (vacío por ser solo-assets, hallazgo negativo documentado) y Grafana Faro en el navegador (errores de React, Core Web Vitals, sesiones — verificado con tráfico real); backend sigue limitado porque Supabase Edge Functions no tiene soporte OTel nativo confirmado todavía. Manual de uso del día a día: `observabilidad/MANUAL_GRAFANA_SIMPLIALEADS_v1.0.md` | 🟢 |
| `Decision_Tecnica_Vultr_Coolify_para_Onboarding_BRE_Worker_2026-09-16.md` | ¿Mover `onboarding-bre-worker` (hoy Cloud Run Job) al VPS Vultr+Coolify que ya se paga, en modo `loop`, para eliminar el arranque en frío? Análisis de capacidad real (Chatwoot 4GB mín./instancia, n8n ~4GB producción/instancia — datos oficiales, no estimados) contra los 4GB actuales del VPS y los 4 n8n + 2 Chatwoot planeados ahí: el plan actual no alcanza, hace falta redimensionar primero. Comparativo de costo real (Vultr vs Railway vs SaaS gestionado) — sí sale rentable, redimensionado con margen. **DIFERIDO, no implementado.** | 🟡 (diferido) |

## `observabilidad/` — Manual de uso de Grafana (🟢 vivo)
| Documento | Qué es | Estado |
|---|---|---|
| `MANUAL_GRAFANA_SIMPLIALEADS_v1.0.md` (+ `.docx`) | Para qué sirve Grafana, dónde entrar, qué muestra cada pantalla (Frontend Observability, Explore → Loki/Tempo) y qué NO cubre (backend, n8n, proveedores) — con 5 capturas reales (login, lista de apps, Overview con métricas reales, Sessions, Explore→Loki); solo falta Tempo, sin datos al momento de capturar | 🟢 |

## `manuals/` — Manuales de usuario / admin / operación (🟢, revisar contra la app)
| Documento | Qué es | Estado |
|---|---|---|
| `Manual_Usuario_SimpliaLeads_ISO10013.docx` / `.pdf` | Manual de usuario (ISO 10013) | 🟢 |
| `Manual_Admin_SimpliaLeads_ISO10013.docx` / `.pdf` | Manual del administrador (ISO 10013) | 🟢 |
| `Manual_Operacion_Dashboard.md` / `.pdf` | Manual de operación del dashboard | 🟢 |

## `onboarding-chatbot/` — Onboarding, flujo conversacional y chatbot (📄 referencia)
| Documento | Qué es | Estado |
|---|---|---|
| `Onboarding_Tecnico_Simplia_Chatbot_ISO9001.docx` / `.pdf` | Onboarding técnico del chatbot (ISO 9001) | 📄 |
| `Onboarding_Funcional_Simplia_Chatbot_ISO9001_CORREGIDO.docx` | Onboarding funcional del chatbot (versión corregida) | 📄 |
| `Construccion_Adaptacion_Flujo_Conversacional_n8n_Chatwoot_ISO10013.docx` | Construcción/adaptación del flujo n8n + Chatwoot | 📄 |
| `Sistema_Flujo_Conversacional_Simplia_Chatbot_ISO10013.docx` / `.pdf` | Sistema de flujo conversacional (inicio a fin) | 📄 |
| `Plantillas_Uso_Chatbot_ISO10013.docx` | Plantillas de uso del chatbot | 📄 |
| `Feature Implementación- Registro Manual de Prospectos.docx` | Feature: registro manual de prospectos | 📄 |

## `guides/` — Guías de operación comercial (📄 referencia)
`Guia_Simplia_Categorizacion_Leads.docx`, `Guia_Simplia_Datos_A_Recoger.docx`,
`Guia_Simplia_Followup_Plantillas.docx`, `Guia_Simplia_Plantillas_Conversacion.docx`,
`Lead_Qualification_SimpliaLeads (1).docx`, `Score Simplia leads.docx` / `.pdf` / `.xlsx`. — 📄

## `journey/` — Customer Journey y módulos de implementación (📄 histórico)
Docs de planificación del MVP (customer journey por módulo + guías de implementación). Contexto histórico; el estado real vive en `PROJECT_STATUS.md`. Incluye: `SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md`, `Manual_Operativo_SimpliaLeads_MVP_RACI.md`, `SimpliaLeads_Costos_Estimados_Tecnicos_Final.md`, y los `SimpliaLeads_Customer_Journey_*` / `SimpliaLeads_Implementacion_*_MVP.md`. — 📄

## `reference/` — Referencia y plantillas
| Documento | Qué es | Estado |
|---|---|---|
| `Norma-ISO-10013.pdf` | Norma ISO 10013 (referencia externa) | 📄 |
| `plantilla_iso_9001_proceso.docx` | Plantilla de proceso ISO 9001 | 📄 |
| `Implementacion_Supabase_SimpliaLeads_ISO10013_v1_2.md` | Plantilla de replicación Supabase | ⚠️ **DESACTUALIZADO** — no usar como fuente del esquema; causó un bug real (`onConflict`). Ver `PROJECT_STATUS.md §15`. |
| `supabase_replicacion_..._20260528.sql` | Snapshot SQL de replicación (histórico) | 📄 |
| `documentos.docx`, `edge funtions y .md` | Notas sueltas antiguas | 📄 |

## `assets/` — imágenes incrustadas en los `.docx` (no editar directamente).
## `superpowers/` — artefactos internos de tooling (no versionados en git).
