# RBAC interno del portal /admin — SimpliaLeads

**Versión:** 1.1 (Fase B)
**Fecha:** 2026-08-27
**Estado:** Fases A y B (fundaciones + 2FA/step-up/sesiones) desplegadas. Fases C-F pendientes.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-26 | Fase A: catálogo de 11 roles internos, `internal_role_assignments`, `audit_events`, Edge Function `internal-admin-api`, pestaña "Seguridad" en `/admin`. |
| 1.1 | 2026-08-27 | Fase B: 2FA nativo de Supabase obligatorio (`MfaGate`), step-up antes de asignar/revocar rol (`StepUpDialog`, `step_up_challenges`), panel "Mis sesiones". Encontrado y corregido en el camino: el bootstrap de `platform_admin` vía Auth Admin API estaba roto en producción para cuentas nuevas — ver §11. |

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

## 6. Asignar/revocar rol: restringido a `platform_owner` (temporalmente)

El documento original permite que `security_admin` también "gestione roles y permisos". Esta implementación es **más estricta**: solo `platform_owner` puede asignar o revocar un rol interno, vía `internal-admin-api` (`assign_internal_role`/`revoke_internal_role`).

Razón: el catálogo de acciones críticas del documento (§11) exige doble aprobación de `platform_owner` para "asignar rol administrativo" — ese motor de aprobaciones maker/checker no existe todavía (es la **Fase C**). Permitir que `security_admin` asigne roles unilateralmente hasta entonces dejaría un hueco de cuatro-ojos justo en el control de acceso más sensible del sistema. Esta restricción se amplía a la regla completa del documento en cuanto la Fase C esté desplegada.

Protecciones adicionales en el código (`internal-admin-api/index.ts`):
- Nadie puede desactivarse a sí mismo (`deactivateInternalStaff`).
- Nadie puede revocarse a sí mismo el rol `platform_owner` (evita auto-bloqueo).
- Solo se puede asignar un rol a un usuario que ya sea `platform_admin` (el gate grueso es requisito previo).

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

**Step-up (reautenticación reforzada) antes de acciones sensibles**, doc §8.2/§9. Tabla `public.step_up_challenges` (vence en 5 min, de un solo uso), atada a `action_type`/`resource_type`/`resource_id`/`payload_hash`. Flujo (`src/shared/ui/security/StepUpDialog.tsx`):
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

## 12. Qué falta (fases siguientes)

- **Fase C**: motor de aprobaciones maker/checker; ahí se amplía la asignación de roles a la regla completa del documento (`security_admin` también podrá, bajo aprobación de `platform_owner`), y se engancha el step-up + aprobación al resto del catálogo de acciones críticas.
- **Fase D**: las capacidades finas (`manage_finance`, `manage_clients`, `manage_operations`, `manage_support`, …) se enganchan de verdad a cada pestaña/acción existente — hoy siguen abiertas a cualquier `platform_admin`, sin cambios de comportamiento.
- **Fase E**: módulo de Marketing (nuevo).
- **Fase F**: break-glass, políticas de sesión (cierre por inactividad, duración máxima), QA de los 11 roles, cierre de documentación.

Plan completo de las 6 fases: ver el plan de esta conversación (`PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md` es el documento de especificación original; este archivo documenta lo efectivamente construido).
