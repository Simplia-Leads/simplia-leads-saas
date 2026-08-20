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

El workflow `supabase-offsite-backup.yml` ejecuta un dump nocturno, espejo de todos los objetos de Storage, manifiesto SHA-256 y cifrado `age`. El destino debe ser una cuenta/proyecto distinto, con object lock o lifecycle. Retención automatizada: 30 días, 12 semanas y 12 meses.

Secretos requeridos: conexión directa de Postgres, dos remotos `rclone` (Storage fuente y destino), configuración de rclone y únicamente la clave pública de `age`. La identidad privada de restauración no vive en GitHub.

PITR se habilita desde Supabase con compute Small, siete días de retención y el add-on correspondiente. Es una acción con coste y no puede quedar aplicada por una migración SQL.

Cada trimestre, restaurar con `restore-supabase-drill.sh` en un proyecto aislado, ejecutar checksums, paridad, RLS negativa y E2E, adjuntar tiempos/RPO/RTO y destruir el proyecto de prueba. El ledger de tombstones se reaplica al final.
