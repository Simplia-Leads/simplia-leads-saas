# Tiempo de respuesta del asesor y desempeño por responsable (Operación)

| Campo | Valor |
|---|---|
| Documento | Cómo mide Operación al asistente y a cada persona del equipo |
| Versión | 2.0 |
| Fecha | 2026-12-01 |
| Estado | 🟢 Vigente. Las respuestas de personas se registran desde el 2026-11-26 (`lead_human_replies`); las acciones con nombre, desde el 2026-12-01 |
| Decisión del dueño | 2026-12-01 (texto y audio tras la reunión con Metrovalores): el tiempo de respuesta sale de Seguimiento y va a **Operación**, después de las 3 tarjetas de arriba y antes de «Desempeño por responsable». Vista **General** (promedio de todos) y **Por asesor**: respondidos, sin responder (incluye lo que solo respondió el asistente) y tiempo promedio desde que se le asigna o se le envía el aviso por correo. Una lista desplegable con los casos que llegan a un asesor **en ese negocio**, armada sola. **Nunca mencionar Chatwoot** en esa tarjeta. «Desempeño por responsable»: primero el asistente, con el nombre del negocio, y después cada miembro invitado |

### Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-26 | Dos tarjetas en Seguimiento: dos relojes (espera del cliente / tiempo del asesor) y tres cubetas |
| 1.1 | 2026-12-01 | Las tarjetas salen de Seguimiento |
| 2.0 | 2026-12-01 | Rehecho en Operación: un reloj desde la asignación, respondidos / sin responder, casos del negocio y desempeño por persona desde la base |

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
antes de que alguien tome el lead se ve hoy en la columna «Espera» de Conversaciones → Leads para atender.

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
avisa por correo, solo aparece en Leads para atender. La prueba `tests/domain/handoffCases.test.mjs` recorre los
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

## 8. Pendiente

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
