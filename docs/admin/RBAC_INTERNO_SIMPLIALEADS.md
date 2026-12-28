# RBAC interno del portal /admin — SimpliaLeads

**Versión:** 2.4 (view-as en una sola petición, sin pasar por el portal)
**Fecha:** 2026-10-22
**Estado:** Fases A, B, C, D, E y F completas y cerradas. No queda ninguna fase pendiente del plan original.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-26 | Fase A: catálogo de 11 roles internos, `internal_role_assignments`, `audit_events`, Edge Function `internal-admin-api`, pestaña "Seguridad" en `/admin`. |
| 1.1 | 2026-08-27 | Fase B: 2FA nativo de Supabase obligatorio (`MfaGate`), step-up antes de asignar/revocar rol (`StepUpDialog`, `step_up_challenges`), panel "Mis sesiones". Encontrado y corregido en el camino: el bootstrap de `platform_admin` vía Auth Admin API estaba roto en producción para cuentas nuevas — ver §11. |
| 1.2 | 2026-08-27 | Fase C: motor de aprobaciones maker/checker (`approval_requests`), asignar/revocar rol pasa de ejecutar directo a solicitar+aprobar. `security_admin` recupera la capacidad de solicitar (la regla completa del documento), `platform_owner` (capacidad `approve_critical_action`) aprueba. Pestaña "Aprobaciones" en Seguridad. |
| 1.3 | 2026-08-27 | Corrección: excepción de "único aprobador activo" (`isSoleActiveApprover`, migración `20260827140000`) para que un `platform_owner` solitario pueda arrancar el sistema sin depender de SQL manual, sin debilitar la regla de cuatro ojos una vez existe un segundo aprobador. Ver §12. |
| 1.4 | 2026-08-27 | Fase D: las capacidades finas se enganchan a las 53 acciones `admin_*` que ya existían en `organization-integrations-api`, `payments-onboarding-api`, `support-api` y `provider-status-api`. Nueva pestaña "Resumen" en `/admin`, navegación condicionada por capacidad. Corregido en el camino: el rechazo por falta de capacidad devolvía 500/400 en 3 de los 4 archivos en vez de 403. Ver §13. |
| 1.5 | 2026-08-28 | Extensión de Fase D: el motor de aprobaciones maker/checker (Fase C) se engancha a las 7 acciones financieras/destructivas más críticas (`admin_delete_organization`, `admin_update_plan`, `admin_create_discount`, `admin_update_discount`, `admin_update_billing_period_payment`, `admin_approve_payment`, `admin_reject_payment`) — cierra el hueco explícito que quedó pendiente en la Fase D (§14) y ataca directamente el problema que motivó todo este RBAC (§1: "un solo admin aprobaba pagos/reembolsos/planes unilateralmente"). Dos bugs reales encontrados y corregidos en la verificación en vivo. Ver §15. |
| 1.6 | 2026-08-28 | Cierra los 2 puntos que quedaban explícitamente abiertos en §15: `admin_create_plan` se suma al maker/checker (por consistencia, aunque su riesgo es bajo) y "Entrar como administrador" (view-as) gana el candado ligero prometido — step-up de un solo uso + registro en `audit_events`, sin maker/checker. Ver §16. |
| 1.7 | 2026-08-28 | Fase F (parte): break-glass (`break_glass_grants`, autoservicio, máximo 30 min, jamás para capacidades de control del propio sistema) y política de sesión (duración máxima 8h vía barrido de `pg_cron` contra `auth.sessions.created_at`, inactividad de 30 min en el frontend). `resolveInternalRoleCodes` deja de ser suficiente para autorizar — nace `resolveEffectiveCapabilities` (roles + break-glass activo), usada ahora en las 5 Edge Functions gateadas. Ver §18/§19. |
| 1.8 | 2026-08-28 | Cierra la Fase F: QA en vivo de los 5 roles internos que faltaban probar contra una acción real (`security_admin`, `technical_admin`, `support_lead`, `sales_onboarding_admin`, `auditor`) — 24/24 verificaciones. Con esto son 9 de 11 roles verificados conductualmente; `marketing_admin`/`marketing_operator` quedan solo a nivel de matriz hasta que exista la Fase E. Ver §20. |
| 1.9 | 2026-08-28 | Fase E completa: módulo de Marketing (esquema, backend `marketing-api`, frontend). Documentado en su propio manual, `docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md` — este documento solo referencia dónde vive. Ver §21. |
| 2.0 | 2026-08-28 | Cierre real de `marketing_admin`/`marketing_operator` contra `marketing-api`: 20/20 verificaciones en producción (§20 corregido, §22 nuevo). La v1.9 había dado por hecho ese cierre sin evidencia propia — quedaba solo lo verificado en el manual de Marketing a nivel de motor de aprobación, no por rol. Con esto, los 11 roles internos quedan verificados conductualmente contra al menos una acción real. |
| 2.1 | 2026-10-22 | `purge_contact` se integra al motor maker/checker: la solicitud exige `manage_operations` o `manage_clients`, MFA fresco y otra persona con `approve_critical_action`; la ejecución se enruta a `organization-integrations-api`. Ver `docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md`. |
| 2.2 | 2026-10-22 | La superficie se mueve desde Operación global hacia la app del negocio en modo view-as. Listado, búsqueda, ficha y solicitud quedan obligatoriamente aislados a la organización del encabezado administrativo. |
| 2.4 | 2026-12-27 | «Entrar como administrador» sin pasar por el portal: cerrar la ventana 2FA después de verificar ya no cuenta como «Cancelar», y `log_view_as_access` confirma, exige y consume el reto en una sola petición (§16). |
| 2.3 | 2026-12-23 | Capacidad nueva `manage_legal_documents` para /admin → Legal (editar y publicar los textos legales con step-up). Solo la tiene `platform_owner` (`ALL_CAPABILITIES`); se puede pedir por break-glass. Ver §24. |

## 1. Por qué existe

Hasta esta fase, `/admin` tenía **un solo rol interno**: `public.user_profiles.role = 'platform_admin'`. Cualquier miembro del staff de Simplia con esa fila tenía acceso total a clientes, pagos, planes, descuentos, integraciones técnicas, soporte y operación — sin gradación, sin 2FA, sin registro de quién hizo qué, y sin ningún mecanismo de doble aprobación para acciones críticas (un solo admin aprobaba pagos/reembolsos/planes unilateralmente).

Este documento describe el rediseño hacia RBAC interno + 2FA + aprobaciones maker/checker + auditoría, especificado en `PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md` (aportado por el equipo, v1.0, 2026-08-26). La construcción se ejecuta en fases; este documento se actualiza al cierre de cada una.

## 2. Decisión de arquitectura: `public` en vez de un schema `admin`

El diseño original consideraba un schema Postgres nuevo (`admin`) para separar estas tablas de `public`. Se descartó: exponer un schema nuevo a PostgREST requiere cambiar la configuración del proyecto (Dashboard → API → Exposed schemas / Management API), un paso que no se puede hacer desde una migración SQL ni desde el CLI. Se usa `public` con el prefijo `internal_`/`audit_` — el mismo patrón que ya sigue la mayoría de las tablas de identidad/tenancy del proyecto (multi-tenancy ya se resuelve por columnas `organization_id`, no por separación de schema, ver CLAUDE.md).

## 3. El gate grueso NO cambia

`public.user_profiles.role = 'platform_admin'` sigue siendo la condición para "es staff de Simplia" en todo el código existente (`ProtectedRoute`, `AdminPortalPage`, cada Edge Function). **Nada de lo que ya comprueba `role === 'platform_admin'` deja de funcionar.**

Los roles de este documento son capacidades **finas**, asignadas por encima de ese gate, en `public.internal_role_assignments`. Un usuario puede tener varios roles internos activos a la vez.

## 4. Catálogo de roles (11, doc §6)

| `role_code` | Nombre | Responsabilidad |
|---|---|---|
| `platform_owner` | Propietario de plataforma | Gobierno general, aprobación de acciones de máximo riesgo |
| `security_admin` | Administrador de seguridad | Identidad, accesos, sesiones, MFA, auditoría |
| `finance_admin` | Administrador financiero | Pagos, facturación, condiciones comerciales |
| `operations_admin` | Administrador de operaciones | Ciclo de vida operativo de cada cliente |
| `technical_admin` | Administrador técnico | Integraciones, automatizaciones, salud de servicios |
| `support_lead` | Líder de soporte | Calidad y administración del soporte |
| `support_agent` | Agente de soporte | Atención y resolución de tickets |
| `sales_onboarding_admin` | Administrador comercial y onboarding | Conversión de pruebas, preparación del cliente |
| `marketing_admin` | Administrador de marketing | Estrategia, configuración, aprobación de campañas |
| `marketing_operator` | Operador de marketing | Preparación y ejecución cotidiana de comunicaciones |
| `auditor` | Auditor | Revisión independiente |

Catálogo sembrado en la migración `20260826120000_internal_admin_rbac_foundation.sql`, tabla `public.internal_roles`.

## 5. Capacidades (Fase A)

Fase A implementa solo las capacidades necesarias para gestión de personal interno + auditoría de solo lectura. Las capacidades financieras/operativas/soporte/marketing existen en la matriz pero se enganchan a cada pantalla real recién en la **Fase D** (hoy no restringen nada de lo que ya existía en Empresas/Finanzas/Soporte/Operación — eso sigue abierto a cualquier `platform_admin`, sin cambios).

Matriz completa: `src/domain/auth/internalPermissions.ts` (frontend) y su espejo exacto `supabase/functions/_shared/internal-permissions.ts` (Deno) — paridad verificada por `tests/features/internalPermissionsParity.test.mjs`.

| Capacidad | Roles que la tienen (Fase A) |
|---|---|
| `manage_internal_staff` | `platform_owner`, `security_admin` |
| `view_audit_log` | `platform_owner`, `security_admin`, `auditor` |
| `approve_critical_action` | `platform_owner` |
| resto (`manage_finance`, `manage_clients`, `manage_marketing`, …) | ver la matriz — reservadas para la Fase D |

## 6. Asignar/revocar rol: solicitud + aprobación (regla completa del documento, desde la Fase C)

Hasta la Fase B, asignar/revocar un rol interno estaba restringido a `platform_owner` en exclusiva — más estricto que el documento, como salvaguarda temporal mientras no existía el motor de aprobaciones. **Desde la Fase C esa restricción se levantó**: `assign_internal_role`/`revoke_internal_role` ahora exigen solo la capacidad `manage_internal_staff` (que `security_admin` también tiene, tal como pide el documento §6.2), porque la acción real ya no ejecuta de inmediato — crea una `approval_requests` que **otra persona** con capacidad `approve_critical_action` (hoy solo `platform_owner`) debe aprobar. Ver §12 para el motor completo.

Protecciones adicionales en el código (`internal-admin-api/index.ts`):
- Nadie puede desactivarse a sí mismo (`deactivateInternalStaff`).
- Nadie puede revocarse a sí mismo el rol `platform_owner` (evita auto-bloqueo).
- Solo se puede solicitar un rol para un usuario que ya sea `platform_admin` (el gate grueso es requisito previo).
- Nadie puede aprobar ni rechazar su propia solicitud, **aunque tenga el rol para hacerlo** — verificado en vivo con un usuario de prueba al que se le dio `platform_owner` deliberadamente para confirmar que la regla se aplica incluso entonces (doc: "ningún usuario podrá aprobar su propia solicitud, aunque tenga asignados varios roles").

## 7. Esquema de datos

- `public.internal_roles` — catálogo (11 filas sembradas).
- `public.internal_role_assignments` — asignaciones, `revoked_at is null` = activa. Único índice `(user_id, role_code)` mientras `revoked_at is null`.
- `public.audit_events` — auditoría inmutable de acciones administrativas (**no confundir** con `cw.commercial_audit_events`/`bre.audit_logs`, que auditan datos de negocio del cliente, no acciones de staff). Solo se inserta vía `service_role`; lectura restringida a `platform_owner`/`security_admin`/`auditor`.
- Funciones: `public.check_has_internal_role(text[])` (para RLS), `public.get_my_internal_roles()` (RPC pública para que el frontend calcule sus propias capacidades justo después de iniciar sesión).
- **Backfill**: todo `platform_admin` existente al momento de la migración recibió automáticamente `platform_owner`, para no perder acceso.

## 8. Backend: `internal-admin-api`

Nueva Edge Function, gate único vía `getInternalAuthContext()` + `requireCapability()`/`requirePlatformOwner()`. Acciones:

| Acción | Capacidad requerida |
|---|---|
| `get_role_catalog` | ninguna (cualquier `platform_admin`) |
| `list_internal_staff` | `manage_internal_staff` |
| `create_internal_staff` | `manage_internal_staff` |
| `deactivate_internal_staff` | `manage_internal_staff` |
| `assign_internal_role` | `platform_owner` exclusivamente (ver §6) |
| `revoke_internal_role` | `platform_owner` exclusivamente (ver §6) |
| `list_audit_events` | `view_audit_log` |

`create_internal_staff` crea la cuenta vía `auth.admin.createUser` con `app_metadata.platform_admin = true` (dispara la rama correcta de `handle_new_user`) y envía un correo de "definir tu contraseña" vía `resetPasswordForEmail` — reutiliza la plantilla de recuperación de contraseña ya de marca (Brand V2), sin infraestructura de correo nueva.

## 9. Frontend

- `src/domain/auth/internalPermissions.ts` — matriz pura, sin I/O.
- `src/infrastructure/supabase/InternalAdminClient.ts` — cliente de la Edge Function + `getMyInternalRoles()` (RPC directa).
- `AuthContext` expone `internalRoles: InternalRoleCode[]`, cargado solo cuando `role === 'platform_admin'`.
- `/admin` → pestaña **Seguridad** (`src/features/admin/ui/security/`), visible solo si el usuario tiene `manage_internal_staff` o `view_audit_log`. Dos paneles: "Usuarios internos" y "Auditoría".

## 10. Fase B — 2FA, step-up y sesiones (2026-08-27)

**2FA nativo de Supabase, obligatorio para todo `platform_admin`.** `src/features/admin/ui/security/MfaGate.tsx` envuelve todo `AdminPortalPage.tsx` (único punto de entrada de un `platform_admin`) y bloquea el contenido hasta que la **sesión actual** alcance `aal2`:
- Sin ningún factor TOTP verificado → pantalla de enrolamiento (`supabase.auth.mfa.enroll` + QR/secreto + `challengeAndVerify`). Verificar el primer factor sube la sesión a `aal2` de inmediato (comportamiento nativo de Supabase).
- Con un factor verificado pero la sesión actual todavía en `aal1` (login normal sin haber repetido el desafío) → pantalla de desafío (mismo `challengeAndVerify`).
- Con `aal2` ya alcanzado → contenido normal.

Nunca se construyó TOTP/passkey propio — todo pasa por `supabase.auth.mfa` (decisión ya confirmada con el usuario en la Fase A).

**Step-up (reautenticación reforzada) antes de acciones sensibles**, doc §8.2/§9. Tabla `public.step_up_challenges` (vence en 5 min, de un solo uso), atada a `action_type`/`resource_type`/`resource_id`/`payload_hash`. Flujo (`src/features/admin/ui/security/StepUpDialog.tsx`):
1. `create_step_up_challenge` (Edge Function) crea el reto con el hash del payload.
2. El frontend llama `supabase.auth.mfa.challengeAndVerify` con el código TOTP — esto sube el JWT actual a `aal2` con un `amr` de tipo `totp` con timestamp fresco.
3. `confirm_step_up_challenge` decodifica ese JWT (`_shared/step-up.ts`, `hasFreshStepUpAssurance`) y exige `aal2` **y** un método `totp` en `amr` de los últimos 5 minutos — `aal2` solo no basta, porque persiste toda la sesión desde el login y no prueba nada "ahora".
4. Al ejecutar la acción real, `requireVerifiedStepUp()` vuelve a comprobar que el reto sigue verificado, no venció, no fue consumido, y que `action_type`/`resource_type`/`resource_id`/hash del payload coinciden EXACTAMENTE con lo que se está ejecutando — si el recurso cambió, se invalida (doc §9.1). Se consume (un solo uso) al pasar.

Enganchado hoy a `assign_internal_role`/`revoke_internal_role` (las acciones N2 más sensibles que ya existían). El resto del catálogo de acciones críticas del documento se engancha en la Fase C, junto con la aprobación de otra persona (maker/checker) — el step-up por sí solo demuestra reautenticación, no sustituye la doble aprobación.

**"Mis sesiones"** (`SessionsPanel.tsx`, RPCs `list_my_sessions`/`revoke_my_session` sobre `auth.sessions`, alcance deliberadamente propio — ver el comentario de la migración `20260826130000` sobre por qué revocar la sesión de OTRO usuario queda fuera de esta fase). "Cerrar las demás sesiones" usa `supabase.auth.signOut({scope:'others'})` directamente.

## 11. Gotcha encontrado y corregido en la Fase B: el bootstrap de `platform_admin` estaba roto para cuentas nuevas

Verificando Fase B de punta a punta con un usuario de prueba desechable (creado, ejercitado con TOTP real calculado por el propio script vía RFC 6238, y eliminado — sin dispositivo físico), se descubrió que `POST /auth/v1/admin/users` con `app_metadata: {platform_admin: true}` — el mecanismo documentado en `CLAUDE.md` desde el principio del proyecto y el único usado por `create_internal_staff` (Fase A) — **fallaba siempre** con `Debes iniciar una prueba gratuita o completar un pago aprobado antes de registrar tu cuenta.` (SQLSTATE P0001).

**Diagnóstico** (instrumentado con un trigger `BEFORE INSERT` temporal que hacía `raise warning` con el valor real de `new.raw_app_meta_data`, luego eliminado): en la versión de GoTrue actualmente en producción, el `app_metadata` personalizado enviado en la creación **no llega al `INSERT`** que ve `handle_new_user()` (`AFTER INSERT` trigger) — solo se ve `{"provider":"email","providers":["email"]}`. Como la rama de `platform_admin` no se cumple, la función cae hasta el "Existing prepaid self-signup branch", que **aborta toda la transacción** — por eso ni siquiera un `AFTER UPDATE OF raw_app_meta_data` (el primer intento de arreglo, migración `20260826140000`, conservado como red de seguridad para el caso de editar `app_metadata` a mano desde el Dashboard) alcanza a correr: la transacción ya murió antes.

El único `platform_admin` existente (creado 2026-07-07) funcionó porque en ese momento GoTrue sí aplicaba `app_metadata` en el INSERT — es un cambio de comportamiento del proveedor posterior a esa fecha, no una regresión de este repositorio.

**Por qué NO se movió el flag a `user_metadata`** (que sí es visible de forma fiable en el INSERT — la rama de invitados, que lee `invited_organization_id` desde ahí, siempre funcionó): `user_metadata`/`raw_user_meta_data` lo puede fijar cualquiera desde el `signUp()` público (`options.data`). Leer `platform_admin` ahí habría reabierto una escalada de privilegios trivial.

**Arreglo real** (migración `20260827120000`): tabla `public.platform_admin_bootstrap_tokens` (token UUID aleatorio, un solo uso, vence en 5 min, sin ninguna política RLS para `authenticated`/`anon` — solo `service_role` y la función `SECURITY DEFINER` pueden tocarla). `handle_new_user()` se modificó (mismo cuerpo exacto que la versión vigente, verificado con `pg_get_functiondef` antes de escribir la migración, con la única adición de esta comprobación) para aceptar el token vía `raw_user_meta_data ->> 'platform_admin_bootstrap_token'` cuando `app_metadata.platform_admin` no llegó a tiempo. `create_internal_staff` ahora genera el token (service_role, invisible para el cliente) antes de llamar a `createUser`. `app_metadata.platform_admin` se sigue enviando también, por si una futura versión de GoTrue restaura el comportamiento original.

Verificado en producción: creación exitosa con token, `user_profiles.role = 'platform_admin'` correcto, token marcado de un solo uso (reutilizarlo falla), y limpieza completa sin huérfanos.

## 12. Fase C — Aprobaciones maker/checker (2026-08-27)

**Una sola tabla**, `public.approval_requests`, en vez de las tres del modelo de datos original del documento (`approval_requests`/`approval_decisions`/`approval_executions`): en este alcance una solicitud tiene como mucho una decisión y una ejecución, así que decisión y ejecución quedan como columnas de la misma fila — plenamente auditable sin la abstracción extra. Si en el futuro hiciera falta más de un aprobador por solicitud, ahí sí se separan.

**Flujo** (`_shared/approvals.ts`, doc §9/§14.3):
1. El solicitante hace step-up (igual que en Fase B) y llama `assign_internal_role`/`revoke_internal_role` con un `reason` obligatorio (mínimo 4 caracteres) — la acción ya **no ejecuta**, crea una `approval_requests` congelada (`payload` + `payload_hash`) con `status='pending'` y vence en 24h (doc §9.2: "Cambios administrativos: 24 horas").
2. Cualquiera con `approve_critical_action` ve la solicitud en "Aprobaciones" (quien no tiene esa capacidad solo ve las suyas — `list_approval_requests` filtra por `requested_by` en ese caso).
3. Al decidir, el aprobador hace SU PROPIO step-up (`decide_approval_request`, atado a `resourceId=approvalRequestId` y `payload={decision}` — un step-up para aprobar no sirve para rechazar ni viceversa, ni para decidir una solicitud distinta).
4. **Regla dura, verificada con dos usuarios de prueba reales**: `deciderId` sale del JWT ya validado del llamador, nunca del body — si `requested_by === deciderId`, se rechaza con "No puedes aprobar ni rechazar tu propia solicitud", **incluso si el solicitante tiene `platform_owner`** (probado deliberadamente: se le dio ese rol al solicitante de prueba solo para confirmar que la regla igual se aplica).
5. Aprobar **ejecuta de inmediato, atómicamente** (doc §14.3.8) usando el payload CONGELADO de la solicitud, nunca uno nuevo — el registro de `internal_role_assignments` usa el ejecutor registrado para `action_type` (`APPROVAL_EXECUTORS`, un mapa simple de `action_type` → función, no un framework de plugins). Compare-and-swap vía `.eq("status","pending")` en el UPDATE que marca `approved`: dos aprobadores en carrera nunca ejecutan la misma solicitud dos veces.
6. Rechazar solo cambia el estado — nunca toca el recurso.

**Consecuencia importante**: `security_admin` recupera la capacidad de *solicitar* un cambio de rol (capacidad `manage_internal_staff`, que ya tenía) — la restricción a solo `platform_owner` de las Fases A/B se levantó porque ahora el motor de aprobación es el control de cuatro ojos real, tal como pedía el documento desde el principio.

**Límite de bootstrap: corregido el mismo día (migración `20260827140000`)**. La primera versión de esta fase dejaba a un `platform_owner` solitario sin forma de dar de alta a un segundo aprobador salvo por SQL manual. Se cerró con una excepción estrecha: `isSoleActiveApprover()` (`_shared/approvals.ts`) permite auto-aprobar **únicamente** cuando el decisor es, en ese preciso momento, el ÚNICO usuario con una capacidad que otorgue `approve_critical_action` en todo el sistema — se recalcula en cada decisión, nunca se cachea, así que deja de aplicar automáticamente en cuanto exista un segundo aprobador. Cada vez que se usa queda marcado **para siempre** en `approval_requests.self_approved_bootstrap` (columna que nunca se borra ni reescribe) y se audita con una acción distinta y riesgo N3 (`approval_request.self_approved_bootstrap_<decisión>`), para que nunca se confunda con una decisión normal de cuatro ojos. La UI ("Aprobaciones") muestra una alerta explícita cuando la excepción está activa y etiqueta cada solicitud que se autoaprobó por esta vía.

Verificado sin tocar el `platform_owner` real en ningún momento: (a) con datos de producción reales, se confirmó que agregar un segundo `platform_owner` de prueba bloquea de inmediato la autoaprobación tanto para la cuenta nueva como — por construcción — para cualquiera, y que el propietario real quedó con su rol intacto antes y después; (b) el camino "exactamente un aprobador → permitido" se probó con un cliente Supabase simulado (`tests/features/soleApproverBootstrap.test.mjs`), ya que ejercitarlo en vivo habría requerido manipular el rol de la cuenta real.

**Verificado en producción** con dos usuarios de prueba desechables (solicitante `security_admin` + aprobador `platform_owner`, MFA real vía RFC 6238, sin dispositivo físico): solicitud creada correctamente, autoaprobación bloqueada incluso con `platform_owner`, decisión sin `approve_critical_action` bloqueada, aprobación por otra persona ejecuta y aplica el rol de verdad, una solicitud ya decidida no se puede volver a decidir, el filtro de "solo mis solicitudes" funciona, y el flujo de rechazo no toca el recurso. Limpieza completa sin huérfanos.

## 13. Fase D — Capacidades finas en los módulos existentes (2026-08-27)

Hasta la Fase C, las capacidades financieras/operativas/soporte de la matriz (§5) existían en el código pero no restringían nada: las 53 acciones `admin_*` de `organization-integrations-api`, `payments-onboarding-api`, `support-api` y `provider-status-api` seguían abiertas a cualquier `platform_admin`, sin importar sus roles internos. La Fase D cierra esa brecha.

**Diseño: un solo punto de comprobación por archivo**, no 53 inserciones dispersas dentro de cada rama `if (action === "admin_...")`. Cada Edge Function declara un mapa literal `acción → capacidades[]` (p. ej. `PAYMENTS_ADMIN_ACTION_CAPABILITIES`) y llama **una vez** — justo después del gate grueso `requirePlatformAdmin()` ya existente — al helper compartido `supabase/functions/_shared/internal-auth.ts`:

- `resolveInternalRoleCodes(supabase, userId)` — lee los roles activos (`revoked_at is null`) de `internal_role_assignments`.
- `requireAnyInternalCapability(roleCodes, capabilities[])` — exige AL MENOS UNA de la lista (OR); lanza si ninguna aplica.
- `requireCapabilityForAction(roleCodes, action, mapa)` — busca la acción en el mapa; una acción **ausente** del mapa no añade ninguna restricción (queda solo con el gate grueso) — cada archivo enumera TODAS sus acciones `admin_*` para no dejar huecos por omisión.

El gate grueso (`role === 'platform_admin'`) no se toca en ninguno de los 4 archivos — esto solo añade una restricción por encima.

**Mapas de capacidades por archivo** (grupos reutilizables `CLIENTS_READ`/`CLIENTS_WRITE`/`FINANCE_READ`/`FINANCE_WRITE`, cada uno una lista OR de capacidades — `view_analytics` habilita las lecturas de Clientes/Finanzas sin dar permiso de escritura):

| Archivo | Acciones cubiertas | Ejemplos de capacidad exigida |
|---|---|---|
| `organization-integrations-api` | 21 (Suscripciones, Pruebas, Activaciones, Facturas-periods, Planes, Descuentos) | `admin_delete_organization`→`manage_clients`; `admin_list_subscriptions`→`manage_clients`\|`edit_clients_commercial`\|`view_analytics`; `admin_update_plan`→`manage_finance`\|`manage_plans`\|`manage_discounts` |
| `payments-onboarding-api` | 13 (revisión de pagos, dunning, casos de cobranza) | `admin_approve_payment`/`admin_reject_payment`→`manage_finance`\|`manage_plans`\|`manage_discounts` |
| `support-api` | 12 (workspace, tickets, adjuntos, config de Ayuda) | casi todas aceptan `manage_support` **o** `agent_support` (un agente puede operar tickets sin ser líder) |
| `provider-status-api` | 8 (dashboard, incidentes, sync manual) | `admin_get_dashboard`→`manage_operations`\|`view_analytics`; el resto (mutaciones) exige `manage_operations` puro |

**Frontend**: `AdminPortalPage.tsx` calcula `canSeeCompanies`/`canSeeFinance`/`canSeeSupport`/`canSeeOperations` con `hasInternalCapability()` sobre `AuthContext.internalRoles`, y solo renderiza el trigger/contenido de cada pestaña si aplica — nunca oculta la Fase A completa (Seguridad sigue aparte). Nueva pestaña **"Resumen"** (`OverviewTab.tsx`, tab por defecto) reutiliza `listSubscriptions()`, `listTrials()`, `listApprovalRequests("pending")` y `getProviderStatusDashboard()` — sin BI nueva, solo agregación de datos que ya existían.

**Bug real encontrado y corregido en la verificación en vivo**: el rechazo de `requireAnyInternalCapability` lanzaba un `Error` genérico. `payments-onboarding-api` y `organization-integrations-api` ya sabían convertir eso en 403 (el primero porque su catch-all lee una propiedad `.status` del error — convención ya usada en este repo, ver `requirePlatformAdmin` en ese mismo archivo; el segundo porque el chequeo se envolvió en su propio `try/catch` que devuelve `jsonResponse(..., {status:403})` directamente, ya que su catch-all siempre devuelve 500 sin mirar el error). Pero **`support-api`** mapeaba el status por un `message.startsWith("Solo el equipo interno")` que no coincidía con el nuevo mensaje, y **`provider-status-api`** devolvía 400 fijo para cualquier error — en ambos, un rechazo de capacidad legítimo llegaba al frontend como 400/500 en vez de 403. Corregido en la raíz: el helper compartido ahora lanza `Object.assign(new Error(...), { status: 403 })`, y los dos catch-all que no lo hacían ya se actualizaron para leer esa propiedad antes de caer a su heurística por defecto.

**Verificado en producción** con tres usuarios de prueba desechables (`finance_admin`, `support_agent`, `platform_owner`, sin necesidad de MFA porque estas acciones no pasan por step-up) contra las 4 Edge Functions ya desplegadas — 20/20 verificaciones: cada rol recibe exactamente 403 donde le falta la capacidad y una respuesta normal donde sí la tiene (incluyendo el caso `view_analytics` habilitando una lectura cruzada de dominio), el `platform_owner` de prueba nunca recibe 403 en ninguna de las 4 funciones, y el `platform_owner` real de producción quedó inafectado (no se tocó ni se ejercitó directamente — el diseño garantiza que `ALL_CAPABILITIES` nunca falla ningún `requireAnyInternalCapability`). Limpieza completa sin filas huérfanas (usuarios, `internal_role_assignments`, `user_profiles` — barrido confirmado por SQL).

Test de regresión puro (sin red): `tests/features/internalAuthCapabilityMap.test.mjs`.

**Deliberadamente fuera de esta fase**: el motor de aprobaciones maker/checker (Fase C) no se enganchó a ninguna de estas 53 acciones — solo protege asignar/revocar rol interno. Extenderlo a planes/descuentos/pagos/eliminar organización/view-as es trabajo aparte — ver §15, que cierra la mayor parte de ese hueco.

## 15. Extensión de Fase D — Maker/checker en las 7 acciones financieras/destructivas más críticas (2026-08-28)

El §13 dejó un hueco explícito: la capacidad correcta ya se exigía, pero un solo `finance_admin`/`operations_admin` podía **ejecutar directamente** una acción de alto riesgo — exactamente el problema que motivó este RBAC desde el principio (§1: "un solo admin aprobaba pagos/reembolsos/planes unilateralmente"). Esta extensión engancha el motor de aprobaciones (Fase C, §12) a las 7 acciones de mayor riesgo que ya existían:

| Acción | Archivo | Riesgo | Capacidad para SOLICITAR |
|---|---|---|---|
| `admin_delete_organization` | `organization-integrations-api` | N3 — irreversible, borra el negocio completo | `manage_clients` |
| `admin_update_plan` | `organization-integrations-api` | N2 — afecta a todos los suscriptores en vivo | `manage_finance`\|`manage_plans`\|`manage_discounts` |
| `admin_create_discount` | `organization-integrations-api` | N2 — un código con `value` alto es una pérdida directa | ídem |
| `admin_update_discount` | `organization-integrations-api` | N2 — puede reactivar un código ya deshabilitado | ídem |
| `admin_update_billing_period_payment` | `organization-integrations-api` | N2 — puede marcar "pagado"/"exonerado" sin cobro real | ídem |
| `admin_approve_payment` | `payments-onboarding-api` | N2 — mueve dinero, activa la cuenta del cliente | ídem |
| `admin_reject_payment` | `payments-onboarding-api` | N2 — cierra definitivamente un intento de pago | ídem |

Decidir (aprobar/rechazar) exige `approve_critical_action` (hoy solo `platform_owner`), igual que en Fase C. `admin_request_information` (payments-onboarding-api) se deja **fuera a propósito**: no mueve dinero ni decide nada, solo pide más datos al cliente.

**Diseño — por qué CADA archivo tiene su propio "decidir", no uno centralizado.** Cada Edge Function de Supabase es un runtime Deno **aislado**: `_shared/approvals.ts` define `APPROVAL_EXECUTORS` como un objeto a nivel de módulo, así que `registerApprovalExecutor(...)` llamado dentro de `organization-integrations-api` puebla SOLO la copia en memoria de *esa* función — `internal-admin-api`, desplegada por separado, nunca la ve. Por eso `organization-integrations-api` y `payments-onboarding-api` ganaron su propia acción `admin_decide_approval_request` (en vez de reutilizar `decide_approval_request` de `internal-admin-api`), cada una con sus propios ejecutores registrados en su propio archivo, junto a `serve()`. Lo que SÍ sigue centralizado: crear/confirmar el reto de step-up (`create_step_up_challenge`/`confirm_step_up_challenge`) vive solo en `internal-admin-api`, porque `step_up_challenges` es una tabla compartida y cualquier función puede leerla/consumirla — solo la creación necesita saber leer `aal`/`amr` del JWT. `_shared/step-up.ts` ganó `requireVerifiedStepUp()` (antes vivía duplicada dentro de `internal-admin-api`) para que los 3 archivos consuman la MISMA lógica de verificación en vez de reimplementarla.

**El patrón por acción, idéntico a `assign_internal_role`/`revoke_internal_role` de la Fase C**: el handler de la acción ya NO ejecuta — valida el payload (igual que siempre), exige `stepUpChallengeId` + `reason` (mínimo 4 caracteres), y llama `createApprovalRequest(...)`. El trabajo real (el `UPDATE`/`INSERT`/RPC de purga, más sus efectos en cascada — dunning, reactivación de suscripción, correo) se movió **tal cual** a un `registerApprovalExecutor(...)`, que solo corre dentro de `decideApprovalRequest` tras una aprobación real.

**Dos bugs reales encontrados en la verificación en vivo (no hipotéticos):**

1. **El hash de step-up no coincidía para descuentos con fecha de inicio/fin.** El primer intento calculaba el hash de step-up sobre el payload YA CONVERTIDO a `timestamptz` (`new Date(body.starts_at).toISOString()`) — pero el frontend, al crear el reto, solo puede hashear lo que él mismo puede predecir: el string de fecha plano que el usuario tecleó (`"2026-09-01"`). Verificado en vivo: crear un descuento CON fechas fallaba con "Los datos de la acción cambiaron después de la reautenticación" incluso sin haber cambiado nada — un descuento SIN fechas pasaba, lo que ocultaba el bug hasta probar el caso real. Arreglado congelando el payload en su forma CRUDA (el string tal cual lo manda el frontend) tanto para el hash de step-up como para `approval_requests.payload`, y moviendo la conversión a ISO **dentro del ejecutor**, justo antes de escribir — nunca antes. Mismo patrón en `create_discount` y `update_discount`.
2. **`purge_organization_data` no podía borrar una organización con cualquier fila de auditoría propia.** `audit_events` (Fase A, migración `20260826120000`) referencia `organizations(id)` sin `on delete set null` — la misma clase de landmine que `docs/operacion/BORRADO_DE_NEGOCIO.md` ya documentó para otras 10 tablas el 2026-08-12. Como `admin_delete_organization` ahora registra su propia auditoría (`organization.delete_requested`/`organization.deleted`) con `organizationId` poblado, la solicitud de aprobación de un borrado se auto-bloqueaba: aprobar la eliminación de una organización rompía con `violates foreign key constraint audit_events_organization_id_fkey`. Corregido en `20260828120000_audit_events_organization_fk_set_null.sql` (`on delete set null`, igual que `trial_lifecycle_events`) y añadido a `tests/features/organizationPurgeCoverage.test.mjs` (`SET_NULL_TENANT_TABLES` + `DELIBERATELY_PRESERVED`, con el motivo) para que no vuelva a pasar desapercibido con la próxima tabla de auditoría nueva.

**Verificado en producción** con 3 usuarios de prueba desechables (`finance_admin`, `operations_admin`, `platform_owner`, MFA real vía RFC 6238) y datos fixture 100% desechables (una organización, un plan, un período de facturación y un `payment_intent`, todos con nombres/códigos `qa-fase-d-ext-*`) — **30/30 verificaciones**, incluyendo las 7 acciones de punta a punta: la solicitud NO ejecuta nada mientras está pendiente, el propio solicitante no puede autoaprobarse, quien no tiene la capacidad correcta recibe 403 antes de poder solicitar, otra persona con `approve_critical_action` aprueba y el cambio se aplica de verdad (confirmado leyendo la fila directamente en la base, no solo la respuesta HTTP), un descuento con fechas se crea con los `timestamptz` correctos, y `admin_delete_organization` de verdad purga la organización (incluida su fila de `organization_billing_periods`, en cascada) solo tras la aprobación de otra persona. Para `admin_approve_payment`/`admin_reject_payment` se verificó el candado completo (403 sin capacidad, solicitud pendiente, el `payment_intent` no cambia hasta decidir) y luego se **rechazó** la aprobación en vez de aprobarla, para no ejercitar el envío real de un correo transaccional a una dirección de prueba — la lógica de negocio que ejecuta la aprobación (`reviewPayment`) es código preexistente sin cambios, solo se cambió CÓMO se invoca. Limpieza completa sin filas huérfanas (organización, plan, descuento, período, solicitudes de aprobación, usuarios) — confirmado con un barrido SQL después de la corrida.

## 16. Cierre de Fase D — `admin_create_plan` y el candado ligero de view-as (2026-08-28)

El §15 dejó dos puntos fuera a propósito. Ambos se cerraron el mismo día:

**`admin_create_plan` se sumó al maker/checker**, con el mismo patrón que las otras 6 acciones (request → `create_plan` executor registrado junto a `serve()`). El único detalle propio: `display_order` (la posición del plan en el catálogo público) se calcula **dentro del ejecutor**, no al solicitar — si se calculara al solicitar, una solicitud que tarda en aprobarse podría ejecutar con un `display_order` ya desactualizado si otro plan cambió de orden mientras tanto. El riesgo de esta acción sigue siendo bajo (crear un plan no afecta a nadie todavía) — se gateó por **consistencia** con el resto del catálogo de Planes/Descuentos, no porque el riesgo lo exigiera.

**"Entrar como administrador" (view-as) ganó el candado ligero** anunciado en el §15: nunca pasa por maker/checker (seguiría siendo self-service, como debe ser para un flujo de soporte/onboarding usado muchas veces al día), pero ahora exige un **step-up de un solo uso** (2FA fresco) inmediatamente antes de armar el contexto de view-as, y registra el acceso en `audit_events` (`organization.viewed_as_admin`, riesgo N1) con la organización exacta que se va a ver. Mecanismo:

- Nueva acción `log_view_as_access` en `internal-admin-api` — verifica el reto de step-up (`requireVerifiedStepUp`, atado a `actionType: "view_as_organization"` + el `organizationId` exacto) y solo entonces escribe el evento de auditoría.
- `AdminOrgDashboardView.tsx` (el componente que resuelve el negocio y arma `adminViewContext.ts`) ya **no arma nada automáticamente al montar**: primero resuelve el estado de Chatwoot del negocio (como antes), pero antes de llamar `setAdminViewTarget(...)` muestra un `StepUpDialog` — solo si `log_view_as_access` responde `ok:true` se arma el contexto y se redirige a `/`. Si la llamada falla (reto vencido, ya usado, etc.), el view-as nunca se arma.
- **Una sola petición y sin pasar por el portal (2026-12-27, pedido del dueño):** antes, al confirmar el código, la ventana 2FA se cerraba y ese cierre contaba como «Cancelar» (`navigate("/admin")`), así que el portal se veía 2-3 s mientras se registraba el acceso. Ahora solo un cierre sin verificar vuelve al portal (`leaveOnDialogClose`, `src/features/admin/model/viewAsEntry.ts`) y la pantalla queda en «Abriendo {negocio}…». `StepUpDialog` con `deferConfirmation` no llama a `confirm_step_up_challenge`: `log_view_as_access` recibe `confirmStepUp: true` y confirma el reto con las mismas comprobaciones (`aal2`, `amr` reciente) **antes** de `requireVerifiedStepUp`, que lo exige y lo consume como siempre. La app del negocio se descarga mientras se escribe el código (`preloadCustomerApp`). Las demás ventanas 2FA no cambian.
- El campo `resourceId` del step-up es el `organizationId` exacto, así que un código 2FA obtenido para ver el negocio A no sirve para armar el contexto del negocio B — cada apertura de "Entrar como administrador" exige su propio código, sin importar cuán reciente sea el anterior.

**Verificado en producción** (10/10 verificaciones, usuarios y organización 100% desechables): `admin_create_plan` crea una solicitud pendiente que el propio solicitante no puede autoaprobar y que otra persona sí ejecuta de verdad (plan creado con `display_order` calculado correctamente); `log_view_as_access` rechaza sin `stepUpChallengeId`, acepta con un step-up real, deja la fila exacta en `audit_events`, y **el mismo reto no se puede reusar** para un segundo intento (de un solo uso, igual que cualquier otro step-up del sistema).

Con esto, **la Fase D queda completa** — no queda ninguna acción administrativa de este alcance sin su capacidad correspondiente, y ninguna de las 8 acciones financieras/destructivas identificadas ejecuta ya de forma unilateral.

## 18. Fase F — Break-glass (2026-08-28)

Acceso de emergencia autoservicio a **una** capacidad puntual, **sin aprobación previa** (esa es la naturaleza de "romper el vidrio" — si hiciera falta que alguien más aprobara primero, no sería una vía de emergencia distinta de pedir un rol normal), pero con guardas fuertes en tres capas:

1. **Nunca para las capacidades que controlan el propio sistema.** `manage_internal_staff`, `approve_critical_action` y `view_audit_log` están excluidas en DOS lugares independientes: el CHECK de `public.break_glass_grants` (`20260828130000_break_glass_grants.sql`) y `BREAK_GLASS_ELIGIBLE_CAPABILITIES` en el código — verificado en vivo que un intento directo contra la base (saltándose la aplicación por completo) también lo rechaza. Sin esta exclusión, cualquier cuenta comprometida podría autoconcederse control total sin que nadie lo aprobara nunca.
2. **Máximo 30 minutos**, aplicado con un CHECK de base de datos (`expires_at <= started_at + interval '30 minutes'`) — no solo en el código, para que ni un bug ni una llamada directa a la tabla puedan conceder más tiempo. Verificado en vivo: pedir `durationMinutes: 999` queda topado a exactamente 30.
3. **Notificación inmediata + revisión posterior obligatoria.** Al conceder, se envía un correo (best-effort, nunca bloquea la concesión si el correo falla) a todos los titulares activos de `platform_owner`/`security_admin`/`auditor`, y la fila queda con `reviewed_at = null` hasta que alguien con `view_audit_log` la marque revisada — no hay ningún mecanismo que la dé por revisada sola.

**Mecanismo de autorización — por qué `resolveInternalRoleCodes` ya no basta.** Antes de esta fase, la autorización de las 5 Edge Functions gateadas (Fase D) se resolvía enteramente a partir de `internal_role_assignments`. Un break-glass otorga una capacidad SIN pasar por un rol, así que nace `resolveEffectiveCapabilities(supabase, userId)` en `_shared/internal-auth.ts` — devuelve la unión de "capacidades de los roles activos" + "capacidades de cualquier break-glass activo (`expires_at > now()`, `revoked_at is null`)". `requireAnyInternalCapability`/`requireCapabilityForAction` cambiaron de firma: ya no reciben `roleCodes: InternalRoleCode[]`, reciben `effectiveCapabilities: InternalCapability[]` — las 5 Edge Functions gateadas (`organization-integrations-api`, `payments-onboarding-api`, `provider-status-api`, `support-api`, e implícitamente `internal-admin-api`, que nunca gatea ninguna de las 3 capacidades excluidas de break-glass y por eso no necesitó cambiar) se actualizaron para llamar `resolveEffectiveCapabilities` en vez de `resolveInternalRoleCodes` justo antes del chequeo de capacidad.

**Backend** (`internal-admin-api`, todas nuevas): `request_break_glass_access` (autoservicio, cualquier `platform_admin`, exige step-up atado a la capacidad pedida), `list_my_break_glass_grants` (historial propio), `list_break_glass_grants` (todas, exige `view_audit_log`), `revoke_break_glass_grant` (anticipada, exige `manage_internal_staff`), `review_break_glass_grant` (exige `view_audit_log`, notas mínimo 4 caracteres, solo una vez por concesión).

**Frontend**: Seguridad → "Acceso de emergencia" (`BreakGlassPanel.tsx`) — visible para cualquier `platform_admin` (autoservicio), con una sección adicional de revisión de TODAS las concesiones solo para quien tenga `view_audit_log`. El selector de capacidad solo ofrece las 11 elegibles (`BREAK_GLASS_ELIGIBLE_CAPABILITIES`, espejo del backend).

**Verificado en producción** (17/17 verificaciones, usuarios 100% desechables): pedir una capacidad prohibida se rechaza en la aplicación Y en el CHECK de la base; un motivo corto se rechaza; la capacidad NO existe antes de conceder (403 real en `admin_list_payments`) y SÍ existe apenas se concede (200, sin cambiar nada más del usuario); la concesión queda auditada con riesgo N3; revocar anticipadamente quita la capacidad de inmediato (403 otra vez); revisar dos veces la misma concesión falla la segunda vez; listar TODAS las concesiones exige `view_audit_log` de verdad. Limpieza completa sin filas huérfanas.

## 19. Fase F — Política de sesión (2026-08-28)

Dos controles independientes, cada uno resolviendo una amenaza distinta:

**Duración máxima: 8 horas, sin importar la actividad.** Implementado como un barrido de `pg_cron` (`enforce-admin-session-max-duration`, cada 15 min) que borra de `auth.sessions` toda sesión de un `platform_admin` con `created_at` de más de 8 horas — el mismo mecanismo que ya usa `revoke_my_session` (Fase B) para revocar una sesión de verdad, forzando un re-login real. **Deliberadamente NO se implementó como un chequeo del `iat` del JWT en cada request**: Supabase renueva el access token silenciosamente cada ~1 hora vía el refresh token, y esa renovación emite un JWT nuevo con un `iat` nuevo — comprobar "¿`iat` tiene más de 8h?" en cada llamada nunca se cumpliría mientras el navegador siguiera abierto y usándose, porque `iat` se resetea solo en cada refresh. `auth.sessions.created_at`, en cambio, es la fecha real de inicio de sesión y no cambia con los refrescos (solo `updated_at` lo hace) — es la única fuente confiable de "cuánto lleva esta sesión viva de verdad". Alcance deliberado: solo `platform_admin` — un cliente del dashboard nunca debería tener que volver a iniciar sesión cada 8 horas por una política pensada para el personal interno de Simplia.

**Inactividad: 30 minutos, medida en el navegador.** `useAdminIdleTimeout()` (montado dentro de `MfaGate.tsx`, así que solo corre una vez pasado el 2FA obligatorio de `/admin`) escucha `mousemove`/`mousedown`/`keydown`/`scroll`/`touchstart` y cierra la sesión (`signOut()`) a los 30 minutos sin ninguno. Esto **tiene** que vivir en el frontend: "actividad del usuario" es información que solo el navegador tiene, el servidor no ve nada entre un request y el siguiente. Complementa (no reemplaza) la duración máxima del servidor — cierra el caso de una pestaña abierta y olvidada, que la política de 8h por sí sola tardaría hasta 8 horas en cortar.

**Verificado en producción**: `enforce_admin_session_max_duration` corre sin error y devuelve un conteo numérico de sesiones revocadas (0 en la corrida de verificación, como se espera sin sesiones de prueba de más de 8h reales). El comportamiento de inactividad del frontend (cerrar sesión a los 30 min exactos de inactividad real) no se verificó con una espera de 30 minutos en vivo — se revisó el código y se confirmó que solo se monta dentro del gate ya autenticado y que limpia correctamente sus listeners al desmontar.

## 20. QA de los 11 roles internos (2026-08-28)

De los 11 roles, los 9 no relacionados con Marketing se verificaron el 2026-08-28 contra las 4 Edge Functions ya gateadas por Fase D; `marketing_admin`/`marketing_operator` no tenían ninguna acción real que probar en ese momento (Fase E no existía todavía) y se cerraron el mismo día por separado, ya con `marketing-api` desplegada — ver §22. Estado final:

| Rol | Verificado contra una acción real | Cómo |
|---|---|---|
| `platform_owner` | Sí | Aprobador en todas las verificaciones de maker/checker de §12/§15/§16; nunca recibe 403 en ninguna de las 4 funciones gateadas. |
| `finance_admin` | Sí | §15/§16 — solicita y (como aprobador de prueba) ejecuta las 7 acciones financieras/destructivas. |
| `operations_admin` | Sí | §15/§16 — `admin_delete_organization` (`manage_clients`), rechazado en `admin_update_billing_period_payment` (`FINANCE_WRITE`). |
| `support_agent` | Sí | Fase D + §15 — `admin_get_support_workspace`/`admin_reject_payment` (gate), rechazado en acciones de Finanzas/Clientes. |
| `security_admin` | Sí (2026-08-28) | `list_internal_staff` (`manage_internal_staff`) y `list_audit_events` (`view_audit_log`) OK; `admin_list_payments` (`FINANCE_READ`) 403. |
| `technical_admin` | Sí (2026-08-28) | `admin_get_dashboard` (`manage_operations`) OK; `admin_list_subscriptions` OK vía `view_analytics` (cruza a Clientes); `list_internal_staff` 403. |
| `support_lead` | Sí (2026-08-28) | `admin_get_support_workspace` (`manage_support`) OK; `admin_list_payments` OK vía `view_analytics` (cruza a Finanzas, solo lectura); `admin_approve_payment` (`FINANCE_WRITE`) 403. |
| `sales_onboarding_admin` | Sí (2026-08-28) | `admin_list_subscriptions` OK vía `edit_clients_commercial` (cruza a Clientes, solo lectura); `admin_delete_organization` (`manage_clients` puro) 403; `admin_list_payments` 403. |
| `auditor` | Sí (2026-08-28) | `list_audit_events` (`view_audit_log`) OK; `admin_list_payments`/`admin_get_dashboard` OK vía `view_analytics` (lectura transversal real); `admin_manual_sync`/`list_internal_staff`/`decide_approval_request` (las 3 son escritura o control del sistema) 403 en los tres. |
| `marketing_admin` | Sí (2026-08-28, §22) | `create_sender_domain`/`update_sender_domain` (`manage_marketing`) OK; fuerza una campaña a `is_mass` y la decide vía otra persona con `approve_marketing_campaign` (no puede autoaprobarse la suya). |
| `marketing_operator` | Sí (2026-08-28, §22) | `create_contact`/`create_segment`/`create_template`/`create_campaign`/`send_test`/`request_campaign_send` (no masiva) OK vía `operate_marketing`; `create_sender_domain`/`update_sender_domain` (`manage_marketing`) y `admin_decide_approval_request` (`approve_marketing_campaign`) 403 en los tres casos. |

**Hallazgo confirmado, no un bug**: `view_analytics` (que tienen `technical_admin`, `support_lead`, `sales_onboarding_admin` — vía `edit_clients_commercial` en este último — y `auditor`) habilita lectura **cruzada de dominio** en cualquier acción cuyo mapa de capacidades la incluya en el lado de lectura (`CLIENTS_READ`/`FINANCE_READ`/`admin_get_dashboard`) — es today el diseño intencional de la Fase D (§13: "separa lectura, más permisiva, de escritura"), no una fuga: en los 3 casos probados, la escritura equivalente (`FINANCE_WRITE`, `admin_manual_sync`, `admin_delete_organization`) siguió rechazada.

**24/24 verificaciones en producción** (2026-08-28) con 5 usuarios de prueba desechables, uno por cada rol que faltaba probar. `get_my_internal_roles()` devolvió exactamente el rol asignado en los 5 casos. Limpieza completa sin filas huérfanas.

Con esto, **la Fase F queda completa**.

## 21. Fase E — Módulo de Marketing (2026-08-28)

Plataforma de marketing por correo de **Simplia** hacia sus propios prospectos/clientes (`PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md` §13) — el último punto pendiente de las 6 fases originales. Documentado en su propio manual dedicado, **`docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md`**, con el mismo nivel de detalle que este documento (arquitectura, esquema, reglas duras de supresión/audiencia, motor de aprobación para campañas masivas, webhook de Resend con firma Svix, frontend, y la verificación completa: 34/34 en el backend + recorrido con Playwright real en el frontend). Este documento solo deja el resumen ejecutivo:

- **`marketing_admin`** (`manage_marketing` + `approve_marketing_campaign` + `view_analytics`) y **`marketing_operator`** (`operate_marketing`) — las capacidades ya existían en la matriz desde la Fase A (§5) sin ninguna acción real que las usara; ahora sí la tienen.
- Reutiliza el motor de aprobaciones de la Fase C tal cual (sin cambios al motor genérico) para bloquear el envío de una campaña MASIVA (≥5.000 destinatarios o ≥50% de la base, configurable) hasta que otra persona con `approve_marketing_campaign` la apruebe.
- 13 tablas nuevas en `public` con prefijo `mkt_` (nunca un schema `mkt` separado — la misma lección de exposición de PostgREST que ya dejó escrita la Fase A en §2).
- El manual de Marketing verifica el motor (suppression, aprobación de campaña masiva, webhook) de punta a punta, pero no por rol interno — ese cierre específico (`marketing_admin` vs. `marketing_operator` contra `marketing-api`) se hizo aparte, el mismo día, y está en el §22.

## 22. Cierre real de `marketing_admin`/`marketing_operator` contra `marketing-api` (2026-08-28)

El §20 quedó con una nota abierta ("sin acción real que probar hasta la Fase E") y la primera redacción del §21 dio ese cierre por hecho sin verificación propia por rol — el 34/34 del manual de Marketing prueba el motor (suppression, umbral de masiva, webhook, unsubscribe), no la matriz de capacidades por rol interno. Se cerró con un script desechable dedicado (mismo patrón de usuarios/MFA/limpieza que el resto de este documento), 20/20 verificaciones en producción:

**`marketing_operator` (`operate_marketing`)** — permitido: `create_contact`, `create_segment`, `create_template`, `create_campaign`, `send_test` (entrega real) y `request_campaign_send` no masiva (envío real, `sentNow: true`). Rechazado con 403: `create_sender_domain`, `update_sender_domain` (ambas `manage_marketing`-only) y `admin_decide_approval_request` — esta última incluso contra un `approvalRequestId` inexistente, porque `requireCapabilityForAction` corta antes de que el handler llegue a buscar la solicitud.

**`marketing_admin` (`manage_marketing` + `approve_marketing_campaign` + `view_analytics`)** — crea el remitente (`manage_marketing`), fuerza una campaña a `is_mass` bajando temporalmente `mkt_marketing_settings.mass_campaign_threshold` a `{minRecipients:1, minPercentOfBase:100}` (restaurado a `{5000, 50}` al finalizar), no puede autoaprobar su propia solicitud (`"No puedes aprobar ni rechazar tu propia solicitud"`, la misma regla de cuatro ojos de la Fase C), y una segunda persona con `approve_marketing_campaign` (aquí un `platform_owner` de prueba, que la tiene por estar en `ALL_CAPABILITIES`) aprueba y dispara el envío real — la campaña queda `status='sent'` con `sent_at` poblado.

**Detalle metodológico que vale la pena registrar**: en el momento de la corrida, `mkt_contacts` tenía 0 filas activas en producción — con el umbral por defecto (`minPercentOfBase: 50`), el único contacto de prueba habría sido el 100% de la base y habría activado el camino masivo incluso en la prueba que buscaba probar el camino NO masivo. Se resolvió subiendo `minPercentOfBase` a un valor imposible (1000%) durante esa parte y bajándolo a 100% solo para la parte que necesitaba forzar `is_mass=true` — nunca se dejó al azar de cuántos contactos reales hubiera en la base en ese momento.

Limpieza completa sin residuos: 0 contactos/remitentes/campañas/segmentos/plantillas de prueba, umbral restaurado a `{5000, 50}`, 0 usuarios/asignaciones de rol huérfanos — confirmado con SQL directo después de la corrida, no solo por el log del script.

Con esto, **los 11 roles internos quedan verificados conductualmente contra al menos una acción real** — la tabla de §20 refleja el estado final.

## 23. Qué falta

**Nada.** Las 6 fases del plan original (`PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md`) están completas, desplegadas en producción y verificadas en vivo. Cualquier trabajo futuro sobre este RBAC (nuevas capacidades, nuevos roles, ajustes de umbrales, campañas de Marketing más sofisticadas) es una decisión de producto nueva, no una fase pendiente de este plan.

## 24. Textos legales: `manage_legal_documents` (2026-12-23)

La pestaña **Legal** de `/admin` (decisión del dueño, 2026-12-23) edita los cuatro textos que aceptan los clientes y
publica una versión nueva al instante. Manual: `docs/legal/README.md` §«Editar desde /admin → Legal».

- **Capacidad:** `manage_legal_documents`, solo en `platform_owner` (vía `ALL_CAPABILITIES`); ningún otro rol la
  trae. Se puede pedir por break-glass («Editar los textos legales»).
- **Acciones** (`organization-integrations-api`, mapa `ORG_INTEGRATIONS_ACTION_CAPABILITIES`):
  `admin_list_terms_documents`, `admin_get_terms_document`, `admin_publish_terms_document` y
  `admin_sync_terms_document` («Copiar a / Traer de» el otro entorno), las cuatro con `manage_legal_documents`.
- **Publicar exige step-up** `publish_terms_document` (recurso `terms_document`, id = `code`), atado al payload
  `{ code, baseDocumentId, version, title, contentMd }`: un código de 2FA no sirve para publicar otro texto. Sin
  doble aprobación: el dueño pidió que fuera instantáneo. Queda en `audit_events` como `terms_document.published`.
- **Publicar copia el texto al otro entorno** (pruebas ↔ producción, decisión del dueño 2026-12-23) por la función
  `legal-terms-sync`, firmada con `LEGAL_SYNC_SECRET` y sin `verify_jwt`; allá queda como `terms_document.synced`, sin
  actor. Igualar a mano exige el step-up `sync_terms_document`, atado a `{ code, direction, version, contentHash }`, y
  queda como `terms_document.sync_requested` (`docs/legal/README.md`, «Pruebas y producción, siempre iguales»).
- **El navegador ya no escribe `terms_documents`** (migración `20261223140000`): se quitó la política
  `terms_documents_admin_all` y los permisos de escritura de `anon`/`authenticated`. La única escritura es
  `public.admin_publish_terms_document`, que solo ejecuta `service_role`.
- Guarda: `tests/features/termsEditor.test.mjs` y `tests/features/legalTermsSync.test.mjs`.
