# Programa de partners — módulo "Partners" en /admin

**Versión:** 1.5
**Fecha:** 2026-09-15
**Estado:** Desplegado de punta a punta y verificado en producción — backend (`partners-api` v7), credenciales del proyecto externo (Supabase Vault), bucket de comprobantes y frontend (Worker de Cloudflare, `leads.simpliaconsulting.com`). §2 documenta una segunda corrección el mismo día: el filtro `assets_status = 'uploaded'` de la v1.2 dejaba de funcionar en cuanto el signup avanzaba a un estado posterior (`approved`); reemplazado por `assets_uploaded_at IS NOT NULL`, verificado en vivo con el signup real de prueba. La v1.4 agregó filtro Todos/Vinculados/Sin vincular en "Nuevos registros" y el snapshot completo del partner visible al decidir la recompensa — ver §3 y §7. **Esta versión (v1.5) corrige dos problemas reales que el propio v1.4 dejó, encontrados por el usuario probando la UI**: (1) "Vinculado a (negocio)" no mostraba el nombre real — el embed anidado de PostgREST (`organizations(name)`) volvía `null` en producción sin motivo aislado; reemplazado por dos consultas planas sin ambigüedad, ver §7.1. (2) el panel de información del partner no mostraba correo ni datos de cobro juntos con el resto — rediseñado como una "Ficha del partner" única, con ícono + etiqueta por campo y una sección de cobro visualmente distinta, ver §7.2. **Incidente de despliegue, mismo día**: una retranscripción manual del código introdujo un typo en el nombre de la función RPC que usa el cron (`..._second_paid_period_flag` en vez de `..._second_period_flag`), desplegado sin querer como v5; detectado y corregido de inmediato (v6) mediante verificación mecánica (grep del bundle redesplegado) antes de que el cron diario llegara a ejecutarse con el nombre erróneo — ver §5.

## 1. Qué es y qué NO es

SimpliaLeads lanzó un programa de partners (agencias/consultores que refieren negocios a SimpliaLeads a cambio de una recompensa en efectivo). Existen dos documentos de diseño completos (`Plan_Final_Lanzamiento_Partner_Network_SimpliaLeads.md`, `Spec_Backend_Partner_Network.html`, compartidos por el usuario) que describen un sistema mucho más grande: formulario de registro de oportunidades para el partner, detección automática de duplicados, ventana de atribución de 90 días, dos modalidades de recompensa, estados de ciclo de vida del partner (`solicitado → aprobado → activado`), y 10 automatizaciones n8n.

**Este módulo NO construye eso.** El usuario confirmó explícitamente (2026-09-15) que el alcance es solo lo que describió en su propio mensaje — mucho más chico y manual:

1. Una pestaña "Partners" en `/admin` que lista los registros de partners (capturados por una landing pública, en un proyecto de Supabase **distinto**).
2. Vincular a mano un registro de partner a un negocio de SimpliaLeads (el negocio que ese partner refirió).
3. Detectar automáticamente (cron diario) cuando ese negocio completa su **2º mes pagado**.
4. Avisar al staff de Simplia por correo cuando eso pasa.
5. Dejar que el staff decida a mano pagar, marcar como pagado (subiendo el comprobante de la transferencia) o rechazar la recompensa — lo cual dispara un correo al partner con el monto, el negocio y el plan exactos.

Los dos documentos quedan como **referencia de vocabulario y contexto de negocio**, no como backlog de este módulo. Si en el futuro se decide construir el sistema completo (oportunidades, duplicados, atribución de 90 días), es un proyecto nuevo, no una extensión incremental de esto.

## 2. Por qué dos proyectos de Supabase

La landing pública del programa de partners (`/partnernetwork`) ya existía en **otro** proyecto de Supabase (`bojwhgsmqfybvrikrowp`, nombre interno "Simplia Gerencia") — el mismo proyecto que hostea otras landings/microsites de Simplia (waitlist, giveaway, etc.), no el proyecto principal de SimpliaLeads (`imfgvtcqisknzuyzhsur`). El formulario escribe en `public.partner_signups` de ese proyecto externo.

**Verificado en vivo contra ese proyecto el 2026-09-14**: en ese momento la tabla era pura captura, sin ciclo de vida —

```
id, company, contact_name, city, email, whatsapp, partner_type,
active_clients, fit, web_profile, potential_client, accepted_privacy,
source_page, created_at
```

RLS solo tiene una política de `INSERT` para `anon`/`authenticated` (el formulario público, `with check (accepted_privacy = true)`) — **no existe política de `SELECT`**, así que solo una `service_role` key puede leerla.

**Corrección de alcance 2026-09-15 — la tabla externa CAMBIÓ al día siguiente.** Vuelta a verificar en vivo (`GET /rest/v1/partner_signups` contra el proyecto externo, credenciales de Vault) para construir el filtro que pidió el usuario, la tabla real hoy tiene 15 columnas más — una máquina de estado de onboarding completa que la landing externa ganó por su cuenta:

```
partner_id, assets_status, assets_requested_at, assets_uploaded_at,
asset_upload_token_hash, asset_upload_token_expires_at,
asset_upload_token_used_at, contract_sent_at, contract_accepted_at,
contract_email_status, contract_email_error, contract_resend_id,
payout_bank, payout_account_number, payout_payment_link
```

`assets_status` es la máquina de estado del onboarding del partner en la landing externa, y es una señal de PASO, no un estado final — verificado en vivo probando el flujo real: una fila avanzó `not_requested` → `requested` → `uploaded` → **`approved`** en cuestión de minutos, sin intervención de este repo. **Corrección real, 2026-09-15 (misma tarde que v1.2 de este documento)**: la primera versión de `admin_list_partner_signups` filtraba con `.eq("assets_status", "uploaded")` — funcionaba exactamente una vez, mientras el signup estaba EN ese estado exacto, y dejó de matchear en cuanto avanzó a `approved` (el usuario marcó el upload como listo y el signup "desapareció" de "Nuevos registros"). **Filtro correcto, desplegado como `partners-api` v4**: `.not("assets_uploaded_at", "is", null)` — `assets_uploaded_at` es el único campo de esta máquina de estado que se fija una vez (al completar el upload) y nunca vuelve a `null`, así que capta `uploaded` **y** cualquier estado posterior (`approved`, y lo que venga después) sin tener que enumerar cada valor futuro del enum. Un signup recién registrado (`not_requested`/`requested`, `assets_uploaded_at` todavía `null`) sigue sin aparecer en "Nuevos registros" hasta que complete el upload. `payout_bank`/`payout_account_number`/`payout_payment_link` son los datos de cobro que el partner deja ahí mismo — se muestran en el diálogo de vinculación y se **snapshotean** en `partner_referrals` al vincular (§3), mismo principio que el resto del snapshot. Sigue sin existir `partner_id` como tabla propia (`GET /rest/v1/partners` devuelve `PGRST205`, "no existe"), ni ningún otro campo de ciclo de vida más allá de estos.

**Decisión de arquitectura**: los datos de flujo (vínculo negocio↔partner, estado de la recompensa) viven en el proyecto **principal** de SimpliaLeads, no en el externo — porque ahí ya existen `/admin`, el RBAC interno, `organizations` y `organization_billing_periods` (necesaria para detectar el 2º mes pagado). El proyecto externo solo se **lee**, nunca se escribe, y solo para una cosa: listar signups nuevos sin vincular. La tabla `public.partner_referrals` (proyecto principal) guarda un **snapshot cacheado** del partner (empresa, contacto, email, whatsapp) al momento de vincular — la UI y los 3 correos al partner siempre leen ese snapshot, nunca vuelven a tocar el proyecto externo. Esto significa que un problema en el proyecto externo (caído, lento, credenciales rotadas) degrada a "no puedo ver signups nuevos hoy" — nunca bloquea la detección de recompensas ni el envío de un correo a un partner ya vinculado.

## 3. Modelo de datos y flujo (proyecto principal)

`public.partner_referrals` (migración `20260915090000_partner_referrals.sql`):

| Campo | Nota |
|---|---|
| `organization_id` | FK a `organizations`, `unique` — un negocio solo se vincula a un partner de por vida |
| `partner_signup_id` | uuid de la fila en el `partner_signups` externo — **sin FK real** posible entre proyectos Supabase distintos, `unique` (un mismo signup no se vincula dos veces) |
| `partner_company`, `partner_contact_name`, `partner_email`, `partner_whatsapp` | snapshot cacheado al vincular |
| `partner_city`, `partner_type`, `partner_active_clients`, `partner_fit`, `partner_web_profile`, `partner_potential_client`, `partner_source_page`, `partner_signup_created_at` | snapshot COMPLETO cacheado al vincular (migración `20260915120000`) — "toda la info que se recogió" del partner en la landing externa, visible en el diálogo de decisión de recompensa; ver §7 |
| `partner_payout_bank`, `partner_payout_account_number`, `partner_payout_payment_link` | snapshot cacheado al vincular (migración `20260915110000`) — dato operativo para que el staff sepa a qué cuenta depositar, ningún cálculo del sistema lo usa |
| `reward_status` | enum: `linked → flagged → pending_payment \| paid \| rejected` |
| `reward_amount_usd` | **campo manual**, no calculado automáticamente — ver §3.1 |
| `reward_proof_path` | ruta en el bucket privado `partner-reward-proofs` del comprobante de la transferencia — obligatorio al decidir `paid`, ver §3.3 |
| `second_period_flagged_at`, `second_period_billing_period_id` | cuándo/con qué período se detectó el 2º mes pagado |
| `decided_at`, `decided_by`, `decision_note` | la decisión de recompensa |
| `linked_by`, `linked_note` | quién vinculó y por qué |

RLS: solo lectura para `platform_admin` — defensa en profundidad, la autorización real vive en la Edge Function vía `requireCapabilityForAction` (capacidad nueva `manage_partners`, ver §3.2). Todas las escrituras pasan por `service_role` desde `partners-api`.

**Detección del 2º período pagado**: `organization_billing_periods` no tiene columna de ordinal — la función SQL `partner_referrals_pending_second_period_flag()` calcula el número de período con `row_number() over (partition by organization_id order by period_start)` filtrado a `payment_status='paid'`. Confirmado en el código real de este repo que `payment_status='paid'` siempre es resultado de una acción humana hoy (vía "Marcar pago" en Facturas, o aprobando un pago recurrente) — el único camino 100% automático existe en código pero está apagado por un feature flag (`billing_settings.billing_collection_features.payphone_single_charge_enabled = false`), así que la señal es confiable.

**Cron `partner-rewards-second-period-scan`** (diario, `30 6 * * *`, `pg_cron` → `net.http_post` → `partners-api` con `{"action":"cron_flag_second_paid_period"}`, mismo patrón `chatwoot_sync_jwt`/`chatwoot_sync_project_url` que `support-sla-sweep`): reclama candidatos con un `UPDATE ... WHERE second_period_flagged_at IS NULL` (compare-and-swap, evita doble alerta sin necesitar locking de filas), envía el correo interno vía `resolveAdminNotificationEmails()` (`billing_settings.admin_notification_email`), y registra `record_cron_heartbeat` (dead man's switch, igual que todo cron del repo — ver `docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md`).

### 3.1 Por qué el monto de la recompensa es manual

La spec HTML (versión más reciente, supera a la `.md`) propone una tabla de recompensas fija por plan contratado ($150→$150, $499→$250, $999→$350). **Verificado que esos precios no corresponden a la tabla de planes real vigente de SimpliaLeads** (Starter $149, Growth $549, Scale $1099, per `CLAUDE.md`). Automatizar el monto horneando esa tabla desactualizada sería peor que dejarlo a criterio del admin que aprueba — así que `reward_amount_usd` es un campo numérico que el admin llena a mano en el momento de decidir.

### 3.2 RBAC: capacidad `manage_partners`

No existía ninguna capacidad interna que encajara ("gestionar el programa de partners" no es lo mismo que finanzas/clientes/operaciones de SimpliaLeads). Se agregó `manage_partners` a `src/domain/auth/internalPermissions.ts` ↔ `supabase/functions/_shared/internal-permissions.ts` (espejos, paridad forzada por `tests/features/internalPermissionsParity.test.mjs`), otorgada a `platform_owner` (automático, `ALL_CAPABILITIES`) y a `sales_onboarding_admin` por defecto — ajustable, no es una decisión de arquitectura; se puede asignar/quitar por rol desde `/admin` → Seguridad → Usuarios internos igual que cualquier otra capacidad. El segundo aprobador de la decisión de recompensa reutiliza `approve_critical_action` tal cual (hoy solo `platform_owner`) — nunca se inventa una segunda capacidad de "quién puede aprobar cosas críticas".

### 3.3 Comprobante de pago obligatorio y evidencia consultable

Decidir `reward_status = 'paid'` exige subir el comprobante de la transferencia (PNG/JPG/PDF, hasta 5 MB) — mismo patrón de dos pasos que `support-api`'s adjuntos de tickets y `lead_payment_proofs`: `admin_create_partner_reward_proof_upload` crea una signed upload URL sobre el bucket privado `partner-reward-proofs` (migración `20260915110000`), el admin sube el archivo directo a Storage (nunca pasa por la función), y la ruta resultante (`reward_proof_path`) se **congela en el payload** de `admin_request_partner_reward_decision` — el ejecutor `decide_partner_reward` la vuelve a exigir como defensa en profundidad antes de escribirla. Solo se pide para `paid`; `pending_payment`/`rejected` no la necesitan. `admin_get_partner_reward_proof_url` genera una signed URL de 5 minutos para volver a verla después — el botón "Ver comprobante ya guardado" en `PartnerReferralDialog.tsx` la usa, así que todo el historial de una decisión (monto, nota, motivo, comprobante) queda consultable desde `/admin` en cualquier momento, no solo en el momento de decidir.

### 3.4 Correo al partner — monto, negocio y plan exactos

El correo que sale al aprobar la decisión (`sendPartnerDecisionEmail` en `partners-api/index.ts`) dejó de ser texto genérico. Para `paid`, el ejecutor resuelve el nombre real del negocio (`organizations.name`) y su plan actual (`organization_subscriptions.plan_id → subscription_plans.name`, solo informativo — nunca decide el monto) y arma: *"Hemos abonado \[monto\] por \[negocio\] (plan \[plan\]). ¡Gracias por confiar en SimpliaLeads!"* — el `plan` es best-effort (si la consulta falla, el correo sale igual sin esa cláusula, nunca bloquea el envío). `pending_payment`/`rejected` mencionan el negocio igual, sin monto.

## 4. Edge Function `partners-api`

Función nueva y propia (no se extendió ninguna existente) porque el motor de aprobaciones (`_shared/approvals.ts`) registra ejecutores en un objeto a nivel de módulo por aislado Deno — si la decisión de recompensa viviera en otra función, su `admin_decide_approval_request` no vería el ejecutor `decide_partner_reward`.

| Acción | Capacidad | Qué hace |
|---|---|---|
| `admin_list_partner_signups` | `manage_partners` | Lee en vivo `partner_signups` del proyecto externo **filtrado a `assets_uploaded_at IS NOT NULL`** (§2 — no `assets_status = 'uploaded'`, que deja de matchear en cuanto el estado avanza), cruza con vínculos locales ya existentes |
| `admin_search_organizations` | `manage_partners` | `ilike` sobre `organizations.name`, para el selector de negocio |
| `admin_link_partner_referral` | `manage_partners` | Re-lee el signup server-side (nunca confía en el cliente para el snapshot), crea el vínculo con el snapshot completo incluidos los datos de cobro (§3). Sin maker/checker — vincular no mueve dinero |
| `admin_list_partner_referrals` | `manage_partners` | Lectura local, join a `organizations.name` |
| `admin_create_partner_reward_proof_upload` | `manage_partners` | Signed upload URL sobre `partner-reward-proofs` (§3.3) |
| `admin_get_partner_reward_proof_url` | `manage_partners` | Signed URL (5 min) para volver a ver un comprobante ya subido (§3.3) |
| `admin_request_partner_reward_decision` | `manage_partners` | Crea una `approval_request` (maker/checker) — nunca ejecuta la decisión al llamarla. Exige `rewardProofPath` cuando `rewardStatus = 'paid'` |
| `admin_decide_approval_request` | `approve_critical_action` | Copia local del patrón de aprobación (cada función Edge tiene la suya) |
| `cron_flag_second_paid_period` | — (autenticado por JWT de service-role dedicado, no por capacidad) | El barrido diario de §3 |

**La decisión de recompensa (`decide_partner_reward`) mueve dinero real hacia un tercero externo** — confirmado explícitamente por el usuario que debe seguir el mismo patrón maker/checker que el resto de `/admin` (`admin_update_billing_period_payment`, `admin_approve_payment`): step-up (reautenticación reforzada) + un SEGUNDO admin distinto debe aprobar desde `/admin` → Seguridad → Aprobaciones. El ejecutor (`registerApprovalExecutor("decide_partner_reward", ...)`) es el único lugar donde de verdad se escribe `reward_status`/`reward_amount_usd`/`decided_by` y se dispara el correo al partner — con el payload **congelado** en el momento de la solicitud, nunca uno nuevo.

**Cliente cross-project**: `partnerNetworkClient()` crea un segundo cliente Supabase (`createClient`, sin genérico `<Database>` — una sola tabla, no vale la pena mantener un segundo archivo de tipos generados solo para esto, mismo patrón de deuda aceptada que `lead-payments-api` tuvo temporalmente) usando las credenciales de dos secretos nuevos. **Este es el primer Edge Function de este repo que habla con un segundo proyecto de Supabase.**

## 5. Credenciales — resuelto 2026-09-15

**`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`**: recibidos, usados una sola vez para `npm run build && wrangler deploy` (nunca guardados en el repo ni en ningún archivo). Desplegado y verificado con una petición HTTP real al chunk `AdminPortalPage-*.js` en `leads.simpliaconsulting.com` — contiene "Partners".

**Credenciales del proyecto externo**: la CLI de Supabase sigue sin funcionar en este entorno (`LegacyPlatformAuthRequiredError`), así que `supabase secrets set` (el camino normal para una variable de entorno de Edge Function) nunca fue una opción — no es exclusivo de esta sesión, es una limitación del entorno de desarrollo. Se resolvió con un patrón distinto, más parecido al de los secretos de cron que al de un secreto de Edge Function normal:

1. `PARTNER_NETWORK_SUPABASE_URL` (`https://bojwhgsmqfybvrikrowp.supabase.co`) y la `service_role` key real del proyecto externo se guardaron en **Supabase Vault** del proyecto principal (`vault.create_secret(...)`, nombres `partner_network_supabase_url`/`partner_network_supabase_service_role_key`) — cifrados en reposo, insertados vía una llamada SQL directa que **nunca** quedó en un archivo de migración committeado (la migración `20260915100000_partner_network_secret_accessor.sql` que sí está en el repo solo crea la función lectora, sin ningún valor real).
2. Función nueva `public.get_partner_network_secret(p_key text)` — `security definer`, lee `vault.decrypted_secrets`, `execute` revocado a `anon`/`authenticated` y otorgado solo a `service_role`. Verificado con `has_function_privilege('service_role', ..., 'EXECUTE') = true` y `('authenticated'|'anon', ..., 'EXECUTE') = false`.
3. `partnerNetworkClient()` en `partners-api/index.ts` pasó de leer `Deno.env.get(...)` a llamar `supabase.rpc("get_partner_network_secret", {p_key: ...})` — función `async` ahora, ambos call sites actualizados. Redesplegado como versión 2, versión 3 el mismo día tras el cambio de alcance de §2/§3 (filtro `assets_status`, snapshot de cobro, comprobante de pago), y versión 4 horas después al corregir ese mismo filtro a `assets_uploaded_at IS NOT NULL` (ver §2 y el gotcha de abajo).

**No hizo falta ningún secreto de Edge Function nuevo** — el patrón Vault+RPC es reutilizable para el próximo caso similar (un secreto "global" cuando la CLI no está disponible), sin depender de `supabase secrets set`.

**Gotcha real de `mcp__claude_ai_Supabase__deploy_edge_function` (redespliegue a v3, 2026-09-15)**: los `name` de cada entrada de `files` — y `entrypoint_path` — deben ser la ruta **completa relativa al repo**, `supabase/functions/<función>/index.ts` y `supabase/functions/_shared/<archivo>.ts`, no una ruta acortada (`index.ts` + `_shared/<archivo>.ts`). Con la ruta acortada el deploy falla siempre con `Module not found "_shared/db-typing.ts"`, sin importar cuántos archivos se incluyan — confirmado leyendo de vuelta el bundle de la versión previamente desplegada con `get_edge_function` y comparando contra `list_edge_functions` (todas las funciones de este proyecto usan esa convención de ruta larga). Además, **no hace falta incluir `_shared/database.types.ts`** en el payload aunque el código lo importe: como todos los usos son `import type`, el bundler de Deno los borra antes de resolver dependencias — confirmado que la versión 2, ya funcionando en producción, tampoco lo incluía.

**Segundo gotcha, más caro (v5, mismo día)**: sin CLI, el contenido de cada archivo tiene que viajar como texto literal dentro del payload de la llamada al deploy — y retranscribirlo a mano (en vez de copiarlo verbatim de una lectura de archivo) introdujo un typo real en el nombre de una función RPC (`partner_referrals_pending_second_paid_period_flag` en vez de `partner_referrals_pending_second_period_flag`), desplegado sin querer a producción como v5. Habría roto el cron diario `partner-rewards-second-period-scan` en su próxima corrida. **Detectado antes de que corriera** con una verificación mecánica (no visual): un script de Node leyendo los 13 archivos DIRECTO del disco y comparando con `grep`/`includes()` el nombre exacto esperado, en vez de confiar en una relectura humana del payload ya enviado. El redespliegue de arreglo (v6) se hizo con el mismo principio: cada archivo se lee del disco con la herramienta `Read` y se usa tal cual, nunca se retranscribe de memoria; después de desplegar, se vuelve a leer el bundle desplegado (`get_edge_function`) y se hace `grep` sobre el nombre de la función para confirmar que el arreglo entró bien. **Lección para la próxima vez que haga falta desplegar así**: cualquier redespliegue de este tipo (contenido de archivo como texto literal en la llamada) debe cerrar con una verificación mecánica del bundle ya desplegado, no darse por bueno solo porque la llamada de deploy respondió éxito — un despliegue puede "tener éxito" bundleando perfectamente un typo.

## 6. Verificación con datos reales

**Pasos 1-3 ya ejecutados y verificados en vivo el 2026-09-14 (antes de la corrección de alcance de §2/§3)**: el signup real ("Test 1") se vinculó a `Test 3 Leads SaaS`, se forzaron 2 períodos `paid` en `organization_billing_periods` de esa organización, y una invocación real de `cron_flag_second_paid_period` marcó `partner_referrals.reward_status = 'flagged'` (`second_period_flagged_at = 2026-09-14 16:54:46 UTC`) — confirmado por SQL directo contra la fila real, no simulado. **El correo interno salió**: `resolveAdminNotificationEmails()` resolvió `billing_settings.admin_notification_email = {"email":"justin.gomezcoello@simpliaconsulting.com"}`, así que ese fue el único destinatario.

**Pendiente, genuino (no infraestructura, decisión de negocio)**: completar el flujo maker/checker con dinero real — solicitar la decisión de recompensa con una cuenta, subir un comprobante real, aprobar con una SEGUNDA cuenta distinta desde `/admin` → Seguridad → Aprobaciones, y confirmar que `reward_status` queda `paid`/`pending_payment`/`rejected` según corresponda y que sale el correo enriquecido (§3.4) al partner. No se ejecutó en esta sesión porque mover dinero real (aunque sea a un partner de prueba) es una decisión que le corresponde al usuario, no algo que se simula solo.

**Filtro corregido y verificado con datos reales, mismo día**: el usuario completó el onboarding real del signup "Test 1" en la landing externa (`assets_status` avanzó `not_requested` → `requested` → `uploaded` → `approved`, `assets_uploaded_at` quedó fijo en `2026-09-15T01:35:05Z`) — confirmado leyendo la fila en vivo vía REST contra el proyecto externo. El filtro `.eq("assets_status","uploaded")` de v3 ya no lo hubiera mostrado (el estado real es `approved`); el filtro corregido de v4 (`assets_uploaded_at IS NOT NULL`) sí lo incluye. **Nota para cuando se abra "Nuevos registros" la primera vez tras este fix**: "Test 1" YA está vinculado a `Test 3 Leads SaaS` desde el 2026-09-14 (§ arriba), así que aparecerá en la lista con el badge "Vinculado" y el botón "Vincular" deshabilitado — eso es correcto, no un signup nuevo por vincular. Para probar el flujo de "Vincular" de punta a punta hace falta un segundo signup real (o una organización de prueba distinta) que todavía no tenga vínculo.

## 7. "Nuevos registros" — filtro y negocio vinculado; "Vinculados" — info completa (2026-09-15)

Pedido explícito del usuario tras usar el módulo por primera vez: en "Nuevos registros" faltaba saber, de un vistazo, cuáles signups ya estaban vinculados y a QUÉ negocio; y al decidir una recompensa en "Vinculados" faltaba toda la info que el partner dejó en el formulario, no solo empresa/contacto/email.

**"Nuevos registros"**: tres botones de filtro (Todos / Sin vincular / Vinculados, cada uno con su conteo, cálculo 100% client-side sobre los datos ya cargados — sin ida y vuelta nueva al backend). La columna "Estado" pasó de un badge genérico "Vinculado" a mostrar además "a \<nombre del negocio\>". **Nota de diseño sobre el "o cuáles negocios" del pedido original**: `partner_referrals.partner_signup_id` sigue siendo `unique` — un signup individual solo puede vincularse a UN negocio para siempre. Si el mismo partner (misma empresa) refiere más de un negocio, eso se ve como **filas distintas** en "Nuevos registros" (un signup nuevo por cada referido que complete su propio onboarding en la landing), cada una con su propio "Vinculado a: …" — no se necesitó ningún cambio de esquema para esto, el modelo ya lo soportaba.

**"Vinculados" → "Decidir recompensa"**: bloque "Información del partner (al momento de vincular)" con ciudad, WhatsApp, tipo de partner, clientes activos declarados, encaje autodeclarado, sitio/perfil, el texto libre de "negocio que dice haber referido" (`potential_client`, el mismo que ya se usó para decidir a qué negocio vincular, ahora consultable después) y la fecha real de registro en la landing. Todo viene del snapshot de la migración `20260915120000` (§3) — no se vuelve a leer el proyecto externo al abrir el diálogo, mismo principio de todo el módulo.

Backend: `partners-api` v6 (`admin_list_partner_signups` con el join de negocio vinculado, `admin_link_partner_referral` con el snapshot completo). Frontend: `PartnersTab.tsx` (filtro + columna), `PartnerReferralDialog.tsx` (bloque de información). Desplegado y verificado en vivo (`grep` contra el bundle de producción en `leads.simpliaconsulting.com`).

### 7.1 Bug real: el nombre del negocio vinculado no aparecía (v6 → v7)

El primer intento de "a \<nombre del negocio\>" (§7 arriba) usaba un embed anidado de PostgREST: `.from("partner_referrals").select("partner_signup_id, organization_id, organizations(name)")`. En producción, para el caso de prueba real (Test 1 → Test 3 Leads SaaS), esto devolvía la fila (`linked: true` llegaba bien al frontend) pero `organizations` resolvía como vacío — el badge quedaba "Vinculado / a (negocio)". **Verificado por SQL directo que el dato en sí estaba perfecto** (`partner_referrals.organization_id` apunta correctamente a `organizations.id`, `name = "Test 3 Leads SaaS"`) — el mismo patrón de embed (`select("*, organizations(name)")`) funciona sin problema en `admin_list_partner_referrals`, la acción hermana que alimenta la propia pestaña "Vinculados". La causa exacta dentro de PostgREST no se aisló (no hay forma de inspeccionar la resolución interna del embed sin una sesión autenticada real, que no estaba disponible en este entorno) — en vez de seguir depurando un comportamiento de caja negra, se **reemplazó el embed por dos consultas planas**: primero `partner_referrals` (solo `partner_signup_id`/`organization_id`, sin anidar nada), después `organizations` filtrado por esos ids, unidas en código. Elimina la ambigüedad por completo y es trivial de verificar leyendo el código. Redesplegado como `partners-api` v7.

### 7.2 Rediseño: "Ficha del partner" (v7)

El panel original omitía el correo (solo aparecía en el subtítulo del diálogo) y separaba los datos de cobro en un bloque aparte, poco conectado visualmente con el resto — el usuario pidió expresamente ver TODOS los campos juntos, bien organizados: `company, contact_name, city, email, whatsapp, partner_type, active_clients, fit, web_profile, potential_client, payout_bank, payout_account_number, payout_payment_link`.

Rediseñado como una tarjeta "Ficha del partner" única (`PartnerReferralDialog.tsx`, componente local `InfoRow`: ícono + etiqueta + valor, con "—" cuando el dato no se recogió):
- Grid de 2 columnas con empresa, contacto, correo, WhatsApp, ciudad, sitio/perfil, tipo de partner y clientes activos — cada uno con su ícono (Building2, Users, Mail, MessageCircle, MapPin, Globe).
- Encaje declarado, en su propia fila (texto libre, no cabe bien en grid de 2 columnas).
- "Negocio que el partner dice haber referido" (`potential_client`) destacado en un recuadro ámbar — es el dato que el staff usó para decidir a qué negocio vincular, y el único de todos con más probabilidad de ser largo/importante.
- Fecha y página de registro, como nota discreta al pie de la ficha.
- Los datos de cobro (banco, número de cuenta, link de pago) quedan en su **propia sección**, visualmente distinta (borde/fondo verde esmeralda) para que salte a la vista que es información operativa distinta al resto — solo se muestra si hay al menos un dato de cobro.

El diálogo pasó de `max-w-lg` a `max-w-2xl` con `max-h-[92dvh] overflow-y-auto` para que quepa todo sin cortar el pie (Motivo/botones) en pantallas más chicas. Desplegado y verificado en vivo (`grep` contra el bundle de producción).
