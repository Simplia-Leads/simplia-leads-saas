# Entrega durable Chatwoot → n8n

**Vigente desde:** 23 de octubre de 2026.

## Problema que resuelve

El webhook directo de Chatwoot a n8n era `fire-and-forget`. Si el workflow de citas o reuniones se publicaba, reiniciaba o no tenía su ruta registrada en ese instante, Chatwoot podía no reintentar el evento. El mensaje sí quedaba en Chatwoot y en la réplica `cw`, pero el asistente nunca lo recibía.

El incidente real que cerró este diseño fue el mensaje `hola` enviado a Prodeseg el 23-oct-2026 a las 11:07:52 (America/Guayaquil): llegó a Chatwoot, el webhook de sincronización lo persistió, no existió ejecución de reuniones en n8n y el bot quedó sin responder. El evento se recuperó una sola vez de forma firmada y produjo la respuesta esperada.

## Flujo vigente

```text
Chatwoot
  → chatwoot-label-webhook (firma y tenant obligatorios)
  → public.bot_event_deliveries (UNIQUE por negocio + mensaje + workflow)
  → intento inmediato firmado
  → n8n citas o reuniones
       └─ si falla: pending + backoff
            → bot-delivery-worker (pg_cron cada minuto)
            → reintento hasta aceptación
```

- Solo se encolan eventos `message_created` entrantes y no privados.
- El objetivo `appointments`/`meetings` sale de `integration_project_ids`; nunca se infiere del texto del cliente.
- La URL de n8n conserva `webhook_route_token`, por lo que dos instancias con el mismo `account_id` no colisionan.
- Cada reenvío se firma con el secreto HMAC por organización guardado en Vault.
- La cola usa `FOR UPDATE SKIP LOCKED` y lease de dos minutos; el intento inmediato y el cron pueden ejecutarse a la vez sin duplicar una entrega.
- La restricción única absorbe reintentos de Chatwoot.
- `organization_chatwoot_accounts.bot_delivery_mode` permite migración y rollback por negocio (`direct`/`durable`).
- Los webhooks directos `SimpliaLeads Bot` se eliminan al activar `durable`; se conserva únicamente `SimpliaLeads Sync` en Chatwoot.
- Los dos workflows tienen la compuerta `DURABLE_DELIVERY_SOURCE`: en modo `durable` solo continúan eventos que traen el identificador interno `x-simplia-delivery-id`. Así, un webhook directo antiguo que reaparezca después de una caída de Chatwoot queda neutralizado sin duplicar respuestas.
- Si una instancia de Chatwoot está temporalmente fuera de línea durante la migración, el negocio puede quedar en `durable` de inmediato; la limpieza física del webhook directo se completa al reconectar, mientras la compuerta de n8n impide que ese webhook procese mensajes.

## Operación

Migración idempotente de negocios existentes:

```sh
node --env-file=.env --env-file=.env.qa scripts/n8n_migrate_bot_webhooks_to_durable_ingress.mjs
node --env-file=.env --env-file=.env.qa scripts/n8n_migrate_bot_webhooks_to_durable_ingress.mjs --apply
```

La salida nunca imprime secretos ni la query privada `integration`.

Diagnóstico de pendientes:

```sql
select organization_id, workflow_key, status, attempts, next_attempt_at,
       last_http_status, left(last_error, 160) as last_error
from public.bot_event_deliveries
where status <> 'delivered'
order by created_at;
```

No se deben volver a crear webhooks directos Chatwoot → n8n. La activación de Chatwoot y el cambio de objetivo eliminan cualquier variante directa y dejan `bot_delivery_mode='durable'`.

La topología durable forma parte del inventario versionado de ambos workflows. Después de cualquier edición en n8n se debe ejecutar `npm run verify:n8n`; el control exige la ruta `VERIFY_CHATWOOT_SIGNATURE → DURABLE_DELIVERY_SOURCE → Variables`.

