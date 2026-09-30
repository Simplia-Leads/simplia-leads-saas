# Incidente 2026-09-30 — conversaciones duplicadas en Telegram + regresión silenciosa en `chatwoot-label-webhook`

| Campo | Valor |
|---|---|
| Fecha del incidente | 2026-09-30 |
| Negocios afectados (síntoma original) | Seguros Suarez (`chatwoot-test3`) y Bolsa De Valores Quito (`chatwoot-test4`), ambos de prueba, recién creados ese mismo día |
| Clientes reales afectados | **Ninguno.** Prodeseg (el único cliente real, `organization_id 9defe45f-...`) no tiene Chatwoot conectado todavía (`organization_chatwoot_accounts` vacío para esa organización) — nunca recibió un solo webhook de este tipo, así que quedó fuera del alcance de los dos hallazgos de este documento |
| Tipo | (1) condición de carrera dentro de Chatwoot al crear conversaciones · (2) regresión propia: una llamada seguía escribiendo en una tabla legacy borrada, y abortaba el webhook completo |
| Estado | **Cerrado.** Los dos fixes están desplegados (`chatwoot-label-webhook` v63) y verificados en vivo contra `chatwoot-test4` |

## 1. Qué vio el usuario

Probando `chatwoot-test3` (Seguros Suarez) y `chatwoot-test4` (Bolsa De Valores Quito), recién creados, por
Telegram: en Bolsa De Valores, un `/start`, otro `/start` y un `info` enviados casi de inmediato (dentro del
mismo segundo) crearon **3 contactos/conversaciones** para el mismo usuario de Telegram, y cada una recibió
su propia respuesta completa de bienvenida — el cliente vio el mensaje de bienvenida 3 veces. En Seguros
Suarez, `/start` y `hola` (separados 44s) sí cayeron en la misma conversación, como debía ser.

## 2. Causa raíz (hallazgo 1): Chatwoot no es atómico creando la primera conversación de un contacto

Verificado leyendo directo la API de Chatwoot de `chatwoot-test4` (no son 3 contactos, es **el mismo**
contacto de Telegram — `social_telegram_user_id 6753171417`, contacto interno id 2 — con **3 conversaciones**
reales, `id` 1/2/3, todas creadas dentro del mismo segundo, cada una con exactamente un mensaje entrante
distinto: conv 3 → `/start`, conv 2 → `/start`, conv 1 → `info`):

```
conv 1: mensaje entrante "info"    (source_id 3) — created_at 1790784877
conv 2: mensaje entrante "/start"  (source_id 2) — created_at 1790784878
conv 3: mensaje entrante "/start"  (source_id 1) — created_at 1790784877
```

Chatwoot resuelve "¿ya existe una conversación abierta para este `contact_inbox`?" con un find-or-create que
no es atómico. Cuando los tres mensajes de Telegram llegan casi simultáneamente y **todavía no existe
ninguna conversación**, cada uno de los tres workers que los procesa hace el mismo SELECT, ninguno ve todavía
el INSERT de los otros, y los tres terminan creando su propia conversación nueva. El bot de n8n **sí**
respondió correctamente, una vez por conversación — el problema nunca estuvo en n8n ni en la resolución de
tenant: Chatwoot ya había creado las 3 conversaciones antes de que nuestro webhook o el bot llegaran a
verlas. No es la colisión de `chatwoot_account_id` de `INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md` —
`chatwoot-test3`/`chatwoot-test4` son hosts distintos, sin colisión posible.

No hay forma de arreglar esa carrera del lado de Chatwoot (no es código de este repo). Lo que sí se puede
garantizar es el invariante de producto: **como mucho una conversación ABIERTA por contacto+inbox.**

### Arreglo

`supabase/functions/_shared/conversation-dedup.ts` (nuevo) + un enganche en
`supabase/functions/chatwoot-label-webhook/index.ts` sobre el evento `conversation_created` (que ya recibía
ese webhook, no se añadió ninguna suscripción nueva):

1. Al nacer una conversación, consulta en vivo `GET /contacts/{id}/conversations` de Chatwoot.
2. Si el mismo contacto ya tiene otra conversación **abierta** en el **mismo inbox**, y esa otra es **más
   antigua**, esta conversación es el duplicado: se resuelve (`POST .../toggle_status`) y se deja una nota
   privada apuntando a la conversación canónica.
3. Si esta conversación es la más antigua (o no hay otra abierta), no se toca nada — converge sola sin
   necesitar que las tres ejecuciones se coordinen entre sí, cada una solo necesita ver si hay algo *más
   viejo* que ella.

Corre en cuanto Chatwoot crea la conversación (una llamada HTTP, bajo el segundo), muy por delante del
buffer `Wait_0s` de ~90s que el bot de n8n usa antes de responder — en la práctica el bot nunca llega a
contestar dentro de un duplicado. Es best-effort (try/catch, nunca rompe el webhook principal), mismo patrón
que el reparto de leads (`syncLeadAssignment`) en el mismo archivo. No toca canal: aplica a cualquier inbox,
no solo Telegram.

### Verificación (en vivo, contra `chatwoot-test4`)

1. Limpieza manual de las 3 conversaciones preexistentes (conv 2 y 3 resueltas a mano, conv 1 quedó como
   canónica).
2. Creada una 4ª conversación real vía la API de Chatwoot para el mismo contacto+inbox (simulando la
   carrera).
3. Enviado un webhook `conversation_created` sintético pero **firmado con el secreto real** de la
   organización (HMAC-SHA256, mismo esquema que usa Chatwoot) contra la función ya desplegada.
4. Resultado: HTTP 200, y la conversación 4 quedó **resuelta automáticamente** con la nota privada esperada
   ("Conversación duplicada: … Fusionada automáticamente — la activa es la #1."). Solo la conversación 1
   sigue abierta.

## 3. Causa raíz (hallazgo 2, encontrado verificando el fix anterior): `insertTenantCw` seguía escribiendo en una tabla legacy borrada

Al probar el webhook sintético del hallazgo 1 la primera vez, la función devolvió:

```
400 {"success":false,"error":"insert cw.raw_ingest: Could not find the table 'cw.raw_ingest' in the schema cache"}
```

`cw.raw_ingest` (sin `_v2`) fue una de las tablas legacy de `cw.*` que `INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md`
§7 documenta como **borradas el 2026-09-28** (migración `20260928120000`). `chatwoot-label-webhook/index.ts`
seguía llamando:

```ts
await insertTenantCw(supabase, "raw_ingest", {...}, organizationId, true); // ← el 5º argumento (writeLegacy) quedó en `true`
```

`insertTenantCw` (en `_shared/tenant-safe-cw.ts`) primero inserta en `cw.raw_ingest_v2` (que sí existe y
**sí tenía filas nuevas**, confirmando que esa primera mitad funcionaba) y, si `writeLegacy === true`, hace
una SEGUNDA inserción en la tabla sin sufijo — que ya no existe. Esa segunda inserción lanzaba, y como es la
**primera** llamada real del handler (antes de subir conversación, contacto, mensajes, eventos de etiqueta o
disparar el reparto de leads), el webhook completo abortaba con 400 en cada invocación, sin tocar nada de lo
que de verdad hace.

Es la **única** llamada de todo el repo con este problema — se confirmó con un grep de `writeLegacy`/
`insertTenantCw(`/`dualUpsertCw(` sobre `supabase/functions/`: todas las demás ya omiten `writeLegacy` (el
default es `false`) desde el corte del 2026-09-24/28.

### Impacto real medido (no es tan grande como parecía al principio)

Confirmado con SQL contra `cw.raw_ingest_v2`/`cw.conversation_label_events_v2` (la tabla de raw_ingest sí
recibía todas las filas — el error ocurría después):

- **Prodeseg (cliente real): 0 eventos, nunca.** No tiene Chatwoot conectado todavía, así que nunca llegó a
  ejecutar esta ruta del código.
- **Test 3 Leads SaaS (negocio de prueba activo, batería conversacional): 5 eventos afectados**, una sola
  ráfaga el 2026-09-29 entre 20:16:36 y 20:19:11 UTC. Sync/contacto/mensajes/reparto de esos 5 eventos
  quedaron sin procesar en tiempo real para esa ventana puntual; el estado se recuperó solo con el siguiente
  cambio de etiqueta o con el próximo `chatwoot-sync` diario.
- **Seguros Suarez / Bolsa De Valores Quito (hoy): las duplicadas del hallazgo 1** — es justo lo que llevó a
  encontrar esta regresión.

Dado el alcance (un cliente real sin exposición, y una sola ráfaga de 5 eventos en un negocio de prueba), no
se hizo ningún backfill retroactivo — el dato principal (el estado real en Chatwoot) nunca se perdió, solo se
quedó sin reflejar hasta el siguiente sync por lotes. Si algún día se necesita, los payloads completos de
esos 5 eventos siguen en `cw.raw_ingest_v2.payload` (esa mitad de la escritura sí llegó a completarse).

### Arreglo

Una línea: `insertTenantCw(supabase, "raw_ingest", {...}, organizationId, false)`.

### Verificación

El mismo webhook sintético del hallazgo 1, reenviado tras el redeploy: pasó de 400 a 200, y de ahí en
adelante el resto del handler (conversación, contacto, mensaje, reparto, discovery) corrió completo —
confirmado por la resolución automática del duplicado en el §2.

## 4. n8n: no hizo falta tocar nada

Los dos hallazgos viven enteramente en `chatwoot-label-webhook` (una Edge Function de Supabase) y en el
comportamiento interno de Chatwoot. Ninguno de los dos workflows (`citas.json`/`reuniones.json`) participa en
crear conversaciones de Chatwoot ni en la ruta de `insertTenantCw` — el bot solo responde dentro de la
conversación que el webhook `message_created` le indica. `npm run verify:n8n` no reporta ningún hallazgo
nuevo relacionado con esto.

## 5. Qué se desplegó

- `supabase/functions/_shared/conversation-dedup.ts` — nuevo.
- `supabase/functions/chatwoot-label-webhook/index.ts` — engancha el módulo anterior en
  `conversation_created`, factoriza `resolveChatwootAccessForOrg` (reutilizado también por el reparto de
  leads, que antes duplicaba la misma resolución de token+URL), y corrige `writeLegacy` a `false`.
- Desplegado como `chatwoot-label-webhook` versión 63 (`verify_jwt: false`, sin cambios respecto a antes).
- `npm run typecheck:functions:full` (26/26) y `npm run check` completo en verde antes de desplegar.

## 6. Limpieza de datos de prueba

En `chatwoot-test4` (Bolsa De Valores Quito): las 3 conversaciones originales del incidente (creadas antes
del fix) se resolvieron a mano, dejando la conversación 1 como canónica. La conversación 4 (creada durante la
verificación del fix) quedó resuelta automáticamente por el propio código nuevo. Ninguna se borró — son
datos de prueba y quedan como evidencia, igual que el criterio ya establecido en
`INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md`.
