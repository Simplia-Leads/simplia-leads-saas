# Perfiles de asesor en la app: ver por persona, con registro de quién hizo qué

| Campo | Valor |
|---|---|
| Documento | Selector de asesor y auditoría de acciones sobre leads |
| Versión | 1.9 |
| Fecha | 2026-12-29 |
| Estado | 🟢 Vigente |
| Decisión del dueño | 2026-12-01 (revierte la del 2026-11-27): el asesor **solo ve lo suyo** en Conversaciones —su bandeja «Leads por atender» y su «Historial de leads»—, sin el Listado ni los leads de otros asesores. El administrador ve todo y puede mandar un lead a un asesor. Un lead sale de la bandeja con Cita agendada, Venta exitosa o Enviar al historial. Seguimiento sigue siendo de todo el equipo (sin pastillas); «Responsable» es opcional y queda a nombre de quien registra; «Cambiar estado» no ofrece `cita_agendada` ni `seguimiento_humano` |

### Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-27 | Pastillas de asesor, registro de quién hizo qué, nombres al invitar |
| 1.1 | 2026-12-01 | Pastillas solo en Conversaciones; «Leads para atender» en Conversaciones; «Responsable» automático; etiquetas del sistema fuera de «Cambiar estado» |
| 1.2 | 2026-12-01 | Acciones con nombre (cita, venta, venta manual, estado de la cita); *claim* de un lead sin asesor; Simplia registra «a nombre de» un miembro (§3 bis) |
| 1.3 | 2026-12-01 | Vistas por rol: el asesor solo ve lo suyo, recortado en el servidor; «Leads por atender» con estado Sin responder/Activo y tres salidas; «Historial de leads»; «Enviar a un asesor» (§1, §2) |
| 1.4 | 2026-12-01 | Apagarse pasa por un administrador, que reparte los leads por atender del asesor (§4 bis) |
| 1.5 | 2026-12-08 | Grupos del equipo: invitar exige grupo, «Actualizar contacto» y el desplegable «grupo · nombre · correo» (§1 bis) |
| 1.6 | 2026-12-23 | El enlace de la invitación vence en 1 hora: `/reset-password` lo explica y ofrece «Enviarme un enlace nuevo» (§1 bis, incidente de Metrovalores) |
| 1.7 | 2026-12-23 | Todos los grupos con el mismo formato «<Rol> N»: la migración `20261215120500` dio grupo a toda membresía sin grupo y renombró los que tenían el nombre de una persona (§1 bis) |
| 1.8 | 2026-12-28 | Un correo que ya tiene cuenta: «Invitar» le devuelve el acceso o responde 409, «Actualizar contacto» lo rechaza, al entrar se acepta una invitación atascada y quien perdió el acceso lo ve dicho, nunca un pago (§1 bis, incidente de Metrovalores) |
| 1.9 | 2026-12-29 | Quitar el acceso revoca las invitaciones pendientes de esa persona, para que no lo recupere sola al volver a entrar (§1 bis) |

## 1. Qué ve cada quien en Conversaciones

| | Administrador (dueño, administrador del negocio, administrador del asistente, Simplia) | Asesor (`operator`) |
|---|---|---|
| **Listado de conversaciones** | Todas las del negocio, **sin pastillas de asesor** (ni su filtro). Al abrir una: **«Enviar a un asesor»** | No lo ve |
| **Leads por atender** | La bandeja de todos o la de un asesor (pastillas **«Mis leads \| Lukas \| Paolo \| Sin asignar \| Todas»**) | Solo la suya, sin pastillas |
| **Historial de leads** | Lo de todos o lo de un asesor, en las fechas del dashboard | Solo lo que gestionó él |

- **Leads por atender** es la bandeja de cada asesor: lo que el asistente le pasó (pidió una persona, se derivó,
  faltan datos, no pudo responder; manual en [`MAPA_DE_LA_CONVERSACION.md`](../qualification/MAPA_DE_LA_CONVERSACION.md))
  y lo que un administrador le mandó con «Enviar a un asesor».
- **Estado del lead:** **Sin responder** hasta que alguien le responde desde la app, y entonces **Activo**.
- **Tres salidas, en el panel del diálogo** (`LeadAttendActionsPanel`):
  - **Cita agendada** y **Venta exitosa**: los flujos de siempre, con sus datos;
  - **Enviar al historial**: ya lo gestionó, sin cita ni venta.

  Cualquiera de las tres lo saca de la bandeja, lo deja en el **Historial de leads** a nombre de quien lo registró
  y **cierra su asignación**, lo que libera al asesor en el reparto. Si después vuelve a necesitar a alguien
  (otra derivación, o un administrador se lo manda a alguien), reaparece en la bandeja.
- **Asesores en el equipo:** las pastillas se arman con los que de verdad existen. Con 0 asesores no se pintan.
- **Enlace de un lead ajeno:** a un asesor no se le abre (`?conversation=`); se le avisa que lo atiende otro.

**Seguimiento no lleva pastillas** (decisión del dueño, 2026-12-01): la Cola de Trabajo Diaria y las Citas
Agendadas no se le asignan a nadie, cualquiera del equipo puede tomar un lead de ahí.

## 1 bis. Grupos del equipo (2026-12-08)

Decisión del dueño: **cada persona del equipo pertenece a un grupo** («Operador 1», «Propietario»…). Hoy cabe
**una sola persona activa por grupo**; varias por grupo «será en un futuro». Sirve para que, cuando alguien se va,
su lugar lo tome otra persona sin perder de quién fue cada cosa.

- **Formato de los grupos, el mismo en todos los negocios** (decisión del dueño, 2026-12-23): el nombre del rol y un
  número («Operador 3», «Marketing 1», «Administrador de proyecto 1»), o «Propietario» sin número. La migración
  `20261215120500` dio grupo a toda membresía que no tenía (activa o desactivada, con el siguiente número libre por
  orden de llegada) y renombró los grupos con el nombre de una persona al rol de quien los ocupa. Un nombre que ya
  tiene el formato no se tocó aunque no coincida con el rol actual: el grupo es un puesto. Cada cambio quedó en
  Actividad a nombre de Simplia. En producción fueron dos: el operador desactivado de Test 3 («Operador 6») y un
  grupo de Metrovalores con el nombre de su ocupante («Marketing 1»). Guarda: `tests/features/memberGroupsSameFormat.test.mjs`.
- **Ajustes → Equipo → «Grupos»:** crear, renombrar y borrar. Un grupo que tiene o tuvo a alguien (aunque esa
  persona ya no tenga acceso) **no se borra, se renombra**: lo que hizo esa persona tiene que seguir diciendo de
  qué grupo era. La llave de la base también lo impide.
- **Invitar exige grupo**, y solo uno **libre** (sin persona activa y sin invitación pendiente). Lo valida
  `invite-organization-member` (400 sin grupo, 409 si está ocupado), no solo la pantalla. El grupo viaja en
  `organization_invitations.group_id` y se fija en la membresía justo después de `inviteUserByEmail`, que ya la
  creó vía `handle_new_user`: así no se toca `handle_new_user`, que es el alta de todo registro.
- **Un correo que ya tiene cuenta** (2026-12-28, incidente de Metrovalores,
  [`INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md`](INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md)).
  `inviteUserByEmail` solo da de alta cuentas **nuevas**: a una que ya existe y no confirmó le reenvía el correo y nada
  más, porque `handle_new_user` no vuelve a correr. Por eso `invite-organization-member` busca la cuenta
  (`findExistingAccount`, por `user_profiles.email`) antes de crear nada:
  - **activa en este negocio** → 409 «Esa persona ya es parte de tu equipo»;
  - **sin acceso en este negocio** (la quitaron) → `public.accept_member_invitation` le devuelve el acceso con el grupo,
    el rol y el nombre de la invitación, en una transacción, y deja la invitación aceptada (Actividad: «Invitó otra vez
    a una persona que ya tenía cuenta»). Si nunca creó su contraseña, el enlace le vuelve a salir; si ya la tenía,
    entra con la suya y Equipo lo dice;
  - **de otro negocio** → 409 «Ese correo ya tiene una cuenta de SimpliaLeads que no es de tu negocio».

  **Al entrar**, `get_my_access_state()` llama primero a `claim_my_pending_invitation()`, que acepta una invitación que
  quedó atascada así: solo del negocio actual de la persona, con su correo ya confirmado, si su membresía está
  desactivada o no existe y si nadie ocupa el grupo (Actividad: «Recuperó su acceso al entrar con su invitación»).
  Cuando acepta, la respuesta trae `invitationAccepted` y la app vuelve a leer el acceso una vez, con el rol nuevo.
  Si la persona sigue sin membresía activa, responde `status: 'no_access'` en vez de un error, y la pantalla dice
  «Tu acceso a {negocio} está desactivado. Pídele a un administrador… que te lo devuelva en Ajustes → Equipo» (el
  nombre del negocio solo a quien fue parte de él). Guardas: `tests/features/memberReinviteAccess.test.mjs` (PGlite:
  la función vieja reproduce el error) y `tests/features/accessBlockScreens.test.mjs`.

  **Quitar el acceso revoca sus invitaciones pendientes** (2026-12-29): cuando una membresía pasa a `disabled` (quitar el
  acceso o «Actualizar contacto»), el disparador `revoke_invitations_on_member_disable` revoca en ese momento las
  invitaciones pendientes de esa persona en ese negocio. Sin eso, una invitación vieja (hay duplicadas históricas que
  Equipo no muestra) le devolvía sola el acceso al volver a entrar. Volver a invitarla sigue funcionando: esa invitación
  es posterior. Las de antes de la migración `20261228145000` no se tocan (comparar fechas revocaría una reinvitación
  legítima); detalle en §5 bis del incidente.
- **«Reenviar invitación»** (2026-12-22): la fila de quien nunca entró dice «Invitación enviada: aún no entra a la app» y
  ofrece el botón. La acción `resend_invitation` de `invite-organization-member` vuelve a llamar `inviteUserByEmail`
  (Supabase reenvía a un usuario sin confirmar y rechaza a uno confirmado) y responde 409 si la persona ya entró. El
  dato sale de `list` (`accessConfirmed`: `email_confirmed_at` o `last_sign_in_at` de Auth). En pruebas el correo solo
  sale si la dirección está en `EMAIL_ALLOWED_RECIPIENTS`, y la pantalla avisa si quedó retenido.
- **El enlace de la invitación vence en 1 hora y sirve una vez** (`mailer_otp_exp = 3600` en producción y en
  pruebas; vale también para «¿Olvidaste tu contraseña?»). Abierto después, Supabase devuelve a `/reset-password` con
  `#error=access_denied&error_code=otp_expired` (la misma respuesta para un enlace vencido y para uno ya usado).
  La página lee ese error con `supabase.auth.initialize()` (`src/domain/auth/authLinkError.ts`): dice «Este enlace ya
  venció», «No pudimos validar el enlace» o «Abre el enlace que te llegó por correo», y ofrece **«Enviarme un enlace
  nuevo»**, que es `resetPasswordForEmail`. Sirve también a quien fue invitado y nunca entró: al abrirlo, Supabase
  confirma su correo, y la página lo reconoce como invitado por `invited_organization_id` («Crea tu contraseña»).
  Con error en la URL nunca se muestra el formulario, aunque la pestaña tenga otra sesión. La pantalla no escribe la
  duración: es un ajuste del proyecto. Guarda: `tests/domain/authLinkError.test.mjs`.
  - **Incidente del 2026-12-23 (Metrovalores):** tres invitados (dos del 2026-12-22 y uno del 2026-12-16) nunca
    entraron. Abrían el enlace horas o días después, y la página se quedaba para siempre en «Validando enlace...»:
    solo esperaba una sesión, sin leer el error. Comprobado con Auth de producción (`email_confirmed_at` y
    `last_sign_in_at` vacíos, sin canje del enlace) y reproducido en pruebas: el segundo uso de un enlace devuelve
    `otp_expired`. Un filtro de correo corporativo que abriera el enlace antes que la persona no fue la causa: habría
    confirmado el correo. **No se cambió `mailer_otp_exp`:** con «Enviarme un enlace nuevo», un enlace vencido se
    resuelve en la misma página. El endpoint de logs de la Management API (`analytics/endpoints/logs.all`) responde
    410: los logs de Auth se leen en el panel de Supabase.
- **«Actualizar contacto»** (fila de la persona): se escriben el nombre y el correo de quien toma su lugar y se le
  envía la invitación con el mismo rol. El correo tiene que ser de alguien **sin cuenta**: uno que ya la tiene se
  rechaza antes de enviar nada, y el de la persona actual remite a «Cambiar nombre» (para corregir solo el nombre). En una transacción (`public.replace_group_member`):
  - la persona anterior pierde el acceso y **conserva su grupo** (historial);
  - la nueva entra al grupo y recibe lo que la anterior tenía en **«Leads por atender»** (`assigned_by = 'transfer'`)
    y cómo recibía leads (productos, peso, disponibilidad, turno);
  - una solicitud de «apagarse» pendiente de la anterior se cancela;
  - el **Historial**, las ventas, las citas y la auditoría siguen a nombre de la anterior.

  No aplica al propietario ni a uno mismo. Si la invitación falla, no cambia nada.
- **«Eliminar»** sigue existiendo: desactiva, traspasa sus leads y la persona conserva su grupo, que queda libre.
  **«Devolver acceso»** pide grupo: el suyo si nadie lo ocupó, o uno libre.
- **Relleno del 2026-12-08:** los 16 miembros activos recibieron un grupo con el nombre de su rol («Propietario»,
  «Operador 1…4», «Administrador de proyecto 1»). El único desactivado quedó sin grupo. Un negocio nuevo nace con
  su propietario sin grupo: la pantalla muestra «Asignar grupo».
- **Desplegable de responsable/asesor** (`ResponsableSelect`, `src/shared/ui/team/`): solo personas activas del
  equipo, **administradores primero** (Propietario, Administrador, Administrador de proyecto; `isLeadAdminRole`) y
  cada una como **«grupo · nombre · correo»** (`memberOptionLabel`, `orderResponsableCandidates` en
  `src/domain/team/memberGroups.ts`). Hoy lo usa la banda de Simplia «a nombre de» (§3 bis); la importación, la
  venta manual y Citas Agendadas lo usarán cuando el responsable sea obligatorio.

## 2. Dónde se impone, y su límite

**«Leads por atender» e «Historial de leads» se recortan en el servidor**, no en la pantalla:
- `public.leads_to_attend` y `public.lead_history` (migración `20261201150000`) devuelven todo el negocio solo a
  quien `public.lead_attend_sees_everything()` reconoce: `service_role`, `platform_admin`, `company_owner`,
  `company_admin` y `project_admin`. A cualquier otro le devuelven solo lo asignado a él (o lo que él gestionó).
- Es la misma lista que `useQueueAssignments().seesEverything` en el frontend, y `leadHistoryScope.test.mjs` falla
  si divergen.
- `send_lead_to_history` deja a un asesor sacar solo sus propios leads, y `assign_lead_to_member` es solo de
  administradores.

**El límite:** `cw.conversations_current_v2` tiene **una sola política por organización**
(`can_access_organization_data` → `is_organization_member`, ciega al rol). Al asesor el Listado se le **oculta
en la interfaz**, pero la base todavía le dejaría leer las conversaciones del negocio por la API. Cerrarlo es
otra función: hacer que la RLS de `cw.*` conozca el rol y la asignación.

**Escrituras de `lead_assignments`:** siguen siendo de `service_role` y de las funciones `security definer`
(`claim_lead_on_action`, `assign_lead_to_member`, `close_lead_to_history`). Un asesor no puede asignarse un lead.

## 3. Quién hizo qué, y sobre el lead de quién

Todo pasa por **`chatwoot-proxy`**, que es el único punto que sabe las dos cosas: la identidad sale
del JWT ya verificado y la pertenencia del lead, de `lead_assignments`. Escribe en
`public.organization_action_log` con `actor_user_id`, y en `new_value` deja `lead_asignado_a` y
`atendio_lead_ajeno` — esa bandera es la fila que dice «Lukas hizo esto en un lead de Paolo».

Acciones que registra (`supabase/functions/chatwoot-proxy/leadActions.ts`):

| Acción | Ruta de Chatwoot |
|---|---|
| Respondió a un lead | `POST /conversations/{id}/messages` |
| Registró una cita (`schedule_human_appointment`) | `POST /conversations/{id}/labels` con `cita_agendada_humano` |
| Registró una venta (`register_sale`) | `POST /conversations/{id}/labels` con `venta_exitosa` |
| Cambió la etapa | `POST /conversations/{id}/labels` con cualquier otra |
| Cambió el seguimiento manual | `PUT /contacts/{id}` con `custom_attributes.agente` |
| Editó los datos del lead | `POST /conversations/{id}/custom_attributes` |
| Editó el contacto | `PUT /contacts/{id}` |

Fuera del proxy, con el mismo nombre en Actividad: **«Registró una venta manual»** (`record_manual_sale`, lo
escribe la propia RPC `cw.save_manual_sale_v2`) y **«Marcó la cita como completada / que el cliente no se
presentó»** (`mark_appointment_*`, `onboarding-bre-api`). Las escrituras de contacto llevan desde el navegador la
conversación desde la que se hicieron (`leadConversationId`), así que también caen sobre un lead.

## 3 bis. Dueño del lead y «a nombre de» (fase 2, 2026-12-01)

- **El lead es del asesor asignado; si no tenía, pasa a ser de quien lo toca** (decisión del dueño). Cada
  acción de arriba llama a `public.claim_lead_on_action`, que solo actúa si nadie lo tenía: crea la fila abierta
  o le pone asesor a una abierta sin asesor (`assigned_by = 'claim'`). **Nunca le quita el lead a otro
  asesor**: eso queda como `atendio_lead_ajeno`. En Actividad la fila dice `paso_a_ser_suyo`. Un *claim* cuenta
  como carga abierta en el reparto hasta que el lead sale de la cola, igual que una asignación por derivación.
- **Simplia con «Entrar como administrador» no es del equipo.** Arriba, en la banda, elige «Registrar mis
  cambios sobre leads a nombre de: [miembro]» (`ActingForMemberSelect`, guardado en memoria en
  `adminViewContext`).
  - **Cómo viaja:** el navegador manda `x-acting-for-user` **solo** a `chatwoot-proxy`, `onboarding-bre-api` y
    `rpc/save_manual_sale_v2`. Otra función rechazaría el preflight de CORS; lo comprueba
    `tests/features/actingForHeaderScope.test.mjs`.
  - **Qué hace el servidor:** decide con `_shared/lead-actor.ts`. Sin miembro, una escritura sobre un lead da
    **409**; un miembro inactivo o un encabezado enviado por quien no es Simplia, **403**. Las lecturas nunca se
    bloquean. La RPC de venta manual hace lo mismo con `public.lead_acting_for_member`.
  - **Qué se guarda:** a los dos. Quien pulsó va en `actor_user_id`, y el miembro en `on_behalf_of_user_id`, en
    `lead_human_replies.user_id` (con quien pulsó en `recorded_by_user_id`) y en
    `lead_appointment_status_events.created_by`. Actividad muestra «Simplia, en nombre de Paolo», y las métricas
    cuentan al miembro.
  - **En la pantalla:** el «Responsable» automático también usa ese nombre. Sin elegir, la app avisa antes de
    intentar nada (`ensureActingForMember`).
  - **Qué no lo pide:** campañas y configuración.
- **La venta manual ya no confía en el navegador:** `cw.save_manual_sale_v2` usa `auth.uid()` (o el miembro
  elegido), no el `p_user_id` que manda el cliente, y deja su fila en Actividad.

**Nunca se guarda el contenido**: de una respuesta solo su longitud, y de una edición solo los
NOMBRES de los campos. Es la regla de `organization_action_log` (nada crudo del cliente).

**Por qué en el servidor y no en el navegador.** Dos razones, y la segunda es la decisiva:

1. El cliente elegiría el valor del actor, así que sería autodeclarado.
2. **Es a prueba de omisión**: la fila se escribe pase lo que pase, no porque el front se acuerde de
   pedirlo.

### Hallazgo: `LabelEventClient` nunca ha escrito nada

Al diseñar esto apareció que `authenticated` solo tiene **SELECT** sobre
`cw.conversation_label_events_v2` (el `grant` del bucle de `20260820130000` es de lectura). Entonces
`LabelEventClient.recordConversationLabelChange()` falla con «permission denied» **en cada llamada**
desde el dashboard. Comprobado: de 665 filas, **cero** tienen `event_source = 'dashboard'` (519 del
webhook, 136 del sync, 10 del reparador). Nadie lo notó porque el error se traga con un
`console.error` (`useLeadWorkflowUpdate.ts:120-122`) y porque el webhook de Chatwoot escribe el mismo
evento un instante después. Es la trampa que avisa `CLAUDE.md`: una política RLS sin su `grant` es
letra muerta.

**No se arregló dándole INSERT al navegador** —sería abrir un camino falsificable— sino registrando en
el servidor. El 2026-12-01 se borró esa escritura del navegador (`recordConversationLabelChange`): no aportaba
nada y escondía un error en cada cambio de etapa. Lo que sí se añadió a esa tabla es `assigned_user_id_at_event`, que un trigger congela
desde `lead_assignments`: el webhook no sabe quién actuó, pero la base sí sabe de quién era el lead.

## 4. Los nombres

Hasta hoy **`user_profiles.display_name` solo se escribía en `handle_new_user()`** desde
`raw_user_meta_data->>'full_name'`, y a un invitado nunca se le pedía el nombre: los 14 miembros de
producción lo tenían vacío, así que las pastillas habrían mostrado `dxpitunhuv@ruutukf.com`.

Ahora el **dueño escribe el nombre al invitar** (Ajustes → Equipo), y la Edge Function lo guarda en
`organization_invitations.metadata.display_name` **y** lo pasa como `full_name` en la metadata del
invite de Auth — esa clave que faltaba era toda la causa. Se corrige después con la acción
`set_member_display_name`, que comprueba que la persona sea del propio equipo (sin esa comprobación,
un administrador podría renombrar a cualquier usuario de la plataforma, porque la función corre con
`service_role`).

## 4 bis. Disponible / Ausente, desde Conversaciones

En Conversaciones, quien recibe leads ve **«Disponible para recibir leads»**. Ausente, el reparto no le da ningún
lead nuevo (vacaciones, enfermedad).

**Apagarlo no es directo** (decisión del dueño, 2026-12-01): abre «Pedir dejar de recibir leads» y la solicitud
llega a los administradores por correo y en Conversaciones. Mientras nadie la apruebe sigue disponible, y la puede
cancelar. Al aprobar, el administrador reparte sus «Leads por atender» entre otros asesores y él queda Ausente; si
no la aprueba, lo ve junto a su interruptor. **Prenderse sí es directo** (RPC `set_my_lead_availability`, que solo
toca `available` y solo la fila de quien llama). Peso, turno y productos los decide el dueño en Ajustes → Equipo →
«Reparto». Reglas completas: [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](./REPARTO_DE_LEADS_POR_PRODUCTO.md) §2 bis.

## 4 ter. «Responsable» de una cita o una venta, y lo que se puede marcar a mano (2026-12-01)

- **Lo que uno registra cuenta para uno.** Al marcar «Cita agendada» o «Venta exitosa» (Seguimiento o
  Conversaciones) y en la venta manual, el atributo `responsable` del lead queda con el nombre de quien lo
  registra (`useOrganizationMembers().currentMemberName`, de `organization_member_names`). Eso es lo que leen hoy
  «Desempeño por responsable», los reportes y las exportaciones.
  - Si el negocio pide el campo «Responsable», ahora es **opcional** y viene **prellenado** con ese nombre.
    Vacío = quien registra.
  - El estándar (`DEFAULT_TAG_CONFIG`) **no** lo pide, y aun así se pone (`buildWorkflowFieldPayload`).
  - Un «Responsable» vacío nunca se envía como `""`, porque borraría el que el lead ya tenía.
  - **Simplia en «Entrar como administrador» no es miembro**: se pone el nombre del miembro que eligió en la
    banda (§3 bis), nunca el de Simplia.
- **«Cambiar estado» ya no ofrece `cita_agendada` ni `seguimiento_humano`** (`manualStageLabels`,
  `leadActionQueueModel.ts`). Las pone solo el sistema:
  - `cita_agendada`, los nodos de reserva del asistente; una persona usa `cita_agendada_humano`, que pide
    fecha y hora;
  - `seguimiento_humano`, Campañas → Seguimiento automático y la importación de Excel.

  El resto, también `interesado`, se sigue pudiendo poner. Una etiqueta del sistema que el negocio eligiera como
  destino de su flujo humano se conserva. Comprobado en producción el 2026-12-01: ninguno lo tiene así.
  `mergedLabels` no se filtra, porque alimenta el panel de Simplia que elige las etiquetas de la cola.

## 5. Lo que sigue bloqueado

- **Registrar una venta manual** pasó a exigir dueño/admin/`project_admin`. No tenía candado de rol y
  escribe `monto_operacion` y alimenta Meta CAPI; con el asesor entrando a Conversaciones eran dos
  puertas abiertas en vez de una.
- **Prueba gratuita:** responder sigue devolviendo 403 desde el servidor (`chatwoot-proxy`).
- **Tiempo de respuesta y desempeño por persona:** están en Operación desde el 2026-12-01
  ([`TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md`](./TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md)). Miden a
  cada persona, así que un asesor no los ve: las pastillas son sobre *de quién es el lead*, no sobre *quién es
  más lento*.
- **«Dónde se quedan los leads»** está oculta por decisión del dueño. El componente (`QuestionDropoffCard.tsx`)
  y sus RPC siguen ahí para mostrarla donde se decida.

## 6. Dónde vive

| Pieza | Qué hace |
|---|---|
| `src/domain/followup/advisorScope.ts` | El predicado puro: ¿entra este lead en la vista elegida? |
| `src/shared/ui/dashboard/AdvisorSwitcher.tsx` | Las pastillas |
| `src/hooks/useQueueAssignments.ts` | El mapa de asignaciones, los asesores y con quién arranca la vista |
| `public.lead_assignment_advisors(uuid)` (mig. `20261127130000`) | Los asesores del equipo, no solo quien ya tiene un lead |
| `src/shared/conversation/conversationsView.ts` | Las vistas de cada quien (`allowedConversationsViews`, `resolveConversationsView`) |
| `public.leads_to_attend(uuid)` (mig. `20261201150000`) | «Leads por atender»: lo del motor más las asignaciones abiertas, sin lo que ya salió; al asesor solo lo suyo |
| `public.lead_history(uuid, …)` y `public.lead_attend_outcomes` (mig. `20261201150000`) | «Historial de leads»: cómo salió cada lead y quién lo gestionó |
| `public.send_lead_to_history`, `public.assign_lead_to_member`, `public.close_lead_to_history` | Enviar al historial, Enviar a un asesor, y la salida que deja `chatwoot-proxy` al registrar una cita o una venta |
| `src/features/conversations/components/LeadsToAttendTable.tsx`, `LeadHistoryTable.tsx`, `LeadAttendActionsPanel.tsx` | La bandeja, el historial y el panel de estado del diálogo |
| `tests/features/leadHistoryScope.test.mjs` | Guarda: el recorte por rol vive en el servidor, las salidas cierran la asignación, «a nombre de» se lee en cada RPC |
| `src/hooks/useOrganizationMembers.ts` | Los nombres del equipo, el de quien registra («Responsable») y las opciones del desplegable de responsable |
| `public.organization_member_groups`, `organization_members.group_id` (mig. `20261208120000`) | Grupos del equipo; una persona activa por grupo (`organization_members_active_group_key`) |
| `public.replace_group_member` (mig. `20261208120000`) | «Actualizar contacto»: la persona nueva toma el lugar, los leads por atender y el reparto de la anterior |
| `src/domain/team/memberGroups.ts` | Grupo libre, nombre válido, «grupo · nombre · correo» y el orden del desplegable |
| `src/features/team/components/TeamGroupsCard.tsx`, `ReplaceMemberDialog.tsx`, `MemberGroupDialog.tsx` | Tarjeta «Grupos», «Actualizar contacto» y elegir grupo (asignar o devolver acceso) |
| `tests/features/teamGroups.test.mjs` | Guarda: una persona por grupo, llave que no rompe el borrado de negocios, el anterior sale antes de que entre el nuevo, invitar sin grupo se rechaza en el servidor |
| `supabase/functions/chatwoot-proxy/leadActions.ts` | Qué acción sobre un lead es cada petición |
| `tests/features/advisorScope.test.mjs` | Guarda: «Todas» nunca esconde un lead sin asignar, y el resumen no lleva datos del cliente |
| `tests/features/leadsToAttendFilters.test.mjs` | Guarda: las pastillas del administrador filtran «Leads por atender» por el asesor asignado |
| `tests/features/followupModel.test.mjs` | Guarda: «Cambiar estado» sin etiquetas del sistema; «Responsable» opcional y automático |

Los hooks viven en `src/hooks/` y no en una feature porque los consumen varias, y una feature no puede
importar de otra.

## 7. Pendiente

- ~~`cw.conversation_label_events_v2` es escribible por el cliente~~ — **comprobado el 2026-11-30: NO
  lo es, y aquí se afirmó por error.** Su política `tenant_isolation` es `ALL`, pero el único permiso
  concedido a `authenticated` es `SELECT`, y en Postgres hacen falta los dos. Es exactamente por eso
  que `LabelEventClient` falla con «permission denied» (§3). Nadie puede fabricar historial de embudo
  ni de ventas desde el navegador, así que **no hay nada que cerrar aquí**.
- ~~`/ajustes/actividad` no tiene candado de rol~~ — **hecho el 2026-11-30** (mig.
  `20261130100000`). Un asesor recibe las acciones sobre leads **y las suyas propias**; el dueño,
  `company_admin`, `project_admin` y `platform_admin` siguen viendo todo. Se acota en la RLS y no en
  la consulta del cliente, que sería una sugerencia. Probado contra la política viva: de las 23 filas
  de Test 3 la base le entrega 0 al asesor y 23 al dueño.
- ~~Mostrar el nombre del actor en esa pantalla~~ — **hecho el 2026-11-30.** Columna «Quién», con
  `public.organization_member_names` para resolver nombres (la RLS de `user_profiles` es «solo yo»).
  Sin nombre guardado muestra lo que va antes de la @, nunca el correo entero. `platform_admin` sale
  como «Simplia» y una fila sin actor, como «Sistema» (los procesos automáticos no tienen uno). Y
  cuando la acción cayó sobre un lead ajeno, debajo aparece «sobre un lead de Paolo».
- **Calidad no lleva pastillas todavía**: su «Responsable» sale de un texto libre
  (`resolvedAttrs.responsable`) que no se puede enlazar con `auth.users`. Mezclar las dos nociones en
  una misma fila de filtros daría un filtro en el que nadie confía.
