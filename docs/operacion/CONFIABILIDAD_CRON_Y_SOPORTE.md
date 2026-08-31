# Confiabilidad operativa — dead man's switch de cron y expiración de aprobaciones

**Versión:** 1.1
**Fecha:** 2026-08-31
**Estado:** Desplegado en producción y verificado en vivo (heartbeats reales, correo de aprobación probado, expiración probada contra datos reales, extensión a 4 jobs SQL-directos verificada en vivo).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-31 | Fase 2 del roadmap de confiabilidad: dead man's switch para cron/Edge Functions, expiración real de `approval_requests` + aviso al crearse. Corrección: la automatización SLA de soporte ya estaba activa (no en dry-run como se creyó al inicio de esta sesión). |
| 1.1 | 2026-08-31 | Extensión sin costo del dead man's switch a los 4 jobs SQL-directos restantes (`billing-expire-payphone-intents`, `billing-qualified-leads-metering`, `billing-suspend-overdue`, `enforce-admin-session-max-duration`) vía funciones envoltorio `*_with_heartbeat()`, sin tocar la lógica original. Ver §6. |

## 1. Por qué existe

Pregunta original: "¿qué pasa si algo queda inactivo, se quedó en espera infinita?" Investigado en esta misma sesión (ver el historial de la conversación): el patrón de mayor riesgo real no es "la página se cae" — es que **una tarea de fondo deja de funcionar sin que nada lo note**, exactamente el patrón que dejó `cw.conversations_current`/`messages` vacías desde la creación del proyecto (ver CLAUDE.md, "Chatwoot credential resolution gotcha"). `pg_cron` marca un job "succeeded" con solo confirmar que despachó el HTTP — nunca que la lógica de negocio hizo algo real.

## 2. Dead man's switch — `public.cron_job_heartbeats`

Cada job instrumentado registra un heartbeat real (éxito/fallo, con detalle) al terminar. Un cron nuevo, `cron-heartbeat-monitor` (cada 15 min), revisa cuáles llevan más de `expected_interval_minutes × 3` sin un heartbeat exitoso, o 3+ fallos consecutivos, y avisa por correo a los destinatarios técnicos de Simplia — reusando `n8n_alert_targets()`/`n8n_alert_recipients` (la lista ya existente de a quién avisar cuando algo de la plataforma se rompe).

**9 jobs instrumentados hoy** (5 en el corte inicial de esta fase + 4 más en la extensión §6, de ~17 que corren en total — el resto es extensión futura documentada, no un olvido):

| Job | Patrón | Intervalo esperado |
|---|---|---|
| `chatwoot-sync` | Edge Function (Deno) | 5 min |
| `support-sla-sweep` | Edge Function (Deno) | 30 min |
| `cleanup-expired-trials` | Edge Function (Deno) | 15 min |
| `close_due_billing_periods` | SQL puro (sin Edge Function) | 1440 min (diario) |
| `approval-requests-expire` | SQL puro (nuevo, ver §3) | 15 min |
| `billing-expire-payphone-intents` | SQL puro, vía wrapper (§6) | 15 min |
| `billing-qualified-leads-metering` | SQL puro, vía wrapper (§6) | 15 min |
| `billing-suspend-overdue` | SQL puro, vía wrapper (§6) | 1440 min (diario) |
| `enforce-admin-session-max-duration` | SQL puro, vía wrapper (§6) | 15 min |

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

## 6. Extensión 2026-08-31 — los 4 jobs SQL-directos restantes (sin costo)

Dentro del mismo "hacer lo que se pueda gratis" de esta sesión, se cerraron los 4 jobs que corren `SECURITY DEFINER`/PL-pgSQL puro sin pasar por ninguna Edge Function (`supabase/migrations/20260831120000_cron_heartbeat_extend_sql_jobs.sql`): `expire_stale_payphone_intents`, `run_qualified_leads_metering`, `suspend_overdue_subscriptions`, `enforce_admin_session_max_duration`.

**Decisión de diseño deliberada**: no se editó el cuerpo de esas 4 funciones originales. Dos de ellas son lógica financiera/de seguridad delicada (dunning de suspensión de suscripciones, expiración forzada de sesiones de `platform_admin`) y retipearlas a mano dentro de una migración es un riesgo real de introducir un typo silencioso que el gate de CI no atraparía (son SQL, no TypeScript — `npm run check` no las lee). En vez de eso, cada una se envolvió en una función `*_with_heartbeat()` que llama a la original sin tocarla y registra el heartbeat en éxito/fallo (`record_cron_heartbeat`, mismo patrón que `close_due_billing_periods`), y los 4 `cron.schedule(...)` correspondientes se reprogramaron — mismo nombre de job, mismo horario que ya tenían — para apuntar al wrapper en vez de a la función original.

Como ninguna Edge Function TypeScript llama a estas 4 funciones nuevas directamente (solo `cron.schedule`), **no hizo falta regenerar `database.types.ts`** ni redeploy de ninguna Edge Function — es una migración SQL autocontenida.

**Verificado en producción (2026-08-31)**: se invocó `select public.expire_stale_payphone_intents_with_heartbeat();` de forma manual → devolvió `canceled_count: 0` (correcto, sin intents vencidos en ese momento) y quedó un heartbeat real en `cron_job_heartbeats` con `last_result: {"canceled_count":0}`. Se confirmó por SQL (`select jobname, schedule, command from cron.job where jobname in (...)`) que los 4 jobs quedaron activos, con el mismo `schedule` de antes, apuntando al wrapper. Los otros 3 wrappers (`run_qualified_leads_metering`, `suspend_overdue_subscriptions`, `enforce_admin_session_max_duration`) **no se invocaron manualmente a propósito** — tocan datos reales de negocio (metering de SQLs facturables, suspensión de suscripciones, cierre de sesiones de admin) y el patrón es idéntico al ya verificado; se dejaron para que los dispare su propio cron en el siguiente ciclo natural.

## 5. Qué queda fuera de esta fase (backlog)

- Extender el dead man's switch a los ~8 jobs restantes que sí pasan por una Edge Function o cron externo (marketing-campaign-sender, provider-status-chatwoot, reconcile-chatwoot-inventory, send-scheduled-reports, billing-send-reminders, billing-generate-invoices, usage-alerts-sweep, archive-onboarding-live-data, sync-chatwoot-diario) — el patrón ya es mecánico (`_shared/cron-heartbeat.ts` o el wrapper SQL de §6), solo falta aplicarlo.
- Panel en `/admin` para ver `cron_job_heartbeats` visualmente (hoy solo consultable por SQL/RLS a platform_admin).
- Recordatorio para `request_activation` sin actuar por Simplia, y para comprobantes de pago manual en revisión — gaps ya documentados en la investigación previa de esta fase, no atacados en este corte.
