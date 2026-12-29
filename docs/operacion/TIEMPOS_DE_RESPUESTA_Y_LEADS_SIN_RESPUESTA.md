# Tiempo de respuesta del asesor y desempeño por responsable (Operación)

| Campo | Valor |
|---|---|
| Documento | Cómo mide Operación al asistente y a cada persona del equipo |
| Versión | 2.5 |
| Fecha | 2026-12-29 |
| Estado | 🟢 Vigente. Las respuestas de personas se registran desde el 2026-11-26 (`lead_human_replies`); las acciones con nombre, desde el 2026-12-01. El recordatorio al asesor (§8) está en producción desde el 2026-12-29 |
| Decisión del dueño | 2026-12-01 (texto y audio tras la reunión con Metrovalores): el tiempo de respuesta sale de Seguimiento y va a **Operación**, después de las 3 tarjetas de arriba y antes de «Desempeño por responsable». Vista **General** (promedio de todos) y **Por asesor**: respondidos, sin responder (incluye lo que solo respondió el asistente) y tiempo promedio desde que se le asigna o se le envía el aviso por correo. Una lista desplegable con los casos que llegan a un asesor **en ese negocio**, armada sola. **Nunca mencionar Chatwoot** en esa tarjeta. «Desempeño por responsable»: primero el asistente, con el nombre del negocio, y después cada miembro invitado |

### Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-26 | Dos tarjetas en Seguimiento: dos relojes (espera del cliente / tiempo del asesor) y tres cubetas |
| 1.1 | 2026-12-01 | Las tarjetas salen de Seguimiento |
| 2.0 | 2026-12-01 | Rehecho en Operación: un reloj desde la asignación, respondidos / sin responder, casos del negocio y desempeño por persona desde la base |
| 2.1 | 2026-12-24 | §8 «Recordatorio al asesor»: correo al asesor asignado por un lead sin respuesta tras N horas de su turno, por origen. **En pruebas, pendiente de «a producción»** |
| 2.2 | 2026-12-25 | §8, tres arreglos de la revisión de Codex (PR #146): el recordatorio se reclama antes de enviar (`sending`), lo que aún no vence se aparta hasta su próxima revisión (`lead_attend_reminder_checks`) y las horas de turno ya no se cortan a 60 días |
| 2.3 | 2026-12-25 | §9: desplegado en pruebas y encendido con 1 hora en Test 100 y Prodeseg Test; falta la QA |
| 2.4 | 2026-12-26 | §8.3: el recordatorio dice cuánto le queda a la ventana de respuesta del canal, o qué hacer si ya cerró (`replyWindowLine`) |
| 2.5 | 2026-12-29 | §8 en producción desde el 2026-12-29 (primer latido 20:41 UTC); las dos tablas del recordatorio se omiten en la copia de negocios a pruebas |

## 1. Qué muestra Operación

En este orden, debajo de las 3 tarjetas de arriba (tiempo promedio de la conversación, leads sin respuesta, leads
con responsable):

1. **Tiempo de respuesta del asesor** (`AdvisorResponseTimeCard.tsx`).
   - **General:** tiempo promedio de respuesta de todo el equipo, respondidos «X de Y» con su % y sin responder.
   - **Por asesor:** Asesor · Asignados · Respondidos · Sin responder · Tiempo promedio desde la asignación. La
     fila «Sin asignar» va al final.
   - **«Ver los casos que llegan a un asesor en tu negocio»**: lista desplegable armada sola (§4).
2. **Desempeño por responsable** (`TeamPerformanceTable.tsx`):
   - **Primero, el asistente**, como «Asistente · {negocio}»: leads del período, sin respuesta, citas que agendó
     él (`cita_agendada`) y conversión.
   - **Después, cada miembro del equipo**, de cualquier rol: leads asignados, sin responder, acciones sobre
     leads, citas (`schedule_human_appointment`), ventas (`register_sale` + `record_manual_sale`) y conversión
     (citas ÷ asignados).
   - Si hay leads sin asesor, un aviso ámbar remite a Ajustes → Equipo.

Las dos respetan el selector de fechas del dashboard: son una medición, no una cola de trabajo. Las ve quien ve
Operación (dueño, `company_admin`, `project_admin`, `viewer`, Simplia). Un asesor no las ve, porque son el
desempeño de sus compañeros.

## 2. Cuándo un lead cuenta para un asesor

- **Es suyo cuando se le asigna** (`lead_assignments`):
  - por el **reparto** al derivar, o al pasar a `seguimiento_humano` (`REPARTO_DE_LEADS_POR_PRODUCTO.md`);
  - o porque lo **tomó**: era «Sin asignar» y fue el primero en atenderlo (`assigned_by = 'claim'`,
    `PERFILES_DE_ASESOR_EN_LA_APP.md` §3 bis).
- **Atender el lead de otro no se lo quita:** queda en Actividad como `atendio_lead_ajeno`.
- **Citas, ventas y acciones cuentan para quien las registra.** Si fue Simplia a nombre de un miembro, cuentan
  para el miembro (`on_behalf_of_user_id`).

## 3. Cómo se mide

| Dato | Regla |
|---|---|
| Asignados | Filas de `lead_assignments` con `assigned_at` en el rango |
| Respondidos | Hay una fila en `lead_human_replies` (una persona respondió desde la app) **después** de la asignación. Cuenta la de cualquier persona del equipo: lo que importa al cliente es que alguien le contestó |
| Sin responder | El resto. **Incluye los que solo respondió el asistente** (decisión del dueño) |
| Tiempo promedio | Desde `assigned_at` (≈ el aviso por correo) hasta esa primera respuesta. **Excluye los *claims***: el lead pasó a ser suyo al responder, y medirían ~0 s a su favor |
| General | La fila `total` de la base: promedio sobre **todas** las muestras, nunca el promedio de los promedios por asesor |
| Sin muestras | «Sin datos», nunca «0 s» |

`assigned_at` no se sobreescribe mientras la asignación siga abierta (`assign_lead_to_advisor` retorna antes). Un
traspaso sí lo reinicia, y eso es correcto: el reloj del asesor nuevo empieza cuando lo recibe.

**Lo que se dejó de medir, y por qué.** La versión 1.0 tenía dos relojes:
- la espera del cliente, desde que el motor derivó;
- el tiempo del asesor, desde la etiqueta de cola o la asignación.

Además separaba lo que respondió el asistente en una tercera cubeta. El dueño pidió una sola medida que se
entienda: la del asesor desde que se le asigna, con el asistente dentro de «sin responder». La espera del cliente
antes de que alguien tome el lead se ve hoy en la columna «Espera» de Conversaciones → Leads por atender.

## 4. Los casos que llegan a un asesor

`buildHandoffCases` (`src/domain/bre/handoffCases.ts`) lee el árbol publicado (`public.handoff_cases` →
`bre.prompt_versions.qualifying_tree_snapshot`) y arma, sin modelo:

- **Cada ruta del árbol que termina en «pasar al equipo»** (`enumerateQualifyingRoutes`), escrita como «Pregunta →
  «respuesta» · …», e indicando si antes pide los datos.
- **La oferta de contacto**, si el negocio la encendió (`offerContactEnabled`).
- **Los casos del motor, en todo negocio:**
  - pide hablar con una persona;
  - acepta «¿desea que le avise?»;
  - el asistente le prometió que una persona lo contactaría (`model_promised`);
  - el asistente falló (`model_failed`);
  - no se guardó su reserva (`booking_failed`);
  - sin versión publicada, toda petición de una persona (`handoff_no_engine`).

Cada caso coincide con un correo real del despachador al asesor y al negocio. «Fuera de horario» no está: no
avisa por correo, solo aparece en Leads por atender. La prueba `tests/domain/handoffCases.test.mjs` recorre los
árboles reales de todos los negocios y falla si la lista menciona Chatwoot.

## 5. De dónde sale «quién respondió»

`public.lead_human_replies` (migración `20261126160000`), escrita por **`chatwoot-proxy`** tras un envío exitoso:
es el único punto del sistema que sabe qué persona pulsó enviar. Desde la fase 2 guarda a quien se acredita
(`user_id`, el miembro aunque haya escrito Simplia a su nombre) y a quien envió de verdad (`recorded_by_user_id`).
El insert no bloquea el envío, y las notas privadas no cuentan.

Límites (documentados aquí, no en la tarjeta, que no nombra la herramienta de mensajería):
- Una respuesta escrita fuera de la app no queda registrada, y cae en «sin responder».
- No hay datos anteriores al 2026-11-26. La tarjeta dice «Datos desde el 26 de noviembre de 2026».

## 6. Hallazgos negativos (lo que NO funcionó, con la evidencia)

1. **«El primer mensaje saliente después de derivar» NO mide a una persona.** Medido en producción el
   2026-11-26 sobre Prodeseg Test: 22 leads derivados, 5 con saliente posterior, mediana **1,5 min**. Ese mensaje
   es el del propio asistente («Ya le avisé a nuestro equipo…»), que no se calla al derivar.
2. **Los mensajes no dicen quién respondió.** Todas las respuestas salen con el único token de Chatwoot del
   negocio. En `cw.messages_v2` los salientes públicos traen `sender_type` **NULL** y hay **un solo `sender_id`**
   por negocio (Prodeseg: 60 salientes, un remitente). Asistente, campañas y cada asesor son indistinguibles.
3. **Descontar los mensajes del asistente cruzando con `public.n8n_chat_histories` no sirve.** De 27 salientes
   posteriores a una derivación en Prodeseg Test, ese cruce identifica **5**. Los otros 22 son líneas de
   plantilla que n8n pega directamente. (Y el texto va en `message->'data'->>'content'`, no en `content`.)
4. **`cw.conversations_current_v2.last_incoming_message_at` y `last_outgoing_message_at` están declaradas pero
   nadie las escribe**: son siempre NULL.
5. **`getFirstResponseSeconds`** mide `first_reply_created_at - created_at`, la primera respuesta de la
   conversación, que en un lead atendido por el asistente es la del asistente. Sirve para la tarjeta de arriba
   («Tiempo promedio de respuesta» de la conversación), no para medir a una persona.
6. **`buildOwnerPerformance`** agrupa por un **nombre de texto libre** (`responsable` ‖ `meta.assignee.name`) que
   no se puede enlazar con un usuario. Por eso «Desempeño por responsable» sale ahora de la base. La función se
   conserva porque la usan las exportaciones.
7. **`slaPercentage` es un `0` fijo** en `operationalMetrics.ts`, sin consumidor. No rellenarlo de pasada.
8. **La primera migración de esta fase no borró `followup_response_metrics`**: usó la firma de su primera
   versión, `(uuid, text[], integer)`, y la viva tenía rango de fechas. El `drop … if exists` no falla y no hace
   nada. Lo corrigió `20261201131000`. **Antes de borrar una función, lee su firma viva**
   (`pg_get_function_identity_arguments`).
9. **El generador de tipos cambió de formato a mitad de esta fase** (2026-12-01): la API de Supabase empezó a
   emitir `NonNullable<Json>`, `ComputedFields` y `Args: Record<PropertyKey, never>`, y con eso 12 funciones
   fallaban `deno check`. Fijar la versión de la CLI no sirve: con `--linked` el formato lo decide el servidor.
   `scripts/gen-database-types.mjs` lo normaliza al formato versionado (`scripts/database-types-normalize.mjs`,
   guarda `tests/features/databaseTypesFormat.test.mjs`) y aborta si aparece algo que no sabe normalizar.

## 7. Dónde vive

| Pieza | Qué hace |
|---|---|
| `public.lead_human_replies` (mig. `20261126160000`, `recorded_by_user_id` en `20261201120000`) | Quién respondió y cuándo. Nunca se purga por antigüedad |
| `public.team_lead_performance(uuid, timestamptz, timestamptz)` (mig. `20261201130000`) | Una fila por miembro, más `total` y `unassigned` |
| `public.handoff_cases(uuid)` (mig. `20261201130000`) | Árbol publicado, nombre del negocio y si el asistente está encendido |
| `src/domain/dashboard/teamPerformance.ts` | Separar, ordenar y nombrar las filas; la fila del asistente. Puro |
| `src/domain/bre/handoffCases.ts` | Los casos del negocio. Puro |
| `src/infrastructure/supabase/TeamPerformanceClient.ts` | Las dos RPC |
| `src/features/dashboard/hooks/useTeamPerformance.ts` | Carga, con el rango del dashboard |
| `src/features/dashboard/components/AdvisorResponseTimeCard.tsx` y `TeamPerformanceTable.tsx` | Las dos tarjetas |
| `assistantAppointmentsCount` (`operationalMetrics.ts`) | Citas del asistente (`cita_agendada`, también en el historial) |
| `tests/domain/teamPerformance.test.mjs`, `tests/domain/handoffCases.test.mjs` | Guardas |

## 8. Recordatorio al asesor

> **Estado: en producción desde el 2026-12-29** (en pruebas desde el 2026-12-25): migración `20261225100000` y función
> `lead-attend-reminder-sweep`, cuyo primer latido en producción fue el 2026-12-29 a las 20:41 UTC. Cada negocio lo
> enciende en Ajustes → Notificaciones: está apagado por defecto y encenderlo nunca es retroactivo.

**Decisión del dueño (2026-12-24):**
- Un correo al **asesor asignado** cuando un lead de su bandeja de «Leads por atender» lleva **N horas de su turno**
  sin que nadie le responda desde la app. **Solo al asesor:** nunca a los administradores ni a otros asesores.
- **N es una por negocio**: horas enteras, de 1 a 72; por defecto 2. El recordatorio viene **apagado**.
- El negocio elige con casillas de qué **origen** tienen que venir los leads.
- **Un solo recordatorio por asignación.** Si al lead lo reasignan, es otra asignación y su reloj empieza de cero.

Lo configuran el dueño y el administrador del negocio (la misma regla de escritura que el resto de
Notificaciones) en **Ajustes → Notificaciones →
Recordatorio al asesor** (`AttendReminderCard.tsx`), que explica en pantalla qué es cada origen. Guardar queda en
**Actividad** como «Cambió el recordatorio al asesor de leads sin responder» (`set_attend_reminder`). Lo escribe un
disparador de la base, `log_attend_reminder_settings_change`, porque la pantalla guarda directo por PostgREST.

### 8.1 Los orígenes

Cada asignación guarda de dónde vino, en `lead_assignments.origin`:

| Código | En pantalla | De dónde sale |
|---|---|---|
| `assistant_handoff` | Derivado por el asistente | La derivación del asistente reparte con `assigned_by = 'auto'`. `assignLeadOnHandoff` (`_shared/lead-assignment.ts`) pone el origen si la base no lo llenó |
| `followup_queue` | Cola de seguimiento humano | Sale de Seguimiento: tomar o asignar desde la Cola (`request_follow_up`, `assign_follow_up`, `send_to_my_tray`), responder a una campaña con asesor (`campaign-advisor-routing.ts`) o venir en una importación de Excel (`lead-bulk-executor.ts`, `lead-import-merge.ts`) |
| `admin` | Enviado por un administrador | «Enviar a un asesor», asignar desde el Listado, aprobar que un asesor pida un lead o regresar un lead del Historial a mano. El disparador lo lee de `assigned_by = 'admin'` |
| `transfer` | Traspaso | Aprobar una ausencia y repartir sus leads (`approve_lead_availability_request`) o «Actualizar contacto» (`transfer_lead_assignments`). El disparador lo lee de `assigned_by = 'transfer'` |
| `claim` | Tomado por el asesor | El asesor tomó un lead sin dueño al registrar una cita o una venta (`claim_lead_on_action`). **Apagado por defecto** |

- **Cómo se llena.** El disparador `lead_assignments_fill_origin` copia `admin`, `transfer` y `claim` de
  `assigned_by`. Cuando la fila pasa a ser **otra** asignación (otra fecha, otra persona, otro `assigned_by` o se
  reabre) y nadie dijo el origen, lo limpia. Lo que `assigned_by` no distingue lo pone quien asigna, justo después y
  como mejor esfuerzo, con `markAssignmentOrigin` (`_shared/assignment-origin.ts`). En `lead-workflow-api`, el
  origen de cada acción sale de `assignmentOriginForLeadAction`. **Ninguna función SQL cambió de firma.**
- **Regreso automático del Historial** (el cliente volvió a escribir): conserva el origen que tenía la asignación.
- **Filas sin origen** (todas las anteriores a esta migración, y las de un reparto `auto` que nadie marcó): se leen
  con `public.lead_assignment_effective_origin`, espejo de `effectiveAssignmentOrigin`. `admin`, `transfer` y
  `claim` salen de `assigned_by`, y `auto` cuenta como «Derivado por el asistente», que es como nacían. No hubo
  relleno masivo: la migración no reescribe `lead_assignments`.

### 8.2 Cuándo llega

El cron `lead-attend-reminder-sweep` corre cada 15 min, en los minutos 11, 26, 41 y 56. Es el residuo 1 mod 5. Los cinco residuos ya
tienen un job HTTP de 5 min, y este comparte minuto solo con `provider-status-chatwoot`, una sonda liviana. Nunca
el residuo 2: es el de `reconcile-chatwoot-inventory`, el más pesado
([`CONFIABILIDAD_CRON_Y_SOPORTE.md`](./CONFIABILIDAD_CRON_Y_SOPORTE.md) §10). `public.attend_reminder_candidates` trae una
asignación si cumple todo esto:

- el negocio tiene el recordatorio encendido y el origen de la asignación está marcado;
- la asignación está abierta y tiene asesor;
- el asesor es miembro **activo** y está **Disponible** (`organization_member_lead_settings.available`; sin fila,
  disponible);
- la conversación sigue en «Leads por atender»: etiqueta viva `tiene_dudas`/`gestion_humana`, sin entrada abierta
  en el Historial y sin salida (`lead_attend_outcomes`) desde esta asignación;
- **nadie le respondió desde la app desde que se asignó** (`lead_human_replies.replied_at >= assigned_at`, el mismo
  predicado de `leads_to_attend`). Lo que respondió solo el asistente no cuenta como respuesta, igual que en §3;
- todavía no tiene un recordatorio reclamado, enviado u omitido de esta asignación, y lleva menos de 3 intentos
  fallidos;
- no está apartada: si un barrido anterior la encontró sin vencer, no vuelve hasta su `check_after` (abajo);
- ya pasaron N horas **corridas** desde que empezó el reloj. Es un filtro barato: las horas de turno nunca suman
  más que las corridas.

Las **horas de turno** las cuenta la función con `src/domain/assignment/attendReminder.ts`, copia exacta en
`_shared/attend-reminder.ts`:

- **Turno del asesor** (`organization_member_lead_settings`), con el huso de `bre.agenda_configs.timezone`.
  `tests/domain/attendReminder.test.mjs` comprueba que el cálculo coincide con `isOnWeeklyShift` de
  `weeklyShift.ts`, instante por instante.
- **Si no tiene turno**, o lo tiene cargado sin ningún día usable: el horario de la **agenda del negocio**
  (`weekly_hours`).
- **Si tampoco hay agenda:** horas corridas.
- **Nada se descarta por antiguo.** Hasta dos semanas se cuentan exactas, de límite en límite. Más que eso: el
  horario se repite cada semana, así que las semanas completas cuentan como una semana contada por su número, y la
  última o las dos últimas se cuentan exactas. Así un turno de una hora a la semana igual llega a un plazo de 72
  horas. Un cambio de horario de verano dentro de esas semanas mueve la cuenta como mucho una hora por cambio;
  Ecuador no tiene.

Además:

- **El reloj** empieza en el más tardío entre `assigned_at` y `attend_reminder_enabled_at`. Esa fecha la pone el
  disparador `attend_reminder_track_enabled_at` cada vez que se enciende: **encender el recordatorio nunca es
  retroactivo**.
- **No entran:** los leads importados sin conversación (id negativo), porque nadie puede responderles desde la app,
  y los contactos de prueba silenciosa (`simplia_prueba = silenciosa`), que quedan `skipped`.
- **Lo que todavía no vence se aparta.** El barrido guarda en `public.lead_attend_reminder_checks` el momento más
  temprano en que podría vencer (`nextAttendReminderCheckAt`): las horas de turno que le faltan, contadas como horas
  corridas desde ahora. El turno nunca corre más rápido que el reloj, así que ese momento nunca llega tarde, aunque
  el asesor cambie de turno. Hasta entonces no ocupa lugar en el lote de 300; si no, los más viejos sin vencer (un
  fin de semana de leads para asesores de lunes a viernes) llenaban cada lote y tapaban a los que sí vencieron, de
  cualquier negocio. Cambiar el plazo, o reasignar el lead, lo vuelve a mirar en el siguiente barrido. Como mínimo
  se vuelve a mirar a los 15 minutos, lo que tarda el cron.

### 8.3 El correo

`buildAttendReminderEmail` (`_shared/attend-reminder-email.ts`): Brand V2 con la marca del negocio, el mismo
remitente que el aviso de derivación (`operations`) y `sendSimpliaEmail`, que pasa por `guardOutgoingEmail` (en
pruebas solo a la lista blanca). Nunca menciona Chatwoot.

- **Un lead:** nombre, de dónde vino, cuánto lleva esperando («2 h 10 min de su turno», o «del horario de atención
  del negocio», o «corridas»), producto e ID. Botón **«Abrir conversación»** a
  `/?tab=chats&view=atender&conversation=<id>` (`leadsToAttendLink`, con `resolveAppBaseUrl()`).
- **Varios leads del mismo asesor en el mismo barrido** (un traspaso de 30 leads, por ejemplo): un solo correo con
  hasta 15 leads, cada uno con su enlace «Abrir conversación», y el botón «Abrir Leads por atender». Cada lead sigue
  recibiendo un único recordatorio; esto solo evita 30 correos seguidos.
- **Se reclama antes de enviar.** Cada recordatorio entra primero como `sending`, y el índice único parcial deja
  hacerlo a un solo barrido. El correo lleva solo lo que ese barrido reclamó, así que dos barridos a la vez nunca
  mandan el mismo recordatorio dos veces. Después del envío queda `sent`; si el envío falla, `failed`, que se
  reintenta en el siguiente barrido hasta 3 veces. Si el barrido se cae entre el reclamo y el cierre, la fila queda
  `sending`: puede o no haber salido, y no se reenvía sola (a lo sumo una vez, como el reclamo de una campaña).
- **La ventana de respuesta (2026-12-26).** Cada lead suma «Para responder:» (un lead) o una línea más en la lista
  (varios) con `replyWindowLine` (`_shared/lead-assigned-notice.ts`, la misma del correo «Tiene un lead nuevo»):
  «La ventana de WhatsApp cierra en 5 h: respóndale antes para no necesitar una plantilla.», o ya cerrada, «solo se
  le puede escribir con una plantilla aprobada» en WhatsApp y «Meta no permite escribirle hasta que el cliente vuelva
  a escribir» en Instagram y Facebook. Telegram y el sitio web no tienen ventana: no dicen nada. La regla de canales
  es la de Campañas (`campaign_channel_kind`/`campaign_channel_window_hours`), contada desde el último mensaje del
  cliente en `cw.messages_v2`; los datos los trae `public.lead_notice_context`. Si leerlos falla, el recordatorio
  sale igual, sin esa línea.
- Asesor sin correo o prueba silenciosa: `skipped`, directo, sin reclamo.

### 8.4 Dónde vive

| Pieza | Qué hace |
|---|---|
| Migración `20261225100000_recordatorio_asesor_leads_por_atender.sql` | Ajustes, `lead_assignments.origin`, `lead_attend_reminders`, `lead_attend_reminder_checks`, candidatos, Actividad y cron |
| `public.lead_attend_reminders` | Un renglón por intento: nace `sending` (el reclamo) y queda `sent` o `failed`; `skipped` se inserta directo. Cerrada a `anon`/`authenticated`; `service_role` inserta y solo actualiza para cerrar un reclamo. Único parcial (`assignment_id`, `assigned_at`) para `sending`/`sent`/`skipped`. **Nunca se purga por antigüedad**: es lo que impide un segundo correo. Borrar el contacto la lleva en cascada con su asignación |
| `public.lead_attend_reminder_checks` | Cuándo volver a mirar una asignación que aún no vence: una fila por asignación (`assignment_id` es la llave), con `assigned_at`, `threshold_hours` y `check_after`. Estado vivo, cerrada al navegador, cae en cascada con la asignación y el negocio |
| `public.attend_reminder_candidates(integer)` | Los candidatos, solo `service_role` |
| `supabase/functions/lead-attend-reminder-sweep/index.ts` | El barrido: `verifyServiceCaller`, latido (falla si falla cualquier recordatorio), `dryRun` para la sonda |
| `src/domain/assignment/attendReminder.ts` ↔ `_shared/attend-reminder.ts` | Orígenes, ajustes, turno y «¿ya toca?». Puro |
| `_shared/assignment-origin.ts` | `markAssignmentOrigin`, mejor esfuerzo |
| `src/features/settings/ui/sections/AttendReminderCard.tsx` + `OrganizationSettingsClient.ts` | La pantalla |
| `tests/domain/attendReminder.test.mjs`, `tests/features/attendReminderParity.test.mjs`, `tests/features/attendReminderSweep.test.mjs` | Guardas |

**Cómo se despliega:** `lead-attend-reminder-sweep` va **sin `verify_jwt`**, porque es de `SERVICE_CALLER_FUNCTIONS`;
un cambio en los `_shared` del recordatorio se redespliega también en `qualification-handoff-dispatcher`,
`lead-workflow-api`, `campaign-dispatch-worker` y `chatwoot-label-webhook` (son todas las que los importan; `publicar`
las calcula solo). Después, `node scripts/ops/probe-service-caller-auth.mjs --solo=lead-attend-reminder-sweep`. La copia
de negocios a pruebas (`scripts/pruebas/clone-plan.mjs`) **omite las dos tablas**: una es un registro de correos
enviados y la otra, una agenda de revisiones que el barrido rehace sola; ninguna es configuración.

### 8.5 Lo que se descartó

- **Un valor nuevo en `assigned_by`** (por ejemplo `followup`) para saber el origen. `assigned_by` lo comparan el
  reparto, el traspaso, el claim y las métricas, así que habría que tocar cada una de esas funciones. Una columna
  aparte (`origin`) no cambia nada de lo que ya funciona.
- **Rellenar el origen de las asignaciones viejas** con un `UPDATE`. Reescribiría `lead_assignments` entera y no
  aportaría nada: `assigned_by` ya dice lo mismo que el relleno pondría.
- **Contar las horas de turno en SQL.** El turno y la agenda tienen formas distintas, con husos y medianoche de por
  medio, y la regla ya existía en TypeScript (`weeklyShift.ts`). El SQL solo filtra con horas corridas, que nunca
  son menos que las de turno, y la función decide con la copia pura, que las pruebas comparan contra la original.
- **Un correo por lead siempre.** Un traspaso o una importación grande mandaría decenas de correos seguidos al
  mismo asesor; por eso, si vencen varios en el mismo barrido, van juntos (§8.3).
- **Cortar la cuenta a los últimos 60 días** para acotar el costo. Un turno de una hora a la semana con plazo de
  24 horas nunca vencía: como mucho sumaba 9 horas (revisión de Codex en el PR #146). Multiplicar las semanas
  completas acota el costo igual, sin perder horas.
- **Registrar después de enviar.** Dos barridos a la vez mandaban el mismo correo antes de que el índice único
  rechazara el segundo registro (revisión de Codex en el PR #146). Por eso se reclama antes (§8.3).
- **Paginar los candidatos en cada barrido**, en vez de apartar lo que aún no vence. Con un tope de páginas, los
  primeros seguirían tapando al resto; sin tope, cada barrido releería todo. Apartar hasta `check_after` deja
  avanzar la cola siempre (§8.2).

## 9. Pendiente

- **Recordatorio al asesor (§8): QA en pruebas y «a producción».** Desplegado en pruebas el 2026-12-25 (la migración,
  las 5 funciones de §8.4 y la app `0a3538ad`; la sonda da 401 sin la llave y el ensayo con la llave de servicio da
  200) y encendido con 1 hora y los orígenes por defecto en Test 100 y Prodeseg Test, por su propietario, con la
  misma escritura que la pantalla (queda en Actividad). Falta la QA: derivar un lead a un asesor de la lista
  blanca, esperar 1 hora de su turno y comprobar el renglón `sent` en `lead_attend_reminders`, el correo y el
  enlace. Las dos tablas se omiten en la copia de negocios a pruebas (`TABLE_PLAN`, §8.4).
- **El correo de derivación de n8n NO duplica al del despachador. No lo "arregles".** Existe un segundo emisor en
  los flujos (`have doubts?` → `link id2` → `Send a message2 Fields` → `Send a message2`), pero **no se
  dispara**: la condición compara `runtime_override === true ? 'runtime_handoff' : pipeline_stage` contra
  `'tiene_dudas'`, y con el motor en `enforce` el lado izquierdo vale `'runtime_handoff'`. La regla §58 de
  `verify:n8n` lo vigila. **Riesgo latente, no activo:** con un negocio en `off`, ese nodo enviaría ignorando
  `notify_doubts`, pero sería el único aviso, no un duplicado.
- **Registrar también las respuestas escritas fuera de la app**, si alguna vez hay webhook que las distinga.
- **Poner `seguimiento_humano` automáticamente al derivar** encendería la cola, el reparto y el reloj de golpe,
  pero `leads_to_attend` **excluye** esas conversaciones, así que los leads desaparecerían de «Leads para
  atender». Es una decisión de producto con su propia QA.
