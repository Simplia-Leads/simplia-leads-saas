# Confiabilidad operativa — dead man's switch de cron y expiración de aprobaciones

**Versión:** 2.2
**Fecha:** 2026-08-31 / 2026-09-01 / 2026-09-14 / 2026-09-30 / 2026-11-09 / 2026-12-09 / 2026-12-24 / 2026-12-29
**Estado:** Desplegado en producción y verificado en vivo. **28 de 28 `cron.job` cubiertos en cada entorno** (27 vía `cron_job_heartbeats`, y `cron-heartbeat-monitor` vía healthchecks.io). El 28.º, `lead-attend-reminder-sweep`, llegó a producción el 2026-12-29 (primer latido a las 20:41 UTC). `cronHeartbeatCoverage` falla si un cron nuevo no deja latido. Incidente de "thundering herd" del 2026-09-10/14 cerrado — ver §10. Retención de logs y alerta de capacidad de la base — ver §11.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-31 | Fase 2 del roadmap de confiabilidad: dead man's switch para cron/Edge Functions, expiración real de `approval_requests` + aviso al crearse. Corrección: la automatización SLA de soporte ya estaba activa (no en dry-run como se creyó al inicio de esta sesión). |
| 1.1 | 2026-08-31 | Extensión sin costo del dead man's switch a los 4 jobs SQL-directos restantes (`billing-expire-payphone-intents`, `billing-qualified-leads-metering`, `billing-suspend-overdue`, `enforce-admin-session-max-duration`) vía funciones envoltorio `*_with_heartbeat()`, sin tocar la lógica original. Ver §5. |
| 1.2 | 2026-08-31 | Segunda extensión sin costo: los ~9 jobs restantes que sí pasan por una Edge Function (`archive-onboarding-live-data`, `billing-generate-invoices`, `billing-send-reminders`, `usage-alerts-sweep`, `marketing-campaign-sender`, `provider-status-chatwoot`, `send-scheduled-reports`, `sync-chatwoot-diario`, `reconcile-chatwoot-inventory`). Ver §6. Cobertura pasa de 9 a 19 de 20 jobs. |
| 1.3 | 2026-08-31 | Construido `operational-reminders-sweep` (nuevo cron horario): recordatorios internos repetibles para `request_activation` sin actuar por Simplia y comprobantes de pago en `pending_review` sin decidir — cierra el último item pendiente del backlog original. Instrumentado con heartbeat desde su creación. Ver §8. |
| 1.4 | 2026-08-31 | **"Quién vigila al vigilante" CERRADO**: cuenta healthchecks.io creada (`gerencia@simpliaconsulting.com`), check `cron-heartbeat-monitor` (período 15 min, gracia 10 min), `cron-heartbeat-monitor/index.ts` pingea esa URL (Supabase secret `HEALTHCHECKS_PING_URL`) en éxito y en `/fail` explícito. Verificado con una invocación real (`checked:17, alerted:0`). Ver §6 (nota actualizada) y §9. |
| 1.5 | 2026-09-01 | **Corrección de conteo + auditoría de huérfanos, a pedido del usuario tras recibir una alerta real de `cron-heartbeat-monitor` sobre `chatwoot-sync`**. Investigado: la alerta era real pero de una falsa causa — al dividir `chatwoot-sync` en dos nombres (§6) la fila vieja quedó huérfana en `cron_job_heartbeats` y se venció sola horas después; borrada, documentado en §6. **De paso se encontró que las versiones 1.2-1.4 tenían mal el TOTAL de `cron.job`** ("20 de 21"/"21 de 21") — el conteo real, verificado en vivo (`select jobname from cron.job`), es **19 filas**, no 21. Los deltas relativos de cada extensión (cuántos jobs se sumaron en cada tanda) seguían siendo correctos; solo la suma final estaba mal. Auditoría completa contra `cron.job` en vivo: sin más huérfanos, sin destinos duplicados en Cloudflare (los intentos fallidos al descubrir el shape de la API de destinos OTLP, ver `Decision_Tecnica_Observabilidad_OpenTelemetry_2026-08-28.md` §9, nunca crearon nada — esperado, un `400` de validación no inserta fila), `check_cron_heartbeats()` devuelve `should_alert:false` en las 16 filas activas ahora mismo. Dos jobs diarios (`billing-suspend-overdue`, `sync-chatwoot-diario`) no tienen fila todavía porque no han corrido desde que su código cambió hoy — no son huérfanos, van a aparecer solos en su próxima corrida (~05:0x UTC). |
| 1.6 | 2026-09-14 | **Incidente "thundering herd" (correos "job(s) sin latido"/Gateway Timeout, 2026-09-10 al 14) cerrado.** Causa raíz real, agenda y reintento de código — ver §10. |
| 1.7 | 2026-09-30 | Conteo corregido contra `cron.job` en vivo: después del 14-sep se sumaron `bre-scrape-stall-sweep` (2026-09-16) y `partner-rewards-second-period-scan` (2026-09-15), ambos con latido desde su creación, y hoy `log-retention-sweep`. Total: 22. Alerta de capacidad de la base agregada a `cron-heartbeat-monitor`. Hallazgo: los jobs SQL que relanzan el error en su manejador de fallo nunca llegan a guardar su latido de fallo. Ver §11. |
| 1.8 | 2026-11-09 | `partner-rewards-second-period-scan` renombrado a `partner-rewards-third-period-scan` (migración `20261109150000_partner_referrals_third_period.sql` desagenda la fila vieja con `cron.unschedule` y agenda la nueva en el mismo despliegue, regla de esta misma guía) — el hito de recompensa de partner pasó del 2º al 3er mes pagado, alineado a la permanencia mínima de 3 meses que ahora rige todos los planes (ver `docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md` §9). El latido viejo se borró después, con `20261115120000_drop_orphan_partner_heartbeat.sql`. |
| 1.9 | 2026-11-15 | **El monitor revisa todas las filas de `cron_job_heartbeats`, no solo las de jobs presentes en `cron.job`.** Dejar el latido viejo de `partner-rewards-second-period-scan` disparó un aviso diario «sin heartbeat exitoso». Se borró con `20261115120000_drop_orphan_partner_heartbeat.sql`. No se cambia el monitor: un job borrado por error debe seguir avisando. **Al renombrar o retirar un job, borra su fila de latido en la misma migración.** |
| 2.2 | 2026-12-29 | `lead-attend-reminder-sweep` en producción: 28 de 28 en los dos entornos, 27 con latido |
| 2.1 | 2026-12-24 | Job nuevo `lead-attend-reminder-sweep` (`11-59/15`, residuo 1 mod 5. Ya no queda residuo libre de jobs HTTP de 5 min: 0 `marketing-campaign-sender`, 1 `provider-status-chatwoot`, 2 `reconcile-chatwoot-inventory`, 3 `send-scheduled-reports`, 4 `campaign-dispatch-worker`. Comparte minuto solo con `provider-status-chatwoot`, una sonda liviana; ningún otro de 15 min usa los minutos 11, 26, 41 y 56. **Nunca el residuo 2:** es el de `reconcile-chatwoot-inventory`, el más pesado, que tumbó el 100 % de las corridas de `support-sla-sweep` en el minuto 12, §10). Manda el recordatorio al asesor por leads sin responder y deja latido de 15 min desde su creación. Migración `20261225100000_recordatorio_asesor_leads_por_atender.sql`. **En pruebas, pendiente de «a producción»** (`TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md` §8). |
| 2.0 | 2026-12-09 | §12: los latidos de `chatwoot-sync` ya no cuentan a los 5 Chatwoot de prueba, que van al final de la fila con sonda y límites propios (en producción desde el 2026-12-13; `ENTORNO_DE_PRUEBAS.md` §10). |
| 1.9 | 2026-11-09 | Job nuevo `campaign-dispatch-worker` (`4-59/5`, residuo 4 mod 5: el único libre de jobs HTTP de 5 min; comparte minuto con jobs de 15/30 min, mismo trade-off de §10). Envía las campañas puntuales y deja latido de 5 min desde su creación (`_shared/cron-heartbeat.ts`). Migración `20261109190000_campaigns_window_and_templates.sql`. |

## 1. Por qué existe

Pregunta original: "¿qué pasa si algo queda inactivo, se quedó en espera infinita?" Investigado en esta misma sesión (ver el historial de la conversación): el patrón de mayor riesgo real no es "la página se cae" — es que **una tarea de fondo deja de funcionar sin que nada lo note**, exactamente el patrón que dejó `cw.conversations_current`/`messages` vacías desde la creación del proyecto (ver CLAUDE.md, "Chatwoot credential resolution gotcha"). `pg_cron` marca un job "succeeded" con solo confirmar que despachó el HTTP — nunca que la lógica de negocio hizo algo real.

## 2. Dead man's switch — `public.cron_job_heartbeats`

Cada job instrumentado registra un heartbeat real (éxito/fallo, con detalle) al terminar. Un cron nuevo, `cron-heartbeat-monitor` (cada 15 min), revisa cuáles llevan más de `expected_interval_minutes × 3` sin un heartbeat exitoso, o 3+ fallos consecutivos, y avisa por correo a los destinatarios técnicos de Simplia — reusando `n8n_alert_targets()`/`n8n_alert_recipients` (la lista ya existente de a quién avisar cuando algo de la plataforma se rompe).

**26 de 27 `cron.job` reportan aquí** (27 de 28 cuando suba `lead-attend-reminder-sweep`, hoy en pruebas). Un job que también se llama de forma puntual (`deliveryId` en `bot-delivery-worker`, `requestId` en `qualification-handoff-dispatcher`, `organizationId` o `dryRun` en `meta-capi-sweeper`) solo deja latido en el barrido del cron. `qualification-handoff-notifications` registra fallo si ningún aviso salió y alguno falló. Desde el 2026-11-30 ese mismo job vacía también `public.lead_team_notices` (avisos al equipo sin derivación: asistente sin publicar, reserva no guardada, fallo del modelo), sin cron nuevo; el latido cuenta las dos bandejas, y una llamada puntual con `teamNoticeId` tampoco deja latido.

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
| `partner-rewards-third-period-scan` | Edge Function (Deno, `partners-api`) | 1440 min (diario) |
| `bre-scrape-stall-sweep` | SQL puro (`expire_stale_bre_scrape_runs`) | 15 min |
| `log-retention-sweep` | SQL puro (`run_log_retention`, §11) | 1440 min (diario) |
| `campaign-dispatch-worker` | Edge Function (Deno, `4-59/5`) — campañas puntuales | 5 min |
| `lead-attend-reminder-sweep` | Edge Function (Deno, `11-59/15`) — recordatorio al asesor; falla si falla algún recordatorio | 15 min |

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
  - **Falsa alarma real, encontrada y cerrada el mismo día**: dividir el nombre dejó huérfana la fila vieja `chatwoot-sync` en `cron_job_heartbeats` — nada la volvió a escribir después del deploy, así que unas horas más tarde se venció y `cron-heartbeat-monitor` mandó una alerta real por correo ("chatwoot-sync — sin heartbeat exitoso hace 2.7h"), aunque el sistema real (`reconcile-chatwoot-inventory`) estaba sano y corriendo normal. Se confirmó comparando `updated_at` de ambas filas (`chatwoot-sync` congelada justo en el momento del deploy; `reconcile-chatwoot-inventory` fresca, cada 5 min) y se borró la fila huérfana. **Regla operativa para la próxima vez que se renombre un job monitoreado**: borrar la fila vieja de `cron_job_heartbeats` como parte del mismo deploy que hace el rename, no dejar que se venza sola.
- `send-billing-reminders` sirve tanto a `billing-send-reminders` (diario, dunning) como a `usage-alerts-sweep` (cada 15 min, `onlyUsageAlerts:true`) — se distinguen por ese mismo flag que la función ya leía.

**Verificado en producción (2026-08-31)**, todo sin efectos secundarios reales:
- `archive-onboarding-live-data` se invocó real (es idempotente por watermark — exactamente lo que el cron horario ya hace) → heartbeat capturado.
- `generate_pending_invoices` se invocó con `dryRun:true` → heartbeat capturado sin generar ni enviar nada.
- `send-billing-reminders` se invocó dos veces con `dryRun:true` (con y sin `onlyUsageAlerts`) → ambos heartbeats (`billing-send-reminders` y `usage-alerts-sweep`) capturados sin enviar correos reales.
- `marketing-campaign-sender`, `provider-status-chatwoot`, `send-scheduled-reports`, `sync-chatwoot-diario` y `reconcile-chatwoot-inventory` **no se invocaron manualmente a propósito** (`sweep_scheduled_campaigns` envía correos reales de campaña si hay alguna vencida; forzar una sincronización de Chatwoot o de reportes fuera de horario no es necesario) — los cinco corren cada 5 minutos por su cuenta, así que se confirmaron con el primer ciclo natural tras el deploy.

**Límite estructural que existía en este corte**: `cron-heartbeat-monitor` (el propio job que revisa `cron_job_heartbeats` y avisa) no podía vigilarse a sí mismo con este mismo mecanismo — si ÉL dejaba de correr, nada dentro del sistema lo habría notado. **Cerrado el mismo día con healthchecks.io — ver §9.**

## 8. `operational-reminders-sweep` (2026-08-31) — recordatorios de activación y pago pendiente

Cierra el gap que §6 dejó explícitamente documentado: `request_activation` (`organization-integrations-api`) y `submit_payment_for_review` (`payments-onboarding-api`) ya enviaban UN correo interno cuando el NEGOCIO hacía su parte, pero nada volvía a avisar si Simplia nunca actuaba — la definición exacta de "espera infinita" que motivó esta fase completa.

**Diseño**: cron nuevo, `supabase/functions/operational-reminders-sweep/index.ts`, corre cada hora (`0 * * * *`). Dos barridos independientes, sin tabla nueva — el estado de "ya se recordó" vive en el `metadata` jsonb que ambas tablas ya tenían:

- **Activación**: `organization_trials` donde `status = 'activation_pending'`, usando `activation_requested_at` como ancla. Se resuelve cuando `admin_save_chatwoot_credentials` crea la fila en `organization_chatwoot_accounts` y el status pasa a `trial_active`.
- **Pago en revisión**: `payment_intents` donde `status = 'pending_review'`, usando `updated_at` como ancla (no existe una columna dedicada "entró a revisión en…"; el trigger de la tabla fija `updated_at` exactamente en esa transición y no vuelve a tocarlo hasta `approved`/`rejected`).

**No es un aviso único — se repite mientras siga atascado**: primer recordatorio a las `activation_pending_initial_hours`/`payment_review_initial_hours` (default 24h/48h), y uno nuevo cada `*_repeat_hours` (default 24h) mientras el estado no cambie — contador `operational_reminder.count` en el propio `metadata`. Todo configurable sin redeploy vía `billing_settings.operational_reminders` (migración `20260831140000_operational_reminders_settings.sql`).

**Reutiliza el patrón de correo interno ya establecido** (`ACT-INTERNAL-READY`/`PAY-INITIAL-INTERNAL-REVIEW`, mismos `audience:"internal"`/`senderRole`/`brandMode`) con dos IDs nuevos: `ACT-INTERNAL-REMINDER` y `PAY-INTERNAL-REVIEW-REMINDER`. Recipientes: `billing_settings.admin_notification_email` (mismo destino que los correos originales), vía un helper nuevo compartido `_shared/admin-notification-email.ts` — deliberadamente **no** se tocaron las 3 copias ya existentes de esa misma lógica (`organization-integrations-api`, `payments-onboarding-api` ×2), solo se evitó agregar una cuarta copia-pega.

**Verificado en producción (2026-08-31)**: `npm run typecheck:functions`/`typecheck:functions:full` (23/23) en verde, migraciones aplicadas, función desplegada, invocada real vía `curl` con el JWT de service_role → `{"ok":true,"activations":[],"payments":[]}` (correcto: no hay ningún negocio ni pago atascado ahora mismo) y heartbeat real capturado en `cron_job_heartbeats`.

## 9. "Quién vigila al vigilante" — CERRADO (2026-08-31)

Cierra el límite estructural documentado en §6: `cron-heartbeat-monitor` es el único job que revisa la salud de todos los demás, y por eso mismo no puede detectar su propia muerte con su propio mecanismo — si él deja de correr, nada dentro del sistema lo notaría.

**Solución**: un servicio externo dedicado, independiente de nuestra infraestructura. Cuenta gratuita creada en [healthchecks.io](https://healthchecks.io) con `gerencia@simpliaconsulting.com`, check `cron-heartbeat-monitor` configurado con **período 15 min / gracia 10 min** (coincide con la cadencia real del cron). Si nadie pinga esa URL dentro de 25 minutos, healthchecks.io avisa por su cuenta — sin depender de que nuestro propio Resend/email interno esté funcionando.

`supabase/functions/cron-heartbeat-monitor/index.ts` pingea esa URL (guardada como secreto de Supabase, `HEALTHCHECKS_PING_URL`, nunca en el repo) en dos puntos: al final del camino de éxito (ping simple), y en el `catch` general con el sufijo `/fail` si la función misma revienta — así healthchecks.io distingue "no corrió" de "corrió y falló", en vez de esperar pasivamente el timeout en ambos casos.

**Verificado en producción**: `typecheck:functions`/`typecheck:functions:full` en verde, secreto seteado, función redesplegada, invocada real (`{"ok":true,"checked":17,"alerted":0}`) — el ping de éxito quedó registrado en healthchecks.io.

**Nota operativa**: el método de notificación por correo del check llegó apagado por defecto (`OFF`) en la cuenta nueva — hay que activarlo manualmente en healthchecks.io (Checks → `cron-heartbeat-monitor` → Notification Methods) o el servicio nunca va a avisar aunque detecte el silencio.

## 7. Qué queda fuera de esta fase (backlog)

- Panel de latidos: `/admin` → Seguridad → Auditoría → pestaña "Cron" (`CronHeartbeatsPanel.tsx`), acción `list_cron_heartbeats` en `internal-admin-api` gateada con `view_audit_log` (mismo patrón que "Staff"/"Negocios"). Estado calculado con `src/domain/ops/cronHeartbeatStatus.ts` (7 tests unitarios), espejo de solo-lectura del criterio real de `check_cron_heartbeats()` (3× el intervalo esperado, o 3+ fallos consecutivos). Verificado: `typecheck`/`typecheck:functions`/`typecheck:functions:full`/`build` en verde, y una llamada de sondeo confirmó que el despacho de la acción llega al gate de autenticación (no "Acción desconocida") — no se montó una sesión de un `platform_admin` real para no usar credenciales de una cuenta de staff sin necesidad.

**Sin pendientes en este documento.** La observabilidad de frontend (Grafana Faro) se documenta y verifica por separado en `docs/architecture/Decision_Tecnica_Observabilidad_OpenTelemetry_2026-08-28.md`.

## 10. Incidente 2026-09-10/14 — "job(s) sin latido" / Gateway Timeout, cerrado

Entre el 10 y el 14 de septiembre llegaron varios correos de `cron-heartbeat-monitor` avisando "job(s) sin latido"/Gateway Timeout para jobs completamente distintos entre sí (`provider-status-chatwoot`, `chatwoot-sync`, `marketing-api`, `support-api`, `send-scheduled-reports`, `cleanup-expired-trials`…), en varios días distintos.

**Causa raíz #1 — thundering herd de agenda (cerrado, `20260914060000_stagger_cron_schedules.sql`)**: 11 jobs (`*/15 * * * *`, `*/5 * * * *`, más `support-sla-sweep` cada 30 min) estaban TODOS agendados para disparar en el mismo segundo en los minutos múltiplos de 15 (`:00`/`:15`/`:30`/`:45`) — una ráfaga que saturaba brevemente PostgREST/el pooler y hacía que cualquier función atrapada en ella recibiera un 504 al primer intento. Repartidos vía `cron.alter_job` (conserva `jobid`/historial) en offsets distintos dentro de su propio intervalo.

**Causa raíz #2 — `support-sla-sweep` seguía fallando en el 100% de sus corridas incluso ya aislado (encontrado re-verificando tras el fix #1)**: el reparto anterior le asignó el minuto 12 (`12-59/30`, dispara en `:12`/`:42`). Todo job de cadencia N minutos con N múltiplo de 5 cae SIEMPRE en el mismo residuo módulo 5 — y `12 mod 5 = 2`, exactamente el residuo de `reconcile-chatwoot-inventory` (`2-59/5`, offset 2, el job más pesado del lote: ~10s de ejecución medidos en `function_edge_logs`). Resultado: `support-sla-sweep` colisionaba con él en el 100% de sus disparos, no "como máximo un job ocasionalmente" como asumía el razonamiento de la migración anterior. **Ese mismo razonamiento modular aplica a 6 de los 7 jobs del grupo de 15 min** (`approval-requests-expire`, `billing-expire-payphone-intents`, `billing-qualified-leads-metering`, `cleanup-expired-trials`, `enforce-admin-session-max-duration`, `usage-alerts-sweep` — cada uno cae siempre en el mismo residuo mod 5 que algún job de 5 min) — **colisión permanente por construcción, no ocasional**, pero no se re-agendaron en este corte por falta de evidencia de fallo real en ellos (solo `cron-heartbeat-monitor`, en residuo 4 mod 5, ya vivía libre de colisión). Fix (`20260914080000_fix_support_sla_sweep_schedule_collision.sql`): `support-sla-sweep` movido a `14-59/30 * * * *` (residuo 4 mod 5, el único que ningún job de 5 min ocupa, y distinto del minuto exacto de `cron-heartbeat-monitor` para no crear una colisión nueva).

**Hallazgo que invalida una hipótesis intermedia de esta misma investigación**: durante el diagnóstico se llegó a sospechar que `cron_job_heartbeats.last_error` etiquetaba mal el fallo real (un 400 genuino grabado como "Gateway Timeout" falso). **Esa hipótesis quedó descartada** al leer `function_logs` directamente: el mensaje "Gateway Timeout" es el real (`sweepError.message` capturado tal cual desde un `select ... .single()` que PostgREST devolvió con un 504 genuino, confirmado además de forma independiente en `provider-status-api`'s `getChatwootSource` con el mismo error literal, mismo día, mismo patrón). Lo engañoso era el status HTTP que la función le devolvía a `pg_cron` (400 genérico, porque el `catch` externo de `support-api`/`provider-status-api` sólo asigna un status explícito cuando el error lo trae; cualquier otro error — incluido un 504 real reenviado — sale como 400). El heartbeat en sí nunca mintió.

**Fix de código complementario (no reemplaza el de agenda, lo complementa)**: `supabase/functions/_shared/postgrest-retry.ts` (`withPostgrestRetry`) — reintenta hasta 2 veces, con backoff corto, una consulta PostgREST cuyo error matchea un patrón de fallo transitorio conocido (`gateway timeout`, `upstream connect error`, `timeout`, `fetch failed`, `network error`, `connection reset/refused/closed`); cualquier otro error (RLS, columna inexistente, constraint) se propaga en el primer intento, sin demora. Aplicado en los dos puntos con evidencia real de fallo: `support-api`'s `runSupportSlaSweep` (las selects de `billing_settings` y `support_tickets`) y `provider-status-api`'s `getChatwootSource`. La agenda reduce la probabilidad de contención; el reintento tolera el caso en que igual ocurre (con cualquier otro job, no sólo `reconcile-chatwoot-inventory`) sin esperar al siguiente ciclo de 30 min.

**Verificado antes de cerrar**: `npm run typecheck:functions` (deno lint) y `npm run typecheck:functions:full` (ratchet `deno check`, 24/24) en verde tras el cambio; ambas funciones redesplegadas (`support-api` v55→v56, `provider-status-api` v44→v45, confirmadas `ACTIVE` vía `list_edge_functions`); migración de agenda aplicada y confirmada por SQL (`select schedule from cron.job where jobname='support-sla-sweep'` → `14-59/30 * * * *`). Verificación de que el fix realmente resuelve el fallo en vivo (heartbeat exitoso en su próximo disparo natural, `:14`/`:44`) queda pendiente de una revisión posterior — no se forzó una invocación manual del cron real para no generar efectos secundarios (`support_sla_sweep` sí escribe: cierra tickets, manda recordatorios reales si `dryRun` no se pasa explícito).

**No se tocó, y con evidencia de por qué no hacía falta**: de los 6 jobs del grupo de 15 min que comparten residuo mod 5 con un job de 5 min (ver causa raíz #2), 4 (`approval-requests-expire`, `billing-expire-payphone-intents`, `billing-qualified-leads-metering`, `enforce-admin-session-max-duration`) son `select public.fn(...)` directo sin pasar por `net.http_post`/PostgREST — estructuralmente inmunes a este "Gateway Timeout" concreto (ver §"Cuarta vuelta" más abajo). Los otros 2 (`cleanup-expired-trials`, `usage-alerts-sweep`) SÍ pasan por Edge Function y SÍ mostraron el fallo real — reagendados el mismo día.

**Tercer caso real encontrado al re-verificar el fix (mismo día, `20260914090000_fix_billing_generate_invoices_schedule_collision.sql`)**: `billing-generate-invoices` (diario, `20 5 * * *`) tiene el mismo problema — `20 mod 5 = 0`, el residuo de `marketing-campaign-sender` — y `cron_job_heartbeats` mostró `consecutive_failures: 1`, `last_error: "Gateway Timeout"` para la corrida de esa misma mañana (2026-09-14 05:20 UTC). No es hipotético: es el tercer job, con el mismo error literal, que se atribuye a la misma causa raíz. Movido a `29 5 * * *` (residuo 4 mod 5, sin colisión exacta con ningún otro job a esa hora). No se le agregó `withPostgrestRetry` (la acción `generate_pending_invoices` de `payments-onboarding-api` no se tocó) — si vuelve a fallar de forma sostenida tras este reagendado, ese es el siguiente paso.

**Cuarta vuelta, mismo día — correo real de alerta recibido (`20260914100000_fix_edge_function_cron_schedule_collisions.sql`)**: llegó un correo real de `cron-heartbeat-monitor` avisando "1 job(s) sin latido: marketing-campaign-sender" (2 fallos consecutivos, `Gateway Timeout`, ~09:00 UTC). Al revisar, ese job ya se había autorrecuperado solo (`consecutive_failures` vuelto a 0 para cuando se verificó) — pero revisando el resto de `cron_job_heartbeats` en el mismo momento apareció `cleanup-expired-trials` con 1 fallo reciente, mismo error literal: su minuto (`:53`, offset 8 mod 5 = 3) coincide siempre con `send-scheduled-reports` (offset 3, mismo residuo), exactamente el mismo patrón ya cerrado para `support-sla-sweep`/`billing-generate-invoices`. **Refinamiento importante encontrado al revisar los 7 jobs del grupo `*/15 * * * *` uno por uno**: sólo 3 de ellos pasan por `net.http_post` → Edge Function → PostgREST (`cleanup-expired-trials`, `cron-heartbeat-monitor`, `usage-alerts-sweep`); los otros 4 (`approval-requests-expire`, `billing-expire-payphone-intents`, `billing-qualified-leads-metering`, `enforce-admin-session-max-duration`) son `select public.fn(...)` directo dentro de la misma sesión de `pg_cron`, sin pasar por el gateway/PostgREST en absoluto — **estructuralmente no pueden fallar con este "Gateway Timeout" en particular**, así que su colisión de residuo mod 5 (documentada arriba como "riesgo conocido, no tocado") en realidad no es un riesgo para esta causa raíz específica y se dejaron donde están. De los 3 sí vulnerables, `cron-heartbeat-monitor` ya estaba en un residuo libre (9 mod 5 = 4) por casualidad; `cleanup-expired-trials` (offset 8) y `usage-alerts-sweep` (offset 11) se movieron ambos a `4-59/15` (residuo 4 mod 5, libre de los 4 jobs de 5 min, sin colisión exacta con `cron-heartbeat-monitor` en :09 ni con `support-sla-sweep` en :14/:44) — comparten minuto entre sí, mismo trade-off ya aceptado desde el primer fix (2 jobs coincidiendo, nunca 11). **Con esto, los 3 únicos jobs de 15 min genuinamente expuestos a este bug quedan en residuo seguro — el hallazgo "6 de 7 colisionan" del primer fix queda revisado: en la práctica sólo 3 de esos 7 podían fallar por esta causa, y los 3 ya están resueltos.**

## 11. Retención de logs y capacidad de la base (2026-09-30)

Todo el detalle está en [`RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`](RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md). Aquí va solo lo que afecta a este runbook:

- **Job nuevo `log-retention-sweep`** (`29 7 * * *`, SQL puro, `public.run_log_retention(false)`, latido de 1440 min). El minuto :29 es el único de residuo 4 que ningún job recurrente usa (reglas del §10), y ningún job diario corre a las 07 UTC.
- **`cron.job_run_details` era el 54 % de la base.** Es el historial que pg_cron escribe por cada ejecución de cada job de esta tabla, con el texto completo del comando, y nadie lo recortaba. Ahora se conservan 7 días de éxitos y 30 de fallos.
- **`cron-heartbeat-monitor` también vigila la capacidad** mediante `public.database_capacity_status()`: aviso diario al 70 % del límite del plan y aviso cada hora al 85 %. Para probarlo sin esperar al horario se invoca con `{"forceCapacityCheck": true}`. Un fallo de esa revisión no afecta la revisión de latidos ni el ping a healthchecks.io.
- **Hallazgo: el latido de fallo de los jobs SQL nunca se guarda.** `close_due_billing_periods`, `expire_stale_bre_scrape_runs` y los wrappers `*_with_heartbeat()` (§5) hacen `record_cron_heartbeat(..., false, ...)` en su manejador de errores y **después relanzan el error**. Al relanzarlo, pg_cron aborta la transacción entera y **revierte también la escritura del latido de fallo**. Consecuencias:
  - En esos jobs, `last_error` y `consecutive_failures` nunca se llenan.
  - Una falla solo se detecta por latido vencido, después de 3 veces el intervalo esperado. Siguen protegidos, pero se enteran más tarde y sin el mensaje de error.
  - Los jobs que pasan por Edge Function no tienen este problema, porque el latido se escribe en otra transacción.
  - `run_log_retention` registra el fallo y no relanza, y el test `logRetentionPolicy.test.mjs` lo exige.
  - **Corregido el mismo día** (`20260930140000_sql_heartbeat_no_reraise.sql`): las 6 funciones (`close_due_billing_periods`, `expire_stale_bre_scrape_runs`, y los 4 wrappers `*_with_heartbeat()`) ya no relanzan; registran el fallo y devuelven el conteo parcial (o 0 si la función envuelta nunca asignó su resultado). **Verificado empíricamente antes de escribir el fix** (no solo razonado): una función de prueba desechable con el patrón viejo dejó 0 filas en `cron_job_heartbeats` tras invocarla con `select public.fn();` y que la excepción se propagara — confirma que el relanzar sí revierte el insert del latido. Hallazgo aparte en el mismo repaso: `close_due_billing_periods` registraba su latido como `'close_due_billing_periods'` (nombre de la función) en vez de `'billing-close-due-periods'` (nombre real del job de cron) — no rompía la alerta (`check_cron_heartbeats` no cruza contra `cron.job`), pero sí era inconsistente con el resto; corregido en la misma migración, con la fila huérfana vieja borrada en el mismo despliegue.
- **Incidente real cerrado (2026-09-30): la causa de los 503 de Test 3/Test 4 es que sus Chatwoot self-hosted fueron recreados/eliminados.** Confirmado por el usuario: Test 3 ya fue reconectado (ver `docs/admin/CONEXION_CHATWOOT_NEGOCIO_ACTIVO.md`); **Test 4 todavía no existe** — su instancia de Chatwoot no se ha vuelto a levantar. Mientras eso siga así, `reconcile-chatwoot-inventory`/`sync-chatwoot-diario` seguirán fallando para Test 4 con `503 no available server`, y eso es la señal correcta, no un bug del dead man's switch — no se silencia. Se resuelve reconectando Test 4 (`/admin` → Suscripciones → "Conexión de Chatwoot") cuando su instancia vuelva a existir.

## 12. `chatwoot-sync` se quedaba sin tiempo (2026-11-04 al 07)

**Síntoma:** correos diarios «sync-chatwoot-diario — sin heartbeat exitoso hace N h». El cron se disparaba bien (`succeeded`), pero la función nunca registraba éxito ni fallo.

**Causa:** `chatwoot-sync` recorre las cuentas una tras otra y Supabase la corta a los **150 s** (plan gratuito). Desde el 2026-11-04 los Chatwoot de prueba en Vultr tardan 35-50 s por cuenta y a veces responden 500, así que la corrida diaria pasaba del límite: el 2026-11-07 empezó a las 05:01:00 y su última fila es de las 05:03:29, con Prodeseg Test sin empezar. Al cortarla no queda latido, y además quedan filas `running` huérfanas en `cw.sync_runs_v2`.

**Corrección** (`_shared/sync-run-budget.ts`, prueba `chatwootSyncBudget`):

- Pasados 80 s no se empieza otra cuenta. La que esté en curso tiene margen hasta el límite, la función termina y registra su latido con `deferred_accounts`.
- El orden de las cuentas rota cada día y cada franja de 5 minutos, para que ninguna quede siempre al final.
- Los mensajes no se pierden mientras tanto: llegan por webhook, y la reconciliación de cada 5 minutos sigue.

**Si vuelve a pasar:** mira `last_result.deferred_accounts` del latido. Si siempre quedan cuentas diferidas, la causa de fondo es la lentitud de los Chatwoot de prueba (`docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md` §14), no el presupuesto.

**Los 5 Chatwoot de prueba ya no cuentan (en producción desde el 2026-12-13):**
- Hasta el 2026-12-06 el correo seguía llegando: en 3 días, 185 sincronizaciones fallaron con 500 tras ~27 s, todas de `chatwoot-test1` a `chatwoot-test5`.
- Ahora `chatwoot-sync` sincroniza primero las cuentas reales y deja las de prueba al final. Las sondea con `GET /api` y omite en segundos a las que no responden. A las que responden les pone 20 s por pedido y las corta a los 125 s de corrida.
- **El latido falla solo si fallaron todas las cuentas reales.** Una falla de Cloud o de otro autoalojado sigue avisando.
- En el latido, mira `test_instance_failed_accounts` y `test_instances_unreachable`. El estado de cada host está en `public.chatwoot_test_instances` (`unreachable_since`, `last_error`).
- Detalle: `docs/operacion/ENTORNO_DE_PRUEBAS.md` §10.
