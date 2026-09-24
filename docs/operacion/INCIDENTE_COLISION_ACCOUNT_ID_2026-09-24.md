# Incidente 2026-09-24 — colisión de `chatwoot_account_id` entre negocios

| Campo | Valor |
|---|---|
| Fecha del incidente | 2026-09-24 |
| Negocios afectados | Test 3 Leads SaaS (citas) y Test 4 (reuniones), ambos de prueba |
| Clientes reales afectados | Ninguno (a la fecha solo existen negocios de prueba) |
| Tipo | Fuga entre inquilinos (datos y credenciales de un negocio usados para el tráfico de otro) |
| Estado | Punto de entrada del bot **corregido y verificado**; resto de la misma clase de fallo **abierto** (ver §6) |

## 1. Qué vio el usuario

Probando los dos negocios recién reconectados a Chatwoot self-hosted nuevos:

- **Citas (Test 3)**: la bienvenida llegó **dos veces** en la misma conversación.
- **Reuniones (Test 4)**: el bot **no respondió**, y el segundo chat "ni siquiera entró".

## 2. Causa raíz

El nodo `Resolve Business` de los dos workflows del bot identificaba al negocio **solo** por el número de
cuenta de Chatwoot:

```sql
where oca.chatwoot_account_id = {{ $('Webhook').first().json.body.account.id }}::bigint
order by p.created_at asc
limit 1;
```

El 2026-09-22 se reconectaron Test 3 a `chatwoot-test1.simpliaconsulting.com` y Test 4 a
`chatwoot-test2.simpliaconsulting.com`. Son dos instalaciones distintas y **cada una numera sus cuentas
desde 1**, así que las dos organizaciones quedaron con `chatwoot_account_id = 1`. La consulta elegía siempre
la más antigua: Test 3.

El esquema ya permitía esta situación de forma deliberada: la migración
`20260820130000_chatwoot_tenant_safe_v2.sql` cambió la unicidad a `(base_url, account_id)` y creó
`webhook_route_token` por organización, que el webhook de etiquetas (`chatwoot-label-webhook`) ya usaba vía
`?integration=`. Pero el webhook del bot y n8n nunca se migraron a ese token. Mientras ningún par de
negocios compartió número, no se notó.

## 3. Evidencia (ejecuciones reales de n8n)

| Ejecución | Workflow | Origen real | Resuelto como | Efecto |
|---|---|---|---|---|
| 44288 | citas | Test 3, conv #1, "hola" | Test 3 | Correcto |
| 44289 | reuniones | **Test 4**, conv #1, "info" | **Test 3** | Respondió "Bienvenido a Coriesgos" dentro de la conv #1 de Test 3 → **bienvenida doble** |
| 44291 | citas | Test 3, conv #2, "qque hacen" | Test 3 | Correcto |
| 44292 | reuniones | **Test 4**, conv #2, "que hacen" | **Test 3** | PUT a un contacto inexistente en `chatwoot-test1` → 404 → **Test 4 no recibió nada** |

Efectos colaterales de 44289, todos sobre Test 3:

- usó la clave OpenAI de Test 3;
- escribió en su memoria (`n8n_chat_histories` 6866 y 6867);
- aplicó etiquetas, asignó agente y actualizó `score`/`canal` en su contacto 2.

## 4. Arreglo aplicado (Fase 1)

1. **URL con token.** El webhook "SimpliaLeads Bot" de cada negocio lleva
   `?integration=<webhook_route_token>`. Se construye en un único lugar,
   `supabase/functions/_shared/n8n-bot-webhook.ts` (test: `tests/features/n8nBotWebhookUrl.test.mjs`), y lo
   usan `organization-integrations-api` (activación desde `/admin`) y `onboarding-bre-api`
   (`ensureN8nBotWebhook`, al cambiar de objetivo).
2. **Limpieza de URLs viejas.** `ensureChatwootWebhook` compara la URL exacta, así que al aprovisionar se
   borran todas las variantes obsoletas (sin token y la del otro objetivo). Sin esto quedarían dos webhooks
   del bot y cada mensaje recibiría dos respuestas.
3. **Secreto de firma guardado.** El secreto que Chatwoot devuelve al crear el webhook del bot ya no se
   descarta: se guarda en el vault como `chatwoot_bot_webhook_secret` (migración
   `20260924120000_chatwoot_bot_webhook_secret_key.sql`). Queda reservado para verificar la firma HMAC.
4. **n8n** (`N8N_WORKFLOW.md §53`, `scripts/n8n_route_bot_by_integration_token.mjs`):
   - `Resolve Business` filtra por token + cuenta, con parámetros en array: ya no se interpola nada del
     request, lo que además elimina una inyección SQL en un webhook público.
   - Sin token, solo resuelve si una única organización tiene ese `account_id`.
   - Si no resuelve, `BUSINESS_RESOLVED_GATE` detiene el flujo. Para mensajes entrantes lanza una alerta
     vía Technical Support.
5. **Limpieza.** Se borraron las filas contaminadas 6866 y 6867 de la memoria de Test 3. Lo visible en
   Chatwoot (el mensaje duplicado, la etiqueta y el score en el contacto 2 de Test 3) es dato de prueba y se
   dejó.

### Verificación hecha

- **Consulta nueva probada directo en la base, 6 casos, todos correctos**: token Test 3 → Test 3; token
  Test 4 → Test 4; sin token con cuenta ambigua → nada; token con otra cuenta → nada; token basura → nada;
  vacío → nada.
- **API de Chatwoot**: cada instancia tiene exactamente un webhook de bot, con su token, y los webhooks
  viejos (id 2) se borraron. El secreto de cada negocio quedó guardado.
- **Workflows**: `npm run verify:n8n` en verde, incluidas las reglas `§53`, y workflows exportados a
  `n8n/workflows/`.

## 5. Por qué no se usa verificación HMAC todavía (hallazgo)

El sandbox de n8n de esta instancia **no permite `require("crypto")`**. El nodo `payload Meta CAPI` ya
implementa SHA-256 en JS puro por eso mismo. Verificar la firma de Chatwoot (`x-chatwoot-signature` =
HMAC-SHA256 sobre `"<timestamp>.<cuerpo crudo>"`) exige:

- el cuerpo **crudo** exacto;
- un HMAC en JS puro, o un gateway en una Edge Function que reutilice `verifyChatwootSignature`
  (`chatwoot-label-webhook`).

Antes de exigirla hace falta:

- un spike con un workflow desechable;
- un periodo en modo solo-registro.

Si el esquema de firma no coincidiera, exigirla de entrada dejaría mudos a todos los bots.

## 6. Pendiente: el resto de la misma clase de fallo

La auditoría encontró más caminos que resuelven un negocio por `account_id` o leen tablas `cw.*` legacy
indexadas por cuenta. Ninguno causó el síntoma reportado, pero son la misma falla.

**Pueden mezclar datos entre negocios:**

- `cw.meta_capi_configs` / `cw.meta_ads_configs` tienen `unique(account_id)` y no tienen `organization_id`.
  Además, `hasOperationalAccountAccess` hace `.maybeSingle()` y falla con dos filas.
- `send-scheduled-reports` lee `cw.commercial_audit_events` filtrando solo por fecha (con `service_role`).
- `generate-ai-report` lee por `chatwoot_conversation_id` y lee `dashboard_tag_settings` por cuenta.
- `run_qualified_leads_metering`, `count_whatsapp_messages` y `count_whatsapp_messages_for_subscriptions`
  calculan sobre las tablas legacy. Esto afecta a la facturación.
- `chatwoot-sync` hace un `DELETE` sobre el `label_catalog` legacy filtrando solo por `account_id`.
- `organization_id_for_chatwoot_account()` devuelve una fila arbitraria cuando hay varias.
- La RLS legacy `is_member_of_chatwoot_account` da acceso por cuenta, no por organización.

**Endurecimiento:**

- 19 nodos Postgres de citas y reuniones todavía interpolan valores del request sin parametrizar.
- La firma HMAC (ver §5).
- El retiro de las tablas `cw.*` legacy.

**Regla que deja este incidente:** *nunca adivinar el inquilino*. Ningún camino puede resolver un negocio
desde `account_id` solo. Si la resolución es ambigua, no se resuelve y se avisa. Jamás un `limit 1` sobre
un conjunto ambiguo.
