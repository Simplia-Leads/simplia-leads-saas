# Incidente: webhooks de un negocio borrado disparaban alertas en n8n (2026-10-27)

## Qué pasó

Se creó el negocio de pruebas **testpayhone** (objetivo reuniones) y se conectó al Chatwoot self-hosted `chatwoot-test4`, cuenta 1. El asistente respondía bien. Aun así, cada mensaje generaba un correo y un WhatsApp de «Technical Support Simplia Leads» desde el workflow de **citas**:

> Webhook del bot sin negocio identificable: integration=fdeb4650…, account_id=1

(ejecución 66669 de citas, alerta 66671).

## Causa

Esa cuenta de Chatwoot conservaba los dos webhooks del negocio que la usaba antes, que ya estaba borrado: «SimpliaLeads Sync» y «SimpliaLeads Bot», ambos con `?integration=fdeb4650…`. Ese token no pertenece a ningún negocio vivo.

- **El webhook Bot** era una conexión directa Chatwoot → n8n (citas), de antes de la entrega durable. Con cada mensaje, citas buscaba el negocio por el token, no lo encontraba y se detenía en «Webhook sin negocio identificable», que alerta a soporte.
- **La respuesta real sí llegaba.** testpayhone recibe los mensajes por su propio Sync firmado y por la cola durable (`bot_delivery_mode = durable`) hacia reuniones.

Dos huecos dejaron vivos esos webhooks:

1. **Borrar un negocio desde /admin no quitaba sus webhooks de Chatwoot.** El ejecutor `delete_organization` llamaba a `purge_organization_data`, que borra el mapeo y el token del vault, pero no tocaba Chatwoot. El cron de pruebas vencidas (`cleanup-expired-trials`) sí los quitaba.
2. **Conectar un negocio solo limpiaba sus propias variantes de URL**, nunca los restos de otro negocio en la misma cuenta.

## Corrección

**Limpieza inmediata.** Se borraron los webhooks 1 y 2 de `chatwoot-test4`, cuenta 1. Antes se comprobó que los dos llevaran el token `fdeb4650…`. Ahora solo queda el Sync de testpayhone.

**Nueva función `deleteForeignSimpliaWebhooks`** (`_shared/chatwoot-webhooks.ts`). Borra los webhooks de SimpliaLeads cuyo `integration` no es el token del negocio actual. Se consideran de SimpliaLeads los que apuntan a la URL base de `chatwoot-label-webhook` o a uno de los dos webhooks de bot de n8n.

- No toca webhooks sin token, porque ya tienen su propia limpieza.
- Tampoco toca webhooks que no sean de SimpliaLeads.
- Es seguro porque cada cuenta (instancia + `account_id`) pertenece a un solo negocio a la vez; lo garantiza el índice único `organization_chatwoot_accounts_instance_account_key`.

Se llama en dos lugares:

1. Al conectar Chatwoot (`saveChatwootCredentialsForOrg`, en `organization-integrations-api`).
2. En el barrido diario de `chatwoot-sync` (modo `full`). Así también se limpian las cuentas que ya estaban conectadas. Si falla, no detiene la sincronización.

**Borrar un negocio desde /admin ahora quita sus webhooks**: el Sync y el Bot de los dos objetivos, con su token.

- El mapeo y el token se leen antes del purge, y los webhooks se borran solo si el purge terminó bien.
- Si Chatwoot falla, queda como aviso y el borrado sigue.

**Prueba:** `tests/features/chatwootForeignWebhooks.test.mjs`.

La corrección vale igual para citas y para reuniones, porque cubre las dos URL de bot.
