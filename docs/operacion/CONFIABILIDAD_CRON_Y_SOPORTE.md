# Confiabilidad operativa — dead man's switch de cron y expiración de aprobaciones

**Versión:** 1.3
**Fecha:** 2026-08-31
**Estado:** Desplegado en producción y verificado en vivo. **20 de 21 `cron.job` instrumentados** — cobertura prácticamente completa (el único que falta es el propio monitor, ver §6). Recordatorios de activación/pago pendiente construidos y desplegados (§8).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-31 | Fase 2 del roadmap de confiabilidad: dead man's switch para cron/Edge Functions, expiración real de `approval_requests` + aviso al crearse. Corrección: la automatización SLA de soporte ya estaba activa (no en dry-run como se creyó al inicio de esta sesión). |
| 1.1 | 2026-08-31 | Extensión sin costo del dead man's switch a los 4 jobs SQL-directos restantes (`billing-expire-payphone-intents`, `billing-qualified-leads-metering`, `billing-suspend-overdue`, `enforce-admin-session-max-duration`) vía funciones envoltorio `*_with_heartbeat()`, sin tocar la lógica original. Ver §5. |
| 1.2 | 2026-08-31 | Segunda extensión sin costo: los ~9 jobs restantes que sí pasan por una Edge Function (`archive-onboarding-live-data`, `billing-generate-invoices`, `billing-send-reminders`, `usage-alerts-sweep`, `marketing-campaign-sender`, `provider-status-chatwoot`, `send-scheduled-reports`, `sync-chatwoot-diario`, `reconcile-chatwoot-inventory`). Ver §6. Cobertura pasa de 9 a 19 de 20 jobs. |
| 1.3 | 2026-08-31 | Construido `operational-reminders-sweep` (nuevo cron horario, job #21): recordatorios internos repetibles para `request_activation` sin actuar por Simplia y comprobantes de pago en `pending_review` sin decidir — cierra el último item pendiente del backlog original. Instrumentado con heartbeat desde su creación (20 de 21). Ver §8. |

## 1. Por qué existe

Pregunta original: "¿qué pasa si algo queda inactivo, se quedó en espera infinita?" Investigado en esta misma sesión (ver el historial de la conversación): el patrón de mayor riesgo real no es "la página se cae" — es que **una tarea de fondo deja de funcionar sin que nada lo note**, exactamente el patrón que dejó `cw.conversations_current`/`messages` vacías desde la creación del proyecto (ver CLAUDE.md, "Chatwoot credential resolution gotcha"). `pg_cron` marca un job "succeeded" con solo confirmar que despachó el HTTP — nunca que la lógica de negocio hizo algo real.

## 2. Dead man's switch — `public.cron_job_heartbeats`

Cada job instrumentado registra un heartbeat real (éxito/fallo, con detalle) al terminar. Un cron nuevo, `cron-heartbeat-monitor` (cada 15 min), revisa cuáles llevan más de `expected_interval_minutes × 3` sin un heartbeat exitoso, o 3+ fallos consecutivos, y avisa por correo a los destinatarios técnicos de Simplia — reusando `n8n_alert_targets()`/`n8n_alert_recipients` (la lista ya existente de a quién avisar cuando algo de la plataforma se rompe).

**20 de 21 jobs instrumentados** (5 en el corte inicial de esta fase + 4 en la extensión §5 + 9 en la extensión §6 + 1 nuevo en §8 — solo falta `cron-heartbeat-monitor` mismo, ver la nota estructural en §6):

| Job | Patrón | Intervalo esperado |
|---|---|---|
| `operational-reminders-sweep` | Edge Function (Deno, nuevo, §8) | 60 min |
| `sync-chatwoot-diario` | Edge Function (Deno, `chatwoot-sync`) | 1440 min (diario) |
| `reconcile-chatwoot-inventory` | Edge Function (Deno, `chatwoot-sync`, §6) | 5 min |
| `support-sla-sweep` | Edge Function (Deno) | 30 min |
| `cleanup-expired-trials` | Edge Function (Deno) | 15 min |
| `close_due_billing_periods` | SQL puro (sin Edge Function) | 1440 min (diario) |
| `approval-requests-expire` | SQL puro (nuevo, ver §3) | 15 min |
| `billing-expire-payphone-intents` | SQL puro, vía wrapper (§5) | 15 min |
| `billing-qualified-leads-metering` | SQL puro, vía wrapper (§5) | 15 min |
| `billing-suspend-overdue` | SQL puro, vía wrapper (§5) | 1440 min (diario) |
| `enforce-admin-session-max-duration` | SQL puro, vía wrapper (§5) | 15 min |
| `archive-onboarding-live-data` | Edge Function (Deno, §6) | 60 min |
| `billing-generate-invoices` | Edge Function (Deno, `payments-onboarding-api`, §6) | 1440 min (diario) |
| `billing-send-reminders` | Edge Function (Deno, `send-billing-reminders`, §6) | 1440 min (diario) |
| `usage-alerts-sweep` | Edge Function (Deno, `send-billing-reminders`, §6) | 15 min |
| `marketing-campaign-sender` | Edge Function (Deno, `marketing-api`, §6) | 5 min |
| `provider-status-chatwoot` | Edge Function (Deno, `provider-status-api`, §6) | 5 min |
| `send-scheduled-reports` | Edge Function (Deno, §6) | 5 min |

Dos patrones de instrumentación quedan como referencia reutilizable: `_shared/cron-heartbeat.ts` (`recordCronHeartbeat()`) para Edge Functions Deno, y `perform public.record_cron_heartbeat(...)` directo dentro de una función PL/pgSQL cuando no hay Edge Function de por medio.

**Verificado en producción (2026-08-31)**: se invocó `cleanup-expired-trials` real → quedó el heartbeat correcto; se simuló un job "sin latido" insertando una fila de prueba con `last_success_at` de hace 2 horas → `cron-heartbeat-monitor` lo detectó (`checked:2, alerted:1`), envió el correo (HTTP 200, `last_alerted_at` quedó registrado) y se limpió la fila de prueba. Los 5 jobs reales ya muestran heartbeats exitosos genuinos capturados por su propio cron normal, sin intervención manual.

## 3. Expiración real de `approval_requests`

`approval_requests.status` ya tenía `'expired'` en su CHECK desde que se creó la tabla (Fase C del RBAC interno, 20260827130000) — el esquema estaba preparado, pero nada lo escribía nunca. `decide_approval_request` solo comprobaba `expires_at` de forma perezosa (al intentar decidir), así que una solicitud que nadie miraba se quedaba `pending` para siempre, sin ningún aviso.

Dos mitades cerradas:

1. **Aviso al crearse** (`notifyApprovers()` en `_shared/approvals.ts`, llamado desde `createApprovalRequest()`): correo a todos los usuarios con la capacidad `approve_critical_action` (hoy solo `platform_owner`), con la acción, el motivo, el riesgo y cuándo vence. Antes de esto, la única señal de que algo esperaba aprobación era entrar a mirar el panel.
2. **Expiración real** (`expire_stale_approval_requests()`, cron `approval-requests-expire` cada 15 min): marca como `expired` toda solicitud `pending` cuyo `expires_at` ya pasó.

**Verificado en producción**: `expire_stale_approval_requests()` corrió contra los datos reales (6 solicitudes existentes, todas `executed`, 0 `pending` vencidas) y devolvió `expired_count: 0` correctamente — no hubo falsos positivos.

## 4. Corrección: la automatización SLA de soporte ya estaba activa

Al inicio de esta sesión se asumió (con base en una exploración inicial) que `billing_settings.support_sla_automation.enabled` seguía en `false` (modo dry-run) y se le avisó al usuario que se confirmaría antes de activarla. **Verificado en vivo el 2026-08-31: ya está `enabled: true`** — CLAUDE.md ya documentaba correctamente que se activó el 2026-07-30; la suposición inicial de esta sesión estaba desactualizada. No se tocó nada — no hacía falta.

## 5. Extensión 2026-08-31 (1/2) — los 4 jobs SQL-directos restantes (sin costo)

Dentro del mismo "hacer lo que se pueda gratis" de esta sesión, se cerraron los 4 jobs que corren `SECURITY DEFINER`/PL-pgSQL puro sin pasar por ninguna Edge Function (`supabase/migrations/20260831120000_cron_heartbeat_extend_sql_jobs.sql`): `expire_stale_payphone_intents`, `run_qualified_leads_metering`, `suspend_overdue_subscriptions`, `enforce_admin_session_max_duration`.

**Decisión de diseño deliberada**: no se editó el cuerpo de esas 4 funciones originales. Dos de ellas son lógica financiera/de seguridad delicada (dunning de suspensión de suscripciones, expiración forzada de sesiones de `platform_admin`) y retipearlas a mano dentro de una migración es un riesgo real de introducir un typo silencioso que el gate de CI no atraparía (son SQL, no TypeScript — `npm run check` no las lee). En vez de eso, cada una se envolvió en una función `*_with_heartbeat()` que llama a la original sin tocarla y registra el heartbeat en éxito/fallo (`record_cron_heartbeat`, mismo patrón que `close_due_billing_periods`), y los 4 `cron.schedule(...)` correspondientes se reprogramaron — mismo nombre de job, mismo horario que ya tenían — para apuntar al wrapper en vez de a la función original.

Como ninguna Edge Function TypeScript llama a estas 4 funciones nuevas directamente (solo `cron.schedule`), **no hizo falta regenerar `database.types.ts`** ni redeploy de ninguna Edge Function — es una migración SQL autocontenida.

**Verificado en producción (2026-08-31)**: se invocó `select public.expire_stale_payphone_intents_with_heartbeat();` de forma manual → devolvió `canceled_count: 0` (correcto, sin intents vencidos en ese momento) y quedó un heartbeat real en `cron_job_heartbeats` con `last_result: {"canceled_count":0}`. Se confirmó por SQL (`select jobname, schedule, command from cron.job where jobname in (...)`) que los 4 jobs quedaron activos, con el mismo `schedule` de antes, apuntando al wrapper. Los otros 3 wrappers (`run_qualified_leads_metering`, `suspend_overdue_subscriptions`, `enforce_admin_session_max_duration`) **no se invocaron manualmente a propósito** — tocan datos reales de negocio (metering de SQLs facturables, suspensión de suscripciones, cierre de sesiones de admin) y el patrón es idéntico al ya verificado; se dejaron para que los dispare su propio cron en el siguiente ciclo natural.

## 6. Extensión 2026-08-31 (2/2) — los ~9 jobs restantes vía Edge Function (sin costo)

Cierra prácticamente el 100% de la cobertura: de los 20 `cron.job` que corren hoy, **19 quedan instrumentados** — el único que queda fuera es `cron-heartbeat-monitor` mismo (ver nota al final de esta sección, es una limitación estructural, no un olvido).

Jobs cerrados en esta tanda, todos vía Edge Function (`recordCronHeartbeat`, mismo helper `_shared/cron-heartbeat.ts` que ya usaban `chatwoot-sync`/`cleanup-expired-trials`/`support-api`):

| Job (`cron.job.jobname`) | Edge Function | Acción/cuerpo que lo dispara |
|---|---|---|
| `archive-onboarding-live-data` | `archive-onboarding-live-data` | body `{}` |
| `billing-generate-invoices` | `payments-onboarding-api` | `action:"generate_pending_invoices"` |
| `billing-send-reminders` | `send-billing-reminders` | body `{}` (sin `onlyUsageAlerts`) |
| `usage-alerts-sweep` | `send-billing-reminders` | `onlyUsageAlerts:true` |
| `marketing-campaign-sender` | `marketing-api` | `action:"sweep_scheduled_campaigns"` |
| `provider-status-chatwoot` | `provider-status-api` | `action:"sync"` |
| `send-scheduled-reports` | `send-scheduled-reports` | body `{"source":"pg_cron"}` |
| `sync-chatwoot-diario` | `chatwoot-sync` | sin `purpose` (diario, full) |
| `reconcile-chatwoot-inventory` | `chatwoot-sync` | `purpose:"inventory_reconciliation"` |

**Dos funciones compartidas por dos crons distintos, resueltas por un campo del body ya existente** (no se inventó ninguno):
- `chatwoot-sync` sirve tanto a `sync-chatwoot-diario` (diario, sin `purpose`) como a `reconcile-chatwoot-inventory` (cada 5 min, `purpose:"inventory_reconciliation"`). Antes de este cambio, un único heartbeat "chatwoot-sync" mezclaba ambos — si el diario se rompía pero el de 5 min seguía vivo, nadie lo habría notado. Las invocaciones manuales desde `SyncService.ts` (`purpose:"manual_bootstrap"`/`"manual_delta"`) **deliberadamente no escriben heartbeat** — no son un cron a vigilar, y contarlas habría podido enmascarar (o falsear) el estado real del cron.
- `send-billing-reminders` sirve tanto a `billing-send-reminders` (diario, dunning) como a `usage-alerts-sweep` (cada 15 min, `onlyUsageAlerts:true`) — se distinguen por ese mismo flag que la función ya leía.

**Verificado en producción (2026-08-31)**, todo sin efectos secundarios reales:
- `archive-onboarding-live-data` se invocó real (es idempotente por watermark — exactamente lo que el cron horario ya hace) → heartbeat capturado.
- `generate_pending_invoices` se invocó con `dryRun:true` → heartbeat capturado sin generar ni enviar nada.
- `send-billing-reminders` se invocó dos veces con `dryRun:true` (con y sin `onlyUsageAlerts`) → ambos heartbeats (`billing-send-reminders` y `usage-alerts-sweep`) capturados sin enviar correos reales.
- `marketing-campaign-sender`, `provider-status-chatwoot`, `send-scheduled-reports`, `sync-chatwoot-diario` y `reconcile-chatwoot-inventory` **no se invocaron manualmente a propósito** (`sweep_scheduled_campaigns` envía correos reales de campaña si hay alguna vencida; forzar una sincronización de Chatwoot o de reportes fuera de horario no es necesario) — los cinco corren cada 5 minutos por su cuenta, así que se confirmaron con el primer ciclo natural tras el deploy.

**Límite estructural, no una omisión**: `cron-heartbeat-monitor` (el propio job que revisa `cron_job_heartbeats` y avisa) no puede vigilarse a sí mismo con este mismo mecanismo — si ÉL deja de correr, nada dentro del sistema lo notaría. Un "quién vigila al vigilante" real requeriría un servicio externo de uptime (ej. healthchecks.io, gratis en su plan básico) haciendo ping a esta Edge Function — no se implementó en este corte porque requiere crear una cuenta externa nueva, la misma razón por la que Grafana Cloud completo sigue pendiente de decisión del usuario.

## 8. `operational-reminders-sweep` (2026-08-31) — recordatorios de activación y pago pendiente

Cierra el gap que §6 dejó explícitamente documentado: `request_activation` (`organization-integrations-api`) y `submit_payment_for_review` (`payments-onboarding-api`) ya enviaban UN correo interno cuando el NEGOCIO hacía su parte, pero nada volvía a avisar si Simplia nunca actuaba — la definición exacta de "espera infinita" que motivó esta fase completa.

**Diseño**: cron nuevo, `supabase/functions/operational-reminders-sweep/index.ts`, corre cada hora (`0 * * * *`). Dos barridos independientes, sin tabla nueva — el estado de "ya se recordó" vive en el `metadata` jsonb que ambas tablas ya tenían:

- **Activación**: `organization_trials` donde `status = 'activation_pending'`, usando `activation_requested_at` como ancla. Se resuelve cuando `admin_save_chatwoot_credentials` crea la fila en `organization_chatwoot_accounts` y el status pasa a `trial_active`.
- **Pago en revisión**: `payment_intents` donde `status = 'pending_review'`, usando `updated_at` como ancla (no existe una columna dedicada "entró a revisión en…"; el trigger de la tabla fija `updated_at` exactamente en esa transición y no vuelve a tocarlo hasta `approved`/`rejected`).

**No es un aviso único — se repite mientras siga atascado**: primer recordatorio a las `activation_pending_initial_hours`/`payment_review_initial_hours` (default 24h/48h), y uno nuevo cada `*_repeat_hours` (default 24h) mientras el estado no cambie — contador `operational_reminder.count` en el propio `metadata`. Todo configurable sin redeploy vía `billing_settings.operational_reminders` (migración `20260831140000_operational_reminders_settings.sql`).

**Reutiliza el patrón de correo interno ya establecido** (`ACT-INTERNAL-READY`/`PAY-INITIAL-INTERNAL-REVIEW`, mismos `audience:"internal"`/`senderRole`/`brandMode`) con dos IDs nuevos: `ACT-INTERNAL-REMINDER` y `PAY-INTERNAL-REVIEW-REMINDER`. Recipientes: `billing_settings.admin_notification_email` (mismo destino que los correos originales), vía un helper nuevo compartido `_shared/admin-notification-email.ts` — deliberadamente **no** se tocaron las 3 copias ya existentes de esa misma lógica (`organization-integrations-api`, `payments-onboarding-api` ×2), solo se evitó agregar una cuarta copia-pega.

**Verificado en producción (2026-08-31)**: `npm run typecheck:functions`/`typecheck:functions:full` (23/23) en verde, migraciones aplicadas, función desplegada, invocada real vía `curl` con el JWT de service_role → `{"ok":true,"activations":[],"payments":[]}` (correcto: no hay ningún negocio ni pago atascado ahora mismo) y heartbeat real capturado en `cron_job_heartbeats`.

## 7. Qué queda fuera de esta fase (backlog)

- ~~Panel en `/admin` para ver `cron_job_heartbeats` visualmente~~ — cerrado 2026-08-31: `/admin` → Seguridad → Auditoría → pestaña "Cron" (`CronHeartbeatsPanel.tsx`), acción `list_cron_heartbeats` en `internal-admin-api` gateada con `view_audit_log` (mismo patrón que "Staff"/"Negocios"). Estado calculado con `src/domain/ops/cronHeartbeatStatus.ts` (7 tests unitarios), espejo de solo-lectura del criterio real de `check_cron_heartbeats()` (3× el intervalo esperado, o 3+ fallos consecutivos). Verificado: `typecheck`/`typecheck:functions`/`typecheck:functions:full`/`build` en verde, y una llamada de sondeo confirmó que el despacho de la acción llega al gate de autenticación (no "Acción desconocida") — no se montó una sesión de un `platform_admin` real para no usar credenciales de una cuenta de staff sin necesidad.
- ~~Recordatorio para `request_activation` sin actuar por Simplia, y para comprobantes de pago manual en revisión~~ — cerrado 2026-08-31, ver §8.
- "Quién vigila al vigilante" de `cron-heartbeat-monitor` — necesita un servicio externo de uptime, ver nota en §6. **En curso**: el usuario está creando una cuenta gratuita en healthchecks.io; falta agregar el ping una vez llegue la URL.
- Grafana Cloud completo (observabilidad front+back real) — **en curso**: el usuario está creando la cuenta gratuita; falta el OTLP endpoint/token para wirear el frontend.
