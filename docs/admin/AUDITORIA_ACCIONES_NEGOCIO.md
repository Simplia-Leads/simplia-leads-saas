# Auditoría interna de clicks y trazabilidad — Registro de cambios de negocio

**Versión:** 1.2
**Fecha:** 2026-12-29
**Estado:** Desplegado en producción y verificado end-to-end (sin navegador, sesión minteada vía Auth Admin API — ver §7).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.2 | 2026-12-29 | `/ajustes/actividad` por temas (§«Temas de Actividad»): un módulo por tema, filtrado en el servidor y 20 por página. En el entorno de pruebas hasta «a producción». |
| 1.1 | 2026-12-27 | `onboarding-bre-api` se audita en un solo punto (§3 bis): 32 acciones que escribe una persona, con «a nombre de» cuando la hace Simplia. Decisión del dueño: Simplia actúa como el administrador que elige, también en la configuración inicial. |
| 1.0 | 2026-08-28 | Primera versión: tabla `public.organization_action_log`, helper `auditedAction()`, instrumentación de 16 acciones de autoservicio en `organization-integrations-api` y `payments-onboarding-api`, vista cliente `/ajustes/actividad`, vista portal `/admin` → Seguridad → Auditoría → "Negocios". Corrige de paso un bug preexistente en `list_audit_events` (ver §8). |

## 1. Por qué existe

Antes de esta fase existían dos clases de auditoría, ninguna de las cuales cubría lo que el negocio hace dentro de su propia cuenta:

- **`public.audit_events`** (`docs/admin/RBAC_INTERNO_SIMPLIALEADS.md`) — auditoría del **staff interno de Simplia** (asignar roles, break-glass, aprobaciones, view-as). RLS solo la puede leer `platform_owner`/`security_admin`/`auditor`.
- **Tablas angostas por feature** (`lead_sql_classifications`, `lead_appointment_status_events`, `lead_qualifying_answers`, `support_ticket_updates`) — auditan datos de negocio generados por el **bot** o por el flujo de soporte, no acciones que un usuario humano del negocio ejecuta en la app (configurar Chatwoot, conectar un canal, subir un comprobante de pago).

No existía ningún mecanismo genérico de "quién hizo clic en qué, cuándo" para usuarios de negocio. Esto le sirve a Simplia para entender en qué punto está un cliente sin tener que preguntarle, y le sirve al negocio para ver su propio historial y para que, si un cliente dice que no hizo algo (o que sí lo hizo y no aplicó), haya un registro verificable.

## 2. Diseño de datos

Nueva tabla `public.organization_action_log` (migración `20260829120000_organization_action_log.sql`), **no** una extensión de `audit_events` — mezclarlas rompería la frontera ya documentada en `supabase/functions/_shared/audit-log.ts`. Sigue el mismo patrón insert-only ya establecido por `lead_sql_classifications`: sin `update`/`delete`, RLS de solo lectura.

Columnas: `organization_id`, `actor_user_id`, `actor_role` (rol del actor al momento de la acción), `source` (Edge Function que la escribió), `action` (código de acción, ej. `save_chatwoot_credentials`), `resource_type`/`resource_id`, `previous_value`/`new_value` (jsonb — **nunca** el body crudo de la request, ver §3), `result` (`success`/`failure`/`denied`), `error_message`, `ip`, `user_agent`, `correlation_id`, `duration_ms`, `created_at`, y `on_behalf_of_user_id` (2026-12-01): el miembro a cuyo nombre actuó Simplia con «Entrar como administrador». `actor_user_id` sigue siendo quien pulsó; Actividad muestra «Simplia, en nombre de X» y las métricas acreditan al miembro (`docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md` §3 bis).

RLS (`organization_action_log_read`): `check_is_platform_admin() OR is_organization_member(organization_id)` — el propio negocio ve sus filas, Simplia ve todas. Solo `service_role` puede insertar.

## 3. Backend — `auditedAction()` y la regla de no loguear secretos

`supabase/functions/_shared/organization-action-log.ts` expone `logOrgActionEvent()` (nunca lanza, mismo principio que `logAuditEvent()`) y `auditedAction(ctx, run)`: envuelve la rama de una acción ya existente, cronometra, clasifica el resultado por el status code de la respuesta (401/403 → `denied`, cualquier otro !ok → `failure`, 2xx → `success`) y registra el evento sin cambiar el comportamiento HTTP.

**Regla de seguridad explícita en el archivo**: `previousValue`/`newValue` nunca deben contener tokens, API keys ni secretos crudos — cada llamador arma un resumen explícito de campos seguros (ej. `{ accountId }`, nunca `{ apiToken }`). Es responsabilidad de quien instrumenta una acción nueva, no algo que el helper valide automáticamente.

### Alcance de la Fase 1 (deliberadamente acotado)

Instrumentadas como referencia, **no todas las acciones de autoservicio del proyecto**:

- `organization-integrations-api` (11 acciones): `save_chatwoot_credentials`, `save_pending_meta_ads`, `save_pending_meta_capi`, `save_google_calendar_credential`, `save_bot_openai_key`, `request_activation`, `create_telegram_channel`, `create_website_channel`, `create_whatsapp_channel`, `reconnect_channel`, `delete_channel`.
- `payments-onboarding-api` (5 acciones, **no 8** — ver nota): `start_recurring_payment`, `upload_recurring_proof`, `submit_recurring_for_review`, `prepare_recurring_payphone_payment`, `confirm_recurring_payphone_payment`.

**Nota sobre el alcance revisado**: el plan original también proponía instrumentar `create_manual_bank_payment`/`upload_payment_proof`/`submit_payment_for_review`. Al implementar se confirmó que esas tres son parte del flujo **público de checkout pre-registro** (`MEMBER_ACTIONS` no las incluye; operan por `token` de `checkout_intents`, sin `member`/`profile` autenticado) — no encajan en el modelo de `organization_action_log`, que asume un actor autenticado dentro de una organización ya existente. Quedan fuera de la Fase 1 a propósito; si en el futuro se quiere auditar el checkout público, necesita un diseño distinto (actor nulo, organización potencialmente nula).

### 3 bis. `onboarding-bre-api`: un solo punto de auditoría (2026-12-27)

Esta función tiene decenas de acciones en un mismo `serve`, así que no se envolvió rama por rama: `serve` llama a `handleOnboardingRequest(req, trail)` y, **después de responder**, a `recordOnboardingAction(trail, response)`.

- **Qué se registra:** solo las acciones de `ONBOARDING_AUDITED_ACTIONS` (`_shared/onboarding-audit.ts`), que son las 32 que escribe una persona: fuentes, objetivo, sedes, agenda, estilo, preguntas, catálogo, campos del lead, opciones de conversación, publicar o revertir el asistente, encenderlo o apagarlo, el horario, y la configuración del asistente.
- **Qué no:** las lecturas y lo que hace el worker o el sistema van en `ONBOARDING_UNAUDITED_ACTIONS`, cada una con su motivo. `tests/features/onboardingAudit.test.mjs` falla si una acción nueva no está en exactamente una de las dos listas, o si una auditada no tiene su etiqueta en español.
- **La fila:** `source = 'onboarding-bre-api'`, `action` = el código de la acción, el negocio del proyecto **que `assertProjectAccess` ya autorizó** (`trail.project`; nunca el `projectId` del cuerpo, que dejaría escribir en la Actividad de otro negocio con un UUID ajeno; sin proyecto, el negocio propio o el de la vista, y Simplia sin vista no registra), `resource_type` `project` u `organization` y el resultado según el estado de la respuesta (como `auditedAction()`). **Sin datos crudos**: ni el texto de las preguntas ni el catálogo.
- **«A nombre de»:** si la hizo Simplia y el encabezado `x-acting-for-user` es un administrador activo de ese negocio (`ACTING_FOR_ROLES`), va en `on_behalf_of_user_id` y Actividad dice «Simplia, en nombre de Propietario». La barra de la configuración inicial (`OnboardingAdminBar`) lo pone también con «Ver onboarding», sin «Entrar como administrador».
- **Nunca bloquea:** un error al registrar va a `console.error` y la respuesta sale igual.

**Extender a más Edge Functions** (`support-api`, `marketing-api`, el resto de `payments-onboarding-api`) es trabajo de una fase futura — el patrón (`auditedAction()` envolviendo la rama existente) ya es reutilizable, solo falta aplicarlo acción por acción.

## 4. Vista cliente — `/ajustes/actividad`

Nueva sección "Actividad" en Ajustes (`ActivityLogSection.tsx`), visible a **todos los roles** (como "Cuenta" — es autoservicio de transparencia, no requiere permisos de administración). Lee `organization_action_log` directamente vía RLS (`src/infrastructure/supabase/OrganizationActionLogClient.ts`), sin pasar por una Edge Function — la RLS ya acota a la organización del usuario autenticado. La pantalla va por temas y muestra 20 filas por página: ver §«Temas de Actividad».

## 5. Vista portal — `/admin` → Seguridad → Auditoría → "Negocios"

`SecurityTab.tsx`'s pestaña "Auditoría" ahora tiene dos sub-pestañas: "Staff" (`AuditLogPanel.tsx`, ya existía) y "Negocios" (`OrganizationActionLogPanel.tsx`, nuevo). Filtros: organización, actor, acción, tipo de recurso, resultado, rango de fechas. Visor de diferencias simple (`buildActionDiff()`, `src/domain/audit/actionDiff.ts`) entre `previous_value`/`new_value`. Backend: acción `list_organization_action_log` en `internal-admin-api`, gateada con la capacidad ya existente `view_audit_log` (sin capacidad nueva).

## 6. Etiquetas legibles

`src/domain/audit/organizationActionLabels.ts` (`actionLabel()`) traduce cada código de acción a español para ambas vistas. Espejo Deno en `_shared/organization-action-labels.ts` (Deno no importa de `src/`), paridad forzada por `tests/features/organizationActionLabelsParity.test.mjs`.

## 7. Verificación realizada

Sin navegador disponible en este entorno — mismo patrón que `scripts/regenerate_bot_version.mjs`: sesión minteada vía `admin.auth.admin.generateLink` + `verifyOtp` (ningún correo real se envía), contra **Test 3 Leads SaaS** (`organization_id d9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7`) como negocio de prueba real, y una cuenta `platform_owner` real para el lado del portal. Verificado en producción:

1. `request_activation` (llamada idempotente, Test 3 ya estaba activado — sin efectos secundarios reales) → aparece una fila nueva en `organization_action_log` con `source`, `action`, `resource_type`, `result`, `new_value` correctos.
2. El propio negocio ve esa fila vía RLS directa (rol `authenticated`, sin service role).
3. El mismo negocio, consultando otra organización, recibe 0 filas sin error de RLS.
4. El portal interno (`internal-admin-api`, `list_organization_action_log`) como `platform_owner` ve la fila filtrando por `organizationId`.
5. Un usuario de negocio recibe 403 al intentar usar `internal-admin-api`.

## 8. Bug preexistente encontrado y corregido en el camino

Verificando el punto 4 de arriba, `list_organization_action_log` devolvía siempre `total: 0` pese a existir la fila. Causa: el body de la request (`{ action: "list_organization_action_log", organizationId, ... }`) usa `action` como campo de **despacho** (qué acción de la Edge Function ejecutar) — y el código, copiado del patrón ya existente de `listAuditEvents`, leía `body.action` de nuevo como **filtro** de código de acción, filtrando accidentalmente por `action = "list_organization_action_log"` (o `"list_audit_events"`), que ninguna fila real tiene nunca.

Al verificar, se confirmó que **`listAuditEvents` (el panel "Staff" de Auditoría, ya en producción desde la Fase A del RBAC interno) tenía el mismo bug y llevaba mostrando 0 eventos desde que existe**, pese a haber 20 filas reales en `audit_events`. Corregido en ambas funciones: el filtro de código de acción ahora viaja en un campo separado, `actionFilter`, tanto en el body de la request (`internal-admin-api/index.ts`) como en los clientes (`src/infrastructure/supabase/InternalAdminClient.ts`, `listAuditEvents()`/`listOrganizationActionLog()` traducen su parámetro público `action` a `actionFilter` internamente). Verificado en producción tras el fix: `list_audit_events` devuelve `total: 20` (antes: `0`).

**Lección para código futuro en estas Edge Functions basadas en dispatch por `body.action`**: cualquier función de listado que acepte un filtro por "código de acción" debe nombrarlo distinto de `action` a secas, o colisiona con el campo de despacho.

## 9. Qué queda fuera de esta fase (backlog)

- Extender `auditedAction()` a las Edge Functions restantes (`support-api`, `marketing-api`, resto de `payments-onboarding-api`).
- Exportar/CSV desde el portal.
- Cruce con `OrgFilter` (click-through desde Suscripciones a la auditoría de esa organización, mismo patrón que Facturas/Activaciones).
- Retención/purga de `organization_action_log` (hoy crece sin límite, igual que `audit_events`).

## Acciones sobre leads (2026-11-27) y quien las ve

Hasta esa fecha el registro cubria configuracion, integraciones, pagos y campanas: **ninguna accion
sobre un lead**. Cambiar la etapa de un lead -la accion mas frecuente del producto- era anonima, y el
checkbox de seguimiento manual no escribia nada en ninguna parte.

Ahora las registra `chatwoot-proxy` (`supabase/functions/chatwoot-proxy/leadActions.ts`), con
`resource_type = 'lead'`: responder, cambiar la etapa, el checkbox de seguimiento manual, editar los
datos del lead y editar el contacto. En `new_value` van `lead_asignado_a` y `atendio_lead_ajeno`, que
es la fila que dice «Lukas hizo esto en un lead de Paolo».

**Por que en el proxy y no en el navegador.** Dos razones, y la segunda es la decisiva: el cliente
elegiria el valor del actor, y sobre todo **es a prueba de omision** — la fila se escribe pase lo que
pase, no porque el front se acuerde de pedirlo. Nunca se guarda el contenido de un mensaje ni los
valores de los campos del cliente, solo su longitud y los nombres de los campos.

**Quien lo ve** (mig. `20261130100000`): el dueno, `company_admin`, `project_admin` y
`platform_admin`, todo. Cualquier otro miembro, las acciones sobre leads mas las suyas propias — sin
eso un asesor se encontraria los movimientos de pagos y credenciales del dueno al entrar a ver quien
atendio que.

La pantalla `/ajustes/actividad` muestra la columna «Quien» desde el 2026-11-30; antes pedia
`actor_user_id` y lo descartaba, porque `user_profiles` tiene RLS de «solo yo» y hacia falta
`public.organization_member_names` para resolver el nombre de un companero.

## Temas de Actividad (2026-12-28)

`/ajustes/actividad` muestra un tema a la vez, como las demás secciones de Ajustes (pedido del dueño; `docs/ajustes/README.md` §«Módulos de cada sección»). Los temas son «Todo», «Leads», «Equipo», «Asistente de Ventas», «Canales e integraciones», «Campañas» y «Facturación», con el tema abierto en `?modulo=`.

- **Cada acción va en un solo tema:** `ORGANIZATION_ACTION_CATEGORY_CODES` en `src/domain/audit/organizationActionCategories.ts`.
  - Vive aparte de `organizationActionLabels.ts` a propósito: ese archivo es copia exacta del de Deno, y el servidor no necesita los temas.
  - **Una acción nueva necesita su tema**, o solo aparece en «Todo». `tests/domain/organizationActionCategories.test.mjs` falla si una acción con etiqueta no tiene tema.
- **El tema filtra en el servidor.** `listMyOrganizationActions(orgId, { limit, offset, actions })` agrega `.in('action', …)`, así el total y las páginas son las del tema y no las de todo el registro. Solo se consulta el tema abierto.
- **20 filas por página:** `buildServerPageState` + `TablePaginationControls` (`docs/architecture/PAGINACION_DE_LISTAS.md`). Cambiar de tema vuelve a la página 1. Si el total baja, se pasa a la última página que existe.
- **Quien no ve todo el registro tiene solo «Todo», «Leads» y «Equipo».** Son todos los roles salvo propietario, administrador del negocio, administrador del proyecto y Simplia.
  - El motivo: la RLS solo les entrega las acciones sobre leads y las suyas propias (§«Acciones sobre leads»), así que los demás temas les saldrían vacíos (`LIMITED_ACTIVITY_CATEGORIES`).
  - `hasFullActivityAccess` (`src/features/settings/model/settingsModules.ts`) repite los roles de la política `organization_action_log_read`. `tests/features/settingsModules.test.mjs` los compara con la última migración que la define: si la política cambia de roles, la prueba lo avisa.
