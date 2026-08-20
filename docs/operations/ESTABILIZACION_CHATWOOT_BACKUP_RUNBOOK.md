# Runbook de estabilización Chatwoot y respaldos

## Orden obligatorio de puesta en producción

1. Rotar primero Cloudflare API token, Supabase PAT/service-role, credenciales QA y cualquier secreto copiado a n8n/CI. Usar una contraseña distinta por cuenta y MFA administrativo. No reutilizar los valores expuestos.
2. Aplicar `20260820130000_chatwoot_tenant_safe_v2.sql` sin desplegar todavía el frontend.
3. Desplegar `chatwoot-sync`, `chatwoot-label-webhook`, `chatwoot-repair-conversations`, `organization-integrations-api`, `cleanup-expired-trials`, `archive-onboarding-live-data`, `generate-ai-report` y `send-scheduled-reports`.
4. Invocar `chatwoot-sync` con service-role: `{"mode":"full","sync_messages":"all"}`. El full recorre todas las páginas, rehidrata v2 y migra una vez los webhooks existentes a su ruta opaca.
5. Aislar los fixtures QA de la cuenta 4 antes de comparar: invocar `cw.isolate_legacy_qa_conversation_fixtures(<organization_id confirmado>, array[900001,900002,900003,900004,900005,900006,900007,900008,900009,900010,900011,900012])`. No inferir la organización desde las tablas legacy contaminadas.
6. Comparar por organización Chatwoot vs `cw.conversations_current_v2`, contactos, mensajes, labels e inboxes. Una ejecución parcial o con `inventory_complete=false` bloquea el corte.
7. Desplegar el frontend que lee v2. Registrar `cutover_started_at` y `rollback_until = now() + interval '72 hours'` en `cw.chatwoot_data_plane_config`.
8. Observar 72 horas: cero diferencias de paridad, cero accesos cross-tenant, webhook <10 s y reconciliación de borrados <10 min. Solo entonces retirar dual-write/legacy mediante una migración separada.

## Evidencia mínima por cuenta

- Último `cw.sync_runs_v2`: `status=success`, inventario completo, páginas y conteos coherentes.
- Webhook firmado con URL `?integration=<uuid>` y `webhook_routed_at` no nulo.
- Repetir un payload no duplica eventos.
- Dos organizaciones con IDs Chatwoot `1` ven únicamente sus propios datos, incluso con view-as.
- Borrado confirmado genera una tombstone sin PII y elimina conversación, mensajes, eventos y raw ingest.

## Respaldo

El workflow `supabase-offsite-backup.yml` prepara esquema y datos de `public`/`cw`/`bre`, espejo de todos los objetos de Storage, ledger de borrados y manifiesto SHA-256. Comprime y cifra el paquete con AES-256-GCM antes de enviarlo al Worker `simplia-leads-backup-ingest`, que solo acepta nombres canónicos, transmite el cuerpo directamente a un binding R2 privado y aplica retención 30 diarios/12 semanales/12 mensuales.

El calendario queda deliberadamente deshabilitado hasta instalar credenciales dedicadas y completar primero un `workflow_dispatch` con restore de prueba. No usar en GitHub el PAT o service-role expuestos en conversaciones. Secretos requeridos: credencial Supabase de backup, clave AES-256 guardada también fuera de GitHub, URL/token dedicado del Worker. El Worker debe responder `401` sin token y nunca ofrece descarga ni listado público.

El script `backup-supabase.sh` conserva el procedimiento alternativo `pg_dump` + Storage S3 + `age`/`rclone` para ejecución desde un runner controlado. Ambos formatos son aceptados por `restore-supabase-drill.sh`.

PITR se habilita desde Supabase con compute Small, siete días de retención y el add-on correspondiente. Es una acción con coste y no puede quedar aplicada por una migración SQL.

Cada trimestre, restaurar con `restore-supabase-drill.sh` en un proyecto aislado, ejecutar checksums, paridad, RLS negativa y E2E, adjuntar tiempos/RPO/RTO y destruir el proyecto de prueba. El ledger de tombstones se reaplica al final. La identidad AES/age nunca se pasa al proyecto de producción.
