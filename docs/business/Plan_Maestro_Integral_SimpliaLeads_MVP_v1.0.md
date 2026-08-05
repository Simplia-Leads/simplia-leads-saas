# PLAN MAESTRO INTEGRAL DE PRIORIZACIÓN, ESTADO Y EJECUCIÓN

## SimpliaLeads MVP

**Código:** SL-PMO-001  
**Versión:** 1.7
**Fecha de emisión:** 2026-07-09 (v1.0) · **Actualizado:** 2026-08-05 (v1.7)
**Estado:** Para revisión interna  
**Clasificación:** Confidencial - Uso interno Simplia  
**Propietario:** Producto y Operaciones SimpliaLeads  
**Aprobador:** Dirección Simplia  
**Fuente oficial:** versión Markdown de este documento  

> Documento alineado con ISO 9001:2015, ISO 10013:2021, ISO 10006:2017 y principios de dirección de proyectos de PMI/PMBOK. Esta alineación no constituye certificación.

\pagebreak

# PARTE I - GOBIERNO DOCUMENTAL

## 1. Ficha de control

| Campo | Valor |
| --- | --- |
| Identificador | SL-PMO-001 |
| Título | Plan Maestro Integral de Priorización, Estado y Ejecución de SimpliaLeads MVP |
| Versión | 1.7 |
| Estado | Para revisión interna |
| Propietario | Producto y Operaciones |
| Aprobador | Dirección Simplia |
| Revisores | Desarrollo, Operaciones, Implementación, Soporte, Finanzas y Account Management |
| Clasificación | Confidencial - Uso interno |
| Revisión ordinaria | Mensual |
| Revisión extraordinaria | Cambio de pricing, arquitectura, alcance, riesgos críticos o modelo comercial |
| Formatos controlados | Plan_Maestro_Integral_SimpliaLeads_MVP_v1.0.md y Plan_Maestro_Integral_SimpliaLeads_MVP_v1.0.docx |
| Regla de fuente | Markdown canónico; Word derivado sin edición manual posterior |

## 2. Historial de versiones

| Versión | Fecha | Estado | Descripción | Autor/propietario | Aprobación |
| --- | --- | --- | --- | --- | --- |
| 1.0 | 2026-07-09 | Para revisión | Emisión inicial consolidada desde 13 documentos, repositorio y producción. | Producto y Operaciones | Pendiente Dirección |
| 1.1 | 2026-07-14 | Para revisión | Reconciliación con la realidad: **INI-01 pasó de “No implementado” a “Implementado (gate + checkout público + revisión admin); pendiente PayPhone recurrente y SRI”**. PayPhone quedó elegido e integrado para el pago inicial online (Botón por redirección + Confirm, Notificación Externa aprobada). Actualiza §7, §19, §26, INI-01, §30 (CON-11/CON-14) y el roadmap (Sprints 1–2 entregados). Detalle de pagos en SL-PMO-002 v1.1 §30. | Producto y Operaciones | Pendiente Dirección |
| 1.2 | 2026-07-17 | Para revisión | Hallazgos de las pruebas end-to-end de PayPhone: (a) el **pago inicial online quedó BLOQUEADO en producción** — el Botón/Prepare responde 500 desde la IP de nube del backend (AWS, EE.UU.) y funciona desde Ecuador → geo-restricción de PayPhone, escalada a su soporte; **transferencia bancaria sigue siendo el método vigente**; (b) PayPhone **rechazó la tokenización** → el cobro recurrente pasa a **link mensual asistido**. Matiza CON-11. Detalle completo y evidencia en **SL-PMO-002 v1.2 §30.2/§30.3/§30.6**. | Producto y Operaciones | Pendiente Dirección |
| 1.3 | 2026-07-22 | Para revisión | INI-03 avanzó a **infraestructura implementada en repositorio, publicación pendiente de contenido aprobado**: shell con sidebar sin Onboarding, `/ayuda`, 20 videos y FAQs en borrador, publicación administrable, eventos, canales, tickets y Soporte en `/admin`. Facturación cliente queda activa para datos fiscales, periodos y comprobantes; se excluyen cambio de plan y cancelación. | Producto y Operaciones | Pendiente Dirección |
| 1.4 | 2026-07-23 | Para revisión | INI-03 pasó a **infraestructura desplegada y soporte operativo**. `/ayuda` tiene tres pestañas cliente: Videos guía, Preguntas FAQ y Soporte. Videos/FAQ muestran mockups mientras el interruptor permanece apagado. Soporte es email-only en esta fase: crea ticket SUP y notifica por Resend a un destino interno administrable sin exponer correo ni estrategia de canal en la UI. WhatsApp queda archivado. Se crea el paquete canónico `docs/help-center/` y se actualiza el plan audiovisual v2.0; publicación sigue pendiente de aprobación, 12 Loom y FAQs. | Producto y Operaciones | Pendiente Dirección |
| 1.5 | 2026-07-23 | Para revisión | Se formalizan tres módulos de producto en el roadmap: **Ajustes** (INI-09, en construcción: shell Cuenta/Preferencias/Notificaciones/Bot; la sección Bot cierra la Fase 5 de Onboarding Break — settings editables con regeneración controlada, versionado, publicación y rollback del prompt), **Campañas/Outbound** (INI-10, futuro; spec auditada) e **Integraciones de canales** (INI-11, futuro). Los docs fuente externos se centralizan en `docs/onboarding-break/` y `docs/outbound/`; el diseño canónico de Ajustes queda en `docs/ajustes/`. El sidebar incorpora `Campañas` e `Integraciones` como `Próximamente` (solo admins). Ver §3.3. | Producto y Operaciones | Pendiente Dirección |
| 1.6 | 2026-07-24 | Para revisión | Corrige v1.5: la sección **"Preferencias"** de Ajustes (config. del embudo comercial, reusando `TagConfigDialog` del Dashboard) se construyó y luego se **retiró deliberadamente** — esa configuración no debe vivir en Ajustes y sigue existiendo solo en el toolbar del Dashboard. Módulo Ajustes queda en **3 secciones**: Cuenta, Notificaciones y Bot. Se ampliaron los alcances de la sección Bot con dos reglas runtime (no pasan por el ciclo de publicación del prompt): **kill switch** (`bre.projects.bot_enabled`) para apagar el asistente por completo, y **horario de atención** (`bre.service_hours`, por día lunes-viernes/sábado/domingo) — ambas evaluadas por el nodo `activation schedule` que ya existía (pero deshabilitado) en los workflows de n8n. Detalle en `docs/ajustes/`. | Producto y Operaciones | Pendiente Dirección |
| 1.7 | 2026-08-05 | Para revisión | Reorganiza la navegación sin cambios de backend: sidebar cliente `Dashboard / Ayuda / Ajustes / Asistente de Ventas / Integraciones / Campañas`; Ajustes agrupa Cuenta, Notificaciones, Elegir plan, Facturación y Equipo mediante subrutas y gating por estado/tier. El antiguo `Ajustes → Bot` pasa a `/asistente-de-ventas` y a `src/features/sales-assistant/`, conservando contratos técnicos. El portal interno queda en Empresas/Finanzas/Soporte/Operación; Empresas agrupa Suscripciones/Activaciones/Facturas y Finanzas Planes/Métricas. | Producto y Operaciones | Pendiente Dirección |

## 3. Reglas de control documental

> Las descripciones cronológicas anteriores a v1.7 que mencionan rutas planas (`/facturacion`, `/team`, `/activar-plan`), `Ajustes → Bot` o seis tabs superiores del portal representan el estado de su fecha. La navegación vigente es la registrada en v1.7; las rutas antiguas se conservan únicamente como redirects compatibles.
- La versión Markdown es la única fuente editable y debe conservar el mismo código y versión que el Word.
- Toda modificación debe registrar motivo, responsable, fecha, secciones afectadas y evidencia.
- Una versión sustituida se marca obsoleta y se conserva solo para trazabilidad.
- Las decisiones de pricing, seguridad, aislamiento, facturación o alcance requieren aprobación de Dirección y validación técnica/financiera.
- Los enlaces a código y migraciones representan evidencia, no sustituyen pruebas de comportamiento.
- El documento se revisa al cierre de cada sprint y se republica cuando una brecha cambia de estado.

### 3.1 Actualización operativa v1.3: Ayuda, soporte y Facturación

- El sidebar autenticado queda compuesto por `Dashboard`, `Ayuda`, `Facturación`, `Equipo` y `Ajustes` deshabilitado como `Próximamente`. `Onboarding` no es un ítem de navegación; `ProtectedRoute` lo abre automáticamente solo mientras esté pendiente.
- El Centro de Ayuda y Soporte ya están implementados en el repositorio, pero su interruptor público inicia apagado. Los 20 videos y las FAQs se crean como `draft`; el cliente recibe únicamente filas `published` compatibles con su rol.
- La publicación exige como mínimo 12 videos aprobados con URL de Loom y una FAQ publicada. Los guiones siguen sujetos a aprobación de Dirección antes de grabación/publicación.
- Facturación cliente permite modificar RUC, razón social, dirección, teléfono y correo, revisar periodos y enviar comprobantes. Los cambios fiscales se auditan y aplican a documentos futuros. No incluye cambio de plan, downgrade, cancelación ni cambio de método de cobro.
- Soporte interno incorpora tickets `SUP-000001`, prioridades P0-P3, SLA visual en horario laboral de Ecuador, responsables, historial, adjuntos privados, canales por organización y cierre clasificable como FAQ, video, bug o mejora.
- Esta actualización sustituyó, para INI-03 y el alcance cliente de Facturación, cualquier diagnóstico base `No implementado` de v1.0-v1.2.

### 3.2 Actualización operativa v1.4: despliegue y canal de soporte

- La infraestructura de INI-03 está desplegada. Se aplicaron las migraciones `20260722120000_help_center_support.sql` y `20260723120000_help_center_email_support.sql`; `support-api` versión 2 está activo y el preflight CORS quedó corregido.
- `/ayuda` se presenta al cliente mediante tres pestañas: `Videos guía`, `Preguntas FAQ` y `Soporte`. Con el interruptor apagado, las dos primeras muestran mockups `Próximamente`; Soporte permanece funcional.
- El formulario crea primero un ticket `SUP`, actividad e evento saneado; después intenta enviar la notificación por Resend. Un fallo de correo no elimina el ticket.
- El canal vigente es email administrable. El destinatario interno actual es `justin.gomezcoello@simpliaconsulting.com`; la UI cliente no muestra correo, responsable, temporalidad, estados editoriales, decisiones de MVP ni escalamiento interno. Los canales WhatsApp están archivados.
- El contenido permanece sin publicar: 20 videos y 17 FAQs en `draft`, interruptor global apagado. La activación exige 12 videos `published` con URL válida de Loom y al menos una FAQ publicada.
- El plan formal, guiones, implementación técnica, operación y estado se controlan en `docs/help-center/`. El Word y el Markdown del plan se generan desde una sola fuente.
- Esta sección sustituye cualquier referencia posterior que describa Ayuda/Soporte como no implementados, pendientes de despliegue o basados en WhatsApp. Las referencias históricas se conservan solo para trazabilidad.

### 3.3 Actualización operativa v1.5: módulos Ajustes, Campañas e Integraciones

- **Ajustes (INI-09, en construcción)**: se habilita el ítem del sidebar como página real `/ajustes` con tres secciones — Cuenta (todos los roles), Notificaciones y Bot (solo perfiles administrativos). Una sección "Preferencias" (config. del embudo) se evaluó y se retiró — ver §3.4. La sección Bot implementa la **Fase 5 pendiente de Onboarding Break** ("Settings y regeneración controlada"): edición por módulos de todo lo que afecta el prompt del bot (comportamiento, FAQs, plantillas, filtros, datos del lead, ubicaciones/horarios, agenda y restricciones), con regeneración controlada, nueva versión por cambio, publicación por el negocio y rollback, todo auditado. El **objetivo operativo (citas ↔ reuniones) es inmutable** y solo se muestra. La sección Bot se habilita únicamente tras la activación de Chatwoot. Diseño canónico y estado: `docs/ajustes/`.
- **Campañas / Outbound (INI-10, futuro)**: campañas salientes puntuales y campañas activas de seguimiento por Email y WhatsApp, con auditoría end-to-end. Entra al sidebar como `Campañas` deshabilitado `Próximamente` (solo admins). Especificación auditada v0.2: `docs/outbound/`.
- **Integraciones (INI-11, futuro)**: conexión autoservicio de canales del negocio — WhatsApp, Instagram, TikTok, Facebook, Telegram y página web. Entra al sidebar como `Integraciones` deshabilitado `Próximamente` (solo admins). Depende de decisiones de alcance aún no tomadas; las credenciales de canal que Outbound necesita (WABA, tokens, proveedor de email) vivirán aquí.
- Los documentos fuente de estos módulos dejaron la carpeta externa de PMO y quedaron centralizados y versionados en el repositorio: `docs/onboarding-break/` (spec + roadmap de Onboarding Break, con mapa doc→realidad), `docs/outbound/` (spec Outbound) y `docs/ajustes/` (diseño canónico del módulo Ajustes).
- Registro técnico complementario: el ciclo `candidate → published → archived` de `bre.prompt_versions` nunca se activó (todas las versiones quedan `candidate` y el bot consume la última). El módulo Ajustes cierra ese gap con publicación real, backfill y ajuste de la query de n8n.

### 3.4 Actualización operativa v1.6: retiro de Preferencias + disponibilidad del bot

- **Preferencias retirada**: la sección "Preferencias" de Ajustes (§3.3) se había construido reutilizando la configuración del embudo comercial del Dashboard (`TagConfigDialog`). Se decidió que esa configuración no debe vivir en Ajustes; se eliminó el componente y la sección. Ajustes queda en **3 secciones**: Cuenta, Notificaciones y Bot.
- **Disponibilidad del bot (ampliación de la sección Bot)**: se agregaron dos reglas adicionales, deliberadamente **runtime** — las evalúa n8n en cada mensaje, nunca el modelo, por lo que no generan una nueva versión de prompt ni pasan por publicación/rollback:
  - **Kill switch** (`bre.projects.bot_enabled`): apaga el asistente por completo hasta reactivarlo, con confirmación explícita.
  - **Horario de atención** (`bre.service_hours`): rangos configurables de lunes a viernes, sábado y domingo con su propia zona horaria; fuera de rango el bot no responde. Si un negocio no configura nada, no se aplica ninguna restricción (preserva el comportamiento actual).
- Ambas reglas se apoyan en un mecanismo (`activation schedule` → `Does it meet the schedule?`) que **ya existía** en los dos workflows de n8n (citas y reuniones) pero estaba deshabilitado con una regla hardcodeada; se reemplazó por la lectura configurable, sin tocar el nodo `IF` que decide si el flujo continúa. Cambio manual documentado en `N8N_WORKFLOW.md` §9.
- Migraciones `20260724120000_bot_kill_switch_and_service_hours.sql` aplicadas y `onboarding-bre-api` desplegada.

## 4. Lista de distribución y uso
| Audiencia | Uso | Responsabilidad |
| --- | --- | --- |
| Dirección | Prioridad, inversión, riesgos, gates y aprobación | Resolver decisiones y aceptar cambios de alcance |
| Producto | Requisitos, journey, backlog y aceptación | Mantener trazabilidad y Definition of Done |
| Desarrollo | Arquitectura, datos, interfaces, seguridad y pruebas | Implementar sin reinterpretar reglas |
| Operaciones/Implementación | Altas, checklist, estados y ejecución diaria | Generar evidencia operativa |
| Soporte | Tickets, SLA y conocimiento | Cerrar el loop de aprendizaje |
| Finanzas | Pagos, billing, costos y rentabilidad | Validar reglas y cifras |
| Account Management | Adopción, valor, renovación y churn | Mantener health y acciones |

\pagebreak

# PARTE II - RESUMEN EJECUTIVO

## 5. Propósito

Este documento es el sistema rector para decidir, ordenar y ejecutar los journeys del MVP. No reemplaza los 13 documentos fuente: los normaliza, elimina duplicaciones, identifica contradicciones y conecta cada requisito con evidencia y trabajo ejecutable.

## 6. Diagnóstico ejecutivo

SimpliaLeads dispone de una base técnica significativa: SPA React/TypeScript, multi-tenancy, RBAC, onboarding BRE, activación manual desde `/admin`, dashboard operativo, metering de SQLs y WhatsApp, snapshots de período y portal interno básico. El pipeline de pruebas y build pasa en el estado revisado.

Sin embargo, el producto todavía debe tratarse como **piloto técnico previo al primer cliente pago demostrado**. Producción presenta una organización, una suscripción marcada activa, un proyecto BRE y una cuenta Chatwoot conectada, pero cero conversaciones, cero mensajes, cero SQLs medidos y cero períodos cerrados. Además, el registro actual provisiona la suscripción como activa sin prueba de pago inicial.

La brecha principal no es el dashboard. Es el cierre comercial y operativo: pago inicial, aceptación legal, alta controlada, aprendizaje, ticketing, facturación visible, renovación y rentabilidad.

## 7. Orden recomendado
| Orden | Iniciativa | Estado | Prioridad | Razón |
| --- | --- | --- | --- | --- |
| 1 | INI-01 Términos, pago inicial y gate de acceso | **Implementado (v1.1).** T&C versionados con aceptación auditable, checkout público `/checkout` previo al registro, comprobantes privados, revisión manual en `/admin`, gate server-side en `ProtectedRoute`, y **PayPhone integrado para el pago inicial online** (Botón por redirección + Confirm, Notificación Externa aprobada). **Pendiente:** cobro recurrente tokenizado (bloqueado, ver SL-PMO-002 §30.3) y emisión electrónica SRI real. | P0 | Impedir consumo de implementación y acceso operativo antes de aceptación legal y pago inicial aprobado. |
| 2 | INI-02 Alta y activación controlada | Parcialmente implementado: onboarding BRE, integraciones, revisión técnica, Chatwoot y dashboard existen. | P0/P1 | Convertir la activación técnica existente en un proceso repetible con checklist, responsables, capacitación y evidencia. |
| 3 | INI-03 Centro de Ayuda y producción de contenido | No implementado. No existen módulo, tablas, eventos, FAQs ni videos producidos. | P1 | Estandarizar aprendizaje y reducir soporte repetitivo mediante una base administrable de 12 videos y FAQs. |
| 4 | INI-04 Soporte, tickets, SLA y aprendizaje | No implementado. No hay support_tickets ni support_channels en producción. | P1 | Operar soporte cercano con trazabilidad, responsables, SLA y retroalimentación hacia producto y contenidos. |
| 5 | INI-05 Facturación visible, pagos recurrentes y solicitudes | Parcial: planes, suscripción, metering, snapshots y admin básico existen; falta vista cliente, records y solicitudes. | P1/P2 | Dar transparencia al cliente y control manual a Simplia sin automatizar cobros complejos. |
| 6 | INI-06 Revisión de valor, customer health y renovación | No implementado. No hay health, value reviews ni telemetría de adopción suficiente. | P2 | Detectar riesgo y demostrar valor antes del segundo cobro. |
| 7 | INI-07 Administración, costos, rentabilidad y SaaS metrics | Parcial: `/admin` opera activaciones/suscripciones; no hay costos, margen, SLA global ni métricas históricas completas. | P2/P3 | Convertir `/admin` en centro de mando con costos y decisiones basadas en evidencia. |
| 8 | INI-08 Canal general y chatbot de soporte | Diferido. No existe base de conocimiento ni volumen de tickets para entrenar/evaluar. | Diferido | Escalar soporte cuando el modelo high-touch deje de ser sostenible. |

## 8. Gate para primer cliente pago
- T&C aceptados con versión y timestamp.
- Pago inicial aprobado o exención legacy auditada.
- Onboarding y activación técnica con checklist completo.
- Centro de Ayuda con contenidos mínimos publicados.
- Ticketing y SLA operables.
- Facturación y definición de SQL comunicadas.
- Responsables internos asignados.
- Pruebas multi-tenant, rutas, storage y notificaciones superadas.

## 9. Trabajo que no debe desplazar el MVP
- Chatbot de soporte antes de tener base de conocimiento y tickets reales.
- Pasarela automática, conciliación bancaria o dunning avanzado.
- SaaS metrics con falsa precisión antes de capturar costos.
- Personalizaciones por cliente que conviertan el SaaS en agencia.
- Múltiples proyectos facturados dentro de una misma organización.
- Tours interactivos, gamificación o LMS.

\pagebreak

# PARTE III - ALCANCE, CONTEXTO Y MÉTODO

## 10. Producto y arquitectura

SimpliaLeads es un sistema de control comercial que combina analítica, gestión operativa, seguimiento humano, conversaciones, scoring, reportes y onboarding inteligente. La interfaz está construida con React/TypeScript; Supabase provee Auth, Postgres, RLS, Edge Functions, Storage y cron; Chatwoot contiene la operación conversacional; n8n ejecuta el bot externo y Meta/OpenAI aportan integraciones.

El aislamiento es por `organization_id` y `chatwoot_account_id`, no por esquemas separados por cliente. Los esquemas `public`, `bre` y `cw` separan dominios. La facturación es por organización. Una organización representa una suscripción, un dashboard y una cuenta Chatwoot.

## 11. Alcance del análisis
- Los 13 documentos fuente completos.
- Estado del repositorio, arquitectura, rutas, componentes, adaptadores, migraciones y pruebas.
- Estado agregado de producción sin exponer datos personales.
- Flujos de registro, onboarding, activación, dashboard, billing y admin.
- Brechas funcionales, técnicas, operativas, documentales y financieras.

## 12. Método de clasificación
| Estado | Definición |
| --- | --- |
| Implementado y verificado | Existe y cuenta con prueba técnica/productiva proporcional al riesgo. |
| Implementado sin validación productiva | Existe en código, pero no se demostró el comportamiento final. |
| Parcial | Existe una parte del flujo o infraestructura, pero no el journey completo. |
| Operación manual controlada | Proceso manual con estado, owner, SLA y registro. |
| Operación manual informal | Proceso dependiente de chat, memoria o seguimiento sin fuente oficial. |
| No implementado | No existe evidencia en UI, backend o datos. |
| Bloqueado por dependencia | No debe empezar hasta cerrar otra capacidad. |
| Pendiente de decisión | Requiere decisión explícita de negocio o gobierno. |
| Obsoleto | Fue sustituido por una decisión o arquitectura posterior. |
| Fuera de alcance | No pertenece al MVP aprobado. |

## 13. Modelo de trazabilidad

Cada requisito usa el formato `[DOC-## §sección, REQ-CAT-###]`. La cadena completa es:

`Documento fuente → sección → requisito normalizado → proceso P## → estado/evidencia → iniciativa → sprint → responsable → aceptación → DoD`

\pagebreak

# PARTE IV - REGISTRO Y ANÁLISIS DE LOS 13 DOCUMENTOS

## 14. Registro maestro de fuentes
| ID | Documento | Áreas | Estado frente al proyecto | Iniciativas |
| --- | --- | --- | --- | --- |
| DOC-01 | Manual_Operativo_SimpliaLeads_MVP_RACI.md | P01-P27, RACI, controles, SLA y operación integral | Es la referencia operativa transversal. Parte de sus procesos tienen soporte técnico real, pero pago, ayuda, ticketing, customer health y rentabilidad todavía no están cerrados de extremo a extremo. | INI-01 a INI-08 |
| DOC-02 | SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md | Alta, primer uso, capacitación, videos y soporte | El onboarding BRE y la activación técnica existen; la capacitación estructurada, el Centro de Ayuda y los contenidos no existen como módulo ni como activos publicados. | INI-02 e INI-03 |
| DOC-03 | SimpliaLeads_Costos_Estimados_Tecnicos_Final.md | Costos, márgenes, ambientes y validación financiera | El modelo de precios y metering existe, pero no existe una contabilidad completa de costo por organización, soporte, IA, n8n y margen de contribución. | INI-07 |
| DOC-04 | SimpliaLeads_Customer_Journey_Modulo_Facturacion_MVP.md | Experiencia cliente de facturación | Existe el backend de suscripción, metering y cierres; no existe la pantalla cliente ni las solicitudes de cambio/cancelación. | INI-05 |
| DOC-05 | SimpliaLeads_Customer_Journey_Pagos_MVP(1).md | Journey de pago inicial | No existe en frontend, base de datos ni rutas protegidas. La suscripción se crea activa en el registro actual. | INI-01 |
| DOC-06 | SimpliaLeads_Customer_Journey_Revision_Valor_Renovacion_MVP.md | Adopción, valor, riesgo y renovación | No existen customer health, value reviews, lista de renovaciones ni eventos suficientes de adopción. | INI-06 |
| DOC-07 | SimpliaLeads_Customer_Journey_Soporte_MVP.md | Journey completo de soporte | No existen tablas ni interfaz de tickets/canales. Los grupos de WhatsApp están planteados como operación futura/manual. | INI-03, INI-04 e INI-08 |
| DOC-08 | SimpliaLeads_Customer_Journey_Tutoriales_FAQs_MVP.md | Journey del Centro de Ayuda | No existe módulo, contenido, eventos ni botones de soporte contextual. | INI-03 |
| DOC-09 | SimpliaLeads_Implementacion_Modulo_Administracion_Interna_Fase2_MVP.md | Backoffice, SLA, finanzas y SaaS metrics | Existe `/admin` con activaciones, suscripciones y view-as. No existen ticketing, costos, customer health, MRR histórico o SaaS metrics completos. | INI-04, INI-06 e INI-07 |
| DOC-10 | SimpliaLeads_Implementacion_Modulo_Facturacion_MVP.md | Especificación técnica de facturación | Los planes, suscripciones, ledger y snapshots ya existen. Faltan UI cliente, records de pago, solicitudes y documentos. | INI-05 |
| DOC-11 | SimpliaLeads_Implementacion_Modulo_Tutoriales_FAQs_MVP.md | Especificación técnica del Centro de Ayuda | No existe ninguna pieza funcional; tampoco hay videos o FAQs producidos. | INI-03 |
| DOC-12 | SimpliaLeads_Implementacion_Pago_Inicial_Onboarding_MVP.md | Especificación técnica del pago inicial | No implementado. El registro actual provisiona la organización y suscripción, pero no crea un gate de pago. | INI-01 |
| DOC-13 | SimpliaLeads_Implementacion_Soporte_MVP.md | Especificación técnica de soporte y ticketing | No implementado en base de datos ni UI. | INI-04 e INI-08 |

\pagebreak

## 15. DOC-01 - Manual_Operativo_SimpliaLeads_MVP_RACI.md

**Propósito:** Establecer el sistema operativo completo desde registro y cobro hasta soporte, renovación, finanzas, seguridad y mejora continua.

**Estado actual:** Es la referencia operativa transversal. Parte de sus procesos tienen soporte técnico real, pero pago, ayuda, ticketing, customer health y rentabilidad todavía no están cerrados de extremo a extremo.

**Iniciativas relacionadas:** INI-01 a INI-08

### Conclusiones principales
- Define 27 procesos y una disciplina operativa basada en estados, responsables, SLA, evidencia y auditoría.
- Establece que crear una cuenta no equivale a activarla y que los procesos manuales deben ser controlados.
- Convierte soporte, facturación y cambios críticos en procesos trazables, no en conversaciones informales.
- Sirve como columna vertebral para el RACI, los gates y las revisiones diaria, semanal y mensual.

### Solapamientos

Solapa todos los journeys y documentos de implementación; debe conservarse como manual operativo, no como especificación técnica única.

### Contradicciones o adaptación requerida

Utiliza estados y nombres de tablas propuestos que no siempre coinciden con el modelo actual de organizations/organization_subscriptions.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SimpliaLeads MVP - Manual Operativo *SIMPLIALEADS Manual Operativo MVP** Procesos operativos, paso a paso, controles y matriz RACI por actividad* *Versión 1.0 \| Julio 2026** Documento preparado a partir de los archivos del MVP de SimpliaLeads: onboarding, pagos, alta de cliente, soporte, tutoriales/FAQs, facturación, renovación, administración interna y costos técnicos. | DOC-01 §Introducción y control |
| 1 | Índice operativo | *ID**; **Proceso** P01; Registro de cuenta y creación de empresa P02; Aceptación de Términos y Condiciones y política de datos P03; Selección de método de pago y carga de comprobantes P04; Verificación manual de pago y desbloqueo operativo P05; Configuración interna pre-alta de cuenta P06; Conexión de canales, WhatsApp, Chatwoot y accesos técnicos P07; Configuración de embudo, definición de SQL y contexto comercial P08; Reunión de alta y capacitación inicial P09; Primer uso y rutina del dashboard cliente P10; Operación diaria de leads, conversaciones y seguimiento P11; Uso del Centro de Ayuda, Tutoriales y FAQs P12; Mantenimiento de Tutoriales y FAQs P13; Soporte por WhatsApp por empresa P14; Registro, clasificación y priorización de tickets P15; Resolución, cierre y aprendizaje de tickets P16; Facturación recurrente y control de pagos P17; Monitoreo de consumo de SQLs y cargos adicionales P18; Solicitud de cambio de plan P19; Solicitud de cancelación P20; Revisión de valor y renovación del primer mes P21; Administración interna de empresas, estados, planes y permisos P22; Revisión diaria de operación y SLA | DOC-01 §Índice operativo |
| 1 | 1. Alcance y regla operativa central | Este manual define cómo debe operar SimpliaLeads MVP desde el registro del cliente hasta soporte, facturación, renovación, administración interna y control financiero. La plataforma debe operar con procesos manuales controlados, no con operación informal. Crear cuenta no significa activar cuenta: la activación depende de pago aprobado, configuración lista y alta ejecutada. WhatsApp es canal de conversación; los tickets internos son la fuente oficial de trazabilidad. El dashboard del cliente muestra información; los cambios sensibles de plan, pago, cancelación y estados se gestionan manualmente en MVP. Cada proceso manual debe tener estado, responsable, SLA, registro y auditoría. La rentabilidad no depende solo del hosting: debe medir WhatsApp, IA, n8n, Chatwoot, soporte humano, operación y costos variables por cliente. | DOC-01 §1. Alcance y regla operativa central |
| 1 | 2. Roles RACI y abreviaturas | R = Responsable de ejecutar. A = Accountable / dueño final de la decisión. C = Consultado antes o durante la actividad. I = Informado del resultado. El sistema puede aparecer como responsable operativo automático, pero siempre debe existir un accountable humano. *Abrev.**; **Rol**; **Responsabilidad** DIR; Dirección Simplia; Dueño final del negocio, prioridades, unit economics, decisiones críticas. PO; Producto / Owner plataforma; Define alcance, UX, reglas funcionales, backlog y criterios de aceptación. TECH; Tech Lead / Desarrollo; Implementa, mantiene y resuelve bugs, integraciones, datos, seguridad y ambientes. OPS; Operaciones / Admin plataforma; Administra empresas, estados, pagos, colas, checklist operativo y trazabilidad. IMP; Implementación; Configura cuenta, workspace, canales, embudo, contexto, reportes y alta técnica. AM; Account Manager / Comercial; Gestiona relación con cliente, expectativas, renovación, riesgo, upgrades y cancelación. SUP; Soporte; Atiende dudas, registra tickets, clasifica, da seguimiento y alimenta base de conocimiento. FIN; Finanzas; Controla pagos, facturación, costos, rentabilidad, vencimientos y registros financieros. | DOC-01 §2. Roles RACI y abreviaturas |
| 1 | 3. Estados, prioridades y ritmos de operación | Sección estructural sin texto narrativo adicional. | DOC-01 §3. Estados, prioridades y ritmos de operación |
| 2 | 3.1 Estados de empresa | *Estado**; **Uso operativo** lead; Empresa interesada, todavía no cliente. pending _payment; Cuenta creada con pago inicial pendiente. payment _review; Comprobante subido y pendiente de revisión. onboarding; Cliente pagado en configuración o alta. active; Cliente operativo con acceso habilitado. at _risk; Cliente con riesgo por bajo uso, soporte excesivo, pago vencido o señal comercial. suspended; Cuenta limitada por incumplimiento o decisión interna. cancelled / churned; Suscripción cancelada o cliente perdido. | DOC-01 §3.1 Estados de empresa |
| 2 | 3.2 Estados de pago inicial | *Estado**; **Acceso / significado** account _created; Usuario y empresa creados; solo onboarding básico. payment _method _selected; Cliente eligió transferencia bancaria. payment _proof _uploaded; Cliente cargó al menos un comprobante. payment _pending _review; Pago enviado a revisión manual; acceso operativo bloqueado. payment _approved; Pago validado por Simplia; creación de proyecto habilitada. payment _rejected; Pago no validado; cliente puede cargar nuevos comprobantes. project _creation _enabled; Empresa habilitada para creación de proyecto y siguiente etapa. | DOC-01 §3.2 Estados de pago inicial |
| 2 | 3.3 Prioridades de soporte y SLA MVP | *Prioridad**; **Descripción**; **Tiempo objetivo MVP** P0 - Crítico; Cliente no puede acceder o usar la plataforma de forma crítica.; Mismo día hábil P1 - Alto; Afecta operación comercial importante: leads no aparecen, dashboard no carga, error relevante.; 24 horas hábiles P2 - Medio; Duda funcional, interpretación de métricas, facturación o cambio de plan.; 24-48 horas hábiles P3 - Bajo; Consulta general, mejora o solicitud no urgente.; 48-72 horas hábiles | DOC-01 §3.3 Prioridades de soporte y SLA MVP |
| 2 | 3.4 Cadencia mínima de operación interna | *Ritmo**; **Qué se revisa** Diario; Pagos pendientes, tickets/SLA, clientes en onboarding, clientes bloqueados, alertas técnicas. Semanal; Rentabilidad por cliente, soporte por cliente, dudas repetidas, actualización de FAQs/videos, clientes at _risk. Mensual; MRR, ARR, ARPA, churn, expansion/contraction, revisión de pricing, límites y unit economics. | DOC-01 §3.4 Cadencia mínima de operación interna |
| 1 | 4. Manual operativo por proceso | Sección estructural sin texto narrativo adicional. | DOC-01 §4. Manual operativo por proceso |
| 2 | P01. Registro de cuenta y creación de empresa | *Campo**; **Detalle** Objetivo; Crear la cuenta inicial de Gerencia y dejar la empresa en estado controlado antes de cualquier acceso operativo. Disparador; Cliente decide iniciar el onboarding o recibe invitación de Simplia. Entrada; Datos mínimos de empresa, usuario principal, correo, teléfono, país, plan o intención comercial. Salida / DoD; Empresa creada en pending _payment, usuario principal creado, acceso limitado a onboarding. Frecuencia; Cada nuevo cliente. | DOC-01 §P01. Registro de cuenta y creación de empresa |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Recibir solicitud de alta o registro desde landing, comercial o enlace interno.; AM; CRM / companies; Debe existir contacto principal y empresa identificada. 2; Crear o permitir creación de cuenta de Gerencia.; CLI-G / SYS; users / companies; Validar correo único y asociación correcta a empresa. 3; Asignar estado inicial pending _payment y payment _status pending.; SYS; companies; No habilitar dashboard ni proyectos. 4; Asignar owner interno de la cuenta.; OPS; companies.owner _internal _id; Toda empresa debe tener dueño interno. 5; Enviar instrucciones de pago inicial y siguiente paso.; SYS / OPS; email / onboarding; Cliente debe saber que crear cuenta no activa la plataforma. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Crear empresa y usuario inicial; SYS; OPS; AM, TECH; DIR Validar datos mínimos; OPS; AM; CLI-G; PO Asignar estado inicial y bloqueo; SYS; TECH; OPS; AM Asignar owner interno; OPS; DIR; AM; SUP, FIN Comunicar siguiente paso; AM; OPS; FIN; CLI-G | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Ninguna empresa nueva debe nacer como active. El acceso operativo debe quedar bloqueado server-side hasta aprobación de pago. Debe existir trazabilidad de fecha de creación y usuario creador. | DOC-01 §Controles mínimos |
| 2 | P02. Aceptación de Términos y Condiciones y política de datos | *Campo**; **Detalle** Objetivo; Registrar aceptación expresa del cliente antes de operar la plataforma y tratar datos comerciales o personales. Disparador; Primer ingreso al onboarding o antes de cargar información sensible. Entrada; Versión vigente de T&C, política de privacidad, usuario autorizado y empresa asociada. Salida / DoD; Aceptación registrada con versión, usuario, timestamp, IP/dispositivo si aplica y bloqueo levantado para continuar onboarding. Frecuencia; Una vez por versión legal y por empresa/usuario autorizado. | DOC-01 §P02. Aceptación de Términos y Condiciones y política de datos |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Mostrar pestaña o pantalla de T&C dentro del onboarding.; SYS; onboarding _ui; Debe estar antes de la operación real. 2; Permitir lectura o descarga del documento legal vigente.; SYS; legal _documents; Debe mostrarse versión y fecha. 3; Solicitar aceptación mediante checkbox y botón “Acepto T&C”.; CLI-G; terms _acceptances; No aceptar por silencio o navegación. 4; Guardar aceptación con usuario, empresa, versión y timestamp.; SYS; terms _acceptances / audit _logs; Registro no editable por cliente. 5; Bloquear avance si no existe aceptación válida.; SYS; middleware; El sistema no debe depender solo del frontend. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Mantener texto legal vigente; DIR; DIR; Legal externo, PO; OPS, AM Mostrar T&C en onboarding; TECH; PO; DIR; AM Aceptar T&C; CLI-G; CLI-G; AM; OPS Registrar aceptación; SYS; TECH; OPS; DIR Bloquear avance sin aceptación; SYS; TECH; PO; OPS | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Debe conservarse la versión aceptada, no solo un booleano. Cualquier cambio material de T&C debe requerir nueva aceptación. El soporte no debe activar manualmente cuentas sin aceptación legal registrada. | DOC-01 §Controles mínimos |
| 2 | P03. Selección de método de pago y carga de comprobantes | *Campo**; **Detalle** Objetivo; Permitir que el cliente pague por transferencia y cargue evidencia antes de revisión manual. Disparador; Empresa creada y usuario entra al flujo de pago inicial. Entrada; Datos bancarios de Simplia, monto a pagar, plan/paquete inicial, archivos de comprobante. Salida / DoD; Comprobante(s) guardados, payment _status pending _review y cola interna de revisión creada. Frecuencia; Cada pago inicial y reintento por rechazo. | DOC-01 §P03. Selección de método de pago y carga de comprobantes |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Mostrar transferencia bancaria como único método activo.; SYS; onboarding _payment; Botón de pago online visible pero deshabilitado como “Disponible próximamente”. 2; Mostrar instrucciones, datos bancarios y monto esperado.; SYS; onboarding _payment; Evitar ambigüedad de monto/cuenta. 3; Cliente sube mínimo 1 y máximo 3 comprobantes.; CLI-G; payment _proofs / storage; Validar formato, tamaño y asociación a empresa. 4; Cliente declara monto y referencia si aplica.; CLI-G; payment _proofs; Facilita revisión financiera. 5; Sistema cambia a payment _pending _review y notifica internamente.; SYS; payment _reviews / notifications; Crear tarea en cola de pagos pendientes. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Mostrar método de transferencia; SYS; PO; FIN, TECH; OPS Subir comprobantes; CLI-G; CLI-G; AM; OPS, FIN Guardar archivos seguros; SYS; TECH; OPS; FIN Crear cola de revisión; SYS; OPS; FIN; AM Notificar pago pendiente; SYS; OPS; FIN; AM | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Archivos privados con acceso restringido. No activar cuenta por simple carga de comprobante. Auditar cada carga de archivo. | DOC-01 §Controles mínimos |
| 2 | P04. Verificación manual de pago y desbloqueo operativo | *Campo**; **Detalle** Objetivo; Validar el ingreso bancario y activar la cuenta solo cuando el pago esté confirmado. Disparador; Existe payment _pending _review con comprobante cargado. Entrada; Comprobante, banco/cuenta, monto esperado, empresa, usuario, plan inicial. Salida / DoD; Pago aprobado o rechazado; si aprobado, project _creation _enabled true y empresa pasa a onboarding/active según etapa. Frecuencia; Cada comprobante enviado. | DOC-01 §P04. Verificación manual de pago y desbloqueo operativo |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Revisar cola de pagos pendientes al menos una vez por día hábil.; OPS / FIN; payment _reviews; SLA recomendado: menor a 24h hábiles. 2; Comparar comprobante con movimiento bancario real.; FIN; banco / payment _proofs; Validar monto, fecha, referencia y beneficiario. 3; Aprobar, rechazar o solicitar información adicional.; OPS / FIN; payment _reviews; Incluir comentario interno y visible si aplica. 4; Si se aprueba, cambiar payment _status approved.; OPS / SYS; companies / audit _logs; Guardar usuario, fecha y cambio de estado. 5; Desbloquear creación de proyecto y notificar al cliente.; SYS; companies / email; No desbloquear módulos no configurados si falta alta técnica. 6; Si se rechaza, mantener bloqueo y solicitar nuevo comprobante.; SYS / OPS; payment _reviews; Motivo claro y accionable. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Revisar cola de pagos; OPS; OPS; FIN; AM Validar contra banco; FIN; FIN; OPS; DIR Decidir aprobación/rechazo; FIN / OPS; FIN; AM; CLI-G Actualizar estados; OPS / SYS; OPS; TECH; AM, FIN Notificar resultado; SYS / AM; OPS; FIN; CLI-G | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Aprobaciones y rechazos siempre en audit _logs. No permitir que un usuario sin rol autorizado apruebe pagos. Estado visible para cliente durante revisión. | DOC-01 §Controles mínimos |
| 2 | P05. Configuración interna pre-alta de cuenta | *Campo**; **Detalle** Objetivo; Preparar la cuenta para que la reunión de alta ocurra con una plataforma lista y no incompleta. Disparador; Pago aprobado o cuenta marcada para implementación. Entrada; Empresa activa/en onboarding, plan, contexto empresarial, usuarios, requisitos de canales y reportes. Salida / DoD; Checklist de cuenta lista validado antes de enviar acceso operativo completo. Frecuencia; Cada nuevo cliente antes de alta. | DOC-01 §P05. Configuración interna pre-alta de cuenta |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Crear workspace/proyecto asociado a empresa.; IMP; projects; Debe quedar ligado a company _id. 2; Crear usuarios iniciales y permisos.; IMP / OPS; users / roles; Gerencia como perfil MVP inicial. 3; Configurar embudo y estados comerciales.; IMP; project _settings; Alinear al proceso real del cliente. 4; Configurar definición estándar de SQL.; IMP / PO; project _settings; Debe ser entendida por cliente y facturación. 5; Cargar contexto empresarial base.; IMP; knowledge/context; Incluir horarios, agencias, FAQs, productos, restricciones. 6; Activar reportes críticos y validar filtros/exportación.; IMP / OPS; dashboard / reports; Prueba con fechas, canal y exportación. 7; Marcar cuenta lista para reunión de alta.; OPS; implementation _checklist; No agendar alta sin checklist completado. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Crear workspace/proyecto; IMP; OPS; TECH; AM Crear usuarios/permisos; OPS; OPS; TECH; AM, CLI-G Configurar embudo; IMP; PO; AM, CLI-G; OPS Configurar SQL estándar; PO / IMP; PO; FIN, AM; CLI-G Validar reportes y filtros; IMP; OPS; TECH; AM Aprobar cuenta lista; OPS; OPS; AM, IMP; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Checklist obligatorio antes de alta. Prueba de acceso antes de enviar link. Todo ajuste crítico debe quedar documentado. | DOC-01 §Controles mínimos |
| 2 | P06. Conexión de canales, WhatsApp, Chatwoot y accesos técnicos | *Campo**; **Detalle** Objetivo; Conectar los canales necesarios para operar leads y conversaciones dentro del MVP. Disparador; Cuenta en configuración o reunión de alta planificada. Entrada; Accesos del cliente, Meta/WhatsApp, Chatwoot si aplica, tokens, permisos y datos de canal. Salida / DoD; Canales conectados o estado de integración documentado con responsable y fecha. Frecuencia; Cada nuevo cliente y cada nuevo canal. | DOC-01 §P06. Conexión de canales, WhatsApp, Chatwoot y accesos técnicos |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Enviar al cliente lista de accesos/preparación antes de la reunión.; AM / IMP; email / WhatsApp; Cliente debe preparar tokens, cuentas y permisos. 2; Conectar cuenta/canal durante alta o sesión técnica.; IMP / TECH; integrations; Evitar pedir credenciales por canales inseguros. 3; Configurar Chatwoot o inbox conversacional asociado a empresa.; TECH / IMP; Chatwoot / support _channels; Verificar costo incremental y ownership. 4; Probar recepción de mensajes/leads.; IMP / TECH; logs / test _leads; Crear prueba controlada. 5; Documentar canal conectado, pendiente o bloqueado.; IMP; projects.channel _status; No dejar integraciones en estado informal. 6; Escalar a técnico si hay error de API o permisos.; IMP; support _tickets; Crear ticket técnico interno. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Preparar accesos del cliente; CLI-G; CLI-G; AM, IMP; OPS Conectar canal; IMP / TECH; TECH; CLI-G; OPS Configurar Chatwoot; TECH; TECH; IMP; FIN, OPS Probar integración; IMP / TECH; IMP; OPS; AM Documentar estado; IMP; OPS; TECH; AM, CLI-G | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No compartir credenciales en texto libre si se puede evitar. Toda integración debe tener estado: conectado, pendiente, fallido o no aplica. Prueba técnica obligatoria antes de declarar canal activo. | DOC-01 §Controles mínimos |
| 2 | P07. Configuración de embudo, definición de SQL y contexto comercial | *Campo**; **Detalle** Objetivo; Estandarizar cómo el sistema interpreta, mide y cobra el avance comercial de cada cliente. Disparador; Cuenta técnicamente creada y antes de uso recurrente. Entrada; Proceso comercial del cliente, criterios de calificación, origen de leads, etapas, productos, reglas de negocio. Salida / DoD; Embudo activo, estados definidos, SQL estándar documentado, contexto cargado y aprobado. Frecuencia; Alta inicial y cambios controlados durante el mes. | DOC-01 §P07. Configuración de embudo, definición de SQL y contexto comercial |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Levantar proceso comercial real del cliente.; AM / IMP; onboarding _notes; Preguntar etapas, tiempos, responsables y criterios. 2; Definir etapas del embudo y equivalencias dentro del dashboard.; IMP / PO; project _settings; Debe evitar estados ambiguos. 3; Definir SQL estándar y condiciones de contabilización.; PO / FIN / IMP; billing _usage _rules; Debe servir para operación y cobro. 4; Configurar preguntas filtro, mensajes, protección de datos y contexto.; IMP; automation _config; Alinear a uso de WhatsApp/IA. 5; Validar con Gerencia del cliente.; AM; approval _notes; Cliente debe entender qué se mide y qué se cobra. 6; Guardar versión de configuración.; SYS / OPS; audit _logs; Cambios futuros deben ser trazables. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Levantar proceso comercial; AM; AM; IMP, CLI-G; PO Configurar embudo; IMP; PO; AM, CLI-G; OPS Definir SQL cobrable; PO; DIR; FIN, AM, IMP; CLI-G Configurar contexto y prompts; IMP; PO; TECH, AM; SUP Aprobar configuración con cliente; CLI-G / AM; AM; IMP; OPS Versionar cambios; SYS / OPS; OPS; TECH; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | La definición de SQL debe quedar visible/documentada. No cambiar reglas de SQL sin aviso interno y trazabilidad. Toda configuración debe ser replicable por checklist. | DOC-01 §Controles mínimos |
| 2 | P08. Reunión de alta y capacitación inicial | *Campo**; **Detalle** Objetivo; Entregar la plataforma al cliente con explicación clara de uso, módulos, rutinas, soporte y facturación. Disparador; Cuenta lista para alta y cliente agendado. Entrada; Checklist técnico completado, link de acceso, videos mínimos, usuarios invitados, agenda de reunión. Salida / DoD; Cliente capacitado, reunión grabada si aplica, dudas registradas y siguiente rutina definida. Frecuencia; Una vez por cliente; refuerzo si hay rotación o baja adopción. | DOC-01 §P08. Reunión de alta y capacitación inicial |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Agendar reunión de 45-60 minutos con Gerencia y usuarios clave.; AM; calendar / CRM; Enviar objetivo, link y preparación. 2; Revisar contexto general de SimpliaLeads.; AM; meeting _notes; Alinear qué es y qué no es la plataforma. 3; Mostrar navegación, filtros, fechas y exportación.; IMP / AM; dashboard; Evitar errores por mal uso de filtros. 4; Explicar módulos: estrategia, embudo, operación, seguimiento, conversaciones, reportes.; IMP / AM; dashboard; Explicar por pregunta de negocio. 5; Explicar Centro de Ayuda, soporte y facturación/SQLs.; AM / SUP; dashboard; Cliente sabe dónde resolver dudas. 6; Definir rutina diaria/semanal/mensual de uso.; AM; meeting _notes; Gerencia entiende ritual operativo. 7; Registrar dudas, acuerdos y próximos pasos.; AM; CRM / ticketing; Dudas repetidas alimentan FAQs. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Agendar alta; AM; AM; IMP, CLI-G; OPS Presentar plataforma; AM / IMP; AM; PO; CLI-G, CLI-O Explicar módulos operativos; IMP; AM; PO; CLI-G, CLI-O Explicar soporte y FAQs; SUP / AM; SUP; PO; CLI-G Explicar facturación/SQLs; AM / FIN; FIN; PO; CLI-G Registrar acuerdos; AM; AM; OPS; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No hacer alta si checklist técnico no está completo. Grabar o documentar reunión. Cliente debe salir con ruta de soporte y videos. | DOC-01 §Controles mínimos |
| 2 | P09. Primer uso y rutina del dashboard cliente | *Campo**; **Detalle** Objetivo; Asegurar que el cliente adopte el dashboard con una rutina simple y orientada a decisiones. Disparador; Cliente recibe acceso operativo post-alta. Entrada; Usuario activo, dashboard disponible, datos conectados o estado de datos documentado. Salida / DoD; Cliente entra, revisa módulos clave, entiende primeras métricas y sabe cuándo escalar dudas. Frecuencia; Primeros 7 días y luego recurrente. | DOC-01 §P09. Primer uso y rutina del dashboard cliente |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Cliente ingresa con usuario de Gerencia.; CLI-G; auth _events; Medir login inicial. 2; Revisa navegación general y filtros de fecha/canal.; CLI-G; dashboard _events; Evitar lectura incorrecta. 3; Revisa Estrategia, Embudo y Calidad para lectura ejecutiva.; CLI-G; dashboard _events; Gerencia identifica valor inicial. 4; Revisa Seguimiento y Conversaciones para entender operación diaria.; CLI-G / CLI-O; dashboard _events; Validar que datos/conversaciones sean visibles. 5; Descarga o revisa Reportes si aplica.; CLI-G; report _events; Medir uso de reportes. 6; Si hay duda, consulta Centro de Ayuda antes de WhatsApp.; CLI-G; help _center _events; Reducir soporte básico. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Ingresar y revisar dashboard; CLI-G; CLI-G; AM; AM, OPS Medir login y eventos; SYS; TECH; PO; AM Guiar lectura ejecutiva; AM; AM; PO; CLI-G Guiar operación diaria; IMP / AM; AM; CLI-O; SUP Atender dudas de primer uso; SUP; SUP; AM, IMP; PO | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Alertar internamente si no hay login en primeros días. Registrar dudas frecuentes. No permitir que soporte reemplace la capacitación básica: remitir a videos cuando aplica. | DOC-01 §Controles mínimos |
| 2 | P10. Operación diaria de leads, conversaciones y seguimiento | *Campo**; **Detalle** Objetivo; Mantener la operación comercial del cliente trazable y accionable dentro del sistema. Disparador; Leads/conversaciones entran por canales conectados o equipo cliente actualiza estados. Entrada; Leads, mensajes, estados, tareas, calificación, ventas manuales y eventos de seguimiento. Salida / DoD; Leads gestionados, conversaciones auditables, seguimiento actualizado y datos confiables para reportes. Frecuencia; Diaria. | DOC-01 §P10. Operación diaria de leads, conversaciones y seguimiento |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Sistema recibe lead o conversación desde canal conectado.; SYS; leads / conversations; Debe guardar origen, fecha y company _id. 2; Automatización/IA clasifica, normaliza o resume según configuración.; SYS; automation _logs; Aplicar reglas aprobadas. 3; Equipo cliente revisa seguimiento y casos pendientes.; CLI-O / CLI-G; dashboard; Uso diario para acción comercial. 4; Cliente actualiza estados, ventas o información faltante cuando sea manual.; CLI-O; lead _events; Evitar datos incompletos. 5; Gerencia revisa desempeño y cuellos de botella.; CLI-G; dashboard _events; Ritual semanal recomendado. 6; Simplia monitorea anomalías de datos o caída de canal.; OPS / TECH; monitoring / tickets; Escalar incidentes si afecta operación. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Capturar leads/conversaciones; SYS; TECH; IMP; OPS, CLI-G Clasificar/normalizar por IA; SYS; PO; TECH, IMP; AM Gestionar seguimiento comercial; CLI-O; CLI-G; AM; OPS Registrar ventas/manual updates; CLI-O; CLI-G; AM; SYS Monitorear anomalías; OPS / TECH; OPS; SUP, IMP; AM | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | company _id obligatorio en toda data. Logs de automatización para depurar errores. Alertas si canal deja de recibir datos o dashboard queda vacío inesperadamente. | DOC-01 §Controles mínimos |
| 2 | P11. Uso del Centro de Ayuda, Tutoriales y FAQs | *Campo**; **Detalle** Objetivo; Resolver dudas básicas por autoservicio antes de consumir soporte humano. Disparador; Cliente tiene duda de navegación, módulo, datos, facturación o soporte. Entrada; Videos, FAQs, buscador simple, categorías y botón/contacto de soporte. Salida / DoD; Duda resuelta por autoservicio o escalada con contexto mínimo. Frecuencia; Cada duda funcional o primer uso. | DOC-01 §P11. Uso del Centro de Ayuda, Tutoriales y FAQs |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Cliente entra a Centro de Ayuda desde dashboard.; CLI-G / CLI-O; help _center _events; Debe estar visible y ordenado por módulos. 2; Busca por tema, módulo o revisa “Empieza aquí”.; CLI-G / CLI-O; help _center _events; Priorizar videos críticos. 3; Visualiza video o FAQ correspondiente.; CLI-G / CLI-O; video _events; Medir consumo de ayuda. 4; Si no resuelve, usa botón de soporte con mensaje prellenado.; CLI-G / CLI-O; support _request; Debe incluir empresa, módulo, descripción y captura si aplica. 5; Sistema registra evento de escalamiento.; SYS; help _center _events / tickets; Permite medir gaps de ayuda. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Publicar centro de ayuda; PO / TECH; PO; SUP, IMP; AM Consultar video/FAQ; CLI-G / CLI-O; CLI-G; SUP; AM Escalar desde ayuda; CLI-G / CLI-O; CLI-G; SUP; AM Registrar eventos de ayuda; SYS; TECH; PO; SUP Medir dudas no resueltas; SUP; SUP; PO; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Videos primero, FAQs después, soporte como excepción. Toda duda repetida 3 veces debe evaluarse como FAQ o video. El Centro de Ayuda debe incluir facturación y SQLs. | DOC-01 §Controles mínimos |
| 2 | P12. Mantenimiento de Tutoriales y FAQs | *Campo**; **Detalle** Objetivo; Convertir dudas repetidas y tickets cerrados en contenido de autoservicio para reducir soporte futuro. Disparador; Ticket cerrado, duda repetida, cambio de módulo o mejora UX detectada. Entrada; Tickets, mensajes de WhatsApp, dudas frecuentes, cambios de producto, métricas de búsqueda/video. Salida / DoD; FAQ/video actualizado, marcado como publicado y comunicado internamente. Frecuencia; Semanal durante MVP; inmediato si el cambio afecta operación crítica. | DOC-01 §P12. Mantenimiento de Tutoriales y FAQs |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Revisar tickets cerrados de la semana.; SUP; support _tickets; Filtrar dudas repetidas y bugs comunes. 2; Identificar contenidos nuevos o desactualizados.; SUP / PO; faq _backlog; Regla: duda repetida 3 veces = candidata. 3; Redactar FAQ o actualizar guion/video.; PO / SUP; faq _items / tutorial _videos; Lenguaje operativo y corto. 4; Validar exactitud con Producto/Implementación.; PO; content _review; Evitar instrucciones incorrectas. 5; Publicar contenido y registrar versión.; PO / TECH; help _center; Marcar fecha y responsable. 6; Informar a soporte y AM sobre nuevo recurso.; SUP; internal _update; Permite remitir clientes al recurso correcto. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Revisar tickets cerrados; SUP; SUP; OPS; PO Priorizar contenido; PO; PO; SUP, AM; DIR Crear FAQ/video; PO / SUP; PO; IMP; AM Publicar contenido; TECH / PO; PO; SUP; AM, OPS Comunicar actualización; SUP; SUP; PO; AM, IMP | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No publicar contenido técnico sin validación. Mantener fecha/versión por contenido. Medir reducción de tickets por categoría después de publicar. | DOC-01 §Controles mínimos |
| 2 | P13. Soporte por WhatsApp por empresa | *Campo**; **Detalle** Objetivo; Dar acompañamiento cercano a los primeros clientes sin perder trazabilidad operativa. Disparador; Cliente necesita ayuda y no resolvió con Centro de Ayuda. Entrada; Grupo WhatsApp por empresa, participantes limitados, reglas de uso, mensaje de bienvenida. Salida / DoD; Caso entendido, respondido o convertido a ticket interno. Frecuencia; Durante los primeros 20 clientes o hasta migración a canal general. | DOC-01 §P13. Soporte por WhatsApp por empresa |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Crear grupo con nombre “SimpliaLeads; [Empresa]”.; SUP / AM; support _channels; Máximo gerencia + 1-2 usuarios adicionales del cliente. 2; Enviar mensaje de bienvenida y reglas.; AM / SUP; WhatsApp; Explicar horarios, información mínima y uso de FAQs. 3; Recibir solicitud del cliente.; SUP; WhatsApp; Pedir módulo, descripción y captura si falta contexto. 4; Responder si es duda simple y remitir a video/FAQ.; SUP; WhatsApp / help _center; No crear ticket si no requiere seguimiento. 5; Crear ticket si es bug, datos, pagos, plan, cancelación, configuración o caso relevante.; SUP; support _tickets; WhatsApp no es fuente oficial. 6; Cerrar conversación con resumen y siguiente paso.; SUP; WhatsApp / ticket; Evitar hilos abiertos sin dueño. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Crear grupo por empresa; SUP; AM; OPS; CLI-G Definir participantes; AM; AM; CLI-G, SUP; OPS Atender mensajes; SUP; SUP; AM; OPS Crear ticket desde caso relevante; SUP; SUP; OPS; AM Escalar a técnico/comercial/finanzas; SUP; SUP; TECH, AM, FIN; CLI-G | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No crear grupo general con todos los clientes. WhatsApp es canal de conversación; support _tickets es fuente oficial. Limitar participantes para reducir ruido. | DOC-01 §Controles mínimos |
| 2 | P14. Registro, clasificación y priorización de tickets | *Campo**; **Detalle** Objetivo; Convertir solicitudes relevantes en tickets trazables con categoría, prioridad, responsable y SLA. Disparador; Caso relevante llega por WhatsApp, dashboard, facturación, correo o operación interna. Entrada; Empresa, descripción, módulo, captura/link, impacto, usuario solicitante y canal de origen. Salida / DoD; Ticket creado, clasificado, priorizado, asignado y con SLA definido. Frecuencia; Cada caso relevante. | DOC-01 §P14. Registro, clasificación y priorización de tickets |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Crear ticket con código visible o interno.; SUP / OPS; support _tickets; No dejar casos relevantes solo en WhatsApp. 2; Registrar empresa, módulo, categoría y descripción.; SUP; support _tickets; Categorías: uso, datos, reportes, conversaciones, seguimiento, facturación, pagos, plan, cancelación, técnico. 3; Asignar prioridad P0-P3 según impacto.; SUP; support _tickets; P0 mismo día; P1 24h; P2 24-48h; P3 48-72h hábiles. 4; Asignar responsable interno.; SUP / OPS; support _tickets.assigned _to; Todo ticket debe tener dueño. 5; Definir estado inicial y SLA due date.; SYS / SUP; support _tickets; Estado inicial: Nuevo o En revisión. 6; Notificar responsable y AM si afecta relación.; SYS / SUP; notifications; Evitar tickets invisibles. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Crear ticket; SUP; SUP; OPS; AM Clasificar categoría; SUP; SUP; PO; OPS Asignar prioridad/SLA; SUP; SUP; OPS; AM Asignar responsable; OPS / SUP; OPS; TECH, FIN, AM; DIR Notificar escalamiento; SYS / SUP; SUP; OPS; CLI-G si aplica | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | P0/P1 deben tener alertas internas. Tickets sin responsable no están permitidos. Si falta información, estado = Esperando cliente. | DOC-01 §Controles mínimos |
| 2 | P15. Resolución, cierre y aprendizaje de tickets | *Campo**; **Detalle** Objetivo; Resolver casos con trazabilidad, comunicar solución y convertir aprendizajes en mejoras del producto o documentación. Disparador; Ticket asignado en estado Nuevo/En revisión/Escalado. Entrada; Ticket, responsable, evidencia, logs, contexto cliente y SLA. Salida / DoD; Ticket resuelto/cerrado, cliente informado, causa registrada y candidato a FAQ/video/bug/backlog marcado. Frecuencia; Cada ticket abierto. | DOC-01 §P15. Resolución, cierre y aprendizaje de tickets |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Responsable analiza el caso y actualiza estado.; SUP / TECH / FIN / AM; support _tickets; Estados: En revisión, Escalado técnico/comercial, Esperando cliente. 2; Solicitar información adicional si falta evidencia.; SUP; WhatsApp / ticket; Mover a Esperando cliente. 3; Resolver o ejecutar acción correctiva.; Responsable asignado; ticket / sistema; Registrar qué se hizo. 4; Comunicar solución al cliente o AM.; SUP / AM; WhatsApp / email; Lenguaje claro y siguiente paso. 5; Marcar ticket como Resuelto y luego Cerrado.; SUP; support _tickets; Cierre administrativo con resolución. 6; Clasificar aprendizaje: FAQ, video, bug, mejora UX o no aplica.; SUP / PO; support _tickets; Alimenta mejora continua. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Diagnosticar ticket; Responsable asignado; SUP; TECH/FIN/AM según caso; OPS Resolver acción; Responsable asignado; Responsable asignado; SUP; AM, CLI-G Comunicar solución; SUP / AM; SUP; Responsable asignado; CLI-G Cerrar ticket; SUP; SUP; OPS; AM Marcar aprendizaje; SUP / PO; PO; IMP, TECH; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No cerrar sin resolución o motivo. Incumplimientos de SLA deben quedar visibles. Cada ticket cerrado debe evaluarse como mejora documental/producto. | DOC-01 §Controles mínimos |
| 2 | P16. Facturación recurrente y control de pagos | *Campo**; **Detalle** Objetivo; Mantener al cliente informado y a Simplia con control financiero de pagos, vencimientos y estados. Disparador; Inicio/cierre de ciclo mensual, próxima fecha de pago o comprobante recibido. Entrada; Suscripción, plan, monto base, extras, próxima fecha de pago, comprobantes y estado de cuenta. Salida / DoD; Billing record actualizado, estado de pago correcto, cliente informado y cuenta activa/suspendida según regla. Frecuencia; Mensual y cuando exista pago/comprobante. | DOC-01 §P16. Facturación recurrente y control de pagos |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Generar o revisar registro de cobro del periodo.; FIN / SYS; billing _records; Base + extras estimados/finales. 2; Mostrar en dashboard plan, método, estado y próxima fecha.; SYS; billing _module; Gerencia debe entender cuánto y cuándo paga. 3; Recibir comprobante o confirmación de pago manual.; CLI-G / FIN; billing _records / storage; MVP sin conciliación automática. 4; Validar pago manualmente.; FIN; banco / billing _records; Confirmar monto, periodo y empresa. 5; Actualizar estado: pending, under _review, paid, overdue, suspended, cancelled.; FIN / OPS; subscriptions / billing _records; Audit logs obligatorios. 6; Notificar cliente si está pagado, vencido o requiere información.; SYS / FIN; email / WhatsApp; Evitar sorpresas de bloqueo. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Generar/revisar cobro; FIN; FIN; OPS; DIR Mostrar facturación en dashboard; SYS; TECH; PO, FIN; CLI-G Recibir comprobante; FIN / OPS; FIN; CLI-G; AM Validar pago; FIN; FIN; OPS; AM Actualizar estado financiero; FIN / OPS; FIN; TECH; AM, CLI-G Suspender por mora si aplica; OPS; DIR; FIN, AM; CLI-G | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Cambio de estado financiero siempre auditado. No suspender sin criterio interno y comunicación previa si aplica. Diferenciar estimado de cargo final. | DOC-01 §Controles mínimos |
| 2 | P17. Monitoreo de consumo de SQLs y cargos adicionales | *Campo**; **Detalle** Objetivo; Controlar uso de SQLs, anticipar cargos extra y detectar oportunidades de upgrade o riesgo de consumo. Disparador; Generación de SQLs durante ciclo vigente o revisión de facturación. Entrada; Plan, SQLs incluidos, SQLs usados, precio por SQL extra, definición vigente de SQL. Salida / DoD; Consumo actualizado, alertas al 70/90/100%, extras calculados y visibilidad para cliente/finanzas. Frecuencia; Continuo; revisión semanal y cierre mensual. | DOC-01 §P17. Monitoreo de consumo de SQLs y cargos adicionales |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Registrar cada SQL generado según definición aprobada.; SYS; billing _usage / lead _events; Debe ser trazable al lead/evento. 2; Calcular SQLs restantes y extras.; SYS; billing _usage; remaining = max(0, included - used). 3; Mostrar estado de consumo en facturación.; SYS; billing _module; Normal 0-70%, atención 71-90%, crítico 91-100%, excedido >100%. 4; Disparar alertas internas/cliente al 70%, 90% y 100%.; SYS; events / notifications; Permite anticipar cargos o upgrade. 5; Revisar clientes con uso >80% como candidatos a upgrade.; AM / FIN; admin _dashboard; Vincular a rentabilidad. 6; Cerrar ciclo con extras finales validados.; FIN; billing _records; Evitar reclamos por diferencia entre estimado y final. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Registrar SQLs; SYS; TECH; PO; FIN Calcular consumo y extras; SYS; TECH; FIN; CLI-G Mostrar alertas de consumo; SYS; PO; FIN, AM; CLI-G Revisar upgrade por consumo; AM; AM; FIN; DIR Cerrar extras del ciclo; FIN; FIN; OPS; CLI-G, AM | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | La definición de SQL debe estar congelada por periodo o comunicada si cambia. Extra charge estimado no debe presentarse como factura final. Auditar SQLs extra cobrables. | DOC-01 §Controles mínimos |
| 2 | P18. Solicitud de cambio de plan | *Campo**; **Detalle** Objetivo; Gestionar upgrades o downgrades sin automatizar cambios sensibles durante el MVP. Disparador; Cliente solicita cambio desde módulo de facturación o AM detecta oportunidad/necesidad. Entrada; Plan actual, plan solicitado, motivo, consumo, rentabilidad, fecha efectiva deseada. Salida / DoD; Solicitud registrada, evaluada, aprobada/rechazada/programada y cliente informado. Frecuencia; Bajo demanda. | DOC-01 §P18. Solicitud de cambio de plan |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Cliente solicita cambio desde facturación o vía AM.; CLI-G / AM; plan _change _requests; Registrar motivo y plan solicitado. 2; Sistema marca solicitud como pending.; SYS; plan _change _requests; No cambia plan automáticamente. 3; AM revisa motivo, uso y relación comercial.; AM; admin _dashboard; Validar oportunidad o riesgo. 4; Finanzas revisa impacto de precio, extras y margen.; FIN; financial _metrics; Especialmente downgrades. 5; Aprobar, rechazar o programar cambio.; AM / FIN / DIR; plan _change _requests; Definir fecha efectiva. 6; Actualizar suscripción manualmente y notificar.; OPS / FIN; subscriptions / audit _logs; Cambio auditado. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Solicitar cambio; CLI-G / AM; CLI-G; AM; FIN Registrar solicitud; SYS; TECH; PO; OPS Evaluar comercialmente; AM; AM; FIN; DIR Evaluar margen; FIN; FIN; AM; DIR Aprobar/programar; AM / FIN; DIR; OPS; CLI-G Aplicar cambio; OPS / FIN; OPS; TECH; AM, CLI-G | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No aplicar cambios automáticos en MVP. Todo cambio debe tener fecha efectiva. Downgrades deben revisar riesgo de churn y margen. | DOC-01 §Controles mínimos |
| 2 | P19. Solicitud de cancelación | *Campo**; **Detalle** Objetivo; Registrar y gestionar cancelaciones con oportunidad de retención, trazabilidad y cierre ordenado. Disparador; Cliente solicita cancelar desde facturación, WhatsApp, AM o soporte. Entrada; Empresa, suscripción, motivo, comentarios, estado de cuenta, fecha solicitada. Salida / DoD; Solicitud pending/approved/rejected/completed, plan de retención o baja ejecutada y datos protegidos según política. Frecuencia; Bajo demanda. | DOC-01 §P19. Solicitud de cancelación |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Registrar solicitud de cancelación con motivo.; CLI-G / AM / SUP; cancellation _requests; No resolver solo por WhatsApp. 2; Marcar cliente como at _risk si aún no está cancelado.; OPS / SYS; companies; Activar revisión de retención. 3; AM contacta a Gerencia para entender causa.; AM; CRM / cancellation _requests; Velocidad crítica para evitar churn silencioso. 4; Finanzas revisa pagos pendientes y cargos.; FIN; billing _records; Definir obligaciones pendientes. 5; Dirección/AM decide retención, downgrade, pausa o baja.; AM / DIR; cancellation _requests; Registrar decisión. 6; Si se completa baja, actualizar subscription cancelled y company churned/cancelled.; OPS / FIN; subscriptions / companies / audit _logs; Cierre auditado. 7; Documentar aprendizaje de churn.; AM / PO; churn _notes / backlog; Motivo alimenta producto/pricing/soporte. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Registrar cancelación; SUP / AM / SYS; AM; CLI-G; OPS Contactar cliente; AM; AM; DIR; SUP Revisar deuda/cargos; FIN; FIN; AM; CLI-G Definir decisión final; DIR / AM; DIR; FIN, PO; OPS Ejecutar baja; OPS / FIN; OPS; TECH; AM, CLI-G Registrar aprendizaje; AM / PO; PO; SUP; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Cancelaciones siempre como ticket/solicitud formal. No borrar datos sin política definida. Motivo de cancelación obligatorio. | DOC-01 §Controles mínimos |
| 2 | P20. Revisión de valor y renovación del primer mes | *Campo**; **Detalle** Objetivo; Asegurar que el cliente vea valor antes del segundo cobro y reducir churn temprano. Disparador; Día 20-30 del primer ciclo o antes de renovación. Entrada; Uso del dashboard, SQLs, tickets, reportes, adopción, métricas comerciales, feedback del cliente. Salida / DoD; Cliente renovado, upgrade/downgrade/cancelación gestionada o plan de recuperación definido. Frecuencia; Primer mes de cada cliente y luego mensual/trimestral según plan. | DOC-01 §P20. Revisión de valor y renovación del primer mes |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Monitorear adopción durante días 1-20.; AM / OPS; dashboard _events / admin; Login, uso, tickets, consumo y dudas. 2; Detectar riesgo: bajo uso, muchos tickets, pago vencido o poca claridad de valor.; AM / SYS; company _health; Marcar at _risk si aplica. 3; Preparar resumen de valor: métricas, aprendizajes y acciones.; AM; value _review _doc; Debe conectar uso con impacto comercial. 4; Agendar o enviar revisión de valor a Gerencia.; AM; calendar / email; Ideal antes del vencimiento. 5; Realizar conversación de renovación/valor.; AM; meeting _notes; Confirmar valor, dudas y siguiente paso. 6; Registrar decisión: renueva, upgrade, downgrade, cancela o requiere recuperación.; AM; CRM / companies; Actualizar estado interno. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Monitorear adopción; AM / OPS; AM; SUP, PO; DIR Detectar riesgo; AM / SYS; AM; OPS; DIR Preparar resumen de valor; AM; AM; FIN, SUP; CLI-G Realizar revisión; AM; AM; DIR; CLI-G Registrar decisión; AM; AM; OPS, FIN; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | El cliente no debe renovar solo porque vence el mes; debe entender valor. Revisión de valor obligatoria para clientes nuevos. Clientes at _risk deben tener owner y acción concreta. | DOC-01 §Controles mínimos |
| 2 | P21. Administración interna de empresas, estados, planes y permisos | *Campo**; **Detalle** Objetivo; Centralizar control interno de clientes, estados, planes, proyectos, permisos y salud operativa. Disparador; Alta, pago, cambio de plan, suspensión, cancelación, cambio operativo o revisión interna. Entrada; companies, projects, subscriptions, plans, users, tickets, billing, métricas y costos. Salida / DoD; Vista interna actualizada y auditable de cada empresa. Frecuencia; Diaria y por evento crítico. | DOC-01 §P21. Administración interna de empresas, estados, planes y permisos |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Revisar lista de empresas y estados.; OPS; admin _dashboard; Estados: lead, pending _payment, payment _review, onboarding, active, at _risk, suspended, cancelled/churned. 2; Actualizar owner interno y datos de empresa cuando cambien.; OPS; companies; Evitar cuentas sin dueño. 3; Gestionar estados de proyecto/canal.; IMP / OPS; projects; Documentar activo, pendiente, fallido, suspendido. 4; Gestionar planes activos y límites.; FIN / OPS; plans / subscriptions; Solo usuarios autorizados. 5; Gestionar roles internos y permisos.; OPS / TECH; internal _users; Principio de mínimo privilegio. 6; Auditar toda edición crítica.; SYS; audit _logs; Valores antes/después cuando aplique. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Revisar empresas/estados; OPS; OPS; AM, FIN; DIR Actualizar datos empresa; OPS; OPS; AM; SUP Gestionar proyectos/canales; IMP / OPS; OPS; TECH; AM Gestionar planes/límites; FIN / OPS; FIN; DIR, TECH; AM Gestionar permisos internos; OPS / TECH; DIR; PO; Equipo interno Auditar cambios; SYS; TECH; OPS; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Permisos separados por rol. Finanzas sensible restringido. Toda edición manual crítica en audit _logs. | DOC-01 §Controles mínimos |
| 2 | P22. Revisión diaria de operación y SLA | *Campo**; **Detalle** Objetivo; Controlar tickets abiertos, clientes bloqueados, pagos pendientes, activaciones y riesgos operativos. Disparador; Inicio de cada día hábil. Entrada; Dashboard interno, tickets, pagos pendientes, empresas en onboarding, alertas de canal, SLA. Salida / DoD; Lista priorizada de acciones del día con responsables y SLA claros. Frecuencia; Diaria. | DOC-01 §P22. Revisión diaria de operación y SLA |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Revisar pagos pendientes de aprobación.; OPS / FIN; payment _reviews; Priorizar cuentas bloqueadas. 2; Revisar tickets nuevos, vencidos y por vencer.; SUP / OPS; support _tickets; P0/P1 primero. 3; Revisar empresas en onboarding y altas pendientes.; OPS / IMP; companies / checklist; Evitar cuentas pagadas sin avance. 4; Revisar alertas de canal/datos/dashboard.; OPS / TECH; monitoring; Detectar caídas o datos vacíos. 5; Asignar responsables y deadlines del día.; OPS; daily _ops _board; Ninguna acción crítica sin dueño. 6; Escalar a Dirección bloqueos críticos.; OPS; internal _alerts; P0, mora estratégica, churn, cliente grande. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Revisar pagos pendientes; FIN / OPS; FIN; AM; DIR Revisar tickets/SLA; SUP; SUP; OPS; DIR Revisar onboarding; OPS / IMP; OPS; AM; DIR Revisar alertas técnicas; TECH / OPS; TECH; SUP; AM Asignar acciones diarias; OPS; OPS; SUP, FIN, IMP; DIR Escalar bloqueos; OPS; DIR; AM; Equipo interno | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Todo P0 debe tener dueño el mismo día. Pagos pendientes no pueden quedar sin revisión >24h hábiles. Clientes pagados sin alta deben aparecer en dashboard interno. | DOC-01 §Controles mínimos |
| 2 | P23. Revisión semanal financiera y rentabilidad por cliente | *Campo**; **Detalle** Objetivo; Medir si cada cliente aporta margen real considerando revenue, WhatsApp, IA, Chatwoot, soporte y operación. Disparador; Cierre semanal o reunión de gestión. Entrada; MRR, SQLs, costos variables, horas soporte, tickets, pagos pendientes, plan, uso. Salida / DoD; Clientes rentables/no rentables, acciones de pricing, soporte, upgrade o corrección operativa. Frecuencia; Semanal. | DOC-01 §P23. Revisión semanal financiera y rentabilidad por cliente |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Actualizar costos variables por cliente.; FIN; company _costs; IA, WhatsApp/API, hosting, herramientas, Chatwoot. 2; Actualizar costo de soporte por cliente.; SUP / FIN; support _tickets / company _costs; Horas x costo hora interno. 3; Calcular revenue, margen bruto y margen contribución.; FIN / SYS; financial _metrics; Usar fórmula estándar. 4; Identificar clientes no rentables o con soporte excesivo.; FIN / DIR; admin _dashboard; Definir acción. 5; Revisar candidatos a upgrade por uso 80-100% o >100%.; AM / FIN; billing _usage; Acción comercial. 6; Registrar decisiones y responsables.; DIR / OPS; weekly _finance _notes; Seguimiento la semana siguiente. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Actualizar costos; FIN; FIN; TECH, OPS; DIR Actualizar soporte por cliente; SUP / FIN; FIN; OPS; DIR Calcular rentabilidad; FIN / SYS; FIN; DIR; AM Definir acciones por cliente; DIR / AM; DIR; FIN, PO; OPS Ejecutar upgrade/corrección; AM / OPS; AM; FIN; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No evaluar margen solo por hosting. Chatwoot incremental y soporte humano deben incluirse. Clientes Growth/Scale con costos altos deben revisarse para upgrade/Enterprise. | DOC-01 §Controles mínimos |
| 2 | P24. Revisión mensual SaaS metrics, pricing y salud de cartera | *Campo**; **Detalle** Objetivo; Controlar crecimiento, retención, expansión, contracción y unit economics del SaaS. Disparador; Cierre mensual. Entrada; MRR, ARR, ARPA, churn, expansion MRR, contraction MRR, clientes activos, at _risk, tickets y rentabilidad. Salida / DoD; Reporte mensual de salud SaaS y decisiones de producto, pricing, soporte y ventas. Frecuencia; Mensual. | DOC-01 §P24. Revisión mensual SaaS metrics, pricing y salud de cartera |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Cerrar base de clientes activos y estados del mes.; OPS / FIN; companies / subscriptions; Evitar contar cuentas no activas como MRR real. 2; Calcular MRR, ARR, ARPA, churn, expansion y contraction.; FIN / SYS; saas _metrics; Usar fórmulas consistentes. 3; Revisar cohortes: nuevos, renovados, at _risk, cancelados.; AM / FIN; admin _dashboard; Conectar datos con causas. 4; Analizar tickets, uso y rentabilidad por plan.; DIR / PO; support / financial _metrics; Detectar fricción de producto o plan mal diseñado. 5; Tomar decisiones: límites, pricing, soporte, roadmap, automatización.; DIR; monthly _review; Priorizar margen y escalabilidad. 6; Comunicar acciones a equipo.; DIR / OPS; internal _notes; Responsables y deadlines. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Cerrar base mensual; OPS / FIN; FIN; AM; DIR Calcular SaaS metrics; FIN / SYS; FIN; DIR; Equipo interno Analizar salud cartera; DIR / AM; DIR; FIN, PO; OPS Definir decisiones; DIR; DIR; PO, FIN, AM; Equipo interno Ejecutar seguimiento; OPS; DIR; AM, TECH, SUP; FIN | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Separar MRR activo de cuentas pending/onboarding no operativas si no corresponde. Churn y downgrade deben registrar motivo. Toda decisión de pricing debe contrastarse con costos reales. | DOC-01 §Controles mínimos |
| 2 | P25. Gestión de ambientes, herramientas y costos técnicos | *Campo**; **Detalle** Objetivo; Mantener operación técnica controlada en desarrollo, staging y producción con costos visibles. Disparador; Alta de plataforma, nuevo cliente, nueva integración, aumento de volumen o revisión de costos. Entrada; Frontend, backend/API, Supabase, n8n, Chatwoot, WhatsApp, LLM, monitoring, backups y dominios. Salida / DoD; Ambientes definidos, herramientas activas, costos validados y responsable técnico/financiero asignado. Frecuencia; Mensual y por cambio técnico relevante. | DOC-01 §P25. Gestión de ambientes, herramientas y costos técnicos |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Mantener inventario de herramientas y ambientes.; TECH / FIN; technical _inventory; Dev, staging/QA y producción. 2; Validar costos fijos de plataforma.; FIN / TECH; costs _sheet; Hosting, DB, n8n, Chatwoot, monitoring, backups. 3; Validar costos marginales por cliente.; FIN / TECH; company _costs; WhatsApp, IA, storage, n8n, Chatwoot incremental. 4; Revisar límites de uso por plan.; PO / FIN; plans; Evitar que Starter/Growth destruyan margen. 5; Revisar seguridad, backups y monitoring.; TECH; monitoring / backup _logs; Producción requiere control mínimo. 6; Reportar desviaciones de costo a Dirección.; FIN; monthly _review; Acciones de pricing/automatización. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Inventariar herramientas; TECH; TECH; FIN; DIR Validar costos fijos; FIN; FIN; TECH; DIR Validar costos marginales; FIN / TECH; FIN; OPS; DIR Definir límites de uso; PO / FIN; DIR; AM, TECH; OPS Mantener backups/monitoring; TECH; TECH; OPS; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Producción no debe compartir credenciales/datos con desarrollo. Costos por cliente deben medirse desde MVP. Backups deben probarse, no solo existir. | DOC-01 §Controles mínimos |
| 2 | P26. Auditoría, seguridad y cambios críticos | *Campo**; **Detalle** Objetivo; Asegurar que cambios sensibles de estado, plan, pago, permisos y datos queden controlados y trazables. Disparador; Cualquier cambio manual o automático crítico en plataforma. Entrada; Usuario interno, entidad afectada, valor anterior, valor nuevo, motivo, timestamp. Salida / DoD; Registro en audit _logs, permiso validado y cambio ejecutado o bloqueado. Frecuencia; Continuo. | DOC-01 §P26. Auditoría, seguridad y cambios críticos |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Definir lista de acciones críticas auditables.; PO / TECH; audit _policy; Pagos, planes, estados, tickets críticos, costos, cancelaciones, permisos. 2; Validar permisos antes de ejecutar acción.; SYS; middleware / RBAC; Mínimo privilegio. 3; Registrar cambio con before/after, usuario y fecha.; SYS; audit _logs; No editable por usuarios comunes. 4; Mostrar historial a roles internos autorizados.; SYS; admin _dashboard; Transparencia operativa. 5; Revisar auditoría ante incidentes o reclamos.; OPS / TECH; audit _logs; Resolver disputas de pago/plan/estado. 6; Ajustar permisos si se detecta abuso o error.; DIR / OPS / TECH; internal _users; Cierre de brechas. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Definir acciones auditables; PO / TECH; DIR; FIN, OPS; Equipo interno Validar permisos; SYS; TECH; OPS; DIR Registrar audit log; SYS; TECH; OPS; DIR Revisar auditoría; OPS / TECH; OPS; FIN, AM; DIR Ajustar permisos; OPS / TECH; DIR; PO; Equipo interno | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | No usar usuarios compartidos para acciones críticas. Facturación y costos solo para roles autorizados. Toda aprobación/rechazo de pago debe ser auditable. | DOC-01 §Controles mínimos |
| 2 | P27. Migración futura de soporte a WhatsApp general y chatbot | *Campo**; **Detalle** Objetivo; Escalar el soporte cuando los grupos individuales de WhatsApp ya no sean sostenibles. Disparador; Más de 20 clientes, alto volumen de soporte, pérdida de trazabilidad o decisión operativa. Entrada; Base de conocimiento, tickets históricos, FAQs, videos, canal oficial WhatsApp y reglas de escalamiento. Salida / DoD; Clientes migrados a canal oficial, grupos archivados y soporte centralizado con ticketing/chatbot según fase. Frecuencia; Una vez al superar umbral operativo; luego mantenimiento continuo. | DOC-01 §P27. Migración futura de soporte a WhatsApp general y chatbot |
| 3 | Paso a paso operativo | *#**; **Actividad**; **Responsable primario**; **Registro / sistema**; **Control operativo** 1; Definir fecha y alcance de migración.; DIR / OPS; migration _plan; No improvisar con clientes activos. 2; Preparar canal oficial y flujo de ticketing.; TECH / SUP; support _channels; Validar recepción, mensajes y escalamiento. 3; Comunicar cambio a cada cliente.; AM / SUP; WhatsApp / email; Explicar que no habrá grupo general compartido. 4; Archivar grupos individuales cuando aplique.; SUP; support _channels; Mantener historial necesario. 5; Activar chatbot de soporte cuando base de conocimiento esté madura.; TECH / PO; support _bot; Entrenar con FAQs, tutoriales, facturación y troubleshooting. 6; Medir reducción de tiempo de respuesta y tickets repetidos.; SUP / OPS; support _metrics; Ajustar base de conocimiento. | DOC-01 §Paso a paso operativo |
| 3 | RACI por actividad | *Actividad**; **R**; **A**; **C**; **I** Decidir migración; DIR; DIR; OPS, SUP; AM, FIN Preparar canal oficial; TECH / SUP; OPS; PO; AM Comunicar a clientes; AM / SUP; AM; OPS; CLI-G Archivar grupos; SUP; SUP; OPS; AM Implementar chatbot; TECH / PO; PO; SUP; DIR Medir impacto; SUP / OPS; OPS; PO; DIR | DOC-01 §RACI por actividad |
| 3 | Controles mínimos | Nunca crear grupo general con todos los clientes. El canal oficial debe crear trazabilidad. Chatbot solo cuando la base de conocimiento sea suficientemente confiable. | DOC-01 §Controles mínimos |
| 1 | 5. Checklists maestros | Sección estructural sin texto narrativo adicional. | DOC-01 §5. Checklists maestros |
| 2 | 5.1 Checklist de cuenta lista para alta | Pago aprobado y aceptación legal registrada. Empresa y usuario principal creados con permisos correctos. Workspace/proyecto creado y asociado a company _id. Canales conectados o estado de integración documentado. Embudo, estados comerciales y definición de SQL configurados. Contexto empresarial cargado. Reportes críticos activos: gerencial, operación comercial, rendimiento de equipo y calidad de leads. Filtros por canal y fecha probados. Exportación de reportes probada. Módulo Tutoriales + FAQs visible. Grupo de WhatsApp por empresa creado si aplica. Link de acceso validado antes de enviarlo al cliente. | DOC-01 §5.1 Checklist de cuenta lista para alta |
| 2 | 5.2 Checklist de ticket válido | Empresa asociada. Módulo o área afectada. Categoría. Prioridad P0-P3. Estado. Responsable asignado. SLA due date. Descripción clara. Evidencia: captura, link, conversación, log o ejemplo. Resolución final y aprendizaje marcado: FAQ, video, bug, mejora UX o no aplica. | DOC-01 §5.2 Checklist de ticket válido |
| 2 | 5.3 Checklist de cierre mensual | Billing records revisados. Pagos pendientes y vencidos actualizados. SQLs incluidos, usados, extras y cargos revisados. MRR, ARR y ARPA calculados. Churn, downgrades, upgrades y expansion MRR registrados. Costos por cliente actualizados. Rentabilidad por cliente revisada. Clientes at _risk con responsable y acción. Decisiones de pricing/límites/backlog documentadas. | DOC-01 §5.3 Checklist de cierre mensual |
| 1 | 6. Definition of Done global del MVP operativo | Cada proceso crítico tiene responsable, accountable, estado y registro. El pago inicial bloquea correctamente el acceso operativo hasta aprobación manual. La alta de cliente solo ocurre con checklist técnico completo. El cliente puede entender dashboard, facturación, SQLs, soporte y Centro de Ayuda. Los grupos de WhatsApp por empresa existen solo como canal de conversación, no como sistema oficial. Todo caso relevante queda registrado como ticket interno. Los cambios de plan y cancelaciones no se ejecutan automáticamente en MVP; se registran, revisan y auditan. Simplia puede calcular rentabilidad por cliente y detectar cuentas no rentables. Los eventos críticos y cambios manuales quedan en audit _logs. El equipo puede revisar operación diaria, finanzas semanales y métricas SaaS mensuales. Documento operativo interno \| Versión 1.0 | DOC-01 §6. Definition of Done global del MVP operativo |

### Dictamen

El contenido de DOC-01 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 16. DOC-02 - SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md

**Propósito:** Estandarizar la experiencia desde la cuenta configurada hasta el uso recurrente mediante alta guiada, videos y rutinas.

**Estado actual:** El onboarding BRE y la activación técnica existen; la capacitación estructurada, el Centro de Ayuda y los contenidos no existen como módulo ni como activos publicados.

**Iniciativas relacionadas:** INI-02 e INI-03

### Conclusiones principales
- La alta debe ocurrir con la cuenta técnicamente lista.
- La reunión de 45-60 minutos es parte del MVP y debe dejar una rutina diaria/semanal/mensual.
- Los videos deben cubrir la navegación y los módulos críticos.
- El soporte humano se reserva para casos específicos.

### Solapamientos

Se complementa con DOC-08 y DOC-11 para ayuda, y con DOC-07/DOC-13 para soporte.

### Contradicciones o adaptación requerida

Una versión define 10 videos, mientras los documentos posteriores consolidan 12.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | *SIMPLIALEADS** *Customer Journey Experience MVP** Alta de cliente, uso del dashboard, tutoriales y FAQs *Version MVP no interactiva** El modulo de ayuda se implementa como una biblioteca estatica de videos y FAQs. La adopcion inicial depende de una reunion de alta estructurada y videos que cubran aproximadamente el 90% del uso operativo de la plataforma. *Documento**; Customer Journey Experience MVP - SimpliaLeads *Producto**; SimpliaLeads *Alcance**; Alta de cliente, primer uso, uso recurrente del dashboard, tutoriales y FAQs *Tipo**; Documento tecnico funcional *Version**; 1 .0 MVP *Fecha**; Julio 2026 *Estado**; Borrador formal para validacion interna | DOC-02 §Introducción y control |
| 1 | 1. Proposito del documento | Este documento define el Customer Journey Experience MVP para la alta de clientes en SimpliaLeads y el uso inicial del dashboard. El objetivo es estandarizar la experiencia de activacion, reducir friccion operativa y asegurar que el cliente pueda operar la plataforma con autonomia basica despues de una reunion de alta y una biblioteca de videos de ayuda. Definir el recorrido del cliente desde cuenta configurada hasta uso recurrente. Establecer la estructura minima de reunion de alta. Definir los videos minimos necesarios para explicar el 90% del uso de la plataforma. Documentar el rol del modulo de Tutoriales y FAQs dentro del MVP. Alinear a producto, implementacion, soporte y comercial sobre una experiencia unica de alta. | DOC-02 §1. Proposito del documento |
| 1 | 2. Alcance del MVP | El MVP no contempla tutoriales interactivos, tooltips dinamicos, checklists automáticos dentro de la interfaz ni validaciones de progreso por usuario. La experiencia se resuelve con assets estaticos, procesos humanos y una biblioteca de ayuda clara. *Incluye**; Reunion de alta, guia de uso del dashboard, videos por modulo, FAQs basicas, soporte puntual y criterios de exito de adopcion. *No incluye**; Tours interactivos, gamificacion, tracking granular de progreso, certificaciones internas, chat de soporte dentro del modulo o personalizacion automatica por rol. *Principio MVP**; Primero documentar y explicar bien. Luego medir dudas repetidas para decidir que se automatiza. | DOC-02 §2. Alcance del MVP |
| 1 | 3. Principios de experiencia | **Alta guiada:** ningun cliente debe recibir acceso sin una reunion inicial o explicacion grabada equivalente. **Videos primero:** ante una duda de uso, el primer recurso debe ser el video del modulo correspondiente. **Soporte como excepcion:** el soporte humano debe enfocarse en errores, casos especificos o cambios de configuracion, no en repetir explicaciones basicas. **Lenguaje operativo:** cada modulo debe explicarse desde la pregunta de negocio que responde, no solo desde sus componentes visuales. **Ritual de uso:** el cliente debe salir sabiendo que revisar diario, semanal y mensualmente. | DOC-02 §3. Principios de experiencia |
| 1 | 4. Actores involucrados | *Actor**; **Responsabilidad**; **Momento critico** *Implementacion Simplia**; Configurar cuenta, validar datos, preparar reunion de alta y grabacion.; Antes y durante la alta *Account Manager / Comercial**; Alinear expectativas, explicar valor, coordinar dudas y seguimiento.; Alta y primera semana *Soporte Simplia**; Resolver problemas tecnicos o dudas que no se resuelven con videos/FAQs.; Post-alta *Gerencia cliente**; Interpretar resultados, revisar estrategia, embudo, calidad, tendencias y reportes. Gestionar seguimiento, revisar conversaciones, cambiar estados y registrar ventas. Analizar calidad, origen de leads, campanas y motivos de descalificacion.; Semanal / mensual | DOC-02 §4. Actores involucrados |
| 1 | 5. Journey Map MVP | El journey se estructura como un flujo de adopcion asistida. La plataforma no intenta ensenar todo por si sola en esta fase; Simplia acompana la alta y deja videos como referencia permanente. *Flujo macro** Cuenta configurada -> invitacion a reunion de alta -> reunion de alta -> primer login -> videos de ayuda -> primer uso operativo -> soporte puntual -> uso recurrente. *Etapa**; **Momento**; **Experiencia del cliente**; **Responsabilidad Simplia**; **Entregable MVP** *1. Cuenta configurada**; Pre-alta; El cliente aun no opera, pero su workspace queda listo.; Configurar empresa, usuarios, canales, embudo, reportes y contexto.; Checklist interno de cuenta lista *2. Invitacion**; Antes del uso; Recibe fecha, link de reunion y objetivo de la sesion.; Agendar reunion y pedir asistencia de gerencia/operacion.; Mensaje de invitacion *3. Reunion de alta**; Dia 0; Recibe explicacion completa del dashboard.; Guiar recorrido por modulos y grabar sesion.; Grabacion + acceso *4. Primer login**; Dia 0-1; Entra a la plataforma con instrucciones claras.; Verificar acceso y redirigir a videos basicos.; Link plataforma + pagina de ayuda Cuando termine los pagos y todo onbarding, se abre un cale... | DOC-02 §5. Journey Map MVP |
| 1 | 6. Checklist tecnico previo a la alta | La reunion de alta debe ocurrir solo cuando la cuenta se encuentre operativamente lista. La experiencia se deteriora si el cliente entra a una plataforma incompleta o sin datos base. Workspace/empresa creado correctamente. Usuarios creado y permisos asignados. Canales conectados (ESTO SE HACE EN ESTA REUNIÓN) (VIDEO CON ANTICIPACION PIDIENDO QUE PREPAREN ESTO) o estado de integracion documentado. Embudo y estados comerciales configurados. Definicion de SQL ESTANDAR. Contexto empresarial configurado. Reportes criticos activos: gerencial, operacion comercial, rendimiento equipo y calidad leads. Prueba de filtros por canal y rango de fechas. Prueba de exportacion de reportes. Modulo Tutoriales + FAQs publicado. Link de acceso validado antes de enviarlo al cliente. CHECKLIST POR REALIZAR POR OPERADOR (JUSTIN) | DOC-02 §6. Checklist tecnico previo a la alta |
| 1 | 7. Reunion de alta MVP | *Duracion recomendada**; 45 a 60 minutos. *Formato**; Videollamada grabada con pantalla compartida. *Objetivo**; Que el cliente entienda como leer el dashboard, que revisar por perfil y donde encontrar videos/FAQs. *Participantes cliente**; Gerencia, responsable comercial, usuario operativo y marketing si aplica. *Participantes Simplia**; Implementacion *JUSTIN y Account Manager *LUKAS O JOSÉ. *Bloque**; **Tiempo**; **Contenido**; **Resultado esperado** *1. Contexto general**; 5 min; Que es SimpliaLeads y que problema resuelve.; Cliente entiende el proposito del sistema. *2. Navegacion general**; 5 min; Barra superior, modulos, filtros, fechas, actualizar, exportar.; Cliente sabe moverse y filtrar. *3. Vista gerencial**; 10 min; Estrategia, Embudo, Tendencias y Calidad.; Gerencia entiende salud comercial. *4. Vista operativa**; 10 min; Operacion, Seguimiento, Conversaciones y Rendimiento Humano. AÑADIR CAPI (VIDEO EXPLICATIVO CON ANTELACIÓN); Equipo sabe que hacer todos los dias. *5. Reportes**; 5 min; Reportes criticos, formatos y perfiles de uso.; Cliente sabe que reporte descargar. *6. Tutoriales + FAQs**; 5 min; Ubicacion de videos, FAQs y soporte.; Cliente sabe autogestiona... | DOC-02 §7. Reunion de alta MVP |
| 1 | 8. Journey de uso del dashboard | Cada modulo debe explicarse desde la pregunta que responde. Esta estructura debe usarse tanto en la reunion de alta como en los videos. *Modulo**; **Pregunta de negocio**; **Debe explicar**; **Frecuencia** *Estrategia**; Como esta funcionando mi negocio comercialmente?; Leads, calificados, citas, cierres/ventas, conversion a cita, ganancia mensual y total.; Semanal *Embudo**; Donde se estan quedando mis leads?; Tasa de calificacion, conversion a cita, conversion a venta y cuellos de botella.; Semanal *Operacion**; Mi equipo esta respondiendo y gestionando bien?; Tiempo promedio de respuesta, leads sin respuesta, leads con responsable y desempeno por responsable.; Diario / semanal *Seguimiento**; Que leads necesitan accion humana hoy?; Cola diaria, cambio de estados, historial y registro de venta manual.; Diario *Rendimiento Humano**; Que tan bien convierte mi equipo humano?; Citas por humano, ventas exitosas, total vendido, ticket promedio y conversion.; Semanal *Tendencias**; Que patrones se repiten en leads y ventas?; Origen de leads, picos de ingreso, campanas y motivos de descalificacion.; Semanal / mensual | DOC-02 §8. Journey de uso del dashboard |
| 1 | 9. Modulo Tutoriales + FAQs MVP | Para el MVP, el modulo de ayuda sera una pagina estatica dentro de la plataforma. No requiere estados de progreso, busqueda avanzada ni componentes interactivos. Debe estar ordenado por perfil de usuario y por modulo del dashboard. Header: Tutoriales y FAQs - Aprende a usar SimpliaLeads con videos cortos por modulo. Bloque Empieza aqui: bienvenida, navegacion general y ruta recomendada por perfil. Bloque Para gerencia: Estrategia, Embudo, Tendencias, Calidad y Reportes. Bloque Para operacion: Seguimiento, Conversaciones, Operacion y Rendimiento Humano. Bloque FAQs: preguntas frecuentes agrupadas por modulo. Bloque soporte: instrucciones para contactar soporte con modulo, descripcion y captura de pantalla. | DOC-02 §9. Modulo Tutoriales + FAQs MVP |
| 1 | 10. Videos minimos requeridos | El MVP debe incluir 10 videos base. En conjunto, estos videos deben cubrir aproximadamente el 90% del uso normal de la plataforma. La duracion total sugerida es de 40 a 50 minutos. VIDEOS A MANDAR ANTES EN EL MAIL O POR EL GRPO DE WPP CONECTAR CUENTAS (que tener listo) y CAPI (token listo) *#**; **Video**; **Duracion**; **Perfil**; **Prioridad**; **Objetivo** 1; **Bienvenida a SimpliaLeads**; 2-3 min; Todos; Critica; Valor, alcance y perfiles de uso. 2; **Navegacion, filtros y fechas**; 3-4 min; Todos; Critica; Moverse, filtrar, actualizar y exportar. 3; **Como leer Estrategia**; 4-5 min; Gerencia; Alta; Leer KPIs ejecutivos del negocio. 4; **Como leer Embudo**; 4-5 min; Gerencia / marketing; Alta; Detectar perdida por etapa. 5; **Como usar Operacion**; 4-5 min; Operacion; Alta; Controlar tiempos y responsables. 6; **Como usar Seguimiento**; 5-6 min; Comercial; Critica; Gestionar cola y estados. 7; **Como usar Conversaciones**; 5-6 min; Comercial / operacion; Critica; Buscar, auditar y registrar venta. 8; **Como leer Rendimiento Humano**; 4-5 min; Gerencia / comercial; Media; Medir citas, ventas y conversion. | DOC-02 §10. Videos minimos requeridos |
| 1 | 11. Especificacion tecnica de cada video | Sección estructural sin texto narrativo adicional. | DOC-02 §11. Especificacion tecnica de cada video |
| 2 | 1. Bienvenida a SimpliaLeads | *Objetivo:** Explicar el valor general del sistema y alinear expectativas. Que es SimpliaLeads: tablero de control comercial para leads, conversaciones, seguimiento, calidad y reportes. Que no es: no reemplaza totalmente la gestion humana ni garantiza ventas por si solo. Que perfiles lo usan: gerencia, operacion, comercial y marketing. Como se debe usar: diario para operacion, semanal para gerencia y mensual para decisiones comerciales. | DOC-02 §1. Bienvenida a SimpliaLeads |
| 2 | 2. Navegacion, filtros y fechas | *Objetivo:** Evitar interpretaciones incorrectas de datos por filtros mal aplicados. Barra superior, logo, estado de datos, salir. Menu de modulos: Estrategia, Embudo, Operacion, Seguimiento, Rendimiento Humano, Tendencias, Calidad, Conversaciones y Reportes. Filtro de canal: todos los canales versus canales especificos. Rango de fechas: como afecta todas las metricas. Boton actualizar, exportar y etiqueta Datos en vivo + historial. | DOC-02 §2. Navegacion, filtros y fechas |
| 2 | 3. Como leer Estrategia | *Objetivo:** Ensenar la lectura ejecutiva del negocio. Total leads, leads calificados, citas agendadas, cierres/ventas. Conversion a cita, ganancia mensual y ganancia total. Como interpretar cero datos. Que preguntas debe responder gerencia con este modulo. | DOC-02 §3. Como leer Estrategia |
| 2 | 4. Como leer Embudo | *Objetivo:** Explicar la conversion por etapas y los cuellos de botella. Embudo organico de conversion historico. Tasa organica de calificacion. Conversion pura a cita. Conversion organica a venta. Como detectar si el problema es captacion, calificacion, seguimiento o cierre. | DOC-02 §4. Como leer Embudo |
| 2 | 5. Como usar Operacion | *Objetivo:** Explicar control operativo diario/semanal. Tiempo promedio de respuesta. Leads sin respuesta. Leads con responsable. Desempeno por responsable. Como usar este modulo para corregir pendientes operativos. | DOC-02 §5. Como usar Operacion |
| 2 | 6. Como usar Seguimiento | *Objetivo:** Ensenar el modulo mas critico para accion diaria. Que es la cola de trabajo diaria. Como buscar leads dentro de la cola. Como revisar historial de mensajes. Como cambiar estado del lead. Cuando pasar a cita agendada. Cuando registrar una venta manual. Como limpiar pendientes del dia. | DOC-02 §6. Como usar Seguimiento |
| 2 | 7. Como usar Conversaciones | *Objetivo:** Mostrar como auditar casos y revisar historial completo. Listado de conversaciones. Busqueda por ID, nombre, numero u otro dato disponible. Columnas clave: lead, canal, numero, producto, estado, historial, URL, fecha de ingreso. Cuando usar Conversaciones versus Seguimiento. Uso de Registrar Venta Manual desde el contexto de conversacion. | DOC-02 §7. Como usar Conversaciones |
| 2 | 8. Como leer Rendimiento Humano | *Objetivo:** Medir la gestion comercial ejecutada por personas. Citas agendadas por humano. Ventas exitosas y monto registrado. Total vendido y ticket promedio. Conversion desde seguimiento humano. Como usarlo para evaluar equipo y proceso. | DOC-02 §8. Como leer Rendimiento Humano |
| 2 | 9. Como leer Tendencias y Calidad | *Objetivo:** Unificar lectura de patrones, origen y calidad de leads. Origen de leads y comparacion por canal. Picos de ingresos. Campanas y motivos de descalificacion. Puntaje promedio, leads calientes y leads frios. Filtros de calidad por campana, estado, responsable y nivel. Como traducir estos datos a decisiones de marketing. | DOC-02 §9. Como leer Tendencias y Calidad |
| 2 | 10. Como descargar y usar Reportes | *Objetivo:** Estandarizar el uso de reportes por perfil. Reporte Gerencial: KPIs, embudo y tendencia comercial. Reporte Operacion Comercial: seguimiento, calidad y conversaciones. Reporte Rendimiento Equipo: desempeno humano y conversion. Reporte Calidad Leads: calidad, origen y estrategia de campanas. Formatos PDF, Excel y CSV. Como descargar, compartir y archivar reportes. | DOC-02 §10. Como descargar y usar Reportes |
| 1 | 12. FAQs minimas del MVP | Las FAQs deben ser simples, accionables y conectadas con los videos. El objetivo no es reemplazar el soporte, sino reducir dudas repetidas de uso basico. | DOC-02 §12. FAQs minimas del MVP |
| 2 | Acceso y navegacion | *Donde ingreso a SimpliaLeads?** Desde el link enviado por el equipo de Simplia durante la alta. *Que hago si no puedo entrar?** Verifica correo, contrasena y conexion. Si persiste, contacta soporte con captura de pantalla. | DOC-02 §Acceso y navegacion |
| 2 | Filtros y fechas | *Por que cambian los numeros cuando cambio la fecha?** Porque las metricas se calculan segun el rango seleccionado. *Que significa Todos los canales?** Que el dashboard consolida la informacion de todos los canales conectados. | DOC-02 §Filtros y fechas |
| 2 | Datos vacios | *Por que veo todo en cero?** Puede deberse a filtros, falta de datos en el periodo, canal no conectado o leads todavia no sincronizados. *Que hago si no veo informacion?** Revisa fecha, canal, boton actualizar y luego contacta soporte si el problema persiste. | DOC-02 §Datos vacios |
| 2 | Seguimiento y conversaciones | *Que es la cola de trabajo diaria?** Es la lista de leads que requieren accion humana. *Cuando uso Conversaciones?** Cuando necesitas revisar historial, auditar un caso o buscar un lead especifico. | DOC-02 §Seguimiento y conversaciones |
| 2 | Ventas y reportes | *Cuando registro una venta manual?** Cuando la venta ocurrio fuera del flujo automatico y debe reflejarse en el dashboard. *Que reporte debe ver gerencia?** El Reporte Gerencial. *Que reporte debe ver marketing?** El Reporte Calidad Leads. | DOC-02 §Ventas y reportes |
| 1 | 13. Rutinas de uso recomendadas | *Perfil**; **Frecuencia**; **Ruta ideal**; **Resultado esperado** *Equipo comercial**; Diario; Seguimiento -> Conversaciones -> Registro de estado/venta; Sabe que leads atender y actualiza el sistema. *Responsable operativo**; Diario / semanal; Operacion -> Seguimiento -> Rendimiento Humano; Detecta pendientes, tiempos de respuesta y desempeno. *Gerencia**; Semanal; Estrategia -> Embudo -> Calidad -> Reportes; Entiende salud comercial y conversion. *Marketing**; Semanal / mensual; Calidad -> Tendencias -> Embudo -> Reporte Calidad Leads; Optimiza campanas y fuentes de leads. *Direccion**; Mensual; Estrategia -> Tendencias -> Reporte Gerencial; Toma decisiones de inversion, equipo y proceso. | DOC-02 §13. Rutinas de uso recomendadas |
| 1 | 14. Flujo de soporte MVP | **Paso 1:** cliente identifica una duda o problema. **Paso 2:** cliente revisa el video del modulo correspondiente. **Paso 3:** cliente revisa la FAQ relacionada. **Paso 4:** si no se resuelve, contacta soporte con modulo, descripcion y captura. *Uso basico**; Debe resolverse con video o FAQ. *Interpretacion de metrica**; Primero video/FAQ; si persiste, soporte o Account Manager. *Error tecnico**; Soporte directo con prioridad. *Cambio de configuracion**; Account Manager o implementacion segun alcance contratado. *Duda comercial**; Account Manager. | DOC-02 §14. Flujo de soporte MVP |
| 1 | 15. Metricas de exito del MVP | *Metrica**; **Objetivo sugerido**; **Interpretacion** *Clientes con reunion de alta completada**; 100%; Ningun cliente debe iniciar sin explicacion. *Clientes que reciben grabacion y videos**; 100%; Material disponible para consulta posterior. *Videos basicos vistos por usuario principal**; 80%+; Indicador inicial de autoservicio. *Primer uso de Seguimiento**; Semana 1; Adopcion operativa real. *Primer reporte descargado**; Semana 1; Valor visible para gerencia. *Tickets por dudas basicas repetidas**; Baja semana a semana; Indica calidad de videos y FAQs. *Cliente usando dashboard sin ayuda**; Semana 2; Senal de adopcion MVP. | DOC-02 §15. Metricas de exito del MVP |
| 1 | 16. Definicion de MVP terminado | Existe un guion estandarizado de reunion de alta de 45 a 60 minutos. La cuenta no se entrega al cliente sin checklist interno completado. La pagina Tutoriales + FAQs esta publicada dentro de la plataforma. Existen 10 videos base grabados, editados y cargados. Cada modulo del dashboard tiene al menos una explicacion en video o FAQ. El cliente recibe link a la grabacion de alta y a los tutoriales. El canal de soporte esta definido y documentado. El equipo Simplia registra dudas repetidas para mejorar videos y FAQs. *Resumen ejecutivo** El MVP de experiencia de alta no busca automatizar el aprendizaje. Busca estandarizarlo. Simplia debe explicar el sistema en una reunion inicial, dejar videos que cubran el 90% del uso y reservar el soporte humano para dudas especificas, errores o cambios de configuracion. | DOC-02 §16. Definicion de MVP terminado |

### Dictamen

El contenido de DOC-02 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 17. DOC-03 - SimpliaLeads_Costos_Estimados_Tecnicos_Final.md

**Propósito:** Estimar costos fijos, marginales y variables y convertirlos en una agenda de validación técnica y financiera.

**Estado actual:** El modelo de precios y metering existe, pero no existe una contabilidad completa de costo por organización, soporte, IA, n8n y margen de contribución.

**Iniciativas relacionadas:** INI-07

### Conclusiones principales
- El soporte humano y los consumos variables pueden destruir el margen.
- Los costos deben medirse por cliente y por plan desde el MVP.
- Los ambientes, backups, monitoring y costos reales necesitan validación.
- El documento es una hipótesis financiera, no evidencia contable.

### Solapamientos

Alimenta DOC-09 y los procesos P23-P25 de DOC-01.

### Contradicciones o adaptación requerida

Contiene precios antiguos y supuestos de OpenAI/Chatwoot que deben contrastarse con producción.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | *SimpliaLeads SaaS** *Documento de Costos Estimados por Cliente y Validacion Tecnica** Version final para equipo tecnico *Campo**; **Detalle** Proyecto; SimpliaLeads SaaS Proposito; Validar costos fijos de plataforma, costos marginales por cliente y costos variables por uso. Planes considerados; Starter desde $149, Growth $499, Scale $999, Enterprise custom. Supuesto clave; Chatwoot incremental fijo: $19 por cliente activo. Comision de pagos; 5% del cargo cobrado. | DOC-03 §Introducción y control |
| 1 | 1. Objetivo del documento | Este documento estima los costos tecnicos y operativos de SimpliaLeads SaaS bajo tres escenarios: Light, Realista y Caro. Su objetivo es que el equipo tecnico valide cada supuesto, corrija los valores y confirme que el modelo de pricing puede sostener la operacion real de la plataforma. Confirmar cuanto cuesta mantener la plataforma activa. Confirmar cuanto cuesta agregar un cliente adicional. Separar costos fijos, marginales por cliente y variables por uso. Validar herramientas y ambientes de desarrollo, staging y produccion. Corregir supuestos antes de cerrar pricing definitivo y break-even. | DOC-03 §1. Objetivo del documento |
| 1 | 2. Pricing comercial base | *Plan**; **Precio mensual base**; **Uso esperado** Starter; Desde $149; Cliente pequeno / bajo volumen Growth; $499; Cliente principal / operacion normal Scale; $999; Cliente grande / mayor volumen Enterprise; Custom; Alto volumen, integraciones o SLA especial *Concepto**; **Supuesto** Comision boton de pagos; 5% del cobro Cobro base; Al inicio del mes Sobrecargos; Al final del mes Alertas de uso; 70%, 90% y 100% IVA; Validar si el precio se presenta con o sin IVA Chatwoot incremental; $19 por cliente activo | DOC-03 §2. Pricing comercial base |
| 1 | 3. Stack tecnico considerado | *Capa**; **Plataforma / herramienta**; **Uso dentro de SimpliaLeads** Frontend SaaS; App web propia; Login, onboarding, dashboard cliente Backend / API; Backend propio; Logica de negocio, multi-tenant, usuarios, planes y limites Base de datos; Supabase / Postgres; Clientes, leads, mensajes, auditoria y configuracion Automatizacion; n8n; Flujos, webhooks, integraciones, alertas y procesos internos Inbox / CRM conversacional; Chatwoot; Bandeja de atencion, conversaciones, agentes y cuentas WhatsApp; Meta WhatsApp Business Platform; Canal principal de conversacion con leads IA / LLM; OpenAI / Claude / proveedor LLM; Clasificacion, scoring, respuestas, normalizacion y resumenes Analytics / BI; Looker Studio / Metabase / dashboard propio; KPIs por cliente y plataforma Storage; Supabase Storage / S3 / GCS; Archivos, logs exportables, evidencias y adjuntos Monitoring; Sentry / logs cloud / uptime monitoring; Errores, fallos y alertas tecnicas Hosting; Cloud Run / VPS / Render / Railway / AWS / GCP; Backend, workers y servicios internos Seguridad / DNS; Cloudflare; DNS, SSL, WAF basico y reglas de seguridad | DOC-03 §3. Stack tecnico considerado |
| 1 | 4. Ambientes tecnicos considerados | *Ambiente**; **Uso**; **Componentes incluidos** Desarrollo; Construir nuevas funciones sin afectar clientes reales.; Frontend dev, backend dev, DB dev con datos dummy, n8n dev, Chatwoot dev opcional, WhatsApp sandbox, API key IA limitada y logs basicos. Staging / QA; Probar flujos antes de produccion.; Frontend staging, backend staging, DB staging, n8n staging, Chatwoot staging, numero de prueba, API key IA separada, logs y backups recomendados. Produccion; Ambiente usado por clientes reales.; Frontend prod, backend prod, DB prod, n8n prod, Chatwoot prod, WhatsApp prod, IA prod, logs, backups, monitoring y seguridad obligatoria. | DOC-03 §4. Ambientes tecnicos considerados |
| 1 | 5. Separacion correcta de costos | *Tipo de costo**; **Definicion**; **Incluye** Costo fijo de plataforma; Existe aunque no se agregue ningun cliente nuevo.; Frontend, backend, base de datos, n8n, Chatwoot, monitoring, logs, backups, storage base, email base, Cloudflare, dashboard BI, admin interno, CI/CD, soporte tecnico base y mantenimiento preventivo. Costo marginal por cliente adicional; Aparece o aumenta al agregar un cliente nuevo.; WhatsApp, IA/LLM, DB/storage incremental, n8n incremental, Chatwoot incremental, reporting, logs, email incremental, soporte, mantenimiento, customer success y comision de pagos. Costo variable por uso; Crece segun el consumo real del cliente.; Leads procesados, mensajes de WhatsApp, categoria de mensajes, tokens, ejecuciones n8n, archivos, logs, reportes, cambios solicitados y horas de soporte. | DOC-03 §5. Separacion correcta de costos |
| 1 | 6. Escenario Light | Escenario para operar un MVP eficiente, con pocos clientes, bajo volumen, infraestructura compartida y poco soporte humano. *Variable**; **Supuesto Light** Clientes activos; 1 a 5 Leads mensuales totales; 500 a 1,500 Ambientes; Dev + staging basico + produccion Automatizacion; Alta Soporte tecnico; Bajo Complejidad; Baja Plan tipico; Starter Precio tipico; $149 | DOC-03 §6. Escenario Light |
| 2 | 6.1 Costo fijo mensual de plataforma - Light | *Categoria**; **Plataforma / herramienta**; **Costo mensual estimado** Frontend hosting; Vercel / Cloudflare Pages / similar; $0 - $20 Backend produccion; VPS / Render / Railway / Cloud Run basico; $20 - $60 Backend staging/dev; Instancias pequenas o compartidas; $10 - $30 Base de datos produccion; Supabase Pro minimo; $25 - $50 Base de datos dev/staging; Free o proyecto adicional; $0 - $20 n8n produccion; Self-hosted o cloud starter; $15 - $60 n8n dev/staging; Self-hosted mismo servidor o instancia pequena; $0 - $20 Chatwoot produccion; Costo base operativo; $20 - $80 Chatwoot dev/staging; Self-hosted o no separado; $0 - $20 Cloudflare / DNS / SSL; Cloudflare basico; $0 - $10 Logs / monitoring; Sentry free / basico; $0 - $30 Backups; Snapshots / storage basico; $5 - $20 Email transaccional; Resend / SendGrid basico; $0 - $20 Storage; Supabase / cloud storage; $0 - $10 GitHub / DevOps basico; GitHub free/team minimo; $0 - $10 Admin interno; Incluido en app propia; $0 - $20 Seguridad basica; Password policies, roles, backups; $0 - $20 *Concepto**; **Valor** Costo fijo tecnico mensual estimado; $95 - $480 | DOC-03 §6.1 Costo fijo mensual de plataforma - Light |
| 2 | 6.2 Costo marginal por cliente anadido - Light | *Categoria**; **Driver**; **Costo mensual por cliente** WhatsApp / Meta; Mensajes entregados / conversaciones; $5 - $25 IA / LLM; Tokens por lead y conversacion; $3 - $20 Supabase incremental; DB, storage, egress; $1 - $8 n8n incremental; Ejecuciones de workflows; $2 - $15 Chatwoot incremental; Cliente activo; $19 Reporting incremental; Dashboard + queries; $1 - $10 Logs incremental; Eventos / errores / trazas; $1 - $5 Email transaccional; Alertas y notificaciones; $0 - $5 Soporte operativo; 1-2 horas mensuales; $20 - $60 Mantenimiento tecnico; Ajustes menores; $10 - $40 *Concepto**; **Valor** Costo marginal sin comision; $62 - $207 Comision 5% sobre Starter $149; $7.45 Costo marginal total por cliente Starter; $69 - $214 | DOC-03 §6.2 Costo marginal por cliente anadido - Light |
| 2 | 6.3 Lectura financiera - Light | *Concepto**; **Valor** Precio Starter; $149 Costo marginal estimado objetivo; Idealmente menor a $90 Margen sano antes de plataforma; Minimo $50 - $60 Riesgo principal; Soporte humano y uso de WhatsApp/IA *Conclusion:** Starter solo funciona si esta muy limitado. No debe incluir soporte intensivo, integraciones, reportes personalizados ni cambios ilimitados. | DOC-03 §6.3 Lectura financiera - Light |
| 1 | 7. Escenario Realista | Escenario de operacion SaaS normal para clientes activos, con ambientes separados, monitoreo, backups, dashboard interno y soporte razonable. *Variable**; **Supuesto Realista** Clientes activos; 5 a 20 Leads mensuales totales; 3,000 a 12,000 Ambientes; Dev + staging + produccion separados Automatizacion; Alta, con soporte Soporte tecnico; Medio Complejidad; Media Plan tipico; Growth Precio tipico; $499 | DOC-03 §7. Escenario Realista |
| 2 | 7.1 Costo fijo mensual de plataforma - Realista | *Categoria**; **Plataforma / herramienta**; **Costo mensual estimado** Frontend produccion; Vercel / Cloudflare / similar; $20 - $50 Frontend dev/staging; Preview deployments / environments; $0 - $20 Backend produccion; Cloud Run / Render / Railway / VPS robusto; $80 - $250 Backend staging; Instancia separada; $20 - $80 Backend desarrollo; Instancia pequena; $10 - $40 Base de datos produccion; Supabase Pro + uso adicional; $50 - $150 Base de datos staging; Proyecto separado; $10 - $50 Base de datos desarrollo; Proyecto separado/free; $0 - $25 n8n produccion; Cloud Pro o self-hosted robusto; $60 - $200 n8n staging; Instancia separada; $20 - $60 n8n desarrollo; Instancia pequena; $0 - $30 Chatwoot produccion; Self-hosted robusto o cloud inicial; $80 - $250 Chatwoot staging/dev; Instancia pequena o compartida; $20 - $60 Cloudflare / DNS / SSL / WAF basico; Cloudflare; $5 - $25 Monitoring errores; Sentry Team / similar; $25 - $100 Uptime monitoring; Better Stack / UptimeRobot / similar; $0 - $30 Logs centralizados; Cloud logs / Sentry / Grafana; $20 - $100 Backups; DB snapshots + storage externo; $20 - $80 | DOC-03 §7.1 Costo fijo mensual de plataforma - Realista |
| 2 | 7.2 Costo marginal por cliente anadido - Realista | *Categoria**; **Driver**; **Costo mensual por cliente** WhatsApp / Meta; Mensajes entregados, plantillas, conversaciones; $20 - $80 IA / LLM; Clasificacion, respuesta, scoring, resumen; $15 - $60 Supabase incremental; DB, storage, egress, backups; $5 - $25 n8n incremental; Workflows por lead, retries, webhooks; $10 - $40 Chatwoot incremental; Cliente activo; $19 Reporting incremental; Dashboard, consultas, filtros; $5 - $25 Logs / monitoring incremental; Errores, trazas, eventos; $3 - $15 Email transaccional; Alertas y notificaciones; $1 - $10 Soporte operativo; 2-4 horas mensuales; $50 - $150 Mantenimiento tecnico; Flujos, prompts, bugs menores; $30 - $100 Customer success / revision; Reporte mensual, seguimiento; $20 - $80 *Concepto**; **Valor** Costo marginal sin comision; $178 - $604 Comision 5% sobre Growth $499; $24.95 Costo marginal total por cliente Growth; $203 - $629 | DOC-03 §7.2 Costo marginal por cliente anadido - Realista |
| 2 | 7.3 Lectura financiera - Realista | *Concepto**; **Valor** Precio Growth; $499 Costo marginal objetivo; Idealmente $250 - $320 Margen bruto objetivo antes de plataforma; $180 - $250 Riesgo principal; Soporte, mantenimiento tecnico, WhatsApp e IA *Conclusion:** Growth debe ser el plan principal, pero necesita limites claros. Si un cliente Growth cuesta mas de $350 al mes, el margen empieza a deteriorarse. Si cuesta mas de $400 al mes, probablemente debe pasar a Scale o Enterprise. | DOC-03 §7.3 Lectura financiera - Realista |
| 1 | 8. Escenario Caro | Escenario con clientes grandes, alto volumen, mas exigencia tecnica, mas soporte, mayor necesidad de estabilidad, monitoreo, backups y posible SLA. *Variable**; **Supuesto Caro** Clientes activos; 20 a 50+ Leads mensuales totales; 15,000 a 60,000+ Ambientes; Dev + staging + produccion robustos Automatizacion; Alta Soporte tecnico; Medio-alto Complejidad; Alta Plan tipico; Scale / Enterprise Precio tipico; $999+ | DOC-03 §8. Escenario Caro |
| 2 | 8.1 Costo fijo mensual de plataforma - Caro | *Categoria**; **Plataforma / herramienta**; **Costo mensual estimado** Frontend produccion; Vercel Pro / Cloudflare / similar; $50 - $150 Frontend dev/staging; Environments separados; $20 - $60 Backend produccion; Cloud Run / AWS / GCP autoscaling; $250 - $800 Backend staging; Instancia similar reducida; $80 - $250 Backend desarrollo; Instancia propia; $30 - $100 Workers / colas; Jobs, retries, procesamiento async; $80 - $300 Base de datos produccion; Supabase Pro escalado / Postgres dedicado; $150 - $600 Read replicas / performance; Si aplica; $50 - $300 Base de datos staging/dev; Proyectos separados; $30 - $120 n8n produccion; Cloud Business o self-hosted robusto; $200 - $800 n8n staging/dev; Instancias separadas; $50 - $200 Chatwoot produccion; Cloud Business o self-hosted robusto; $250 - $1,000 Chatwoot staging/dev; Instancia separada; $50 - $200 Cloudflare seguridad; WAF, reglas, rate limits; $20 - $250 Monitoring errores; Sentry Business / similar; $80 - $300 Logs centralizados; Logs, traces, retention; $100 - $500 Uptime / incident monitoring; Better Stack / PagerDuty basico; $20 - $150 Backups avanzados; Snapshots, retencion, restore testing; $80 - $300 | DOC-03 §8.1 Costo fijo mensual de plataforma - Caro |
| 2 | 8.2 Costo marginal por cliente anadido - Caro | *Categoria**; **Driver**; **Costo mensual por cliente** WhatsApp / Meta; Alto volumen de mensajes; $80 - $250 IA / LLM; Mas conversaciones, resumenes, clasificacion; $60 - $200 Supabase incremental; Mas registros, storage, backups; $20 - $80 n8n incremental; Mas ejecuciones, retries, errores; $30 - $120 Chatwoot incremental; Cliente activo; $19 Reporting incremental; Queries, dashboard, performance; $15 - $80 Logs / monitoring incremental; Mas eventos, trazas, retencion; $10 - $50 Email transaccional; Notificaciones, alertas, reportes; $5 - $25 Soporte operativo; 4-8 horas mensuales; $120 - $350 Mantenimiento tecnico; Cambios, prompts, bugs, integraciones menores; $80 - $250 Customer success / cuenta; Reuniones, reportes, seguimiento; $50 - $200 Gestion de incidentes; Prorrateo por cliente exigente; $20 - $100 *Concepto**; **Valor** Costo marginal sin comision; $509 - $1,724 Comision 5% sobre Scale $999; $49.95 Costo marginal total por cliente Scale; $559 - $1,774 | DOC-03 §8.2 Costo marginal por cliente anadido - Caro |
| 2 | 8.3 Lectura financiera - Caro | *Concepto**; **Valor** Precio Scale; $999 Costo marginal objetivo; Idealmente menor a $550 - $650 Margen bruto objetivo antes de plataforma; $350 - $450 Riesgo principal; Cliente grande operado como servicio personalizado *Conclusion:** Scale de $999 solo funciona si el uso esta limitado. Si el cliente requiere alto volumen, integraciones, SLA, cambios frecuentes o soporte intensivo, debe pasar a Enterprise. | DOC-03 §8.3 Lectura financiera - Caro |
| 1 | 9. Resumen ejecutivo de costos | *Escenario**; **Costo fijo estimado**; **Rango razonable esperado** Light; $95 - $480; $150 - $300 Realista; $500 - $2,250; $800 - $1,500 Caro; $2,255 - $9,680; $3,000 - $6,000 *Escenario**; **Plan tipico**; **Precio mensual**; **Costo marginal estimado** Light; Starter; $149; $69 - $214 Realista; Growth; $499; $203 - $629 Caro; Scale; $999; $559 - $1,774 *Escenario**; **Costo fijo plataforma**; **Costo marginal por cliente** Light; $225 / mes; $110 / cliente / mes Realista; $1,150 / mes; $300 / cliente / mes Caro; $4,500 / mes; $750 / cliente / mes | DOC-03 §9. Resumen ejecutivo de costos |
| 1 | 10. Formulas de validacion | *Formula**; **Calculo** Costo fijo mensual plataforma; Frontend prod/dev/staging + Backend prod/dev/staging + Base de datos prod/dev/staging + n8n prod/dev/staging + Chatwoot prod/dev/staging + Monitoring + Logs + Backups + Storage + Email transaccional + Cloudflare / seguridad + Dashboard BI + Admin interno + CI/CD + Soporte tecnico base Costo marginal por cliente; WhatsApp por cliente + IA por cliente + DB/storage incremental + n8n incremental + Chatwoot incremental + reporting incremental + logs incremental + soporte humano + mantenimiento tecnico + customer success + comision de pago Margen bruto por cliente; Precio mensual del plan - Costo marginal por cliente Margen bruto porcentual; Margen bruto por cliente / Precio mensual del plan Break-even de plataforma; Costo fijo mensual plataforma / Margen bruto por cliente SimpliaLeads SaaS - Documento de costos estimados para validacion tecnica | DOC-03 §10. Formulas de validacion |
| 1 | 11. Checklist de validacion tecnica | Los tecnicos deben completar la columna Estado con una de estas respuestas: Confirmado, Estimado, Incorrecto o Falta validar. La ultima columna debe incluir el valor corregido, comentario o evidencia tecnica. *Area**; **Pregunta de validacion**; **Valor actual asumido**; **Estado**; **Valor corregido / comentario** Arquitectura; La plataforma sera realmente multi-tenant?; Si; Pendiente Arquitectura; Cada cliente tendra tenant separado o configuracion dentro de una misma base?; Multi-tenant compartido; Pendiente Ambientes; Tendremos dev, staging y produccion separados?; Si; Pendiente Frontend; Donde se hosteara el frontend?; Vercel / Cloudflare / similar; Pendiente Backend; Donde se hosteara el backend?; Cloud Run / VPS / Render / Railway; Pendiente Backend; Se necesitan workers o colas separadas?; Si en realista/caro; Pendiente Supabase; Cuantos proyectos necesitamos?; Dev, staging, prod; Pendiente Supabase; El plan Pro alcanza para produccion inicial?; Si, validar; Pendiente Supabase; Cuanto pesa un lead completo con historial?; No definido; Pendiente Supabase; Cuanto storage genera cada 1,000 leads?; No definido; Pendiente | DOC-03 §11. Checklist de validacion tecnica |
| 1 | 12. Variables criticas que deben medirse desde el MVP | *Metrica**; **Por que importa** Costo por lead procesado; Define si el pricing por plan es rentable Costo por conversacion WhatsApp; Principal costo variable del canal Costo IA por lead; Controla consumo de tokens Ejecuciones n8n por lead; Controla costo de automatizacion Leads incluidos vs leads usados; Base para sobrecargos Mensajes enviados por lead; Base para pricing WhatsApp Horas de soporte por cliente; Principal riesgo oculto Cambios solicitados por cliente; Evita operar como agencia Incidentes tecnicos por cliente; Mide estabilidad y costo operativo Margen bruto por cliente; KPI financiero central Margen bruto por plan; Define pricing correcto Costo fijo de plataforma; Define break-even Costo marginal por cliente; Define escalabilidad | DOC-03 §12. Variables criticas que deben medirse desde el MVP |
| 1 | 13. Recomendacion final para tecnicos | La validacion tecnica debe responder cinco preguntas principales: Cuanto cuesta mantener SimpliaLeads activo cada mes en produccion real? Cuanto cuesta agregar un cliente nuevo sin considerar soporte excesivo? Cuanto cuesta procesar un lead completo desde entrada hasta cierre del flujo? Cuales costos suben con volumen y deben tener sobrecargos? Que parte del sistema sigue siendo manual y puede destruir margen? La rentabilidad de SimpliaLeads no depende solo del hosting. Depende principalmente de WhatsApp, IA, n8n, soporte humano, mantenimiento tecnico, nivel real de automatizacion y limites de uso por plan. *Regla financiera clave:** Starter debe ser limitado, Growth debe ser el plan principal, Scale debe tener limites claros y Enterprise debe existir para cualquier cliente con alto volumen, integraciones o soporte intensivo. SimpliaLeads SaaS - Documento de costos estimados para validacion tecnica | DOC-03 §13. Recomendacion final para tecnicos |

### Dictamen

El contenido de DOC-03 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 18. DOC-04 - SimpliaLeads_Customer_Journey_Modulo_Facturacion_MVP.md

**Propósito:** Definir cómo Gerencia comprende plan, ciclo, consumo, extras, historial, cambios y cancelación.

**Estado actual:** Existe el backend de suscripción, metering y cierres; no existe la pantalla cliente ni las solicitudes de cambio/cancelación.

**Iniciativas relacionadas:** INI-05

### Conclusiones principales
- La transparencia de consumo y próximo cobro evita reclamos.
- Cambios y cancelaciones deben ser solicitudes revisadas manualmente.
- El historial debe diferenciar estimación de monto final.
- Gerencia necesita estados comprensibles y acciones claras.

### Solapamientos

Es la capa de experiencia sobre DOC-10 y los procesos P16-P19.

### Contradicciones o adaptación requerida

Nombra objetos genéricos plans/subscriptions que ya tienen equivalentes organization_*.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SimpliaLeads \| Customer Journey - Facturacion MVP *SIMPLIA** *CONTROL COMERCIAL** *Customer Journey MVP Modulo de Facturacion** *(Lo llamamos ajustes??) y adentro dice facturación??)** Experiencia de Gerencia dentro del proceso de facturacion, consumo de SQLs, cambio de plan y cancelacion de suscripcion *Version del documento** Version 1.0 - MVP. Alcance: una empresa cuenta con un perfil inicial unico de Gerencia. Los pagos, cambios de plan y cancelaciones se gestionan con revision manual por parte de Simplia. *Campo**; **Detalle** Producto; SimpliaLeads Modulo; Facturacion dentro del dashboard Perfil inicial; Gerencia Tipo de documento; Customer Journey tecnico-funcional Objetivo; Definir la experiencia del cliente desde que revisa su facturacion hasta que entiende uso, cargos, cambios de plan, historial y cancelacion. | DOC-04 §Introducción y control |
| 1 | 1. Objetivo del Customer Journey | Este documento define el customer journey MVP del modulo interno de Facturacion de SimpliaLeads. El flujo esta disenado para que el perfil de Gerencia pueda entender su suscripcion, revisar su consumo mensual de SQLs, anticipar cargos adicionales, solicitar cambios de plan y cancelar la suscripcion sin depender de explicaciones manuales constantes. *Principio del MVP** El modulo no automatiza cobros complejos ni cambios instantaneos. Su objetivo principal es dar transparencia al cliente y permitir que Simplia mantenga control manual sobre pagos, aprobaciones, cambios de plan y cancelaciones durante la primera version. | DOC-04 §1. Objetivo del Customer Journey |
| 1 | 2. Alcance funcional | *Incluido en MVP**; **Fuera de alcance para MVP** Ver plan actual, precio, SQLs incluidos y costo por SQL extra.; Cobro automatico con tarjeta o pasarela integrada. Ver proxima fecha de pago y ciclo actual de facturacion.; Prorrateo automatico de upgrades o downgrades. Ver SQLs usados, restantes y extra generados en el ciclo.; Conciliacion bancaria automatica. Ver cargo adicional estimado y proximo cobro estimado.; Suspension automatica avanzada por mora. Solicitar upgrade, downgrade o cancelacion.; Cupones, creditos, descuentos dinamicos o multiples monedas. Consultar historial basico de pagos/facturas.; Multiples perfiles de facturacion o aprobadores por empresa. | DOC-04 §2. Alcance funcional |
| 1 | 3. Actores del proceso | *Actor**; **Rol dentro del journey**; **Permisos MVP** Gerencia del cliente; Usuario unico inicial por empresa. Consulta facturacion, uso, planes, cargos y solicita acciones.; Ver informacion, solicitar cambio de plan, solicitar cancelacion, contactar soporte. Sistema SimpliaLeads; Calcula uso de SQLs, muestra estimaciones, estados y alertas.; No aprueba pagos ni cambios automaticamente en MVP. Equipo interno Simplia; Valida pagos, gestiona solicitudes, actualiza estados y confirma cambios.; Aprobar/rechazar pagos, cambiar plan, marcar cancelacion, subir factura o comprobante. | DOC-04 §3. Actores del proceso |
| 1 | 4. Journey general resumido | *Etapa**; **Objetivo del cliente**; **Resultado esperado** 1 . Entrar a Facturacion; Ubicar informacion administrativa y de cobro.; Gerencia entiende donde revisar su plan y pagos. 2 . Revisar suscripcion; Confirmar plan actual, estado y proximo pago.; Cliente sabe cuanto paga y cuando paga. 3 . Revisar consumo de SQLs; Entender uso del mes y SQLs restantes.; Cliente sabe si esta dentro o fuera del plan. 4 . Revisar cargos estimados; Anticipar SQLs extra y proximo cobro.; Cliente evita sorpresas al cierre del ciclo. 5 . Cambiar plan; Solicitar upgrade o downgrade.; Simplia recibe solicitud y la gestiona manualmente. 6 . Revisar historial; Consultar facturas, pagos y estados.; Cliente tiene trazabilidad basica de cobros. 7 . Cancelar suscripcion; Solicitar baja con motivo y confirmacion.; Simplia revisa solicitud y confirma fecha efectiva. | DOC-04 §4. Journey general resumido |
| 1 | 5. Customer Journey Map detallado | La siguiente tabla resume la experiencia esperada del cliente de Gerencia dentro del modulo de Facturacion. Este mapa conecta la necesidad del cliente, la interfaz, la respuesta del sistema y el back office interno de Simplia. *Etapa**; **Necesidad**; **Accion cliente**; **Touchpoint**; **Sistema**; **Back office**; **Friccion / mitigacion** Descubrimiento del modulo; Quiere revisar su estado administrativo.; Abre dashboard y entra a Facturacion.; Header de Facturacion, cards de plan, proximo pago y estado.; Muestra datos actuales de suscripcion.; Sin accion interna.; Duda: no saber que revisar primero. Mitigacion: cards claras arriba. Comprension de suscripcion; Quiere saber que plan tiene y cuanto paga.; Lee plan actual, precio mensual, SQLs incluidos y tarifa extra.; Card Plan actual.; Consulta tabla subscriptions y plans.; Mantener planes actualizados.; Riesgo: tarifa desactualizada. Mitigacion: fuente unica de planes. Control de fecha de pago; Quiere saber cuando debe pagar.; Revisa proxima fecha de pago y ciclo actual.; Card Proximo pago y ciclo de facturacion.; Calcula dias restantes y estado.; Actualizar estados si hay pagos manuales.; Riesgo: confusion entre corte y pag... | DOC-04 §5. Customer Journey Map detallado |
| 1 | 6. Etapas del journey en detalle | Sección estructural sin texto narrativo adicional. | DOC-04 §6. Etapas del journey en detalle |
| 2 | 6.1 Entrada al modulo de Facturacion & ADMINISTRACIOn | Gerencia accede al dashboard y selecciona la seccion Facturacion para revisar su relacion comercial con SimpliaLeads. *Dimension**; **Detalle** Requerimientos de experiencia; - El modulo debe estar visible en la navegacion principal o dentro de Configuracion. - El primer bloque debe mostrar plan, proximo pago, estado y metodo de pago. - No debe requerir configuracion previa por parte del cliente. Posibles fricciones; - Cliente no encuentra el modulo. - Cliente confunde facturacion con reportes comerciales. Mitigaciones MVP; - Usar titulo claro: Facturacion. - Subtitulo: Administra tu plan, pagos, consumo de SQLs y suscripcion. | DOC-04 §6.1 Entrada al modulo de Facturacion & ADMINISTRACIOn |
| 2 | 6.2 Revision de suscripcion actual | El cliente confirma que plan tiene contratado, cuanto paga y que incluye. *Dimension**; **Detalle** Requerimientos de experiencia; - Mostrar nombre del plan, precio mensual, SQLs incluidos, costo por SQL adicional y estado. - Mostrar estado como Activo, Pendiente, Vencido, Suspendido o Cancelado. - El dato debe venir de subscriptions y plans. Posibles fricciones; - Plan mostrado no coincide con lo vendido. - Cliente no entiende que es un SQL incluido. Mitigaciones MVP; - Definicion corta de SQL visible. - Plan y pricing centralizados en una tabla unica. | DOC-04 §6.2 Revision de suscripcion actual |
| 2 | 6.3 Revision de proxima fecha de pago | Gerencia identifica cuando debe pagar y cual es el periodo que se esta midiendo. *Dimension**; **Detalle** Requerimientos de experiencia; - Mostrar ciclo actual: inicio y fin. - Mostrar proximo corte y proxima fecha de pago. - Mostrar dias restantes para pago o corte. Posibles fricciones; - Confusion entre fecha de corte y fecha de pago. - Cliente cree que los SQLs se reinician el dia de pago, no el ciclo. Mitigaciones MVP; - Separar visualmente ciclo, corte y pago. - Agregar microcopy: Los SQLs se calculan por ciclo de facturacion. | DOC-04 §6.3 Revision de proxima fecha de pago |
| 2 | 6.4 Revision de uso mensual de SQLs | El cliente entiende cuantos SQLs ha consumido y cuantos le quedan antes de generar cargos adicionales. *Dimension**; **Detalle** Requerimientos de experiencia; - Mostrar SQLs incluidos, usados, restantes y extra. - Usar barra de progreso del consumo. - Cambiar mensaje segun nivel de consumo: normal, atencion, critico, excedido. Posibles fricciones; - Cliente cuestiona por que un lead cuenta como SQL. - Datos de uso no actualizados en tiempo real. Mitigaciones MVP; - Definicion de SQL y ultima actualizacion visible. - Permitir contacto a soporte con contexto del periodo. | DOC-04 §6.4 Revision de uso mensual de SQLs |
| 2 | 6.5 Anticipacion de cargos adicionales | El cliente ve si se le cobrara extra por exceder el numero de SQLs incluidos. *Dimension**; **Detalle** Requerimientos de experiencia; - Mostrar SQLs extra generados. - Mostrar precio por SQL adicional. - Mostrar cargo adicional estimado. - Mostrar proximo cobro estimado. Posibles fricciones; - Cliente interpreta estimacion como factura final. - Cliente reclama cargo extra al cierre. Mitigaciones MVP; - Usar etiqueta Estimado hasta cierre de ciclo. - Guardar historico de SQLs extra por periodo. | DOC-04 §6.5 Anticipacion de cargos adicionales |
| 2 | 6.6 Solicitud de cambio de plan | El cliente solicita subir o bajar de plan segun su consumo o necesidad. *Dimension**; **Detalle** Requerimientos de experiencia; - Mostrar tabla comparativa de planes. - Permitir solicitar upgrade o downgrade. - Confirmar consecuencias antes de enviar. - Registrar solicitud pendiente. Posibles fricciones; - Cliente espera cambio inmediato. - Cliente intenta bajar de plan despues de exceder SQLs. Mitigaciones MVP; - Mostrar que los cambios requieren revision. - Downgrade aplica al siguiente ciclo. | DOC-04 §6.6 Solicitud de cambio de plan |
| 2 | 6.7 Revision de historial de pagos | Gerencia revisa cobros anteriores, estados, facturas y comprobantes. *Dimension**; **Detalle** Requerimientos de experiencia; - Tabla con periodo, vencimiento, monto base, extras, total, estado y accion. - Permitir ver o descargar factura cuando exista. - Mostrar pagos en revision si aplica. Posibles fricciones; - Cliente no ve factura cargada. - Estado de pago no se actualiza tras transferencia. Mitigaciones MVP; - Back office debe tener proceso para subir factura y aprobar pago. - Mostrar estado En revision cuando hay comprobante pendiente. | DOC-04 §6.7 Revision de historial de pagos |
| 2 | 6.8 Solicitud de cancelacion | El cliente solicita terminar la suscripcion, dejando motivo y confirmacion. *Dimension**; **Detalle** Requerimientos de experiencia; - Boton Solicitar cancelacion en seccion secundaria. - Modal con motivo obligatorio. - Checkbox de entendimiento. - Crear cancellation _request. Posibles fricciones; - Cancelacion impulsiva o por duda basica. - Cliente quiere baja inmediata con saldos pendientes. Mitigaciones MVP; - Revision manual por Simplia. - Mostrar fecha efectiva al final del ciclo pagado. | DOC-04 §6.8 Solicitud de cancelacion |
| 1 | 7. Estados visibles para Gerencia | *Estado visible**; **Condicion tecnica**; **Mensaje recomendado**; **Accion disponible** Activo; subscription.status = active y pagos al dia.; Tu cuenta esta activa y al dia.; Ver uso, cambiar plan, cancelar. Por vencer; Pago proximo segun ventana definida por Simplia.; Tu proximo pago vence pronto.; Ver detalle o contactar facturacion. Pendiente; Factura generada aun no pagada.; Tienes un pago pendiente.; Ver detalle o subir comprobante si aplica. En revision; Comprobante recibido y pendiente de aprobacion.; Tu pago esta en revision por el equipo de Simplia.; Ver estado, contactar soporte. Vencido; Fecha de pago superada sin pago aprobado.; Tu cuenta registra un pago vencido.; Regularizar pago o contactar soporte. Suspendido; Cuenta limitada por mora o decision interna.; Tu cuenta se encuentra suspendida temporalmente.; Contactar facturacion. Cancelacion solicitada; cancellation _request.status = pending.; Tu solicitud de cancelacion esta en revision.; Ver solicitud o contactar soporte. Cancelado; subscription.status = cancelled.; La suscripcion fue cancelada.; Contactar soporte si requiere reactivacion. | DOC-04 §7. Estados visibles para Gerencia |
| 1 | 8. Alertas y mensajes dentro del journey | *Momento**; **Trigger**; **Mensaje para cliente**; **Objetivo** Consumo normal; 0% a 70% de SQLs usados.; Tu uso esta dentro del plan contratado.; Tranquilidad. Consumo alto; 71% a 90% de SQLs usados.; Estas cerca de consumir tus SQLs incluidos del mes.; Prevenir sorpresa. Consumo critico; 91% a 100% de SQLs usados.; Estas por consumir todos tus SQLs incluidos.; Incentivar upgrade o control. Consumo excedido; Mas del 100% de SQLs usados.; Los SQLs adicionales generaran cargos extra al cierre del ciclo.; Transparencia de cobro. Cambio de plan pendiente; plan _change _request.status = pending.; Tu solicitud de cambio de plan esta en revision.; Alinear expectativa. Downgrade programado; Solicitud aprobada con effective _date futura.; El cambio a plan menor se aplicara desde el proximo ciclo.; Evitar confusion. Cancelacion pendiente; cancellation _request.status = pending.; Tu solicitud de cancelacion esta en revision.; Confirmar recepcion. | DOC-04 §8. Alertas y mensajes dentro del journey |
| 1 | 9. Service Blueprint MVP | El service blueprint muestra que parte del journey ve el cliente y que parte debe operar Simplia internamente para que la experiencia sea consistente. *Capa**; **Facturacion visible**; **Uso de SQLs**; **Cambio de plan**; **Cancelacion** Cliente; Revisa plan, pago y estado.; Consulta consumo y extras.; Solicita upgrade o downgrade.; Solicita cancelacion con motivo. Frontstage sistema; Muestra cards, historial y estados.; Muestra barra, alertas y estimaciones.; Muestra planes y modal de confirmacion.; Muestra modal y estado pendiente. Backstage sistema; Lee subscriptions, plans y billing _records.; Calcula usage y extra _charge _estimated.; Crea plan _change _request.; Crea cancellation _request. Equipo Simplia; Registra pagos, sube facturas, ajusta estados.; Resuelve reclamos de uso si existen.; Aprueba/rechaza o programa cambio.; Contacta cliente y confirma baja. Riesgo operativo; Estado desactualizado.; SQLs mal calculados.; Cambio aplicado incorrectamente.; Baja sin cobrar saldos. | DOC-04 §9. Service Blueprint MVP |
| 1 | 10. Datos que deben alimentar el journey | *Objeto de datos**; **Uso en el journey**; **Fuente recomendada** subscriptions; Plan actual, estado, ciclo, proxima fecha de pago y cancelacion.; Base de datos interna SimpliaLeads. plans; Precio mensual, SQLs incluidos y costo por SQL extra.; Tabla central de planes. billing _usage; SQLs usados, restantes, extra y cargo estimado.; Calculo por ciclo de facturacion. billing _records; Historial de facturas, pagos, vencimientos y comprobantes.; Back office de facturacion. plan _change _requests; Solicitudes de upgrade, downgrade y estado de revision.; Modulo de facturacion. cancellation _requests; Motivo, estado y fecha efectiva de cancelacion.; Modulo de facturacion. | DOC-04 §10. Datos que deben alimentar el journey |
| 1 | 11. Reglas de experiencia por accion critica | *Accion**; **Regla MVP**; **Respuesta esperada del sistema** Ver proxima fecha de pago; Siempre visible en la primera fila del modulo.; Mostrar fecha, ciclo y dias restantes. Ver SQLs restantes; Calculo por ciclo: incluidos - usados, minimo 0.; Mostrar restantes y barra de progreso. Ver SQLs extra; max(0, usados - incluidos).; Mostrar numero de extra SQLs y monto estimado. Solicitar upgrade; Crear solicitud pendiente de revision.; Mostrar confirmacion y estado pendiente. Solicitar downgrade; Crear solicitud pendiente; aplicacion recomendada en siguiente ciclo.; Mostrar que no es inmediato. Cancelar suscripcion; Crear solicitud con motivo obligatorio y revision manual.; Mostrar cancelacion solicitada y proximo contacto. Ver historial; Mostrar registros del cliente por periodo.; Mostrar estado, total y documentos disponibles. | DOC-04 §11. Reglas de experiencia por accion critica |
| 1 | 12. FAQs del journey de Facturacion | *Pregunta del cliente**; **Respuesta recomendada** Que significa SQL?; Un SQL es un lead que cumple los criterios comerciales configurados y es considerado apto para seguimiento o conversion. Por que me quedan menos SQLs?; Porque los SQLs se descuentan durante el ciclo de facturacion actual a medida que se generan leads calificados. Cuando se reinician mis SQLs?; Los SQLs se reinician al inicio de cada nuevo ciclo de facturacion. Que pasa si supero mis SQLs incluidos?; Los SQLs adicionales generan un cargo extra segun la tarifa de tu plan. El proximo cobro estimado es final?; No. Es una estimacion basada en el consumo actual. El monto final se confirma al cierre del ciclo. Puedo cambiar de plan inmediatamente?; En MVP, los cambios de plan requieren revision manual por Simplia. Los downgrades normalmente aplican desde el proximo ciclo. Que pasa si cancelo?; La solicitud queda en revision. La baja efectiva normalmente aplica al final del ciclo pagado, sujeto a saldos pendientes. | DOC-04 §12. FAQs del journey de Facturacion |
| 1 | 13. Metricas de exito del journey | *Metrica**; **Objetivo MVP**; **Interpretacion** Clientes que abren Facturacion; 80%+ de cuentas activas durante el primer mes.; Indica visibilidad y adopcion administrativa. Tickets por duda de fecha de pago; Bajo y decreciente.; La fecha de pago y ciclo estan claros. Tickets por cargos extra inesperados; Bajo y decreciente.; El bloque de uso y estimados esta funcionando. Solicitudes de cambio de plan bien registradas; 100%.; No se pierden upgrades/downgrades. Cancelaciones con motivo registrado; 100%.; Permite entender churn y recuperar clientes. Historial de pagos consultable; 100% de clientes activos con registros basicos.; Reduce soporte administrativo. | DOC-04 §13. Metricas de exito del journey |
| 1 | 14. Definition of Done del Customer Journey | Gerencia puede identificar su plan actual, estado de cuenta y proxima fecha de pago en menos de 30 segundos. Gerencia puede entender cuantos SQLs uso, cuantos le quedan y cuantos se cobraran extra dentro del mismo modulo. El sistema muestra un proximo cobro estimado con desglose entre plan base y SQLs adicionales. El modulo permite solicitar upgrade, downgrade y cancelacion sin aplicar cambios automaticos riesgosos en MVP. Simplia recibe solicitudes internas trazables y puede aprobar, rechazar o programar cambios manualmente. El historial basico de pagos y facturas es visible para el cliente. Los principales escenarios de friccion tienen mensajes claros, FAQs y estados visibles. El journey mantiene coherencia con la regla de producto: una empresa tiene un perfil inicial unico de Gerencia. | DOC-04 §14. Definition of Done del Customer Journey |
| 1 | 15. Resumen ejecutivo | *Journey final** Gerencia entra al modulo de Facturacion para entender su plan, fecha de pago, consumo de SQLs y cargos estimados. Si necesita cambiar de plan o cancelar, envia una solicitud que queda en revision manual por Simplia. El objetivo del MVP no es automatizar toda la facturacion, sino dar claridad al cliente y control operativo al equipo interno. Documento tecnico - Uso interno | DOC-04 §15. Resumen ejecutivo |

### Dictamen

El contenido de DOC-04 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 19. DOC-05 - SimpliaLeads_Customer_Journey_Pagos_MVP(1).md

**Propósito:** Definir la experiencia desde la cuenta creada hasta la aprobación o rechazo del pago inicial.

**Estado actual (v1.1):** **Implementado.** El journey de pago existe en frontend (`/checkout`, `/checkout/status/:token`), base de datos (`checkout_intents`/`payment_intents`/…) y gate server-side. Ajuste vigente: el “siguiente paso” no es crear proyecto sino crear cuenta en `/register/:token` tras aprobación; la suscripción se provisiona en el registro, no antes.

**Iniciativas relacionadas:** INI-01

### Conclusiones principales
- El cliente debe ver siempre el estado del pago.
- La carga de comprobante no activa la cuenta.
- El acceso operativo permanece bloqueado hasta aprobación.
- El rechazo debe permitir corregir y reenviar.

### Solapamientos

Es la capa de journey de DOC-12 y P03-P04.

### Contradicciones o adaptación requerida

El siguiente paso se describe como crear proyecto, pero el flujo actual crea primero suscripción activa y enruta al onboarding.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | *SIMPLIALEADS Customer Journey - Sección de Pagos (MVP)** | DOC-05 §Introducción y control |
| 1 | Objetivo | Definir la experiencia del cliente desde la creacion de la cuenta hasta la habilitacion de proyectos despues de la validacion del pago inicial. | DOC-05 §Objetivo |
| 1 | Journey | *Etapa**; **Momento**; **Experiencia del cliente**; **Resultado** 1; Cuenta creada; Cliente crea su cuenta; Empresa en pending _payment 2; Metodo de pago; Selecciona Transferencia bancaria; Se muestran datos bancarios 3; Carga de comprobantes; Sube de 1 a 3 comprobantes; Pago enviado a revision 4; Espera; Ve pantalla de pago pendiente; Acceso operativo bloqueado 5A; Pago aprobado; Recibe confirmacion; Puede crear su primer proyecto 5B; Pago rechazado; Ve motivo y vuelve a subir comprobantes; Permanece bloqueado | DOC-05 §Journey |
| 1 | Experiencia por etapa | Sección estructural sin texto narrativo adicional. | DOC-05 §Experiencia por etapa |
| 2 | Cuenta creada | El cliente entiende que su cuenta existe pero aun no esta activa. | DOC-05 §Cuenta creada |
| 2 | Metodo de pago | Visualiza dos opciones: Transferencia bancaria y Boton de pago (Disponible proximamente). | DOC-05 §Metodo de pago |
| 2 | Carga de comprobantes | Sube hasta tres comprobantes y envia el pago a revision. | DOC-05 §Carga de comprobantes |
| 2 | Revision manual | Ve una pantalla de espera con estado pendiente. No puede acceder al dashboard ni crear proyectos. | DOC-05 §Revision manual |
| 2 | Pago aprobado | La plataforma confirma la validacion y muestra el CTA Crear mi primer proyecto. | DOC-05 §Pago aprobado |
| 2 | Pago rechazado | La plataforma muestra el motivo del rechazo y permite volver a cargar comprobantes. | DOC-05 §Pago rechazado |
| 1 | Puntos de friccion | El cliente no debe preguntarse si el pago fue recibido. Siempre debe existir un estado visible del pago. El bloqueo debe explicar claramente por que no puede continuar. El siguiente paso despues de aprobar el pago debe ser Crear mi primer proyecto. | DOC-05 §Puntos de friccion |
| 1 | Metricas de exito | *Metrica**; **Objetivo** Carga exitosa de comprobantes; >95% Pagos aprobados sin soporte adicional; >80% Tiempo promedio de validacion manual; <24 horas Clientes que crean su primer proyecto despues de aprobar; >90% | DOC-05 §Metricas de exito |

### Dictamen

El contenido de DOC-05 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 20. DOC-06 - SimpliaLeads_Customer_Journey_Revision_Valor_Renovacion_MVP.md

**Propósito:** Asegurar que el cliente comprenda valor antes del siguiente ciclo y detectar churn o expansión.

**Estado actual:** No existen customer health, value reviews, lista de renovaciones ni eventos suficientes de adopción.

**Iniciativas relacionadas:** INI-06

### Conclusiones principales
- La revisión de valor debe empezar durante el primer mes, no el día de cobro.
- Los estados healthy/watchlist/at_risk/expansion requieren evidencia.
- Las decisiones de renovación deben quedar registradas.
- El journey depende de facturación, soporte y telemetría de uso.

### Solapamientos

Se apoya en DOC-09, P20 y P24.

### Contradicciones o adaptación requerida

Algunos KPI de uso no tienen actualmente eventos o fuente técnica.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SimpliaLeads · Customer Journey MVP *SIMPLIALEADS** *Customer Journey de Revisión de Valor y Renovación MVP** Documento formal de customer journey para retención, renovación y expansión temprana *Propósito del documento** Definir el recorrido operativo que debe seguir SimpliaLeads para asegurar que cada cliente entienda el valor entregado antes del siguiente ciclo de facturación. Este journey inicia después del onboarding y funciona como mecanismo de retención temprana, prevención de churn, identificación de riesgo y detección de oportunidades de upgrade. *Campo**; **Definición** Producto; SimpliaLeads Fase; MVP Usuario cliente; Gerencia como único perfil inicial por empresa Momento de aplicación; Primer mes de vida del cliente y ciclos mensuales posteriores Dueño interno sugerido; Account Manager / Operaciones / Gerencia Simplia Objetivo operativo; Llegar al día de renovación con evidencia clara de valor, riesgos controlados y siguiente acción definida | DOC-06 §Introducción y control |
| 1 | 1. Objetivo del Journey | Asegurar que cada cliente entienda el valor generado por SimpliaLeads antes de su siguiente ciclo de facturación. La revisión de valor debe convertir datos operativos en claridad ejecutiva para Gerencia. Reducir churn temprano durante el primer mes. Detectar clientes en riesgo antes de que soliciten cancelación. Justificar la renovación mensual con datos concretos. Identificar oportunidades de upgrade por alto consumo de SQLs o necesidad de mayor capacidad. Mejorar adopción del dashboard y uso de reportes. Controlar expectativas sobre leads, SQLs, campañas, operación humana y resultados comerciales. *Principio central** El cliente no debe renovar solo porque se venció el mes. Debe renovar porque entiende qué pasó con sus leads, qué SQLs recibió, qué oportunidades se generaron y qué debe optimizarse en el siguiente ciclo. | DOC-06 §1. Objetivo del Journey |
| 1 | 2. Línea de Tiempo del Primer Mes | *Momento**; **Acción principal**; **Resultado esperado** Día 0; Alta completada y acceso entregado; Cliente técnicamente activado Día 1-7; Primer uso y primeras dudas; Cliente entra, revisa dashboard y recibe soporte inicial Día 8-14; Primeros datos útiles; Se identifica evidencia inicial de leads, SQLs, conversaciones o reportes Día 15-20; Monitoreo de adopción y riesgo; Cliente clasificado como saludable, en observación, en riesgo o candidato a expansión Día 20-24; Preparación de revisión de valor; Simplia prepara resumen de resultados y recomendación Día 21-25; Revisión de valor con cliente; Gerencia entiende valor, problemas y siguiente acción Día 26-30; Decisión de renovación; Renovar, optimizar, cambiar plan, aplicar correctivo o cancelar Día 30+; Nuevo ciclo de facturación; Cliente entra a nuevo ciclo con decisión documentada | DOC-06 §2. Línea de Tiempo del Primer Mes |
| 1 | 3. Journey General | *Flujo resumido** Cliente usa SimpliaLeads → sistema genera datos comerciales → Simplia monitorea adopción y soporte → se identifican señales de valor o riesgo → se prepara revisión de valor → cliente entiende resultados → se define renovar, optimizar, cambiar plan o cancelar. | DOC-06 §3. Journey General |
| 1 | 4. Etapas del Customer Journey | Sección estructural sin texto narrativo adicional. | DOC-06 §4. Etapas del Customer Journey |
| 2 | Etapa 1: Cliente activado | *Momento:** Día 0, después de pago aprobado, proyecto creado, reunión de alta completada, acceso entregado, grupo de soporte activo y tutoriales disponibles. *Objetivo:** Asegurar que el cliente tenga las condiciones mínimas para comenzar a experimentar valor. *Elemento a revisar**; **Estado esperado** Cuenta activa; Sí Proyecto creado; Sí Dashboard funcionando; Sí Datos iniciales cargados o conectados; Sí Módulo Tutoriales + FAQs visible; Sí Facturación visible; Sí Grupo de soporte activo; Sí Gerencia asistió al alta; Sí *KPI**; **Meta MVP** Cliente con acceso operativo; 100% Alta completada; 100% Primer login después del alta; <24-48h Grupo de soporte creado; 100% | DOC-06 §Etapa 1: Cliente activado |
| 2 | Etapa 2: Primer uso y primeras dudas | *Momento:** Día 1 al día 7. El cliente explora la plataforma y todavía puede sentirse inseguro interpretando datos. *Acciones esperadas del cliente:** entrar al dashboard, revisar Estrategia, Seguimiento, Conversaciones y Reportes, ver tutoriales y hacer preguntas por WhatsApp si la duda no se resuelve con autoservicio. *Señal positiva**; **Interpretación** Entró al dashboard; Hay adopción inicial Revisó Estrategia; Busca valor ejecutivo Revisó Seguimiento; Entiende uso operativo Vio tutoriales; Puede autogestionarse Pregunta sobre métricas; Está entendiendo el sistema *Señal de riesgo**; **Riesgo** No entró al dashboard; Alto riesgo de churn Solo escribe por WhatsApp; Baja adopción del autoservicio No entiende qué es SQL; Riesgo de conflicto en facturación Ve todo en cero y no entiende por qué; Riesgo de frustración No revisa reportes; Bajo uso ejecutivo | DOC-06 §Etapa 2: Primer uso y primeras dudas |
| 2 | Etapa 3: Primeros datos útiles | *Momento:** Día 8 al día 14. El objetivo es convertir el uso inicial en evidencia de valor. Gerencia debería poder ver leads registrados, conversaciones visibles, SQLs identificados, reportes exportables, datos de calidad/tendencia y primeras métricas de seguimiento. *Revisión interna**; **Pregunta que debe responder Simplia** Uso; ¿El cliente entró al dashboard? Valor; ¿Ya existen datos que mostrar? Soporte; ¿Tiene muchos tickets abiertos? Operación; ¿Hay leads sin gestionar? Facturación; ¿Entiende su consumo de SQLs? Riesgo; ¿Hay señales de abandono? | DOC-06 §Etapa 3: Primeros datos útiles |
| 2 | Etapa 4: Monitoreo de adopción y riesgo | *Momento:** Día 15 al día 20. Antes de la revisión de valor, Simplia debe clasificar al cliente para definir el tipo de intervención. *Estado interno**; **Definición**; **Acción sugerida** Saludable; Usa plataforma, entiende valor y tiene pocos problemas; Revisión normal En observación; Uso bajo o dudas recurrentes; Revisión educativa En riesgo; Bajo uso, problemas abiertos o posible cancelación; Revisión correctiva Expansión; Alto uso, SQLs cercanos al límite o potencial upgrade; Revisión comercial / upgrade | DOC-06 §Etapa 4: Monitoreo de adopción y riesgo |
| 2 | Etapa 5: Preparación de revisión de valor | *Momento:** Día 20 al día 24. Simplia prepara un resumen de valor que no tiene que ser complejo en MVP; puede ser una ficha interna apoyada en el dashboard. *Categoría**; **Datos mínimos a preparar** Uso; Último login, módulos revisados, reportes descargados Leads; Leads totales, leads calificados, citas, ventas SQLs; SQLs incluidos, usados, restantes y extras Conversaciones; Conversaciones revisadas, sin respuesta y en seguimiento Soporte; Tickets abiertos, resueltos y categoría principal Valor; Principales oportunidades detectadas Riesgo; Problemas pendientes Siguiente paso; Renovar, optimizar, cambiar plan o revisar alcance *Formato recomendado** Resumen de Valor - [Empresa]: estado general, resultados del periodo, uso del dashboard, consumo de SQLs, problemas encontrados, recomendación de Simplia y acción sugerida para el siguiente ciclo. | DOC-06 §Etapa 5: Preparación de revisión de valor |
| 2 | Etapa 6: Revisión de valor con cliente | *Momento:** Día 21 al día 25. Para los primeros clientes, se recomienda una llamada corta de 20 a 30 minutos o un mensaje estructurado por WhatsApp si el cliente está saludable. *Bloque de reunión**; **Tiempo sugerido** Resumen de uso; 5 min Resultados comerciales; 10 min SQLs y facturación; 5 min Problemas / dudas; 5 min Recomendación siguiente ciclo; 5 min *Tipo de cliente**; **Mensaje central**; **Resultado esperado** Saludable; El sistema ya está generando visibilidad comercial. Recomendamos mantener el plan y optimizar conversión/calidad.; Renovación normal En observación; Hay datos disponibles, pero falta uso consistente del dashboard. Recomendamos reforzar rutina y tutoriales clave.; Evitar churn por falta de uso En riesgo; Todavía no estás viendo todo el valor esperado. Revisemos qué bloquea resultado: datos, uso, campaña, configuración o soporte.; Plan correctivo Expansión; Estás cerca de superar SQLs incluidos o ya generas cargos extra. Puede convenirte un plan superior.; Upgrade o ajuste comercial | DOC-06 §Etapa 6: Revisión de valor con cliente |
| 2 | Etapa 7: Decisión de renovación | *Momento:** Día 26 al día 30. El cliente debe llegar a este punto con claridad sobre el valor recibido y la acción siguiente. *Camino posible**; **Descripción**; **Regla recomendada** Renueva sin cambios; Cliente sigue en mismo plan; Registrar estado renovado Renueva con optimización; Sigue, pero se ajusta operación; Documentar acciones del siguiente ciclo Upgrade; Sube de plan por alto uso o necesidad; Registrar solicitud y aplicar según facturación Downgrade; Baja de plan por bajo uso; Aplicar desde siguiente ciclo Plan correctivo; Seguimiento especial por bajo valor percibido; Definir responsable y fecha de revisión Cancelación; Solicita baja; Validar pagos, SQLs extra, fecha efectiva y exportación de datos Pausa / suspensión; Caso excepcional; Aprobación manual | DOC-06 §Etapa 7: Decisión de renovación |
| 1 | 5. Customer Journey Map | *Etapa**; **Momento**; **Acción cliente**; **Acción Simplia**; **KPI principal**; **Riesgo** Activación; Día 0; Recibe acceso; Verifica cuenta activa; Alta completada; No usar plataforma Primer uso; Día 1-7; Entra y explora; Monitorea login/dudas; Primer login; Confusión inicial Primeros datos; Día 8-14; Revisa métricas; Valida datos útiles; Datos visibles; Datos en cero Monitoreo; Día 15-20; Usa o abandona; Clasifica salud cliente; Estado de riesgo; Churn temprano Preparación; Día 20-24; N/A; Prepara resumen valor; Resumen listo; Falta evidencia Revisión; Día 21-25; Recibe análisis; Explica valor; Revisión completada; No percibe valor Renovación; Día 26-30; Decide; Ejecuta acción; Renovación/upgrade; Cancelación | DOC-06 §5. Customer Journey Map |
| 1 | 6. KPIs del Journey | *Categoría**; **KPI**; **Meta MVP** Adopción; Primer login dentro de 48h; 80%+ Adopción; Cliente revisa dashboard semana 1; 70%+ Adopción; Cliente ve tutoriales básicos; 60%+ Adopción; Cliente descarga o revisa reporte; 50%+ Adopción; Cliente entra al menos 2 veces en primer mes; 70%+ Valor; Cliente con datos visibles; 80%+ Valor; Cliente con SQLs generados o explicados; 70%+ Valor; Cliente entiende consumo de SQLs; 80%+ Valor; Cliente recibe revisión de valor antes del día 25; 90%+ Retención; Renovación a segundo mes; 70-85% Retención; Cancelaciones sin revisión previa; 0% Retención; Clientes en riesgo detectados antes de cancelar; 80%+ Retención; Reclamos por cobro inesperado; <10% | DOC-06 §6. KPIs del Journey |
| 1 | 7. Estados Internos del Cliente | *Campo sugerido**; **Estado**; **Descripción** customer _health _status; healthy; Usa la plataforma y entiende valor customer _health _status; watchlist; Uso bajo o dudas recurrentes customer _health _status; at _risk; Alto riesgo de cancelación customer _health _status; expansion _candidate; Alto uso o potencial upgrade customer _health _status; renewed; Renovó siguiente ciclo customer _health _status; cancel _requested; Solicitó cancelación | DOC-06 §7. Estados Internos del Cliente |
| 1 | 8. Triggers Recomendados | *Tipo**; **Trigger**; **Acción** Positivo; Cliente usa 80% de SQLs; Sugerir revisión de plan Positivo; Cliente descarga reportes; Marcar buena adopción Positivo; Cliente entra varias veces; Marcar saludable Positivo; Cliente genera SQLs extra; Sugerir upgrade Riesgo; No login en 7 días; Contactar cliente Riesgo; No reportes revisados; Enviar tutorial/revisión Riesgo; 5+ tickets en una semana; Marcar en observación Riesgo; Datos en cero después de 7 días; Revisión operativa Riesgo; Pago próximo y bajo uso; Revisión de valor obligatoria Riesgo; Solicitud de cancelación; Escalamiento comercial | DOC-06 §8. Triggers Recomendados |
| 1 | 9. Mensajes Sugeridos | *Momento / Caso**; **Mensaje sugerido** Día 7; Hola [Nombre], ya tienes tus primeros días usando SimpliaLeads. Te recomendamos revisar Estrategia, Seguimiento y Conversaciones para validar cómo están entrando y avanzando tus leads. Cualquier duda, estamos atentos por este canal. Día 14; Hola [Nombre], estamos revisando los primeros datos de tu cuenta. En estos días ya deberíamos poder observar actividad inicial, consumo de SQLs y oportunidades de mejora. Si ves algún dato en cero o algo que no entiendas, lo revisamos contigo. Día 21-25; Hola [Nombre], antes del siguiente ciclo de facturación queremos hacer una revisión rápida de valor: leads, SQLs, conversaciones, reportes y oportunidades detectadas. La idea es que tengas claridad de lo que generó SimpliaLeads este mes y qué recomendamos para el siguiente ciclo. Cliente saludable; Este mes vemos una adopción positiva de SimpliaLeads. Ya existe información útil para revisar leads, seguimiento y reportes. Recomendamos mantener el plan actual y enfocarnos el siguiente ciclo en mejorar conversión y calidad. Cliente en riesgo; Queremos revisar contigo algunos puntos porque todavía no estás viendo todo el valor esperado de SimpliaLead... | DOC-06 §9. Mensajes Sugeridos |
| 1 | 10. Vista Interna Recomendada | Dentro del módulo interno de administración de fase 2 debería existir una vista llamada “Clientes por renovar”. Esta vista permite priorizar revisiones de valor, detectar riesgo y registrar acciones antes del próximo cobro. *Empresa**; **Plan**; **Próximo pago**; **Health status**; **SQLs usados**; **Tickets**; **Último login**; **Riesgo**; **Acción** [Empresa]; [Plan]; [Fecha]; [healthy/watchlist/at _risk]; [#]; [#]; [Fecha]; [Bajo/Medio/Alto]; [Revisar valor / sugerir upgrade / contactar] Acciones internas: marcar saludable, marcar en riesgo, agendar revisión, registrar revisión de valor, sugerir upgrade, iniciar cancelación y añadir nota. | DOC-06 §10. Vista Interna Recomendada |
| 1 | 11. Definition of Done | Todo cliente tiene un estado de salud actualizado. Simplia sabe qué clientes están por renovar. Se detecta bajo uso antes del cobro. Se realiza revisión de valor antes del segundo pago. El cliente entiende sus SQLs, su plan y su fecha de renovación. Las cancelaciones no llegan de sorpresa. Las oportunidades de upgrade se detectan por uso real. Cada revisión de valor queda registrada. Se documenta la razón de renovación, upgrade, downgrade o cancelación. Gerencia del cliente recibe claridad antes de pagar el siguiente ciclo. | DOC-06 §11. Definition of Done |
| 1 | 12. Recomendación Final | *Recomendación operativa** Para el MVP, este journey puede ejecutarse de forma manual con disciplina: día 7 validar uso, día 14 validar datos, día 21-25 revisar valor y día 26-30 asegurar renovación o plan de acción. La automatización puede venir después; lo crítico es que ningún cliente llegue al siguiente cobro sin entender el valor recibido. Documento de trabajo interno · Revisión de Valor y Renovación | DOC-06 §12. Recomendación Final |

### Dictamen

El contenido de DOC-06 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 21. DOC-07 - SimpliaLeads_Customer_Journey_Soporte_MVP.md

**Propósito:** Definir el recorrido desde la duda hasta resolución, cierre y aprendizaje.

**Estado actual:** No existen tablas ni interfaz de tickets/canales. Los grupos de WhatsApp están planteados como operación futura/manual.

**Iniciativas relacionadas:** INI-03, INI-04 e INI-08

### Conclusiones principales
- Autoservicio primero, WhatsApp después y ticket oficial para todo caso relevante.
- Los primeros 20 clientes requieren soporte high-touch controlado.
- La carga estimada de 120-240 solicitudes hace obligatorio el ticketing.
- Los tickets deben alimentar FAQs, videos y backlog.

### Solapamientos

Se implementa mediante DOC-13 y depende de DOC-08/DOC-11.

### Contradicciones o adaptación requerida

El SLA varía ligeramente entre documentos; debe fijarse una tabla canónica.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | *SIMPLIALEADS \| Customer Journey Soporte MVP** *SIMPLIA** *CONTROL COMERCIAL** *Customer Journey de Soporte MVP** Sistema de soporte para primeros clientes de SimpliaLeads *Producto**; **SimpliaLeads** *Documento**; Customer Journey de Soporte MVP *Versión**; v1.0 *Perfil inicial del cliente**; Gerencia *Modelo de soporte MVP**; Tutoriales + FAQs, grupo de WhatsApp por empresa y ticketing interno manual *Fecha**; Julio 2026 *Resumen ejecutivo** El soporte MVP de SimpliaLeads debe operar bajo una lógica high-touch controlada: autoservicio primero, WhatsApp por empresa para los primeros 20 clientes, registro obligatorio de tickets internos y mejora continua de tutoriales/FAQs. El objetivo es dar cercanía sin perder trazabilidad ni escalabilidad. | DOC-07 §Introducción y control |
| 1 | 1. Objetivo del customer journey de soporte | Definir el recorrido completo que sigue una empresa cliente cuando necesita ayuda dentro de SimpliaLeads, desde la duda inicial hasta la resolución, cierre del caso y retroalimentación hacia Tutoriales + FAQs. Este journey aplica al MVP, donde el soporte todavía será mayoritariamente manual y la empresa cliente tendrá inicialmente un solo perfil de usuario: Gerencia. *Principio operativo** WhatsApp será el canal de conversación durante el MVP, pero no será la fuente oficial de gestión. La fuente oficial será una tabla interna de tickets con estado, prioridad, responsable y resolución. | DOC-07 §1. Objetivo del customer journey de soporte |
| 1 | 2. Supuestos del modelo MVP | *Variable**; **Definición MVP** Tipo de cliente; Empresa LATAM usando SimpliaLeads para control comercial y seguimiento de leads Usuario inicial; Gerencia Primeros clientes; Hasta 20 empresas con acompañamiento cercano Primer nivel de soporte; Tutoriales + FAQs dentro de la plataforma Canal humano MVP; Grupo de WhatsApp por empresa Gestión interna; Tabla de tickets manual o semi-automatizada Automatización MVP; Baja. Puede incluir link prellenado a WhatsApp y registro manual de tickets Fase 2; Chatbot de soporte entrenado con Tutoriales + FAQs y WhatsApp general WhatsApp premium futuro; Disponible para planes de USD 499 o más | DOC-07 §2. Supuestos del modelo MVP |
| 1 | 3. Journey general de soporte MVP | *Etapa**; **Qué vive el cliente**; **Canal**; **Tiempo esperado**; **Dueño interno** 1 . Duda inicial; El cliente no entiende algo o detecta un problema; Dashboard / uso de plataforma; Inmediato; Cliente 2 . Autoservicio; Busca respuesta en tutoriales o FAQs; Tutoriales + FAQs; 2-10 min; Cliente 3 . Escalamiento; Si no resuelve, escribe al grupo de WhatsApp; WhatsApp empresa; 5-30 min para reportar; Cliente / Simplia 4 . Registro; Simplia convierte el caso relevante en ticket; Tabla interna; 2-5 min; Soporte 5 . Clasificación; Se define categoría, prioridad y responsable; Interno; 5-10 min; Soporte 6 . Resolución; Se responde, corrige, explica o escala; WhatsApp + interno; 15 min-48 h; Soporte / Técnico / Comercial 7 . Cierre; Se documenta solución y estado final; Tabla interna; 3-5 min; Soporte 8 . Aprendizaje; Se marca si debe convertirse en FAQ/video/mejora; Interno; Revisión semanal; Producto / Soporte 9 . Migración; Se migra de grupos a WhatsApp general; WhatsApp oficial; Mes 2-3 o al superar 20 clientes; Operaciones 10 . Fase 2; Chatbot responde dudas repetidas y crea tickets; Chatbot + WhatsApp; Automático; Producto | DOC-07 §3. Journey general de soporte MVP |
| 1 | 4. Etapa 1: Duda inicial | La duda nace cuando Gerencia está usando la plataforma, revisando métricas, validando reportes, entendiendo SQLs, verificando pagos o detectando un comportamiento inesperado. *Tipo de duda**; **Ejemplo**; **Severidad probable**; **Debe crear ticket** Uso básico; Dónde descargo reportes; Baja; Solo si se repite o requiere seguimiento Interpretación de datos; Por qué tengo cero leads; Media; Sí Facturación; Por qué tengo SQLs extra; Media; Sí Configuración; Quiero cambiar mi embudo; Media/Alta; Sí Error técnico; No carga el dashboard; Alta; Sí, obligatorio Comercial; Quiero cambiar de plan; Media; Sí Cancelación; Quiero cancelar; Alta comercial; Sí, obligatorio *Semana del cliente**; **Solicitudes esperadas por cliente**; **Lectura operativa** Semana 1; 3-5; Etapa de mayor fricción. Dudas de navegación, datos y uso básico. Semana 2; 2-3; El cliente empieza a entender el sistema, pero surgen dudas de interpretación. Semana 3; 1-2; Dudas más específicas o de configuración. Semana 4; 0-2; Soporte debería bajar si Tutoriales + FAQs funcionan. *Cálculo primer mes** Para 20 clientes se deben esperar aproximadamente 120 a 240 solicitudes de soporte durante el primer mes. Esto exige ticke... | DOC-07 §4. Etapa 1: Duda inicial |
| 1 | 5. Etapa 2: Autoservicio con Tutoriales + FAQs | El primer intento de resolución debe ocurrir dentro del módulo de Tutoriales + FAQs. El objetivo no es bloquear el soporte humano, sino reducir preguntas repetitivas y enseñar al cliente a resolver dudas simples por sí mismo. *Elemento**; **Uso esperado** Tutoriales por módulo; Explicar el uso de dashboard, reportes, seguimiento, conversaciones, facturación y SQLs. FAQs por categoría; Responder preguntas comunes sobre datos en cero, filtros, fechas, reportes y soporte. Problemas comunes; Dar pasos concretos antes de contactar soporte. Botón Contactar soporte; Disponible si el cliente no resuelve con tutoriales/FAQs. *Métrica**; **Objetivo MVP** Dudas resueltas por Tutoriales + FAQs; 40-60% Dudas que pasan a WhatsApp; 40-60% Tiempo promedio de autoservicio; 2-10 min Videos clave vistos por cliente; 3-5 videos durante primera semana *Respuesta estándar de soporte** Te comparto el tutorial correspondiente. Revísalo y, si la duda continúa, lo revisamos contigo por este canal. | DOC-07 §5. Etapa 2: Autoservicio con Tutoriales + FAQs |
| 1 | 6. Etapa 3: Escalamiento por WhatsApp | Durante el MVP, los primeros 20 clientes tendrán un grupo manual de WhatsApp por empresa. Este canal da confianza y cercanía, pero debe operar con reglas claras para evitar desorden. *Elemento**; **Definición** Nombre del grupo; SimpliaLeads; [Nombre Empresa] Participante cliente; Gerencia y máximo 1-2 usuarios adicionales si son necesarios Participantes Simplia; Account Manager, soporte operativo y técnico solo si aplica Uso permitido; Dudas de uso, datos, facturación, reportes, errores, configuración y soporte general Uso no permitido; Soporte 24/7, solicitudes fuera de alcance, cambios técnicos sin revisión, decisiones comerciales informales *Mensaje inicial del grupo** Hola equipo, este será el canal de soporte inicial de SimpliaLeads para [Empresa]. Para ayudarlos más rápido, cuando reporten una duda indiquen: módulo, descripción breve, captura si aplica y urgencia. La mayoría de dudas de uso también están disponibles en Tutoriales y FAQs dentro de la plataforma. *Tipo de solicitud**; **Tiempo de primera respuesta recomendado** Duda simple; 2-6 horas hábiles Problema operativo; Menos de 24 horas hábiles | DOC-07 §6. Etapa 3: Escalamiento por WhatsApp |
| 1 | 7. Etapa 4: Registro interno del ticket | Cada caso relevante debe registrarse como ticket. El objetivo es tener trazabilidad, medir fricción, asignar responsables y convertir dudas frecuentes en mejoras del producto. *Debe convertirse en ticket**; **No necesariamente debe convertirse en ticket** Error técnico; Mensajes de gracias o confirmación Problema de datos o métricas; Pregunta respondida en menos de 3 minutos con link a tutorial Facturación, pago o SQLs extra; Interacción sin acción requerida Cambio de plan o cancelación; Confirmación de que el cliente ya resolvió Solicitud de configuración; Conversación social o administrativa menor Cualquier caso que requiera seguimiento *Acción**; **Tiempo estimado** Crear ticket simple; 2-3 min Crear ticket con contexto/captura; 5-7 min Clasificar ticket; 2-5 min Asignar responsable; 1-2 min | DOC-07 §7. Etapa 4: Registro interno del ticket |
| 1 | 8. Etapa 5: Clasificación del ticket | *Categoría**; **Ejemplo** Uso de plataforma; No sabe usar un módulo Datos / métricas; No entiende números o ve datos en cero Reportes; Duda descargando o leyendo reportes Facturación; Fecha de pago, SQLs extra, plan actual Pagos; Comprobante, estado de pago, validación manual Cambio de plan; Upgrade o downgrade Cancelación; Solicitud de baja Error técnico; Bug, caída o fallo Configuración; Cambio de embudo, estados, contexto o reglas Feature request; Solicitud de mejora futura *Prioridad**; **Definición**; **SLA recomendado** P0 - Crítico; El cliente no puede usar la plataforma o está bloqueado injustamente; Mismo día hábil P1 - Alto; Afecta operación, datos o conversaciones importantes; <24 h hábiles P2 - Medio; Duda funcional, facturación normal o solicitud de revisión; 24-48 h hábiles P3 - Bajo; Mejora, duda menor o solicitud no urgente; 48-72 h hábiles | DOC-07 §8. Etapa 5: Clasificación del ticket |
| 1 | 9. Etapa 6: Resolución | *Tipo de caso**; **Responsable**; **Resolución esperada**; **Tiempo interno estimado** Duda básica; Soporte; Link a tutorial + explicación breve; 5-10 min Duda de datos; Soporte / implementación; Explicación con contexto o revisión de filtros; 15-30 min Facturación; Administración / account manager; Validación de plan, SQLs o pago; 15-30 min Cambio de plan; Account manager; Solicitud registrada y aprobada/rechazada/programada; 20-40 min Error técnico simple; Técnico; Corrección o workaround; 30-60 min Error técnico complejo; Técnico / producto; Investigación, corrección y seguimiento; 2-6 h Cancelación; Account manager / gerencia; Retención, baja programada o cierre administrativo; 30-60 min *Regla de comunicación** La resolución se comunica por WhatsApp, pero la solución definitiva debe quedar documentada en el ticket interno. | DOC-07 §9. Etapa 6: Resolución |
| 1 | 10. Etapa 7: Cierre del ticket | Un ticket no debe cerrarse únicamente porque ya se respondió por WhatsApp. Debe cerrarse cuando existe una solución registrada y el cliente recibió una respuesta clara. *Campo de cierre**; **Descripción** Solución aplicada; Qué se hizo o qué se explicó Responsable; Persona que resolvió o cerró el caso Fecha de resolución; Momento de resolución operativa Respuesta al cliente; Confirmación de que se comunicó por WhatsApp u otro canal Debe ser FAQ; Sí/No según recurrencia Debe ser video; Sí/No si requiere explicación visual Revela bug o UX issue; Sí/No para backlog de producto *Estado**; **Uso** Nuevo; Ticket creado, sin revisión En revisión; Alguien de Simplia lo está revisando Esperando cliente; Falta información o captura del cliente Escalado técnico; Requiere intervención técnica Escalado comercial; Requiere decisión comercial, facturación o cuenta Resuelto; Solución entregada al cliente Cerrado; Caso archivado con notas completas | DOC-07 §10. Etapa 7: Cierre del ticket |
| 1 | 11. Etapa 8: Aprendizaje y mejora continua | El soporte MVP debe producir aprendizaje de producto. Cada semana se revisan tickets para mejorar FAQs, tutoriales, onboarding, UX y backlog técnico. *Pregunta semanal**; **Acción** ¿Se repitió 3 o más veces?; Crear o actualizar FAQ ¿Requiere explicación visual?; Crear video corto o tutorial ¿Es un problema de UX?; Crear mejora de producto ¿Es un bug?; Pasar a backlog técnico ¿Es problema comercial o de expectativa?; Ajustar ventas, onboarding o documentación ¿Es problema de datos o configuración?; Actualizar checklist interno de implementación *Métrica**; **Objetivo MVP** Dudas repetidas transformadas en FAQ/video; 20-30% Reducción de tickets básicos después de semana 2; 30-50% Tickets resueltos con tutorial existente; 30-50% Tickets escalados a técnico; Controlar y reducir por estabilidad | DOC-07 §11. Etapa 8: Aprendizaje y mejora continua |
| 1 | 12. Cálculo operativo para primeros 20 clientes | *Semana**; **Tickets por cliente**; **Tickets esperados para 20 clientes** Semana 1; 3-5; 60-100 Semana 2; 2-3; 40-60 Semana 3; 1-2; 20-40 Semana 4; 0-2; 0-40 Total mes 1; 6-12; 120-240 *Categoría**; **% esperado**; **Tickets esperados en 20 clientes** Uso de plataforma; 35%; 42-84 Datos / métricas; 20%; 24-48 Facturación / pagos; 15%; 18-36 Configuración; 10%; 12-24 Error técnico; 10%; 12-24 Comercial / plan / cancelación; 10%; 12-24 *Escenario**; **Tickets**; **Tiempo promedio por ticket**; **Horas soporte primer mes** Eficiente; 120; 20 min; 40 h Medio; 180; 25 min; 75 h Pesado; 240; 30 min; 120 h *Lectura operativa** Para los primeros 20 clientes, solo soporte puede consumir entre 40 y 120 horas durante el primer mes. Por eso, la disciplina de tickets y el uso de tutoriales/FAQs no es opcional. | DOC-07 §12. Cálculo operativo para primeros 20 clientes |
| 1 | 13. Tabla interna de tickets sugerida | *Campo**; **Tipo sugerido**; **Descripción** id; uuid; Identificador interno del ticket ticket _number; text; Código visible, ejemplo SUP-000123 company _id; uuid; Empresa asociada company _name; text; Nombre de empresa contact _name; text; Contacto que reporta contact _phone; text; WhatsApp del contacto source _channel; text; whatsapp _group / whatsapp _general / dashboard / internal module; text; Módulo relacionado category; text; Tipo de solicitud priority; text; P0 / P1 / P2 / P3 status; text; nuevo / en revisión / esperando cliente / escalado / resuelto / cerrado title; text; Resumen corto del caso description; text; Descripción completa attachment _url; text; Captura o archivo adjunto assigned _to; text; Responsable interno resolution _notes; text; Solución aplicada should _be _faq; boolean; Debe convertirse en FAQ should _be _video; boolean; Debe convertirse en tutorial/video created _at; timestamp; Fecha de creación resolved _at; timestamp; Fecha de resolución closed _at; timestamp; Fecha de cierre | DOC-07 §13. Tabla interna de tickets sugerida |
| 1 | 14. Tabla de canales de soporte sugerida | *Campo**; **Tipo sugerido**; **Descripción** id; uuid; ID del canal company _id; uuid; Empresa asociada channel _type; text; whatsapp _group / whatsapp _general / dashboard group _name; text; Nombre del grupo group _link; text; Link del grupo si aplica status; text; active / migrated / archived assigned _owner; text; Responsable de Simplia created _at; timestamp; Fecha de creación migrated _at; timestamp; Fecha de migración notes; text; Notas internas | DOC-07 §14. Tabla de canales de soporte sugerida |
| 1 | 15. Migración a WhatsApp general | La migración no debe ser hacia un grupo con todos los clientes. Debe ser hacia un número oficial de soporte SimpliaLeads. Esto protege la privacidad, reduce ruido y centraliza la operación. *Señal para migrar**; **Criterio** Número de clientes; Más de 20 empresas activas Madurez de FAQs; Tutoriales + FAQs resuelven una parte relevante de dudas básicas Ticketing estable; Todas las solicitudes relevantes ya se registran internamente Volumen controlado; Tickets básicos bajan después de primeras semanas Capacidad del equipo; Soporte puede responder desde canal centralizado *Etapa de migración**; **Acción** Aviso; Comunicar que el soporte se centralizará en un número oficial Transición; Mantener grupo y WhatsApp general conviviendo durante 2 semanas Nuevo canal; Cliente escribe al número oficial indicando empresa, módulo y problema Ticketing; Cada caso se registra en la tabla interna Cierre; El grupo por empresa se archiva o queda solo para temas estratégicos *Mensaje de migración sugerido** A partir del [fecha], centralizaremos el soporte de SimpliaLeads en nuestro canal oficial de WhatsApp. Esto nos permitirá dar mejor seguimiento y responder de forma más ordenada. Este grupo queda... | DOC-07 §15. Migración a WhatsApp general |
| 1 | 16. Fase 2: Chatbot de soporte | La fase 2 debe usar como base todo el contenido de Tutoriales + FAQs, la documentación de facturación, la definición de SQLs y los tickets resueltos del MVP. *Plan**; **Tutoriales/FAQs**; **Chatbot dashboard**; **WhatsApp soporte** Menor a USD 499; Sí; Sí; Limitado o por formulario USD 499 o más; Sí; Sí; Sí Plan alto / enterprise; Sí; Sí; Prioritario *Condición de escalamiento del chatbot**; **Acción** No sabe responder; Crear ticket o escalar a humano Cliente reporta bug; Crear ticket técnico Cliente pide cancelar; Escalar a account manager Cliente quiere cambiar plan; Crear solicitud comercial Problema de pago; Escalar a facturación Cliente molesto o reclamo; Escalar a humano Baja confianza en respuesta; Ofrecer contacto con soporte | DOC-07 §16. Fase 2: Chatbot de soporte |
| 1 | 17. Métricas principales de soporte | *Métrica**; **Uso operativo** % de dudas resueltas sin intervención humana; North Star Metric de soporte Tickets por empresa; Detectar clientes con fricción alta Tickets por módulo; Detectar módulos confusos Tickets por categoría; Separar dudas, bugs, facturación y configuración Tiempo de primera respuesta; Medir velocidad de soporte Tiempo de resolución; Medir eficiencia real Tickets resueltos con tutorial; Medir valor de autoservicio Dudas repetidas; Priorizar FAQs/videos Tickets escalados técnico; Medir estabilidad del producto Cancelaciones iniciadas desde soporte; Detectar riesgo comercial *Fase**; **Meta de autoservicio** Inicio MVP; 20-30% Después de 1 mes; 40-50% Fase 2 con chatbot; 60-75% | DOC-07 §17. Métricas principales de soporte |
| 1 | 18. Criterios de aceptación del MVP | *•** Existe una sección de Tutoriales + FAQs antes de contactar soporte. *•** Cada empresa dentro de los primeros 20 clientes tiene un grupo manual de WhatsApp. *•** El grupo tiene reglas claras de uso y mensaje de bienvenida. *•** Existe una tabla interna de tickets. *•** Cada ticket tiene categoría, prioridad, estado y responsable. *•** Los casos relevantes de WhatsApp se registran como tickets. *•** Los tickets pueden cerrarse con notas de resolución. *•** Cada ticket cerrado puede marcarse como futuro FAQ o video. *•** Existen SLAs internos por prioridad. *•** Existe una política de migración futura a WhatsApp general. *•** Existe una definición clara para fase 2 con chatbot. *•** El equipo puede medir volumen, categoría y tiempo de resolución de soporte. | DOC-07 §18. Criterios de aceptación del MVP |
| 1 | 19. Definition of Done | *MVP listo** El customer journey de soporte MVP está implementado cuando el cliente puede intentar resolver dudas con Tutoriales + FAQs, escalar por WhatsApp si no resuelve, y Simplia puede registrar, clasificar, resolver, cerrar y aprender de cada caso mediante una tabla interna de tickets. | DOC-07 §19. Definition of Done |
| 1 | 20. Conclusión operativa | Para SimpliaLeads, el soporte MVP debe ser cercano pero disciplinado. Los grupos de WhatsApp por empresa son adecuados para los primeros 20 clientes porque generan confianza y permiten aprender rápido. Sin embargo, sin ticketing interno, el soporte se vuelve invisible, repetitivo e imposible de escalar. La arquitectura correcta es: autoservicio primero, WhatsApp como canal humano inicial, ticketing como fuente de verdad y mejora continua de FAQs/videos. Esta base permite migrar luego hacia WhatsApp general y chatbot de soporte para planes superiores. Documento interno de producto y operaciones - Simplia | DOC-07 §20. Conclusión operativa |

### Dictamen

El contenido de DOC-07 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 22. DOC-08 - SimpliaLeads_Customer_Journey_Tutoriales_FAQs_MVP.md

**Propósito:** Definir autoservicio mediante ruta de aprendizaje, videos, FAQs y escalamiento contextual.

**Estado actual:** No existe módulo, contenido, eventos ni botones de soporte contextual.

**Iniciativas relacionadas:** INI-03

### Conclusiones principales
- El Centro de Ayuda debe ser simple y administrable.
- La ruta empieza aquí evita una biblioteca desordenada.
- Las preguntas deben resolverse en menos de dos minutos cuando sea posible.
- La meta inicial es resolver 40-60% de dudas básicas sin WhatsApp.

### Solapamientos

Es la experiencia que DOC-11 especifica técnicamente.

### Contradicciones o adaptación requerida

Consolida 12 videos, superando la lista previa de 10.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | *SIMPLIALEADS \| Customer Journey MVP** *SIMPLIA** CONTROL COMERCIAL *Customer Journey del Módulo de Tutoriales y FAQs** SimpliaLeads MVP \| Centro de Ayuda, autoservicio y escalamiento a soporte *Propósito del documento** Definir el recorrido del cliente dentro del módulo de Tutoriales y FAQs para el MVP de SimpliaLeads, incluyendo etapas del journey, puntos de contacto, videos mínimos, FAQs, escalamiento a soporte, métricas y criterios de aceptación. *Campo**; **Detalle** Producto; SimpliaLeads Módulo; Tutoriales y FAQs / Centro de Ayuda Versión; MVP v1.0 Perfil inicial de cliente; Gerencia Canal de escalamiento MVP; WhatsApp por empresa + ticket interno Fecha; 06/07/2026 | DOC-08 §Introducción y control |
| 1 | 1. Objetivo del Customer Journey | El objetivo del journey es reducir la dependencia del soporte humano durante el uso inicial de SimpliaLeads, permitiendo que Gerencia aprenda a usar la plataforma mediante videos cortos, FAQs ordenadas y guías simples. El módulo no busca ser interactivo en el MVP. Su función es actuar como una biblioteca de autoservicio clara, ordenada y fácil de consultar. *Lógica base del journey** Cliente tiene duda → entra al Centro de Ayuda → ve video recomendado → revisa FAQ → resuelve solo o contacta soporte → Simplia registra la duda → se mejora el contenido. | DOC-08 §1. Objetivo del Customer Journey |
| 1 | 2. Supuestos del MVP | *Supuesto**; **Definición** Tipo de módulo; Página estática dentro del dashboard Interactividad; Baja. Sin flujos guiados ni tooltips dinámicos en MVP Usuario inicial; Gerencia por empresa Objetivo de autoservicio; Resolver 40% a 60% de dudas básicas en la primera versión Canal de soporte; WhatsApp por empresa durante primeros 20 clientes Fuente de mejora continua; Tickets y preguntas repetidas Fase 2 esperada; Chatbot de soporte entrenado con tutoriales, FAQs y documentación | DOC-08 §2. Supuestos del MVP |
| 1 | 3. Journey general del cliente | *Etapa**; **Acción del cliente**; **Canal**; **Resultado esperado** 1 . Primer ingreso; Cliente entra a SimpliaLeads y necesita orientación inicial; Centro de Ayuda; Entiende por dónde empezar 2 . Aprendizaje inicial; Ve videos recomendados de primeros pasos; Videos; Aprende navegación, estrategia, seguimiento, conversaciones, facturación y soporte 3 . Duda por módulo; Busca un tutorial específico por pantalla o funcionalidad; Tutoriales por módulo; Comprende una sección concreta del dashboard 4 . Duda puntual; Consulta una pregunta frecuente; FAQs; Resuelve una duda en menos de 2 minutos 5 . No resuelve; Contacta a soporte con contexto mínimo; WhatsApp; Recibe ayuda humana 6 . Registro interno; Simplia registra ticket si la duda requiere seguimiento; Tabla de tickets; Queda trazabilidad del caso 7 . Aprendizaje; La duda se marca como FAQ, video, bug o mejora; Interno; El Centro de Ayuda mejora con el tiempo | DOC-08 §3. Journey general del cliente |
| 1 | 4. Customer Journey detallado por etapa | Sección estructural sin texto narrativo adicional. | DOC-08 §4. Customer Journey detallado por etapa |
| 2 | 4.1 Etapa 1: Primer ingreso al Centro de Ayuda | Momento: después de la reunión de alta o durante los primeros días de uso. Necesidad del cliente: entender cómo moverse en el dashboard, qué significan los módulos, dónde ver resultados, cómo revisar leads, cómo entender facturación y cómo pedir soporte. Experiencia esperada: dentro del dashboard, Gerencia ve un módulo llamado Centro de Ayuda o Tutoriales y FAQs. Al entrar, aparece una sección destacada llamada Empieza aquí. Bienvenida a SimpliaLeads Acceso, navegación, filtros y exportación Cómo leer Estrategia Cómo usar Seguimiento Cómo revisar Conversaciones Facturación, planes y SQLs Soporte y problemas comunes Resultado esperado: el cliente entiende por dónde empezar y no se enfrenta a una biblioteca desordenada. | DOC-08 §4.1 Etapa 1: Primer ingreso al Centro de Ayuda |
| 2 | 4.2 Etapa 2: Aprendizaje de un módulo específico | Momento: el cliente entra a Estrategia, Embudo, Seguimiento, Reportes o Facturación y no entiende algo. Experiencia esperada: el cliente entra al Centro de Ayuda y encuentra tutoriales agrupados por módulo. Cada card de video muestra título, descripción, duración, módulo relacionado, prioridad y botón Ver tutorial. Resultado esperado: el cliente encuentra rápido el video correcto sin tener que preguntar por WhatsApp. | DOC-08 §4.2 Etapa 2: Aprendizaje de un módulo específico |
| 2 | 4.3 Etapa 3: Resolución de una duda puntual | Momento: el cliente tiene una pregunta concreta y quiere resolverla rápido, sin ver un video completo. ¿Por qué veo todo en cero? ¿Qué es un SQL? ¿Dónde veo cuántos SQLs me quedan? ¿Qué significa lead calificado? ¿Por qué cambia el número cuando cambio la fecha? ¿Cuándo registro una venta manual? Experiencia esperada: el cliente baja a la sección de FAQs, organizada por categorías y acordeones simples. Resultado esperado: el cliente resuelve dudas simples en menos de 2 minutos. | DOC-08 §4.3 Etapa 3: Resolución de una duda puntual |
| 2 | 4.4 Etapa 4: Escalamiento a soporte | Momento: el cliente revisó videos o FAQs, pero la duda sigue. Experiencia esperada: al final del módulo aparece la sección ¿No encontraste lo que buscabas?, con botón Contactar soporte. El botón abre WhatsApp con un mensaje prellenado. *Mensaje prellenado sugerido** Hola, necesito soporte con SimpliaLeads. Empresa: [nombre empresa] Módulo: [módulo] Problema: [descripción] Urgencia: [baja/media/alta] Resultado esperado: el cliente puede escalar sin fricción, pero llega a soporte con contexto mínimo. | DOC-08 §4.4 Etapa 4: Escalamiento a soporte |
| 2 | 4.5 Etapa 5: Registro y aprendizaje interno | Después de resolver la duda por WhatsApp, Simplia debe marcar internamente si el caso debe convertirse en nueva FAQ, nuevo video, mejora de UX, bug, ajuste de onboarding o actualización de tutorial existente. *Regla operativa** Si una duda se repite 3 veces, debe convertirse en FAQ o video. | DOC-08 §4.5 Etapa 5: Registro y aprendizaje interno |
| 1 | 5. Customer Journey visual | 1 . Cliente entra a SimpliaLeads 2 . Tiene duda o quiere aprender *3. Entra a Centro de Ayuda** 4 . Ve sección Empieza aquí 5 . Elige video inicial o tutorial por módulo 6 . Si se resolvió: continúa usando plataforma 7 . Si no se resolvió: revisa FAQs *8. Si no se resolvió: contacta soporte por WhatsApp** 9 . Simplia responde y registra ticket si aplica *10. Duda se marca como posible FAQ, video o mejora** 11 . Centro de Ayuda mejora con el tiempo | DOC-08 §5. Customer Journey visual |
| 1 | 6. Layout general del módulo | El módulo debe llamarse Centro de Ayuda y contener tres grandes bloques: Tutoriales, FAQs y Soporte. El diseño debe mantener el lenguaje visual del dashboard actual de SimpliaLeads: cards, secciones claras, encabezados simples, botones azules y estructura consistente. *Bloque**; **Descripción** Header; Centro de Ayuda + descripción breve + botones rápidos Buscador; Campo simple para buscar tutoriales, FAQs o módulos. Opcional si es rápido de implementar. Empieza aquí; Card destacada con los videos obligatorios para primer uso Tutoriales por módulo; Cards de video agrupadas por módulos del dashboard FAQs; Acordeones por categoría Contacto soporte; Bloque final con WhatsApp prellenado | DOC-08 §6. Layout general del módulo |
| 1 | 7. Videos dentro del journey | El MVP debe tener 12 videos mínimos. Los primeros 7 forman la ruta obligatoria de primer uso. Los otros 5 son videos de profundización para análisis gerencial y operación. *#**; **Video**; **Duración**; **Prioridad**; **Objetivo** 1; Bienvenida a SimpliaLeads; 2-3 min; Crítica; Entender qué es la plataforma y qué problema resuelve 2; Acceso, navegación, filtros y exportación; 4-5 min; Crítica; Aprender a moverse por el dashboard 3; Cómo leer Estrategia; 4-5 min; Crítica; Entender salud comercial general 4; Cómo leer Embudo; 4-5 min; Alta; Detectar dónde se pierden oportunidades 5; Cómo usar Operación; 4-5 min; Alta; Controlar respuesta, asignación y desempeño operativo 6; Cómo usar Seguimiento; 5-6 min; Crítica; Entender la cola de trabajo diaria 7; Cómo revisar Conversaciones; 5-6 min; Crítica; Auditar historial y contexto de leads 8; Cómo leer Rendimiento Humano; 4-5 min; Media; Medir intervención humana, citas y ventas 9; Cómo leer Tendencias y Calidad; 6-7 min; Alta; Analizar canales, campañas y calidad de leads 10; Cómo descargar y usar Reportes; 4-5 min; Alta; Entender reportes y exportaciones | DOC-08 §7. Videos dentro del journey |
| 1 | 8. Rutas recomendadas de visualización | *Ruta**; **Videos** Primer uso obligatorio; Bienvenida, navegación, Estrategia, Seguimiento, Conversaciones, Facturación, Soporte Análisis gerencial; Estrategia, Embudo, Tendencias y Calidad, Reportes, Rendimiento Humano Operación; Operación, Seguimiento, Conversaciones, Rendimiento Humano Administración y soporte; Facturación, planes y SQLs; Soporte y problemas comunes | DOC-08 §8. Rutas recomendadas de visualización |
| 1 | 9. FAQs mínimas por categoría | *Categoría**; **Preguntas mínimas** Acceso y navegación; Dónde ingreso, qué hago si no puedo entrar, qué significa Datos en vivo + historial Filtros y fechas; Por qué cambian los números, qué significa Todos los canales, por qué no veo datos Estrategia y embudo; Qué significa lead calificado, conversión a cita, embudo vacío Operación y seguimiento; Qué es la cola diaria, qué hago con un lead en seguimiento, qué significa lead sin respuesta Conversaciones; Para qué sirve Conversaciones, cómo busco un lead, cuándo debo revisar una conversación Reportes; Qué reporte usa Gerencia, qué reporte revisa calidad, cómo exportar Facturación y SQLs; Qué es un SQL, dónde veo SQLs restantes, qué pasa si supero incluidos, cambio de plan, cancelación Soporte; Primer paso si tengo duda, cuándo escribir por WhatsApp, qué información enviar, qué pasa con mi solicitud | DOC-08 §9. FAQs mínimas por categoría |
| 1 | 10. Reglas de escalamiento a soporte | El cliente debe encontrar primero tutoriales y FAQs antes de contactar soporte, salvo errores críticos. El botón de soporte debe abrir WhatsApp con mensaje prellenado. Si la pregunta ya está cubierta por un tutorial, soporte debe responder con el link correspondiente. Si la duda requiere revisión, seguimiento, configuración o análisis, debe crearse ticket interno. Cada ticket cerrado debe indicar si la duda debe convertirse en FAQ, video o mejora de UX. | DOC-08 §10. Reglas de escalamiento a soporte |
| 1 | 11. Eventos recomendados | *Evento**; **Descripción** help _center _viewed; Cliente abrió Centro de Ayuda tutorial _video _clicked; Cliente abrió un video faq _category _opened; Cliente abrió una categoría FAQ faq _item _opened; Cliente abrió una pregunta support _contact _clicked; Cliente hizo clic en soporte billing _tutorial _clicked; Cliente abrió tutorial de facturación support _tutorial _clicked; Cliente abrió tutorial de soporte | DOC-08 §11. Eventos recomendados |
| 1 | 12. Métricas de éxito del customer journey | *Métrica**; **Meta MVP** Clientes que entran al Centro de Ayuda en primera semana; 70%+ Clientes que ven videos iniciales; 60%+ Dudas básicas resueltas sin WhatsApp; 40-60% Tickets evitados por contenido; Medición mensual Preguntas frecuentes más abiertas; Identificadas semanalmente Videos más vistos; Identificados semanalmente Dudas repetidas convertidas en FAQ/video; 20-30% Reducción de tickets básicos después del primer mes; 30-50% | DOC-08 §12. Métricas de éxito del customer journey |
| 1 | 13. Momentos críticos del journey | *Momento crítico**; **Requisito del journey** Primer ingreso; El cliente debe ver claramente Empieza aquí para no sentirse perdido. Datos en cero; Debe existir FAQ y video que expliquen filtros, fechas, canales, falta de leads e integraciones pendientes. SQLs y facturación; Debe quedar claro qué es un SQL, cuántos incluye el plan, cuándo se cobra extra y cómo cambiar de plan. Soporte; El cliente debe saber qué información enviar para evitar mensajes desordenados como No funciona. | DOC-08 §13. Momentos críticos del journey |
| 1 | 14. Criterios de aceptación | El cliente puede acceder al Centro de Ayuda desde el dashboard. La sección Empieza aquí está visible en la parte superior. Los 12 videos mínimos están listados con título, descripción, duración y prioridad. Las FAQs están agrupadas por categoría. Existe un botón de Contactar soporte al final del módulo. El botón de soporte abre WhatsApp con mensaje prellenado. El módulo orienta al cliente a revisar contenido antes de escalar soporte. Las dudas que llegan a soporte pueden alimentar nuevas FAQs o videos. El equipo puede actualizar contenido sin desarrollo pesado, idealmente desde una tabla o CMS simple. | DOC-08 §14. Criterios de aceptación |
| 1 | 15. Definition of Done del Customer Journey | *Criterio**; **Condición de cumplimiento** Journey documentado; Las etapas del recorrido están definidas y aprobadas Layout definido; Centro de Ayuda tiene estructura clara: Empieza aquí, Tutoriales, FAQs, Soporte Videos mínimos definidos; 12 videos mínimos priorizados FAQs mínimas definidas; Categorías y preguntas base documentadas Escalamiento definido; WhatsApp con mensaje prellenado y ticket interno si aplica Métricas definidas; Eventos y KPIs de autoservicio definidos Loop de mejora definido; Dudas repetidas se convierten en FAQ, video o mejora de UX | DOC-08 §15. Definition of Done del Customer Journey |
| 1 | 16. Recomendación final | El journey ideal del módulo es: Cliente entra al Centro de Ayuda → ve ruta inicial → aprende con videos → busca dudas puntuales en FAQs → contacta soporte solo si no resuelve → Simplia registra y aprende → el contenido mejora semana a semana. *Conclusión** Para el MVP, el éxito no es tener un módulo sofisticado. El éxito es que el cliente piense: Antes de escribirle a soporte, puedo encontrar la respuesta aquí. Documento técnico formal - Uso interno Simplia Página | DOC-08 §16. Recomendación final |

### Dictamen

El contenido de DOC-08 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 23. DOC-09 - SimpliaLeads_Implementacion_Modulo_Administracion_Interna_Fase2_MVP.md

**Propósito:** Definir la consola interna para operar empresas, soporte, finanzas, rentabilidad y métricas SaaS.

**Estado actual:** Existe `/admin` con activaciones, suscripciones y view-as. No existen ticketing, costos, customer health, MRR histórico o SaaS metrics completos.

**Iniciativas relacionadas:** INI-04, INI-06 e INI-07

### Conclusiones principales
- El admin debe ser centro de mando y fuente interna de verdad.
- La rentabilidad por organización debe incluir soporte y costos variables.
- La seguridad debe separar permisos operativos, financieros y técnicos.
- El alcance avanzado depende de datos que todavía no se recolectan.

### Solapamientos

Integra DOC-03, DOC-06 y los procesos P21-P26.

### Contradicciones o adaptación requerida

Propone roles internos más granulares que el RBAC actual y nombres de tablas no canónicos.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | *SIMPLIALEADS** Control Comercial *Documento Técnico de Implementación** Módulo Interno de Administración de Plataforma - Fase 2 MVP *Producto**; SimpliaLeads *Tipo de documento**; Documento técnico formal de implementación *Audiencia**; Dirección, producto, desarrollo, operaciones, soporte y finanzas *Versión**; v1.0 - Fase 2 MVP *Fecha**; Julio 2026 | DOC-09 §Introducción y control |
| 1 | 1. Resumen ejecutivo | Este documento define la implementación del módulo interno de administración de SimpliaLeads para la Fase 2 MVP. El módulo funcionará como backoffice operativo, financiero y administrativo de la plataforma. No será visible para clientes; su uso será exclusivo del equipo interno de Simplia. *Principio de diseño** El módulo interno debe permitir tomar decisiones sobre clientes, soporte, facturación, rentabilidad y salud SaaS desde una única consola operativa. Centralizar administración de empresas, proyectos, planes, estados y responsables internos. Controlar la operación y el soporte con tickets, prioridades, SLA y métricas de cumplimiento. Medir rentabilidad por cliente, plan y SQL generado. Visualizar KPIs SaaS críticos: MRR, ARR, ARPA, churn, expansion MRR, NRR, gross margin, CAC, LTV y payback. Identificar clientes en riesgo, clientes no rentables y oportunidades de upgrade. | DOC-09 §1. Resumen ejecutivo |
| 1 | 2. Alcance de implementación | *Incluido en Fase 2 MVP**; **Fuera de alcance para Fase 2** Dashboard general interno con salud operativa y financiera.; Conciliación bancaria automática. Administración de empresas, planes, proyectos y estados.; Revenue recognition contable avanzado. Tabla de tickets con SLA y responsables.; Forecasting financiero avanzado y cohort analysis completo. Vista financiera de MRR, pagos, extras y margen estimado.; Integración automática con plataformas de ads para CAC. Rentabilidad por cliente con costos estimados.; Sistema BI externo o data warehouse completo. Alertas operativas y financieras básicas.; Múltiples monedas, impuestos automáticos y facturación fiscal compleja. | DOC-09 §2. Alcance de implementación |
| 1 | 3. Arquitectura funcional del módulo interno | La navegación interna se dividirá en cinco áreas principales: *Área**; **Objetivo operativo**; **Usuarios internos principales** Dashboard General; Mostrar salud completa de la plataforma en una vista ejecutiva.; Dirección, operaciones, finanzas Administración; Gestionar empresas, proyectos, planes, estados, usuarios internos y configuración base.; Admin, operaciones, comercial Operación y Soporte; Controlar tickets, SLA, fricción por cliente, escalamiento y resolución.; Soporte, operaciones, técnico Finanzas y Rentabilidad; Medir revenue, pagos, costos, margen y rentabilidad por cuenta.; Finanzas, dirección SaaS Metrics; Monitorear métricas SaaS críticas de crecimiento, retención y unit economics.; Dirección, finanzas, producto | DOC-09 §3. Arquitectura funcional del módulo interno |
| 1 | 4. Dashboard General Interno | La primera pantalla debe entregar una visión de control integral. Debe funcionar como centro de mando para saber qué está pasando con SimpliaLeads en tiempo real operativo y financiero. *KPI / Card**; **Definición**; **Uso esperado** Clientes activos; Empresas con suscripción activa y cuenta habilitada.; Medir base operativa real. MRR total; Ingresos recurrentes mensuales activos.; Control de revenue base. MRR neto estimado; MRR menos costos variables directos estimados.; Aproximación de margen operativo. Clientes en onboarding; Empresas pagadas aún en configuración o alta.; Control de implementación. Clientes en riesgo; Clientes con bajo uso, pagos vencidos, muchos tickets o cancelación solicitada.; Prevención de churn. Tickets abiertos; Casos de soporte no resueltos.; Carga operativa. SLA incumplidos; Tickets fuera de tiempo objetivo.; Calidad de soporte. Pagos pendientes/vencidos; Montos pendientes o vencidos.; Control de caja. SQLs generados; Volumen total de SQLs del mes.; Medir valor entregado y posible expansión. Rentabilidad promedio por cliente; Margen estimado promedio por empresa.; Validar economía del producto. | DOC-09 §4. Dashboard General Interno |
| 1 | 5. Administración | La sección de Administración permitirá controlar el ciclo de vida de cada empresa y su configuración base. Debe ser la fuente interna de verdad sobre estado del cliente, plan, proyecto, responsables y permisos. | DOC-09 §5. Administración |
| 2 | 5.1 Lista de empresas | *Campo**; **Descripción** Empresa; Nombre comercial de la cuenta. Plan; Plan actualmente contratado. Estado; Estado operativo/comercial de la empresa. Proyecto activo; Proyecto principal asociado a la empresa. Pago; Estado financiero: al día, pendiente, vencido, en revisión. SQLs usados; Consumo del ciclo actual. Tickets abiertos; Fricción de soporte pendiente. Responsable interno; Persona de Simplia asignada a la cuenta. Acción; Abrir perfil, editar estado, revisar facturación o tickets. | DOC-09 §5.1 Lista de empresas |
| 2 | 5.2 Estados de empresa | *Estado técnico**; **Descripción funcional** lead; Empresa interesada, todavía no cliente. pending _payment; Cuenta creada con pago inicial pendiente. payment _review; Comprobante subido y pendiente de revisión. onboarding; Cliente pagado en proceso de configuración o alta. active; Cliente operativo con acceso habilitado. at _risk; Cliente con riesgo por uso bajo, soporte excesivo, pago vencido o señal comercial negativa. suspended; Cuenta limitada por incumplimiento o decisión interna. cancelled; Suscripción cancelada. churned; Cliente perdido y fuera de la base activa. | DOC-09 §5.2 Estados de empresa |
| 2 | 5.3 Perfil interno de empresa | *Bloque**; **Información mínima** General; Nombre, identificación/RUC, país, sector, contacto principal, teléfono, correo, fecha de alta y responsable interno. Operativo; Proyecto activo, canal conectado, último login, última actividad, SQLs generados, reportes descargados y tickets abiertos. Financiero; MRR, próxima fecha de pago, estado de pago, SQLs extra, cargo adicional estimado, margen bruto y rentabilidad estimada. Riesgo; Alertas activas, tickets vencidos, bajo uso, pago vencido, cancelación solicitada o consumo alto de soporte. | DOC-09 §5.3 Perfil interno de empresa |
| 2 | 5.4 Roles y permisos internos | *Rol**; **Permisos principales** Super Admin; Acceso total al módulo interno, configuración, usuarios, finanzas y datos críticos. Admin Operativo; Empresas, proyectos, tickets, estados, configuración y seguimiento de implementación. Soporte; Tickets, notas, estados, escalamiento, FAQs y seguimiento de resolución. Finanzas; Facturación, pagos, planes, costos, rentabilidad y métricas financieras. Comercial / Account Manager; Planes, upgrades, downgrades, cancelaciones, riesgo y relación con cliente. Técnico; Bugs, logs, tickets escalados, estado técnico y resolución de incidentes. | DOC-09 §5.4 Roles y permisos internos |
| 2 | 5.5 Administración de planes | *Campo**; **Descripción** Nombre del plan; Ejemplo: Starter, Growth, Scale. Precio mensual; Valor recurrente mensual del plan. SQLs incluidos; Cantidad mensual incluida en el plan. Precio por SQL extra; Valor unitario por SQL adicional. Nivel de soporte; Soporte incluido según plan. Clientes activos; Cantidad de empresas usando ese plan. Estado; Activo o inactivo para nuevas contrataciones. | DOC-09 §5.5 Administración de planes |
| 1 | 6. Operación y Soporte | La sección de Operación y Soporte debe permitir controlar fricción, tickets, escalamiento, carga operativa y cumplimiento de SLA. Es la evolución natural del soporte MVP por WhatsApp + tabla interna. | DOC-09 §6. Operación y Soporte |
| 2 | 6.1 KPIs operativos y de SLA | *KPI**; **Definición**; **Objetivo** Tickets abiertos; Tickets no resueltos ni cerrados.; Medir carga actual. Tickets nuevos hoy; Casos creados durante el día.; Control de demanda diaria. Tickets vencidos SLA; Casos que superaron el tiempo objetivo.; Identificar incumplimientos. Tiempo de primera respuesta; Tiempo desde creación hasta primera respuesta.; Medir velocidad de atención. Tiempo de resolución; Tiempo desde creación hasta resolución.; Medir eficiencia. % SLA cumplido; Tickets dentro de SLA / tickets totales.; Control de calidad. Tickets por cliente; Cantidad de casos por empresa.; Detectar cuentas problemáticas. Tickets por módulo; Casos agrupados por módulo del producto.; Detectar fricción de UX/producto. Escalados técnico; Tickets que requieren revisión técnica.; Medir estabilidad. FAQ/video creado; Tickets convertidos en contenido de ayuda.; Aprendizaje operativo. | DOC-09 §6.1 KPIs operativos y de SLA |
| 2 | 6.2 SLA recomendado | *Prioridad**; **Tipo de caso**; **Primera respuesta**; **Resolución objetivo** P0; Plataforma caída, cliente bloqueado o sin acceso operativo.; 2 h hábiles; Mismo día hábil P1; Problema operativo importante o datos críticos afectados.; 4 h hábiles; 24 h hábiles P2; Duda funcional, facturación normal o solicitud menor.; 8 h hábiles; 24-48 h hábiles P3; Mejora, consulta general o solicitud futura.; 24 h hábiles; 48-72 h hábiles | DOC-09 §6.2 SLA recomendado |
| 2 | 6.3 Tabla interna de tickets | *Campo**; **Descripción** Ticket; Código visible: SUP-000123. Empresa; Empresa asociada al caso. Categoría; Uso, datos, facturación, pagos, técnico, configuración, plan o cancelación. Prioridad; P0, P1, P2 o P3. Estado; Nuevo, en revisión, esperando cliente, escalado técnico, escalado comercial, resuelto o cerrado. SLA; Estado de cumplimiento: dentro, por vencer, vencido. Responsable; Usuario interno asignado. Fechas; Creación, primera respuesta, última actualización, resolución y cierre. | DOC-09 §6.3 Tabla interna de tickets |
| 2 | 6.4 Alertas operativas | Cliente con más de X tickets en 7 días. Cliente sin login en 7 días. Cliente sin reportes descargados o revisados. Ticket P0 o P1 sin responsable asignado. Ticket próximo a incumplir SLA. Cliente con pago vencido y tickets abiertos. Cliente que reporta el mismo problema más de una vez. Cliente con consumo de soporte superior a su margen estimado. | DOC-09 §6.4 Alertas operativas |
| 1 | 7. Finanzas y Rentabilidad | La sección financiera debe medir no solo ingresos, sino rentabilidad real por cliente. El objetivo es saber qué empresas y planes aportan margen y cuáles consumen operación. | DOC-09 §7. Finanzas y Rentabilidad |
| 2 | 7.1 KPIs financieros principales | *KPI**; **Definición** MRR; Ingresos recurrentes mensuales activos. ARR; MRR multiplicado por 12. ARPA; Revenue promedio por cuenta activa. Revenue mensual total; MRR + SQLs extra + add-ons no recurrentes del mes. SQL revenue; Ingresos generados por SQLs extra. Pagos pendientes; Monto pendiente de cobro. Pagos vencidos; Monto vencido por clientes. Gross margin; Revenue menos costos variables directos. Contribution margin; Revenue menos costos variables, soporte y operación directa. Churn MRR; MRR perdido por cancelaciones. Expansion MRR; MRR ganado por upgrades, extras o add-ons. NRR; Retención neta de ingresos incluyendo expansión. | DOC-09 §7.1 KPIs financieros principales |
| 2 | 7.2 Rentabilidad por cliente | *Campo**; **Descripción** Revenue cliente; Precio mensual del plan + cargos por SQL extra + add-ons. Costos variables; IA, WhatsApp/API, hosting, herramientas y procesamiento asociado al cliente. Costo de soporte; Horas de soporte del cliente x costo hora interno. Margen bruto; Revenue cliente - costos variables directos. Margen contribución; Revenue cliente - costos variables - soporte - costos operativos asignados. Rentabilidad %; Margen contribución / revenue cliente. | DOC-09 §7.2 Rentabilidad por cliente |
| 2 | 7.3 Fórmulas financieras clave | *Métrica**; **Fórmula** Revenue cliente; precio mensual del plan + SQLs extra + add-ons Costos variables; costo IA + WhatsApp/API + hosting + herramientas + procesamiento Costo soporte; horas soporte del cliente x costo hora interno Margen bruto; revenue cliente - costos variables Margen contribución; revenue cliente - costos variables - costo soporte - operación directa Rentabilidad %; margen contribución / revenue cliente Break-even clientes; costos fijos mensuales SimpliaLeads / margen contribución promedio por cliente | DOC-09 §7.3 Fórmulas financieras clave |
| 2 | 7.4 Rentabilidad por SQL | *Métrica**; **Fórmula / lectura** Revenue por SQL; Revenue total del cliente / SQLs generados. Costo por SQL; Costos variables asociados / SQLs generados. Margen por SQL; Revenue por SQL - costo por SQL. Uso menor a 30%; Riesgo de churn o plan demasiado alto. Uso 50-80%; Rango saludable. Uso 80-100%; Posible upgrade. Uso superior a 100%; Generación de revenue extra o necesidad de cambio de plan. | DOC-09 §7.4 Rentabilidad por SQL |
| 1 | 8. SaaS Metrics | La sección SaaS Metrics debe entregar una vista gerencial de crecimiento, retención, expansión y unit economics. Para la Fase 2 MVP, varias métricas pueden ser calculadas con inputs manuales mientras se consolidan integraciones automáticas. *Métrica**; **Fórmula**; **Lectura** MRR; Suma de ingresos recurrentes mensuales activos.; Base de revenue mensual. ARR; MRR x 12.; Proyección anualizada. ARPA; MRR / clientes activos.; Revenue promedio por cuenta. Customer Churn; Clientes perdidos / clientes al inicio del periodo.; Pérdida de clientes. Revenue Churn; MRR perdido / MRR inicial.; Pérdida de revenue. Expansion MRR; Upgrades + add-ons + extras recurrentes.; Crecimiento dentro de cuentas. Contraction MRR; Downgrades o reducción de add-ons.; Pérdida parcial de revenue. NRR; (MRR inicial + expansion - contraction - churn) / MRR inicial.; Retención neta de ingresos. GRR; (MRR inicial - contraction - churn) / MRR inicial.; Retención sin expansión. CAC; Ventas + marketing / nuevos clientes.; Costo de adquisición. Payback; CAC / margen bruto mensual por cliente.; Meses para recuperar CAC. LTV; ARPA x gross margin % / churn mensual.; Valor esperado del cliente. | DOC-09 §8. SaaS Metrics |
| 1 | 9. Alertas internas | *Alerta**; **Condición sugerida**; **Acción esperada** Cliente no rentable; Margen contribución menor a 0.; Revisar soporte, precio, plan o continuidad. Bajo uso; Menos de 30% de SQLs incluidos usados.; Activación, educación o revisión de valor. Exceso de soporte; Más de X tickets/mes o costo soporte alto.; Account review y ajuste de proceso. Candidato a upgrade; Más de 90% de SQLs usados.; Oferta de plan superior. Riesgo de churn; Bajo uso + muchos tickets + sin reportes.; Intervención comercial. Pago vencido; Fecha de pago superada.; Cobranza y seguimiento. Revenue at risk; Cancelación solicitada o cuenta at _risk.; Plan de retención. Plan poco rentable; Margen promedio bajo por plan.; Revisar pricing o límites del plan. | DOC-09 §9. Alertas internas |
| 1 | 10. Modelo de datos mínimo | El siguiente modelo es suficiente para implementar la Fase 2 MVP. Puede ampliarse en Fase 3 con integraciones financieras y BI avanzado. *Tabla**; **Campos mínimos** internal _users; id, name, email, role, status, created _at companies; id, name, status, plan _id, owner _internal _id, created _at, activated _at, churned _at plans; id, name, monthly _price, included _sqls, extra _sql _price, support _level, is _active projects; id, company _id, name, status, channel _status, created _at, last _activity _at subscriptions; id, company _id, plan _id, status, billing _cycle _start, billing _cycle _end, next _payment _date billing _usage; id, company _id, used _sqls, included _sqls, extra _sqls, estimated _extra _charge, period _start, period _end support _tickets; id, company _id, category, priority, status, assigned _to, sla _due _at, first _response _at, resolved _at company _costs; id, company _id, period, ai _cost, whatsapp _cost, hosting _cost, tools _cost, support _hours, support _cost, other _costs, total _cost financial _metrics _monthly; id, period, mrr, arr, arpa, gross _margin, churn _mrr, expansion _mrr, nrr, grr, cac, ltv, payback _period | DOC-09 §10. Modelo de datos mínimo |
| 1 | 11. Eventos y auditoría | *Evento**; **Descripción** internal _dashboard _viewed; Usuario interno abrió el dashboard general. company _status _updated; Cambio de estado de empresa. plan _updated; Plan editado o asignado a empresa. ticket _created; Ticket interno creado. ticket _sla _breached; Ticket incumplió SLA. ticket _resolved; Ticket marcado como resuelto. payment _status _updated; Estado de pago actualizado manualmente. cost _record _updated; Costo de cliente actualizado. risk _alert _created; Sistema creó alerta de riesgo. churn _marked; Cliente marcado como churned. upgrade _opportunity _created; Cliente identificado como candidato a upgrade. *Auditoría obligatoria** Toda edición manual de plan, estado de empresa, facturación, costos, tickets críticos o cancelación debe quedar registrada en audit _logs con usuario, fecha y valores antes/después. | DOC-09 §11. Eventos y auditoría |
| 1 | 12. Requisitos de seguridad y permisos | El módulo interno no debe ser accesible para clientes. El acceso debe controlarse por rol interno y permisos explícitos. Finanzas sensibles, costos y rentabilidad deben estar restringidos a Super Admin y Finanzas. Los cambios de plan, estado de pago, suspensión y cancelación deben requerir permisos elevados. Toda acción crítica debe registrarse en auditoría. Debe existir protección contra acceso directo por URL a rutas internas no autorizadas. La información personal de contactos debe mostrarse solo a roles que la necesiten para operar. | DOC-09 §12. Requisitos de seguridad y permisos |
| 1 | 13. Flujos internos principales | Sección estructural sin texto narrativo adicional. | DOC-09 §13. Flujos internos principales |
| 2 | 13.1 Revisión diaria de operación | 1 . Operaciones abre Dashboard General Interno. 2 . Revisa tickets abiertos, SLA incumplidos y clientes en riesgo. 3 . Filtra tickets P0/P1 y asigna responsables. 4 . Revisa empresas con pagos vencidos o bajo uso. 5 . Actualiza estados y registra acciones en notas internas. | DOC-09 §13.1 Revisión diaria de operación |
| 2 | 13.2 Revisión semanal financiera | 1 . Finanzas abre Finanzas y Rentabilidad. 2 . Revisa MRR, pagos pendientes, pagos vencidos y SQL revenue. 3 . Revisa rentabilidad por cliente y clientes con margen negativo. 4 . Valida oportunidades de upgrade por exceso de SQLs. 5 . Exporta o reporta métricas para dirección. | DOC-09 §13.2 Revisión semanal financiera |
| 2 | 13.3 Revisión mensual SaaS | 1 . Dirección abre SaaS Metrics. 2 . Revisa MRR, ARR, ARPA, churn, expansion MRR, NRR, gross margin y payback. 3 . Identifica cambios de pricing, planes poco rentables y clientes con riesgo de churn. 4 . Define acciones de retención, expansión o mejora de producto. | DOC-09 §13.3 Revisión mensual SaaS |
| 1 | 14. Plan de implementación Fase 2 MVP | *Fase**; **Entregables**; **Prioridad** Sprint 1: Base interna; Roles internos, rutas protegidas, lista de empresas, perfil de empresa, estados y audit _logs.; Crítica Sprint 2: Operación y soporte; Tabla de tickets, estados, prioridades, SLA, responsables, filtros y alertas básicas.; Crítica Sprint 3: Finanzas base; Planes, suscripciones, uso de SQLs, pagos, revenue por cliente y pagos pendientes/vencidos.; Alta Sprint 4: Rentabilidad; Costos estimados por cliente, margen bruto, margen contribución y rentabilidad por empresa.; Alta Sprint 5: SaaS Metrics; MRR, ARR, ARPA, churn, expansion/contraction MRR, NRR, CAC manual, LTV y payback estimado.; Media/Alta Sprint 6: Alertas y QA; Alertas de riesgo, cliente no rentable, exceso de soporte, bajo uso, candidato a upgrade y SLA vencido.; Media | DOC-09 §14. Plan de implementación Fase 2 MVP |
| 1 | 15. Criterios de aceptación | 1 . El módulo interno solo es accesible para usuarios internos autorizados. 2 . Existe una lista de empresas con estado, plan, pago, SQLs, tickets y responsable interno. 3 . Cada empresa tiene perfil interno con información general, operativa, financiera y de riesgo. 4 . Se pueden administrar planes con precio, SQLs incluidos y precio por SQL extra. 5 . Existe tabla de tickets con estado, prioridad, responsable y SLA. 6 . El sistema calcula tickets vencidos y porcentaje de SLA cumplido. 7 . Finanzas puede ver MRR, ARR, ARPA, pagos pendientes y pagos vencidos. 8 . El sistema muestra SQLs extra estimados y revenue adicional por SQLs. 9 . Se puede registrar costo estimado por cliente y calcular margen estimado. 10 . El sistema identifica clientes no rentables, en riesgo y candidatos a upgrade. 11 . Existe una sección de SaaS Metrics con métricas críticas de crecimiento, retención y unit economics. 12 . Toda acción crítica queda registrada en audit _logs. 13 . La información financiera sensible está restringida por permisos. | DOC-09 §15. Criterios de aceptación |
| 1 | 16. Definition of Done | *Elemento**; **Condición para considerarse listo** Administración; Empresas, planes, proyectos, responsables y estados gestionables desde consola interna. Operación; Tickets, prioridades, SLA y responsables visibles y operables. Finanzas; Revenue, pagos, uso de SQLs, extras y margen estimado visibles. SaaS Metrics; Métricas clave calculadas o ingresadas manualmente y visibles por periodo. Alertas; Alertas básicas de riesgo, SLA, pago, bajo uso, soporte excesivo y rentabilidad. Seguridad; Permisos por rol, rutas protegidas y auditoría de acciones críticas. QA; Cálculos validados con casos de prueba y datos de ejemplo. Documentación; Criterios funcionales, estados, fórmulas y flujos documentados para desarrollo y operación. | DOC-09 §16. Definition of Done |
| 1 | 17. Recomendación final | El módulo interno de administración debe convertirse en el centro de mando de SimpliaLeads. La prioridad no es tener visualizaciones complejas, sino contar con una fuente de verdad para operar clientes, cumplir SLA, controlar pagos, entender rentabilidad y tomar decisiones SaaS. *Métrica más importante por cliente** Rentabilidad por empresa = revenue mensual - costos variables - costo de soporte. Esta métrica permite identificar qué clientes hacen crecer SimpliaLeads y cuáles consumen operación sin aportar margen. SimpliaLeads - Documento técnico interno - Fase 2 MVP | DOC-09 §17. Recomendación final |

### Dictamen

El contenido de DOC-09 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 24. DOC-10 - SimpliaLeads_Implementacion_Modulo_Facturacion_MVP.md

**Propósito:** Especificar pantalla, datos, estados, solicitudes, seguridad, eventos y administración de facturación.

**Estado actual:** Los planes, suscripciones, ledger y snapshots ya existen. Faltan UI cliente, records de pago, solicitudes y documentos.

**Iniciativas relacionadas:** INI-05

### Conclusiones principales
- El cálculo debe usar snapshots de período y distinguir estimado/final.
- Las acciones críticas son manuales y auditadas.
- Los documentos financieros necesitan almacenamiento privado.
- El cliente no puede editar precio, consumo ni estados.

### Solapamientos

Implementa DOC-04 y P16-P19.

### Contradicciones o adaptación requerida

El esquema recomendado debe adaptarse a tablas existentes y a la cuota WhatsApp añadida posteriormente.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SIMPLIALEADS \| Documento técnico de implementación *SIMPLIA** CONTROL COMERCIAL *Documento Técnico de Implementación** *Módulo Interno de Facturación - MVP** SimpliaLeads *Definición técnica vigente** El MVP contempla un solo perfil inicial por empresa: Gerencia. El módulo de facturación debe permitir visualizar plan, fecha de pago, consumo de SQLs, cargos extra estimados, solicitudes de cambio de plan, historial básico y cancelación de suscripción. Versión 1.0 \| 07 de julio de 2026 | DOC-10 §Introducción y control |
| 1 | Control del documento | *Campo**; **Detalle** Producto; SimpliaLeads Documento; Implementación técnica del módulo interno de facturación Versión; 1 .0 Fecha; 07/07/2026 Perfil de usuario MVP; Gerencia Alcance; Dashboard de facturación, uso de SQLs, cambios de plan, cancelación y administración interna básica Fuera de alcance; Pasarela de pago automática, cobro con tarjeta, prorrateo automático, conciliación bancaria automática, dunning avanzado | DOC-10 §Control del documento |
| 1 | 1. Resumen ejecutivo | Este documento define la implementación técnica del módulo interno de facturación para el MVP de SimpliaLeads. El módulo estará disponible dentro del dashboard para el perfil Gerencia, que será el único perfil inicial por empresa. El objetivo es que el cliente pueda controlar su suscripción, entender su consumo mensual de SQLs, anticipar cargos adicionales, solicitar cambios de plan y solicitar cancelación de suscripción. En esta versión, los cambios críticos se gestionan mediante solicitudes revisadas manualmente por el equipo de Simplia. | DOC-10 §1. Resumen ejecutivo |
| 1 | 2. Objetivo del módulo | Permitir que Gerencia visualice y gestione la relación comercial de su empresa con SimpliaLeads desde un panel claro, trazable y operativo. Ver plan actual, precio mensual y estado de cuenta. Ver próxima fecha de pago y ciclo de facturación vigente. Ver SQLs incluidos, usados, restantes y excedentes del mes. Ver cargos adicionales estimados por SQLs extra. Solicitar upgrade o downgrade de plan. Solicitar cancelación de suscripción. Revisar historial básico de pagos y facturas. Contactar soporte administrativo en caso de dudas. | DOC-10 §2. Objetivo del módulo |
| 1 | 3. Alcance MVP | *Incluido en MVP**; **Descripción** Vista de suscripción; Plan actual, precio mensual, estado, método de pago y próxima fecha de pago. Uso de SQLs; SQLs incluidos, usados, restantes y extra por ciclo de facturación. Estimación de cobro; Desglose de plan base, SQLs extra y total estimado del próximo cobro. Cambio de plan; Solicitud de upgrade o downgrade con revisión manual por Simplia. Cancelación; Solicitud de cancelación con motivo obligatorio y fecha efectiva a confirmar. Historial de pagos; Listado básico de periodos, montos, estados y documentos asociados. Vista interna Simplia; Gestión manual de pagos, estados, cambios de plan y cancelaciones. | DOC-10 §3. Alcance MVP |
| 1 | 4. Supuestos funcionales | Cada empresa tendrá inicialmente un solo perfil de acceso: Gerencia. La facturación se calcula por ciclos mensuales definidos por empresa. Los SQLs incluidos se reinician al inicio de cada ciclo de facturación. Los SQLs extra se estiman en tiempo real, pero se confirman al cierre del ciclo. Los pagos del MVP pueden seguir operando de forma manual mediante transferencia y validación interna. Los cambios de plan no se aplican automáticamente en MVP; se registran como solicitudes internas. La cancelación no elimina datos automáticamente y debe respetar saldos pendientes y cierre de ciclo. | DOC-10 §4. Supuestos funcionales |
| 1 | 5. Arquitectura funcional del módulo | El módulo debe presentarse como una sección dentro del dashboard principal bajo el nombre Facturación. La pantalla debe estar orientada a lectura ejecutiva y a acciones administrativas de bajo riesgo. *Sección**; **Propósito**; **Prioridad** Resumen de suscripción; Mostrar plan, estado, próxima fecha de pago y método de pago.; Alta Uso mensual de SQLs; Mostrar consumo actual, SQLs restantes y SQLs extra.; Crítica Cargos adicionales estimados; Estimar el próximo cobro total y explicar el origen del cargo.; Crítica Planes y cambios; Permitir solicitar cambio a plan mayor o menor.; Alta Historial de pagos; Dar trazabilidad básica de facturas, pagos y estados.; Alta Cancelación; Permitir solicitar cancelación con motivo obligatorio.; Alta Soporte administrativo; Dar un canal claro para dudas de facturación.; Media | DOC-10 §5. Arquitectura funcional del módulo |
| 1 | 6. Vista cliente: estructura de pantalla | Sección estructural sin texto narrativo adicional. | DOC-10 §6. Vista cliente: estructura de pantalla |
| 2 | 6.1 Header del módulo | Título: Facturación Subtítulo sugerido: Administra tu plan, pagos, consumo de SQLs y suscripción. Acciones visibles: Descargar historial, Contactar soporte, Actualizar datos. | DOC-10 §6.1 Header del módulo |
| 2 | 6.2 Bloque 1: Resumen de suscripción | *Card**; **Campos mínimos**; **Comportamiento** Plan actual; Nombre del plan, precio mensual, SQLs incluidos, costo por SQL adicional.; Debe mostrar badge de plan actual. Próxima fecha de pago; Fecha, días restantes, periodo actual y estado de pago.; Debe actualizarse según ciclo vigente. Estado de cuenta; Activo, pendiente, vencido, en revisión, suspendido o cancelado.; Debe usar color semántico. Método de pago; Transferencia bancaria / pago manual / botón de pago próximamente.; En MVP el pago automático aparece como próximamente si aplica. | DOC-10 §6.2 Bloque 1: Resumen de suscripción |
| 2 | 6.3 Bloque 2: Uso mensual de SQLs | Este bloque es obligatorio y debe explicar con claridad el consumo del cliente dentro del ciclo actual. *Elemento**; **Descripción** SQLs incluidos; Cantidad de SQLs incluidos en el plan contratado. SQLs usados; Cantidad de SQLs generados durante el ciclo vigente. SQLs restantes; SQLs disponibles antes de generar cargos adicionales. SQLs extra; SQLs que superan el límite incluido del plan. Barra de progreso; Representa used _sqls / included _sqls con estados visuales. Fecha de corte; Fecha en la que se cierra el ciclo actual y se calcula el cobro final. | DOC-10 §6.3 Bloque 2: Uso mensual de SQLs |
| 2 | 6.4 Estados visuales de consumo | *Uso del límite**; **Estado**; **Mensaje sugerido** 0% - 70%; Normal; Tu consumo se encuentra dentro del plan. 71% - 90%; Atención; Estás cerca de consumir tus SQLs incluidos. 91% - 100%; Crítico; Estás por consumir todos tus SQLs incluidos. Más de 100%; Excedido; Ya se están generando SQLs adicionales este mes. | DOC-10 §6.4 Estados visuales de consumo |
| 2 | 6.5 Bloque 3: Próximo cobro estimado | El módulo debe mostrar un desglose claro del próximo cobro estimado para evitar reclamos al cierre del ciclo. *Campo**; **Cálculo / origen** Plan base; monthly _price del plan actual. SQLs adicionales; max(0, used _sqls - included _sqls). Cargo adicional estimado; extra _sqls * extra _sql _price. Total estimado; monthly _price + extra _charge _estimated. Fecha de cobro; next _payment _date de la suscripción. *Disclaimer obligatorio** Este valor es una estimación basada en tu consumo actual. El monto final se calculará al cierre de tu ciclo de facturación. | DOC-10 §6.5 Bloque 3: Próximo cobro estimado |
| 2 | 6.6 Bloque 4: Cambiar plan | El cambio de plan debe operar como solicitud en el MVP. Esto evita problemas de prorrateo, cambios a mitad de ciclo y downgrade oportunista después de haber consumido SQLs extra. *Acción**; **Regla MVP** Upgrade; Se registra una solicitud de cambio a plan mayor. Simplia revisa y confirma manualmente. Downgrade; Se registra una solicitud de cambio a plan menor. Por defecto aplica desde el próximo ciclo, sujeto a revisión. Plan actual; Debe aparecer marcado y sin botón activo de cambio. Solicitud pendiente; Debe mostrarse estado visible al cliente: pendiente, aprobada, rechazada o programada. | DOC-10 §6.6 Bloque 4: Cambiar plan |
| 2 | 6.7 Bloque 5: Historial de pagos | El historial debe reducir soporte administrativo y permitir que Gerencia entienda qué se cobró, por qué se cobró y en qué estado está cada periodo. *Campo**; **Descripción** Periodo; Ciclo facturado. Fecha de emisión; Fecha en la que se generó el registro de cobro o factura. Fecha de vencimiento; Fecha límite de pago. Plan base; Monto del plan contratado. Extras; Monto por SQLs adicionales. Total; Monto total del periodo. Estado; Pendiente, pagado, vencido, en revisión, suspendido o cancelado. Documento; Factura, recibo o comprobante asociado. | DOC-10 §6.7 Bloque 5: Historial de pagos |
| 2 | 6.8 Bloque 6: Cancelar suscripción | La cancelación debe existir, pero no debe ejecutarse de forma instantánea en el MVP. Debe registrarse como solicitud interna con motivo obligatorio. *Paso**; **Experiencia** 1 . Clic en cancelar; Se abre modal de confirmación. 2 . Motivo obligatorio; Cliente selecciona precio, bajo uso, pocos SQLs, problema técnico, cambio de proveedor u otro. 3 . Confirmación; Cliente acepta que la baja puede aplicar al final del ciclo y que saldos pendientes deben regularizarse. 4 . Solicitud enviada; Simplia revisa y confirma fecha efectiva de cancelación. | DOC-10 §6.8 Bloque 6: Cancelar suscripción |
| 1 | 7. Vista interna Simplia | El MVP requiere una vista administrativa básica para que el equipo de Simplia pueda operar manualmente los procesos que no serán automatizados todavía. *Función interna**; **Descripción** Listado de empresas; Ver empresa, plan actual, estado de cuenta, próximo pago y consumo de SQLs. Gestión de pagos; Marcar pago como pendiente, en revisión, pagado, vencido o suspendido. Carga de documentos; Subir factura, recibo o comprobante asociado a un periodo. Cambio de plan; Aprobar, rechazar o programar solicitudes de upgrade/downgrade. Cancelación; Aprobar, rechazar o completar solicitudes de baja. Ajustes manuales; Corregir SQLs, cargos extra, fecha de corte o estado cuando sea necesario. Notas internas; Registrar comentarios de revisión administrativa o comercial. | DOC-10 §7. Vista interna Simplia |
| 1 | 8. Reglas de negocio | Sección estructural sin texto narrativo adicional. | DOC-10 §8. Reglas de negocio |
| 2 | 8.1 SQLs | Los SQLs se cuentan por ciclo de facturación. Los SQLs incluidos se reinician al inicio de cada ciclo. Los SQLs extra se calculan únicamente después de superar el límite del plan. El cargo adicional se estima en tiempo real, pero se confirma al cierre del ciclo. La definición de SQL debe estar visible para el cliente desde el módulo. | DOC-10 §8.1 SQLs |
| 2 | 8.2 Planes | El upgrade puede solicitarse durante el ciclo, pero requiere revisión interna en MVP. El downgrade debe aplicar desde el próximo ciclo, salvo aprobación manual distinta. No se debe permitir que un downgrade elimine cargos extra ya generados. Toda solicitud debe quedar auditada con fecha, usuario, plan actual, plan solicitado y estado. | DOC-10 §8.2 Planes |
| 2 | 8.3 Cancelación | La cancelación aplica por defecto al final del ciclo pagado. La cancelación no elimina datos automáticamente. Si existen pagos pendientes, la cuenta debe regularizarlos antes del cierre definitivo. Si existen SQLs extra generados, deben cobrarse al cierre del ciclo. Toda cancelación debe tener motivo registrado. | DOC-10 §8.3 Cancelación |
| 2 | 8.4 Pagos | En MVP, los pagos pueden mantenerse como pagos manuales por transferencia bancaria. Solo usuarios internos autorizados pueden marcar un periodo como pagado. El estado vencido puede generar alerta visible en el módulo. La suspensión automática queda fuera del MVP, pero el estado suspendido debe existir para control manual. | DOC-10 §8.4 Pagos |
| 1 | 9. Fórmulas y cálculos | remaining _sqls = max(0, included _sqls - used _sqls) extra _sqls = max(0, used _sqls - included _sqls) extra _charge _estimated = extra _sqls * extra _sql _price total _estimated _charge = monthly _price + extra _charge _estimated usage _percentage = used _sqls / included _sqls El sistema debe manejar el caso included _sqls = 0 si en el futuro existieran planes personalizados o ilimitados. Para el MVP, se recomienda que todos los planes tengan un límite explícito de SQLs incluidos. | DOC-10 §9. Fórmulas y cálculos |
| 1 | 10. Modelo de datos recomendado | Sección estructural sin texto narrativo adicional. | DOC-10 §10. Modelo de datos recomendado |
| 2 | 10.1 Tabla: plans | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador del plan. name; text; Nombre del plan. monthly _price; numeric; Precio mensual base. included _sqls; integer; SQLs incluidos por ciclo. extra _sql _price; numeric; Precio por SQL adicional. is _active; boolean; Indica si el plan está disponible. created _at; timestamp; Fecha de creación. | DOC-10 §10.1 Tabla: plans |
| 2 | 10.2 Tabla: subscriptions | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador de la suscripción. company _id; uuid; Empresa asociada. plan _id; uuid; Plan vigente. status; text; active / pending / overdue / suspended / cancelled. billing _cycle _start; date; Inicio del ciclo vigente. billing _cycle _end; date; Fin del ciclo vigente. next _payment _date; date; Próxima fecha de pago. cancelled _at; timestamp; Fecha de solicitud o ejecución de cancelación. cancellation _effective _date; date; Fecha efectiva de baja. | DOC-10 §10.2 Tabla: subscriptions |
| 2 | 10.3 Tabla: billing _usage | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador del registro de uso. company _id; uuid; Empresa asociada. subscription _id; uuid; Suscripción relacionada. period _start; date; Inicio del periodo. period _end; date; Fin del periodo. included _sqls; integer; SQLs incluidos en el periodo. used _sqls; integer; SQLs usados. remaining _sqls; integer; SQLs restantes. extra _sqls; integer; SQLs extra. extra _charge _estimated; numeric; Monto adicional estimado. total _estimated _charge; numeric; Cobro total estimado. last _calculated _at; timestamp; Última actualización del cálculo. | DOC-10 §10.3 Tabla: billing _usage |
| 2 | 10.4 Tabla: billing _records | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador del registro de cobro. company _id; uuid; Empresa asociada. subscription _id; uuid; Suscripción asociada. period _label; text; Etiqueta del periodo, por ejemplo Jul 2026. base _amount; numeric; Monto del plan. extra _amount; numeric; Monto por SQLs extra. total _amount; numeric; Monto total. due _date; date; Fecha de vencimiento. status; text; pending / paid / overdue / under _review / cancelled. invoice _file _url; text; URL de factura o documento. payment _proof _url; text; URL de comprobante, si aplica. paid _at; timestamp; Fecha de pago aprobado. | DOC-10 §10.4 Tabla: billing _records |
| 2 | 10.5 Tabla: plan _change _requests | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador de la solicitud. company _id; uuid; Empresa solicitante. current _plan _id; uuid; Plan actual. requested _plan _id; uuid; Plan solicitado. change _type; text; upgrade / downgrade. status; text; pending / approved / rejected / scheduled. requested _at; timestamp; Fecha de solicitud. effective _date; date; Fecha de aplicación. reviewed _by; uuid; Usuario interno que revisó. review _comment; text; Comentario de revisión. | DOC-10 §10.5 Tabla: plan _change _requests |
| 2 | 10.6 Tabla: cancellation _requests | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador de cancelación. company _id; uuid; Empresa asociada. subscription _id; uuid; Suscripción asociada. reason; text; Motivo de cancelación. details; text; Comentario adicional. status; text; pending / approved / rejected / completed. requested _at; timestamp; Fecha de solicitud. effective _date; date; Fecha efectiva de baja. reviewed _by; uuid; Usuario interno que revisó. | DOC-10 §10.6 Tabla: cancellation _requests |
| 1 | 11. Endpoints sugeridos | *Método**; **Ruta**; **Uso** GET; /api/billing/summary; Resumen de plan, ciclo, consumo y cobro estimado para Gerencia. GET; /api/billing/plans; Listado de planes disponibles para comparación. GET; /api/billing/history; Historial de pagos/facturas de la empresa. POST; /api/billing/plan-change-request; Crear solicitud de upgrade o downgrade. POST; /api/billing/cancellation-request; Crear solicitud de cancelación. GET; /api/admin/billing/companies; Vista interna de empresas y estados de facturación. PATCH; /api/admin/billing/records/:id; Actualizar estado de un registro de pago. PATCH; /api/admin/billing/plan-change-requests/:id; Aprobar, rechazar o programar cambio de plan. PATCH; /api/admin/billing/cancellation-requests/:id; Gestionar solicitud de cancelación. | DOC-10 §11. Endpoints sugeridos |
| 1 | 12. Estados técnicos | *Entidad**; **Estado**; **Descripción** subscription; active; Suscripción activa y al día. subscription; pending; Suscripción creada, pendiente de primer pago o revisión. subscription; overdue; Fecha de pago vencida. subscription; suspended; Cuenta suspendida manualmente por Simplia. subscription; cancelled; Suscripción cancelada. billing _record; pending; Pago o factura pendiente. billing _record; under _review; Comprobante o pago en revisión. billing _record; paid; Pago aprobado. billing _record; overdue; Pago vencido. plan _change _request; scheduled; Cambio aprobado para una fecha futura. cancellation _request; completed; Cancelación ejecutada. | DOC-10 §12. Estados técnicos |
| 1 | 13. Eventos recomendados | *Evento**; **Descripción** billing _viewed; Gerencia abrió el módulo de facturación. usage _limit _70 _reached; La empresa alcanzó 70% de SQLs incluidos. usage _limit _90 _reached; La empresa alcanzó 90% de SQLs incluidos. usage _limit _100 _reached; La empresa consumió todos sus SQLs incluidos. extra _sql _generated; Se generó un SQL adicional cobrable. plan _change _requested; Cliente solicitó cambio de plan. upgrade _requested; Cliente solicitó plan mayor. downgrade _requested; Cliente solicitó plan menor. subscription _cancel _requested; Cliente solicitó cancelación. invoice _viewed; Cliente abrió detalle de factura o registro. payment _status _viewed; Cliente revisó estado de pago. | DOC-10 §13. Eventos recomendados |
| 1 | 14. Notificaciones MVP | Las notificaciones pueden ser internas y/o por email en MVP. La prioridad es asegurar que Simplia se entere de solicitudes críticas y que el cliente reciba confirmación de recepción. *Trigger**; **Destinatario**; **Mensaje / Acción** Solicitud de cambio de plan; Equipo Simplia (mail); Nueva solicitud de upgrade/downgrade pendiente de revisión. Solicitud de cancelación; Equipo Simplia (mail); Nueva solicitud de cancelación con motivo registrado. Plan aprobado o rechazado; Cliente (mail); Estado actualizado de la solicitud de cambio de plan. Cancelación aprobada; Cliente (Mail); Fecha efectiva de baja confirmada. Uso superior a 80%; Cliente Mail; Alerta de proximidad al límite de SQLs incluidos. SQLs extra generados; NO; Aviso de que se están generando cargos adicionales estimados. | DOC-10 §14. Notificaciones MVP |
| 1 | 15. Seguridad y permisos | Solo el perfil Gerencia puede ver el módulo de facturación en el MVP. Solo usuarios internos autorizados de Simplia pueden cambiar estados de pago, aprobar solicitudes o cancelar suscripciones. El cliente no puede editar directamente el consumo de SQLs, precio del plan, fechas de ciclo ni estados de pago. Toda acción administrativa debe registrar usuario, fecha, estado anterior y estado nuevo. Los documentos de facturación deben almacenarse en una ruta segura asociada a company _id y billing _record _id. | DOC-10 §15. Seguridad y permisos |
| 1 | 16. Copy UX mínimo | *Contexto**; **Texto sugerido** Definición SQL; JUSTIN TIENE YA Consumo normal; Tu consumo se encuentra dentro de los SQLs incluidos en tu plan. Cerca del límite; Estás cerca de consumir todos los SQLs incluidos en tu plan. Límite alcanzado; Has consumido todos tus SQLs incluidos. Los próximos SQLs generarán cargos adicionales. Cargo estimado; Este valor es una estimación basada en tu consumo actual. El monto final se calculará al cierre del ciclo. Cambio de plan; Tu solicitud fue enviada. Nuestro equipo revisará el cambio y te confirmará la fecha de aplicación. Cancelación; Tu solicitud de cancelación fue enviada. Nuestro equipo confirmará la fecha efectiva de baja. | DOC-10 §16. Copy UX mínimo |
| 1 | 17. Criterios de aceptación MVP | Gerencia puede abrir el módulo de facturación desde el dashboard. Gerencia puede ver el plan actual, precio mensual y estado de cuenta. Gerencia puede ver la próxima fecha de pago y el ciclo vigente. Gerencia puede ver SQLs incluidos, usados, restantes y extra. El sistema calcula cargos adicionales estimados por SQLs extra. El sistema muestra el próximo cobro estimado con desglose. Gerencia puede solicitar upgrade de plan. Gerencia puede solicitar downgrade de plan. El downgrade no se aplica inmediatamente sin revisión interna. Gerencia puede solicitar cancelación con motivo obligatorio. Gerencia puede ver historial básico de pagos o facturas. Simplia puede aprobar, rechazar o programar solicitudes desde una vista interna. Simplia puede marcar pagos como pendientes, en revisión, pagados, vencidos o suspendidos. Todas las acciones críticas quedan auditadas. El cliente entiende cuándo y por qué se le cobraría más. | DOC-10 §17. Criterios de aceptación MVP |
| 1 | 18. Fuera de alcance del MVP | Cobro automático con tarjeta. Pasarela de pago integrada. Prorrateo automático por cambios de plan a mitad de ciclo. Conciliación bancaria automática. Múltiples métodos de pago activos. Impuestos automáticos por país. Dunning avanzado y suspensión automática completa. Cupones, descuentos dinámicos, créditos o wallet. Múltiples usuarios de facturación por empresa. | DOC-10 §18. Fuera de alcance del MVP |
| 1 | 19. Plan de implementación sugerido | *Fase**; **Entregables**; **Prioridad** Fase 1: Datos base; Crear tablas plans, subscriptions, billing _usage y billing _records. Cargar planes iniciales.; Crítica Fase 2: Vista cliente; Construir pantalla de Facturación con resumen, uso SQLs, cobro estimado e historial.; Crítica Fase 3: Solicitudes; Implementar solicitudes de cambio de plan y cancelación.; Alta Fase 4: Vista interna; Permitir gestión manual de pagos, cambios de plan y cancelaciones.; Alta Fase 5: Auditoría y eventos; Registrar eventos, cambios de estado y acciones administrativas.; Media Fase 6: QA; Validar cálculos, estados, permisos, rutas y escenarios límite.; Crítica | DOC-10 §19. Plan de implementación sugerido |
| 1 | 20. Definition of Done | El módulo de Facturación está visible para el perfil Gerencia. Los datos de suscripción, ciclo y consumo se cargan correctamente por empresa. El cálculo de SQLs restantes, SQLs extra y cargo estimado es correcto. Las solicitudes de cambio de plan se crean y pueden ser gestionadas internamente. Las solicitudes de cancelación se crean con motivo obligatorio y pueden ser gestionadas internamente. El historial de pagos muestra registros consistentes y estados claros. Las acciones administrativas quedan auditadas. No existen rutas que permitan al cliente modificar precios, consumos o estados de pago directamente. El módulo comunica claramente qué es un SQL, qué se está usando y qué podría cobrarse extra. | DOC-10 §20. Definition of Done |
| 1 | 21. Decisiones pendientes | *Decisión**; **Impacto** Política de gracia por pago vencido; Define cuándo alertar, suspender o escalar manualmente. (CONVERSAR CON GERENCIA) Fecha de aplicación de upgrades; Puede ser inmediata o al siguiente ciclo según estrategia comercial. Formato de factura o recibo; Define si se sube PDF manual, link externo o documento generado. MVP Facturación Interna \| Uso gerencial \| Confidencial | DOC-10 §21. Decisiones pendientes |

### Dictamen

El contenido de DOC-10 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 25. DOC-11 - SimpliaLeads_Implementacion_Modulo_Tutoriales_FAQs_MVP.md

**Propósito:** Especificar layout, contenidos, datos, eventos, métricas y soporte del Centro de Ayuda.

**Estado actual:** No existe ninguna pieza funcional; tampoco hay videos o FAQs producidos.

**Iniciativas relacionadas:** INI-03

### Conclusiones principales
- El MVP es una biblioteca estática pero administrable.
- Los 12 videos son parte del entregable, no una tarea posterior.
- Los eventos básicos son necesarios para medir autoservicio.
- El botón de WhatsApp debe llevar contexto prellenado.

### Solapamientos

Implementa DOC-08 y parte de DOC-02.

### Contradicciones o adaptación requerida

El buscador es opcional y no debe bloquear la primera versión.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SimpliaLeads \| Implementación módulo Tutoriales y FAQs MVP *SIMPLIALEADS** Documento formal de implementación *Módulo de Tutoriales y FAQs - MVP** Centro de Ayuda para clientes de SimpliaLeads, diseñado para reducir soporte manual, estandarizar la alta de clientes y cubrir el uso de la plataforma mediante videos y FAQs estructuradas. *Versión**; 1 .0 *Producto**; SimpliaLeads *Módulo**; Tutoriales y FAQs / Centro de Ayuda *Fase**; MVP *Usuario objetivo**; Gerencia de la empresa cliente *Principio de implementación** El módulo debe ser simple, estático y útil. La prioridad del MVP no es construir una experiencia interactiva compleja, sino crear una biblioteca clara de videos y FAQs que resuelva la mayoría de dudas iniciales y reduzca dependencia del soporte por WhatsApp. | DOC-11 §Introducción y control |
| 1 | Índice de contenido | Objetivo del módulo Alcance del MVP Principios de experiencia de usuario Layout general del módulo Estructura de secciones Videos mínimos requeridos FAQs mínimas del MVP Flujos principales del cliente Requerimientos funcionales Modelo de datos recomendado Eventos y métricas Criterios de aceptación Definition of Done Fase 2 recomendada | DOC-11 §Índice de contenido |
| 1 | 1. Objetivo del módulo | Implementar un módulo de Centro de Ayuda dentro de SimpliaLeads que permita a Gerencia aprender a usar la plataforma, interpretar los dashboards, resolver dudas recurrentes y contactar soporte solo cuando los tutoriales y FAQs no resuelvan el problema. El objetivo operativo del MVP es reducir la carga de soporte manual durante las primeras semanas de uso y estandarizar la alta de clientes con contenido reutilizable. *Objetivo**; **Descripción**; **Impacto esperado** Reducir soporte básico; Evitar que preguntas repetitivas lleguen al grupo de WhatsApp.; Menos tickets por dudas simples. Estandarizar explicación; Asegurar que todos los clientes reciban la misma explicación de la plataforma.; Mejor onboarding y menor variación operativa. Acelerar adopción; Dar una ruta clara de videos para el primer uso.; Cliente entiende el dashboard más rápido. Preparar fase 2; Crear base de conocimiento que luego alimente un chatbot de soporte.; Menor dependencia humana futura. | DOC-11 §1. Objetivo del módulo |
| 1 | 2. Alcance del MVP | El MVP debe ser una sección estática y administrable. No se requiere una experiencia interactiva avanzada, seguimiento complejo de progreso ni chatbot dentro de esta fase. | DOC-11 §2. Alcance del MVP |
| 2 | 2.1 Incluido en MVP | Página visible dentro del dashboard llamada Centro de Ayuda o Tutoriales y FAQs. Sección “Empieza aquí” con la ruta mínima de aprendizaje. Biblioteca de videos mínimos requeridos. FAQs agrupadas por categoría. Botón de contacto a soporte por WhatsApp con mensaje prellenado. Diseño consistente con el dashboard actual de SimpliaLeads. Estructura de datos simple para administrar videos y FAQs desde tabla o CMS básico. Eventos básicos para medir uso del módulo. | DOC-11 §2.1 Incluido en MVP |
| 2 | 2.2 Excluido del MVP | Chatbot de soporte dentro del módulo. Quizzes, certificaciones o LMS completo. Personalización avanzada por usuario. Progreso interactivo obligatorio. Comentarios por video o votaciones complejas. Búsqueda semántica avanzada. Automatizaciones de soporte complejas. | DOC-11 §2.2 Excluido del MVP |
| 1 | 3. Principios de experiencia de usuario | *Principio**; **Aplicación práctica** Videos primero; La primera respuesta a dudas de uso debe ser un video claro y corto. FAQs después; Las FAQs resuelven preguntas puntuales, especialmente errores comunes y definiciones. Soporte al final; El contacto por WhatsApp debe aparecer después de guiar al cliente a contenido de ayuda. Ruta clara; El usuario debe saber exactamente qué videos ver para empezar. Lenguaje ejecutivo; El contenido debe hablarle a Gerencia, no a un usuario técnico. Cero complejidad innecesaria; Para MVP, evitar funcionalidades que requieran mucha administración interna. | DOC-11 §3. Principios de experiencia de usuario |
| 1 | 4. Layout general del módulo | El módulo debe seguir la estética actual de SimpliaLeads: cards, botones claros, secciones con bordes suaves, jerarquía visual limpia y navegación por bloques. | DOC-11 §4. Layout general del módulo |
| 2 | 4.1 Estructura de pantalla recomendada | *Sección**; **Descripción funcional** Header; Título “Centro de Ayuda” y subtítulo explicativo. Buscador simple; Campo para buscar por módulo, tema o palabra clave. Puede ser opcional si retrasa el MVP. Empieza aquí; Bloque destacado con los videos iniciales obligatorios. Tutoriales por módulo; Cards de videos ordenadas según el dashboard. FAQs por categoría; Acordeones o listas agrupadas por temas. Contactar soporte; Bloque final con WhatsApp y mensaje prellenado. | DOC-11 §4.1 Estructura de pantalla recomendada |
| 2 | 4.2 Wireframe textual | *Centro de Ayuda** Aprende a usar SimpliaLeads con videos cortos, FAQs y soporte guiado. [Buscador: Buscar tutoriales, FAQs o módulos] [Card destacada: Empieza aquí] - Bienvenida - Navegación, filtros y exportación - Estrategia - Seguimiento - Conversaciones - Facturación y SQLs - Soporte [Tutoriales por módulo] Cards de videos con título, descripción, duración, módulo y prioridad. [Preguntas frecuentes] Acordeones por categoría. [¿Necesitas ayuda?] Botón: Contactar soporte por WhatsApp | DOC-11 §4.2 Wireframe textual |
| 1 | 5. Estructura de secciones | Sección estructural sin texto narrativo adicional. | DOC-11 §5. Estructura de secciones |
| 2 | 5.1 Sección: Empieza aquí | Esta sección debe estar arriba de todo y debe orientar al cliente durante su primer uso de la plataforma. La ruta recomendada debe estar predefinida para evitar que el usuario no sepa por dónde empezar. *Orden**; **Video**; **Propósito** 1; Bienvenida a SimpliaLeads; Entender qué es la plataforma y cómo se debe usar. 2; Acceso, navegación, filtros y exportación; Aprender a moverse por el dashboard. 3; Cómo leer Estrategia; Entender la salud comercial general. 4; Cómo usar Seguimiento; Saber qué leads requieren acción humana. 5; Cómo revisar Conversaciones; Auditar el historial de leads. 6; Facturación, planes y SQLs; Entender consumo, pagos y posibles cargos extra. 7; Soporte y problemas comunes; Saber cómo pedir ayuda correctamente. | DOC-11 §5.1 Sección: Empieza aquí |
| 2 | 5.2 Sección: Tutoriales por módulo | Cada módulo del dashboard debe tener su tutorial asociado. La visualización recomendada es mediante cards con duración, prioridad y botón “Ver tutorial”. *Campo de card**; **Descripción** Título; Nombre claro del tutorial. Descripción; Una línea que explique qué aprende el cliente. Duración; Tiempo estimado del video. Módulo; Área del dashboard relacionada. Prioridad; Crítica, alta o media. CTA; Botón “Ver tutorial”. | DOC-11 §5.2 Sección: Tutoriales por módulo |
| 2 | 5.3 Sección: FAQs | Las FAQs deben estar organizadas por categorías y presentarse como acordeones o listas desplegables. No se recomienda una página larga sin agrupación, porque aumenta la fricción de búsqueda. | DOC-11 §5.3 Sección: FAQs |
| 2 | 5.4 Sección: Contactar soporte | El bloque de soporte debe aparecer al final, para reforzar el comportamiento esperado: primero revisar tutoriales y FAQs, luego escalar a soporte si la duda continúa. Texto recomendado: “¿No encontraste lo que buscabas? Revisa primero los tutoriales y FAQs. Si tu duda continúa, contáctanos por WhatsApp.” | DOC-11 §5.4 Sección: Contactar soporte |
| 1 | 6. Videos mínimos requeridos | El MVP debe contar con 12 videos mínimos. Estos videos cubren el uso funcional del dashboard, facturación, soporte y problemas comunes. La duración total estimada es de 51 a 63 minutos. *#**; **Video**; **Duración**; **Prioridad**; **Contenido mínimo** 1; Bienvenida a SimpliaLeads; 2-3 min; Crítica; Qué es la plataforma, qué problema resuelve, módulos principales y rol de Gerencia. 2; Acceso, navegación, filtros y exportación; 4-5 min; Crítica; Login, barra superior, módulos, filtros, fechas, actualizar, exportar y salir. 3; Cómo leer Estrategia; 4-5 min; Crítica; Total leads, calificados, citas, ventas, conversión, ganancias y datos en cero. 4; Cómo leer Embudo; 4-5 min; Alta; Embudo orgánico, calificación, conversión a cita, venta y cuellos de botella. 5; Cómo usar Operación; 4-5 min; Alta; Tiempo de respuesta, leads sin respuesta, responsables y desempeño operativo. 6; Cómo usar Seguimiento; 5-6 min; Crítica; Cola diaria, seguimiento humano, citas, cambio de estado y venta manual. 7; Cómo revisar Conversaciones; 5-6 min; Crítica; Listado, búsqueda, historial, estado, canal, producto, URL y auditoría. | DOC-11 §6. Videos mínimos requeridos |
| 2 | 6.1 Guion mínimo por video | Cada video debe seguir una estructura uniforme para que el cliente aprenda rápido y para que el equipo de Simplia pueda producirlos con consistencia. Introducción: qué problema resuelve este módulo o función. Ubicación: dónde encontrarlo dentro del dashboard. Lectura principal: qué métricas o campos revisar. Acción esperada: qué debe hacer Gerencia después de revisar esa pantalla. Errores comunes: qué significa ver datos en cero o vacíos. Cierre: cuándo consultar FAQs o soporte. | DOC-11 §6.1 Guion mínimo por video |
| 1 | 7. FAQs mínimas del MVP | Las FAQs deben resolver dudas puntuales y repetitivas. Cada pregunta debe ser breve, responder con lenguaje directo y, cuando aplique, enlazar al video correspondiente. | DOC-11 §7. FAQs mínimas del MVP |
| 2 | Acceso y navegación | *Pregunta**; **Respuesta** ¿Dónde ingreso a SimpliaLeads?; Desde el link enviado por el equipo de Simplia durante la activación. ¿Qué hago si no puedo entrar?; Verifica correo, contraseña y conexión. Si el problema continúa, contacta soporte. ¿Qué significa “Datos en vivo + historial”?; Que el dashboard combina información actual con registros históricos disponibles. | DOC-11 §Acceso y navegación |
| 2 | Filtros y fechas | *Pregunta**; **Respuesta** ¿Por qué cambian los números cuando cambio la fecha?; Porque las métricas se recalculan según el periodo seleccionado. ¿Qué significa “Todos los canales”?; Que estás viendo información consolidada de todos los canales conectados. ¿Por qué no veo datos?; Puede ser por rango de fechas, canal seleccionado, falta de leads o integración pendiente. | DOC-11 §Filtros y fechas |
| 2 | Estrategia y embudo | *Pregunta**; **Respuesta** ¿Qué significa lead calificado?; Es un lead que cumple los criterios comerciales definidos para tu negocio. ¿Qué significa conversión a cita?; Es el porcentaje de leads que avanzan hasta una cita agendada. ¿Por qué mi embudo aparece vacío?; Porque no hay leads en el periodo filtrado o aún no avanzan por las etapas configuradas. | DOC-11 §Estrategia y embudo |
| 2 | Operación y seguimiento | *Pregunta**; **Respuesta** ¿Qué es la cola de trabajo diaria?; Es la lista de leads que requieren acción humana para avanzar. ¿Qué hago con un lead en seguimiento humano?; Revisarlo, contactar al prospecto si aplica y actualizar su estado. ¿Qué significa lead sin respuesta?; Un lead donde hubo interacción del cliente pero no se registró una respuesta posterior. | DOC-11 §Operación y seguimiento |
| 2 | Conversaciones | *Pregunta**; **Respuesta** ¿Para qué sirve Conversaciones?; Para revisar el historial completo de interacción con cada lead. ¿Cómo busco un lead?; Por nombre, número, ID u otro dato disponible. ¿Cuándo debo revisar una conversación?; Cuando necesitas auditar un caso, resolver una duda o validar historial antes de actuar. | DOC-11 §Conversaciones |
| 2 | Reportes | *Pregunta**; **Respuesta** ¿Qué reporte debe usar Gerencia?; El Reporte Gerencial. ¿Qué reporte uso para revisar calidad de leads?; El Reporte Calidad Leads. ¿Puedo exportar información?; Sí, desde el botón Exportar en los módulos disponibles. | DOC-11 §Reportes |
| 2 | Facturación y SQLs | *Pregunta**; **Respuesta** ¿Qué es un SQL?; Un lead que cumple los criterios comerciales configurados y es apto para seguimiento o conversión. ¿Dónde veo cuántos SQLs me quedan?; En el módulo de Facturación. ¿Qué pasa si supero mis SQLs incluidos?; Los SQLs adicionales se calculan como cargo extra estimado para el ciclo actual. ¿Puedo cambiar de plan?; Sí. En el MVP, el cambio se solicita desde Facturación y Simplia lo valida internamente. ¿Puedo cancelar mi suscripción?; Sí. La cancelación se solicita desde Facturación y se procesa según condiciones del ciclo vigente. | DOC-11 §Facturación y SQLs |
| 2 | Soporte | *Pregunta**; **Respuesta** ¿Cuál es el primer paso si tengo una duda?; Revisar el tutorial o FAQ correspondiente. ¿Cuándo debo escribir por WhatsApp?; Cuando no encuentres respuesta en Tutoriales o FAQs, o ante un problema técnico/administrativo. ¿Qué debo enviar al pedir soporte?; Empresa, módulo, descripción del problema, captura si aplica y urgencia. ¿Qué pasa con mi solicitud de soporte?; Simplia la registra internamente como ticket si requiere seguimiento. | DOC-11 §Soporte |
| 1 | 8. Flujos principales del cliente | Sección estructural sin texto narrativo adicional. | DOC-11 §8. Flujos principales del cliente |
| 2 | 8.1 Flujo de primer uso | Cliente entra al Centro de Ayuda después de la reunión de alta. Visualiza la sección “Empieza aquí”. Mira los videos iniciales en orden sugerido. Ingresa al dashboard y usa filtros, fechas y módulos principales. Consulta FAQs si aparece una duda puntual. Contacta soporte solo si la duda continúa. | DOC-11 §8.1 Flujo de primer uso |
| 2 | 8.2 Flujo de duda funcional | Cliente detecta una duda de uso. Busca el video del módulo correspondiente. Revisa la FAQ asociada. Si la duda persiste, usa el botón Contactar soporte. WhatsApp se abre con mensaje prellenado. Simplia registra ticket si el caso requiere seguimiento. | DOC-11 §8.2 Flujo de duda funcional |
| 2 | 8.3 Flujo de soporte desde Centro de Ayuda | El botón de soporte debe abrir WhatsApp con un mensaje estructurado. El objetivo es que el cliente entregue contexto desde el primer contacto. Mensaje sugerido: “Hola, necesito soporte con SimpliaLeads. Empresa: [empresa]. Módulo: [módulo]. Problema: [descripción]. Urgencia: [baja/media/alta].” | DOC-11 §8.3 Flujo de soporte desde Centro de Ayuda |
| 1 | 9. Requerimientos funcionales | *ID**; **Requerimiento** RF-01; El usuario debe poder acceder al Centro de Ayuda desde el dashboard. RF-02; El módulo debe mostrar una sección “Empieza aquí”. RF-03; El módulo debe mostrar 12 videos mínimos con título, descripción, duración, módulo y prioridad. RF-04; El usuario debe poder abrir cada video desde una card. RF-05; Las FAQs deben estar agrupadas por categoría. RF-06; Debe existir botón de contacto a soporte. RF-07; El botón de soporte debe abrir WhatsApp con mensaje prellenado. RF-08; El equipo interno debe poder actualizar videos y FAQs sin tocar código pesado. RF-09; El módulo debe registrar eventos básicos de uso. RF-10; El diseño debe ser responsive y consistente con la interfaz actual. | DOC-11 §9. Requerimientos funcionales |
| 1 | 10. Modelo de datos recomendado | Para MVP, se recomienda manejar videos y FAQs desde tablas simples en Supabase o una fuente equivalente. Esto permite actualizar contenido sin depender de despliegues frecuentes. | DOC-11 §10. Modelo de datos recomendado |
| 2 | 10.1 Tabla: tutorial _videos | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador del video. title; text; Título visible del tutorial. description; text; Descripción corta. module; text; Módulo relacionado. priority; text; critical / high / medium / low. duration _minutes; numeric; Duración estimada. video _url; text; URL del video embebido. thumbnail _url; text; Imagen miniatura opcional. display _order; integer; Orden de aparición. is _start _here; boolean; Define si aparece en la sección inicial. is _active; boolean; Permite ocultar o activar el video. created _at; timestamp; Fecha de creación. updated _at; timestamp; Última actualización. | DOC-11 §10.1 Tabla: tutorial _videos |
| 2 | 10.2 Tabla: faq _items | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador de FAQ. category; text; Categoría de la pregunta. question; text; Pregunta visible. answer; text; Respuesta. related _module; text; Módulo relacionado. related _video _id; uuid; Video asociado opcional. display _order; integer; Orden dentro de la categoría. is _active; boolean; Permite ocultar o activar la FAQ. created _at; timestamp; Fecha de creación. updated _at; timestamp; Última actualización. | DOC-11 §10.2 Tabla: faq _items |
| 2 | 10.3 Tabla: help _center _events | *Campo**; **Tipo**; **Descripción** id; uuid; Identificador del evento. company _id; uuid; Empresa que realizó la acción. user _id; uuid; Usuario asociado. event _name; text; Nombre del evento. metadata; jsonb; Información adicional. created _at; timestamp; Fecha del evento. | DOC-11 §10.3 Tabla: help _center _events |
| 1 | 11. Eventos y métricas | *Evento**; **Descripción** help _center _viewed; Cliente abrió el Centro de Ayuda. tutorial _video _clicked; Cliente abrió un video. faq _category _opened; Cliente abrió una categoría de FAQ. faq _item _opened; Cliente abrió una pregunta específica. support _contact _clicked; Cliente hizo clic en contactar soporte. billing _tutorial _clicked; Cliente abrió tutorial de facturación. support _tutorial _clicked; Cliente abrió tutorial de soporte. | DOC-11 §11. Eventos y métricas |
| 2 | 11.1 Métricas de éxito | *Métrica**; **Meta MVP** Clientes que abren Centro de Ayuda en la primera semana; 70%+ Clientes que ven videos iniciales; 60%+ Dudas básicas resueltas sin WhatsApp; 40%-60% Tickets repetidos reducidos después de 1 mes; 30%-50% Videos más vistos identificados; Sí FAQs más abiertas identificadas; Sí Dudas convertidas en nuevos videos/FAQs; Revisión semanal | DOC-11 §11.1 Métricas de éxito |
| 1 | 12. Criterios de aceptación | El módulo aparece dentro del dashboard y es accesible para Gerencia. La sección “Empieza aquí” muestra la ruta de aprendizaje inicial. Los 12 videos mínimos están cargados y son reproducibles. Cada video tiene título, descripción, duración, módulo y prioridad. Las FAQs están agrupadas por categoría. El usuario puede contactar soporte desde el módulo. El botón de soporte abre WhatsApp con mensaje prellenado. El diseño es consistente con SimpliaLeads. El equipo puede actualizar contenido sin despliegue complejo. Se registran eventos básicos de uso. | DOC-11 §12. Criterios de aceptación |
| 1 | 13. Definition of Done | Página de Centro de Ayuda implementada en ambiente productivo o staging aprobado. Videos mínimos cargados con URLs válidas. FAQs mínimas cargadas y revisadas. Botón de WhatsApp probado con mensaje prellenado. Eventos básicos validados en logs o tabla de eventos. Contenido revisado por producto/operación. Diseño aprobado visualmente contra el dashboard existente. Pruebas realizadas en desktop y mobile. No existen links rotos en videos o soporte. El equipo de soporte conoce el flujo: tutorial primero, FAQ después, WhatsApp al final. | DOC-11 §13. Definition of Done |
| 1 | 14. Fase 2 recomendada | La fase 2 debe evolucionar el Centro de Ayuda hacia una base de conocimiento más automatizada y conectada con soporte. *Funcionalidad fase 2**; **Valor esperado** Chatbot de soporte; Responder dudas usando Tutoriales y FAQs como base de conocimiento. Búsqueda semántica; Permitir preguntas en lenguaje natural. Tracking de progreso; Identificar qué clientes completaron videos clave. Feedback de utilidad; Saber qué contenidos no están resolviendo dudas. Creación automática de tickets; Escalar al equipo humano cuando el chatbot no resuelva. Segmentación por plan; WhatsApp humano para planes de $499 o más; autoservicio para planes menores. Base de conocimiento interna; Conectar soporte, FAQs, documentación técnica y políticas comerciales. | DOC-11 §14. Fase 2 recomendada |
| 1 | 15. Recomendación final | Para el MVP, este módulo debe ser un Centro de Ayuda claro, ordenado y operativo. Su éxito no depende de sofisticación técnica, sino de que el cliente encuentre rápido el video correcto, entienda las FAQs y solo llegue a soporte cuando realmente lo necesite. La estructura recomendada es: Centro de Ayuda -> Empieza aquí -> Tutoriales por módulo -> FAQs por categoría -> Contactar soporte. Documento interno de producto y desarrollo | DOC-11 §15. Recomendación final |

### Dictamen

El contenido de DOC-11 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 26. DOC-12 - SimpliaLeads_Implementacion_Pago_Inicial_Onboarding_MVP.md

**Propósito:** Especificar comprobantes, estados, revisión, seguridad, bloqueo y notificaciones.

**Estado actual (v1.1):** **Implementado.** El gate de pago existe: el registro (`/register/:token`) sólo se habilita con un `payment_intent` aprobado; el bloqueo es server-side (`ProtectedRoute`/`paymentGateSatisfied`), los comprobantes son privados y la aprobación es auditable. Los nombres de tablas del doc (`companies`/`payment_proofs`/`payment_reviews`) se adaptaron al esquema canónico (`organizations`/`checkout_intents`/`payment_intents`/`payment_proofs`/`payment_reviews`).

**Iniciativas relacionadas:** INI-01

### Conclusiones principales
- El bloqueo debe ser server-side y no solo visual.
- Los comprobantes deben ser privados y auditables.
- La aprobación debe ser exclusiva de roles internos autorizados.
- Los reintentos y rechazos forman parte del flujo normal.

### Solapamientos

Implementa DOC-05 y P03-P04.

### Contradicciones o adaptación requerida

Propone company.status=active tras pago, pero el modelo actual separa organizations y organization_subscriptions.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SimpliaLeads \| Implementacion MVP - Pago inicial de onboarding *SIMPLIALEADS** *Documento formal de implementacion** Pago inicial de onboarding, carga de comprobantes y verificacion manual *Definicion ejecutiva** Para el MVP, el cliente podra crear su cuenta y seleccionar transferencia bancaria como metodo de pago inicial. Debera subir entre 1 y 3 comprobantes. Simplia validara manualmente el pago. Hasta que el pago sea aprobado, el cliente no podra crear proyectos ni acceder al dashboard operativo. *Producto**; SimpliaLeads *Modulo**; Onboarding - Pago inicial *Version**; MVP v1.0 *Perfil inicial**; Gerencia por empresa *Estado objetivo**; Cuenta habilitada solo despues de aprobacion manual del pago *Documento**; Especificacion funcional y tecnica para implementacion | DOC-12 §Introducción y control |
| 1 | 1. Objetivo del documento | Este documento define la implementacion formal del flujo de pago inicial dentro del onboarding de SimpliaLeads. El objetivo es establecer una puerta de control antes de habilitar el uso operativo de la plataforma: el cliente puede crear cuenta y cargar comprobantes, pero no puede crear proyectos hasta que Simplia valide manualmente el pago. *Principio rector** Crear cuenta no significa activar cuenta. La activacion operativa de la empresa depende exclusivamente del estado payment _approved. | DOC-12 §1. Objetivo del documento |
| 1 | 2. Alcance de implementacion MVP | **Incluye:** pantalla de metodo de pago, transferencia bancaria, carga de hasta 3 comprobantes, pantalla bloqueante de revision, aprobacion/rechazo manual y desbloqueo de creacion de proyectos. **No incluye:** cobro automatico con pasarela, conciliacion bancaria automatica, facturacion recurrente mensual o modulo completo de cobranzas dentro del dashboard. Esos componentes pertenecen a la segunda parte del proceso. **Restriccion clave:** el boton de pago online debe mostrarse como Disponible proximamente y permanecer deshabilitado durante el MVP. | DOC-12 §2. Alcance de implementacion MVP |
| 1 | 3. Actores y responsabilidades | *Actor**; **Responsabilidad**; **Permisos MVP** Cliente - Gerencia; Crear cuenta, seleccionar transferencia, subir comprobantes y esperar aprobacion.; Solo onboarding hasta aprobacion. Despues puede crear proyectos. Equipo Simplia - Operaciones/Admin; Revisar comprobantes, validar ingreso bancario y aprobar/rechazar pago.; Acceso a cola interna de pagos pendientes. Sistema SimpliaLeads; Guardar archivos, estados, auditoria, notificaciones y bloquear rutas protegidas.; Aplicar reglas de acceso segun payment _status. | DOC-12 §3. Actores y responsabilidades |
| 1 | 4. Journey funcional del cliente | Cliente crea cuenta ` `↓ Sistema crea empresa en estado pending _payment ` `↓ Cliente visualiza dos metodos de pago ` `↓ Transferencia bancaria disponible / boton de pago disponible proximamente ` `↓ Cliente sube de 1 a 3 comprobantes ` `↓ Sistema envia pago a revision manual ` `↓ Cliente queda bloqueado en pantalla de espera ` `↓ Simplia aprueba o rechaza ` `↓ Si aprueba: se habilita creacion de proyectos Si rechaza: cliente debe subir nuevos comprobantes *Etapa**; **Pantalla / Estado**; **Accion del cliente**; **Resultado esperado** 1; Cuenta creada; Completa registro inicial.; Empresa creada con estado pending _payment. 2; Metodo de pago; Selecciona Transferencia bancaria.; Sistema muestra datos bancarios e instrucciones. 3; Carga de comprobantes; Sube entre 1 y 3 archivos.; Archivos guardados y asociados a empresa/usuario. 4; Revision pendiente; Espera validacion de Simplia.; Acceso operativo bloqueado. 5A; Pago aprobado; Entra nuevamente a la plataforma.; Puede crear su primer proyecto. 5B; Pago rechazado; Revisa motivo y carga comprobantes correctos.; Permanece bloqueado hasta aprobacion. | DOC-12 §4. Journey funcional del cliente |
| 1 | 5. Reglas de negocio obligatorias | El cliente puede crear cuenta, pero la empresa inicia como pending _payment. Transferencia bancaria es el unico metodo de pago activo en el MVP. El boton de pago online se muestra, pero debe estar deshabilitado con etiqueta Disponible proximamente. El cliente debe subir minimo 1 comprobante y maximo 3 comprobantes. La carga de comprobantes no activa la cuenta automaticamente. La aprobacion del pago debe ser manual y ejecutada por un usuario interno autorizado de Simplia. Mientras payment _status sea distinto de approved, el cliente no puede crear proyectos. Si el pago es rechazado, el cliente debe ver el motivo y puede volver a subir comprobantes. Si el pago es aprobado, el sistema habilita la creacion de proyectos y cambia la empresa a active. Toda aprobacion, rechazo o carga de comprobantes debe quedar auditada. *Regla critica de bloqueo** Ninguna ruta operativa debe depender solo de validacion visual del frontend. El bloqueo debe ejecutarse en backend/middleware usando el payment _status de la empresa. | DOC-12 §5. Reglas de negocio obligatorias |
| 1 | 6. Estados del flujo | *Estado tecnico**; **Descripcion**; **Acceso permitido** account _created; Usuario y empresa creados, sin metodo de pago confirmado.; Onboarding basico. payment _method _selected; Cliente selecciono transferencia bancaria.; Pantallas de pago. payment _proof _uploaded; Cliente cargo al menos un comprobante.; Revision de estado y soporte. payment _pending _review; Pago enviado a revision manual.; Bloqueado; no puede crear proyectos. payment _approved; Pago validado por Simplia.; Creacion de proyectos habilitada. payment _rejected; Pago no validado o incompleto.; Puede subir nuevos comprobantes; sigue bloqueado. project _creation _enabled; Empresa habilitada operativamente.; Acceso a creacion de proyectos y dashboard segun permisos. | DOC-12 §6. Estados del flujo |
| 1 | 7. Pantallas MVP requeridas | *Pantalla**; **Contenido minimo**; **Acciones** Seleccion de metodo de pago; Cards para Transferencia bancaria y Boton de pago. El boton online debe tener badge Disponible proximamente.; Elegir transferencia bancaria. Datos de transferencia; Banco, tipo de cuenta, numero de cuenta, titular, RUC/ID, monto, concepto sugerido e instrucciones.; Continuar a carga de comprobantes. Carga de comprobantes; Uploader para 1 a 3 archivos; campos de monto, fecha, banco origen, referencia y comentario opcional.; Enviar comprobante para revision. Estado de revision; Mensaje de pago recibido, fecha de envio, archivos enviados y estado Pendiente de aprobacion.; Contactar soporte o cerrar sesion. Pago rechazado; Motivo visible del rechazo y opcion de volver a cargar comprobantes.; Reemplazar/subir comprobantes. Pago aprobado; Confirmacion de cuenta habilitada.; Crear primer proyecto. | DOC-12 §7. Pantallas MVP requeridas |
| 1 | 8. Copy UX recomendado | *Momento**; **Texto recomendado** Transferencia bancaria; Realiza una transferencia bancaria a la cuenta de Simplia y sube el comprobante de pago. Nuestro equipo validara manualmente la transferencia antes de habilitar tu cuenta. Boton de pago; El pago en linea estara disponible proximamente. Carga de comprobantes; Sube hasta 3 capturas o comprobantes de pago. Una vez enviados, nuestro equipo revisara el pago manualmente. Revision pendiente; Recibimos tu comprobante de pago. Tu cuenta sera habilitada despues de la aprobacion manual de Simplia. MAIL Intento de acceso bloqueado; Tu pago inicial todavia esta pendiente de verificacion. Podras acceder a esta seccion cuando el equipo de Simplia apruebe tu pago. MAIL Aprobacion; Tu pago fue aprobado. Ya puedes comenzar a crear tus proyectos dentro de SimpliaLeads. MAIL Rechazo; No pudimos validar tu comprobante de pago. Revisa el motivo y vuelve a subir un comprobante valido. MAIL | DOC-12 §8. Copy UX recomendado |
| 1 | 9. Bloqueo de acceso y rutas protegidas | El sistema debe validar el estado de pago en cada intento de acceso a rutas operativas. El bloqueo debe ser server-side/middleware para evitar accesos directos por URL. *Tipo de ruta**; **Ejemplos**; **Regla** Permitidas antes de aprobacion; /onboarding/payment, /onboarding/payment-status, /terms, /support, /logout; Disponibles mientras payment _status != approved. Bloqueadas antes de aprobacion; /projects/new, /dashboard, /agent, /settings, /reports, /conversations; Redirigir a /onboarding/payment-status. Permitidas despues de aprobacion; Creacion de proyectos y dashboard operativo; Disponibles cuando payment _status == approved. Guard condition sugerido: if company.payment _status !== 'approved': ` `redirect('/onboarding/payment-status') if company.payment _status === 'approved' and company.project _creation _enabled === true: ` `allow _access() | DOC-12 §9. Bloqueo de acceso y rutas protegidas |
| 1 | 10. Proceso interno de verificacion manual | Cada comprobante enviado debe aparecer en una cola interna de pagos pendientes. El equipo de Simplia revisa los archivos y valida el ingreso contra la cuenta bancaria. El equipo puede aprobar, rechazar o solicitar informacion adicional. Toda decision debe guardar usuario interno, fecha, comentario y estado resultante. *Accion interna**; **Resultado tecnico**; **Mensaje al cliente** Aprobar pago; payment _status = approved; company.status = active; project _creation _enabled = true.; Tu pago fue aprobado. Ya puedes crear tu primer proyecto. Rechazar pago; payment _status = rejected; company.status = pending _payment; project _creation _enabled = false.; No pudimos validar tu comprobante. Revisa el motivo y vuelve a subirlo. Solicitar informacion; payment _status = requires _information; acceso operativo bloqueado.; Necesitamos informacion adicional para validar tu pago. | DOC-12 §10. Proceso interno de verificacion manual |
| 1 | 11. Modelo de datos recomendado | Sección estructural sin texto narrativo adicional. | DOC-12 §11. Modelo de datos recomendado |
| 2 | 11.1 Tabla companies | *Campo**; **Tipo**; **Descripcion** id; uuid; Identificador de la empresa. name; text; Nombre comercial de la empresa. status; text; pending _payment / active / suspended. payment _status; text; pending / pending _review / approved / rejected / requires _information. project _creation _enabled; boolean; Habilita o bloquea la creacion de proyectos. created _at; timestamp; Fecha de creacion de empresa. activated _at; timestamp; Fecha de activacion operativa. | DOC-12 §11.1 Tabla companies |
| 2 | 11.2 Tabla payment _proofs | *Campo**; **Tipo**; **Descripcion** id; uuid; Identificador del comprobante. company _id; uuid; Empresa asociada. user _id; uuid; Usuario que subio el comprobante. file _url; text; URL o path seguro del archivo. file _type; text; png / jpg / jpeg / pdf. file _name; text; Nombre original del archivo. amount _declared; numeric; Monto declarado por el cliente. transfer _date; date; Fecha indicada de transferencia. source _bank; text; Banco origen. transfer _reference; text; Referencia bancaria, si aplica. status; text; uploaded / under _review / approved / rejected. uploaded _at; timestamp; Fecha de carga. | DOC-12 §11.2 Tabla payment _proofs |
| 2 | 11.3 Tabla payment _reviews | *Campo**; **Tipo**; **Descripcion** id; uuid; Identificador de revision. company _id; uuid; Empresa revisada. reviewed _by; uuid; Usuario interno de Simplia que reviso. review _status; text; approved / rejected / requires _information. review _comment; text; Comentario visible o interno de revision. reviewed _at; timestamp; Fecha de revision. | DOC-12 §11.3 Tabla payment _reviews |
| 1 | 12. Reglas de archivos, seguridad y auditoria | *Categoria**; **Regla MVP** Formatos permitidos; PNG, JPG, JPEG y PDF. Limite de archivos; Minimo 1, maximo 3 comprobantes por envio. Peso maximo sugerido; 5 MB por archivo. Almacenamiento; Bucket privado con URL firmada o acceso restringido a usuarios internos autorizados. Inmutabilidad; Comprobantes aprobados no deben ser editables por el cliente. Auditoria; Registrar cargas, reemplazos, aprobaciones, rechazos, usuario responsable y timestamp. Permisos internos; Solo usuarios internos autorizados pueden aprobar o rechazar pagos. | DOC-12 §12. Reglas de archivos, seguridad y auditoria |
| 1 | 13. Eventos y notificaciones | *Evento**; **Disparador**; **Uso** account _created; Cliente completa registro.; Tracking de inicio de onboarding. bank _transfer _selected; Cliente elige transferencia.; Tracking de metodo elegido. payment _proof _uploaded; Cliente sube archivo.; Auditoria y notificacion interna. payment _submitted _for _review; Cliente envia comprobantes.; Cambio a pending _review. payment _approved; Simplia aprueba pago.; Activacion de cuenta. payment _rejected; Simplia rechaza pago.; Mantener bloqueo y solicitar nuevo comprobante. project _creation _unlocked; Pago aprobado y permisos habilitados.; Permitir siguiente etapa del onboarding. *Notificacion**; **Destinatario**; **Contenido minimo** Comprobante recibido; Cliente; Confirmacion de recepcion y aviso de revision manual. Nuevo pago pendiente; Equipo Simplia; Empresa, usuario, monto declarado, fecha y link a revision. Pago aprobado; Cliente; Cuenta habilitada y boton Crear primer proyecto. Pago rechazado; Cliente; Motivo de rechazo y boton para volver a subir comprobante. | DOC-12 §13. Eventos y notificaciones |
| 1 | 14. Casos limite que debe cubrir el MVP | *Caso**; **Comportamiento esperado** Cliente intenta entrar al dashboard por URL directa; Redirigir a pantalla de estado de pago. Cliente sube archivo no permitido; Bloquear carga y mostrar formatos aceptados. Cliente sube mas de 3 archivos; Bloquear el cuarto archivo. Cliente cierra sesion durante revision; Al volver a entrar, debe ver estado pendiente. Pago rechazado; Mostrar motivo y habilitar nueva carga. Pago aprobado; Deshabilitar edicion de comprobantes aprobados y habilitar creacion de proyectos. Error al cargar archivo; Mantener estado anterior y permitir reintento. Aprobacion manual accidental; Registrar auditoria; correccion solo por rol interno autorizado. | DOC-12 §14. Casos limite que debe cubrir el MVP |
| 1 | 15. Criterios de aceptacion | *ID**; **Criterio** AC-01; El cliente puede crear una cuenta sin acceso operativo inmediato. AC-02; La pantalla de pago muestra transferencia bancaria disponible y boton de pago online como Disponible proximamente. AC-03; El cliente puede subir minimo 1 y maximo 3 comprobantes. AC-04; El sistema valida formato y peso de archivo antes de enviar. AC-05; Despues de enviar comprobantes, la empresa queda en payment _pending _review. AC-06; El cliente no puede crear proyectos mientras el pago no este aprobado. AC-07; El equipo Simplia puede aprobar o rechazar manualmente el pago. AC-08; Si se aprueba, se habilita project _creation _enabled y la empresa pasa a active. AC-09; Si se rechaza, el cliente ve motivo y puede volver a subir comprobantes. AC-10; Todas las acciones relevantes quedan registradas en auditoria. AC-11; El sistema notifica al cliente y al equipo interno en los cambios criticos. AC-12; Las rutas operativas estan protegidas desde backend/middleware, no solo desde frontend. | DOC-12 §15. Criterios de aceptacion |
| 1 | 16. Plan de implementacion recomendado | *Frente**; **Tareas** Frontend onboarding; Pantallas de metodo de pago, datos bancarios, carga de comprobantes, estado pendiente, rechazo y aprobacion. Backend/API; Endpoints para cargar comprobantes, consultar estado, enviar a revision, aprobar/rechazar y actualizar empresa. Base de datos; Crear/ajustar companies, payment _proofs y payment _reviews. Storage; Configurar bucket privado, validacion de tipo/peso y acceso restringido. Admin interno; Cola de pagos pendientes con vista de archivos y acciones de aprobar/rechazar. Seguridad; Middleware de bloqueo por payment _status y roles internos para aprobacion. Notificaciones; Emails o mensajes internos para comprobante recibido, nuevo pago pendiente, aprobado y rechazado. QA; Pruebas de flujo feliz, rechazo, acceso bloqueado, carga invalida, maximo 3 archivos y reintentos. | DOC-12 §16. Plan de implementacion recomendado |
| 1 | 17. Definition of Done | El cliente puede completar el flujo de pago por transferencia sin asistencia tecnica. El cliente queda bloqueado correctamente mientras el pago esta pendiente. Simplia puede revisar, aprobar y rechazar pagos desde una vista interna. La aprobacion desbloquea exclusivamente la creacion de proyectos y el acceso operativo posterior. El rechazo mantiene el bloqueo y permite correccion por parte del cliente. El sistema guarda auditoria completa de cargas y revisiones. El boton de pago online queda visible pero deshabilitado como Disponible proximamente. El flujo esta documentado y testeado con los criterios de aceptacion definidos. *Resultado esperado del MVP** El pago inicial queda implementado como una puerta de seguridad comercial y operativa. Simplia evita activar cuentas sin pago confirmado y mantiene un flujo simple mientras desarrolla automatizacion de pagos en una fase posterior. Confidencial - Uso interno Simplia | DOC-12 §17. Definition of Done |

### Dictamen

El contenido de DOC-12 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

## 27. DOC-13 - SimpliaLeads_Implementacion_Soporte_MVP.md

**Propósito:** Especificar grupos, tickets, SLA, canales, vistas, métricas y migración futura.

**Estado actual:** No implementado en base de datos ni UI.

**Iniciativas relacionadas:** INI-04 e INI-08

### Conclusiones principales
- Cada ticket necesita categoría, prioridad, estado, responsable y resolución.
- No se deben prometer cambios técnicos o comerciales por WhatsApp.
- Los canales deben controlar transición y archivo.
- El chatbot se difiere hasta tener conocimiento y datos reales.

### Solapamientos

Implementa DOC-07 y P13-P15/P27.

### Contradicciones o adaptación requerida

Los roles y soporte por plan requieren decisión comercial posterior.

### Inventario trazable de secciones

| Nivel | Sección exacta del documento fuente | Síntesis del contenido/requisito | Referencia |
| --- | --- | --- | --- |
| 0 | Introducción y control | SimpliaLeads - Documento de Implementación MVP *SIMPLIALEADS** *Documento Formal de Implementación** Sistema de Soporte MVP: Tutoriales, FAQs, WhatsApp por Empresa y Ticketing Interno Versión 1.0 \| Julio 2026 *Resumen ejecutivo** El MVP de soporte de SimpliaLeads operará con Tutoriales y FAQs como primera línea de autoservicio, grupos manuales de WhatsApp por empresa para los primeros 20 clientes y una tabla interna de tickets como fuente oficial de trazabilidad. En fase posterior, el soporte migrará a un WhatsApp general y a un chatbot entrenado con la base de conocimiento del sistema. *Campo**; **Definición** Producto; SimpliaLeads Módulo; Soporte y atención al cliente Fase; MVP - Primeros 20 clientes Perfil inicial del cliente; Gerencia por empresa Canal operativo inicial; Grupo manual de WhatsApp por empresa Fuente oficial de gestión; Tabla interna de tickets Evolución prevista; WhatsApp general + chatbot de soporte en Fase 2 | DOC-13 §Introducción y control |
| 1 | 1. Objetivo del documento | Definir la implementación formal del sistema de soporte MVP de SimpliaLeads, incluyendo el flujo de atención inicial, la operación de grupos de WhatsApp por empresa, el registro obligatorio de tickets internos, las reglas de escalamiento y la migración futura hacia un canal general de WhatsApp y chatbot de soporte. *Principio operativo clave** WhatsApp será un canal de comunicación, pero no será la fuente oficial de gestión. La fuente oficial será el sistema interno de tickets, aunque inicialmente sea una tabla simple en Supabase o una vista administrativa del dashboard. | DOC-13 §1. Objetivo del documento |
| 1 | 2. Alcance del MVP | El MVP de soporte cubre la atención de los primeros 20 clientes de SimpliaLeads mediante grupos de WhatsApp independientes por empresa, apoyados por la sección de Tutoriales y FAQs y por una tabla interna de tickets. *Incluido en MVP**; **No incluido en MVP** Grupos manuales de WhatsApp por empresa para primeros 20 clientes; Chatbot de soporte automatizado Tutoriales y FAQs como primera línea de ayuda; Centro de ayuda interactivo avanzado Tabla interna de tickets con estados, prioridad y responsable; Mesa de ayuda enterprise con automatizaciones complejas Registro manual de solicitudes relevantes; Integración bidireccional completa WhatsApp-ticketing SLA interno básico y clasificación por prioridad; Soporte 24/7 o SLA contractual avanzado Marcado de dudas para convertirlas en FAQ o video; Base de conocimiento dinámica entrenada automáticamente Plan de migración a WhatsApp general; Migración automática sin intervención humana | DOC-13 §2. Alcance del MVP |
| 1 | 3. Arquitectura del soporte MVP | La arquitectura inicial tendrá tres capas. La primera capa será autoservicio; la segunda será comunicación humana por WhatsApp; la tercera será gestión interna mediante tickets. *Capa**; **Componente**; **Función** Nivel 1; Tutoriales y FAQs; Resolver la mayoría de dudas de uso sin intervención humana. Nivel 2; Grupo de WhatsApp por empresa; Atender dudas, problemas y acompañamiento inicial de los primeros 20 clientes. Nivel 3; Ticketing interno; Registrar, clasificar, asignar, resolver y cerrar cada solicitud relevante. Fase 2; WhatsApp general (fase 1.1) + Chatbot (fase 2); Centralizar soporte, automatizar respuestas frecuentes y escalar casos complejos. | DOC-13 §3. Arquitectura del soporte MVP |
| 1 | 4. Flujo general del cliente | *Etapa**; **Acción del cliente**; **Acción de Simplia**; **Resultado esperado** 1 . Duda inicial; Cliente tiene una duda o problema dentro de la plataforma.; La plataforma dirige primero a Tutoriales y FAQs.; Se intenta resolver por autoservicio. 2 . No resuelve con ayuda; Cliente solicita apoyo en el grupo de WhatsApp.; Equipo de Simplia recibe el caso y pide contexto si falta información.; Caso identificado y listo para clasificación. 3 . Registro interno; Cliente entrega módulo, descripción y captura si aplica.; Simplia crea ticket interno si el caso requiere seguimiento.; Existe trazabilidad formal. 4 . Clasificación; Cliente espera respuesta según prioridad.; Simplia asigna categoría, prioridad, responsable y estado.; Caso entra a flujo de resolución. 5 . Resolución; Cliente recibe respuesta, corrección o explicación.; Simplia actualiza notas y solución en el ticket.; Problema resuelto o escalado. 6 . Cierre y aprendizaje; Cliente confirma solución o no responde después de seguimiento.; Simplia cierra ticket y marca si debe convertirse en FAQ/video.; La base de ayuda mejora con dudas reales. | DOC-13 §4. Flujo general del cliente |
| 1 | 5. Grupos de WhatsApp por empresa | Durante el MVP se creará un grupo manual de WhatsApp para cada uno de los primeros 20 clientes. El objetivo es dar acompañamiento cercano durante la adopción inicial de SimpliaLeads, sin perder orden operativo. | DOC-13 §5. Grupos de WhatsApp por empresa |
| 2 | 5.1 Nomenclatura del grupo | *Elemento**; **Formato recomendado** Nombre del grupo; SimpliaLeads; [Nombre Empresa] Ejemplo 1; SimpliaLeads; Quski Oro Ejemplo 2; SimpliaLeads; Monte Midas Ejemplo 3; SimpliaLeads; Dentrix | DOC-13 §5.1 Nomenclatura del grupo |
| 2 | 5.2 Participantes recomendados | *Lado**; **Participantes**; **Regla** Cliente; Gerencia y máximo 1-2 personas adicionales; Evitar grupos grandes que generen ruido. Simplia; Account Manager o responsable comercial; Dueño de la relación y seguimiento. Simplia; Soporte operativo; Primera línea de respuesta funcional. Simplia; Técnico; Solo incluir si el caso o cliente lo requiere. No meter a todo el equipo técnico por defecto. | DOC-13 §5.2 Participantes recomendados |
| 2 | 5.3 Mensaje de bienvenida al grupo | *Mensaje sugerido** Hola equipo, bienvenidos al grupo de soporte de SimpliaLeads para [Empresa]. Este canal será utilizado para dudas operativas, soporte inicial y seguimiento durante la etapa de implementación. Para ayudarlos más rápido, cuando reporten una duda o problema, por favor incluyan: 1) módulo donde ocurre el problema, 2) descripción breve, 3) captura de pantalla si aplica y 4) nivel de urgencia. La mayoría de dudas de uso también estarán disponibles en la sección de Tutoriales y FAQs dentro de la plataforma. | DOC-13 §5.3 Mensaje de bienvenida al grupo |
| 2 | 5.4 Reglas de uso del grupo | *Regla**; **Descripción** Uso permitido; Dudas de uso, problemas de acceso, problemas con datos, dudas de facturación, SQLs, reportes, errores técnicos y solicitudes puntuales de soporte. Uso no permitido; Soporte 24/7, cambios fuera de alcance, decisiones comerciales sin registro, conversaciones sin contexto o solicitudes técnicas sin validación. Contexto mínimo; Cada solicitud debe incluir módulo, problema, captura si aplica y urgencia. Ticket obligatorio; Toda solicitud que requiera análisis, seguimiento, configuración, escalamiento o resolución técnica debe registrarse como ticket. Tutoriales primero; Si la duda ya está resuelta en Tutoriales/FAQs, el equipo debe responder con el enlace correspondiente y una explicación breve. Control de promesas; No prometer cambios técnicos, descuentos, cambios de plan o fechas de entrega sin validación interna. | DOC-13 §5.4 Reglas de uso del grupo |
| 1 | 6. Ticketing interno MVP | El sistema de ticketing puede iniciar como una tabla simple. Lo importante es que toda solicitud relevante tenga trazabilidad, responsable, estado y resolución. *Regla de registro** No es necesario registrar mensajes menores como agradecimientos o confirmaciones simples. Sí debe registrarse todo problema real, duda recurrente, solicitud de configuración, incidencia técnica, reclamo, cambio de plan, cancelación o asunto de facturación. | DOC-13 §6. Ticketing interno MVP |
| 2 | 6.1 Tabla support _tickets | *Campo**; **Tipo sugerido**; **Descripción** id; uuid; Identificador interno del ticket. ticket _number; text; Código visible o interno, por ejemplo SUP-000123. company _id; uuid; Empresa asociada al ticket. company _name; text; Nombre de la empresa para lectura rápida. contact _name; text; Persona que reportó la solicitud. contact _phone; text; WhatsApp del contacto. contact _email; text; Correo del contacto, si aplica. source _channel; text; whatsapp _group / whatsapp _general / dashboard / internal. module; text; Módulo relacionado: facturación, reportes, conversaciones, seguimiento, etc. category; text; Tipo de solicitud. priority; text; P0 / P1 / P2 / P3. status; text; Nuevo / En revisión / Esperando cliente / Escalado / Resuelto / Cerrado. title; text; Resumen corto del caso. description; text; Descripción completa del problema. attachment _url; text; Captura, video o archivo relacionado. assigned _to; text; Responsable interno. resolution _notes; text; Solución aplicada o explicación final. should _be _faq; boolean; Marcar si debe agregarse a FAQs. should _be _video; boolean; Marcar si amerita tutorial. | DOC-13 §6.1 Tabla support _tickets |
| 2 | 6.2 Tabla support _channels | *Campo**; **Tipo sugerido**; **Descripción** id; uuid; Identificador del canal de soporte. company _id; uuid; Empresa asociada. channel _type; text; whatsapp _group / whatsapp _general / dashboard. group _name; text; Nombre del grupo de WhatsApp. group _link; text; Link del grupo, si aplica. status; text; active / migrated / archived. assigned _owner; text; Responsable principal de Simplia. created _at; timestamp; Fecha de creación del grupo. migrated _at; timestamp; Fecha de migración a canal general. notes; text; Notas internas sobre el canal. | DOC-13 §6.2 Tabla support _channels |
| 1 | 7. Categorías, estados y prioridades | Sección estructural sin texto narrativo adicional. | DOC-13 §7. Categorías, estados y prioridades |
| 2 | 7.1 Categorías de ticket | *Categoría**; **Ejemplos** Uso de plataforma; Cómo navegar, cómo usar filtros, cómo descargar reportes. Datos / métricas; Datos en cero, diferencias de fechas, métricas no entendidas. Reportes; Exportación, reporte gerencial, reporte de calidad. Conversaciones; Historial de mensajes, búsqueda de leads, auditoría. Seguimiento; Cola de trabajo, cambio de estado, ventas manuales. Facturación; Fecha de pago, SQLs restantes, cargos extra. Pagos; Comprobante, validación, pago pendiente. Cambio de plan; Upgrade, downgrade, solicitud comercial. Cancelación; Solicitud de baja o riesgo de churn. Error técnico; No carga, bug, datos no sincronizados, permisos. Configuración; Cambios de embudo, usuarios, empresa, integraciones. Mejora / feature request; Solicitud de nueva funcionalidad. | DOC-13 §7.1 Categorías de ticket |
| 2 | 7.2 Estados del ticket | *Estado**; **Uso** Nuevo; Ticket recién creado y pendiente de revisión. En revisión; Un responsable interno ya está analizando el caso. Esperando cliente; Falta información, captura, confirmación o acción del cliente. Escalado técnico; Requiere revisión de desarrollo o infraestructura. Escalado comercial; Requiere decisión de cuenta, plan, facturación o cancelación. Resuelto; Se entregó solución y falta cierre administrativo o confirmación. Cerrado; Caso finalizado y archivado. | DOC-13 §7.2 Estados del ticket |
| 2 | 7.3 Prioridades y SLA interno | *Prioridad**; **Descripción**; **Tiempo objetivo MVP** P0 - Crítico; Cliente no puede acceder o usar la plataforma de forma crítica.; Mismo día hábil P1 - Alto; Afecta operación comercial importante: leads no aparecen, dashboard no carga, error relevante.; 24 horas hábiles P2 - Medio; Duda funcional, interpretación de métricas, facturación o cambio de plan.; 24-48 horas hábiles P3 - Bajo; Consulta general, mejora o solicitud no urgente.; 48-72 horas hábiles | DOC-13 §7.3 Prioridades y SLA interno |
| 1 | 8. Flujos operativos por tipo de caso | *Tipo de caso**; **Flujo MVP**; **Ticket requerido** Duda básica; Responder con video/FAQ y explicación breve. Registrar si se repite o si el cliente requiere más ayuda.; Opcional según recurrencia Duda operativa; Solicitar contexto, revisar módulo, responder en grupo y registrar solución.; Sí, si requiere análisis Error técnico; Crear ticket, asignar técnico, pedir captura, actualizar estado y comunicar resolución.; Sí, obligatorio Facturación / pagos; Registrar solicitud, validar datos internos, responder con desglose o escalar a responsable administrativo.; Sí, obligatorio Cambio de plan; Crear ticket comercial, validar condiciones, confirmar reglas y actualizar módulo de facturación.; Sí, obligatorio Cancelación; Crear ticket de churn, registrar motivo, escalar a account manager y definir fecha efectiva.; Sí, obligatorio Feature request; Registrar como mejora, no prometer fecha, revisar en backlog.; Sí | DOC-13 §8. Flujos operativos por tipo de caso |
| 1 | 9. Vista interna requerida | La vista interna puede ser una tabla administrativa simple. Debe permitir filtrar, asignar y cerrar tickets con rapidez. *Elemento**; **Requerimiento MVP** Filtros; Empresa, estado, prioridad, categoría, módulo, responsable, fecha. Columnas visibles; Ticket, empresa, módulo, categoría, prioridad, estado, responsable, fecha y acción. Acciones; Crear ticket, editar, asignar responsable, cambiar estado, añadir nota, marcar resuelto, cerrar. Campos de mejora; should _be _faq y should _be _video para convertir dudas repetidas en contenido de ayuda. Permisos; Solo equipo interno de Simplia puede editar tickets. | DOC-13 §9. Vista interna requerida |
| 1 | 10. Relación con Tutoriales y FAQs | El soporte MVP debe alimentar directamente la base de Tutoriales y FAQs. Cada ticket cerrado debe evaluarse como posible contenido de autoservicio. *Condición**; **Acción** Duda aparece 3 veces o más; Agregar a FAQs. Duda requiere explicación visual; Crear o actualizar video tutorial. Duda revela confusión de UX; Reportar como mejora de producto. Duda revela bug; Registrar incidencia técnica y hacer seguimiento. Duda comercial/facturación recurrente; Agregar explicación en módulo de Facturación o FAQs. | DOC-13 §10. Relación con Tutoriales y FAQs |
| 1 | 11. Migración a WhatsApp general | Después de los primeros 20 clientes o cuando el volumen operativo lo requiera, SimpliaLeads deberá migrar desde grupos individuales a un canal oficial general de soporte por WhatsApp. No se recomienda crear un grupo con todos los clientes por privacidad, ruido y riesgo comercial. *Recomendación crítica** La migración debe ser hacia un número general de soporte de SimpliaLeads, no hacia un grupo general con todos los clientes. | DOC-13 §11. Migración a WhatsApp general |
| 2 | 11.1 Flujo de migración | *Paso**; **Acción** 1 . Aviso; Informar en cada grupo que el soporte se centralizará en un canal oficial desde una fecha definida. 2 . Contacto oficial; Enviar link o número del WhatsApp general de soporte. 3 . Nuevo formato; Indicar que cada solicitud debe incluir empresa, módulo, problema y captura si aplica. 4 . Transición; Mantener grupo abierto por un periodo corto para transición. 5 . Archivo; Archivar grupo o dejarlo solo para anuncios estratégicos. 6 . Actualización interna; Cambiar support _channels.status de active a migrated o archived. | DOC-13 §11.1 Flujo de migración |
| 2 | 11.2 Mensaje sugerido de migración | *Mensaje sugerido** A partir del [fecha], centralizaremos el soporte de SimpliaLeads en nuestro canal oficial de WhatsApp. Este cambio nos permitirá responder de forma más ordenada y dar mejor seguimiento a cada solicitud. Nuevo canal de soporte: [link]. Para recibir ayuda, por favor indícanos empresa, módulo, descripción del problema y captura si aplica. | DOC-13 §11.2 Mensaje sugerido de migración |
| 1 | 12. Fase 2: chatbot de soporte y soporte por plan | En Fase 2, SimpliaLeads deberá implementar un chatbot de soporte entrenado con Tutoriales, FAQs, documentación de facturación, definición de SQLs, guías de uso y troubleshooting básico. *Plan**; **Soporte dashboard**; **WhatsApp**; **Chatbot** Menor a $499; Tutoriales, FAQs y formulario/ticket; Limitado o no incluido; Dashboard, si aplica $499 o más; Tutoriales, FAQs y soporte humano; Incluido; Dashboard + WhatsApp Plan superior; Soporte prioritario; Incluido con prioridad; Dashboard + WhatsApp + escalamiento *Condición de escalamiento chatbot**; **Acción** No encuentra respuesta; Crear ticket o escalar a humano. Cliente insiste o reporta error; Crear ticket y pedir captura. Facturación sensible; Escalar a equipo administrativo/comercial. Cancelación o downgrade; Escalar a account manager. Bug técnico; Escalar a soporte técnico. | DOC-13 §12. Fase 2: chatbot de soporte y soporte por plan |
| 1 | 13. Métricas de soporte | *Métrica**; **Objetivo** Tickets por empresa; Detectar clientes con fricción o riesgo de churn. Tickets por módulo; Identificar áreas confusas del producto. Tickets por categoría; Separar dudas, bugs, facturación y mejoras. Tiempo promedio de primera respuesta; Medir rapidez operativa. Tiempo promedio de resolución; Medir eficiencia de soporte. Tickets resueltos con FAQ/video; Medir efectividad del autoservicio. Dudas repetidas; Priorizar nuevos tutoriales y FAQs. Tickets escalados técnico; Medir estabilidad del producto. Tickets de cancelación; Detectar motivos de churn. | DOC-13 §13. Métricas de soporte |
| 1 | 14. Reglas de negocio críticas | *Regla**; **Descripción** Tutoriales primero; La primera línea de soporte debe ser Tutoriales y FAQs. WhatsApp no es sistema; WhatsApp sirve para comunicación, pero toda gestión relevante debe quedar en tickets. Primeros 20 clientes; Tendrán grupo manual por empresa como acompañamiento MVP. Privacidad; No crear un grupo general con todos los clientes. Migrar a número general de soporte. Ticket obligatorio; Toda incidencia, configuración, facturación, cambio de plan o cancelación requiere ticket. Sin promesas informales; No prometer desarrollos, fechas o condiciones comerciales sin revisión interna. Mejora continua; Cada ticket cerrado debe evaluarse para FAQs, videos, UX o backlog. | DOC-13 §14. Reglas de negocio críticas |
| 1 | 15. Plan de implementación | *Fase**; **Acciones**; **Resultado** Fase 1 - Preparación; Definir WhatsApp de soporte, responsables, categorías, estados, prioridades y tabla de tickets.; Base operativa lista. Fase 2 - Creación de grupos; Crear grupo por empresa para primeros 20 clientes y enviar mensaje de bienvenida.; Canales de soporte activos. Fase 3 - Operación MVP; Atender por WhatsApp, registrar tickets, resolver y cerrar con notas.; Soporte manual con trazabilidad. Fase 4 - Mejora de contenido; Convertir dudas repetidas en FAQs y videos.; Reducción progresiva de soporte repetitivo. Fase 5 - Migración; Migrar a WhatsApp general y archivar grupos individuales.; Soporte centralizado. Fase 6 - Chatbot; Implementar chatbot entrenado con base de conocimiento.; Soporte escalable en Fase 2. | DOC-13 §15. Plan de implementación |
| 1 | 16. Criterios de aceptación | Existe una sección de Tutoriales y FAQs disponible para clientes. Existe un grupo de WhatsApp por empresa para los primeros 20 clientes. Cada grupo tiene nombre estandarizado y mensaje de bienvenida. Existe una tabla interna de tickets con los campos mínimos definidos. El equipo puede crear, asignar, actualizar, resolver y cerrar tickets. Los tickets tienen categoría, prioridad, estado y responsable. Los casos técnicos, facturación, cambios de plan y cancelación se registran obligatoriamente. Cada ticket cerrado permite marcar si debe convertirse en FAQ o video. Existe un SLA interno básico por prioridad. Existe una tabla de canales de soporte para controlar grupos activos, migrados o archivados. Existe una política clara de migración a WhatsApp general. No se crea un grupo general con todos los clientes. El soporte WhatsApp premium para planes de $499 o más queda definido para fase posterior. El sistema queda preparado para integrar chatbot de soporte en Fase 2. | DOC-13 §16. Criterios de aceptación |
| 1 | 17. Definition of Done | *MVP completo** El sistema de soporte MVP estará listo cuando Simplia pueda operar los primeros 20 clientes con grupos de WhatsApp individuales, registrar toda solicitud relevante en una tabla interna de tickets, medir fricción por empresa/módulo, alimentar Tutoriales y FAQs con dudas reales y tener definido el camino de migración hacia WhatsApp general y chatbot de soporte. | DOC-13 §17. Definition of Done |
| 1 | 18. Recomendación final | Para el MVP, SimpliaLeads debe priorizar cercanía sin sacrificar orden. Los grupos de WhatsApp por empresa son adecuados para los primeros 20 clientes porque permiten acompañamiento directo y aprendizaje rápido. Sin embargo, el soporte debe operar con disciplina: toda solicitud relevante se registra como ticket, toda duda repetida alimenta Tutoriales/FAQs y la migración futura debe ir hacia un WhatsApp general, no hacia un grupo compartido entre clientes. Confidencial - SimpliaLeads | DOC-13 §18. Recomendación final |

### Dictamen

El contenido de DOC-13 se conserva como fuente de requisitos y operación. Sus nombres de tablas, estados o decisiones que contradicen la arquitectura vigente deben tratarse como propuesta histórica y adaptarse mediante el registro de decisiones, sin borrar la referencia original.

\pagebreak

# PARTE V - COMPARACIÓN, ESTADO Y CONTRADICCIONES

## 28. Matriz comparativa de capacidades
| Capacidad | Journey | Implementación | RACI | Costos/gestión | Estado actual | Iniciativa |
| --- | --- | --- | --- | --- | --- | --- |
| Pago inicial | DOC-05 | DOC-12 | DOC-01 P01-P04 | DOC-03 | No implementado | INI-01 |
| Alta | DOC-02 | Onboarding actual parcial | DOC-01 P05-P10 | DOC-03 | Parcial | INI-02 |
| Ayuda | DOC-08 | DOC-11 | DOC-01 P11-P12 | DOC-03 | No implementado | INI-03 |
| Soporte | DOC-07 | DOC-13 | DOC-01 P13-P15/P22/P27 | DOC-03/DOC-09 | No implementado | INI-04 |
| Facturación | DOC-04 | DOC-10 | DOC-01 P16-P19 | DOC-03/DOC-09 | Parcial | INI-05 |
| Renovación | DOC-06 | DOC-09 parcial | DOC-01 P20/P24 | DOC-03 | No implementado | INI-06 |
| Administración | — | DOC-09 | DOC-01 P21-P26 | DOC-03 | Parcial | INI-07 |
| Chatbot/canal general | DOC-07/DOC-08 | DOC-11/DOC-13 | DOC-01 P27 | DOC-03 | Diferido | INI-08 |

## 29. Estado por siete dimensiones
| Capacidad | Negocio | Journey | Frontend | Backend | Datos | Operación | Pruebas/producción |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pago | Definido | Definido | No existe | No existe | No existe | No formalizada | No existe |
| Onboarding/activación | Definido | Mayormente definido | Implementado | Implementado | Implementado | Parcial | Piloto técnico |
| Ayuda | Definido | Definido | No existe | No existe | No existe | Contenido ausente | No existe |
| Soporte | Definido | Definido | No existe | No existe | No existe | Informal/futura | No existe |
| Facturación | Definido | Definido | Solo admin parcial | Parcial | Metering/snapshots | Manual parcial | Backend probado |
| Renovación | Definido | Definido | No existe | No existe | No existe | No formalizada | No existe |
| Admin/rentabilidad | Definido | Parcial | Admin básico | Parcial | Parcial | Parcial | Admin probado |

## 30. Registro de contradicciones
| ID | Tema | Fuente/posición A | Evidencia/posición B | Decisión canónica | Impacto | Responsable |
| --- | --- | --- | --- | --- | --- | --- |
| CON-01 | Precio Growth | DOC-03/DOC-09/DOC-10: $499 | Producción: $549 | Usar catálogo productivo parametrizable. | Alto | FIN/PO |
| CON-02 | Precio Scale | DOC-03/DOC-09/DOC-10: $999 | Producción: $1.099 | Usar catálogo productivo parametrizable. | Alto | FIN/PO |
| CON-03 | Cuotas onboarding | PROJECT_STATUS menciona 12×$70 | Producción/DOC vigente: 12×$85 | Usar billing_settings productivo. | Alto | FIN |
| CON-04 | OpenAI | Algunas instrucciones indican clave global | Código y Opción B exigen clave por organización | Mantener clave cliente y fallback global transitorio. | Alto | PO/TECH |
| CON-05 | Activación | Cuenta creada puede aparecer activa | DOC-01/DOC-12 exigen pago aprobado | Separar registro, pago, onboarding y activación. | Crítico | DIR/FIN/TECH |
| CON-06 | Perfil único | Journeys asumen solo Gerencia | RBAC tiene múltiples roles | Diseñar permisos con RBAC actual; Gerencia=owner/admin. | Medio | PO/TECH |
| CON-07 | Chatwoot | Documentos antiguos piden conexión al cliente | Flujo actual lo oculta y conecta Simplia | Mantener conexión exclusiva desde /admin. | Crítico | TECH/OPS |
| CON-08 | Videos | DOC-02 define 10 | DOC-08/DOC-11 definen 12 | Adoptar catálogo canónico de 12. | Medio | PO/SUP |
| CON-09 | Estados empresa | DOC-01 propone lead/pending_payment/etc. | organizations solo active/suspended/archived | Separar lifecycle, pago y suscripción; no sobrecargar organizations.status. | Alto | PO/TECH |
| CON-10 | SQL | Dashboard muestra estado actual | Facturación usa primer sqlTag monotónico | Conservar ambos y explicar diferencia. | Crítico | FIN/PO |
| CON-11 | Pago online | Visible como próximamente | No existe pasarela | **PARCIAL (v1.2):** PayPhone integrado para el pago inicial (Botón por redirección + Confirm; Notificación Externa aprobada), pero **BLOQUEADO en producción** por una geo-restricción de PayPhone (responde 500 desde la IP de nube; ver SL-PMO-002 §30.6). **Transferencia bancaria es el método vigente** hasta que PayPhone habilite la IP. | Medio | FIN/PO/TECH |
| CON-12 | Soporte | High-touch para todos | Documento de costos advierte margen | Medir horas/tickets antes de segmentar por plan. | Alto | DIR/FIN/SUP |
| CON-13 | Esquema propuesto | companies/plans/subscriptions | Modelo real organizations/organization_* | Adaptar requisitos al esquema canónico existente. | Alto | TECH |
| CON-14 | Migraciones | Repositorio llega a 20260707150000 | Producción incluye 20260708185417 | **RESUELTO (v1.1):** repositorio y producción reconciliados; las migraciones ya llegan a `20260714100000`. | Crítico | TECH |
| CON-15 | SLA | Tablas difieren en primera respuesta | No existe SLA implementado | Adoptar P0 2h, P1 4h, P2 8h, P3 24h; resolución según DOC-09. | Medio | OPS/SUP |
| CON-16 | Estado piloto | Suscripción figura active | No hay conversaciones, SQLs ni períodos cerrados | Tratar como piloto técnico, no prueba de cliente pago. | Alto | DIR/FIN |

## 31. Fuente canónica de precios y billing
| Plan | Precio/mes | SQL incluidos | SQL extra | WhatsApp incluido | Mensaje extra |
| --- | --- | --- | --- | --- | --- |
| Starter | $149 | 30 | $4.50 | 200 | $0.05 |
| Growth | $549 | 150 | $4.00 | 1.200 | $0.04 |
| Scale | $1.099 | 350 | $3.50 | 3.000 | $0.035 |

Onboarding vigente: $800 en un pago, 2×$450 o 12×$85, más IVA. Los importes se leen de `billing_settings`; ningún módulo nuevo debe hardcodearlos.

\pagebreak

# PARTE VI - MAPA DE PROCESOS Y RACI

## 32. Macroprocesos
| Macroproceso | Procesos | Resultado |
| --- | --- | --- |
| A Registro y cobro | P01-P04 | Cuenta legal y financieramente habilitada |
| B Onboarding y activación | P05-P10 | Cuenta configurada, validada, entregada y usada |
| C Autoservicio y soporte | P11-P15 | Dudas resueltas con trazabilidad y aprendizaje |
| D Facturación y ciclo de vida | P16-P20 | Cobro transparente, cambios controlados y renovación |
| E Administración y control | P21-P27 | Operación, finanzas, seguridad y escalamiento gobernados |

## 33. Mapeo P01-P27
| Proceso | Nombre | Dominio | Responsable R | Accountable A | Iniciativa | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| P01 | Registro de cuenta y creación de empresa | Registro | OPS | OPS | INI-01 | DOC-01 §P01 |
| P02 | Aceptación de términos y política de datos | Legal | DIR/TECH | DIR | INI-01 | DOC-01 §P02 |
| P03 | Método de pago y comprobantes | Pagos | CLI-G/SYS | OPS | INI-01 | DOC-01 §P03 |
| P04 | Verificación manual y desbloqueo | Pagos | FIN/OPS | FIN | INI-01 | DOC-01 §P04 |
| P05 | Configuración interna pre-alta | Onboarding | IMP | OPS | INI-02 | DOC-01 §P05 |
| P06 | Conexión de canales y Chatwoot | Integraciones | IMP/TECH | TECH | INI-02 | DOC-01 §P06 |
| P07 | Embudo, SQL y contexto comercial | Configuración | IMP/PO | PO | INI-02 | DOC-01 §P07 |
| P08 | Reunión de alta y capacitación | Adopción | AM/IMP | AM | INI-02/INI-03 | DOC-01 §P08 |
| P09 | Primer uso del dashboard | Adopción | CLI-G/AM | AM | INI-02/INI-03 | DOC-01 §P09 |
| P10 | Operación diaria de leads | Operación | CLI-O/SYS | CLI-G | INI-02 | DOC-01 §P10 |
| P11 | Uso del Centro de Ayuda | Ayuda | CLI-G/CLI-O | PO | INI-03 | DOC-01 §P11 |
| P12 | Mantenimiento de contenidos | Ayuda | SUP/PO | PO | INI-03 | DOC-01 §P12 |
| P13 | Soporte por WhatsApp por empresa | Soporte | SUP/AM | SUP | INI-04 | DOC-01 §P13 |
| P14 | Registro y priorización de tickets | Soporte | SUP/OPS | SUP | INI-04 | DOC-01 §P14 |
| P15 | Resolución, cierre y aprendizaje | Soporte | SUP/TECH/FIN/AM | SUP | INI-04 | DOC-01 §P15 |
| P16 | Facturación recurrente y pagos | Facturación | FIN/SYS | FIN | INI-05 | DOC-01 §P16 |
| P17 | Consumo y cargos adicionales | Facturación | SYS/FIN | FIN | INI-05 | DOC-01 §P17 |
| P18 | Cambio de plan | Suscripción | AM/FIN/OPS | DIR | INI-05 | DOC-01 §P18 |
| P19 | Cancelación | Suscripción | AM/FIN/OPS | DIR | INI-05/INI-06 | DOC-01 §P19 |
| P20 | Revisión de valor y renovación | Retención | AM/OPS | AM | INI-06 | DOC-01 §P20 |
| P21 | Administración de empresas y permisos | Administración | OPS/TECH | OPS | INI-07 | DOC-01 §P21 |
| P22 | Revisión diaria de operación y SLA | Control | OPS/SUP | OPS | INI-04/INI-07 | DOC-01 §P22 |
| P23 | Revisión financiera y rentabilidad | Finanzas | FIN | FIN | INI-07 | DOC-01 §P23 |
| P24 | Revisión mensual SaaS | Dirección | DIR/FIN | DIR | INI-06/INI-07 | DOC-01 §P24 |
| P25 | Ambientes y costos técnicos | Tecnología | TECH/FIN | TECH | INI-07 | DOC-01 §P25 |
| P26 | Auditoría, seguridad y cambios | Gobierno | TECH/OPS | DIR | Todas | DOC-01 §P26 |
| P27 | Migración a canal general/chatbot | Escalamiento | TECH/SUP/PO | DIR | INI-08 | DOC-01 §P27 |

## 34. Reglas RACI
- Toda actividad tiene exactamente un accountable final, aunque varios roles ejecuten.
- SYS puede ejecutar automatizaciones, pero no sustituye accountability humano.
- Cambios financieros requieren FIN; cambios de seguridad o datos requieren TECH.
- Cambios de pricing, cancelación excepcional o alcance requieren DIR.
- El cliente nunca aprueba estados internos ni modifica consumos.

\pagebreak

# PARTE VII - PRIORIZACIÓN Y PORTAFOLIO

## 35. Modelo de puntuación
| Criterio | Peso | Pregunta |
| --- | --- | --- |
| Habilitación de ingresos | 25% | ¿Permite vender, cobrar o evitar pérdida de ingresos? |
| Dependencias desbloqueadas | 20% | ¿Cuánto trabajo posterior habilita? |
| Riesgo legal/financiero/seguridad | 20% | ¿Qué exposición reduce? |
| Impacto cliente | 15% | ¿Mejora activación, claridad o continuidad? |
| Escalabilidad operativa | 10% | ¿Reduce trabajo manual o desorden? |
| Valor frente a esfuerzo | 10% | ¿Entrega valor proporcional al esfuerzo? |

`Puntuación = Σ(nota 1-5 × peso) × 20`. Un gate crítico puede elevar una iniciativa aunque el score aislado sea menor.

## 36. Ranking
| Iniciativa | Ingresos | Dependencias | Riesgo | Cliente | Escala | Valor/esfuerzo | Score | Prioridad |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| INI-01 Términos, pago inicial y gate de acceso | 5 | 5 | 5 | 5 | 4 | 4 | 96 | P0 |
| INI-02 Alta y activación controlada | 5 | 5 | 4 | 5 | 4 | 4 | 92 | P0/P1 |
| INI-03 Centro de Ayuda y producción de contenido | 3 | 4 | 3 | 4 | 5 | 5 | 75 | P1 |
| INI-04 Soporte, tickets, SLA y aprendizaje | 4 | 4 | 5 | 5 | 5 | 4 | 89 | P1 |
| INI-05 Facturación visible, pagos recurrentes y solicitudes | 4 | 3 | 5 | 5 | 4 | 4 | 83 | P1/P2 |
| INI-06 Revisión de valor, customer health y renovación | 3 | 3 | 3 | 4 | 4 | 3 | 65 | P2 |
| INI-07 Administración, costos, rentabilidad y SaaS metrics | 3 | 2 | 4 | 3 | 4 | 2 | 60 | P2/P3 |
| INI-08 Canal general y chatbot de soporte | 2 | 1 | 2 | 3 | 4 | 2 | 43 | Diferido |

\pagebreak

## INI-01 - Términos, pago inicial y gate de acceso

**Fuentes:** DOC-01 P01-P04; DOC-05; DOC-12  
**Estado (v1.1):** **Implementado.** Checkout público `/checkout` previo al registro; T&C versionados con aceptación auditable (versión + ip + user_agent + fecha); comprobantes privados + revisión manual en `/admin`; gate server-side en `ProtectedRoute`; **pago inicial online con PayPhone** (Botón por redirección + Confirm, Notificación Externa aprobada). Lógica **cambiada** respecto a DOC-05/DOC-12: es checkout-first sobre el esquema `organizations`/`payment_intents`, no `companies.payment_status` register-first. **Pendiente:** cobro recurrente tokenizado (bloqueado, SL-PMO-002 §30.3) y emisión electrónica SRI real.  
**Prioridad:** P0  
**Puntuación:** 96/100  

### Objetivo y resultado

Impedir consumo de implementación y acceso operativo antes de aceptación legal y pago inicial aprobado.

### Entregables
- T&C versionados y aceptación auditable.
- Pago inicial por organización y opción de onboarding congelada.
- Comprobantes privados y revisiones manuales.
- Estados visibles de pendiente, en revisión, aprobado, rechazado y requiere información.
- Rutas de pago y gate server-side/frontend.
- Cola administrativa y notificaciones.

### Dependencias

Recuperar migración remota; decisión de pago antes del onboarding ya aprobada.

### RACI

R: TECH/OPS/FIN; A: FIN; C: DIR/PO; I: AM/CLI-G

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-01.1 | Modelo y RLS | Evidencia revisada y aceptada |
| INI-01.2 | Storage privado | Evidencia revisada y aceptada |
| INI-01.3 | Edge Function | Evidencia revisada y aceptada |
| INI-01.4 | UI cliente | Evidencia revisada y aceptada |
| INI-01.5 | UI admin | Evidencia revisada y aceptada |
| INI-01.6 | Emails | Evidencia revisada y aceptada |
| INI-01.7 | Backfill | Evidencia revisada y aceptada |
| INI-01.8 | QA multi-tenant | Evidencia revisada y aceptada |

### Métricas

registro→pago, tiempo de revisión, rechazo, reintento, activación sin pago=0

### Riesgos

Bloquear piloto existente, archivos expuestos, doble aprobación, período iniciado en fecha incorrecta.

### Criterio de aceptación

Un usuario sin pago aprobado no crea proyecto ni accede por URL directa; aprobación auditada desbloquea una sola vez.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-02 - Alta y activación controlada

**Fuentes:** DOC-01 P05-P10; DOC-02  
**Estado:** Parcialmente implementado: onboarding BRE, integraciones, revisión técnica, Chatwoot y dashboard existen.  
**Prioridad:** P0/P1  
**Puntuación:** 92/100  

### Objetivo y resultado

Convertir la activación técnica existente en un proceso repetible con checklist, responsables, capacitación y evidencia.

### Entregables
- Checklist pre-alta por organización.
- Estados de implementación y responsables.
- Calendario/reunión de alta y evidencia.
- Pruebas de canales, filtros y reportes.
- Rutina de primer uso y seguimiento inicial.
- Gate de cuenta lista antes del dashboard.

### Dependencias

INI-01 para clientes nuevos; activos de INI-03 para capacitación.

### RACI

R: IMP/TECH/AM; A: OPS; C: PO/CLI-G; I: DIR/SUP/FIN

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-02.1 | Checklist | Evidencia revisada y aceptada |
| INI-02.2 | Estados | Evidencia revisada y aceptada |
| INI-02.3 | Panel admin | Evidencia revisada y aceptada |
| INI-02.4 | Pruebas técnicas | Evidencia revisada y aceptada |
| INI-02.5 | Agenda | Evidencia revisada y aceptada |
| INI-02.6 | Alta | Evidencia revisada y aceptada |
| INI-02.7 | Seguimiento 7 días | Evidencia revisada y aceptada |
| INI-02.8 | QA | Evidencia revisada y aceptada |

### Métricas

tiempo pago→alta, checklist completo, primer login, activaciones reabiertas

### Riesgos

Activar con datos vacíos, credenciales incompletas, falta de owner y dependencia manual invisible.

### Criterio de aceptación

Ninguna cuenta se declara activa sin checklist, pruebas técnicas, responsable y reunión/alternativa grabada.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-03 - Centro de Ayuda y producción de contenido

**Fuentes:** DOC-01 P11-P12; DOC-02; DOC-08; DOC-11  
**Estado:** No implementado. No existen módulo, tablas, eventos, FAQs ni videos producidos.  
**Prioridad:** P1  
**Puntuación:** 75/100  

### Objetivo y resultado

Estandarizar aprendizaje y reducir soporte repetitivo mediante una base administrable de 12 videos y FAQs.

### Entregables
- Página Centro de Ayuda y ruta Empieza aquí.
- Catálogo canónico de 12 videos.
- Guiones, grabación, edición, revisión y publicación.
- FAQs agrupadas por categoría.
- Eventos de uso.
- WhatsApp prellenado con contexto.

### Dependencias

Contenido validado por PO/IMP; módulos y nombres vigentes.

### RACI

R: PO/SUP/IMP; A: PO; C: AM/TECH; I: OPS/DIR

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-03.1 | Modelo de contenido | Evidencia revisada y aceptada |
| INI-03.2 | UI | Evidencia revisada y aceptada |
| INI-03.3 | Eventos | Evidencia revisada y aceptada |
| INI-03.4 | 12 guiones | Evidencia revisada y aceptada |
| INI-03.5 | Grabación | Evidencia revisada y aceptada |
| INI-03.6 | Edición | Evidencia revisada y aceptada |
| INI-03.7 | Carga | Evidencia revisada y aceptada |
| INI-03.8 | QA desktop/mobile | Evidencia revisada y aceptada |

### Métricas

visitas, videos vistos, FAQs abiertas, contacto soporte, autoservicio

### Riesgos

Construir UI sin contenido, videos obsoletos, enlaces rotos y métricas sin uso operativo.

### Criterio de aceptación

Los 12 videos y FAQs están publicados, probados y vinculados; soporte recibe contexto cuando el usuario escala.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-04 - Soporte, tickets, SLA y aprendizaje

**Fuentes:** DOC-01 P13-P15/P22/P27; DOC-07; DOC-13; DOC-09 §6  
**Estado:** No implementado. No hay support_tickets ni support_channels en producción.  
**Prioridad:** P1  
**Puntuación:** 89/100  

### Objetivo y resultado

Operar soporte cercano con trazabilidad, responsables, SLA y retroalimentación hacia producto y contenidos.

### Entregables
- Tickets y canales por organización.
- Categorías, estados, prioridades y SLA canónicos.
- Vista interna con filtros, asignación y notas.
- Alertas P0/P1 y vencimientos.
- Cierre con FAQ/video/bug/mejora.
- Procedimiento de grupos para primeros 20 clientes.

### Dependencias

INI-03 para autoservicio; RBAC platform_admin.

### RACI

R: SUP/OPS; A: SUP; C: TECH/FIN/AM/PO; I: DIR/CLI-G

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-04.1 | Modelo/RLS | Evidencia revisada y aceptada |
| INI-04.2 | Numeración | Evidencia revisada y aceptada |
| INI-04.3 | UI admin | Evidencia revisada y aceptada |
| INI-04.4 | SLA | Evidencia revisada y aceptada |
| INI-04.5 | Alertas | Evidencia revisada y aceptada |
| INI-04.6 | Canales | Evidencia revisada y aceptada |
| INI-04.7 | Procedimiento | Evidencia revisada y aceptada |
| INI-04.8 | QA | Evidencia revisada y aceptada |

### Métricas

tickets/cliente, primera respuesta, resolución, SLA, reincidencia, autoservicio

### Riesgos

WhatsApp como fuente informal, tickets sin dueño, SLA no realista y sobrecarga del único desarrollador.

### Criterio de aceptación

Todo caso relevante puede crearse, asignarse, priorizarse, resolverse, cerrarse y auditarse sin depender del chat.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-05 - Facturación visible, pagos recurrentes y solicitudes

**Fuentes:** DOC-01 P16-P19; DOC-04; DOC-10  
**Estado:** Parcial: planes, suscripción, metering, snapshots y admin básico existen; falta vista cliente, records y solicitudes.  
**Prioridad:** P1/P2  
**Puntuación:** 83/100  

### Objetivo y resultado

Dar transparencia al cliente y control manual a Simplia sin automatizar cobros complejos.

### Entregables
- Resumen de plan, ciclo y estado.
- SQLs y WhatsApp incluidos/usados/extras.
- Próximo cobro estimado y disclaimer.
- Historial congelado de períodos y documentos.
- Solicitud de upgrade/downgrade.
- Solicitud de cancelación.
- Alertas 70/90/100%.

### Dependencias

Modelo actual de billing; INI-01 para comprobantes reutilizables; decisiones de gracia.

### RACI

R: TECH/FIN/OPS; A: FIN; C: PO/AM; I: DIR/CLI-G

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-05.1 | Cliente billing | Evidencia revisada y aceptada |
| INI-05.2 | Uso WhatsApp | Evidencia revisada y aceptada |
| INI-05.3 | Historial | Evidencia revisada y aceptada |
| INI-05.4 | Records | Evidencia revisada y aceptada |
| INI-05.5 | Solicitudes | Evidencia revisada y aceptada |
| INI-05.6 | Admin | Evidencia revisada y aceptada |
| INI-05.7 | Alertas | Evidencia revisada y aceptada |
| INI-05.8 | QA cálculos/RLS | Evidencia revisada y aceptada |

### Métricas

visitas, alertas, extras, reclamos, cambios, cancelaciones

### Riesgos

Confundir estimado/final, aplicar cambio retroactivo, documentos expuestos y discrepancia SQL.

### Criterio de aceptación

Gerencia comprende plan, fecha, uso y estimado en menos de 30 segundos y toda solicitud queda trazable.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-06 - Revisión de valor, customer health y renovación

**Fuentes:** DOC-01 P20/P24; DOC-06; DOC-09  
**Estado:** No implementado. No hay health, value reviews ni telemetría de adopción suficiente.  
**Prioridad:** P2  
**Puntuación:** 65/100  

### Objetivo y resultado

Detectar riesgo y demostrar valor antes del segundo cobro.

### Entregables
- Estados healthy/watchlist/at_risk/expansion.
- Vista clientes por renovar.
- Ficha y registro de revisión de valor.
- Triggers de uso, tickets, consumo y mora.
- Acciones de renovación, correctivo, upgrade o cancelación.

### Dependencias

INI-03, INI-04 e INI-05; eventos de login/reportes.

### RACI

R: AM/OPS; A: AM; C: FIN/SUP/PO; I: DIR/CLI-G

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-06.1 | Telemetría | Evidencia revisada y aceptada |
| INI-06.2 | Modelo health | Evidencia revisada y aceptada |
| INI-06.3 | Triggers | Evidencia revisada y aceptada |
| INI-06.4 | Vista | Evidencia revisada y aceptada |
| INI-06.5 | Review | Evidencia revisada y aceptada |
| INI-06.6 | Acciones | Evidencia revisada y aceptada |
| INI-06.7 | Mensajes | Evidencia revisada y aceptada |
| INI-06.8 | QA | Evidencia revisada y aceptada |

### Métricas

primer login, adopción, reviews antes de día 25, at-risk detectados, renovación

### Riesgos

Health subjetivo, datos incompletos, automatizar una fórmula sin evidencia y seguimiento tardío.

### Criterio de aceptación

Todo cliente por renovar tiene health, evidencia, owner, revisión y decisión documentada.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-07 - Administración, costos, rentabilidad y SaaS metrics

**Fuentes:** DOC-01 P21-P26; DOC-03; DOC-09  
**Estado:** Parcial: `/admin` opera activaciones/suscripciones; no hay costos, margen, SLA global ni métricas históricas completas.  
**Prioridad:** P2/P3  
**Puntuación:** 60/100  

### Objetivo y resultado

Convertir `/admin` en centro de mando con costos y decisiones basadas en evidencia.

### Entregables
- Dashboard interno de operación.
- Entradas de costo por organización.
- Costo de soporte y margen de contribución.
- MRR/ARR/ARPA/churn/expansion con definición canónica.
- Alertas de no rentabilidad y soporte excesivo.
- Revisión diaria, semanal y mensual.

### Dependencias

INI-04, INI-05 e INI-06; costos reales y responsables.

### RACI

R: FIN/OPS/TECH; A: DIR; C: PO/AM/SUP; I: equipo interno

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-07.1 | Diccionario financiero | Evidencia revisada y aceptada |
| INI-07.2 | Costos | Evidencia revisada y aceptada |
| INI-07.3 | Soporte cost | Evidencia revisada y aceptada |
| INI-07.4 | Métricas | Evidencia revisada y aceptada |
| INI-07.5 | Dashboard | Evidencia revisada y aceptada |
| INI-07.6 | Alertas | Evidencia revisada y aceptada |
| INI-07.7 | Permisos | Evidencia revisada y aceptada |
| INI-07.8 | QA | Evidencia revisada y aceptada |

### Métricas

margen/cliente, costo/SQL, soporte/cliente, MRR, churn, NRR

### Riesgos

Falsa precisión, costos no capturados, métricas sin período y acceso financiero excesivo.

### Criterio de aceptación

Dirección identifica clientes no rentables, riesgo y oportunidades con datos auditables.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

## INI-08 - Canal general y chatbot de soporte

**Fuentes:** DOC-01 P27; DOC-07; DOC-08; DOC-11; DOC-13  
**Estado:** Diferido. No existe base de conocimiento ni volumen de tickets para entrenar/evaluar.  
**Prioridad:** Diferido  
**Puntuación:** 43/100  

### Objetivo y resultado

Escalar soporte cuando el modelo high-touch deje de ser sostenible.

### Entregables
- Número oficial y transición de grupos.
- Enrutamiento por organización.
- Chatbot con base aprobada y escalamiento humano.
- Creación automática de tickets.
- Métricas de contención y confianza.

### Dependencias

20+ clientes o umbral operativo; INI-03/INI-04 maduros.

### RACI

R: TECH/PO/SUP; A: DIR; C: OPS/AM; I: clientes

### WBS
| Paquete | Resultado | Criterio de salida |
| --- | --- | --- |
| INI-08.1 | Criterio go/no-go | Evidencia revisada y aceptada |
| INI-08.2 | Canal | Evidencia revisada y aceptada |
| INI-08.3 | Identidad | Evidencia revisada y aceptada |
| INI-08.4 | Base conocimiento | Evidencia revisada y aceptada |
| INI-08.5 | Bot | Evidencia revisada y aceptada |
| INI-08.6 | Ticketing | Evidencia revisada y aceptada |
| INI-08.7 | Piloto | Evidencia revisada y aceptada |
| INI-08.8 | Rollout | Evidencia revisada y aceptada |

### Métricas

contención, precisión, escalamiento, tiempo de respuesta, satisfacción

### Riesgos

Automatizar conocimiento inmaduro, fuga entre organizaciones y falsa confianza.

### Criterio de aceptación

El canal central identifica organización y el bot nunca inventa respuestas ni bloquea escalamiento.

### Definition of Ready
- Reglas y fuentes aprobadas.
- Dependencias satisfechas.
- Datos e interfaces identificados.
- Criterios de aceptación y pruebas definidos.
- Owner y capacidad asignados.

### Definition of Done
- Journey completo funcional.
- RLS, permisos y casos negativos probados.
- Pruebas automatizadas y manuales superadas.
- Operación y responsables capacitados.
- Métricas disponibles.
- Documentación y trazabilidad actualizadas.
- Aprobación del accountable registrada.

\pagebreak

# PARTE VIII - ROADMAP DE 12 SEMANAS

## 45. Roadmap maestro
| Sprint | Periodo | Objetivo | Iniciativas | Entregables | Gate |
| --- | --- | --- | --- | --- | --- |
| Sprint 1 | Semanas 1-2 | ✅ **ENTREGADO (v1.1)** — Fuente única, migración remota, T&C y backend de pago | INI-01 | Modelo, RLS, storage, estados, backfill y auditoría | Migración reconciliada; pruebas RLS y estado de pago |
| Sprint 2 | Semanas 3-4 | ✅ **ENTREGADO (v1.1)** — Experiencia de pago, bloqueo y administración | INI-01/INI-02 | Rutas, ProtectedRoute, cola admin, emails y checklist | Pago rechazado/reintentado/aprobado; acceso directo bloqueado |
| Sprint 2.5 | Actual | **EN CURSO (v1.1)** — PayPhone: pago inicial online (hecho) + cobro recurrente tokenizado (bloqueado) + facturación SRI | INI-01/INI-05 | Botón por redirección + Confirm + webhook reconciliado (hecho); tokenización + recobro + dunning (pendiente); emisión SRI (pendiente) | Pago con tarjeta aprueba y desbloquea; recurrente requiere autorización de tokenización PayPhone (ver SL-PMO-002 §30.3) |
| Sprint 3 | Semanas 5-6 | Centro de Ayuda y producción de 12 videos | INI-03 | UI, datos, eventos, FAQs, guiones, grabaciones y carga | 12 videos reproducibles, FAQs y contacto contextual |
| Sprint 4 | Semanas 7-8 | Ticketing, SLA y gate de salida comercial | INI-04 | Tickets, canales, alertas, operación y ensayo piloto | Caso completo creado→cerrado; SLA y aprendizaje verificados |
| Sprint 5 | Semanas 9-10 | Facturación cliente y solicitudes | INI-05 | Resumen, consumo, estimado, historial, plan y cancelación | Cálculos coinciden con snapshots; RLS y solicitudes aprobadas |
| Sprint 6 | Semanas 11-12 | Customer health, renovación y control | INI-06/INI-07 mínimo | Health, triggers, renewals, revisión de valor y panel operativo | Cliente por renovar tiene owner, evidencia, review y decisión |
| Paralelo (v1.5) | Actual | **EN CURSO** — Módulo Ajustes: shell (Cuenta/Preferencias/Notificaciones) + sección Bot (settings editables, regeneración controlada, publicación/rollback del prompt) | INI-09 | Placeholders `Campañas`/`Integraciones` en sidebar; `/ajustes` funcional; ciclo published de `bre.prompt_versions` + query n8n | Editar un módulo crea versión candidate con diff de bloques; publicar/rollback auditados; objetivo inmutable (ver `docs/ajustes/`) |
| Futuro | Post-MVP | Campañas/Outbound e Integraciones de canales | INI-10/INI-11 | Según specs `docs/outbound/` y decisiones §24 de esa spec | Gate de entrada: decisiones pendientes resueltas y aprobación de Dirección |

## Sprint 1 - Semanas 1-2

**Objetivo:** Fuente única, migración remota, T&C y backend de pago  
**Iniciativas:** INI-01  
**Entregables:** Modelo, RLS, storage, estados, backfill y auditoría  
**Gate:** Migración reconciliada; pruebas RLS y estado de pago

### Control del sprint
| Dimensión | Control obligatorio |
| --- | --- |
| Entrada | Backlog refinado, dependencias satisfechas y owner asignado |
| Calidad | Typecheck, unit tests, build y pruebas específicas |
| Seguridad | RLS/roles/storage probados según riesgo |
| Operación | Procedimiento, owner, SLA y evidencia |
| Aceptación | Accountable aprueba contra criterios |
| Salida | Documento maestro actualizado y cambio comunicado |

## Sprint 2 - Semanas 3-4

**Objetivo:** Experiencia de pago, bloqueo y administración  
**Iniciativas:** INI-01/INI-02  
**Entregables:** Rutas, ProtectedRoute, cola admin, emails y checklist  
**Gate:** Pago rechazado/reintentado/aprobado; acceso directo bloqueado

### Control del sprint
| Dimensión | Control obligatorio |
| --- | --- |
| Entrada | Backlog refinado, dependencias satisfechas y owner asignado |
| Calidad | Typecheck, unit tests, build y pruebas específicas |
| Seguridad | RLS/roles/storage probados según riesgo |
| Operación | Procedimiento, owner, SLA y evidencia |
| Aceptación | Accountable aprueba contra criterios |
| Salida | Documento maestro actualizado y cambio comunicado |

## Sprint 3 - Semanas 5-6

**Objetivo:** Centro de Ayuda y producción de 12 videos  
**Iniciativas:** INI-03  
**Entregables:** UI, datos, eventos, FAQs, guiones, grabaciones y carga  
**Gate:** 12 videos reproducibles, FAQs y contacto contextual

### Control del sprint
| Dimensión | Control obligatorio |
| --- | --- |
| Entrada | Backlog refinado, dependencias satisfechas y owner asignado |
| Calidad | Typecheck, unit tests, build y pruebas específicas |
| Seguridad | RLS/roles/storage probados según riesgo |
| Operación | Procedimiento, owner, SLA y evidencia |
| Aceptación | Accountable aprueba contra criterios |
| Salida | Documento maestro actualizado y cambio comunicado |

## Sprint 4 - Semanas 7-8

**Objetivo:** Ticketing, SLA y gate de salida comercial  
**Iniciativas:** INI-04  
**Entregables:** Tickets, canales, alertas, operación y ensayo piloto  
**Gate:** Caso completo creado→cerrado; SLA y aprendizaje verificados

### Control del sprint
| Dimensión | Control obligatorio |
| --- | --- |
| Entrada | Backlog refinado, dependencias satisfechas y owner asignado |
| Calidad | Typecheck, unit tests, build y pruebas específicas |
| Seguridad | RLS/roles/storage probados según riesgo |
| Operación | Procedimiento, owner, SLA y evidencia |
| Aceptación | Accountable aprueba contra criterios |
| Salida | Documento maestro actualizado y cambio comunicado |

## Sprint 5 - Semanas 9-10

**Objetivo:** Facturación cliente y solicitudes  
**Iniciativas:** INI-05  
**Entregables:** Resumen, consumo, estimado, historial, plan y cancelación  
**Gate:** Cálculos coinciden con snapshots; RLS y solicitudes aprobadas

### Control del sprint
| Dimensión | Control obligatorio |
| --- | --- |
| Entrada | Backlog refinado, dependencias satisfechas y owner asignado |
| Calidad | Typecheck, unit tests, build y pruebas específicas |
| Seguridad | RLS/roles/storage probados según riesgo |
| Operación | Procedimiento, owner, SLA y evidencia |
| Aceptación | Accountable aprueba contra criterios |
| Salida | Documento maestro actualizado y cambio comunicado |

## Sprint 6 - Semanas 11-12

**Objetivo:** Customer health, renovación y control  
**Iniciativas:** INI-06/INI-07 mínimo  
**Entregables:** Health, triggers, renewals, revisión de valor y panel operativo  
**Gate:** Cliente por renovar tiene owner, evidencia, review y decisión

### Control del sprint
| Dimensión | Control obligatorio |
| --- | --- |
| Entrada | Backlog refinado, dependencias satisfechas y owner asignado |
| Calidad | Typecheck, unit tests, build y pruebas específicas |
| Seguridad | RLS/roles/storage probados según riesgo |
| Operación | Procedimiento, owner, SLA y evidencia |
| Aceptación | Accountable aprueba contra criterios |
| Salida | Documento maestro actualizado y cambio comunicado |

## 51. Capacidad y regla de WIP

El roadmap asume un desarrollador apoyado por Codex. Solo una iniciativa técnica principal puede estar en ejecución por vez. Contenido y preparación operativa pueden avanzar en paralelo si tienen un responsable distinto. Toda urgencia que ingrese debe desplazar explícitamente alcance; no se acumula trabajo invisible.

\pagebreak

# PARTE IX - GOBIERNO, RIESGOS, CALIDAD Y MÉTRICAS

## 52. Registro RAID
| ID | Tipo | Descripción | Probabilidad/estado | Impacto | Owner | Respuesta | Trigger/fecha |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | Riesgo | Activar clientes sin pago real | Alta | Crítico | FIN | Gate backend + admin approval + auditoría | Intento de crear proyecto sin approved |
| R-02 | Riesgo | Migración productiva no versionada | Alta | Crítico | TECH | Recuperar 20260708185417 antes de nuevas migraciones | migration list divergente |
| R-03 | Riesgo | Fuga multi-tenant en tablas nuevas | Media | Crítico | TECH | RLS + dos organizaciones + advisor | lectura cruzada no vacía |
| R-04 | Riesgo | Soporte consume margen | Alta | Alto | FIN/SUP | Medir horas, tickets y autoservicio | tickets/cliente supera umbral |
| R-05 | Riesgo | Centro de Ayuda sin contenido | Alta | Alto | PO | Producción de contenido dentro del sprint | UI lista y videos faltantes |
| R-06 | Riesgo | Cobro inesperado por diferencia SQL | Media | Crítico | FIN/PO | Explicar ledger monotónico y trazabilidad | reclamo o diferencia de contadores |
| R-07 | Riesgo | Precios inconsistentes entre documentos | Alta | Alto | FIN/PO | Catálogo productivo como fuente única | precio hardcodeado |
| R-08 | Riesgo | Doble aprobación o período duplicado | Media | Alto | TECH | Idempotencia y constraint | dos eventos approval |
| R-09 | Riesgo | Archivos financieros expuestos | Baja | Crítico | TECH | Bucket privado y signed URLs | URL pública accesible |
| R-10 | Riesgo | Health score subjetivo | Alta | Medio | AM/PO | Reglas visibles y override auditado | estado sin evidencia |
| R-11 | Riesgo | Métricas financieras con falsa precisión | Alta | Alto | FIN | Distinguir estimado, medido y contable | costo sin fuente |
| R-12 | Riesgo | Documentación vuelve a divergir | Alta | Alto | PO | Control de cambios y revisión mensual | cambio sin actualización |
| A-01 | Supuesto | Un desarrollador apoyado por Codex | — | Alto | DIR/PO | Limitar WIP y ejecutar secuencialmente | capacidad cambia |
| A-02 | Supuesto | Transferencia bancaria es el único método MVP | — | Medio | FIN | No diseñar pasarela todavía | decisión comercial cambia |
| A-03 | Supuesto | Primeros 20 clientes usan grupos individuales | — | Medio | SUP/AM | Revisar al alcanzar 15 clientes | volumen supera capacidad |
| A-04 | Supuesto | OpenAI sigue siendo pagado por cada organización | — | Alto | DIR/PO | Mantener flujo vigente | modelo comercial cambia |
| I-01 | Incidencia | Producción tiene una migración remota adicional | Confirmada | Crítico | TECH | Recuperar y documentar | antes de Sprint 1 |
| I-02 | Incidencia | No hay videos ni FAQs producidos | Confirmada | Alto | PO | Asignar producción de contenido | Sprint 3 |
| D-01 | Dependencia | Facturación cliente depende de modelo existente | Confirmada | Alto | TECH/FIN | Extender, no reemplazar | Sprint 5 |
| D-02 | Dependencia | Renovación depende de ayuda, soporte y facturación | Confirmada | Alto | AM/PO | No adelantar INI-06 | Sprint 6 |
| D-03 | Dependencia | Chatbot depende de base madura y tickets | Confirmada | Medio | PO/SUP | Diferir INI-08 | Post-MVP |

## 53. Cadencia de gobierno
| Cadencia | Participantes | Contenido | Salida |
| --- | --- | --- | --- |
| Diaria | OPS/SUP/FIN/IMP | Pagos, activaciones, P0/P1, bloqueos | Acciones con owner y fecha |
| Semanal producto | PO/TECH/OPS/SUP | Roadmap, bugs, contenido, riesgos | Backlog y decisiones |
| Semanal financiera | FIN/DIR/AM | Cobros, uso, soporte y margen | Acciones por organización |
| Quincenal | Equipo completo | Demo y aceptación de sprint | Gate aprobado o plan correctivo |
| Mensual | DIR/FIN/PO | MRR, churn, pricing, cartera y riesgos | Decisiones estratégicas |

## 54. Estrategia de calidad
- Pruebas unitarias de reglas y estados.
- Pruebas de integración de Edge Functions y adaptadores.
- Pruebas RLS con dos organizaciones y acceso cruzado.
- Pruebas de archivos privados y URLs firmadas.
- Pruebas de acceso directo por URL y rol.
- Pruebas de idempotencia y concurrencia.
- Pruebas de cálculos TS/SQL equivalentes.
- Ensayo operativo con la cuenta piloto.
- Registro de no conformidad, causa, corrección y prevención.

## 55. Gate de release
- Criterios de aceptación satisfechos.
- Sin defectos críticos abiertos.
- RLS y permisos validados.
- `npm run check` exitoso.
- Migración versionada y reversible o con contingencia.
- Operación y soporte informados.
- Telemetría disponible.
- Documentación actualizada.
- Aprobación registrada.

## 56. Catálogo de KPI
| KPI | Fórmula | Frecuencia | Owner | Meta/lectura | Fuente |
| --- | --- | --- | --- | --- | --- |
| Registro→pago | pagos enviados / registros verificados | Semanal | FIN/PO | >80% objetivo inicial | organization_initial_payments |
| Tiempo aprobación inicial | approved_at - submitted_at | Diario | FIN/OPS | <24h hábiles | payment_reviews |
| Rechazo de pago | rechazados / enviados | Semanal | FIN | Tendencia decreciente | payment_reviews |
| Pago→alta | activated_at - payment_approved_at | Semanal | OPS | Definir baseline | implementation checklist |
| Checklist alta | altas con checklist / altas | Semanal | OPS | 100% | implementation records |
| Primer login | usuarios con login <48h / activados | Semanal | AM | >80% | auth/product events |
| Centro de Ayuda | organizaciones que visitan / activas | Semanal | PO | >70% semana 1 | help_center_events |
| Videos iniciales | usuarios que abren ruta inicial / activados | Semanal | PO | >60% | help_center_events |
| Autoservicio | dudas resueltas sin ticket / dudas | Mensual | SUP | 40-60% | help + support |
| Tickets/organización | tickets / organizaciones activas | Semanal | SUP | Baseline y tendencia | support_tickets |
| Primera respuesta | first_response_at - created_at | Diario | SUP | Según prioridad | support_tickets |
| Resolución | resolved_at - created_at | Semanal | SUP | Según prioridad | support_tickets |
| SLA cumplido | tickets dentro SLA / resueltos | Semanal | OPS | >90% inicial | support_tickets |
| Reincidencia | tickets repetidos / total | Mensual | PO/SUP | Decreciente | support_tickets |
| SQL usado | ledger de primeros sqlTag por período | Diario | FIN | Trazable | billing_qualified_leads |
| WhatsApp usado | mensajes outgoing no privados por período | Diario | FIN | Trazable | cw.messages |
| Cobro estimado | base + extras SQL + extras WPP | Diario | FIN | Coincide con pricing.ts | billing service |
| Reclamos de cobro | tickets facturación / organizaciones | Mensual | FIN/SUP | <10% | support_tickets |
| Review antes día 25 | reviews completadas / renovaciones | Mensual | AM | >90% | value_reviews |
| Renovación segundo mes | renovados / elegibles | Mensual | AM/FIN | 70-85% inicial | subscriptions |
| At-risk anticipado | cancelaciones detectadas antes / cancelaciones | Mensual | AM | >80% | customer_health |
| MRR | suma mensual de suscripciones activas | Mensual | FIN | Consistente | subscriptions/plans |
| Margen contribución | revenue - variable - soporte - operación directa | Mensual | FIN | Positivo por plan | cost entries |
| Cumplimiento roadmap | entregables aceptados / comprometidos | Quincenal | PO | >85% | backlog/evidencias |

## 57. Gestión de cambios

Toda solicitud debe registrar solicitante, problema, valor esperado, urgencia, requisitos afectados, impacto en seguridad/datos/costos, estimación, decisión y versión documental. Dirección aprueba cambios de modelo comercial; Producto aprueba alcance funcional; Tecnología aprueba viabilidad y seguridad; Finanzas aprueba impacto de cobro.

\pagebreak

# PARTE X - TRABAJO POSTERIOR AL MVP

## 58. Backlog posterior
| Orden | Capacidad | Condición de entrada | Razón de diferimiento |
| --- | --- | --- | --- |
| 1 | Costos y rentabilidad avanzada | Datos reales de soporte y consumo | Evitar falsa precisión |
| 2 | SaaS metrics históricas | Dos o más períodos cerrados | Hoy no hay historia suficiente |
| 3 | Cobranza automática | Política de gracia y proveedor seleccionados | No bloquea MVP manual |
| 4 | WhatsApp general | Volumen/20 clientes y ticketing estable | Primero aprender con high-touch |
| 5 | Chatbot | Base de conocimiento y corpus de tickets | Evitar respuestas inventadas |
| 6 | Búsqueda semántica | Contenido estable | No necesaria para biblioteca inicial |
| 7 | Staging/observabilidad avanzada | Presupuesto y carga real | Validar costo-beneficio |

## 59. Criterios de reevaluación
- 15 clientes activos o aproximación al umbral de 20.
- Más de 40 horas mensuales de soporte.
- Dos períodos de billing cerrados.
- Margen negativo en un plan.
- Reincidencia de dudas mayor al objetivo.
- Incidente crítico o cambio regulatorio.

<!-- LANDSCAPE -->

# ANEXOS

## Anexo A - Catálogo maestro de requisitos

| ID | Requisito normalizado | Fuente exacta | Proceso | Tipo | Estado | Evidencia | Brecha | Prioridad | Sprint | RACI | Aceptación | DoD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REQ-DOC-001 | Controlar versión, propietario, aprobación, distribución y vigencia del documento maestro. | DOC-01 §P26 | P26 | Gobierno | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Crear y gobernar información documentada. | P1 | Sprint 1 | DIR/PO | Existe evidencia fechada, responsable y resultado verificable para: Controlar versión, propietario, aprobación, distribución y vigencia del documento maestro. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P26 y aprobado por PO. |
| REQ-DOC-002 | Mantener una matriz fuente→requisito→evidencia→iniciativa→prueba. | DOC-01 §P26; DOC-09 §11 | P26 | Gobierno | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Crear y gobernar información documentada. | P1 | Sprint 1 | PO/TECH | Existe evidencia fechada, responsable y resultado verificable para: Mantener una matriz fuente→requisito→evidencia→iniciativa→prueba. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P26; DOC-09 §11 y aprobado por TECH. |
| REQ-DOC-003 | Registrar contradicciones y decisiones con responsable y fecha. | DOC-01 §P26 | P26 | Gobierno | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Crear y gobernar información documentada. | P1 | Continuo | PO/DIR | Existe evidencia fechada, responsable y resultado verificable para: Registrar contradicciones y decisiones con responsable y fecha. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P26 y aprobado por DIR. |
| REQ-DOC-004 | Revisar el plan mensualmente y ante cambios materiales. | DOC-01 §3.4/P24/P26 | P24/P26 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Crear y gobernar información documentada. | P2 | Mensual | DIR/OPS | Existe evidencia fechada, responsable y resultado verificable para: Revisar el plan mensualmente y ante cambios materiales. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §3.4/P24/P26 y aprobado por OPS. |
| REQ-PAY-001 | Crear cuenta sin habilitar operación ni proyecto. | DOC-01 §P01; DOC-05 §Journey; DOC-12 §5 | P01 | Negocio | Contradicho por status active actual | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear cuenta sin habilitar operación ni proyecto. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P01; DOC-05 §Journey; DOC-12 §5 y aprobado por OPS. |
| REQ-PAY-002 | Mostrar y registrar aceptación expresa de T&C versionados. | DOC-01 §P02 | P02 | Legal/seguridad | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | DIR/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar y registrar aceptación expresa de T&C versionados. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P02 y aprobado por TECH. |
| REQ-PAY-003 | Usar transferencia bancaria como único método activo del MVP. | DOC-01 §P03; DOC-05 §Método; DOC-12 §5 | P03 | Funcional | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | FIN/PO | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Usar transferencia bancaria como único método activo del MVP. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P03; DOC-05 §Método; DOC-12 §5 y aprobado por PO. |
| REQ-PAY-004 | Mostrar pago online deshabilitado como próximamente. | DOC-05 §Método; DOC-12 §2/§7 | P03 | UX | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P2 | Sprint 2 | PO/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar pago online deshabilitado como próximamente. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-05 §Método; DOC-12 §2/§7 y aprobado por TECH. |
| REQ-PAY-005 | Permitir entre uno y tres comprobantes PNG/JPG/PDF de máximo 5 MB. | DOC-01 §P03; DOC-12 §7/§12 | P03 | Funcional/seguridad | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Permitir entre uno y tres comprobantes PNG/JPG/PDF de máximo 5 MB. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P03; DOC-12 §7/§12 y aprobado por TECH. |
| REQ-PAY-006 | Guardar comprobantes en almacenamiento privado con acceso restringido. | DOC-01 §P03; DOC-12 §12 | P03 | Seguridad | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Guardar comprobantes en almacenamiento privado con acceso restringido. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P03; DOC-12 §12 y aprobado por TECH. |
| REQ-PAY-007 | Crear cola interna de pagos pendientes y revisión menor a 24 horas hábiles. | DOC-01 §P04; DOC-05 §Métricas; DOC-12 §10 | P04 | Operativo | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 2 | OPS/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear cola interna de pagos pendientes y revisión menor a 24 horas hábiles. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P04; DOC-05 §Métricas; DOC-12 §10 y aprobado por FIN. |
| REQ-PAY-008 | Permitir aprobar, rechazar o solicitar información adicional. | DOC-01 §P04; DOC-12 §10 | P04 | Funcional | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 2 | FIN/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Permitir aprobar, rechazar o solicitar información adicional. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P04; DOC-12 §10 y aprobado por OPS. |
| REQ-PAY-009 | Mostrar estado y motivo visible al cliente durante revisión y rechazo. | DOC-05 §Puntos; DOC-12 §7/§8 | P04 | UX | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 2 | PO/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar estado y motivo visible al cliente durante revisión y rechazo. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-05 §Puntos; DOC-12 §7/§8 y aprobado por TECH. |
| REQ-PAY-010 | Bloquear backend y frontend mientras el pago no esté aprobado. | DOC-01 §P04; DOC-12 §9 | P04 | Seguridad | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 2 | TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Bloquear backend y frontend mientras el pago no esté aprobado. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P04; DOC-12 §9 y aprobado por TECH. |
| REQ-PAY-011 | Iniciar período de suscripción al aprobar, no al registrarse. | DOC-01 §P04/P16; decisión de arquitectura | P04/P16 | Negocio/datos | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | FIN/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Iniciar período de suscripción al aprobar, no al registrarse. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P04/P16; decisión de arquitectura y aprobado por TECH. |
| REQ-PAY-012 | Auditar cargas, aprobaciones, rechazos y correcciones. | DOC-01 §P04/P26; DOC-12 §12/§13 | P04/P26 | Auditoría | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P0 | Sprint 1 | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Auditar cargas, aprobaciones, rechazos y correcciones. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P04/P26; DOC-12 §12/§13 y aprobado por OPS. |
| REQ-PAY-013 | Notificar comprobante recibido, aprobación y rechazo. | DOC-12 §13 | P03/P04 | Notificación | No implementado | No se encontraron tablas/rutas de payment proofs ni gate por pago en producción. | Diseñar datos, seguridad, backend, UI, administración y transición. | P1 | Sprint 2 | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Notificar comprobante recibido, aprobación y rechazo. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-12 §13 y aprobado por OPS. |
| REQ-ONB-001 | Crear proyecto únicamente después del gate de pago. | DOC-05 §Journey; DOC-12 §5/§9 | P04/P05 | Negocio | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P0 | Sprint 2 | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear proyecto únicamente después del gate de pago. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-05 §Journey; DOC-12 §5/§9 y aprobado por OPS. |
| REQ-ONB-002 | Asignar owner interno a toda organización en onboarding. | DOC-01 §P01/P05 | P01/P05 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P1 | Sprint 2 | OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Asignar owner interno a toda organización en onboarding. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P01/P05 y aprobado por OPS. |
| REQ-ONB-003 | Mantener checklist de cuenta lista antes del alta. | DOC-01 §P05; DOC-02 §6 | P05 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P1 | Sprint 2 | IMP/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mantener checklist de cuenta lista antes del alta. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P05; DOC-02 §6 y aprobado por OPS. |
| REQ-ONB-004 | Configurar y validar embudo, SQL y contexto comercial. | DOC-01 §P07; DOC-02 §6 | P07 | Funcional/operativo | Parcialmente implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P1 | Sprint 2 | IMP/PO | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Configurar y validar embudo, SQL y contexto comercial. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P07; DOC-02 §6 y aprobado por PO. |
| REQ-ONB-005 | Conectar Meta/OpenAI por cliente y Chatwoot desde Simplia. | DOC-01 §P06; estado actual repo | P06 | Integración | Implementado | OnboardingBreRoute, organization-integrations-api, portal /admin y migraciones BRE/tenancy. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Conectar Meta/OpenAI por cliente y Chatwoot desde Simplia. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P06; estado actual repo y aprobado por OPS. |
| REQ-ONB-006 | Probar recepción de mensajes, webhooks y aislamiento antes de activar. | DOC-01 §P06 | P06 | Calidad | Parcial | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P0 | Sprint 2 | TECH/IMP | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Probar recepción de mensajes, webhooks y aislamiento antes de activar. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P06 y aprobado por IMP. |
| REQ-ONB-007 | Validar filtros, fechas, reportes y exportaciones. | DOC-01 §P05/P08; DOC-02 §6 | P05/P08 | Calidad | Parcial | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | Sprint 2 | Sprint 2 | IMP/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Validar filtros, fechas, reportes y exportaciones. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P05/P08; DOC-02 §6 y aprobado por OPS. |
| REQ-ONB-008 | Realizar alta guiada de 45-60 minutos o grabación equivalente. | DOC-01 §P08; DOC-02 §7 | P08 | Operativo | No sistematizado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P1 | Sprint 3 | AM/IMP | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Realizar alta guiada de 45-60 minutos o grabación equivalente. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P08; DOC-02 §7 y aprobado por IMP. |
| REQ-ONB-009 | Registrar acuerdos, dudas y próximos pasos del alta. | DOC-01 §P08 | P08 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P1 | Sprint 3 | AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Registrar acuerdos, dudas y próximos pasos del alta. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P08 y aprobado por AM. |
| REQ-ONB-010 | Medir primer login y adopción en los primeros siete días. | DOC-01 §P09; DOC-02 §15 | P09 | Métrica | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P1 | Sprint 6 | TECH/AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Medir primer login y adopción en los primeros siete días. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P09; DOC-02 §15 y aprobado por AM. |
| REQ-ONB-011 | Alertar si el cliente no entra o no ve datos. | DOC-01 §P09; DOC-06 §8 | P09/P20 | Alerta | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Cerrar checklist, owner, evidencia, capacitación y telemetría. | P2 | Sprint 6 | AM/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Alertar si el cliente no entra o no ve datos. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P09; DOC-06 §8 y aprobado por OPS. |
| REQ-ONB-012 | Mantener Chatwoot invisible para el negocio y activarlo desde /admin. | Estado vigente PROJECT_STATUS; código actual | P06 | Seguridad/UX | Implementado | OnboardingBreRoute, organization-integrations-api, portal /admin y migraciones BRE/tenancy. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mantener Chatwoot invisible para el negocio y activarlo desde /admin. | Implementado o formalizado, probado cuando aplique, documentado, trazado a Estado vigente PROJECT_STATUS; código actual y aprobado por OPS. |
| REQ-HLP-001 | Publicar Centro de Ayuda dentro del dashboard. | DOC-01 §P11; DOC-08 §4; DOC-11 §9 | P11 | Funcional | Implementado; contenido apagado | `/ayuda`, `CustomerAppShell`, `HelpCenterPage`, producción y paquete `docs/help-center/`. | Aprobar y publicar contenido mínimo; activar interruptor. | P1 | Contenido | PO/TECH | Usuario autorizado abre `/ayuda`; la ruta está desplegada y el contenido final queda protegido por estado. | Validar publicación controlada y aprobación de Dirección. |
| REQ-HLP-002 | Mostrar sección Empieza aquí con ruta recomendada. | DOC-08 §4.1; DOC-11 §5.1 | P11 | UX | Implementado; sin videos publicados | Categoría `start`, `is_start_here`, orden, filtro y mockup productivo. | Publicar los videos aprobados de la ruta inicial. | P1 | Contenido | PO | Usuarios permitidos ven la ruta inicial cuando existan filas `published`. | Probar con contenido real por rol. |
| REQ-HLP-003 | Producir y publicar los 12 videos canónicos. | DOC-08 §7; DOC-11 §6 | P11/P12 | Contenido | Guiones listos; videos no producidos | Plan v2.0 con 20 guiones y propuesta de 12 de lanzamiento; 20 registros `draft`. | Ajuste comercial, aprobación, grabación, Loom, QA y publicación. | P1 | Próximo hito | PO/IMP | Al menos 12 Loom aprobados, reproducibles y `published`. | Aprobación de Dirección y evidencia de QA. |
| REQ-HLP-004 | Agrupar tutoriales por módulo y perfil. | DOC-02 §9; DOC-08 §6/§8; DOC-11 §5 | P11 | UX | Implementado | Categorías, `audience_roles`, filtros backend y UI administrable. | Probar roles con contenido real. | P1 | Lanzamiento | PO/TECH | Cada rol recibe únicamente sus tutoriales publicados. | QA por rol. |
| REQ-HLP-005 | Publicar FAQs por categorías con vínculo a videos. | DOC-08 §9; DOC-11 §7 | P11/P12 | Contenido | Infraestructura implementada; publicación pendiente | 17 FAQs `draft`, 24 candidatas del plan, `related_video_id` y acordeones. | Depurar, aprobar, vincular y publicar. | P1 | Próximo hito | SUP/PO | FAQs aprobadas aparecen por categoría y rol. | Revisión editorial y QA. |
| REQ-HLP-006 | Permitir actualización sin despliegue de frontend. | DOC-08 §14; DOC-11 §9/§10 | P12 | Mantenibilidad | Implementado | `/admin` > Soporte > Contenido, `support-api` y tablas administrables. | Definir gobierno y responsables de cambios. | P2 | Operación | TECH/PO | Platform admin modifica contenido y el cliente lo recibe por API. | Mantener regresión. |
| REQ-HLP-007 | Abrir WhatsApp con empresa, módulo, problema y urgencia prellenados. | DOC-08 §4.4; DOC-11 §8.3 | P11/P13 | Integración | Sustituido por decisión v1.4 | Formulario email-only crea ticket SUP y notifica por Resend; WhatsApp archivado. | No implementar mientras no exista nueva decisión de canal. | P3 | Futuro | DIR/SUP | El cliente registra soporte sin exponer canal interno. | Decisión de Dirección si se reactiva WhatsApp. |
| REQ-HLP-008 | Registrar vistas, videos, FAQs y contacto a soporte. | DOC-08 §11; DOC-11 §11 | P11/P12 | Métrica | Implementado | `help_center_events`, eventos permitidos y metadata saneada. | Validar métricas con tráfico real. | P2 | Post-lanzamiento | TECH/PO | Los cinco eventos se registran sin descripción libre. | Monitoreo tras activación. |
| REQ-HLP-009 | Revisar semanalmente dudas repetidas y actualizar contenido. | DOC-01 §P12; DOC-08 §4.5 | P12 | Operativo | Procedimiento definido; sin cadencia demostrada | Runbook `OPERACION_APROBACION_PUBLICACION_CONTENIDO.md`. | Asignar responsable y ejecutar revisión semanal. | P1 | Continuo | SUP/PO | Existe evidencia semanal y cambios trazables. | Primera revisión después del lanzamiento. |
| REQ-HLP-010 | Convertir una duda repetida tres veces en candidata a FAQ/video. | DOC-01 §P12; DOC-08 §4.5; DOC-13 §10 | P12/P15 | Regla | Parcialmente implementado | Cierre permite marcar FAQ/video/bug/mejora; runbook define umbral de tres. | Medir repetición y aplicar la regla operativamente. | P1 | Continuo | SUP/PO | Tickets repetidos generan candidato documentado. | Evidencia de operación. |
| REQ-SUP-001 | Crear grupo individual para cada uno de los primeros 20 clientes. | DOC-01 §P13; DOC-07 §6; DOC-13 §5 | P13 | Operativo | Sustituido por decisión v1.4 | Soporte email-only, canal global administrable y ticket por organización; WhatsApp archivado. | Mantener fuera de alcance salvo decisión posterior. | P3 | Futuro | DIR/SUP | No se crean grupos ni se exponen enlaces al cliente. | Revisión de canal cuando exista volumen. |
| REQ-SUP-002 | No crear grupo compartido entre clientes. | DOC-01 §P13/P27; DOC-07 §15; DOC-13 §11 | P13/P27 | Privacidad | Cumplido por sustitución de canal | No existe grupo activo; tickets quedan aislados por `organization_id`. | Mantener aislamiento. | P0 | Mantener | SUP/OPS | Ningún cliente accede a casos o datos de otro. | Regresión de seguridad. |
| REQ-SUP-003 | Registrar como ticket todo bug, datos, pago, plan, cancelación o seguimiento. | DOC-01 §P14; DOC-07 §7; DOC-13 §8 | P14 | Operativo | Implementado | Formulario cliente, creación interna, categorías canónicas y `support_tickets`. | Afinar catálogo cliente según uso real. | P1 | Operación | SUP | Cada solicitud que requiere seguimiento tiene código SUP. | Monitorear adopción. |
| REQ-SUP-004 | Asignar número, organización, módulo, categoría, prioridad, estado y responsable. | DOC-07 §13; DOC-13 §6 | P14 | Datos | Implementado | Esquema, secuencia `SUP-000001`, API y editor administrativo. | Mantener. | P1 | Mantener | TECH/SUP | Ticket persiste todos los campos canónicos. | Regresión. |
| REQ-SUP-005 | Usar estados Nuevo, En revisión, Esperando cliente, Escalado, Resuelto y Cerrado. | DOC-01 §P15; DOC-07 §10; DOC-13 §7.2 | P14/P15 | Regla | Implementado | Estados canónicos en DB, dominio, API y `/admin`. | Mantener. | P1 | Mantener | SUP/OPS | Solo se aceptan estados válidos y el historial registra cambios. | Regresión. |
| REQ-SUP-006 | Aplicar prioridades P0-P3 y SLA canónico. | DOC-01 §3.3/P14; DOC-07 §8; DOC-09 §6.2; DOC-13 §7.3 | P14/P22 | SLA | Implementado | P0-P3, cálculo laboral L-V 09:00-18:00 `America/Guayaquil` y fechas objetivo. | Validar con casos reales. | P1 | Operación | SUP/OPS | Prioridad genera fechas de respuesta y resolución. | Prueba controlada. |
| REQ-SUP-007 | Alertar tickets P0/P1 sin owner o próximos a vencer. | DOC-01 §P14/P22; DOC-09 §6.4 | P14/P22 | Alerta | Parcial | Resumen muestra críticos y vencidos; no hay notificación automática ni alerta específica de sin owner. | Añadir indicador/alerta de sin asignar y próximos a vencer. | P1 | Mejora | TECH/OPS | Admin identifica P0/P1 sin owner y vencimiento antes del SLA. | Implementación y QA. |
| REQ-SUP-008 | Registrar primera respuesta, resolución y cierre. | DOC-07 §13; DOC-09 §6.3 | P14/P15 | Métrica | Implementado | Campos temporales, editor, historial y métricas de tiempos. | Validar operación real. | P1 | Operación | SUP | Se conservan fechas y tiempos calculables. | Prueba controlada. |
| REQ-SUP-009 | No cerrar sin resolución o motivo documentado. | DOC-01 §P15; DOC-07 §10 | P15 | Control | Parcial | La UI exige nota de resolución; backend aún puede recibir una mutación directa sin nota. | Añadir validación equivalente en `support-api`. | P1 | Próximo ajuste | TECH/SUP | API rechaza `resolved/closed` sin nota de resolución. | Test de backend y despliegue. |
| REQ-SUP-010 | Marcar cada cierre como FAQ, video, bug, UX o no aplica. | DOC-01 §P15; DOC-07 §10/§11; DOC-13 §10 | P15 | Mejora | Implementado | Flags FAQ, video, bug y mejora en DB/API/UI. | Definir revisión periódica. | P1 | Operación | SUP/PO | Clasificación queda persistida y revisable. | Evidencia de uso. |
| REQ-SUP-011 | Medir tickets por organización, módulo y categoría. | DOC-07 §17; DOC-09 §6.1; DOC-13 §13 | P22 | Métrica | Parcial | Workspace carga tickets y métricas globales; falta tablero agregado por dimensión. | Añadir agregaciones y visualización por organización/módulo/categoría. | P2 | Mejora | OPS/SUP | Reporte segmentado disponible. | Implementación y datos reales. |
| REQ-SUP-012 | Diferir WhatsApp general/chatbot hasta superar umbral de madurez. | DOC-01 §P27; DOC-07 §15/§16; DOC-13 §11/§12 | P27 | Roadmap | Cumplido / diferido | WhatsApp archivado; soporte vigente por correo y ticketing. | Reevaluar con volumen y base de conocimiento. | P3 | Post-MVP | DIR/PO | No se activa un canal adicional sin decisión y capacidad operativa. | Aprobación futura. |
| REQ-BIL-001 | Mostrar plan, precio, estado y próxima renovación. | DOC-04 §6.2/§6.3; DOC-10 §6.2 | P16 | Funcional | Backend existente; UI ausente | BillingClient, pricing.ts, organization_subscriptions, billing_qualified_leads y organization_billing_periods. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | TECH/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar plan, precio, estado y próxima renovación. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.2/§6.3; DOC-10 §6.2 y aprobado por FIN. |
| REQ-BIL-002 | Mostrar ciclo vigente y diferenciar corte de pago. | DOC-04 §6.3; DOC-10 §6.2 | P16 | UX | Parcial en datos | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | PO/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar ciclo vigente y diferenciar corte de pago. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.3; DOC-10 §6.2 y aprobado por TECH. |
| REQ-BIL-003 | Mostrar SQLs incluidos, usados, restantes y extra. | DOC-04 §6.4; DOC-10 §6.3 | P17 | Funcional | Backend existente | BillingClient, pricing.ts, organization_subscriptions, billing_qualified_leads y organization_billing_periods. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | TECH/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar SQLs incluidos, usados, restantes y extra. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.4; DOC-10 §6.3 y aprobado por FIN. |
| REQ-BIL-004 | Mostrar mensajes WhatsApp incluidos, usados y extra. | Pricing Opción B; esquema productivo | P17 | Funcional | Backend/admin existente | BillingClient, pricing.ts, organization_subscriptions, billing_qualified_leads y organization_billing_periods. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | TECH/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar mensajes WhatsApp incluidos, usados y extra. | Implementado o formalizado, probado cuando aplique, documentado, trazado a Pricing Opción B; esquema productivo y aprobado por FIN. |
| REQ-BIL-005 | Mostrar barra y estados normal/atención/crítico/excedido. | DOC-04 §8; DOC-10 §6.4 | P17 | UX | No implementado cliente | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P2 | Sprint 5 | PO/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar barra y estados normal/atención/crítico/excedido. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §8; DOC-10 §6.4 y aprobado por TECH. |
| REQ-BIL-006 | Calcular base, extras SQL, extras WhatsApp y total estimado. | DOC-04 §6.5; DOC-10 §6.5; modelo actual pricing.ts | P17 | Cálculo | Implementado backend; UI ausente | BillingClient, pricing.ts, organization_subscriptions, billing_qualified_leads y organization_billing_periods. | Mantener, documentar y cubrir con regresión. | P1 | Sprint 5 | TECH/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Calcular base, extras SQL, extras WhatsApp y total estimado. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.5; DOC-10 §6.5; modelo actual pricing.ts y aprobado por FIN. |
| REQ-BIL-007 | Mostrar disclaimer de estimación hasta cierre. | DOC-04 §6.5; DOC-10 §6.5 | P17 | UX/legal | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | PO/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar disclaimer de estimación hasta cierre. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.5; DOC-10 §6.5 y aprobado por FIN. |
| REQ-BIL-008 | Conservar snapshot inmutable por período. | DOC-04 §6.5/§6.7; esquema organization_billing_periods | P16/P17 | Datos | Implementado | BillingClient, pricing.ts, organization_subscriptions, billing_qualified_leads y organization_billing_periods. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Conservar snapshot inmutable por período. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.5/§6.7; esquema organization_billing_periods y aprobado por FIN. |
| REQ-BIL-009 | Crear historial con monto, estado y documento. | DOC-04 §6.7; DOC-10 §6.7/§10.4 | P16 | Funcional | Snapshot sin payment record | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | TECH/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear historial con monto, estado y documento. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.7; DOC-10 §6.7/§10.4 y aprobado por FIN. |
| REQ-BIL-010 | Permitir solicitud de upgrade/downgrade sin cambio automático. | DOC-04 §6.6; DOC-10 §6.6/§8.2 | P18 | Funcional | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | AM/FIN/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Permitir solicitud de upgrade/downgrade sin cambio automático. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.6; DOC-10 §6.6/§8.2 y aprobado por TECH. |
| REQ-BIL-011 | Aplicar downgrade al siguiente ciclo por defecto. | DOC-04 §6.6; DOC-10 §8.2 | P18 | Regla | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | FIN/AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Aplicar downgrade al siguiente ciclo por defecto. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.6; DOC-10 §8.2 y aprobado por AM. |
| REQ-BIL-012 | Permitir cancelación con motivo y fecha efectiva. | DOC-04 §6.8; DOC-10 §6.8/§8.3 | P19 | Funcional | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P1 | Sprint 5 | AM/FIN/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Permitir cancelación con motivo y fecha efectiva. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-04 §6.8; DOC-10 §6.8/§8.3 y aprobado por TECH. |
| REQ-BIL-013 | Alertar consumo al 70%, 90% y 100%. | DOC-01 §P17; DOC-04 §8; DOC-10 §13/§14 | P17 | Alerta | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Completar experiencia cliente, records y solicitudes. | P2 | Sprint 5 | TECH/AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Alertar consumo al 70%, 90% y 100%. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P17; DOC-04 §8; DOC-10 §13/§14 y aprobado por AM. |
| REQ-BIL-014 | Restringir edición de precios, consumos y pagos a roles autorizados. | DOC-10 §15 | P16/P26 | Seguridad | RLS parcial existente | BillingClient, pricing.ts, organization_subscriptions, billing_qualified_leads y organization_billing_periods. | Completar experiencia cliente, records y solicitudes. | P0 | Sprint 5 | TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Restringir edición de precios, consumos y pagos a roles autorizados. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-10 §15 y aprobado por TECH. |
| REQ-REN-001 | Clasificar health como healthy/watchlist/at_risk/expansion. | DOC-06 §4/§7; DOC-09 §9 | P20 | Funcional | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | AM/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Clasificar health como healthy/watchlist/at_risk/expansion. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §4/§7; DOC-09 §9 y aprobado por OPS. |
| REQ-REN-002 | Contactar si no existe login en siete días. | DOC-06 §8 | P20 | Trigger | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Contactar si no existe login en siete días. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §8 y aprobado por AM. |
| REQ-REN-003 | Detectar datos en cero, tickets altos y pago próximo con bajo uso. | DOC-06 §8; DOC-09 §9 | P20 | Trigger | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | OPS/AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Detectar datos en cero, tickets altos y pago próximo con bajo uso. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §8; DOC-09 §9 y aprobado por AM. |
| REQ-REN-004 | Preparar resumen de valor entre días 20 y 24. | DOC-06 §4 Etapa 5 | P20 | Operativo | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Preparar resumen de valor entre días 20 y 24. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §4 Etapa 5 y aprobado por AM. |
| REQ-REN-005 | Realizar revisión antes del día 25. | DOC-06 §2/§4 Etapa 6 | P20 | Operativo | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Realizar revisión antes del día 25. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §2/§4 Etapa 6 y aprobado por AM. |
| REQ-REN-006 | Registrar renovar, optimizar, upgrade, downgrade, correctivo o cancelar. | DOC-06 §4 Etapa 7 | P20 | Datos | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | AM/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Registrar renovar, optimizar, upgrade, downgrade, correctivo o cancelar. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §4 Etapa 7 y aprobado por OPS. |
| REQ-REN-007 | Mostrar vista interna de clientes por renovar. | DOC-06 §10; DOC-09 §9 | P20/P24 | Funcional | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar vista interna de clientes por renovar. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §10; DOC-09 §9 y aprobado por OPS. |
| REQ-REN-008 | Medir renovación a segundo mes y cancelaciones sin revisión. | DOC-06 §6 | P20/P24 | Métrica | No implementado | No se encontraron customer health/value reviews ni telemetría suficiente. | Crear datos, triggers, vista y rutina de revisión. | P2 | Sprint 6 | FIN/AM | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Medir renovación a segundo mes y cancelaciones sin revisión. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-06 §6 y aprobado por AM. |
| REQ-ADM-001 | Mantener `/admin` exclusivo para platform_admin. | DOC-09 §12; estado actual | P21/P26 | Seguridad | Implementado | AdminPortalPage, SubscriptionsTab, AdminPortalClient y admin view-as. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mantener `/admin` exclusivo para platform_admin. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-09 §12; estado actual y aprobado por TECH. |
| REQ-ADM-002 | Listar organización, plan, estado, uso y acciones. | DOC-09 §5.1; estado actual | P21 | Funcional | Implementado parcial | AdminPortalPage, SubscriptionsTab, AdminPortalClient y admin view-as. | Mantener, documentar y cubrir con regresión. | P1 | Evolutivo | OPS/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Listar organización, plan, estado, uso y acciones. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-09 §5.1; estado actual y aprobado por TECH. |
| REQ-ADM-003 | Mostrar perfil operativo, financiero y de riesgo por organización. | DOC-09 §5.3 | P21 | Funcional | Parcial | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P2 | Post sprint 6 | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Mostrar perfil operativo, financiero y de riesgo por organización. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-09 §5.3 y aprobado por OPS. |
| REQ-ADM-004 | Separar permisos financieros, soporte y técnicos. | DOC-09 §5.4/§12 | P21/P26 | Seguridad | RBAC no tan granular | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P2 | Post-MVP | DIR/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Separar permisos financieros, soporte y técnicos. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-09 §5.4/§12 y aprobado por TECH. |
| REQ-ADM-005 | Conservar view-as aislado y no persistente. | Estado actual PROJECT_STATUS §14 | P21/P26 | Seguridad | Implementado/verificado | AdminPortalPage, SubscriptionsTab, AdminPortalClient y admin view-as. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Conservar view-as aislado y no persistente. | Implementado o formalizado, probado cuando aplique, documentado, trazado a Estado actual PROJECT_STATUS §14 y aprobado por TECH. |
| REQ-ADM-006 | Auditar cambios de plan, estado, pago, costos y cancelación. | DOC-01 §P26; DOC-09 §11 | P26 | Auditoría | Parcial | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P1 | Transversal | TECH/OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Auditar cambios de plan, estado, pago, costos y cancelación. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P26; DOC-09 §11 y aprobado por OPS. |
| REQ-ADM-007 | Crear revisión diaria de pagos, SLA, onboarding y alertas. | DOC-01 §P22; DOC-09 §13.1 | P22 | Operativo | No consolidado | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P1 | Sprint 4-6 | OPS | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear revisión diaria de pagos, SLA, onboarding y alertas. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P22; DOC-09 §13.1 y aprobado por OPS. |
| REQ-ADM-008 | Crear revisión semanal de rentabilidad por cliente. | DOC-01 §P23; DOC-09 §13.2 | P23 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P2 | Post-MVP | FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear revisión semanal de rentabilidad por cliente. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P23; DOC-09 §13.2 y aprobado por FIN. |
| REQ-ADM-009 | Crear revisión mensual de métricas SaaS. | DOC-01 §P24; DOC-09 §13.3 | P24 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P2 | Post-MVP | DIR/FIN | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Crear revisión mensual de métricas SaaS. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P24; DOC-09 §13.3 y aprobado por FIN. |
| REQ-ADM-010 | Restringir información financiera sensible. | DOC-09 §12 | P21/P26 | Seguridad | Platform admin único | Requisito documental sin evidencia completa de ejecución sistemática. | Ampliar admin sin duplicar el modelo existente. | P1 | Post-MVP | DIR/TECH | Usuario autorizado completa el flujo y usuario no autorizado queda bloqueado; evidencia confirma: Restringir información financiera sensible. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-09 §12 y aprobado por TECH. |
| REQ-FIN-001 | Registrar costos variables por organización. | DOC-01 §P23/P25; DOC-03 §12; DOC-09 §7.2 | P23/P25 | Financiero | No implementado | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P2 | Post-MVP | FIN/TECH | Existe evidencia fechada, responsable y resultado verificable para: Registrar costos variables por organización. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P23/P25; DOC-03 §12; DOC-09 §7.2 y aprobado por TECH. |
| REQ-FIN-002 | Registrar horas y costo de soporte por organización. | DOC-03 §12; DOC-09 §7.2 | P23 | Financiero | No implementado | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P2 | Post-MVP | SUP/FIN | Existe evidencia fechada, responsable y resultado verificable para: Registrar horas y costo de soporte por organización. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-03 §12; DOC-09 §7.2 y aprobado por FIN. |
| REQ-FIN-003 | Calcular margen bruto y contribución. | DOC-01 §P23; DOC-09 §7.3 | P23 | Cálculo | No implementado | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P2 | Post-MVP | FIN | Existe evidencia fechada, responsable y resultado verificable para: Calcular margen bruto y contribución. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P23; DOC-09 §7.3 y aprobado por FIN. |
| REQ-FIN-004 | Medir costo y margen por SQL. | DOC-03 §12; DOC-09 §7.4 | P23 | Cálculo | No implementado | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P3 | Post-MVP | FIN | Existe evidencia fechada, responsable y resultado verificable para: Medir costo y margen por SQL. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-03 §12; DOC-09 §7.4 y aprobado por FIN. |
| REQ-FIN-005 | Calcular MRR, ARR y ARPA con definiciones consistentes. | DOC-01 §P24; DOC-09 §8 | P24 | Métrica | No implementado | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P2 | Post-MVP | FIN | Existe evidencia fechada, responsable y resultado verificable para: Calcular MRR, ARR y ARPA con definiciones consistentes. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P24; DOC-09 §8 y aprobado por FIN. |
| REQ-FIN-006 | Registrar churn, expansion y contraction MRR. | DOC-01 §P24; DOC-09 §8 | P24 | Métrica | No implementado | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P2 | Post-MVP | FIN/AM | Existe evidencia fechada, responsable y resultado verificable para: Registrar churn, expansion y contraction MRR. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P24; DOC-09 §8 y aprobado por AM. |
| REQ-FIN-007 | Validar costos reales de infraestructura y proveedores. | DOC-03 §11; DOC-01 §P25 | P25 | Operativo | Pendiente | No existen tablas de costos por organización ni métricas financieras históricas completas. | Capturar costos reales antes de calcular rentabilidad. | P2 | Mensual | TECH/FIN | Existe evidencia fechada, responsable y resultado verificable para: Validar costos reales de infraestructura y proveedores. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-03 §11; DOC-01 §P25 y aprobado por FIN. |
| REQ-FIN-008 | No usar estimaciones como contabilidad real. | DOC-03 §13; principio de calidad | P23/P25 | Control | Riesgo vigente | Repositorio, migraciones y estado técnico revisado. | Capturar costos reales antes de calcular rentabilidad. | P1 | Continuo | FIN/DIR | Existe evidencia fechada, responsable y resultado verificable para: No usar estimaciones como contabilidad real. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-03 §13; principio de calidad y aprobado por DIR. |
| REQ-SEC-001 | Aplicar organization_id y RLS a toda entidad nueva. | AGENTS.md; DOC-09 §12 | P26 | Seguridad | Patrón existente | RLS multi-tenant, Vault, Edge Functions y pruebas documentadas en PROJECT_STATUS. | Mantener, documentar y cubrir con regresión. | P0 | Transversal | TECH | Prueba positiva y negativa demuestra que se cumple: Aplicar organization_id y RLS a toda entidad nueva. | Implementado o formalizado, probado cuando aplique, documentado, trazado a AGENTS.md; DOC-09 §12 y aprobado por TECH. |
| REQ-SEC-002 | Probar aislamiento con dos organizaciones. | PROJECT_STATUS §4; práctica actual | P26 | Calidad | Aplicado a cw, no a módulos futuros | Requisito documental sin evidencia completa de ejecución sistemática. | Aplicar el control a todos los módulos futuros. | P0 | Cada sprint | TECH | Prueba positiva y negativa demuestra que se cumple: Probar aislamiento con dos organizaciones. | Implementado o formalizado, probado cuando aplique, documentado, trazado a PROJECT_STATUS §4; práctica actual y aprobado por TECH. |
| REQ-SEC-003 | Usar Edge Functions para mutaciones financieras sensibles. | Arquitectura actual; DOC-10 §15 | P16/P26 | Seguridad | Patrón existente | RLS multi-tenant, Vault, Edge Functions y pruebas documentadas en PROJECT_STATUS. | Mantener, documentar y cubrir con regresión. | P0 | Sprint 1/5 | TECH | Prueba positiva y negativa demuestra que se cumple: Usar Edge Functions para mutaciones financieras sensibles. | Implementado o formalizado, probado cuando aplique, documentado, trazado a Arquitectura actual; DOC-10 §15 y aprobado por TECH. |
| REQ-SEC-004 | Registrar before/after y actor en cambios críticos. | DOC-01 §P26; DOC-09 §11 | P26 | Auditoría | Parcial | Requisito documental sin evidencia completa de ejecución sistemática. | Aplicar el control a todos los módulos futuros. | P0 | Transversal | TECH | Prueba positiva y negativa demuestra que se cumple: Registrar before/after y actor en cambios críticos. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §P26; DOC-09 §11 y aprobado por TECH. |
| REQ-SEC-005 | No exponer service_role ni secretos al navegador. | AGENTS.md; arquitectura actual | P26 | Seguridad | Implementado | RLS multi-tenant, Vault, Edge Functions y pruebas documentadas en PROJECT_STATUS. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH | Prueba positiva y negativa demuestra que se cumple: No exponer service_role ni secretos al navegador. | Implementado o formalizado, probado cuando aplique, documentado, trazado a AGENTS.md; arquitectura actual y aprobado por TECH. |
| REQ-SEC-006 | Recuperar migración productiva faltante antes de nuevas migraciones. | Evidencia migration list | P26 | Configuración | Pendiente | Requisito documental sin evidencia completa de ejecución sistemática. | Aplicar el control a todos los módulos futuros. | P0 | Sprint 1 | TECH | Prueba positiva y negativa demuestra que se cumple: Recuperar migración productiva faltante antes de nuevas migraciones. | Implementado o formalizado, probado cuando aplique, documentado, trazado a Evidencia migration list y aprobado por TECH. |
| REQ-SEC-007 | Usar Headers real al combinar admin view headers. | PROJECT_STATUS §14.5 | P26 | Regla técnica | Implementado | RLS multi-tenant, Vault, Edge Functions y pruebas documentadas en PROJECT_STATUS. | Mantener, documentar y cubrir con regresión. | P0 | Mantener | TECH | Prueba positiva y negativa demuestra que se cumple: Usar Headers real al combinar admin view headers. | Implementado o formalizado, probado cuando aplique, documentado, trazado a PROJECT_STATUS §14.5 y aprobado por TECH. |
| REQ-SEC-008 | Mantener comprobantes y documentos financieros privados. | DOC-12 §12; DOC-10 §15 | P03/P16/P26 | Seguridad | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Aplicar el control a todos los módulos futuros. | P0 | Sprint 1/5 | TECH | Prueba positiva y negativa demuestra que se cumple: Mantener comprobantes y documentos financieros privados. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-12 §12; DOC-10 §15 y aprobado por TECH. |
| REQ-OPS-001 | Revisar diariamente pagos, tickets, onboarding y alertas. | DOC-01 §3.4/P22 | P22 | Operativo | No consolidado | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P1 | Desde sprint 4 | OPS | Existe evidencia fechada, responsable y resultado verificable para: Revisar diariamente pagos, tickets, onboarding y alertas. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §3.4/P22 y aprobado por OPS. |
| REQ-OPS-002 | Revisar semanalmente rentabilidad, soporte y contenido. | DOC-01 §3.4/P12/P23 | P12/P23 | Operativo | No consolidado | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P2 | Desde sprint 4 | FIN/SUP/PO | Existe evidencia fechada, responsable y resultado verificable para: Revisar semanalmente rentabilidad, soporte y contenido. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §3.4/P12/P23 y aprobado por PO. |
| REQ-OPS-003 | Revisar mensualmente métricas SaaS, pricing y cartera. | DOC-01 §3.4/P24 | P24 | Operativo | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P2 | Post-MVP | DIR/FIN | Existe evidencia fechada, responsable y resultado verificable para: Revisar mensualmente métricas SaaS, pricing y cartera. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 §3.4/P24 y aprobado por FIN. |
| REQ-OPS-004 | Asignar responsable y fecha a toda acción crítica. | DOC-01 regla central/P22 | P22/P26 | Control | Parcial | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P1 | Transversal | OPS | Existe evidencia fechada, responsable y resultado verificable para: Asignar responsable y fecha a toda acción crítica. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 regla central/P22 y aprobado por OPS. |
| REQ-OPS-005 | Evitar promesas técnicas o comerciales sin aprobación. | DOC-13 §5.4/§14 | P13/P26 | Control | Procedimiento no formal | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P1 | Sprint 4 | SUP/AM | Existe evidencia fechada, responsable y resultado verificable para: Evitar promesas técnicas o comerciales sin aprobación. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-13 §5.4/§14 y aprobado por AM. |
| REQ-OPS-006 | Documentar rollback y contingencia para cada release. | ISO/PMI; DOC-01 P26 | P26 | Calidad | No sistematizado | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P1 | Cada sprint | TECH | Existe evidencia fechada, responsable y resultado verificable para: Documentar rollback y contingencia para cada release. | Implementado o formalizado, probado cuando aplique, documentado, trazado a ISO/PMI; DOC-01 P26 y aprobado por TECH. |
| REQ-OPS-007 | Registrar evidencias de aceptación por sprint. | ISO 10006/PMI; DOC-01 P26 | P26 | Calidad | No sistematizado | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P1 | Cada sprint | PO/OPS | Existe evidencia fechada, responsable y resultado verificable para: Registrar evidencias de aceptación por sprint. | Implementado o formalizado, probado cuando aplique, documentado, trazado a ISO 10006/PMI; DOC-01 P26 y aprobado por OPS. |
| REQ-OPS-008 | Mantener un backlog único y trazable. | DOC-01 P24/P26; plan maestro | P24/P26 | Gobierno | No implementado | Requisito documental sin evidencia completa de ejecución sistemática. | Formalizar cadencia, owner, evidencia y seguimiento. | P1 | Continuo | PO | Existe evidencia fechada, responsable y resultado verificable para: Mantener un backlog único y trazable. | Implementado o formalizado, probado cuando aplique, documentado, trazado a DOC-01 P24/P26; plan maestro y aprobado por PO. |

## Anexo B - Índice de requisitos por documento

| Documento | Archivo | Requisitos explícitos | IDs |
| --- | --- | --- | --- |
| DOC-01 | Manual_Operativo_SimpliaLeads_MVP_RACI.md | 54 | REQ-DOC-001, REQ-DOC-002, REQ-DOC-003, REQ-DOC-004, REQ-PAY-001, REQ-PAY-002, REQ-PAY-003, REQ-PAY-005, REQ-PAY-006, REQ-PAY-007, REQ-PAY-008, REQ-PAY-010, REQ-PAY-011, REQ-PAY-012, REQ-ONB-002, REQ-ONB-003, REQ-ONB-004, REQ-ONB-005, REQ-ONB-006, REQ-ONB-007, REQ-ONB-008, REQ-ONB-009, REQ-ONB-010, REQ-ONB-011, REQ-HLP-001, REQ-HLP-009, REQ-HLP-010, REQ-SUP-001, REQ-SUP-002, REQ-SUP-003, REQ-SUP-005, REQ-SUP-006, REQ-SUP-007, REQ-SUP-009, REQ-SUP-010, REQ-SUP-012, REQ-BIL-013, REQ-ADM-006, REQ-ADM-007, REQ-ADM-008, REQ-ADM-009, REQ-FIN-001, REQ-FIN-003, REQ-FIN-005, REQ-FIN-006, REQ-FIN-007, REQ-SEC-004, REQ-OPS-001, REQ-OPS-002, REQ-OPS-003, REQ-OPS-004, REQ-OPS-006, REQ-OPS-007, REQ-OPS-008 |
| DOC-02 | SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md | 6 | REQ-ONB-003, REQ-ONB-004, REQ-ONB-007, REQ-ONB-008, REQ-ONB-010, REQ-HLP-004 |
| DOC-03 | SimpliaLeads_Costos_Estimados_Tecnicos_Final.md | 5 | REQ-FIN-001, REQ-FIN-002, REQ-FIN-004, REQ-FIN-007, REQ-FIN-008 |
| DOC-04 | SimpliaLeads_Customer_Journey_Modulo_Facturacion_MVP.md | 12 | REQ-BIL-001, REQ-BIL-002, REQ-BIL-003, REQ-BIL-005, REQ-BIL-006, REQ-BIL-007, REQ-BIL-008, REQ-BIL-009, REQ-BIL-010, REQ-BIL-011, REQ-BIL-012, REQ-BIL-013 |
| DOC-05 | SimpliaLeads_Customer_Journey_Pagos_MVP(1).md | 6 | REQ-PAY-001, REQ-PAY-003, REQ-PAY-004, REQ-PAY-007, REQ-PAY-009, REQ-ONB-001 |
| DOC-06 | SimpliaLeads_Customer_Journey_Revision_Valor_Renovacion_MVP.md | 9 | REQ-ONB-011, REQ-REN-001, REQ-REN-002, REQ-REN-003, REQ-REN-004, REQ-REN-005, REQ-REN-006, REQ-REN-007, REQ-REN-008 |
| DOC-07 | SimpliaLeads_Customer_Journey_Soporte_MVP.md | 11 | REQ-SUP-001, REQ-SUP-002, REQ-SUP-003, REQ-SUP-004, REQ-SUP-005, REQ-SUP-006, REQ-SUP-008, REQ-SUP-009, REQ-SUP-010, REQ-SUP-011, REQ-SUP-012 |
| DOC-08 | SimpliaLeads_Customer_Journey_Tutoriales_FAQs_MVP.md | 10 | REQ-HLP-001, REQ-HLP-002, REQ-HLP-003, REQ-HLP-004, REQ-HLP-005, REQ-HLP-006, REQ-HLP-007, REQ-HLP-008, REQ-HLP-009, REQ-HLP-010 |
| DOC-09 | SimpliaLeads_Implementacion_Modulo_Administracion_Interna_Fase2_MVP.md | 25 | REQ-DOC-002, REQ-SUP-006, REQ-SUP-007, REQ-SUP-008, REQ-SUP-011, REQ-REN-001, REQ-REN-003, REQ-REN-007, REQ-ADM-001, REQ-ADM-002, REQ-ADM-003, REQ-ADM-004, REQ-ADM-006, REQ-ADM-007, REQ-ADM-008, REQ-ADM-009, REQ-ADM-010, REQ-FIN-001, REQ-FIN-002, REQ-FIN-003, REQ-FIN-004, REQ-FIN-005, REQ-FIN-006, REQ-SEC-001, REQ-SEC-004 |
| DOC-10 | SimpliaLeads_Implementacion_Modulo_Facturacion_MVP.md | 14 | REQ-BIL-001, REQ-BIL-002, REQ-BIL-003, REQ-BIL-005, REQ-BIL-006, REQ-BIL-007, REQ-BIL-009, REQ-BIL-010, REQ-BIL-011, REQ-BIL-012, REQ-BIL-013, REQ-BIL-014, REQ-SEC-003, REQ-SEC-008 |
| DOC-11 | SimpliaLeads_Implementacion_Modulo_Tutoriales_FAQs_MVP.md | 8 | REQ-HLP-001, REQ-HLP-002, REQ-HLP-003, REQ-HLP-004, REQ-HLP-005, REQ-HLP-006, REQ-HLP-007, REQ-HLP-008 |
| DOC-12 | SimpliaLeads_Implementacion_Pago_Inicial_Onboarding_MVP.md | 13 | REQ-PAY-001, REQ-PAY-003, REQ-PAY-004, REQ-PAY-005, REQ-PAY-006, REQ-PAY-007, REQ-PAY-008, REQ-PAY-009, REQ-PAY-010, REQ-PAY-012, REQ-PAY-013, REQ-ONB-001, REQ-SEC-008 |
| DOC-13 | SimpliaLeads_Implementacion_Soporte_MVP.md | 11 | REQ-HLP-010, REQ-SUP-001, REQ-SUP-002, REQ-SUP-003, REQ-SUP-004, REQ-SUP-005, REQ-SUP-006, REQ-SUP-010, REQ-SUP-011, REQ-SUP-012, REQ-OPS-005 |

## Anexo C - Diccionario de estados
| Entidad | Estados canónicos | Nota |
| --- | --- | --- |
| Pago inicial | draft/submitted/under_review/approved/rejected/requires_information/waived | Separado de suscripción |
| Suscripción | pending_payment/active/past_due/suspended/canceled | Período comienza tras aprobación |
| Onboarding | not_started/in_progress/ready_for_review/approved/activated | No sustituye payment |
| Ticket | new/in_review/waiting_customer/escalated_technical/escalated_commercial/resolved/closed | SLA según prioridad |
| Solicitud plan | pending/approved/rejected/scheduled/completed | Downgrade siguiente ciclo |
| Cancelación | pending/in_review/approved/rejected/completed | Motivo y fecha obligatorios |
| Customer health | healthy/watchlist/at_risk/expansion_candidate | Con evidencia y override auditado |

## Anexo D - Evidencia técnica resumida
| Área | Evidencia actual | Lectura |
| --- | --- | --- |
| Rutas | Login, checkout, register, configuración inicial, dashboard, ayuda, ajustes, asistente de ventas, integraciones, campañas y admin | Ajustes agrupa plan/facturación/equipo; rutas planas legacy redirigen preservando parámetros |
| Registro | Register + handle_new_user | Plan/RUC/suscripción provisionados |
| Gate | ProtectedRoute + payment gate | Pago aprobado, onboarding y estado de suscripción controlan el acceso |
| Billing | BillingClient, pricing.ts y migraciones 20260706-07 | Metering y snapshots existentes |
| Admin | Empresas, Finanzas, Soporte y Operación | Empresas agrupa Suscripciones/Activaciones/Facturas; Finanzas agrupa Planes/Métricas |
| Onboarding | OnboardingBreRoute + APIs | Flujo técnico maduro |
| Soporte | support-api, 5 tablas operativas, canal email, Resend y UI admin | Implementado; falta prueba controlada de correo y mejoras de alertas/métricas |
| Ayuda | `/ayuda`, settings, 20 videos y 17 FAQs `draft`, eventos y publicación administrable | Infraestructura desplegada; contenido audiovisual pendiente de aprobación |
| Producción | 1 org/1 sub/1 project/1 Chatwoot; 0 conversaciones/SQL/períodos | Piloto técnico |
| Migraciones | Ayuda/soporte `20260722120000` y correo `20260723120000` aplicadas | Sin drift conocido en este alcance |
| Calidad | typecheck/tests/build exitosos | Base técnica sana |

## Anexo E - Checklist de salida comercial
- [ ] T&C vigente publicado y aceptado.
- [ ] Pago inicial aprobado o waiver auditado.
- [ ] Cuenta y owner interno correctos.
- [ ] Proyecto, contexto, embudo y SQL configurados.
- [ ] Meta Ads y Meta CAPI completados; OpenAI global verificado por Simplia.
- [ ] Chatwoot y webhooks activados por Simplia.
- [ ] Prueba de mensajes y dashboard.
- [ ] Filtros y reportes probados.
- [ ] Centro de Ayuda y 12 videos disponibles.
- [ ] Canal y reglas de soporte comunicados.
- [ ] Ticketing y SLA disponibles.
- [ ] Facturación, cuotas y SQL explicados.
- [ ] Reunión de alta realizada.
- [ ] Primer login y seguimiento programados.
- [ ] Evidencia y aprobación registradas.

## Anexo F - Glosario
| Término | Definición canónica |
| --- | --- |
| Organización | Negocio/tenant facturable y aislado. |
| Proyecto BRE | Configuración de contexto y asistente dentro de una organización. |
| SQL facturable | Conversación que recibe por primera vez un sqlTag de la organización. |
| SQL dashboard | Lead que actualmente se encuentra en estado calificado; puede diferir del ledger. |
| MRR | Ingreso recurrente mensual activo, excluyendo ingresos únicos. |
| Gate | Condición obligatoria que impide avanzar sin evidencia. |
| RLS | Políticas de seguridad de fila en Postgres/Supabase. |
| DoR | Condiciones mínimas antes de iniciar trabajo. |
| DoD | Condiciones verificables para declarar terminado. |
| RACI | Responsable, accountable, consultado e informado. |
| RAID | Riesgos, supuestos, incidencias y dependencias. |

<!-- PORTRAIT -->

# CIERRE

Este Plan Maestro convierte trece documentos válidos pero solapados en un sistema único de decisión y ejecución. Su regla principal es sencilla: ningún trabajo se declara prioritario solo porque esté documentado; debe demostrar valor, dependencia, riesgo, estado real, responsable y criterio de cierre. La actualización disciplinada de este documento es parte del producto y de la operación, no una actividad administrativa opcional.

**Fin del documento SL-PMO-001 v1.4**
