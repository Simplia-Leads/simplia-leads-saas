# Incidente: una asesora reinvitada veía «Pago inicial pendiente» (Metrovalores, 2026-12-28)

**Estado:** en producción desde el 2026-12-28, como arreglo urgente por decisión del dueño (PR #166): migración `20261228130000_acceso_de_miembros_reinvitados.sql` aplicada, `invite-organization-member` desplegada (versión 65, `verify_jwt` sin cambios) y la app publicada. Comprobado solo leyendo: las tres funciones existen y la invitación atascada sigue pendiente con su grupo libre, así que la asesora queda activa sola en cuanto vuelva a entrar. En pruebas desde el 2026-12-29, al integrar `main` en `staging`.

**Arreglo posterior (2026-12-29, revisión de Codex del PR #169):** quitar el acceso revoca las invitaciones pendientes de esa persona (§5 bis, migración `20261228145000_quitar_acceso_revoca_invitaciones.sql`). En producción desde el 2026-12-29 (PR #170, solo la migración). Comprobado solo leyendo: la invitación de la asesora sigue pendiente y vigente.

## 1. Qué vio el negocio

Una asesora de Metrovalores entró a la app por primera vez y le salió «Pago inicial pendiente», con «Ir a checkout» y «Cerrar sesión». El negocio estaba pagado: su suscripción estaba en `past_due`, con el pago inicial aprobado, y eso permite el acceso.

## 2. Qué pasó (comprobado en producción, solo leyendo)

Todo el 16 de diciembre, hora de Ecuador:

1. **15:56:** se la invita a un grupo nuevo. Se crea su usuario y su membresía, activa.
2. **15:57:** se intenta dos veces «Actualizar contacto» con el mismo correo, para que dijera su nombre. La app lo rechaza: «Ese es el correo de la persona actual».
3. **15:58:** se le quita el acceso (membresía `disabled`) y se la invita otra vez, con su nombre y al mismo grupo.

**Por qué la segunda invitación no podía funcionar.** El usuario ya existía:

- `inviteUserByEmail` solo da de alta cuentas nuevas. A una que ya existe y no confirmó le reenvía el correo, y nada más.
- El alta de verdad la hace `handle_new_user()`, un disparador que solo corre al **crear** un usuario.
- Así, la membresía siguió `disabled` y la invitación quedó `pending` para siempre. «Invitar» respondió «enviada» igual.

**El 28 de diciembre, a las 12:19**, ella creó su contraseña con el enlace y entró.

## 3. Por qué la pantalla decía «Pago inicial pendiente»

1. `get_my_access_state()` lanzaba «No perteneces a esta organización», porque `is_organization_member()` exige una membresía activa.
2. `has_approved_initial_payment()` daba `false` por la misma razón.
3. Sin estado de acceso, `ProtectedRoute` caía en su última rama, `PaymentRequired`: la pantalla de las altas anteriores a julio de 2026, que mandaba a `/checkout`.

**Nada de eso hablaba de pagos de verdad.** La app adivinaba un pago pendiente cada vez que no lograba leer el acceso, y se lo mostraba a cualquier rol, aunque esa persona no pudiera pagar.

## 4. Alcance en producción

- **Invitaciones atascadas así:** una sola, la de esta asesora.
- **Personas sin membresía activa en su negocio actual:** dos. Esta asesora, y una persona desactivada en Test 3 Leads SaaS, que también habría visto «Pago inicial pendiente».
- **Personas que no son administradores y no tienen negocio:** ninguna.

## 5. Corrección

**Base de datos** (migración `20261228130000`):

- **`public.accept_member_invitation(negocio, persona, quien_actua)`:** interna, solo `service_role`. Acepta la invitación pendiente de una cuenta que ya existe, con las reglas del alta:
  - el correo de la cuenta;
  - la membresía desactivada o inexistente;
  - el grupo libre («una persona activa por grupo»).

  **Qué hace:**
  - activa la membresía con el rol y el grupo de la invitación;
  - pone el nombre de la invitación (la historia de identidad lo registra);
  - deja una sola invitación `accepted`, porque la tabla admite una fila por negocio, correo y estado;
  - lo anota en Actividad.
- **`public.claim_my_pending_invitation()`:** la llama `get_my_access_state()` al entrar. Acepta solo la invitación del negocio actual de la persona, y solo con su correo ya confirmado. Nunca toca otro negocio.
- **`public.get_my_access_state()`:** copiada de su versión anterior (`20260808120000`), con dos cambios:
  - primero intenta aceptar. Cuando acepta, la respuesta trae `invitationAccepted` y `acceptedRole`, y la app vuelve a leer el acceso una vez: lo demás lo leyó en paralelo, antes de que existiera la membresía;
  - si la persona no está activa, devuelve `status: 'no_access'` (`reason`: `member_disabled` o `not_member`) en vez de lanzar un error. El nombre del negocio solo va a quien fue parte de él, porque `current_organization_id` lo puede escribir la propia persona.

**`invite-organization-member`:**

- **«Invitar» busca primero la cuenta** (`findExistingAccount`):

  | Si la persona… | Qué pasa |
  |---|---|
  | ya está activa en el equipo | 409, «Esa persona ya es parte de tu equipo» |
  | tuvo acceso a este negocio | se le devuelve con `accept_member_invitation`. Si nunca creó su contraseña, el enlace vuelve a salir; si ya la tenía, entra con la suya |
  | es de otro negocio | 409, «Ese correo ya tiene una cuenta de SimpliaLeads que no es de tu negocio» |
- **«Actualizar contacto»:**
  - rechaza un correo con cuenta antes de enviar nada;
  - con el correo de la persona actual, remite a «Cambiar nombre».

**App: pantallas de bloqueo según quién entra.** Regla pura `resolveBlockScreen` en `src/domain/auth/accessBlock.ts`.

- **Quién paga:** el propietario, el administrador del negocio y Simplia entrando como administrador. Ven cómo pagar (`SubscriptionSuspended`, `TrialPaymentRequired`).
- **Todos los demás** (asesor, marketing, administrador de proyecto, solo lectura) ven `TeamAccessBlocked`: un mensaje simple, sin botón de pago ni checkout. Por ejemplo: «Metrovalores tiene un pago pendiente. Para seguir usando SimpliaLeads, el propietario o un administrador debe pagarlo en Ajustes → Facturación. Cuando se confirme el pago, vuelves a entrar normal».
- **Quien perdió su acceso** ve «Tu acceso a {negocio} está desactivado», sea cual sea su rol.
- **Si no se pudo leer el acceso**, se dice eso («No pudimos comprobar tu acceso», con «Reintentar»).
- **`PaymentRequired` se borró.** Desde julio de 2026, toda alta tiene prueba o suscripción.
- La pantalla de suspensión de quien paga dice ahora que el asistente no responde y que el equipo no puede entrar hasta que se confirme el pago.

## 5 bis. Quitar el acceso revoca sus invitaciones pendientes (2026-12-29)

**El hueco** (lo encontró Codex al revisar el PR #169): aceptar al entrar una invitación pendiente supone que esa invitación es una decisión vigente del negocio. Pero quitar el acceso (`remove_member` en Equipo, o «Actualizar contacto», que desactiva a la persona anterior) solo desactivaba la membresía. Una invitación pendiente de antes seguía viva: por ejemplo, una duplicada histórica, que Equipo ni siquiera muestra. Al volver a entrar, la persona recuperaba sola el acceso que un administrador le acababa de quitar.

**La corrección** (migración `20261228145000`): el disparador `organization_members_revoke_invitations_on_disable` llama a `public.revoke_invitations_on_member_disable()` cuando una membresía pasa a `disabled`, y revoca en ese momento las invitaciones pendientes de esa persona en ese negocio.

- Así, toda invitación pendiente de alguien sin acceso es **posterior** a que se lo quitaran: la creó un administrador al volver a invitarla. Volver a invitar sigue funcionando igual.
- Vive en la tabla, así que vale para todo camino que desactive, de hoy o futuro. `invite-organization-member` no cambió.
- La tabla admite una fila por negocio, correo y estado. Si ya había una revocada con ese correo, la pendiente se borra y la revocada guarda la referencia (`revoked_on_member_disable_invitation_id`), igual que al aceptar.
- **Las invitaciones de antes de la migración no se tocan.** Comparar fechas no sirve: reinvitar tocaba la membresía un instante después de crear la invitación. Así está la única pendiente de producción, la reinvitación legítima de esta asesora, y una limpieza por fecha la habría revocado. Comprobado el 2026-12-29, solo leyendo: en producción ninguna otra invitación pendiente es de alguien sin acceso, y en pruebas no hay ninguna.

## 6. Para que entre sin esperar la publicación

Lo hace el dueño o un administrador de Metrovalores, en Ajustes → Equipo, en este orden:

1. **«Invitaciones pendientes»:** revocar la de la asesora. Si no, el grupo «espera» a esa invitación y no deja devolverle el acceso.
2. **«Sin acceso»:** «Devolver acceso».
3. **«Cambiar nombre»:** su nombre.

Si no se hace, publicada la migración entra sola la próxima vez que abra la app.

## 7. Lo que se descartó

- **Hacer que `handle_new_user()` corra también al actualizar `auth.users`.** Corre con cada inicio de sesión y cada cambio de Auth. Es el alta de todo registro, y un error ahí rompe el inicio de sesión de todos.
- **Que «Reenviar invitación» o una nueva invitación arreglaran el caso.** Las dos llaman a `inviteUserByEmail`, que con una cuenta existente solo manda el correo.
- **Aceptar al entrar cualquier invitación pendiente de cualquier negocio.** Movería a una persona de negocio sin que su administrador lo decida. Solo se acepta la del negocio actual.
- **Seguir mostrando una pantalla de pago cuando no se puede leer el acceso.** Un error de lectura no es un pago pendiente, y quien no paga no tiene nada que hacer en el checkout.
- **Revocar por fecha las invitaciones pendientes de personas sin acceso** (invitación anterior a la desactivación). La reinvitación de esta asesora quedó 0,4 s antes de que «Invitar» tocara su membresía: una limpieza así la habría revocado (§5 bis).

## 8. Guardas

- **`tests/features/memberReinviteAccess.test.mjs`** (PGlite):
  - la función vieja reproduce el error;
  - con la migración, la persona entra y queda una sola invitación aceptada;
  - otro negocio, otro correo, una invitación vencida, el grupo ocupado y el correo sin confirmar no aceptan nada;
  - la reinvitación desde Equipo funciona;
  - sin el disparador de §5 bis, a quien le quitaron el acceso lo recupera solo al entrar; con él, sigue sin acceso, la invitación queda revocada (o borrada si ya había una revocada con ese correo), volver a invitarla funciona y otro negocio no se toca;
  - permisos: solo `get_my_access_state()` es pública.
- **`tests/domain/accessBlock.test.mjs`:** pantalla por rol y por estado. Nadie que no pague ve pagos.
- **`tests/features/accessBlockScreens.test.mjs`:** el cableado en `ProtectedRoute`, `invite-organization-member`, `AuthContext` y Equipo.
