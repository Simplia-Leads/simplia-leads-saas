# Módulo Ajustes — Settings del negocio y del bot (regeneración controlada)

> **Estado vigente desde 2026-08-05:** la sección Bot fue extraída a
> `/asistente-de-ventas` como **Asistente de Ventas**. El contrato técnico
> `bot_*` se conserva. “Configuración del asistente” sigue el orden y los nombres del
> onboarding (Datos del negocio, Tus números de venta, Productos, Objetivo operativo,
> Reglas de tiempo, Tono y emojis, Qué preguntar antes, Restricciones) y después FAQs,
> Plantillas y Datos del lead (ver `ESTADO_Y_PENDIENTES_AJUSTES.md`). «Filtros» ya no es
> una pestaña (2026-12-28): sus reglas las arma la generación del asistente.

**Producto:** SimpliaLeads — Control Comercial
**Módulo:** Ajustes (`/ajustes`, sidebar del dashboard cliente)
**Versión:** 1.0 — 23 de julio de 2026
**Estado:** Diseño aprobado; en construcción por fases (ver [ESTADO_Y_PENDIENTES_AJUSTES.md](./ESTADO_Y_PENDIENTES_AJUSTES.md))
**Docs fuente:** [Documento Onboarding Break §15 "Settings posteriores a la creación del bot"](../onboarding-break/Documento_Onboarding_Break_SimpliaLeads.md) y [Roadmap Onboarding Break — Día 6 "Settings y regeneración controlada"](../onboarding-break/Roadmap_Onboarding_Break_SimpliaLeads.md)

> **Supersesión de navegación y nomenclatura (2026-08-05):** este documento sigue siendo la fuente del contrato técnico de edición/publicación, pero ya no de la ubicación UI. La funcionalidad descrita como `Ajustes → Bot` vive en `/asistente-de-ventas` y `src/features/sales-assistant/`, con copy visible “Asistente de Ventas/asistente”. Ajustes contiene Cuenta, Notificaciones, Elegir plan, Facturación y Equipo mediante subrutas. Ver [README.md](./README.md).

---

## 1. Resumen ejecutivo

El sidebar del cliente muestra "Ajustes" deshabilitado como "Próximamente" desde el trabajo del Centro
de Ayuda. Este documento define el módulo que lo habilita: una página `/ajustes` con navegación interna
por secciones — **Cuenta**, **Notificaciones** y **Bot** — donde la sección Bot
implementa la **Fase 5 pendiente de Onboarding Break**: settings editables por módulos que afectan el
prompt maestro del bot, con **regeneración controlada**, **versionado**, **publicación por el negocio**
y **rollback**, todo auditado.

Principio rector (heredado de los docs fuente): *el usuario nunca edita un prompt técnico completo;
edita módulos comprensibles. El sistema convierte cada edición en datos estructurados, regenera solo
los bloques afectados y crea una nueva versión — nunca sobrescribe silenciosamente la versión activa.*

## 2. Decisiones de producto (cerradas)

| # | Decisión | Detalle |
|---|---|---|
| D1 | Alcance v1 | Shell con 3 secciones **funcionales** (Cuenta, Notificaciones, Bot) — Preferencias/Embudo se descartó, ver §4.2 |
| D2 | Módulos del asistente editables | Todos: datos del negocio, comportamiento, filtros, datos del lead, FAQs, plantillas, ubicaciones/horarios, agenda, restricciones |
| D3 | **Objetivo inmutable** | El objetivo operativo (citas ↔ reuniones) **NUNCA se puede cambiar** — se eligió al crear el proyecto y define el workflow de n8n y las integraciones. Se muestra read-only con la nota "definido al crear el proyecto" |
| D4 | Publicación | El negocio publica su propio borrador (preview del diff + botón Publicar) y puede hacer rollback a la versión anterior. Simplia NO aprueba cada cambio (escala); todo queda auditado en `bre.audit_logs` |
| D5 | Gating de la sección Bot | Solo tras la **activación de Chatwoot** (bot operativo). Antes de eso, el camino de edición es el wizard de onboarding + revisión técnica de Simplia (`save_prompt_candidate`) — nunca dos flujos de edición simultáneos |
| D6 | Sidebar nuevos módulos | «Campañas» (Outbound) e «Integraciones» (canales) entran como ítems "Próximamente", visibles solo para admins del negocio |
| D7 | Roles | Ítem Ajustes visible para todos los roles; sección **Cuenta** para todos; **Notificaciones/Bot** solo `canManageOrganization` (company_owner/company_admin) |
| D8 | View-as de platform_admin | Fuera de alcance v1 para la sección Bot (`onboarding-bre-api` no honra `x-admin-view-organization`) |

## 3. Contexto técnico: lo que ya existe

La arquitectura construida en `onboarding-bre` es exactamente la base que la Fase 5 necesita:

- **Prompt segmentado**: `bre.prompt_blocks` con 11 block keys (`business_context`, `objective_config`,
  `locations_block`, `agenda_block`, `lead_fields_block`, `filters_block`, `lopdp_block`,
  `templates_block`, `variables_block`, `faq_products_block`, `compiled_prompt`).
- **Versionado**: `bre.prompt_versions` (`candidate`/`published`/`archived`) + `bre.matcher_versions`.
- **AI Brain + Prompt Compiler determinístico** (`onboarding-bre-api`): la IA solo devuelve
  **decisiones estructuradas** (filters, LOPDP, templateActions, faqRecommendations); un compilador
  determinístico (`buildOperationalAssets`) arma los bloques y el `compiled_prompt`. Consecuencia
  clave: **recompilar con los mismos datos estructurados produce bloques byte-idénticos** — la
  "regeneración solo de bloques afectados" de los docs fuente se obtiene gratis.
- **Datos estructurados por módulo** (fuente de la verdad editable):

| Módulo de settings | Tabla(s) fuente | Bloques del prompt afectados |
|---|---|---|
| Datos del negocio (campos del scraper, módulo `business_context`) | `bre.context_fields` | `business_context` |
| Tus números de venta (ticket, modelo; LTV y CAC opcionales y fuera del prompt) | `bre.section_answers` (`internal_data/payload`) | `business_context` |
| Tono y emojis | `bre.context_fields` (`communication_tone`) + `bre.style_preferences` | `business_context`, `templates_block` |
| FAQs | `bre.context_fields` (`faqs`) | `faq_products_block` |
| Plantillas | `bre.template_overrides` (nueva) sobre lo generado | `templates_block` |
| Reglas automáticas (antes «Filtros»; no se editan en la app desde 2026-12-28, las escribe la generación) | `bre.filter_rules` | `filters_block` |
| Datos del lead (obligatorios) | `bre.lead_capture_fields` | `lead_fields_block`, `variables_block` |
| Ubicaciones y horarios | `bre.locations` (se llena sola de las respuestas marcadas como sede; `bre.location_references` ya no se lee) | `locations_block` |
| Agenda (slots, duración, capacidad) | `bre.agenda_configs` | `agenda_block` |
| Restricciones | `bre.context_fields` (`general_restrictions`); `bre.lopdp_config` ya no se edita aquí (2026-12-15: se conserva y alimenta `PLANTILLA_LOPDP`) | `business_context`, `lopdp_block` |
| Objetivo (READ-ONLY) | `bre.operational_objectives` | — (inmutable) |

- **Gap detectado que este módulo cierra**: nada marca jamás `prompt_versions.status = 'published'` —
  todas las versiones quedan `candidate` y n8n ("Bring BRE bot version") toma la última por
  `version_number`. Sin ciclo real de publicación, un borrador de settings a medio editar llegaría al
  bot en producción. Ver §7.

## 4. Estructura de la página `/ajustes`

Navegación interna izquierda (secciones) + área de contenido, dentro del `CustomerAppShell`.

### 4.1 Cuenta (todos los roles)
- Correo y rol del usuario (read-only).
- Nombre del negocio (editable, solo admins) → acción member-gated `update_organization_profile`
  en `organization-integrations-api`.
- Cambio de contraseña (`supabase.auth.updateUser`, con re-autenticación previa).
- Accesos a Facturación y Equipo.

### 4.2 (Retirada) Preferencias / Embudo comercial
Se evaluó exponer aquí la configuración del embudo (`TagConfigDialog`) como acceso duplicado del
toolbar del dashboard, pero se **descartó** (2026-07-24): esa configuración no debe vivir en Ajustes.
Sigue existiendo únicamente en el toolbar del Dashboard, donde ya vivía. Ajustes queda con 3
secciones: Cuenta, Notificaciones y Bot.

### 4.3 Notificaciones (solo admins)
- Nueva tabla `public.organization_notification_settings`:
  `organization_id` (PK/FK), `bot_events_email`, `notify_appointments`, `notify_doubts`, timestamps.
  RLS: miembros leen, admins escriben.
- UI: correo destino de los avisos del bot (cita agendada / lead con dudas) + toggles; enlace a
  Reportes programados.
- Consumo por n8n: join en "Resolve Business" + uso en los nodos Gmail (cambio manual en la UI de
  n8n, ambos workflows, documentado en `N8N_WORKFLOW.md`). Hasta ese cambio, el comportamiento actual
  no varía.

### 4.4 Bot (solo admins, solo tras activación)
Subsecciones = módulos de la tabla del §3, más:
- **Objetivo**: tarjeta read-only (citas o reuniones) con la nota de inmutabilidad.
- **Barra de versión** (persistente en la sección): versión publicada actual, indicador de borrador
  pendiente ("cambios sin publicar"), botón **Publicar** con preview del diff de bloques, e
  **Historial** de versiones con **Restaurar** (rollback).

Estados vacíos: si el bot no está activado, la sección Bot muestra el estado del proceso (onboarding
en curso / en revisión técnica / esperando activación) y no permite editar.

## 5. Ciclo de regeneración controlada (corazón del módulo)

Adaptación del ciclo §15.1 del doc fuente a la arquitectura real:

1. El admin edita **un módulo** y guarda.
2. El backend valida el payload con los mismos validadores del wizard (p.ej.
   `validateLeadFieldsPayload`) y actualiza las tablas estructuradas del módulo.
3. **Regeneración controlada**: recompila los bloques con `buildOperationalAssets`
   (determinístico) **reutilizando las decisiones IA ya almacenadas** (`filter_rules`,
   `lopdp_config` y las FAQs curadas de la última versión, leídas del metadata del bloque
   `faq_products_block`) — así los bloques de módulos no tocados quedan **byte-idénticos**. La
   validación de consistencia devuelve **advertencias visibles que nunca bloquean** — en v1 son
   reglas determinísticas (LOPDP pendiente de revisión legal, bot sin FAQs, sin filtro bloqueante
   antes de confirmar); la validación adicional con IA del módulo editado queda como mejora de
   backlog.
4. Se crea una nueva `bre.prompt_versions` con `status='candidate'` y `source='settings'`
   (+ `matcher_versions` solo si el módulo afecta las etiquetas), con sus `prompt_blocks`.
5. El sistema muestra el **diff de bloques** (qué bloques cambiaron respecto a la versión publicada).
6. El admin pulsa **Publicar** → la candidate pasa a `published` (con `published_at/by`), la publicada
   anterior pasa a `archived`. n8n consume la nueva en la siguiente conversación.
7. **Rollback**: re-publicar una versión archivada (flip de estados, auditado). La versión defectuosa
   queda archivada para comparación.
8. Cada paso escribe en `bre.audit_logs` (`bot_settings_updated` con módulo + before/after,
   `prompt_published`, `prompt_rolled_back`).

Reglas duras (heredadas de los docs fuente + reglas operativas del repo):
- Solo puede existir **una** versión `published` por proyecto.
- Ediciones sucesivas antes de publicar **reemplazan el candidate pendiente** (no se acumulan
  candidatos huérfanos); la publicada nunca se muta.
- Ninguna plantilla generada puede contener `{{ }}` que dependa de `$json.<campo-del-lead>`
  (gotcha permanente de `N8N_WORKFLOW.md` §4.2).
- No se puede publicar si el compilado quedó por debajo del mínimo de tamaño/estructura (misma
  validación que `save_prompt_candidate`: ≥ 100 caracteres, bloques obligatorios presentes).

## 6. Cambios de datos (migración `bre` + `public`)

1. `bre.prompt_versions`: añadir `published_at timestamptz`, `published_by uuid`,
   `source text check (source in ('onboarding','settings','rollback')) default 'onboarding'`.
2. Nueva `bre.template_overrides`: `project_id`, `template_key`, `content`, `is_active`,
   `updated_by`, timestamps; UNIQUE (`project_id`, `template_key`). El compiler la consume con
   prioridad sobre la plantilla generada.
3. Nueva `public.organization_notification_settings` (ver §4.3).
4. **Backfill**: para organizaciones con Chatwoot activado, marcar la última
   `prompt_version`/`matcher_version` como `published` (las demás `archived`) — prerequisito del
   cambio de query de n8n.
5. Sin tabla `settings_changes` aparte: `bre.audit_logs` ya cubre el requisito de auditoría del doc
   fuente (before/after, actor, timestamp).

## 7. API (`onboarding-bre-api`, acciones nuevas)

Gating común: usuario autenticado, miembro **admin** de la organización dueña del proyecto BRE, y bot
activado (Chatwoot conectado). El objetivo NO es editable por ninguna acción.

| Acción | Qué hace |
|---|---|
| `get_bot_settings` | Estado estructurado por módulo + versión publicada + candidate pendiente + historial de versiones |
| `update_bot_settings_module` | Un módulo por request (`internal_data`\|`behavior`\|`faqs`\|`templates`\|`filters`\|`lead_fields`\|`locations`\|`agenda`\|`restrictions`): valida, persiste, regenera (ciclo §5, pasos 2-5), devuelve diff + advertencias IA |
| `publish_prompt_version` | Candidate → `published`; anterior → `archived` (prompt + matcher); auditado |
| `rollback_prompt_version` | Re-publica una versión archivada; auditado |

## 8. Integración con n8n

- Nodo **"Bring BRE bot version"** (workflows citas `AxLLw9gXslVlv4Mn` y reuniones
  `wPpki2jnvFZNInw3`): la query pasa a resolver `status = 'published'` (con fallback transitorio a la
  última `candidate` para proyectos aún no backfilleados). El cambio se hace **a mano en la UI de
  n8n** — la API pública de n8n rompe `settings.binaryMode` (ver `N8N_WORKFLOW.md` §0) — y se
  documenta en `N8N_WORKFLOW.md` en el mismo cambio.
- Recomendación operativa del doc fuente que se adopta: registrar `prompt_version_id` en los logs
  conversacionales para poder saber qué versión estaba activa cuando el bot respondió mal (backlog,
  no bloqueante).

## 9. Seguridad y permisos

- Frontend: sección Bot/Notificaciones gated con `canManageOrganization`
  (`src/domain/auth/permissions.ts`); Cuenta para todos.
- Backend: cada acción re-valida membresía + rol admin server-side (nunca confiar en el gating de UI).
- El schema `bre` sigue sin acceso directo `authenticated` — todo pasa por `onboarding-bre-api` con
  `service_role`.
- RLS de `organization_notification_settings` por organización (patrón estándar de `public`).

## 10. Criterios de aceptación

1. El ítem "Ajustes" del sidebar navega a `/ajustes` para todos los roles; un operador solo ve Cuenta.
2. Un admin puede: cambiar el nombre del negocio, cambiar su contraseña, configurar el embudo y el
   correo de notificaciones del bot.
3. Con bot activado, un admin puede editar cada uno de los 8 módulos editables; el objetivo se muestra
   pero no se puede cambiar por ninguna vía (UI ni API).
4. Guardar un módulo crea exactamente una versión candidate nueva cuyos bloques no relacionados son
   **idénticos** a los de la versión anterior (verificable por diff de `prompt_blocks`).
5. Publicar deja una sola versión `published`; n8n (query simulada) resuelve esa versión.
6. Rollback restaura la versión anterior en un paso y queda auditado.
7. Toda edición/publicación/rollback existe en `bre.audit_logs` con actor, módulo y before/after.
8. Un usuario de otra organización o un operador recibe rechazo server-side en todas las acciones.

## 11. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Un cambio de settings rompe el flujo conversacional | Bot responde mal en producción | Regeneración determinística + advertencias IA + preview del diff + publicación explícita + rollback en un clic |
| Borrador a medio editar llega al bot | Comportamiento inconsistente | Ciclo `candidate → published` real + query n8n por `status='published'` |
| Dos flujos de edición simultáneos (revisión técnica de Simplia vs. settings del negocio) | Pisado de cambios | Gating D5: settings solo tras activación; `save_prompt_candidate` solo en `ready_for_technical_review` |
| Backfill incorrecto deja un negocio sin versión publicada | Bot sin prompt | Fallback transitorio de la query n8n a última candidate + verificación SQL por proyecto antes del cambio de query |
| Plantilla editada introduce `{{ }}` inválido | Bot imprime placeholders o pregunta lo ya respondido | Validación server-side que rechaza expresiones `$json.<campo-del-lead>` (regla `N8N_WORKFLOW.md` §4.2) |
| Cambios de embudo/notificaciones sin efecto esperado en n8n | Confusión del cliente | Documentar qué consume n8n y cuándo (§4.3, §8); no prometer en UI lo que n8n aún no lee |

## 11.1 Disponibilidad del bot: kill switch + horario de atención

Ampliación de alcance (2026-07-24). A diferencia de los 8 módulos del §3, estas dos reglas son
**runtime puro**: las evalúa n8n en cada mensaje entrante, nunca el modelo — por eso **no** pasan
por el ciclo `candidate → published → archived` ni generan una nueva `prompt_version`; se aplican
de inmediato al guardar.

- **Kill switch** (`bre.projects.bot_enabled`, default `true`): un interruptor en la sección Bot que,
  al apagarse, hace que el asistente no responda absolutamente ningún mensaje hasta reactivarse.
  Requiere confirmación explícita (modal) antes de apagar.
- **Horario de atención** (`bre.service_hours`, una fila opcional por proyecto): rangos configurables
  **por cada uno de los 7 días de la semana individualmente** (desde 2026-07-30 — antes lunes-viernes
  era un solo bloque; se separó porque un negocio necesitaba poder cerrar un día puntual o darle un
  horario distinto a cada día), cada uno con su propio switch de activación, más zona horaria. Fuera
  del rango configurado para ese día, el bot no responde hasta la siguiente franja habilitada. Si el
  negocio nunca configura esta sección, **no se aplica ninguna restricción** (comportamiento actual
  preservado) — evita silenciar retroactivamente negocios ya en producción.

Ambas reglas viven en el nodo Code **`activation schedule`**, que **ya existía** en los dos workflows
de n8n (citas y reuniones) justo después de `Variables` y antes del agente conversacional, con una
regla hardcodeada (no configurable). Se reemplazó esa regla por una que lee `bot_enabled`/
`service_hours` — el nodo `IF` que decide si el flujo continúa o no hace nada
(`Does it meet the schedule?`) no necesitó ningún cambio, porque ya leía el booleano `allow` que
`activation schedule` produce. Instrucciones exactas de copy-paste para el cambio manual en la UI de
n8n: `N8N_WORKFLOW.md`, sección 9 (gate original) y sección 9.1 (upgrade a 7 días individuales).

**UI (2026-07-30)**: dentro de la sección Bot de `/ajustes`, el kill switch y el horario de atención
viven en un bloque propio, **"Disponibilidad del bot"**, separado visualmente y por texto de la
**"Configuración del asistente"** (versión, objetivo y los 9 módulos del §3, incluida la pestaña
"Agenda"). Es una separación deliberada: "Disponibilidad" decide **si/cuándo** el asistente contesta
en absoluto (infraestructura, efecto inmediato, nunca pasa por `prompt_versions`); "Configuración"
decide **qué dice y cómo se comporta** cuando sí contesta (contenido versionado). La pestaña "Agenda"
tiene su propio "horario semanal" — un dato conversacional que el asistente usa para explicarle al
lead su disponibilidad de citas/reuniones — que **no tiene ninguna relación** con el horario de
atención de esta sección; no deben confundirse ni fusionarse. El bloque "Disponibilidad del bot"
además muestra un estado en vivo ("Ahora mismo son las HH:MM del `<día>` en `<timezone>` — el bot
está/no está respondiendo"), calculado con la misma lógica día-por-día que evalúa `activation
schedule` en n8n (`computeServiceHoursLiveStatus` en `src/features/settings/domain/botSettings.ts`),
para que nunca diverja de lo que el bot realmente hace.

## 12. Fases de implementación

| Fase | Alcance | Entregable |
|---|---|---|
| B | Sidebar: «Campañas» + «Integraciones» como "Próximamente" (solo admins) | Placeholders visibles |
| C | `/ajustes` shell + Cuenta + Notificaciones + habilitar ítem del sidebar | Ajustes funcional sin Bot |
| D | Sección Bot completa: settings editables, regeneración controlada, publicación, rollback, backfill y query n8n | Fase 5 de Onboarding Break cerrada |

El estado real por fase se lleva en [ESTADO_Y_PENDIENTES_AJUSTES.md](./ESTADO_Y_PENDIENTES_AJUSTES.md).
