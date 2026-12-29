# Perfiles de asesor en la app: ver por persona, con registro de quién hizo qué

| Campo | Valor |
|---|---|
| Documento | Selector de asesor y auditoría de acciones sobre leads |
| Versión | 1.22 |
| Fecha | 2026-12-29 |
| Estado | 🟢 Vigente |
| Decisión del dueño | 2026-12-15 (revierte en parte la del 2026-12-01): las tres vistas de Conversaciones son de todos. El asesor ve el **Listado en solo lectura** (sin escribir ni cambiar etiquetas) y puede «Pedir este lead», con aprobación; su «Leads por atender» y su «Historial de leads» siguen siendo solo lo suyo. Un lead sale de la bandeja con **«Resuelto»** (una de cuatro etiquetas), «Enviar al Listado» o «Enviar a otro asesor». Seguimiento sigue siendo de todo el equipo (sin pastillas); «Responsable» es opcional y queda a nombre de quien registra; «Cambiar estado» no ofrece `cita_agendada` ni `seguimiento_humano` |

### Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-27 | Pastillas de asesor, registro de quién hizo qué, nombres al invitar |
| 1.1 | 2026-12-01 | Pastillas solo en Conversaciones; «Leads para atender» en Conversaciones; «Responsable» automático; etiquetas del sistema fuera de «Cambiar estado» |
| 1.2 | 2026-12-01 | Acciones con nombre (cita, venta, venta manual, estado de la cita); *claim* de un lead sin asesor; Simplia registra «a nombre de» un miembro (§3 bis) |
| 1.3 | 2026-12-01 | Vistas por rol: el asesor solo ve lo suyo, recortado en el servidor; «Leads por atender» con estado Sin responder/Activo y tres salidas; «Historial de leads»; «Enviar a un asesor» (§1, §2) |
| 1.4 | 2026-12-01 | Apagarse pasa por un administrador, que reparte los leads por atender del asesor (§4 bis) |
| 1.22 | 2026-12-29 | Quitar el acceso revoca las invitaciones pendientes de esa persona, para que no lo recupere sola al volver a entrar (§1 bis) |
| 1.21 | 2026-12-28 | Un correo que ya tiene cuenta: «Invitar» le devuelve el acceso o responde 409, «Actualizar contacto» lo rechaza, al entrar se acepta una invitación atascada y quien perdió el acceso lo ve dicho, nunca un pago (§1 bis, incidente de Metrovalores) |
| 1.20 | 2026-12-27 | **Simplia actúa como el administrador que elige** (decisión del dueño): «a nombre de» lista solo Propietario, Administrador y Administrador de proyecto, viene elegido el Propietario y el servidor rechaza a un asesor (403); Aprobaciones y la configuración inicial también quedan a su nombre (§3 bis) |
| 1.19 | 2026-12-26 | «Avisarle por correo»: al enviarle un lead a otra persona, una casilla decide si le llega un correo; nunca cuando el asesor pide un lead él mismo |
| 1.18 | 2026-12-26 | Importar leads y la venta manual vuelven a ser **solo de los administradores** (decisión del dueño): el asesor los ve con candado en la cabecera del Listado y el servidor le responde 403; ya no manda solicitudes (§5) |
| 1.17 | 2026-12-24 | Recordatorio al asesor por correo cuando un lead de su «Leads por atender» lleva N horas de su turno sin respuesta; lo configura un administrador en Ajustes → Notificaciones. **En pruebas, pendiente de «a producción»** (§1) |
| 1.16 | 2026-12-23 | Todo con el nombre del grupo: bandejas, Aprobaciones, Rendimiento, el reparto, los desplegables, las plantillas y lo que se escribe en `responsable` dicen «Operador 1», no la persona; Equipo y Actividad son la excepción (§1 quater, §4 ter) |
| 1.15 | 2026-12-23 | Todos los grupos con el mismo formato «<Rol> N»: la migración `20261215120500` dio grupo a toda membresía sin grupo y renombró los que tenían el nombre de una persona (§1 bis) |
| 1.14 | 2026-12-23 | Ajustes → Equipo: «Miembros activos» por secciones de rol, «Disponible» en verde y «No disponible» en rojo (la app deja de decir «Ausente»), acciones una por fila con color y ayuda, y la tabla en tres columnas para que quepa en 1366 px (§1 bis) |
| 1.13 | 2026-12-23 | El enlace de la invitación vence en 1 hora: `/reset-password` lo explica y ofrece «Enviarme un enlace nuevo» (§1 bis, incidente de Metrovalores) |
| 1.12 | 2026-12-23 | Nombre, correo y contraseña de cada persona: «Editar nombre y correo» y «Enviar correo para cambiar contraseña» en Equipo, el nombre propio en Ajustes → Cuenta, el correo nuevo solo cambia al confirmarlo, y lo fechado conserva el nombre de su momento (§1 ter, §4) |
| 1.11 | 2026-12-21 | Reparto por producto (bloque 5): un lead abierto que vuelve con otro producto pasa al asesor del producto nuevo y el anterior lo ve en su Historial como **«Cambió de producto»**, solo lectura; la Ficha dice «Producto relacionado» (§1) |
| 1.10 | 2026-12-16 | Fase 9 de bandejas: las respuestas a una **campaña de asesor** caen en sus «Leads por atender»; en el Historial, el dueño o un administrador pueden **inscribir** un lead en el seguimiento automático (con la explicación de por qué sí o por qué no) y un lead inscrito que responde vuelve al Listado (§1) |
| 1.9 | 2026-12-16 | Fase 7 de bandejas: el asesor puede importar leads y registrar una venta manual, y un administrador lo aprueba (§5 deja de vedarle la venta manual); el responsable de la venta manual y del lead importado es obligatorio y del equipo (§1 bis) |
| 1.8 | 2026-12-15 | Fase 5 de bandejas: el asesor ve el Listado en solo lectura, «Resuelto» y las salidas con aprobación, banda «Viendo los leads de», consulta de citas de otro asesor (§1) |
| 1.7 | 2026-12-15 | Apagarse ya no manda correo: la solicitud se ve en Aprobaciones → Disponibilidad (§4 bis) |
| 1.6 | 2026-12-15 | Seguimiento con bandejas y aprobaciones (fase 6): el asesor pide y el administrador decide en Cola de Trabajo Diaria y Citas Agendadas; «Responsable» de los formularios como desplegable (§1 bis, §4 ter) |
| 1.5 | 2026-12-08 | Grupos del equipo: invitar exige grupo, «Actualizar contacto» y el desplegable «grupo · nombre · correo» (§1 bis) |

## 1. Qué ve cada quien en Conversaciones

| | Administrador (dueño, administrador del negocio, administrador del asistente, Simplia) | Asesor (`operator`) |
|---|---|---|
| **Listado de conversaciones** | Todas las del negocio, sin banda de asesor. Conversación **de solo lectura** con la Ficha. Cambia la etiqueta **solo entre la escalera** (`bienvenida`, `solicita_informacion`, `desinteresado`, `interesado`) o usa **«Asignar a un asesor»** (también a sí mismo) | Todas, **en solo lectura**: sin caja de respuesta, sin «Seguimiento manual» ni etiquetas. Con la Ficha y **«Pedir este lead»** (pasa por aprobación) |
| **Leads por atender** | La de todos o la de una persona, con la banda **«Viendo los leads de: Operador 1»** | Solo la suya |
| **Historial de leads** | Lo de todos o lo de una persona, en las fechas del dashboard | Solo lo que cerró él, más la consulta **«Consultar citas agendadas de otro asesor»** |

Sin `view` en la URL, el administrador abre el Listado y el asesor su bandeja.

- **Leads por atender** es la bandeja de cada asesor: `tiene_dudas` y `gestion_humana`, con su asesor (manual en
  [`MAPA_DE_LA_CONVERSACION.md`](../qualification/MAPA_DE_LA_CONVERSACION.md)).
- **La ventana del lead** tiene dos subpestañas, **Conversación** y **Ficha del lead**. La caja para escribir y
  «Seguimiento manual» solo existen en «Leads por atender». El Listado y el Historial son de solo lectura.
- **Estado del lead:** **Sin responder** hasta que alguien le responde desde la app, y entonces **Activo**.
- **Recordatorio al asesor** (**en pruebas, pendiente de «a producción»**): si un lead sigue Sin responder después
  de N horas **de su turno**, le llega un correo **solo al asesor asignado**, una vez por asignación, con el botón
  «Abrir conversación». El dueño o un administrador lo enciende en **Ajustes → Notificaciones → Recordatorio al
  asesor** y elige de qué orígenes (derivado por el asistente, cola de seguimiento, enviado por un administrador,
  traspaso, tomado por el asesor). No llega a quien está No disponible. Detalle en
  [`TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md`](./TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md) §8.
- **Acciones en «Leads por atender»** (`LeadWorkflowActionsPanel`, que pinta lo que decide
  `resolveLeadViewCapabilities`: las mismas reglas del servidor):
  - **«Resuelto»**: elige `solicita_informacion`, `interesado`, `desinteresado` o `cita_agendada_humano`. Con cita pide
    fecha, hora y responsable (prellenado con quien registra y opcional para el asesor; nunca se manda `""`). Es directo.
  - **«Enviar al Listado»** y **«Enviar a otro asesor»**: directos para el administrador; para el asesor quedan **«Enviado a
    aprobación»**, y repetir el clic no duplica la solicitud.
  - **«Avisarle por correo» (2026-12-26):** cuando el administrador envía o asigna un lead a otra persona, la ventana trae
    esa casilla (marcada o no según Ajustes → Notificaciones) y, marcada, a quien lo recibe le llega «Tiene un lead
    nuevo» con el botón a su bandeja. La solicitud de un asesor no trae casilla: al aprobarla manda el ajuste. **Quien
    pide un lead para sí mismo nunca recibe correo**: ya lo sabe, y el punto verde sale igual. Detalle en
    [`BANDEJAS_Y_APROBACIONES.md`](BANDEJAS_Y_APROBACIONES.md) §5.
- **«Cambió de producto» en el Historial** (2026-12-20): si un lead abierto vuelve con otro producto y el reparto lo manda a
  otro asesor, el asesor anterior lo ve en su Historial con esa salida y el producto de antes (filtro «Cambió de producto»).
  Se abre **solo lectura**: ya no es suyo, sin botones de acción. El asesor nuevo lo recibe en «Leads por atender». Detalle en
  [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](REPARTO_DE_LEADS_POR_PRODUCTO.md) §3 bis.
- **Acciones en el Historial:** **«Regresar a Leads por atender»** (doble confirmación) y, solo con
  `cita_agendada_humano`: **«Registrar venta»** (monto y fecha), **«Venta perdida»** y **«Enviar a otro asesor»** (con
  aprobación para el asesor). Se filtra por etiqueta de salida. Si el contacto ya tuvo otro lead cerrado, la Ficha lo enlaza
  (a un asesor solo como enlace si es suyo).
- **Seguimiento automático desde el Historial (fase 9):** con `solicita_informacion` o `interesado`, el dueño del lead o un
  administrador ve «Seguimiento automático» en la ventana del Historial, y la casilla «¿Quieres hacerle seguimiento
  automático?» al resolver. Antes de inscribir, la pantalla **explica por qué sí o por qué no** (ventana del canal,
  recordatorios ya enviados, canal con el asistente apagado, lead desinteresado…; `FollowupEligibilityNotice`). El
  asesor solo inscribe lo suyo. Si el lead inscrito responde, vuelve al Listado; si no estaba inscrito, a su «Leads por
  atender». Con cita humana, venta exitosa o venta perdida el lead **no se reabre**: se abre un lead extra, enlazado en la
  Ficha. El envío de los recordatorios desde el Historial sigue apagado hasta aplicar el cambio de
  `BANDEJAS_Y_APROBACIONES.md` §5 «Fase 9».
- **Campañas de asesor:** si el administrador armó una campaña `para` un asesor, quienes responden caen en la bandeja
  «Leads por atender» de esa persona (con `gestion_humana`), salvo que el lead ya tenga otro asesor, esté en el Historial
  o tenga una cita del asistente. Se elige en Campañas, sección «Respuestas».
- **«Consultar citas agendadas de otro asesor»** (solo asesores): busca por nombre, celular, ID o fecha con al menos 3
  caracteres y devuelve como mucho 20 (`public.search_human_appointments`, migración `20261216125000`). Lo único que se
  puede hacer con un resultado es **«Pedir este lead»**.
- **«A nombre de»:** lo decide el servidor. Solo Simplia en view-as ve la banda «Mis cambios quedan a nombre de»,
  con el Propietario ya elegido (§3 bis); la ventana que lo pide (`acting_for_required`) solo sale si el negocio no
  tiene ningún administrador. Un administrador del negocio nunca ve ese selector.
- **Asesores en el equipo:** el desplegable sale de `useOrganizationMembers().responsableOptions`. Con 0 miembros no se pinta.
- **Enlace de un lead ajeno:** a un asesor no se le abre por `?conversation=`; desde el Listado sí puede abrirlo, en solo lectura.

**Seguimiento no lleva pastillas** (decisión del dueño, 2026-12-01): la Cola de Trabajo Diaria y las Citas
Agendadas no se le asignan a nadie, cualquiera del equipo puede tomar un lead de ahí.

## 1 bis. Grupos del equipo (2026-12-08)

Decisión del dueño: **cada persona del equipo pertenece a un grupo** («Operador 1», «Propietario»…). Hoy cabe
**una sola persona activa por grupo**; varias por grupo «será en un futuro». Sirve para que, cuando alguien se va,
su lugar lo tome otra persona sin perder de quién fue cada cosa.

- **Ajustes → Equipo → «Miembros activos»** (pedido del dueño, 2026-12-23): una sección por rol, en este orden:
  Propietario y administradores → Administradores de proyecto → Marketing → Operadores → Solo lectura (un rol
  desconocido va al final, en «Otros»). Dentro de cada una, el propietario primero y después por grupo en orden
  natural («Operador 2» antes que «Operador 10»). En «Reparto», **«Disponible» va en verde y «No disponible» en rojo**,
  cada uno con su explicación al pasar el mouse; la app ya no dice «Ausente» en ninguna pantalla. En «Acciones» va
  **un botón por fila**, cada uno con su color (violeta reenviar, azul marino editar, gris contraseña, verde azulado
  productos, verde reparto, ámbar actualizar contacto, rojo eliminar) y una ayuda que dice qué hace y qué pasa al
  usarlo. La tabla tiene **tres columnas** («Persona y rol», «Reparto y productos», «Acciones»): el rol va dentro de
  la celda de la persona, porque con siete columnas, y después con cuatro, «Acciones» quedaba cortada a la derecha en
  una pantalla de 1366 px (medido en pruebas). «Invitar a un integrante» va en cuadrícula (Nombre | Correo, Grupo |
  Rol) por la misma razón. Orden, textos y colores viven en `src/features/team/model/memberSections.ts` y
  `MemberActionButton`; guarda: `tests/features/teamMemberSections.test.mjs`.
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
  cada una por su **grupo** («Operador 1»; sin grupo, su nombre; `memberGroupLabel`, `orderResponsableCandidates` en
  `src/domain/team/memberGroups.ts`). Lo usan la banda de Simplia «a nombre de» (§3 bis), «Asignar seguimiento» y el responsable de la venta en
  Seguimiento (solo el administrador lo ve) y el «Responsable» de los formularios de cita y venta de
  Conversaciones (`WorkflowField`, que guarda el nombre). **La venta manual** (formulario y columna del Excel) y
  **«Importar leads»** (el «Asesor») lo usan desde la fase 7 (2026-12-16) y ahí es **obligatorio**: la venta queda en el
  Historial de esa persona y el lead entra a su «Leads por atender».

## 1 ter. Nombre, correo y contraseña de cada persona (2026-12-23)

Decisiones del dueño (2026-12-22): el administrador cambia el **nombre y el correo de la misma persona** y le manda el
correo para cambiar la contraseña; la persona cambia **su propio nombre** desde su perfil; **lo fechado conserva el nombre
de su momento** y lo de hoy usa el nombre nuevo; y un correo cambiado por un administrador **no cambia hasta que la
persona lo confirma desde el correo nuevo**.

**Editar ≠ «Actualizar contacto».** Editar corrige a la misma persona (se casó, escribió mal su correo, cambió de
dirección). «Actualizar contacto» (§1 bis) es otra persona que ocupa el grupo. La ventana de editar lo dice.

- **Ajustes → Equipo → «Editar nombre y correo»** (`EditMemberIdentityDialog`), en la fila de cada persona activa:
  - **Nombre:** cambia al guardar (`set_member_display_name` → `public.set_member_display_name_as`, que deja quién lo
    cambió en la historia). Queda en Actividad como «Cambió el nombre de una persona del equipo».
  - **Correo, si la persona ya entró alguna vez:** se crea una solicitud en `public.organization_member_email_changes`
    y le llega al **correo nuevo** «Confirma tu nuevo correo de acceso» (plantilla `TEAM-EMAIL-CHANGE-CONFIRM`) con un
    enlace a `/confirmar-correo?token=…` que vence en **48 horas**. Hasta que lo confirma, sigue entrando con el
    actual. La fila muestra «Cambio de correo pendiente: n***@…» con **«Reenviar enlace»** (token nuevo: el anterior
    deja de servir) y **«Cancelar»**. Una sola solicitud pendiente por persona; pedir otra cancela la anterior.
  - **Correo, si la persona nunca entró:** no hay cuenta que proteger: se corrige el correo y se le **reinvita** al
    nuevo directo.
  - **Guardas** (en `invite-organization-member`, no solo en la pantalla): la persona debe ser del equipo y activa;
    nunca una cuenta de Simplia (`platform_admin`); **el correo del Propietario solo lo cambia él mismo** (403); el
    propio correo se cambia en Ajustes → Cuenta (400); un correo ya usado por otra cuenta → error claro (409).
- **La confirmación** es pública: la página `/confirmar-correo` (`ConfirmEmailChangePage`) llama a la función
  `member-email-change-confirm` (**`verify_jwt = false`**). Abrir el enlace **no** cambia nada: los escáneres de enlaces
  de las empresas abren los correos, así que pide un clic en «Confirmar mi nuevo correo» (POST). Un GET a la función
  solo redirige a la página. El token se guarda con hash (SHA-256), es de un solo uso (se reclama `pending → confirmed`
  antes de tocar Auth; si Auth falla, vuelve a `pending`), vence, y no aplica si la persona perdió el acceso. Al
  confirmar: `auth.admin.updateUserById(…, { email, email_confirm: true })`, fila en Actividad («Confirmó su nuevo correo
  de acceso») y aviso al **correo viejo** («Tu correo de acceso cambió», `TEAM-EMAIL-CHANGED`). La persona sigue con
  su contraseña de siempre.
- **«Cambiar contraseña»** (envía un correo; fila de quien ya entró, nunca la propia): `send_member_password_reset`
  llama `resetPasswordForEmail` al **correo registrado** (nunca a uno del cuerpo de la petición), con la misma ruta de
  «¿Olvidaste tu contraseña?» (`/reset-password`). Sale por `auth-email-hook` (plantilla `recovery`). A quien nunca
  entró se le ofrece «Reenviar invitación», no esto.
- **Ajustes → Cuenta → «Perfil» → «Nombre»:** cada persona cambia **su** nombre con `public.set_my_display_name` (1 a
  120 caracteres; queda en Actividad como «Cambió su propio nombre»). Simplia en «Entrar como administrador» no ve el
  campo: sería el nombre de su propia cuenta. El correo y la contraseña propios siguen en esa misma tarjeta, con la
  doble confirmación de Supabase.
- **Todo correo** de estas acciones pasa por `sendSimpliaEmail` → `guardOutgoingEmail` o por `auth-email-hook`: en
  pruebas solo sale a `EMAIL_ALLOWED_RECIPIENTS`, y la pantalla avisa si quedó retenido.

**El nombre de su momento.** `public.user_identity_history` guarda versiones (`display_name`, `email`, `valid_from`,
`valid_to`, `changed_by`, `source`: `created`/`backfill`/`self`/`admin`/`email_change`/`system`). La llena un disparador
sobre `user_profiles` (`after insert or update of display_name, email`), así que **cualquier** camino deja historia.
El relleno del 2026-12-23 dejó una versión abierta por persona desde `-infinity`: lo anterior a hoy se ve con el
nombre de hoy, porque es lo único que se sabe. La pantalla la lee con `public.organization_member_identity_history`
(miembro del negocio o Simplia) y la resuelve `resolveMemberIdentityAt` (`src/domain/team/memberIdentity.ts` ↔
`_shared/member-identity.ts`, copia exacta).

Desde el 2026-12-23 casi todo se ve por el **grupo** (§1 quater). El nombre de su momento queda para quien no tiene
grupo en lo fechado y para Actividad:

| Con el nombre de su momento | Con el nombre de hoy |
|---|---|
| Ajustes → Actividad, junto al grupo («Operador 1 · Lukas», a la fecha de cada fila) | Ajustes → Equipo |
| Aprobaciones e Historial de leads, solo si la persona no tiene grupo | El resto, solo si la persona no tiene grupo |

## 1 quater. Todo con el nombre del grupo (2026-12-23)

Decisión del dueño: «para que esté todo con el nombre del grupo, más no con el nombre de la persona». El grupo no
cambia cuando otra persona ocupa el lugar («Actualizar contacto»), así que lo de antes y lo de ahora se leen igual.

| Dónde | Cómo se nombra |
|---|---|
| Pastillas y banda «Viendo los leads de», desplegables de responsable y asesor, banda de Simplia «a nombre de», Leads por atender, Historial de leads, Aprobaciones, Rendimiento por asesor y tiempo de respuesta, «Consultar citas de otro asesor», el reparto («Repartir los leads de…») y la hoja del equipo de las plantillas de Excel | Por su **grupo** («Operador 1»). Sin grupo, por su nombre; en lo fechado, el de su momento |
| Lo que se escribe en `responsable` (cita, venta, venta manual, importación y el reflejo del asesor en Chatwoot) | El grupo. Lo guardado antes con el nombre o el correo se sigue reconociendo |
| Ajustes → Actividad | «Operador 1 · Lukas»: el grupo y la persona, porque el grupo pasa de una a otra |
| Ajustes → Equipo | La persona y su correo, para saber quién es quién |

**Cómo está hecho.** Navegador: `memberGroupLabel` y `memberLabelFor` (`src/domain/team/memberGroups.ts`) y
`useOrganizationMembers().memberLabel(userId, nombreDeLaLista)`; las listas del servidor siguen trayendo el id y el
nombre, y el navegador los traduce (`useLeadsToAttend`, `LeadHistoryTable`, `useTeamPerformance`,
`useLeadAvailabilityRequests`, `OtherAdvisorAppointmentsPanel`). Servidor: `_shared/member-group-names.ts`
(`memberGroupNames`, filtrado por negocio y sin filtrar por estado, porque quien salió conserva su grupo), que usan
`memberDisplayName` (`_shared/lead-workflow-executor.ts`), `team()` de `_shared/lead-bulk-executor.ts`, `list_approvals`
de `lead-workflow-api`, `lead-availability-api` y `_shared/lead-assignment.ts`. «Responsable» busca solo entre los
activos (`findResponsibleMember` prefiere al activo): «Operador 1» es de quien lo ocupa hoy. En Excel, el grupo solo
(«Operador 2») identifica al responsable (`resolveResponsible`). Guarda: `tests/features/memberGroupLabels.test.mjs`.

**Límites conocidos.**
- `responsable` es texto: las citas y ventas de antes del 2026-12-23 dicen el nombre de la persona y las nuevas el
  grupo. «Desempeño por responsable», los reportes programados y `ai-reporting` agrupan por ese texto, así que durante
  un tiempo la misma persona aparece dos veces (su nombre y su grupo). No se reescribió el pasado: es un atributo de
  Chatwoot por conversación y una migración tocaría cada lead.
- Renombrar un grupo cambia al instante todo lo que se lee por id; el `responsable` ya escrito conserva el nombre
  viejo del grupo.

**Arreglo de paso:** `user_profiles.email` no seguía a `auth.users` cuando alguien cambiaba su correo, así que el
equipo veía el viejo. Ahora lo sincroniza el disparador `on_auth_user_email_changed` (`public.sync_user_profile_email`),
y la migración corrigió una vez los que ya diferían.

Migración `20261223120000_member_identity_history.sql`. Guardas: `memberIdentityHistory.test.mjs` (PGlite: relleno,
versiones, sincronía de correo, permisos), `memberIdentity.test.mjs` (resolución y paridad) y
`teamIdentityActions.test.mjs` (guardas de cada acción, token con hash, un GET nunca confirma).

**Al subir a producción** (hoy solo en pruebas, desde el 2026-12-23): (1) `npx supabase db push --remote --yes` con `20261223120000`; (2) desplegar `member-email-change-confirm` con `--no-verify-jwt` (la primera vez no hay `verify_jwt` vivo que leer) y redesplegar `invite-organization-member` y `lead-workflow-api` con su `verify_jwt` vivo; (3) cuando la tabla exista en producción y se refresque la foto `tests/features/cloneCatalog.*.json`, decidir en `TABLE_PLAN` (`scripts/pruebas/clone-plan.mjs`) `public.organization_member_email_changes` (se omite: lleva tokens de un solo uso). `public.user_identity_history` no tiene `organization_id` y cuelga de `auth.users`: no se copia. La copia escribe con `session_replication_role = replica`, así que el disparador no corre y los copiados quedan sin versiones; la pantalla usa entonces el nombre de hoy (`memberNameAt` cae al actual), que es lo mismo que el relleno daría.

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
(`can_access_organization_data` → `is_organization_member`, ciega al rol). El asesor ve el Listado completo
desde el 2026-12-15 (solo lectura en la interfaz), así que esta política ya no es un límite que se esté intentando
cerrar: lo que sí recorta el servidor es su bandeja y su historial (`leads_to_attend`, `lead_history`).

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
- **Simplia actúa como el administrador que elige** (decisión del dueño, 2026-12-27, TXT «Acciones dentro del
  sistema»: «igualito que admin del negocio», nada a nombre de Simplia). Simplia no es del equipo, así que arriba,
  en la banda, dice «Mis cambios quedan a nombre de: [administrador]» (`ActingForMemberSelect`, guardado en memoria
  en `adminViewContext`).
  - **A quién lista:** solo **Propietario, Administrador y Administrador de proyecto** activos
    (`actingForCandidates`, `src/domain/team/actingFor.ts`), por su grupo y con el Propietario primero. Nunca un
    asesor, marketing ni un lector. El Propietario va porque en los 9 negocios es el único administrador
    (`BANDEJAS_Y_APROBACIONES.md` §1): sin él, la lista quedaría vacía.
  - **Viene elegido:** el Propietario, o el primer administrador si no hay (`defaultActingFor`,
    `useActingForCandidates`). No hace falta tocar la banda para empezar, y nada queda a nombre de Simplia.
  - **Un negocio a la vez:** el elegido guarda su `organizationId` y el encabezado solo viaja al negocio que se
    mira: el de la vista o el del onboarding abierto (`setOnboardingAdminScope`). «Volver al portal» lo suelta.
  - **Sobre un lead de un asesor**, las acciones de las bandejas siguen contando para ese asesor
    (`decideLeadActorForLead`), igual que cuando lo hace un administrador del negocio.
  - **Sin aprobaciones ni 2FA dentro:** el servidor trata a Simplia como administrador (`caller.isLeadAdmin`); el
    código 2FA se pide una sola vez, al entrar.
  - **Cómo viaja:** el navegador manda `x-acting-for-user` **solo** a `chatwoot-proxy`, `onboarding-bre-api`,
    `lead-workflow-api` y `rpc/save_manual_sale_v2`. Otra función rechazaría el preflight de CORS; lo comprueba
    `tests/features/actingForHeaderScope.test.mjs`.
  - **Qué hace el servidor:** decide con `_shared/lead-actor.ts`. Sin miembro, una escritura sobre un lead da
    **409**; un asesor, alguien inactivo o un encabezado enviado por quien no es Simplia, **403** («Elige a un
    administrador activo del negocio: esa persona no lo es.»). Las funciones filtran por `ACTING_FOR_ROLES`, y las
    RPC con `public.lead_acting_for_member` (migración `20261227120000`, 42501). Las lecturas nunca se bloquean.
  - **Aprobaciones:** Simplia decide a nombre del administrador elegido. `decided_by` es ese administrador y quién
    pulsó queda en `lead_approval_requests.decided_actor_user_id`; lo aprobado sigue contando para quien lo pidió.
  - **Configuración inicial:** «Ver onboarding» también muestra la barra (`OnboardingAdminBar`, con «Volver al
    portal»), y cada cambio queda en Actividad «Simplia, en nombre de [administrador]»
    (`AUDITORIA_ACCIONES_NEGOCIO.md`).
  - **Qué se guarda:** a los dos. Quien pulsó va en `actor_user_id`, y el miembro en `on_behalf_of_user_id`, en
    `lead_human_replies.user_id` (con quien pulsó en `recorded_by_user_id`) y en
    `lead_appointment_status_events.created_by`. Actividad muestra «Simplia, en nombre de Paolo», y las métricas
    cuentan al miembro.
  - **En la pantalla:** el «Responsable» automático también usa ese nombre. Sin elegir, la app avisa antes de
    intentar nada (`ensureActingForMember`).
  - **Qué no lo pide:** campañas, Equipo y Notificaciones, que quedan en Actividad a nombre de Simplia. Lo del
    asistente (onboarding y «Configuración del asistente») sí, porque pasa por `onboarding-bre-api`.
- **La venta manual ya no confía en el navegador:** `cw.save_manual_sale_v2` usa `auth.uid()` (o el miembro
  elegido), no el `p_user_id` que manda el cliente, y deja su fila en Actividad. Desde la fase 7 la llama
  `lead-workflow-api` con `service_role` (sin `auth.uid()`), y el `p_user_id` es el responsable al que se le cuenta.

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
invite de Auth — esa clave que faltaba era toda la causa. Se corrige después con «Editar nombre y correo»
(acción `set_member_display_name`, §1 ter), que comprueba que la persona sea del propio equipo (sin esa comprobación,
un administrador podría renombrar a cualquier usuario de la plataforma, porque la función corre con
`service_role`), o la persona misma desde Ajustes → Cuenta. Cada cambio deja una versión en
`public.user_identity_history`: lo fechado conserva el nombre de su momento.

## 4 bis. Disponible / No disponible, desde Conversaciones

En Conversaciones, quien recibe leads ve **«Disponible para recibir leads»**. No disponible, el reparto no le da ningún
lead nuevo (vacaciones, enfermedad).

**Apagarlo no es directo** (decisión del dueño, 2026-12-01): abre «Pedir dejar de recibir leads» y la solicitud
llega a los administradores dentro de la app, en el módulo **Aprobaciones → Disponibilidad** y su contador (sin correo, desde 2026-12-15); el aviso de Conversaciones solo lleva a esa pestaña. Mientras nadie la apruebe sigue disponible, y la puede
cancelar. Al aprobar, el administrador reparte sus «Leads por atender» entre otros asesores y él queda No disponible; si
no la aprueba, lo ve junto a su interruptor. **Prenderse sí es directo** (RPC `set_my_lead_availability`, que solo
toca `available` y solo la fila de quien llama). Peso, turno y productos los decide el dueño en Ajustes → Equipo →
«Reparto». Reglas completas: [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](./REPARTO_DE_LEADS_POR_PRODUCTO.md) §2 bis.

## 4 ter. «Responsable» de una cita o una venta, y lo que se puede marcar a mano (2026-12-01)

- **Lo que uno registra cuenta para uno.** Al marcar «Cita agendada» o «Venta exitosa» (Seguimiento o
  Conversaciones) y en la venta manual, el atributo `responsable` del lead queda con el **grupo** de quien lo
  registra («Operador 1»; sin grupo, su nombre; §1 quater). El formulario manda el id y el servidor escribe el
  grupo. Eso es lo que leen hoy «Desempeño por responsable», los reportes y las exportaciones.
  - Si el negocio pide el campo «Responsable», ahora es **opcional** y viene **prellenado** con quien registra.
    Vacío = quien registra.
  - El estándar (`DEFAULT_TAG_CONFIG`) **no** lo pide, y aun así se pone (`buildWorkflowFieldPayload`).
  - Un «Responsable» vacío nunca se envía como `""`, porque borraría el que el lead ya tenía.
  - **Desde el 2026-12-15 es un desplegable** de personas del equipo (`ResponsableSelect`), no texto libre: se
    guarda el nombre de la persona elegida. Un texto de antes que no coincide con nadie se muestra tal cual.
  - **Simplia en «Entrar como administrador» no es miembro**: se pone el nombre del miembro que eligió en la
    banda (§3 bis), nunca el de Simplia.
- **Seguimiento ya no tiene «Cambiar estado» ni «Cita agendada»** (2026-12-15): una cita humana se registra con
  «Resuelto» en Leads por atender, y las dos tablas actúan con `lead-workflow-api` (el asesor pide, el administrador
  decide; `docs/operacion/BANDEJAS_Y_APROBACIONES.md` §5).
- **El menú «Cambiar estado» (el que queda fuera de Seguimiento) no ofrece `cita_agendada` ni `seguimiento_humano`** (`manualStageLabels`,
  `leadActionQueueModel.ts`). Las pone solo el sistema:
  - `cita_agendada`, los nodos de reserva del asistente; una persona usa `cita_agendada_humano`, que pide
    fecha y hora;
  - `seguimiento_humano`, Campañas → Seguimiento automático y la importación de Excel.

  El resto, también `interesado`, se sigue pudiendo poner. Una etiqueta del sistema que el negocio eligiera como
  destino de su flujo humano se conserva. Comprobado en producción el 2026-12-01: ninguno lo tiene así.
  `mergedLabels` no se filtra, porque alimenta el panel de Simplia que elige las etiquetas de la cola.

## 5. Lo que sigue bloqueado

- **Registrar una venta manual e importar leads: solo un administrador** (decisión del dueño, 2026-12-26). Escriben
  `monto_operacion` y alimentan Meta CAPI. El asesor **sabe que existen**: en la cabecera del Listado ve «Importar
  leads» y «Registrar venta manual» con candado y la línea «Solo un administrador puede importar leads o registrar una
  venta manual. Si lo necesitas, pídeselo a uno.», pero no abren nada ni crean una solicitud. El servidor lo cumple
  igual: `lead-workflow-api` (`manual_sale`, `import_leads`) le responde 403 y `cw.save_manual_sale_v2` solo la ejecuta
  `service_role`. Las solicitudes que un asesor dejó pendientes antes de este cambio se siguen decidiendo en
  Aprobaciones. Su «Registrar venta» en una cita propia del Historial no cambia. Marketing y el lector no ven nada.
  Detalle: [`BANDEJAS_Y_APROBACIONES.md`](./BANDEJAS_Y_APROBACIONES.md) §5, «Importar leads y Venta manual».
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
| `src/features/conversations/components/AdvisorViewBand.tsx` | La banda «Viendo los leads de: Operador 1» (administradores) |
| `src/hooks/useQueueAssignments.ts` | El mapa de asignaciones, los asesores y con quién arranca la vista |
| `public.lead_assignment_advisors(uuid)` (mig. `20261127130000`) | Los asesores del equipo, no solo quien ya tiene un lead |
| `src/shared/conversation/conversationsView.ts` | Las vistas (las tres, para todos) y con cuál abre cada quien (`resolveConversationsView`) |
| `src/domain/conversation/leadViewActions.ts`, `leadActionForms.ts`, `src/domain/lead/leadHistoryFilters.ts` | Qué se ofrece por vista y rol (usa `decideLeadWorkflowRoute`), los formularios de «Resuelto» y «Registrar venta», y el filtro del Historial |
| `src/features/conversations/components/LeadConversationDialog.tsx`, `LeadWorkflowActionsPanel.tsx`, `LeadActionDialogs.tsx`, `OtherAdvisorAppointmentsPanel.tsx` | La ventana con sus subpestañas, las acciones, sus formularios y la consulta de otro asesor |
| `public.search_human_appointments` (mig. `20261216125000`) | La consulta de citas de otro asesor |
| `tests/features/conversationsScreens.test.mjs`, `searchHumanAppointmentsSql.test.mjs` | Guardas de las pantallas de la fase 5 |
| `public.leads_to_attend(uuid)` (mig. `20261201150000`; **v4 en `20261216100000`, construida y sin aplicar**) | «Leads por atender»: la v3 lee lo del motor más las asignaciones abiertas; la v4 lee la etiqueta viva `tiene_dudas`/`gestion_humana` y la asignación, sin lo que ya salió. Al asesor solo lo suyo |
| `public.lead_history(uuid, …)` y `public.lead_attend_outcomes` (mig. `20261201150000`; **v2 y `lead_history_entries` en `20261216100000`**) | «Historial de leads»: cómo salió cada lead y quién lo gestionó. La v2 lee `lead_history_entries` (con etiqueta de salida, monto y fecha) más lo que `lead_attend_outcomes` siga recibiendo; las acciones nuevas van por `lead-workflow-api` (`BANDEJAS_Y_APROBACIONES.md` §5) |
| `public.send_lead_to_history`, `public.assign_lead_to_member`, `public.close_lead_to_history` | Funciones de la pantalla anterior; la app ya no las llama (las acciones van por `lead-workflow-api`). `close_lead_to_history` sigue siendo la salida que deja `chatwoot-proxy` desde Seguimiento |
| `src/features/conversations/components/LeadsToAttendTable.tsx`, `LeadHistoryTable.tsx` | La bandeja y el historial |
| `tests/features/leadHistoryScope.test.mjs` | Guarda: el recorte por rol vive en el servidor, las salidas cierran la asignación, «a nombre de» se lee en cada RPC |
| `src/hooks/useOrganizationMembers.ts` | Los nombres del equipo, el de quien registra («Responsable») y las opciones del desplegable de responsable |
| `public.organization_member_groups`, `organization_members.group_id` (mig. `20261208120000`) | Grupos del equipo; una persona activa por grupo (`organization_members_active_group_key`) |
| `public.replace_group_member` (mig. `20261208120000`) | «Actualizar contacto»: la persona nueva toma el lugar, los leads por atender y el reparto de la anterior |
| `src/domain/team/memberGroups.ts` | Grupo libre, nombre válido, el nombre por grupo (`memberGroupLabel`, `memberLabelFor`), «grupo · nombre · correo» de Actividad y el orden del desplegable |
| `src/features/team/components/TeamGroupsCard.tsx`, `ReplaceMemberDialog.tsx`, `MemberGroupDialog.tsx` | Tarjeta «Grupos», «Actualizar contacto» y elegir grupo (asignar o devolver acceso) |
| `public.user_identity_history`, `organization_member_identity_history`, `set_my_display_name`, `set_member_display_name_as`, `organization_member_email_changes` (mig. `20261223120000`) | La historia de nombre y correo, su lectura, el nombre propio, el del administrador y las solicitudes de cambio de correo (§1 ter) |
| `src/domain/team/memberIdentity.ts` ↔ `supabase/functions/_shared/member-identity.ts`, `src/hooks/useMemberIdentityHistory.ts` | El nombre de su momento (copia exacta) y el hook que lo trae |
| `src/features/team/components/EditMemberIdentityDialog.tsx`, `src/pages/ConfirmEmailChangePage.tsx`, `supabase/functions/member-email-change-confirm/` | «Editar nombre y correo», la página pública y la función que confirma el correo nuevo |
| `tests/features/teamGroups.test.mjs` | Guarda: una persona por grupo, llave que no rompe el borrado de negocios, el anterior sale antes de que entre el nuevo, invitar sin grupo se rechaza en el servidor |
| `supabase/functions/chatwoot-proxy/leadActions.ts` | Qué acción sobre un lead es cada petición |
| `tests/features/advisorScope.test.mjs` | Guarda: «Todas» nunca esconde un lead sin asignar, y el resumen no lleva datos del cliente |
| `tests/features/leadsToAttendFilters.test.mjs` | Guarda: la banda del administrador filtra «Leads por atender» por el asesor asignado |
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
