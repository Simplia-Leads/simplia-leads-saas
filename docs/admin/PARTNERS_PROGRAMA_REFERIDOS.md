# Programa de partners — módulo "Partners" en /admin

**Versión:** 1.12
**Fecha:** 2026-11-09
**Estado:** Desplegado de punta a punta y verificado en producción — backend (`partners-api` v11), credenciales del proyecto externo (Supabase Vault), bucket de comprobantes y frontend (Worker de Cloudflare, `leads.simpliaconsulting.com`). **Esta versión (v1.12) agrega la decisión de contacto** (¿Simplia se reunió con el negocio referido y se suscribió?) como gate previo a vincular y a "Perfil público" — corrige el diseño de v1.11 (mismo día), que condicionaba vincular a la aprobación del perfil público; ver §10. **v1.10 cambió el hito que dispara la recompensa: ya no es el 2º mes pagado, es el 3er mes pagado**, alineado a la permanencia mínima de 3 meses que ahora rige todos los planes (SL-LEGAL-001 v1.1, `docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md` §16). Se renombró toda la cadena de "second_period" a "third_period" (columnas de `partner_referrals`, la función SQL, el cron `partner-rewards-third-period-scan`, el action `cron_flag_third_paid_period` y el correo interno) en vez de solo cambiar el número 2→3, para que el nombre no quede desalineado con lo que hace — ver migración `20261109150000_partner_referrals_third_period.sql`. **v1.9 agregó §8: aprobación del perfil público** (foto/descripción en `simpliaconsulting.com/partnernetwork`) desde una tercera pestaña, "Perfil público" — hasta ahora ese perfil se auto-publicaba sin ninguna revisión. §2 documenta una segunda corrección el mismo día: el filtro `assets_status = 'uploaded'` de la v1.2 dejaba de funcionar en cuanto el signup avanzaba a un estado posterior (`approved`); reemplazado por `assets_uploaded_at IS NOT NULL`, verificado en vivo con el signup real de prueba. La v1.4 agregó filtro Todos/Vinculados/Sin vincular en "Nuevos registros" y el snapshot completo del partner visible al decidir la recompensa — ver §3 y §7. La v1.5 rediseñó el panel de información como una "Ficha del partner" única (§7.2) y reemplazó un embed anidado de PostgREST por dos consultas planas (§7.1) — **esa corrección de v1.5 (v7) resultó ser necesaria pero NO suficiente**: el bug visible ("Vinculado a (negocio)") seguía presente después de desplegarla. La v1.6 documentó la causa raíz real (§7.1-bis, camelCase vs snake_case), quitó la condición que ocultaba la ficha de cobro (§7.2-bis) y agregó el botón "Actualizar" del snapshot (§7.3). La v1.7 cerró el ciclo maker/checker que hasta ahora se quedaba "invisible" tras pedir una decisión: bug de enrutamiento en `ApprovalsPanel.tsx` (§7.4), badge "Pendiente de aprobación" en "Vinculados" (§7.4), y una vista de detalle por solicitud en "Aprobaciones" (§7.4). **Esta versión (v1.8) corrige el botón "Ver comprobante" de esa vista de detalle, que fallaba con "Este referido todavía no tiene comprobante de pago." pese a que el archivo sí existía en Storage** (causa raíz: leía una columna que solo se llena DESPUÉS de la aprobación — ver §7.5), **y agrega restricciones de carga + compresión automática de fotos al subir el comprobante** (§7.6). **Incidente de despliegue, mismo día (v5→v6)**: una retranscripción manual del código introdujo un typo en el nombre de la función RPC que usa el cron (`..._second_paid_period_flag` en vez de `..._second_period_flag`), desplegado sin querer como v5; detectado y corregido de inmediato (v6) mediante verificación mecánica (grep del bundle redesplegado) antes de que el cron diario llegara a ejecutarse con el nombre erróneo — ver §5.

## 1. Qué es y qué NO es

SimpliaLeads lanzó un programa de partners (agencias/consultores que refieren negocios a SimpliaLeads a cambio de una recompensa en efectivo). Existen dos documentos de diseño completos (`Plan_Final_Lanzamiento_Partner_Network_SimpliaLeads.md`, `Spec_Backend_Partner_Network.html`, compartidos por el usuario) que describen un sistema mucho más grande: formulario de registro de oportunidades para el partner, detección automática de duplicados, ventana de atribución de 90 días, dos modalidades de recompensa, estados de ciclo de vida del partner (`solicitado → aprobado → activado`), y 10 automatizaciones n8n.

**Este módulo NO construye eso.** El usuario confirmó explícitamente (2026-09-15) que el alcance es solo lo que describió en su propio mensaje — mucho más chico y manual:

1. Una pestaña "Partners" en `/admin` que lista los registros de partners (capturados por una landing pública, en un proyecto de Supabase **distinto**).
2. Vincular a mano un registro de partner a un negocio de SimpliaLeads (el negocio que ese partner refirió).
3. Detectar automáticamente (cron diario) cuando ese negocio completa su **3er mes pagado** (desde 2026-11-09, alineado a la permanencia mínima de 3 meses de todos los planes).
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

**Decisión de arquitectura**: los datos de flujo (vínculo negocio↔partner, estado de la recompensa) viven en el proyecto **principal** de SimpliaLeads, no en el externo — porque ahí ya existen `/admin`, el RBAC interno, `organizations` y `organization_billing_periods` (necesaria para detectar el 3er mes pagado). El proyecto externo solo se **lee**, nunca se escribe, y solo para una cosa: listar signups nuevos sin vincular. La tabla `public.partner_referrals` (proyecto principal) guarda un **snapshot cacheado** del partner (empresa, contacto, email, whatsapp) al momento de vincular — la UI y los 3 correos al partner siempre leen ese snapshot, nunca vuelven a tocar el proyecto externo. Esto significa que un problema en el proyecto externo (caído, lento, credenciales rotadas) degrada a "no puedo ver signups nuevos hoy" — nunca bloquea la detección de recompensas ni el envío de un correo a un partner ya vinculado.

## 3. Modelo de datos y flujo (proyecto principal)

`public.partner_referrals` (migración `20260915090000_partner_referrals.sql`):

| Campo | Nota |
|---|---|
| `organization_id` | FK a `organizations`, `unique` — un negocio solo se vincula a un partner de por vida. **`on delete set null` y nullable** desde el 2026-12-14 (§11): la fila sobrevive al borrado del negocio |
| `organization_name` | nombre del negocio **congelado** en la fila por un disparador (migración `20261214130000`) — la única fuente del nombre cuando el negocio ya se borró, ver §11 |
| `partner_signup_id` | uuid de la fila en el `partner_signups` externo — **sin FK real** posible entre proyectos Supabase distintos, `unique` (un mismo signup no se vincula dos veces) |
| `partner_company`, `partner_contact_name`, `partner_email`, `partner_whatsapp` | snapshot cacheado al vincular |
| `partner_city`, `partner_type`, `partner_active_clients`, `partner_fit`, `partner_web_profile`, `partner_potential_client`, `partner_source_page`, `partner_signup_created_at` | snapshot COMPLETO cacheado al vincular (migración `20260915120000`) — "toda la info que se recogió" del partner en la landing externa, visible en el diálogo de decisión de recompensa; ver §7 |
| `partner_payout_bank`, `partner_payout_account_number`, `partner_payout_payment_link` | snapshot cacheado al vincular (migración `20260915110000`) — dato operativo para que el staff sepa a qué cuenta depositar, ningún cálculo del sistema lo usa |
| `reward_status` | enum: `linked → flagged → pending_payment \| paid \| rejected` |
| `reward_amount_usd` | **campo manual**, no calculado automáticamente — ver §3.1 |
| `reward_proof_path` | ruta en el bucket privado `partner-reward-proofs` del comprobante de la transferencia — obligatorio al decidir `paid`, ver §3.3 |
| `third_period_flagged_at`, `third_period_billing_period_id` | cuándo/con qué período se detectó el 3er mes pagado |
| `decided_at`, `decided_by`, `decision_note` | la decisión de recompensa |
| `linked_by`, `linked_note` | quién vinculó y por qué |

RLS: solo lectura para `platform_admin` — defensa en profundidad, la autorización real vive en la Edge Function vía `requireCapabilityForAction` (capacidad nueva `manage_partners`, ver §3.2). Todas las escrituras pasan por `service_role` desde `partners-api`.

**Detección del 3er período pagado**: `organization_billing_periods` no tiene columna de ordinal — la función SQL `partner_referrals_pending_third_period_flag()` calcula el número de período con `row_number() over (partition by organization_id order by period_start)` filtrado a `payment_status='paid'`, exigiendo `paid_rank = 3` (hasta 2026-11-09 era `paid_rank = 2`). Confirmado en el código real de este repo que `payment_status='paid'` siempre es resultado de una acción humana hoy (vía "Marcar pago" en Facturas, o aprobando un pago recurrente) — el único camino 100% automático existe en código pero está apagado por un feature flag (`billing_settings.billing_collection_features.payphone_single_charge_enabled = false`), así que la señal es confiable.

**Cron `partner-rewards-third-period-scan`** (diario, `30 6 * * *`, `pg_cron` → `net.http_post` → `partners-api` con `{"action":"cron_flag_third_paid_period"}`, mismo patrón que `support-sla-sweep`: URL de Vault `chatwoot_sync_project_url` y encabezados de `public.cron_service_headers()`): reclama candidatos con un `UPDATE ... WHERE third_period_flagged_at IS NULL` (compare-and-swap, evita doble alerta sin necesitar locking de filas), envía el correo interno vía `resolveAdminNotificationEmails()` (`billing_settings.admin_notification_email`), y registra `record_cron_heartbeat` (dead man's switch, igual que todo cron del repo — ver `docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md`).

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
| `admin_refresh_partner_referral_snapshot` | `manage_partners` | (v9, §7.3) Re-lee el signup externo y sobrescribe el snapshot completo — mismo copiado que `admin_link_partner_referral`, como `UPDATE`. Sin maker/checker, mismo nivel de confianza que vincular |
| `admin_list_partner_referrals` | `manage_partners` | Lectura local, join a `organizations.name`. Desde v10 (§7.4) también cruza con `approval_requests` pendientes (`action_type='decide_partner_reward'`) para exponer si ya hay una decisión pedida y esperando aprobación |
| `admin_create_partner_reward_proof_upload` | `manage_partners` | Signed upload URL sobre `partner-reward-proofs` (§3.3) |
| `admin_get_partner_reward_proof_url` | `manage_partners` | Signed URL (5 min) para volver a ver un comprobante ya subido (§3.3). Desde v11 (§7.5) acepta `storagePath` explícito además de `referralId` — necesario para ver el comprobante de una solicitud aún `pending` (payload congelado, la columna del referido todavía está vacía) |
| `admin_request_partner_reward_decision` | `manage_partners` | Crea una `approval_request` (maker/checker) — nunca ejecuta la decisión al llamarla. Exige `rewardProofPath` cuando `rewardStatus = 'paid'` |
| `admin_decide_approval_request` | `approve_critical_action` | Copia local del patrón de aprobación (cada función Edge tiene la suya) |
| `cron_flag_third_paid_period` | — (autenticado por JWT de service-role dedicado, no por capacidad) | El barrido diario de §3 |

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

El primer intento de "a \<nombre del negocio\>" (§7 arriba) usaba un embed anidado de PostgREST: `.from("partner_referrals").select("partner_signup_id, organization_id, organizations(name)")`. En producción, para el caso de prueba real (Test 1 → Test 3 Leads SaaS), esto devolvía la fila (`linked: true` llegaba bien al frontend) pero `organizations` resolvía como vacío — el badge quedaba "Vinculado / a (negocio)". **Verificado por SQL directo que el dato en sí estaba perfecto** (`partner_referrals.organization_id` apunta correctamente a `organizations.id`, `name = "Test 3 Leads SaaS"`) — el mismo patrón de embed (`select("*, organizations(name)")`) funciona sin problema en `admin_list_partner_referrals`, la acción hermana que alimenta la propia pestaña "Vinculados". La causa exacta dentro de PostgREST no se aisló (no hay forma de inspeccionar la resolución interna del embed sin una sesión autenticada real, que no estaba disponible en este entorno) — en vez de seguir depurando un comportamiento de caja negra, se **reemplazó el embed por dos consultas planas**: primero `partner_referrals` (solo `partner_signup_id`/`organization_id`, sin anidar nada), después `organizations` filtrado por esos ids, unidas en código. Elimina la ambigüedad por completo y es trivial de verificar leyendo el código. Redesplegado como `partners-api` v7. **Esta corrección era real y quedó (los datos hoy pasan por dos consultas planas), pero — ver §7.1-bis — NO era la causa del bug visible; el badge siguió mostrando "(negocio)" después de este deploy.**

### 7.1-bis Causa raíz real: camelCase vs. snake_case (v7 → v8)

Tras desplegar v7, el usuario probó de nuevo y el badge **seguía** mostrando "Vinculado / a (negocio)". Verificado por SQL que `partner_referrals.partner_signup_id` de "Test 1" coincide exactamente con el `id` real del signup en el proyecto externo, y que el join a `organizations` resuelve `"Test 3 Leads SaaS"` sin ambigüedad — es decir, **el backend de v7 sí calculaba el nombre correcto**. El bug estaba en el contrato entre backend y frontend: la respuesta de `admin_list_partner_signups` devolvía las claves en **camelCase** (`linkedOrganizationId`, `linkedOrganizationName`), pero `PartnersClient.ts::RawPartnerSignup` — sin tocar en ninguna de las rondas anteriores — siempre leyó **snake_case** (`row.linked_organization_id`, `row.linked_organization_name`). El mapper nunca vio el dato real: caía siempre a `null` → `"(negocio)"` en la UI, sin importar qué tan bien resolviera el backend el nombre. Corregido devolviendo snake_case, que es lo que el cliente ya esperaba desde antes de esta sesión. Redesplegado como `partners-api` v8, verificado por `grep` del bundle: `linked_organization_name` presente en el código real (más una aparición dentro de un comentario explicando el bug), `linkedOrganizationName` sobrevive únicamente dentro de ese mismo comentario. **Lección**: cuando un fix "correcto" no cambia el síntoma visible, sospechar del contrato de datos (nombres de campo) antes de seguir ajustando la lógica de negocio — la lógica de v7 era, en efecto, correcta.

### 7.2 Rediseño: "Ficha del partner" (v7)

El panel original omitía el correo (solo aparecía en el subtítulo del diálogo) y separaba los datos de cobro en un bloque aparte, poco conectado visualmente con el resto — el usuario pidió expresamente ver TODOS los campos juntos, bien organizados: `company, contact_name, city, email, whatsapp, partner_type, active_clients, fit, web_profile, potential_client, payout_bank, payout_account_number, payout_payment_link`.

Rediseñado como una tarjeta "Ficha del partner" única (`PartnerReferralDialog.tsx`, componente local `InfoRow`: ícono + etiqueta + valor, con "—" cuando el dato no se recogió):
- Grid de 2 columnas con empresa, contacto, correo, WhatsApp, ciudad, sitio/perfil, tipo de partner y clientes activos — cada uno con su ícono (Building2, Users, Mail, MessageCircle, MapPin, Globe).
- Encaje declarado, en su propia fila (texto libre, no cabe bien en grid de 2 columnas).
- "Negocio que el partner dice haber referido" (`potential_client`) destacado en un recuadro ámbar — es el dato que el staff usó para decidir a qué negocio vincular, y el único de todos con más probabilidad de ser largo/importante.
- Fecha y página de registro, como nota discreta al pie de la ficha.
- Los datos de cobro (banco, número de cuenta, link de pago) quedaban en su **propia sección**, visualmente distinta (borde/fondo verde esmeralda) para que salte a la vista que es información operativa distinta al resto. **Corregido en §7.2-bis: ya no es condicional.**

El diálogo pasó de `max-w-lg` a `max-w-2xl` con `max-h-[92dvh] overflow-y-auto` para que quepa todo sin cortar el pie (Motivo/botones) en pantallas más chicas. Desplegado y verificado en vivo (`grep` contra el bundle de producción).

### 7.2-bis La ficha de cobro dejó de ocultarse por completo (v8)

La sección de cobro de §7.2 solo se renderizaba si `partnerPayoutBank || partnerPayoutAccountNumber || partnerPayoutPaymentLink` — si un partner de prueba no había llenado NINGÚN campo de cobro (el caso normal para signups nuevos), la sección entera desaparecía, contradiciendo el pedido explícito "muestra todos estos datos". Corregido quitando la condición: ahora la sección "Datos de cobro del partner" siempre se muestra, con `InfoRow` mostrando "—" en los campos vacíos, igual que el resto de la ficha. Desplegado junto con v8, verificado en vivo (`grep` del bundle de producción para la cadena "Datos de cobro del partner").

### 7.3 Snapshot desactualizado tras vincular — botón "Actualizar" (v9)

El snapshot de `partner_referrals` es deliberadamente de una sola vez: al vincular, se copia todo lo que el signup tenía en ese momento, y "Vinculados" nunca vuelve a leer el proyecto externo por su cuenta (así una caída de ese proyecto nunca bloquea la decisión de recompensa). Pero eso significa que si el partner llena o corrige datos DESPUÉS de quedar vinculado — típicamente los datos de cobro, que muchos partners de prueba completan más tarde — la ficha se queda desactualizada para siempre. **Encontrado en vivo 2026-09-15**: "Test 1" llenó su banco (`Banco pichicna`) y número de cuenta (`1091820394`) en la landing pública después de haber sido vinculado a "Test 3 Leads SaaS"; la ficha seguía mostrando "—" en ambos campos. Verificado por SQL que `partner_referrals.partner_payout_bank`/`partner_payout_account_number` eran `null` mientras el signup externo ya tenía los valores reales — no un bug de UI, un snapshot genuinamente obsoleto. Ese registro puntual se corrigió a mano por SQL para desbloquear la prueba en el momento.

**Fix permanente**: nueva acción `admin_refresh_partner_referral_snapshot` (§4) — re-lee el signup externo por su `partner_signup_id` y sobrescribe TODO el snapshot local (identidad, perfil, cobro), el mismo copiado que `admin_link_partner_referral` hace al vincular, pero como `UPDATE`. Sin step-up ni maker/checker: no mueve dinero, mismo nivel de confianza que vincular. Botón "Actualizar" (ícono `RefreshCw`) junto a "Datos al momento de vincular" en `PartnerReferralDialog.tsx` — al completarse, actualiza el estado local del diálogo (`referral`, monto/nota/comprobante en edición) sin necesidad de cerrar y reabrir. Desplegado como `partners-api` v9, verificado por `grep` del bundle (backend y frontend) para `admin_refresh_partner_referral_snapshot`/`snapshot_refreshed`.

### 7.4 El ciclo maker/checker quedaba "invisible" — bug de enrutamiento + falta de detalle (v10)

Tras pedir "Marcar pagado" (que crea una `approval_requests` pendiente, nunca ejecuta directo — ver §3), el usuario probó el flujo completo y encontró dos problemas reales:

**(a) Bug crítico de enrutamiento — el botón "Aprobar" habría fallado.** `ApprovalsPanel.tsx` (`Seguridad → Aprobaciones`, el panel COMPARTIDO por TODO el catálogo de acciones maker/checker, no específico de Partners) decide a qué Edge Function mandar la decisión según `action_type`, porque cada función Edge tiene su PROPIO registro de ejecutores en memoria (`_shared/approvals.ts`'s `APPROVAL_EXECUTORS`, un objeto por aislado Deno — ver §4 y `docs/admin/RBAC_INTERNO_SIMPLIALEADS.md` §14). El enrutador tenía casos explícitos para `organization-integrations-api` y `payments-onboarding-api`, pero **ninguno para `partners-api`** — `decide_partner_reward` caía al `default`, que apunta a `internal-admin-api`. Esa función nunca registró un ejecutor `decide_partner_reward` (vive solo en el módulo de `partners-api`), así que aprobar habría devuelto "No existe un ejecutor de aprobación registrado para 'decide_partner_reward'". Nadie lo había probado hasta este momento porque las rondas anteriores solo llegaron hasta *pedir* la decisión (crear la `approval_request`), nunca hasta *aprobarla* con una segunda cuenta. Corregido con un tercer caso explícito en `decideApprovalRequestByActionType` → `partnersClient.adminDecidePartnerRewardApprovalRequest`.

**Lección para el próximo `registerApprovalExecutor(...)` que se agregue en cualquier Edge Function nueva**: `ApprovalsPanel.tsx` no lo enruta solo porque el ejecutor exista — hace falta agregar el `action_type` a `decideApprovalRequestByActionType` a mano, o el botón "Aprobar" falla en el primer intento real, silenciosamente hasta ese momento porque *pedir* la decisión sí funciona (esa parte va directo a la función correcta, que la propia UI ya sabe cuál es).

**(b) "Vinculados" no reflejaba que ya había una solicitud pedida.** Después de "Marcar pagado", la fila seguía mostrando el mismo badge de "Recompensa por decidir" que antes de pedir nada — sin ninguna señal de que la decisión YA se pidió y está esperando que otra persona la apruebe desde Seguridad → Aprobaciones. `admin_list_partner_referrals` ahora cruza los ids de los referidos contra `approval_requests` (`action_type='decide_partner_reward', status='pending'`) y expone `pending_approval_request_id`/`pending_approval_reward_status` por fila; "Vinculados" pinta "Pendiente de aprobación → \<decisión pedida\>" debajo del badge normal, y `PartnerReferralDialog.tsx` muestra un aviso ámbar y bloquea pedir una segunda decisión mientras la primera siga pendiente (evita crear dos solicitudes concurrentes sobre el mismo referido, algo que el backend no impedía por su cuenta).

**(c) "Aprobaciones" solo mostraba el JSON crudo del payload, sin comprobante.** La fila de la tabla mostraba literalmente `{"decisionNote":"...","rewardStatus":"paid","rewardAmountUsd":120,"rewardProofPath":"..."}` — el aprobador no tenía forma de ver el comprobante ni leer monto/nota con claridad sin copiar la ruta del archivo a mano. Ahora: (1) el resumen de la fila muestra `describePayload()` con un caso específico para `decide_partner_reward` ("Pagado — $120.00"); (2) un botón "Ver detalle" abre `ApprovalRequestDetailDialog.tsx` (nuevo), que para `decide_partner_reward` muestra Motivo/Decisión pedida/Monto/Nota en campos separados y un botón "Ver comprobante" (misma URL firmada de `admin_get_partner_reward_proof_url` que ya usaba `PartnerReferralDialog.tsx`); para cualquier otra acción, cae a un volcado JSON legible con indentación como respaldo genérico.

Desplegado como `partners-api` v10 y frontend (Cloudflare Worker), verificado por `grep` del bundle redesplegado — backend: `pending_approval_request_id`, `admin_refresh_partner_referral_snapshot` (×3, sin regresión); frontend: `decide_partner_reward` (routing), `Ver detalle`, `Pendiente de aprobaci[ón]`.

### 7.5 "Ver comprobante" fallaba en una solicitud pendiente — payload congelado vs. columna aún vacía (v11)

Tras el fix de §7.4, el usuario abrió el "Ver detalle" de una solicitud `decide_partner_reward` recién pedida (aún esperando la aprobación de un segundo admin) y probó "Ver comprobante" — mostró el error *"Este referido todavía no tiene comprobante de pago."* pese a haber subido una foto real momentos antes.

**Causa raíz**: `ApprovalRequestDetailDialog.tsx`'s `viewProofMutation` llamaba `partnersClient.adminGetPartnerRewardProofUrl(request.resource_id)`, que resuelve la signed URL leyendo `partner_referrals.reward_proof_path` — pero esa columna **solo se llena cuando el ejecutor `decide_partner_reward` corre**, es decir, DESPUÉS de que un segundo admin aprueba (ver §3.3/§4). Para una solicitud todavía `pending`, esa columna sigue `null` aunque el archivo exista de verdad en el bucket `partner-reward-proofs` — su ruta real vive congelada en `approval_requests.payload.rewardProofPath` desde el momento en que se pidió la decisión (§3.3, mismo principio de "el payload congelado es la fuente de verdad para una solicitud pendiente" que ya aplicó §7.4(b) al mostrar el estado en "Vinculados").

**Fix**: `admin_get_partner_reward_proof_url` (`partners-api/index.ts`) ahora acepta un `storagePath` explícito en el body, comprobado ANTES del lookup por `referralId` — si viene, se usa directo para generar la signed URL; si no, cae al comportamiento original (leer `partner_referrals.reward_proof_path` por `referralId`, el camino que sigue usando `PartnerReferralDialog.tsx` para el comprobante de una decisión YA aprobada). Cambio 100% aditivo y retrocompatible — ningún llamador existente se tocó. `PartnersClient.ts` gana `adminGetPartnerRewardProofUrlByPath(storagePath)`, y `ApprovalRequestDetailDialog.tsx`'s `viewProofMutation` pasó a llamarlo con `payload.rewardProofPath` directo en vez de `request.resource_id`.

Desplegado como `partners-api` v11 (backend, verificado con `grep` del bundle redesplegado para `explicitStoragePath`) y frontend (Cloudflare Worker, verificado con `grep` del bundle en producción para `adminGetPartnerRewardProofUrlByPath`).

### 7.6 Restricciones de carga y compresión automática de fotos (v11)

Pedido explícito del usuario en el mismo mensaje: que existan restricciones visibles de peso/dimensiones al subir el comprobante — "para que no se dsature la apgina y que gaurde con lo menos recursos" — e indicar cuáles son esas restricciones.

El backend YA validaba `PROOF_ALLOWED_CONTENT_TYPES` (png/jpeg/pdf) y `PROOF_MAX_BYTES` (5 MB) en `admin_create_partner_reward_proof_upload` desde antes de esta sesión — lo que faltaba era que el frontend (a) le dijera al usuario cuáles eran esos límites, y (b) hiciera algo para que una foto de celular típica (a menudo 8-15 MB) no llegara a rechazarse sin más.

`PartnerReferralDialog.tsx` gana:
- Una leyenda visible bajo el campo de archivo: "PNG, JPG o PDF · máximo 5 MB. Las fotos se comprimen automáticamente antes de subir."
- Validación de tipo en el cliente (toast de error inmediato si no es PNG/JPG/PDF), antes de gastar ningún ciclo de compresión.
- `compressProofImageIfNeeded(file)`: si el archivo es una imagen (nunca PDF, nunca SVG) y excede 1600px de lado mayor o 5 MB, la redimensiona con Canvas (`createImageBitmap` → `canvas.toBlob`) y reencoda a JPEG probando calidad decreciente (0.82 → 0.7 → 0.55 → 0.4) hasta caer bajo 5 MB — todo client-side, antes de que el archivo toque la red. Si tras la compresión sigue pesando más de 5 MB, se rechaza con un mensaje claro en vez de subir un archivo que el backend igual va a rechazar.
- Indicador "Comprimiendo imagen..." mientras corre, y el nombre + peso final del archivo una vez listo.

El backend no cambió para esto — sus límites ya eran la autoridad final; el frontend solo evita que la mayoría de fotos lleguen a necesitar ese rechazo.

Desplegado junto con §7.5 (`partners-api` sin cambios para esta parte; Cloudflare Worker, verificado con `grep` del bundle en producción para "Comprimiendo imagen").

## 8. Aprobación del perfil público (2026-09-29)

El usuario pidió agregar un paso de aprobación antes de que la foto/descripción de un partner se muestre en `simpliaconsulting.com/partnernetwork`, y preguntó explícitamente si esa aprobación debía surgir en el SaaS ANTES o DESPUÉS de que el partner subiera esos datos.

**Investigación previa, no asumida**: se leyó en vivo el proyecto externo (`bojwhgsmqfybvrikrowp`) y el repo `simpliaconsultingcom` completo. Hallazgos:

- `partner_public_profiles.status` ya tenía la máquina de estado `pending_review → published | hidden | rejected` desde su creación (migración `20260914180000_partner_assets_flow.sql` en ese repo), con dos triggers (`sync_partner_signup_assets_status`, `sync_partner_signup_public_profile_fields`) que ya denormalizan cualquier cambio hacia `partner_signups` automáticamente — **pero nunca se usó**. Un commit anterior (`e27901d "Auto publish partner profiles after asset upload"`) hizo que `functions/api/partner-assets.js` escribiera `status: 'published'` directo al recibir el upload, esquivando el default `pending_review` de la columna. No existía ningún camino para aprobar/rechazar en ningún lado — la única forma de "despublicar" a alguien era una `UPDATE` SQL manual, documentada así en el `README.md` de ese repo.
- `/partnernetwork` y el proxy de logos (`functions/api/partner-logo/[id].js`) consultan Supabase en vivo en cada request (es un sitio estático + Cloudflare Pages Functions, sin Next.js/ISR) filtrando `status = 'published'`, con `Cache-Control: max-age=300`. Cambiar `status` en la base basta para que se refleje solo, en hasta 5 minutos, sin redeploy ni llamada de revalidación.

**Respuesta a la pregunta del usuario: la aprobación tiene que ocurrir DESPUÉS de que el partner suba logo/descripción, no antes.** Antes de ese momento no existe ningún contenido que revisar — la fila de `partner_public_profiles` ni siquiera existe todavía. El punto correcto es exactamente el mismo instante en que hoy se auto-publica. Es, casualmente, el mismo momento en que un signup empieza a aparecer en "Nuevos registros" (§2, filtra por `assets_uploaded_at is not null`). **Esto sigue siendo una decisión de CALIDAD de la ficha pública, totalmente independiente de si a ese negocio se le vinculó o no — §10 (reescrito 2026-11-09) agregó un tercer concepto previo a ambas: la decisión de contacto.** Un signup solo entra a esta cola de "Perfil público" cuando su contacto ya fue aprobado (§10); nunca lo condiciona la aprobación del perfil público en sí.

**Nivel de aprobación, decidido por el usuario**: un solo admin aprueba/rechaza — mismo nivel de confianza que `admin_link_partner_referral` (§4), sin maker/checker ni step-up. Se consideró el nivel más estricto (maker/checker, como `decide_partner_reward`) pero se descartó: esa acción mueve dinero real hacia un tercero, mientras que publicar una ficha en la página pública es reversible con un clic y no mueve dinero.

### 8.1 Cambios en `simpliaconsultingcom` (repo separado)

- `functions/api/partner-assets.js`: revierte el commit `e27901d` — `upsertPublicProfile(...)` vuelve a escribir `status: 'pending_review'` (sin `published_at`/`reviewed_at` en el insert inicial).
- `functions/api/partner-logo/[id].js`: el filtro `status=eq.published` pasa a `status=in.(published,pending_review)`, para que el panel de aprobación del SaaS pueda previsualizar el logo antes de aprobarlo (rechazado/oculto se quedan sin poder verse por esta vía).
- `public/partner-assets.html`: el mensaje de éxito ya no dice "Tu perfil ya quedó publicado" — dice que queda en revisión.
- `README.md`: la sección que documentaba el "hide manual por SQL" ahora apunta primero al flujo `/admin` → Partners → "Perfil público" del SaaS; el SQL manual queda como último recurso.

### 8.2 `partners-api` (SaaS) — dos acciones nuevas, capacidad `manage_partners`

- **`admin_list_partner_public_profiles`**: lee `partner_public_profiles` completo del proyecto externo vía `partnerNetworkClient()` (mismas credenciales ya usadas para leer signups — nunca hizo falta un secreto nuevo) y lo cruza con `company`/`contact_name`/`email` de `partner_signups` con dos consultas planas, no un embed anidado (mismo motivo que §7.1: el embed llegó a devolver el nombre vacío en producción).
- **`admin_decide_partner_public_profile`**: recibe `partnerPublicProfileId`, `decision` (`published | hidden | rejected`) y `reviewNotes` opcional. Escribe `status`/`reviewed_at`/`review_notes` (+ `published_at` solo la primera vez que se aprueba) directo en `partner_public_profiles` del proyecto externo — los dos triggers ya existentes denormalizan hacia `partner_signups` por su cuenta, no hace falta escribir ahí también. `logAuditEvent` con acción `partner_public_profile.<decision>`, riesgo N1.
- **Esta función ahora ESCRIBE en el proyecto externo**, no solo lee — el comentario de cabecera del archivo se actualizó para reflejarlo.

### 8.3 Frontend

Tercera pestaña **"Perfil público"** en `PartnersTab.tsx` (`PublicProfilesPanel`), con el mismo patrón de filtros client-side por conteo que "Nuevos registros" (Pendientes / Publicados / Rechazados u ocultos, default Pendientes). Cada fila muestra una miniatura del logo (`<img src="https://simpliaconsulting.com/api/partner-logo/{id}">`, servible gracias a §8.1), nombre público, descripción, empresa/contacto del signup asociado y fecha de envío. El botón "Revisar" abre `PartnerPublicProfileReviewDialog.tsx` (nuevo, mismo patrón sin step-up que `PartnerLinkDialog.tsx`): logo grande, descripción completa, textarea de nota de revisión, y botones contextuales al estado actual (`pending_review` → Aprobar y publicar / Rechazar; `published` → Ocultar; `hidden`/`rejected` → Publicar).

Tipos nuevos en `src/features/partners/model/types.ts` (`PartnerPublicProfile`, `PartnerPublicProfileStatus`, `PartnerPublicProfileDecision`) y etiquetas en `src/features/admin/model/statusLabels.ts` (`PARTNER_PUBLIC_PROFILE_STATUS_LABELS`, `partnerPublicProfileStatusVariant`), mismo patrón que el resto del módulo.

Verificado con `npm run check` completo (typecheck, `typecheck:functions`, `typecheck:functions:full` — 26/26 funciones con chequeo estricto, `test:unit`, `build`) en verde antes de desplegar.

## 9. El hito pasa del 2º al 3er mes pagado — permanencia mínima de 3 meses (2026-11-09)

El usuario decidió que todos los planes de SimpliaLeads tengan una **permanencia mínima de 3 meses de facturación pagados** (si el Cliente cancela antes, sigue debiendo los ciclos restantes hasta completar los 3 meses — ver `docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md` §16). El mismo negocio da sentido a mover el hito de este módulo: antes se avisaba al staff para decidir la recompensa de partner en el 2º mes pagado del negocio referido; ahora se avisa en el **3er** mes pagado, alineado al mismo período que el Cliente necesita para evaluar con información real cómo el asistente apoya su negocio.

**Decisión explícita del usuario sobre el renombrado**: en vez de solo cambiar el número (`paid_rank = 2` → `3`) dejando las columnas/función/cron con el nombre "second_period" (más rápido, pero desalineado con lo que hacen), se renombró toda la cadena a "third_period" — más consistente, a costa de más superficie de cambio. Esto repite, a propósito, el mismo tipo de operación que causó el incidente de la v5/v6 (§5: un typo al retranscribir el nombre de la función RPC), así que el redespliegue de esta versión se verificó mecánicamente contra el bundle en producción antes de considerarse terminado, no solo contra el código fuente.

**Cambios**:
- Migración `20261109150000_partner_referrals_third_period.sql`: renombra `partner_referrals.second_period_flagged_at`/`second_period_billing_period_id` a `third_period_flagged_at`/`third_period_billing_period_id` (y su FK), recrea `partner_referrals_pending_second_period_flag()` como `partner_referrals_pending_third_period_flag()` con `paid_rank = 3`, y reemplaza el cron `partner-rewards-second-period-scan` por `partner-rewards-third-period-scan` (`cron.unschedule` de la fila vieja en la misma migración). Su fila de latido quedó y disparó un aviso diario hasta que `20261115120000_drop_orphan_partner_heartbeat.sql` la borró: al renombrar un job hay que borrar también su latido (`CLAUDE.md` §Crons).
- `partners-api`: action `cron_flag_second_paid_period` → `cron_flag_third_paid_period`; `sendSecondPeriodFlaggedAlert` → `sendThirdPeriodFlaggedAlert`; el correo interno y el `logAuditEvent` dicen "3er mes/período pagado".
- Frontend: `PartnersClient.ts`/`types.ts` (`secondPeriodFlaggedAt` → `thirdPeriodFlaggedAt`), texto de ayuda de "Vinculados" en `PartnersTab.tsx`.
- `supabase/functions/_shared/database.types.ts` editado a mano, **a propósito, no por falta de acceso**: con la base ya migrada y la CLI logueada/linkeada (2026-11-09), `npx supabase gen types typescript --linked --schema public --schema bre --schema cw` SÍ corrió y generó un archivo real con los tres esquemas — pero la CLI instalada (3.1.0) tipa los argumentos opcionales de RPC más estricto que la versión que generó el archivo committeado (`p_error?: string | undefined`, sin `null`), y 15 funciones ajenas a este cambio (todas las que llaman `recordCronHeartbeat`/`record_cron_heartbeat` con `error ?? null`) rompieron de inmediato (`npm run typecheck:functions:full`: 19/34). **No es un problema de este cambio ni de partners** — es una incompatibilidad de versión del generador, descubierta al intentar regenerar "de verdad" en vez de editar a mano. Revertido (`git checkout`) y reaplicado el mismo rename a mano sobre el archivo committeado, que sigue siendo correcto porque el esquema real no cambió más que las columnas/función/FK de esta migración. **Pendiente real para la próxima vez que haga falta regenerar este archivo**: resolver el desfase de versión de la CLI (o ajustar `cron-heartbeat.ts` y los demás 14 call sites para que no pasen `null` a un arg tipado sin él) ANTES de intentar una regeneración completa, o seguirá rompiendo lo mismo.

**Desplegado y verificado de punta a punta en producción, 2026-11-09**: `supabase db push --remote` aplicó las dos migraciones nuevas (confirmado con `select` directo: columna `third_period_flagged_at`, función `partner_referrals_pending_third_period_flag`, cron `partner-rewards-third-period-scan` activo y el viejo ya no existe, `terms_documents` en v1.1 activo). `partners-api` redesplegado (v20, ACTIVE) y verificado por `grep` del bundle real devuelto por `get_edge_function`: solo aparece `third_period`/`cron_flag_third_paid_period`/`partner-rewards-third-period-scan`, cero rastro de los nombres viejos. **Pendiente genuino**: una corrida real del cron (o una invocación manual de `cron_flag_third_paid_period` contra un negocio de prueba con 3 períodos `paid` forzados), análoga a la de §6 pero con el nuevo umbral — no se forzó en esta sesión porque requiere mover datos de prueba y no era necesario para confirmar que el código/esquema desplegado es correcto.


## 10. Decisión de contacto — gate previo a vincular y a "Perfil público" (2026-11-09)

Pedido explícito del usuario, usando la app en vivo, en dos mensajes. El primero proponía que aprobar el perfil público fuera el requisito previo a vincular — **se construyó así, se desplegó y se corrigió en el mismo día** tras el segundo mensaje, que aclaró el diseño real: el perfil público (§8) es y debe seguir siendo una decisión de **calidad de la ficha** (foto/descripción), sin relación con si el negocio referido se suscribió. El verdadero requisito previo es un concepto nuevo, "decisión de contacto": **¿Simplia ya se reunió con el negocio que el partner refirió, y ese negocio se suscribió?**

También se preguntó si el selector de negocio al vincular debía limitarse a negocios que YA tienen el 3er mes pagado; se le hizo notar que eso contradice la detección automática por cron (§3: el cron existe justamente para detectar el 3er mes de un negocio YA vinculado — si solo se pudiera vincular después del 3er mes, la recompensa se marcaría `flagged` el mismo día de vincular, sin aviso anticipado). El usuario confirmó que no, que se refería al flujo que ya existe (el cron), así que **el selector de negocio nunca cambió**.

**Diseño final, tres flujos independientes sobre el mismo signup**:

1. **Decisión de contacto** (nueva, este §10) — ¿se reunieron y se suscribió? `approved` / `rejected` / sin fila = pendiente ("no tuvo" la reunión todavía). Gate previo a los otros dos.
2. **Vinculación** (`partner_referrals`, §3/§4) — a qué negocio de SimpliaLeads se asocia el referido. Solo disponible con decisión de contacto `approved`.
3. **Perfil público** (`partner_public_profiles`, proyecto externo, §8) — si la foto/descripción del partner se publican en `simpliaconsulting.com/partnernetwork`. Solo entra a esta cola con decisión de contacto `approved`; sigue siendo una decisión de calidad, independiente de la vinculación.

**Regla de negocio explícita del usuario**: si la decisión de contacto es `rejected` (se reunieron pero el negocio no se suscribió), el signup queda cerrado — nunca aparece para vincular, y nunca aparece en la cola de "Perfil público" (no tiene sentido mostrar en la página pública a un partner cuya referencia no funcionó). Si está `rejected` por error, el admin puede volver a decidir desde "Nuevos registros" (`PartnerContactDecisionDialog`, misma fila, `upsert` por `partner_signup_id`).

**Tabla nueva, proyecto PRINCIPAL** (`20261109172108_partner_contact_decisions.sql`): `public.partner_contact_decisions` — `partner_signup_id uuid unique` (fila del proyecto externo, sin FK real posible entre proyectos, mismo patrón que `partner_referrals.partner_signup_id`), `decision` (enum `partner_contact_decision`: `approved`/`rejected`), `decision_note`, `decided_by`, `decided_at`. Vive en el proyecto principal porque es una decisión de flujo interno de Simplia, no algo que el partner declaró en la landing externa. RLS de solo lectura para `platform_admin`, igual patrón que `partner_referrals`.

**Backend** (`partners-api`):
- Acción nueva `admin_decide_partner_contact` (capacidad `manage_partners`, sin step-up ni maker/checker — mismo nivel que `admin_decide_partner_public_profile`: no mueve dinero por sí misma). `upsert` sobre `partner_contact_decisions` con `onConflict: partner_signup_id`.
- `admin_list_partner_signups` agrega `contact_decision` (snake_case) a cada fila, leído de la tabla local (no del externo) — mismo principio de "consultas planas" ya usado para el negocio vinculado.
- `admin_link_partner_referral` exige `partner_contact_decisions.decision === 'approved'` antes de insertar — defensa en profundidad, nunca confía solo en que la UI deshabilitó "Vincular".
- `admin_list_partner_public_profiles` primero resuelve qué `partner_signup_id` tienen contacto `approved`; si no hay ninguno, devuelve `profiles: []` sin tocar el proyecto externo. Si hay alguno, filtra `partner_public_profiles` por esos ids (`.in(...)`) — un signup con contacto `rejected` o pendiente nunca llega a esta cola, sin importar si ya subió su ficha pública.

**Frontend**: `PartnerContactDecisionDialog.tsx` (nuevo) — "Nuevos registros" gana una columna de estado de contacto y el botón "Decidir contacto" (oculto si ya está `rejected`, para no invitar a cambiarlo por accidente, aunque sigue siendo técnicamente posible via backend si hiciera falta corregirlo a mano). "Vincular" queda `disabled` mientras `contactDecision !== "approved"`. `PartnerSignup.contactDecision` (`PartnerContactDecision | null`) reemplaza el campo `publicProfileStatus` que se había agregado por error en el primer intento del mismo día.

Verificado con `npm run typecheck`, `typecheck:functions`, `typecheck:functions:full` (34/34) y `build` en verde. Migración `20261109172108_partner_contact_decisions.sql` ya aplicada en producción (vía MCP `apply_migration` — el nombre de archivo local se renombró para coincidir exactamente con el timestamp que Supabase le asignó al aplicarla, evitando el desfase de versión que señala `CLAUDE.md`). **Pendiente de desplegar**: redesplegar `partners-api` con este código — ver §5 para el procedimiento de verificación mecánica post-deploy que debe acompañar el redespliegue.

## 11. El referido sobrevive al borrado del negocio (2026-12-14)

**El fallo.** Al aprobar «Eliminar negocio» en producción para un negocio con referido, la
ejecución murió con `update or delete on table "organizations" violates foreign key constraint
"partner_referrals_organization_id_fkey"`. La llave era `on delete restrict` y
`public.purge_organization_data` nunca toca esta tabla, así que **ningún** negocio referido se
podía borrar. La transacción deshizo todo; la solicitud quedó `failed` con su `execution_error`.

**La decisión: la fila se conserva, no se borra.** `partner_referrals` guarda el monto de la
recompensa, la cuenta bancaria del partner, el comprobante y la decisión de pago. Las dos filas
vivas en producción están en `paid` con comprobante: es evidencia de dinero que salió. Igual que
`audit_events`, tiene que sobrevivir al borrado del negocio
(`docs/operacion/BORRADO_DE_NEGOCIO.md` §3 y §4 bis).

**Migración `20261214130000_partner_referrals_survive_org_delete.sql`:**

- `organization_id` deja de ser `not null` y la llave pasa a `on delete set null`;
- columna nueva `organization_name`, rellenada desde `organizations.name` para las filas
  existentes y mantenida por el disparador `partner_referrals_freeze_organization_name`
  (`before insert or update of organization_id, organization_name`, `security definer`, sin
  privilegios para `public`/`anon`/`authenticated`). Lo rellena venga de donde venga la
  escritura: `partners-api`, un arreglo a mano o la copia a pruebas.

**Por qué hacía falta congelar el nombre.** Las tres lecturas resolvían el nombre del negocio con
un join a `organizations` (`admin_list_partner_referrals` con `*, organizations(name)`, el
ejecutor `decide_partner_reward`, y el cruce de «Nuevos registros»). Con `organization_id = null`
el embed no devuelve nada y la UI mostraba «(negocio)»: un referido **pagado** sin decir qué
cliente trajo ese partner. Ahora las tres caen al nombre congelado, y `PartnersClient.ts` hace lo
mismo en `mapReferral` (`row.organizations?.name ?? row.organization_name`). El correo de decisión
al partner ya no consulta el plan cuando el negocio no existe — un `eq` con cadena vacía sería un
uuid inválido.

`PartnerReferral.organizationId` es `string | null` en `src/features/partners/model/types.ts`. La
UI (`PartnersTab.tsx`, `PartnerReferralDialog.tsx`) solo lee `organizationName`, que ya traía su
propio `?? "(negocio)"`.
