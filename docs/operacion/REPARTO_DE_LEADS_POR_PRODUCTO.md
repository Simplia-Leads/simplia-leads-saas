# Reparto de leads por asesor: producto, turno, peso y disponibilidad

| | |
|---|---|
| **Versión** | 2.1 |
| **Fecha** | 2026-12-01 |
| **Estado** | Código y pruebas listos. Falta la prueba de punta a punta en vivo con asesores reales. |
| **Alcance** | Ajustes → Equipo, Ajustes → Notificaciones, Seguimiento, `assign_lead_to_advisor`, `qualification-handoff-dispatcher`, `qualification-runtime-api`, workflows de citas y reuniones |
| **Decisión del dueño** | 2026-11-30: configuración por asesor; productos exclusivos; el producto gana al turno; sin nadie en turno se reparte igual; casilla «Enviar copia al negocio»; avisar solo lo crítico que hay que gestionar. 2026-12-01: el asesor **pide** quedar ausente y un administrador lo aprueba repartiendo sus leads por atender (§2 bis) |

## 1. Qué resuelve

Cuando un lead necesita una persona, el sistema elige **un solo asesor** y le avisa por correo, junto con
el negocio. Antes del 2026-11-30 eso tenía tres huecos:

1. **Sin preguntas filtro no había asesor.** El reparto pedía producto y la derivación solo lo leía de las
   preguntas filtro. Un negocio que solo usa el chat —el caso más común al empezar— nunca le avisaba a un
   asesor: el lead caía en «Sin asignar». Comprobado: de 18 derivaciones con árbol, 4 traían producto; Test 3
   (sin árbol, con asesores) derivó dos veces con `captures: {}`.
2. **El reparto solo sabía de producto y carga.** No había forma de que un asesor recibiera más que otro, de
   respetar su horario ni de sacarlo durante unas vacaciones.
3. **De 14 situaciones en que el asistente promete que una persona actuará, solo 4 avisaban.** Ver §6.

## 2. Cómo recibe leads cada asesor

Se configura **por asesor**, no por negocio, en Ajustes → Equipo → «Reparto»
(`MemberLeadSettingsDialog`). Tabla `public.organization_member_lead_settings` (migración `20261130110000`).
Sin fila = peso normal, disponible y sin turno: un negocio que nunca abre la pantalla reparte como siempre.

| Ajuste | Qué hace |
|---|---|
| **Productos** | **Exclusivos.** Quien tiene productos recibe solo esos. Sin productos = **generalista**: recibe los leads sin producto o de un producto que nadie cubre. |
| **Disponible / Ausente** | Ausente no recibe **nada** nuevo, ni como último recurso. **Pasar a Ausente reparte antes sus «Leads por atender»** (§2 bis): lo hace un administrador, al aprobar la solicitud del asesor o al apagarlo en Ajustes → Equipo. El asesor se vuelve a prender solo, desde Conversaciones (`set_my_lead_availability`). |
| **Peso** | «La mitad / Normal / El doble / El triple» (0.5 / 1 / 2 / 3). Solo cuenta entre asesores que reciben los mismos leads. La pantalla muestra «de cada 5 leads → Lukas 2 · Paolo 1 · Ana 2», calculado con el mismo espejo que el reparto, y dice que es una proporción **a la larga**. |
| **Turno** | Semanal, por día, en el huso de la **agenda** del negocio (`bre.agenda_configs.timezone`), no el de `bre.service_hours` (en Test 3 son distintos). Sin turno = disponible a cualquier hora. Un turno de inicio mayor que su fin cruza la medianoche. |

**Quién es asesor:** miembro activo con rol `operator` **o** con algún producto
(`isRoutingAdvisor`, `src/domain/assignment/leadRouting.ts`). El mismo criterio usa la RPC del asesor.

**Por qué no en `user_profiles`:** su política `update_self_profile` deja a cada usuario escribir su
propia fila sin mirar la columna, y un asesor podría subirse el peso. La escritura es solo de
`service_role` (Edge Function auditada) y de la RPC, que solo toca `available` y solo la fila propia.

## 2 bis. Apagarse con aprobación y reparto (2026-12-01)

Decisión del dueño: un asesor no puede dejar sus leads por atender sin dueño. Por eso **ya no se apaga solo**.

1. **El asesor pide.** En Conversaciones, al apagar «Disponible para recibir leads», escribe un motivo opcional y
   envía la solicitud (`lead-availability-api` → `request_off`). **Sigue disponible** hasta que la aprueben y la
   puede cancelar. `set_my_lead_availability` ya rechaza `false`; prenderse sigue siendo directo y cancela una
   solicitud abierta.
2. **Los administradores se enteran en la app** (desde el 2026-12-15, **sin correo**): la solicitud aparece en el módulo
   **Aprobaciones → Disponibilidad** (`/aprobaciones?tab=disponibilidad`) y suma al contador de la barra lateral. Antes
   llegaba también un correo (`TEAM-AVAILABILITY-REQUEST`); se retiró con su plantilla. Conversaciones conserva el aviso
   con el botón **Revisar** hasta que su pantalla se actualice (`BANDEJAS_Y_APROBACIONES.md` §5).
3. **Al revisar** (`RedistributeLeadsDialog`) ven cuántos leads por atender tiene (`lead_advisor_attend_conversations`:
   sus asignaciones abiertas, sin la Cola de Trabajo Diaria) y eligen:

   | Modo | Qué hace |
   |---|---|
   | Todo a un asesor | Todos a la misma persona |
   | Parejo entre varios | La app calcula cuántos a cada uno; el resto va a los más recomendados |
   | Cantidades a mano | P. ej. 100 → 50 / 40 / 10; no deja aprobar si no suman el total |
   | Aleatorio | Al azar y parejo entre los elegidos, o entre todos los disponibles si no eligió a nadie |

   **La recomendación** (`lead_redistribution_preview`) ordena a los candidatos (activos, no ausentes, con rol
   `operator` o productos) por: cuántos de esos leads cubre por producto → cuántos productos comparte con quien se
   va → generalista → menos cargado según su peso. El primero viene marcado «Recomendado» y preseleccionado.
4. **Aprobar** (`approve_lead_availability_request`, una sola transacción): valida el plan, mueve cada lead
   (primero a un destino con cupo que cubra su producto; en aleatorio, al azar) con `assigned_by = 'transfer'` y
   `assigned_at = now()`, y deja al asesor **Ausente**. Desde ahí, los que recibieron los leads son los
   responsables. **No aprobar** deja la solicitud `rejected` y el asesor lo ve junto a su interruptor durante 7 días.
5. **Desde Ajustes → Equipo**, apagar a un asesor guarda el resto (peso, turno) y abre la misma ventana; es la
   aprobación la que lo deja Ausente. Si se cancela, sigue disponible.

Todo queda en Actividad: `request_lead_unavailability`, `cancel_lead_unavailability_request`,
`approve_lead_unavailability` (con la distribución) y `reject_lead_unavailability`. Guardas:
`tests/domain/redistribution.test.mjs` y `tests/features/leadAvailabilityRequests.test.mjs`.

## 3. La escalera (`assign_lead_to_advisor`)

1. Una asignación abierta **con** asesor se respeta: reasignar un lead que alguien ya trabaja es peor que
   nada, y `assigned_at` es el reloj del tiempo de respuesta. Una abierta **sin** asesor sí se reevalúa.
2. **Candidatos:** asesores activos y no ausentes.
3. **Grupo:** si alguien cubre el producto, solo ellos; si no, los generalistas; si no hay generalistas,
   todos. Así ningún lead se queda sin dueño.
4. **Turno:** dentro del grupo se prefiere a quien está en turno. Si nadie lo está, el grupo entero. Por
   eso **el producto gana al turno**: un especialista fuera de turno sigue recibiendo su producto si es el
   único que lo cubre.
5. **Carga relativa al peso:** gana el menor `(abiertos + 1) / peso`. `random()` solo desempata.

`pg_advisory_xact_lock` por negocio serializa dos derivaciones simultáneas, que si no leerían la misma carga.
`lead_assignments.routing_pool` (`product` / `generalist` / `all`) y `routing_off_shift` dicen por qué le tocó.

**Espejo puro:** `selectAdvisor` en `src/domain/assignment/leadRouting.ts`, con la decisión escrita como
casos en `tests/domain/leadRouting.test.mjs`. El turno es literalmente la misma función que el horario del
asistente (`src/domain/assignment/weeklyShift.ts`, que ahora usa también `computeServiceHoursLiveStatus`).

## 4. De dónde sale el producto

`resolveHandoffProduct` (`_shared/lead-assignment.ts`), de la fuente más fiable a la menos:

1. Las capturas del motor: lo que eligió en una pregunta filtro.
2. El atributo `producto` de la conversación sincronizada (`cw.conversations_current_v2`,
   `contact_custom_attributes` y luego los de conversación). Lo escribe `EXTRAER_DATOS_TEMPRANO` de n8n
   emparejando el mensaje con el catálogo, **con árbol o sin él**. Esto es lo que faltaba.
3. El `productHint` que n8n manda desde ese mismo turno, porque la sincronización puede ir un mensaje atrás.

Después se canoniza contra la lista de productos asignables, que se **deriva en cada lectura** del catálogo y
del árbol (`src/domain/products/assignableProducts.ts` y su espejo). Añadir una ficha al catálogo crea el
producto asignable al instante. Guardarlo como tabla habría que mantenerlo desde tres sitios.

| Configuración | Productos asignables |
|---|---|
| catálogo + árbol | unión de los dos, deduplicada |
| solo catálogo | los nombres de las fichas |
| solo árbol | los `capture_value` |
| ninguno | ninguno; el lead va a los generalistas |

## 5. A quién le llega el aviso

`handoffSendPlan` / `resolveHandoffRecipients` (`_shared/handoff-email.ts`):

- Al **asesor asignado**, primero, y **a ningún otro asesor**.
- Al **negocio**: correo de dudas → correo de eventos → dueño.
- **«Enviar copia al negocio»** (Ajustes → Notificaciones, `copy_business_on_handoff`, encendida por defecto).
  Apagada quita al negocio **solo si hay un asesor**. Sin asesor, el negocio lo recibe siempre: un «ya avisé
  al equipo» sin nadie avisado es lo peor que puede pasar (PRODESEG, 2026-11-04).
- Si el correo del asesor **rebota**, se reenvía al negocio aunque la copia esté apagada, y el motivo queda en
  `last_error`.
- `notify_doubts = false` silencia las derivaciones, también para el asesor.
- **Una segunda derivación avisa otra vez.** El aviso se dispara por la **transición** de la solicitud a
  `handoff` (`queue_qualification_handoff_on_status`, migración `20261130120000`), con un tope de tres por
  solicitud. Antes era `on conflict do nothing`, y en producción 3 solicitudes hicieron
  handoff → retoma → handoff tres veces con un solo aviso.

## 6. Qué promesas avisan al equipo

Decisión del dueño: solo lo crítico que alguien tiene que gestionar.

| El asistente dice | Avisa | Cómo |
|---|---|---|
| Pidió una persona, eligió una opción que pasa al equipo, o no respondió nada claro | Sí | derivación del motor |
| «¿desea que le avise?» → **«sí», «sí claro», «sí, avísele», «sí por favor avísenme»** | Sí | `acceptsHumanHandoff` (lista cerrada; «sí, ¿cuánto cuesta?» o «sí pero mañana» no) |
| «solo envíeme la cotización» / «que me contacten», con la opción del negocio encendida | Sí | `human_request` |
| El **modelo** escribió «una persona se pondrá en contacto» sin que el motor derivara | Sí | `record_promised_handoff` → derivación `model_promised`, **sin cobro de SQL** |
| Lo mismo, con el asistente **sin versión publicada** (o después de reservar) | Sí | aviso `handoff_no_engine` |
| «No pude confirmar la reserva… Un asesor revisará tu solicitud» | Sí | aviso `booking_failed` |
| «Su mensaje quedó registrado y le responderemos por este mismo chat» (falló el modelo) | Sí | aviso `model_failed` |
| «Un asesor le compartirá el enlace de la reunión antes de la hora» | **No** | informativo (decisión del dueño) |
| «Le responderemos a partir de…» (fuera de horario) | **No** | informativo; queda en «Leads por atender» |

Los tres últimos «Sí» son **avisos al equipo**, no derivaciones: bandeja `public.lead_team_notices`, que
asigna asesor y manda por SES **sin tocar etiquetas ni cobro**. Límite: uno por conversación y tipo cada 12 h, y
los fallos de un negocio, 10 por hora (si cae OpenAI, caen todas las conversaciones a la vez). Un fallo va
primero al correo de errores y no lo silencia `notify_doubts`. Los envía el mismo cron del despachador.

**Antes**, el aviso con el asistente sin publicar salía por el Gmail del negocio, solo a `doubts_email`, solo
con correo conectado y en modo real, y sin mirar `notify_doubts`: en prueba no llegaba nunca. Ahora sale por
SES, al asesor y al negocio. Detalle de n8n: `N8N_WORKFLOW.md` §82.

## 7. Quién reparte y quién cierra

**(a) El webhook de etiquetas solo cierra** (`chatwoot-label-webhook` → `syncLeadAssignment`, desde el
2026-12-08). Cuando entra `seguimiento_humano` (Cola de Trabajo Diaria, sin dueño) o `cita_agendada`
(Seguimiento → Citas Agendadas), cierra la asignación abierta, lo que mantiene sano el contador de carga.
Ninguna etiqueta reparte (`assignmentEffectForLabels`).

**(b) El aviso al equipo reparte** (`qualification-handoff-dispatcher` → `assignLeadOnHandoff`): la derivación del motor
y los avisos de §6. Va **antes** de resolver el destinatario, para que el asesor elegido reciba el correo y para
que un negocio que silenció el aviso igual tenga sus leads repartidos. Por esta vía no se refleja
`responsable`/`asesor_id` en Chatwoot: `lead_assignments` es la fuente de verdad, y leer el token ahí pondría
una llamada externa en el camino del correo.

No se duplican: `assign_lead_to_advisor` respeta la asignación abierta con asesor.

**(c) A mano, desde el Listado de conversaciones** (2026-12-01): un administrador abre una conversación y la
manda a un asesor con **«Enviar a un asesor»** (`public.assign_lead_to_member`, solo quien ve todo el negocio).
Reabre la fila con `assigned_by = 'admin'` y `assigned_at = now()`, y el lead le aparece en «Leads por atender».

**Cuándo se cierra la asignación.** Además de (a), se cierra cuando el lead **sale de «Leads por atender»**: Cita
agendada, Venta exitosa o Enviar al historial (`public.close_lead_to_history`, que deja la salida en
`lead_attend_outcomes`). Antes del 2026-12-01 una derivación **nunca** se cerraba: el asesor seguía contando como
abiertos leads ya resueltos y el reparto le mandaba menos. Detalle en
[`PERFILES_DE_ASESOR_EN_LA_APP.md`](./PERFILES_DE_ASESOR_EN_LA_APP.md) §1.

## 8. Al eliminar un asesor

El diálogo **obliga** a elegir destino si tiene leads abiertos: pasarlos a otro asesor concreto o devolverlos
al reparto. **Orden crítico:** primero se desactiva la membresía, luego se traspasa, porque el reparto solo
considera miembros activos.

## 9. Decisiones que conviene no revertir

- **La configuración del asesor no vive en `user_profiles`** (§2).
- **`update_member_role` escribe las dos tablas** (`organization_members` y `user_profiles`): el frontend lee
  una y las Edge Functions la otra.
- **El filtro por asesor se aplica antes que el buscador** en las listas, para que nadie llegue a un lead ajeno
  sin querer (desde el 2026-11-27 se puede mirar el de otro a propósito: `PERFILES_DE_ASESOR_EN_LA_APP.md`).
- **El `fold` de comparación de productos está en tres sitios** (dominio, Deno y el `jsCode` de n8n) y tiene
  que ser idéntico: `tests/features/assignableProductsParity.test.mjs`.
- **`set_member_products` y `set_member_lead_settings` comprueban que la persona sea del equipo.** Corren con
  `service_role` y sin esa comprobación se podía escribir para cualquier usuario de la plataforma (el mismo
  agujero que tuvo `set_member_display_name`). Las dos quedan en Ajustes → Actividad.
- **Un aviso del equipo nunca etiqueta ni cobra.** Una promesa del modelo (`model_promised`) etiqueta
  `tiene_dudas`, como `human_request`; ninguna derivación cobra (una sola etiqueta,
  [`BANDEJAS_Y_APROBACIONES.md`](BANDEJAS_Y_APROBACIONES.md)).
- **Ninguna etiqueta reparte un lead** (2026-12-08). `seguimiento_humano` (Cola de Trabajo Diaria) ya no
  asigna: la Cola no tiene dueño, y `chatwoot-label-webhook` cierra la asignación al entrar ahí o a
  `cita_agendada`. El reparto automático sale solo de la derivación (`assignLeadOnHandoff`).

## 10. Límites conocidos

- **El peso es una proporción a la larga.** Turnos, ausencias y la carga abierta lo mueven de un día a otro.
- **Una respuesta «2» a secas no se detecta como producto.** Sin saber qué pregunta estaba activa, un número no
  se mapea. Se recupera al confirmar la cita.
- **Rendimiento Humano y Reportes muestran el total del negocio.** Calidad no lleva selector de asesor (su
  «Responsable» es texto libre).
- **La RLS de `cw.*` es ciega al rol, y eso es la política.** Cualquier miembro activo lee las conversaciones del
  negocio; lo que da cuentas es el registro en `organization_action_log`.
- **Si el negocio renombra una ficha**, la adscripción queda con el nombre viejo. Sale marcada como huérfana, en
  ámbar, en el diálogo de productos.
- **El guardia del modelo exige la plantilla literal.** Si el modelo promete una persona con otras palabras, no
  se detecta; vigilar `model_promised` y las conversaciones con «se pondrá en contacto» sin aviso.

## 11. Verificación

```sh
npm run check        # typecheck, deno, tests (leadRouting, handoffRecipients, teamHandoffGuard, goldens), build
npm run verify:n8n   # reglas sobre los flujos vivos
```

- **SQL:** simulación en `begin … rollback` sobre Test 3 (4 asesores: 2 con producto y 2 generalistas):
  producto cubierto → `product`; sin producto y producto que nadie cubre → `generalist`; los dos generalistas
  ausentes → `all`; peso 2 → el doble en 30 asignaciones; handoff → retoma → handoff → `notify_count = 2`.
- **En vivo, con la plantilla de costo aprobada:** una derivación sin preguntas filtro en Test 3 llega a un
  generalista y al negocio, y a ningún otro asesor.

**Verificado en vivo el 2026-08-25** (versión 1, reparto solo por producto): dos asesores, dos productos, tres
leads reales con la bandeja «Sin asignar», con capturas del administrador y de cada asesor
(`docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md`). Esa sesión encontró además que 5 nodos
Postgres de auditoría SQL (`log sql classification`, `log qualifying answers`…) llevaban desde su creación sin
escribir ninguna fila por un `queryReplacement` mal formado; se corrigió con
`scripts/n8n_fix_lead_logging_queryreplacement.mjs`.
