# Incidente 2026-09-24 — colisión de `chatwoot_account_id` entre negocios

| Campo | Valor |
|---|---|
| Fecha del incidente | 2026-09-24 |
| Negocios afectados | Test 3 Leads SaaS (citas) y Test 4 (reuniones), ambos de prueba |
| Clientes reales afectados | Ninguno (a la fecha solo existen negocios de prueba) |
| Tipo | Fuga entre inquilinos (datos y credenciales de un negocio usados para el tráfico de otro) |
| Estado | **Cerrado por completo el 2026-09-28.** Fases 1-3 el 24-09; prueba viva con mensajes reales el 25-09; firma HMAC exigida y tablas legacy borradas el 28-09 (ver §7) |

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


## 5. Fase 2 — el resto de la misma clase de fallo (cerrada)

La auditoría encontró más caminos que resolvían un negocio por `account_id` o leían las tablas `cw.*`
legacy, cuya clave es `chatwoot_conversation_id` a secas. Con dos instancias en la cuenta 1, **las
conversaciones 1 y 2 de Test 3 y de Test 4 ocupaban las mismas 2 filas legacy y se pisaban entre sí**
(verificado en la base). Todo se movió a lo que ya era fuente de verdad desde `20260820130000`: tablas
`_v2` y claves por `organization_id`.

| Punto | Qué pasaba | Arreglo | Commit |
|---|---|---|---|
| Meta CAPI / Ads | `cw.meta_*_configs` únicas por `account_id`: **Test 4 leía el dataset y el token de Meta de Test 3**, en el dashboard y en el bot | Migración `20260924130000` (`organization_id`, único por negocio; backfill inequívoco o con la evidencia del onboarding; filas huérfanas de la cuenta 4 vieja eliminadas). `meta-capi`/`meta-campaign-insights` resuelven el negocio desde la sesión (`_shared/request-organization.ts`) y rechazan un `accountId` ajeno con 409. n8n une `mcc`/`mac` por negocio (`§54`) | `a53ffd4` |
| Respaldo global de Meta Ads | `META_AD_ACCOUNT_ID`/`META_SYSTEM_USER_TOKEN` se usaban para cualquier negocio sin configuración propia. No estaban definidos, pero habrían mostrado esa cuenta a todos | Eliminado | `a53ffd4` |
| **Facturación de SQLs** | `run_qualified_leads_metering` sobre tablas legacy: **a Test 4 se le facturaron 2 SQLs "calificados" en julio**, dos meses antes de que existiera | Migración `20260924140000`: medición sobre `_v2` por negocio; se borraron los 2 SQLs espurios (calificación anterior a la creación del negocio + insertados después de la reconexión) | `4e4165a` |
| Conteo de WhatsApp facturable | `count_whatsapp_messages(_for_subscriptions)` sobre legacy | Mismo cambio, las dos funciones alineadas línea a línea (test `tenantByOrganizationGuards`) | `4e4165a` |
| Reportes por correo | `send-scheduled-reports` leía la auditoría comercial **solo por fecha** (eventos de todos los negocios en el correo de uno) y la configuración con `account_id = 0`, una fila inexistente. La corrida IA diferida no pasaba el negocio | Vista nueva `cw.commercial_audit_events_v2` (por negocio, `security_invoker`), lectura por negocio, `organization_id`/`chatwoot_account_id` en la corrida | `4e4165a` |
| Reportes IA del dashboard | `generate-ai-report` leía la auditoría por id de conversación y la configuración por cuenta | Igual que arriba | `4e4165a` |
| Configuración del embudo | El frontend filtraba `dashboard_tag_settings` por negocio **y** cuenta: Test 3 perdió su configuración al pasar de la cuenta 4 a la 1 | Solo por negocio (la tabla ya era única por negocio); `account_id` alineado | `4e4165a` |
| Importaciones | RLS de `import_batches(_errors)` por cuenta de Chatwoot | RLS `can_access_organization_data` | `4e4165a` |
| Salud de canales | `loadLastInboundByInbox` filtraba mensajes solo por cuenta | + filtro por negocio | `4e4165a` |
| `label_catalog` | `chatwoot-sync` hacía `DELETE` en legacy filtrando solo por cuenta: borraba las etiquetas del otro negocio | Eliminado | `4e4165a` |
| `organization_id_for_chatwoot_account()` | Devolvía una fila arbitraria con cuenta compartida | Falla explícitamente (`P0001`) si la cuenta tiene más de un dueño | `4e4165a` |
| Activación | Nadie se enteraba de que otro negocio ya usaba la misma cuenta | Aviso en la respuesta de activación + log estructurado | `4e4165a` |

## 6. Fase 3 — endurecimiento (cerrada)

**3.3 Tablas legacy congeladas, sin DROP** (`4e4165a` + `cea87f5`). Antes de tocar nada se verificó que
nadie las lee: funciones SQL (tras la migración de facturación), Edge Functions, el bundle del frontend
**ya desplegado** y los cuatro workflows de n8n. Después:

- se apagó la doble escritura (`dualUpsertCw`/`insertTenantCw` con `writeLegacy` en `false` por defecto);
- se revocó `authenticated`/`anon` sobre las 22 relaciones legacy (migración `20260924150000`).

`service_role` conserva el acceso, porque la purga legacy todavía las limpia. El DROP queda para después
de un periodo sin que nadie las eche de menos.

**3.4 View-as por negocio.** `x-admin-view-account` solo lo leía `is_member_of_chatwoot_account()`, la RLS
de las tablas legacy. Sin acceso de clientes a ellas, "Entrar como administrador" queda gobernado
únicamente por `can_access_organization_data()` (por negocio). `meta-capi` y `meta-campaign-insights`
se sumaron a `ADMIN_VIEW_EDGE_FUNCTIONS`.

**Verificado con sesiones reales** de los dueños de Test 3 y Test 4 (PostgREST + `meta-capi`):

- cada uno ve solo sus conversaciones, su auditoría y su configuración;
- las tablas legacy responden `42501`;
- Test 3 ve su Meta, Test 4 no ve ninguno, y un `accountId` ajeno recibe 409.

**3.2 SQL parametrizado en n8n** (`6a17649`). 21 nodos Postgres de citas y reuniones interpolaban
valores dentro del SQL. Algunos de esos valores (fecha, hora y sede) salen del texto del modelo, así que
un cliente podía empujar por prompt una comilla hasta la base.

- Cada `'{{ E }}'` pasa a `$n::text` y los valores van en `queryReplacement` en forma de array.
- De paso, `COBROS_CHECK_EXISTING` buscaba citas **solo por `conversation_id`**, así que la cita de un
  negocio le decía al otro "ya pagó". Ahora filtra por negocio.
- Verificado ejecutando las 21 consultas con `PREPARE`/`EXECUTE` dentro de `begin`/`rollback`, incluida
  una sede con comilla.
- Regla `§55`.

**3.1 Firma HMAC del webhook del bot** (`c116474`), en **modo solo-registro**. Hallazgos del spike, hecho
con un workflow desechable que se creó, se probó y se borró:

- Chatwoot self-hosted **sí** firma: `x-chatwoot-signature` (`sha256=<hex>`) + `x-chatwoot-timestamp`.
- El Webhook con `options.rawBody = true` conserva `json.body` igual y agrega los **bytes exactos** en
  `binary.data`. Solo se leen con `getBinaryDataBuffer` desde el nodo que recibe ese item.
- **En el sandbox del Code node no existe `crypto`, ni siquiera `crypto.subtle`**. Re-serializar el JSON
  no sirve para verificar, porque no reproduce los bytes que firma Ruby.

Implementación:

- **Webhook:** `rawBody` activado → `CAPTURE_RAW_BODY`.
- **`Resolve Business`:** trae `chatwoot_bot_webhook_secret`.
- **`VERIFY_CHATWOOT_SIGNATURE`** (entre `BUSINESS_RESOLVED_GATE` y `Variables`): HMAC-SHA256 en JS
  puro que anota `signature_status` y `signature_timestamp_stale` sin bloquear (`ENFORCE = false`).
- **Código probado:** vive en `scripts/n8n/chatwoot-signature-code.mjs`, y
  `tests/features/n8nChatwootSignatureCode.test.mjs` lo ejecuta tal cual contra `node:crypto`.
- Regla `§56`.

**Verificado con tráfico real sin gastar modelo:** una nota privada en la conversación 1 de cada
instancia genera `message_created`, pero termina en `Incoming Message? → false`, sin efectos. Las dos
dieron `signature_status = valid`, y cada una se resolvió a **su propio** proyecto: Test 4 a
`c76756c2…`, no al de Test 3.

## 7. Cierre (2026-09-25 a 2026-09-28)

Los tres pendientes de la versión anterior de esta sección quedaron cerrados:

**1. Prueba viva con mensaje entrante (2026-09-25).** El usuario escribió en los dos widgets reales.
Revisado por lectura de las ejecuciones de n8n: Test 3 recibió su bienvenida de citas una sola vez y desde
`chatwoot-test1`; Test 4 recibió la de reuniones, agrupó una ráfaga de mensajes sueltos en una sola
respuesta y salió desde `chatwoot-test2`. Ningún mensaje se cruzó entre negocios. Test 3 no respondió a un
segundo intento por estar fuera de su horario de atención configurado (comportamiento correcto, no un bug
de este incidente).

**2. Firma exigida (2026-09-28).** `node scripts/n8n_set_signature_enforce.mjs --report` mostró 28/28 y
44/44 ejecuciones con `signature_status: valid`, ninguna inválida. Se aplicó `--on --apply citas` y
`--on --apply reuniones`; `VERIFY_CHATWOOT_SIGNATURE` quedó con `ENFORCE = true` en los dos workflows
(`verify:n8n §56` sigue en verde, exige explícitamente que el nodo declare `ENFORCE`, sea `true` o
`false`). A partir de aquí una firma inválida o ausente hace fallar la ejecución y alerta a Technical
Support; el bot no responde a un webhook que no pueda verificar.

**3. DROP de las tablas legacy (2026-09-28, migración `20260928120000`).** Antes del DROP se verificó que
`public.purge_organization_data_legacy_20260820` las descubre por `information_schema` en tiempo de
ejecución (nunca por nombre fijo) y por lo tanto no necesitaba ningún cambio — se adaptó sola. Dos
hallazgos reales durante el ensayo en transacción con rollback, ninguno de los dos documentado hasta ahora:

- **Seis tablas `_v2` comparten la secuencia física de `id` con su par legacy** (`attribute_definitions`,
  `contact_inboxes`, `conversation_attribute_history`, `label_catalog`, `raw_ingest`, `sync_runs`) — se
  crearon con `LIKE ... INCLUDING DEFAULTS`, que copia el `nextval('cw.x_id_seq')` literal en vez de crear
  una secuencia propia. Sin `ALTER SEQUENCE ... OWNED BY <tabla>_v2.id` antes del `DROP TABLE` de la
  legacy, Postgres habría arrastrado la secuencia consigo y roto el `DEFAULT` de la tabla `_v2` que sigue
  viva. Verificado tras el DROP real que las seis secuencias sobrevivieron y quedaron en manos de su `_v2`.
- **Tres políticas RLS `tenant_isolation` (`contact_attribute_history`, `conversation_attribute_history`,
  `conversation_label_events`) estaban escritas como un `EXISTS` contra `contacts_current`/
  `conversations_current`**, así que Postgres bloqueaba el `DROP TABLE` de estas últimas mientras esas
  políticas siguieran vivas en la otra tabla — hubo que reordenar `conversation_label_events` para que se
  borrara antes que `conversations_current`, no en el lote de tablas independientes donde estaba
  originalmente.

Todo el DROP se probó primero dentro de `begin; … rollback;` (sin tocar datos) y luego se aplicó con
`supabase db push`. Verificado después: 0 relaciones legacy quedan en el esquema `cw`, las 14 tablas `_v2`
y sus 6 secuencias compartidas siguen intactas, `run_qualified_leads_metering()` y
`count_whatsapp_messages()` siguen funcionando, y `npm run typecheck:functions:full` sigue en 26/26.
`supabase/functions/_shared/database.types.ts` **no se regeneró a propósito**: nada en el repo referencia
ya esas 22 relaciones (confirmado por grep antes del DROP), así que sus tipos quedan como código muerto
inofensivo en el archivo committeado; regenerarlo con el MCP sin acotar esquemas arriesgaba perder los
parches de nulabilidad ya aplicados a mano (ver la nota de `typecheck:functions` en `CLAUDE.md`).

`docs/reference/supabase_replicacion_simpliale_solo_public_cw_actualizado_20260528.sql` sigue mencionando
las dos funciones muertas que también se borraron (`cw.prune_deleted_label_references`,
`cw.resolve_chatwoot_channel_label`) y el trigger `set_resolved_chatwoot_channel`: es un snapshot histórico
para replicación externa, no código vivo, y se dejó intacto a propósito.

## 8. Reglas que deja este incidente

- **Nunca adivinar el inquilino.** Ningún camino puede resolver un negocio desde `account_id` solo. Si la
  resolución es ambigua, no se resuelve y se avisa; jamás un `limit 1` sobre un conjunto ambiguo.
- **Un id de conversación solo es único dentro de un negocio.** Toda consulta por `conversation_id` lleva
  también `organization_id` o `bre_project_id`.
- **Toda consulta con `service_role` filtra el negocio a mano**, porque la RLS no aplica.
- **Nada del mensaje ni del modelo entra al SQL de n8n sin parámetro.**
- Guardas automáticas: `tests/features/tenantByOrganizationGuards.test.mjs`, `n8nBotWebhookUrl.test.mjs`,
  `n8nChatwootSignatureCode.test.mjs` y las reglas `§53`-`§56` de `verify:n8n`.
