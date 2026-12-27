# Retención de datos y capacidad de la base de datos

**Versión:** 1.10
**Fecha:** 2026-12-26
**Estado:** Desplegado en producción y verificado en vivo. La base bajó de **236 MB (47 %) a 82 MB (16 %)** (§7); los 3 pendientes del cierre inicial (jobs SQL sin latido de fallo, dato legal, tablas forenses) quedaron resueltos el mismo día (§8). La organización está en **Supabase Pro desde el 2026-12-09**: 8 GB de disco por proyecto (§4.1).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.10 | 2026-12-26 | Clasificadas `lead_inbox_reads` (quién abrió cada conversación, punto verde de «Leads por atender») y `lead_ad_attributions` (de qué anuncio vino cada lead) en clase E. Migración `20261226130000`, en pruebas, pendiente de «a producción». |
| 1.9 | 2026-12-25 | Clasificada `lead_attend_reminder_checks` (misma migración, en pruebas) en clase E; `lead_attend_reminders` suma el estado `sending` (el reclamo antes del envío). |
| 1.8 | 2026-12-24 | Clasificada `lead_attend_reminders` (migración `20261225100000`, recordatorio al asesor; en pruebas, pendiente de «a producción») en clase E. |
| 1.7 | 2026-12-23 | Clasificada `staging_team_email_recipients` (migración `20261223130000`) en clase E. |
| 1.6 | 2026-12-23 | Clasificadas las tablas del equipo (migración `20261223120000`): `user_identity_history` en clase C y `organization_member_email_changes` en clase E. |
| 1.5 | 2026-12-13 | `database_limit_mb` = 8192 en producción desde el 2026-12-13 (§4.1). |
| 1.4 | 2026-12-10 | Supabase Pro (§4.1): `database_limit_mb` pasa de 500 a 8192 con la migración `20261210120000_log_retention_pro_disk_limit.sql`, que vale para producción y pruebas; en producción llega con «a producción». Cómo crece el disco en Pro y qué pasa con el tope de gasto. |
| 1.3 | 2026-11-09 | Clasificadas las tarifas de WhatsApp (migración `20261109210000`): `whatsapp_message_prices` en clase D (su historial respalda el precio congelado en cada envío) y `whatsapp_pricing_countries` en clase E (el cálculo de precio la lee). `logRetentionPolicy` las protege. |
| 1.2 | 2026-11-09 | Clasificadas las tablas de campañas puntuales (migración `20261109190000`): `campaign_recipients`, `campaigns` y `whatsapp_templates` en clase D; `campaign_suppressions` y `campaign_imports` en clase E. Ninguna se purga por antigüedad; `logRetentionPolicy` las protege. |
| 1.3 | 2026-11-20 | Clasificadas las tablas de Campañas por correo (migración `20261120120000`): `email_templates` en clase D (lo que se envió sale de su copia congelada en `campaigns.email_snapshot`, pero la plantilla es el respaldo del negocio); `organization_email_sending_state`, `campaign_email_test_sends` y `campaign_email_assets` en clase E. `campaign_suppressions` ahora también guarda las bajas por correo. Ninguna se purga por antigüedad. |
| 1.1 | 2026-09-30 | Cerrados los 3 pendientes: fix de los 6 jobs SQL que relanzaban (verificado antes con una prueba empírica), tablas forenses de agosto borradas (su único lector ya había terminado su trabajo), dato legal de retención confirmado como aún pendiente de legal, no del código. Ver §8. |
| 1.0 | 2026-09-30 | Primera política de retención del proyecto. Barrido diario `log-retention-sweep`, alerta de capacidad en `cron-heartbeat-monitor` y test de protección `tests/features/logRetentionPolicy.test.mjs`. |

## 1. Por qué existe

Pregunta original: "¿los logs se guardan en la base y se usan buenas prácticas para no saturarla?". La respuesta medida en producción el 2026-09-30 fue **no**:

- Ese día la organización de Supabase estaba en **plan Free: la base tenía un límite de 500 MB**. Si lo pasaba, Supabase la podía dejar en **solo lectura**, y en ese momento el bot, los webhooks de Chatwoot y la app dejan de poder guardar datos. Desde el 2026-12-09 está en Pro, con 8 GB por proyecto (§4.1); el riesgo es el mismo, más lejos.
- La base ocupaba **235 MB (47 %)**, y el **71 % eran logs** que nada borraba nunca:

| Tabla | Tamaño | Filas | Crecimiento | ¿Se limpiaba? |
|---|---|---|---|---|
| `cron.job_run_details` (historial interno de pg_cron) | **126 MB (54 % de la base)** | 109.083 desde el 2026-07-01 | ~2.000 filas por día | No |
| `cw.sync_runs_v2` | 29 MB | 14.408 | ~290 filas por día **por negocio** | No |
| `public.provider_status_sync_runs` | 12 MB | 17.495 | 288 filas por día | Sí, a los 90 días |
| `cw.raw_ingest_v2` (webhooks crudos de Chatwoot, con datos personales) | 4 MB | 302 | según el tráfico | No |

- **Proyección:** con solo 2 negocios de prueba, unos 2,3 MB por día, lo que lleva la base al límite hacia **enero de 2027**. Como `cw.sync_runs_v2` escribe una fila por negocio cada 5 minutos (~0,6 MB por día cada uno), **con 20 negocios reales el límite llegaría en semanas**.
- `cron.job_run_details` pesa tanto porque **cada fila guarda el texto completo del comando** (los `net.http_post` con sus consultas a Vault), y hay ~21 jobs, muchos cada 5 o 15 minutos.

## 2. Buenas prácticas que aplica esta política

1. **Se clasifica por propósito, no por nombre de tabla** (ver §3). Cada clase tiene su propia regla.
2. **Los errores se guardan más tiempo que los éxitos.** Los errores son lo que sirve para investigar. Una corrida exitosa ya quedó resumida en el latido.
3. **Siempre se conservan los últimos registros por clave**, aunque sean viejos. Por ejemplo, `cw.get_dashboard_freshness_evidence` lee el último sync y el último webhook de cada negocio, y "¿el sync está muriendo?" se diagnostica mirando `cw.sync_runs_v2`. La limpieza nunca deja esas preguntas sin respuesta.
4. **Un solo job diario, en SQL puro**, a una hora tranquila y en un minuto libre del escalonamiento de crons. Al ser SQL, no le afecta el Gateway Timeout de PostgREST ([`CONFIABILIDAD_CRON_Y_SOPORTE.md`](CONFIABILIDAD_CRON_Y_SOPORTE.md) §10).
5. **Borrado por lotes y con tope por corrida**: si alguna vez se acumula mucho atraso, se reparte en varias noches en vez de hacer un borrado gigante.
6. **La configuración vive en la base y tiene pisos fijos en el código.** Las ventanas se cambian con un `UPDATE` sin redeploy, pero un valor mal puesto (0 días) no puede vaciar una tabla.
7. **Sin SQL dinámico.** La configuración solo aporta números, nunca nombres de tabla.
8. **Modo de prueba exacto.** `run_log_retention(true)` ejecuta los mismos `DELETE` y los revierte al final, así que los conteos que devuelve son exactamente los de una corrida real.
9. **El propio job de limpieza se vigila.** Registra un latido en `cron_job_heartbeats` con los conteos por tabla y la capacidad, y el dead man's switch avisa si deja de correr.
10. **Alerta de capacidad proactiva**: aviso al 70 % del límite y aviso crítico al 85 %, por correo a los destinatarios técnicos.
11. **La evidencia legal y de auditoría nunca se borra por antigüedad.** Un test estático impide que alguien la agregue al barrido por error.
12. **Borrar no libera disco** (ver §5). Después de una purga grande hace falta un `VACUUM FULL` una sola vez. En el día a día, el autovacuum reutiliza el espacio liberado.

## 3. Política por clase

| Clase | Tablas | Regla |
|---|---|---|
| **A. Telemetría operativa** (se purga) | `cron.job_run_details` | Éxitos 7 días, fallos 30 |
| | `cw.sync_runs_v2` | Éxitos 3 días; `error`/`running` 14 días; **siempre se conservan los últimos 20 por (negocio, `sync_type`)** |
| | `public.provider_status_sync_runs` | Éxitos 30 días, errores 90; siempre se conservan los últimos 20 por fuente. Esta tabla también se limpia en cada sincronización de `provider-status-api` |
| | `cw.raw_ingest_v2` | 30 días; **siempre se conserva el último por (negocio, `source_type`)** para la evidencia de frescura. Además es minimización de datos personales (LOPDP): son payloads crudos de Chatwoot con mensajes de clientes |
| | `public.lead_team_notices` | **Nunca por antigüedad** (2026-11-30). Es la bandeja de avisos al equipo, y `enqueue_lead_team_notice` lee sus filas recientes para no repetir un aviso (12 h por conversación, 10 por hora por negocio): purgarla reabriría ese límite. Crece con eventos críticos, no con mensajes |
| | `public.channel_off_notices` | 30 días. No pasa por el barrido diario: los borra `claim_channel_off_notice` al reclamar un aviso nuevo del mismo negocio. Solo sirve para mandar un aviso por conversación cada 12 h |
| | `public.assistant_incidents` | 30 días. No pasa por el barrido diario: los borra `qualification-runtime-api` al registrar uno nuevo del mismo negocio. Solo sirve para el aviso en la app y para «Leads por atender», que miran 24 horas y 3 días |
| **B. Logs de error** | `n8n_error_logs`, `cw.meta_ads_sync_runs`, `cw.automated_report_runs` | Objetivo de 180 días. **Sin purga por ahora**, porque pesan menos de 1 MB. Si crecen, la alerta de capacidad dispara la revisión. Ojo: `n8n_error_logs` se copia cada hora a `cw.n8n_error_logs`; solo se podría purgar lo ya archivado. Las dos guardan el payload **sin credenciales**: el disparador `redact_secrets` las tapa al entrar ([incidente](INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md)) |
| **C. Auditoría de seguridad** | `audit_events`, `organization_action_log`, `bre.audit_logs`, `approval_requests`, `break_glass_grants`, `step_up_challenges`, `user_identity_history` (el nombre y el correo de cada persona a lo largo del tiempo: es lo que deja leer Actividad, Aprobaciones y el Historial con el nombre de su momento, 2026-12-23; se borra solo con la persona, `on delete cascade` desde `auth.users`) | Mínimo 24 meses. **Nunca por antigüedad** |
| **D. Evidencia de facturación y legal** | `billing_qualified_leads`, `billing_appointment_decisions` (SQL v2: por qué cada cita del asistente cobró o no), `qualification_sql_events` (SQL v3: la respuesta y el dato que produjeron cada SQL calificado, y si cuenta), `billing_sql_decisions` (SQL v3: por qué cada evento se cobró, quedó en prueba gratuita o ya estaba contado; borrarla haría recobrar lo mismo), `campaign_recipients` (qué se envió a quién y si respondió: única evidencia que sobrevive a un borrado en Chatwoot), `campaigns`, `whatsapp_templates`, `email_templates`, `whatsapp_message_prices` (historial de tarifas: respalda el `cost_usd` congelado en cada envío), `lead_sql_classifications`, `cw.conversation_label_events_v2`, `billing_notification_deliveries`, `provider_webhook_events`, `lead_payment_*`, `organization_one_time_charges` (cobros únicos: segunda cuota del onboarding), `tax_documents`, `terms_acceptances`, `legal_acceptances`, `organization_billing_periods` | **Nunca por antigüedad.** Se conserva el plazo que exija la ley tributaria del país del cliente. Referencia para Ecuador: 7 años, **pendiente de validar con legal** (ningún documento del repo lo fija todavía). No se escribe ninguna regla de país en el código |
| **D bis. Evidencia de desempeño** | `lead_human_replies` (qué persona respondió a cada lead y cuándo), `lead_attend_outcomes` (cómo salió cada lead de «Leads por atender» y quién lo gestionó, 2026-12-01), `lead_availability_requests` (quién pidió dejar de recibir leads y a quién pasaron sus leads, 2026-12-01), `lead_history_entries` (cada lead que una persona cerró: etiqueta de salida, monto, fecha, quién lo gestionó y si volvió, 2026-12-15) `lead_approval_requests` (lo que un asesor pidió y un administrador aprobó, rechazó o dejó en «Ya no aplica», 2026-12-15) y `followup_enrollments` (cada lead del Historial que una persona inscribió en el seguimiento automático: quién, cuándo, con qué explicación de elegibilidad y cómo terminó —respondió, lo regresó una persona o venció—, 2026-12-17) | **Nunca por antigüedad.** `lead_human_replies` es la única fuente del tiempo de respuesta por asesor y **no se puede reconstruir**: los mensajes de Chatwoot salen todos con el mismo acceso del negocio y no dicen quién respondió. `lead_attend_outcomes` y `lead_history_entries` son lo único que alimenta el «Historial de leads» (la segunda es la fuente desde la fase 4; la primera sigue como evidencia), `lead_approval_requests` es la prueba de quién autorizó cada traspaso o venta, y `followup_enrollments` guarda a quién se le escribió desde el Historial (su fila `active` además impide una segunda inscripción del mismo lead). Purgarlas vaciaría en silencio Operación y el historial de cada asesor |
| **E. Estado vivo que parece log** | `staging_team_email_recipients` (2026-12-23, solo entorno de pruebas: es la lista de correos del equipo que pueden recibir correo; borrar una fila volvería a retener las invitaciones de esa persona. En producción siempre vacía), `organization_member_email_changes` (2026-12-23: la fila `pending` es lo que valida el enlace para confirmar un correo nuevo, con el token solo en hash; las cerradas son el rastro de quién pidió cada cambio. Pocas filas: una por cambio de correo), `n8n_chat_histories` (memoria del bot), `n8n_followups_sent` (su clave única evita reenvíos), `campaign_suppressions` («No contactar» y bajas por correo: borrarla volvería a escribirle a quien pidió que no), `campaign_imports`, `organization_email_sending_state` (calentamiento y bloqueos del buzón), `campaign_email_test_sends` (cuentan en el cupo de 24 h), `campaign_email_assets` (rutas que el borrado de negocio necesita), `whatsapp_pricing_countries` (prefijo → país → mercado de Meta), `trial_lifecycle_events` (guardas "¿ya pasó esto?"), `bre.ai_runs` (auditoría y costo de las llamadas a modelo del onboarding), `bre.scrape_runs` (en cascada a `source_documents`), `cw.archive_runs` (el archivador lee sus corridas exitosas), `public.website_whatsapp_invites` (su llave única por conversación es lo que impide invitar a WhatsApp dos veces al mismo visitante; una fila por conversación del chat del sitio web, borrarla reinvitaría a una conversación vieja), `public.lead_attend_reminders` (2026-12-24, en pruebas: un renglón por intento de recordatorio al asesor; sus filas `sending`/`sent`/`skipped` son lo que impide un segundo correo por la misma asignación y las `failed` cuentan los 3 intentos. Borrarla le volvería a escribir al asesor por cada lead viejo que siga sin respuesta. Se borra en cascada con su asignación, `TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md` §8), `public.lead_attend_reminder_checks` (2026-12-25, en pruebas: cuándo volver a mirar una asignación que aún no vence; una fila por asignación, que se sobrescribe. Borrarla solo haría que el barrido vuelva a evaluar todo, pero no crece con el tiempo: no hay nada que purgar. Se borra en cascada con su asignación), `public.lead_inbox_reads` (2026-12-26, en pruebas: cuándo abrió cada persona cada conversación; una fila por persona y conversación, que se sobrescribe. Borrarla volvería a encender el punto verde de lo ya leído. Se borra en cascada con la conversación), `public.lead_ad_attributions` (2026-12-26, en pruebas: de qué anuncio y campaña de Meta vino cada conversación; una fila por conversación. Es lo único que alimenta la columna «Campaña» y el cruce con Meta Ads, y el `referral` de los mensajes no siempre trae el id de la campaña: no se reconstruye. Se borra en cascada con la conversación), `cron_job_heartbeats`, archivos `cw.n8n_*` | **Nunca por antigüedad.** El código las lee para tomar decisiones |
| Ya resuelto antes | `net._http_response` (pg_net la limpia sola, `pg_net.ttl` = 6 horas), `trial_registration_attempts` (30 días, en `cleanup-expired-trials`) | Sin cambios |
| Resuelto 2026-09-30 | `cw.forensic_*_legacy_20260820` (7,4 MB) | **Borradas** (ver §8) — su único lector ya había hecho su trabajo por completo |

## 4. Cómo está implementado

- **Migración** `supabase/migrations/20260930120000_log_retention_policy.sql`:
  - Configuración en `public.billing_settings`, clave `log_retention`.
  - `public.run_log_retention(p_dry_run boolean default false) returns jsonb`: el barrido.
  - `public.database_capacity_status() returns jsonb`: tamaño, límite, porcentaje, nivel (`ok`/`warning`/`critical`) y las 5 tablas más grandes.
  - `public.cleanup_provider_status_sync_runs()`: misma firma de antes (la llama `provider-status-api` en cada sincronización), ahora con las ventanas configurables y la regla de "últimos N".
  - Cron `log-retention-sweep`, `29 7 * * *` (07:29 UTC, 02:29 Ecuador). El minuto :29 es el único con residuo 4 que ningún job recurrente usa.
- **Alerta:** `supabase/functions/cron-heartbeat-monitor/index.ts` llama a `database_capacity_status()` en cada corrida:
  - `warning`: avisa una vez al día (13:09 UTC).
  - `critical`: avisa cada hora.
  - Con el body `{"forceCapacityCheck": true}` se salta ese horario, para verificar la alerta.
  - Un fallo de esta revisión nunca tumba la revisión de latidos ni el ping a healthchecks.io.
- **Test:** `tests/features/logRetentionPolicy.test.mjs`, dentro de `npm run check`. Falla si:
  - el barrido toca una tabla fuera de la clase A, o cualquiera de las clases C, D o E;
  - una ventana no tiene piso;
  - falta la regla de "últimos N";
  - aparece SQL dinámico;
  - el modo de prueba deja de revertir;
  - el manejador de errores relanza (ver §6).

### Configuración (`billing_settings.log_retention`)

```json
{
  "enabled": true,
  "keep_last_per_key": 20,
  "batch_size": 5000,
  "max_batches_per_table": 40,
  "cron_job_run_details": { "success_days": 7, "failure_days": 30 },
  "sync_runs": { "success_days": 3, "failure_days": 14 },
  "provider_status_sync_runs": { "success_days": 30, "failure_days": 90 },
  "raw_ingest": { "days": 30 },
  "database_limit_mb": 8192,
  "capacity_warning_pct": 70,
  "capacity_critical_pct": 85
}
```

Pisos fijos en el código:
- éxitos: ≥ 2 días;
- fallos: ≥ 7 días y nunca menos que los éxitos;
- `raw_ingest`: ≥ 7 días;
- `keep_last_per_key`: ≥ 5;
- `batch_size`: entre 500 y 20.000;
- `database_limit_mb`: ≥ 100.

### 4.1 Plan Pro (desde el 2026-12-09)

La organización pasó a Pro el 2026-12-09, junto con el entorno de pruebas (`docs/operacion/ENTORNO_DE_PRUEBAS.md` §3). Lo que cambia para esta política (documentación de Supabase, consultada el 2026-12-10):

- **Cada proyecto trae 8 GB de disco incluidos.** Por eso `database_limit_mb` pasa de 500 a **8192**, con la migración `20261210120000_log_retention_pro_disk_limit.sql`. La migración solo sube el valor, nunca lo baja, y vale para los dos proyectos. **En producción desde el 2026-12-13** (comprobado ese día: `database_limit_mb` = 8192); en pruebas, desde su `db push` del 2026-12-11.
- **El disco crece solo, pero no con el tope de gasto encendido**, que es como está. Sin tope, al llegar al 90 % crece un 50 % (8 → 12 GB) y cada GB de más cuesta US$0,125 al mes, con un máximo de cuatro aumentos en 24 horas. Con el tope, no pasa de los 8 GB: Supabase avisa por correo, da un período de gracia y puede dejar la base en solo lectura. Para dejarlo crecer hay que apagar el tope, y eso lo decide el dueño.
- **El porcentaje se mide con los datos (`pg_database_size`), no con el disco**, que además guarda el WAL. El disco real va algo por encima del número de la alerta; con 70 % y 85 % el margen sigue siendo amplio.
- **La regla de esta política no cambia:** se borra solo lo que dice la §3, también con 8 GB. Más disco no es una razón para guardar logs para siempre.

## 5. Runbook

**Ver qué borraría el barrido hoy, sin tocar nada:**
```sql
select public.run_log_retention(true);
```

**Ejecutarlo a mano:**
```sql
select public.run_log_retention(false);
```
El resultado queda también en `cron_job_heartbeats`, fila `log-retention-sweep`, columna `last_result`.

**Cambiar una ventana** (sin redeploy):
```sql
update public.billing_settings
set value = jsonb_set(value, '{sync_runs,success_days}', '5'::jsonb), updated_at = now()
where key = 'log_retention';
```

**Pausar el barrido:**
```sql
update public.billing_settings
set value = jsonb_set(value, '{enabled}', 'false'::jsonb)
where key = 'log_retention';
```
El latido sigue registrando la corrida como `skipped: disabled`, así que no aparece como un job muerto.

**Ver la capacidad actual:**
```sql
select public.database_capacity_status();
```

**Recuperar espacio en disco después de una purga grande.** `DELETE` solo marca el espacio como reutilizable; el archivo no se achica. Para devolverlo:
```sql
vacuum (full, analyze) cron.job_run_details;
vacuum (full, analyze) cw.sync_runs_v2;
```
- No puede ir dentro de una migración, porque `VACUUM` no corre dentro de una transacción. Se ejecuta desde el SQL Editor de Supabase.
- Toma un bloqueo exclusivo de unos segundos: conviene lanzarlo en un minuto que termine en 9 o 29, lejos de los crons de cada 5 minutos.
- `postgres` tiene el privilegio `MAINTAIN` sobre `cron.job_run_details` (verificado), así que no hace falta pedírselo a Supabase.

## 6. Qué NO hacer (hallazgos negativos)

- **No apagar `cron.log_run`** para ahorrar espacio: se perdería el historial forense de pg_cron. Se recorta, no se apaga.
- **No usar `TRUNCATE`** ni borrar sin la regla de "últimos N": deja vacía la evidencia de frescura del dashboard.
- **No purgar las clases C, D ni E por antigüedad**, aunque pesen. Si alguna llega a pesar, se diseña una estrategia específica: archivar fuera de la base, particionar o anonimizar.
- **No relanzar el error en el manejador de fallo de un job SQL que registra su latido.** Si se relanza, pg_cron aborta la transacción entera y **también revierte la escritura del latido de fallo**: `last_error` y `consecutive_failures` nunca se guardan, y el problema solo se detecta más tarde, por falta de latido (3 veces el intervalo). `run_log_retention` registra el fallo y devuelve el error sin relanzarlo.
  - **Hallazgo, corregido el mismo día** (`20260930140000_sql_heartbeat_no_reraise.sql`): los wrappers SQL anteriores sí seguían ese patrón (`close_due_billing_periods`, `expire_stale_bre_scrape_runs`, las funciones `*_with_heartbeat()`), así que en ellos el latido de fallo nunca llegaba a guardarse. **Probado antes de corregir, no solo razonado**: una función de prueba desechable con el patrón viejo (`perform record_cron_heartbeat(..., false, ...)` seguido de `raise;`) dejó **0 filas** en `cron_job_heartbeats` tras invocarla suelta y dejar que la excepción se propagara — confirma el mecanismo exacto de la pérdida. Las 6 funciones se corrigieron quitando el `raise;` final y devolviendo el conteo parcial (o 0). De paso se encontró y corrigió que `close_due_billing_periods` registraba su latido con el nombre de la función en vez del nombre real del job de cron (`billing-close-due-periods`).
- **Todavía no particionar.** `pg_partman` (no instalado) con `DROP PARTITION` es la herramienta correcta cuando una tabla de log pasa de decenas de millones de filas o varios GB. A esta escala sería complejidad sin beneficio.
- **El "por lotes" no divide la transacción.** Una función `plpgsql` corre en una sola transacción. Los lotes limitan el trabajo de cada corrida, pero no la duración de la transacción. A esta escala (~2.000 filas por día en estado estable) no importa. Si el volumen crece mucho, el siguiente paso es particionar, no un procedimiento con `COMMIT` (no se permite `COMMIT` en un procedimiento `SECURITY DEFINER`).

## 7. Despliegue y medición (2026-09-30)

**Antes de aplicar, se reconcilió el ledger de migraciones** (el mismo drift que ya documenta CLAUDE.md). El archivo `20260928130000_atomic_manual_sale_rpc.sql` se había aplicado por MCP con la versión `20260928174221`. La comparación línea por línea entre la función viva `cw.save_manual_sale_v2` y el archivo mostró que la **única** diferencia eran 3 líneas de comentario agregadas al archivo después de aplicarlo, así que era seguro reconciliar. Se ejecutó `migration repair --status applied 20260928130000` y `--status reverted 20260928174221` (solo cambia metadatos). Después, `db push --dry-run` mostró solo la migración nueva.

**Secuencia ejecutada:**
1. `npm run check` en verde: typecheck, deno lint, `deno check` 26/26 y todos los tests, incluido el nuevo.
2. `npx supabase db push --linked --yes`.
3. Prueba en seco `select public.run_log_retention(true);`: devolvió los conteos y **no borró nada** (`cron.job_run_details` siguió con 110.182 filas).
4. Corrida real `select public.run_log_retention(false);`: borró los mismos conteos, con una fila más en `cron.job_run_details` que cumplió 7 días entre una corrida y otra.
5. `vacuum (full, analyze)` sobre `cron.job_run_details`, `cw.sync_runs_v2` y `public.provider_status_sync_runs`. Funcionó por el MCP de Supabase, que no lo envuelve en una transacción.
6. `npx supabase functions deploy cron-heartbeat-monitor`.
7. Prueba de la alerta: con `capacity_warning_pct` en 1 de forma temporal, se invocó el monitor desde `pg_net` con el mismo JWT de Vault que usa el cron y el body `{"forceCapacityCheck": true}`. Respuesta HTTP 200 `{"capacity":{"level":"warning","alerted":true}}`, con el correo enviado por Resend. El umbral se restauró a 70 enseguida.

| Tabla | Antes | Filas borradas | Después (tras `VACUUM FULL`) |
|---|---|---|---|
| **Base completa** | **236 MB (47,3 %)** | — | **82 MB (16,3 %)** |
| `cron.job_run_details` | 127 MB, 110.181 filas | 96.029 | 8,9 MB, ~14 mil filas (éxito más antiguo: 2026-09-23) |
| `cw.sync_runs_v2` | 29 MB, 14.722 filas | 11.772 | 2,8 MB |
| `public.provider_status_sync_runs` | 12 MB, 17.651 filas | 9.371 | 2,8 MB |
| `cw.raw_ingest_v2` | 3,9 MB, 302 filas | 101 | 3,9 MB (sin `VACUUM FULL`: su peso está en el índice y el TOAST) |

**Protecciones comprobadas en vivo:**
- **Prodeseg** conserva su única corrida de sync (del 2026-09-18) aunque tiene más de 14 días. Es la regla de "últimos N".
- Test 3 y Test 4 conservan su último webhook en `raw_ingest_v2`, que es lo que lee la evidencia de frescura.
- pg_cron siguió escribiendo con normalidad después del `VACUUM FULL`.
- El latido `log-retention-sweep` quedó registrado con éxito y con los conteos en `last_result`.

**Estado estable esperado:** unos 2.000 registros por día en `cron.job_run_details`, conservados 7 días (unos 17 MB). `sync_runs_v2` queda acotado a 3 días de éxitos y 14 de errores por negocio. La base deja de crecer por logs; lo que crezca desde ahora son datos de negocio.

## 8. Cierre de los 3 pendientes (2026-09-30, mismo día)

**1. Jobs SQL que relanzaban el error — corregido.** `supabase/migrations/20260930140000_sql_heartbeat_no_reraise.sql`. Antes de escribirlo se probó la hipótesis con una función desechable: registrar el latido de fallo y luego relanzar deja **0 filas** en `cron_job_heartbeats` (confirmado invocándola suelta, como lo hace pg_cron, y dejando que la excepción se propagara). Se corrigieron las 6 funciones (`close_due_billing_periods`, `expire_stale_bre_scrape_runs`, `expire_stale_payphone_intents_with_heartbeat`, `run_qualified_leads_metering_with_heartbeat`, `suspend_overdue_subscriptions_with_heartbeat`, `enforce_admin_session_max_duration_with_heartbeat`): ya no relanzan, devuelven el conteo parcial (o 0). Efecto: `cron.job_run_details` seguirá mostrando "succeeded" aunque haya habido un fallo real — eso es correcto por diseño, es exactamente para lo que existe `cron_job_heartbeats` (ver la cabecera de `20260829130000_cron_heartbeat_monitor.sql`). De paso se encontró y corrigió que `close_due_billing_periods` registraba su latido como `close_due_billing_periods` (nombre de función) en vez de `billing-close-due-periods` (nombre real del job) — inconsistente con el resto, aunque no rompía la alerta.

**2. Dato legal de retención — sigue pendiente, y así debe quedar anotado.** No es un pendiente de código: ningún documento del repositorio fija cuántos años hay que conservar facturación/documentos fiscales para el país del cliente. La referencia de 7 años para Ecuador (§3, clase D) sigue sin validar con legal. Nada en este cierre lo resuelve — se deja anotado a propósito para que no se pierda, no porque falte trabajo técnico.

**3. Tablas forenses de agosto — borradas.** `cw.forensic_conversations_legacy_20260820`, `_contacts_`, `_messages_`, `_label_events_` (creadas en `20260820130000` como evidencia inmutable del corte a tenant-safe v2) y la función `cw.isolate_legacy_qa_conversation_fixtures` que las leía, retiradas en `supabase/migrations/20260930150000_drop_legacy_forensic_tables.sql`. Verificado antes de borrar: su único lector real se había invocado una sola vez, con la lista cerrada de 12 IDs sintéticos del runbook de corte (`docs/operations/ESTABILIZACION_CHATWOOT_BACKUP_RUNBOOK.md` paso 5) — `cw.qa_conversation_fixtures` ya tenía exactamente esas 12 filas, sin ningún ID pendiente. Sin FKs de otras tablas hacia ellas, sin vistas dependientes, sin referencias en `src/`, `supabase/functions/` ni `scripts/`. Las entradas correspondientes en `supabase/functions/_shared/database.types.ts` también se retiraron a mano (el archivo no se regenera completo, ver CLAUDE.md).

**Incidente aparte confirmado el mismo día, no resuelto por este cierre**: los 503 de Test 3/Test 4 en `cw.sync_runs_v2` desde el 2026-09-25 se deben a que sus instancias de Chatwoot self-hosted fueron recreadas/eliminadas. Test 3 ya fue reconectado; Test 4 todavía no. Ver `docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md` §10-11.
