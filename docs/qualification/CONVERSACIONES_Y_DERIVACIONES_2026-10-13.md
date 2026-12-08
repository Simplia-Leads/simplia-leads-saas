# Conversaciones, derivaciones y Prodeseg Test

Actualizado: 14 de octubre de 2026 (ver [Corrección del 13 de octubre (noche)](#corrección-del-13-de-octubre-noche-identidad-bienvenida-opciones-derivación-y-etiquetas) y [Segunda ronda](#segunda-ronda-14-de-octubre-todo-para-todos-los-negocios)). Este documento describe el comportamiento publicado en citas y reuniones. Complementa el [manual del recorrido comercial](./COMPORTAMIENTO_Y_CAMBIOS_2026-10-12.md) y sustituye sus referencias a equipos obligatorios de Chatwoot.

## Recorrido visible para el visitante

| Mensaje o situación | Respuesta y estado |
| --- | --- |
| Primer mensaje **sin tema** («hola», «buenas», «info», «quiero información», «una consulta», un emoji) | La plantilla de bienvenida del negocio, sin modelo (con motor: su saludo + el primer dato configurado). Un webhook duplicado no vuelve a enviar el saludo. |
| Primer mensaje «¿qué hacen?», «a qué se dedican», «quiénes son» | Saludo de la plantilla + respuesta breve del modelo + el dato pendiente. |
| Primer mensaje con una pregunta o intención concreta («¿cuánto cuesta el seguro vehicular?») | Respuesta directa, **sin bienvenida** (con motor: + el dato pendiente). |
| Primer mensaje «quiero agendar una reunión» / «quisiera una cita» | «Con gusto le ayudo a agendar.» y directo al flujo: dato inicial → preguntas filtro → datos → horarios. **Sin bienvenida.** La agenda sigue bloqueada hasta pasar las preguntas filtro. |
| «¿Qué venden?» como primer mensaje | Bienvenida + respuesta del catálogo + pregunta del primer dato. Una pregunta de producto aislada no inicia P1. |
| «Quiero cotizar», «quiero asesoría», «sí» después de una invitación a avanzar | Se abre P1 una vez satisfecho cualquier dato temprano obligatorio. El motor sigue solo la flecha elegida. |
| «Quiero hablar con una persona/un asesor» en cualquier punto | Derivación inmediata. No se abre una pregunta filtro ni agenda. |
| «No entiendo», «tengo dudas» | Se ofrece avisar a una persona. Solo una aceptación de esa oferta vigente deriva; un rechazo retoma la pregunta pendiente. |
| Opción «Pasa al equipo humano» | Derivación inmediata sin pedir confirmación. |
| Pregunta de catálogo entre preguntas filtro | Se contesta y se conserva el nodo activo. |
| Nombre completo obligatorio al inicio | Se pide nombre y apellido y se valida: un texto que no es un nombre («quiero información») nunca se guarda como nombre. Si el visitante pregunta algo, se responde y se añade «🔒 Para continuar, aún necesito: • Su nombre y apellido»; si escribe otra cosa, solo ese recordatorio. Con el nombre, «Mucho gusto, {nombre}.» y P1. Un rechazo ofrece atención humana. |

Las opciones se muestran con viñetas; el visitante puede escribir naturalmente: se aceptan números («2», «opción 2»), ordinales («la segunda»), etiquetas parciales y errores de escritura («vehciul») sin modelo, y sinónimos («carro») con gpt-4.1-mini. El modo **moderado** añade un emoji pertinente a cada mensaje enviado y cambia icono o posición entre mensajes consecutivos; **sin emojis** los elimina; **solo bienvenida/comercial** los reserva para esos mensajes. El troceador aplica la política también a respuestas deterministas y plantillas.

## Qué ocurre al derivar

1. La transición del motor guarda `qualification_requests.status = handoff` y el turno con su identificador de mensaje. Un disparador inserta **una** fila por solicitud en `qualification_handoff_notifications`, en la misma transacción. No se necesita crear ni asignar un equipo en Chatwoot.
2. El visitante recibe un mensaje de traspaso sin promesa de tiempo. La agenda automática queda bloqueada tanto al ofrecer horarios como al confirmar; las consultas informativas todavía pueden responderse.
3. `qualification-handoff-dispatcher` envía el aviso mediante el remitente de operaciones de SES al correo de dudas configurado. Incluye nombre y contacto disponibles, producto, motivo general, respuestas comerciales no sensibles y un enlace a `Dashboard → Conversaciones → conversación exacta`. No incluye identificación ni información de salud. El enlace se resuelve dentro de la organización autenticada.
4. El mismo despachador escribe el conjunto canónico `tiene_dudas` + `interesado`, conservando solo las etiquetas que puso un humano (`seguimiento_humano`, `cita_agendada_humano`, `venta_exitosa`) y sin tocar una conversación ya en `cita_agendada` — el mismo conjunto que escribe n8n, para que no se pisen (antes sumaba sobre las existentes y `label lead` las borraba segundos después); un fallo de Chatwoot no impide el correo. Correo y etiqueta tienen estados y reintentos separados. El cron corre cada dos minutos; n8n también intenta el despacho inmediato y nunca bloquea su respuesta si falla.
5. La persona del equipo abre la conversación en SimpliaLeads, activa **Seguimiento manual** y continúa la atención. Hasta activar ese control, el asistente sigue respondiendo con normalidad cualquier duda (precios, coberturas, requisitos) sin reiniciar calificación, sin ofrecer reuniones y sin agendar; solo una nueva petición de asesor recibe el texto breve «Ya le avisé a nuestro equipo…».

El estado del aviso se consulta en `public.qualification_handoff_notifications`: `pending`, `processing`, `sent`, `failed` o `no_recipient`; `last_error`, `attempts`, `sent_at`, `chatwoot_label_status` y `chatwoot_label_error` permiten diagnóstico. `no_recipient` requiere configurar el correo de dudas y volver a poner el registro en `pending` de forma autorizada. La clave primaria `request_id` evita duplicar avisos por webhooks repetidos. Si el proceso cae después de que SES acepta el correo y antes de guardar `sent`, un reintento podría enviar una segunda copia: ese límite del proveedor debe revisarse con el ID de SES antes de forzar un reenvío manual.

La conversación 7 de Prodeseg Test, que quedó en `handoff` tras un HTTP 404 al asignar un equipo inexistente, se recuperó mediante la migración `20261013100000`. Se confirmó un solo intento de correo con estado `sent`, etiqueta `tiene_dudas` e imposibilidad de agendar (`qualification_incomplete`). Sus mensajes originales se conservaron.

## Configuración publicada en Prodeseg Test

La versión **v4** está publicada solo para Prodeseg Test. Tiene cinco preguntas comerciales, «Accidentes Personales → seguimiento humano» y las dos salidas «Otro → seguimiento humano». Nombre completo está activo, es obligatorio, se pide al inicio y bloquea el avance comercial. El estilo es moderado.

El catálogo contiene seis fichas de **simulación**: Vehicular con USD 39,90 mensuales ficticios; Médico con rango ficticio USD 45–120; Vida, Hogar, Accidentes y asesoría sin precio confirmado. Cada cifra del índice está precedida por `SIMULACIÓN`. No son cotizaciones ni ofertas reales. Las fichas permiten probar lista, detalle, precio conocido, rango, precio desconocido y derivación. No se copiaron a PRODESEG real ni a otros negocios.

La captura de archivos sigue deshabilitada hasta contar con un escáner antimalware. Nada de esta publicación activa cobro SQL nuevo: no se creó una hora de corte de facturación ni se cambió la tarifa.

## Verificación operativa

- `npm run check` cubre tipos, paridad del motor, compilación y pruebas de interfaz/dominio.
- `verify:n8n` comprueba el grafo y los nodos de citas y reuniones. `tests/features/qualificationN8nWiring.test.mjs` exige que la derivación no use `/assignments` y que el aviso use el despachador.
- La migración, las tres Edge Functions y los cinco nodos cambiados de cada workflow se desplegaron. Los JSON previos de n8n y la versión previa del proyecto están respaldados en `scripts/.n8n_backups/` y `scripts/.qualification_backups/` (ignorados por Git porque pueden contener datos operativos).
- Para pruebas manuales, mantener las conversaciones 6–9 como evidencia; abrir un chat nuevo para cada escenario de bienvenida, producto, nombre, P1, «Otro», dudas, derivación y agenda. Los cupos por sede se prueban en un negocio de citas con sedes existentes; Prodeseg Test es de reuniones.

## Corrección del 13 de octubre (noche): identidad, bienvenida, opciones, derivación y etiquetas

Origen: prueba real del usuario en Prodeseg Test (conversaciones 6 a 12 de `chatwoot-test3`). Se confirmaron estas causas en el código y en `qualification_requests`/`qualification_turns`:

| Síntoma visto | Causa real | Corrección |
| --- | --- | --- |
| «Hola, soy el **asistente virtual** de…» | Texto fijo en `QUALIFICATION_DIRECT_REPLY` y en las plantillas de bienvenida del compilador; no había ninguna regla de identidad. | **Regla de identidad para todos los negocios**: en `BOT_BUILD_REQUEST`, con efecto inmediato y sin regenerar, y en el compilador para las versiones nuevas (`BOT_IDENTITY_RULES`). El asistente se presenta como «el asistente de {negocio}» y nunca dice bot, chatbot, asistente virtual, agente, IA ni sistema automatizado. Si alguien pregunta en serio si habla con una persona, **no afirma ser una persona**: dice que es el asistente del negocio y ofrece pasarlo con alguien del equipo. `BOT_PARSE_RESPONSE` sanea el texto como red de seguridad; no toca «agente de seguros», que es vocabulario legítimo. |
| Tres chats nuevos recibieron tres bienvenidas distintas | Solo un saludo puro producía la bienvenida determinista; «info» o una pregunta iban al modelo, que improvisaba con `PLANTILLA_BIENVENIDA_FALTAN_DATOS`. | *(Sustituido el 14-oct: la bienvenida ya no es obligatoria, ver «Segunda ronda».)* El primer mensaje de una conversación recibía **siempre** la misma bienvenida determinista, en usted: «👋 ¡Hola! Bienvenido a {negocio}. Soy el asistente de {negocio} y con gusto le ayudo.» más el primer dato configurado. Si ese primer mensaje trae una pregunta concreta (`welcome_answer`), se arma *bienvenida + respuesta del modelo + pregunta del dato*. n8n envía `firstContact` cuando no hay ningún mensaje previo del asistente en la memoria. |
| «🔒 Para continuar, aún necesito…» al primer contacto | El modelo eligía esa plantilla por su cuenta. | Esa frase solo aparece cuando **ya se pidió** el dato y el visitante respondió otra cosa: si pregunta algo, el modelo responde y el sistema añade el recordatorio. Si escribe otra cosa sin pregunta («quiero cotizar»), la respuesta es solo determinista: «Con gusto le ayudo con eso. 🔒 Para continuar, aún necesito: • Su nombre y apellido». Si el modelo copia la plantilla de datos faltantes, se retira antes de añadir el recordatorio, para que no salga duplicado. |
| «quiero ifnoracion» se guardó como **nombre** y la conversación saltó a P1 | `validateLeadValue` aceptaba como nombre cualquier par de palabras. | `extractPersonName` (`_shared/qualification-intent.ts`) rechaza mensajes con palabras que no son nombres (quiero, información, hola, seguro, precio, cotizar…), con dígitos o «?» y de más de 5 palabras. Extrae «me llamo / soy / mi nombre es». Con una sola palabra pide el apellido. Tras capturar el nombre saluda: «Mucho gusto, Justin.» |
| «vehciul», «veicular», «accidentes», «accidents personaes» no se entendían y terminaban derivados | (1) El motor solo aceptaba la etiqueta exacta. (2) **Más grave**: con un dato inicial ya pedido (`early_capture_started`), todo turno posterior se marcaba como «respuesta» sin pasar por el clasificador, **incluso dentro de las preguntas filtro**, así que el modelo nunca se consultaba. | `matchQualifyingOptionKeys` (motor + espejo de dominio): números, «opción 2», «#3», ordinales («la segunda»), etiquetas parciales y errores de escritura (Damerau-Levenshtein contra el prefijo de la etiqueta). Solo acepta un candidato único y no decide si hay una negación o un empate. Lo ambiguo va a **gpt-4.1-mini** (`temperature 0`, JSON), que resuelve sinónimos («carro» → Vehicular) y respuestas ajenas a la opción «Otro» si existe. El clasificador sigue sin poder elegir destinos. El enrutamiento se corrigió para que una pregunta filtro activa siempre pase por el clasificador. |
| Chat «bloqueado» tras derivar, repitiendo «Ya avisé al equipo…» | En `status=handoff` solo se respondía si el mensaje traía «?» **y** una palabra clave. | Tras derivar, **cualquier** mensaje se responde con normalidad (`answer_catalog`), con la agenda bloqueada por `authorize_booking`. Solo una nueva petición de asesor recibe el texto breve «Ya le avisé a nuestro equipo…». El modelo no ofrece reuniones ni agenda en ese estado, y si cierra con una oferta de ese tipo se le retira. |
| Etiquetas incoherentes: `cita_agendada` sin reserva y `tiene_dudas` que se ponía y se quitaba en 2 s | Tres causas. (1) El matcher por frases clasificaba mensajes deterministas y ofertas («¿coordinamos una reunión?») como cita. (2) `label lead` **reemplaza** todo el conjunto y borraba lo que el despachador acababa de poner. (3) **Fallo heredado que afectaba a todos los negocios**: el nodo «Is there a stored poduct?» marcaba `cita_agendada` en cada turno si el contacto tenía el atributo `producto`, y ese atributo se detecta temprano desde el §40, antes de cualquier reserva. | Con el motor en `enforce`, la etapa sale del **estado de la solicitud** (`PIPELINE_STAGE_MATCHER`, al final): bienvenida → `bienvenida`; preguntas → `solicita_informacion`; rama que califica / agenda → `interesado`; derivación → `tiene_dudas` + `interesado`; no aplica → `desinteresado`. Nunca retrocede de etapa y no toca etiquetas que un humano puso (`seguimiento_humano`, `cita_agendada_humano`, `venta_exitosa`). `cita_agendada` solo la ponen los nodos de reserva real; en n8n v1 su rama corre después, así que siempre ganan. «Is there a stored poduct?» exige ahora que la conversación ya tenga `cita_agendada`. El despachador escribe el mismo conjunto canónico. «have doubts?» ya no duplica el correo del despachador. |
| Correo de derivación poco claro | Texto corto sin pasos. | `_shared/handoff-email.ts` (`buildHandoffEmail`), en lenguaje natural y con la marca del negocio. Incluye el cliente y su contacto, lo que le interesa, las preguntas con sus respuestas (las de salud o identificación salen como «dato reservado»), el ID de la conversación y el botón **Abrir la conversación**. Los pasos numerados, por si no se abre sola: Conversaciones → escribir el ID en el buscador (o ampliar fechas) → «Ver historial» en la columna «Historial de mensajes» → activar **Seguimiento manual**. |
| Mezcla de «tú» y «usted» | El prompt exige usted; los textos deterministas usaban tú. | Todos los textos deterministas usan usted. **Pendiente del negocio:** las preguntas filtro de Prodeseg Test están escritas en tú («¿Qué te gustaría proteger?»). Es texto configurado por el negocio y se cambia en Asistente de Ventas → Preguntas filtro; no se reescribió por su cuenta. |

**Modelo:** el bot de los dos workflows y el clasificador de opciones usan **`gpt-4.1-mini`** para todos los negocios mediante su `openai_api_key_bot` (temporal de Simplia en demo; propia del cliente después de contratar). El bot usa `temperature 0.3`. El modelo solo interviene para responder dudas y para interpretar lo ambiguo; bienvenida, recordatorios, opciones, derivación y etiquetas son código.

**Troceador de mensajes** (`RESPONSE_CHUNKER_FINAL`, los dos workflows):

- Una línea como «Para atenderle mejor, ¿me comparte su nombre y apellido?» ya no se parte en el «¿».
- El recordatorio «🔒 Para continuar…» va en su propia burbuja con su candado.

### Verificación (13–14 de octubre)

- `npm run check` en verde y `npm run verify:n8n` en verde, con la regla nueva **§58**.
- Pruebas nuevas:
  - `tests/features/conversationIdentityLabels.test.mjs`: ejecuta el código real de los nodos de ambos workflows y el correo.
  - Casos difusos, numéricos y ordinales en `tests/domain/qualifyingRuntime.test.mjs`.
  - Nombre y preguntas sin «?» en `tests/domain/qualificationIntent.test.mjs`.
- **QA en vivo de punta a punta** por la API del widget de Chatwoot (firma HMAC real → n8n → runtime), con `scripts/qualification/qa-widget-prodeseg-test.mjs`. Fueron 48 turnos pagados con una clave QA temporal, que después se retiró: la clave original se restauró y se comprobó por hash. Resultados finales:
  - bienvenida idéntica en cada chat nuevo;
  - «quiero información» con el nombre pendiente → información + un solo recordatorio;
  - «quiero cotizar» → recordatorio determinista;
  - «Justin Gómez» → «Mucho gusto, Justin.» + P1;
  - «vehciul», «carro», «2», «la primera», «opción 3» y «accidents personaes» → la opción correcta;
  - «apuestas» → «Otro» → derivación (configurada así en Prodeseg Test);
  - «quiero hablar con un asesor» → derivación, después sigue respondiendo y no ofrece reuniones;
  - «¿eres un bot?» → «Soy el asistente de Prodeseg Test… puedo pedir que una persona de nuestro equipo continúe»;
  - etiquetas sin parpadeo ni `cita_agendada` falsa;
  - 8 de 8 avisos de derivación `sent` con su etiqueta `sent`.
- Prodeseg Test publicó la **v5**, recompilada sin IA con la regla de identidad y la bienvenida nueva (`scripts/qualification/republish-prodeseg-test-identity.mjs`).
- Al terminar se borraron todas las conversaciones **y contactos** de Prodeseg Test en Chatwoot y en Supabase (`reset-prodeseg-test-conversations.mjs --with-contacts --apply`). La facturación (`billing_qualified_leads`) y la configuración se conservan a propósito.

**Hallazgo operativo:** el primer intento de QA no recibió respuesta porque eran las 23:30 y Prodeseg Test atiende de 09:00 a 18:00. No era un fallo: «activation schedule» corta el flujo fuera de horario. Para probar de noche hay que ampliar el horario temporalmente; se hizo así y se restauró.

**Scripts:**

- `scripts/qualification/fix-identity-welcome-labels-2026-10-13.mjs`: parche idempotente de `n8n/workflows/*.json`.
- `scripts/qualification/deploy-identity-welcome-labels.mjs`: despliegue acotado de esos nodos, con respaldo en `scripts/.n8n_backups/`.
- `scripts/qualification/qa-widget-prodeseg-test.mjs`: QA en vivo, exige `--confirm-cost` y tiene tope de 50 turnos.

## Segunda ronda (14 de octubre): todo para todos los negocios

Pedido del usuario: que la bienvenida, las etiquetas, las preguntas filtro y el flujo funcionen igual en **todos** los negocios, que `cita_agendada` solo se ponga al agendar de verdad, revisar IA vs código y modelos más baratos, y aplicar los emojis del negocio según el estilo.

**Qué cambió (detalle técnico en `N8N_WORKFLOW.md` §59 y §60):**

- **Motor en todos los negocios.** Sin fila en `qualification_runtime_rollouts` el motor queda en `enforce` (migración `20261014100000`). Un negocio sin versión publicada con instantánea recibe `stage: off` y sigue con el asistente normal; nunca un traspaso por falta de configuración. Para revertir un negocio basta una fila `off`.
- **Bienvenida, solo cuando conviene.** La plantilla de bienvenida del negocio (leída del prompt publicado y enviada sin modelo) solo responde a una apertura **sin tema**. Una pregunta concreta se responde directo y una petición de agendar entra directo al flujo, ambas sin bienvenida. «Qué hacen» recibe saludo + respuesta breve. La decisión la toma `classifyFirstMessage` (código, sin modelo) y es la misma en el runtime y en n8n.
- **Etiquetas.** `cita_agendada` solo la ponen los nodos de reserva real, incluida la reserva de prueba gratuita. Nunca retroceden y se conservan las humanas. Cancelar vuelve a `solicita_informacion`. Una imagen o un enlace ya no ponen `desinteesado`.
- **Calendario.** `CALENDARIO_OFICIAL` nunca se resolvía y el modelo calculaba los días por su cuenta: dijo que el jueves 15/10/2026 era miércoles. Ahora la tabla se calcula en código.
- **Datos ya dados.** El modelo recibe los datos capturados (nombre, teléfono, correo, ciudad) y ya no vuelve a pedir la ciudad. Con las preguntas filtro respondidas no anuncia «unas preguntas rápidas» (lo tomaba de `PLANTILLA_BIENVENIDA_CON_DATOS`).
- **Pregunta pendiente.** Si el visitante pregunta algo con una pregunta filtro abierta, se responde la duda y el código añade una sola vez «Para continuar: <pregunta> • opciones». Antes, el modelo la repetía y salía dos veces.
- **Después de agendar.** La reserva cierra la solicitud. Antes, «quiero cancelar mi reunión» abría una solicitud nueva que pedía otra vez el nombre. Ahora cancelar, cambiar la hora o preguntar lo atiende el asistente normal. Solo «otra reunión / agendar otra» o pedir una persona abren una solicitud nueva, que **hereda** los datos ya dados.
- **Cancelar una reunión no borraba nada (fallo antiguo, todos los negocios de reuniones).** El detector del listado para cancelar solo conocía «sus citas agendadas / eliminar o cancelar», y la plantilla de reuniones dice «sus reuniones agendadas / cancelar o reprogramar». La rama de borrado nunca corría: el registro seguía `scheduled`, el evento seguía en el calendario y el modelo respondía «cancelada correctamente». Ahora el detector reconoce ambas.
- **Emojis del negocio** en productos y preguntas filtro: «Sin emojis» los quita; «Moderado» y «Solo comercial» los conservan; el asistente solo añade emojis coherentes con el tema. Se explica en la interfaz de Estilo, Productos y Preguntas filtro.
- **IA vs código y modelo:** ver `docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md` §10. Se mantiene `gpt-4.1-mini` tras comparar `gpt-4.1-nano`, `gpt-5.4-nano` y `gpt-5.4-mini`. El prompt fijo va primero para que OpenAI lo cachee: en la comparativa salió cacheado el 81 % de la entrada.

**QA en vivo (Prodeseg Test, clave QA temporal).** Las conversaciones **se dejaron en Chatwoot** para revisión:

| Conversación | Caso | Resultado |
| --- | --- | --- |
| 27–35 | Juego completo (bienvenida, nombre inválido, errores de escritura, sinónimos, asesor, dudas, respuestas sin sentido, duda de catálogo, opción fuera de la lista) | Correcto. De aquí salieron los arreglos de calendario, ciudad repetida y pregunta pendiente. |
| 36 | Reserva real de reunión (jueves 15/10, 10:00) y cancelación | Reserva correcta, enlace de Meet y `cita_agendada`. Al cancelar volvió a pedir el nombre. **Corregido** (después de agendar). |
| 37 | «seguro para mi mascota» | «Otro» → derivación, como lo tiene configurado Prodeseg Test. |
| 38 | Duda libre con pregunta pendiente | Pregunta pendiente duplicada. **Corregido** (conversación 40). |
| 39 | Reserva (11:00) → cancelar → «otra reunión» | Ya no pide el nombre al cancelar y la nueva reserva empieza en P1 sin repetir datos. Destapó el fallo de cancelación de reuniones. **Corregido** (conversación 41). |
| 40 | Duda libre con pregunta pendiente | La pregunta sale una sola vez. |
| 41 | Reserva pidiendo las 12:00 → cancelar | El modelo dijo que las 12:00 estaban ocupadas (falso) y agendó 09:00 ante un «sí, confirmo» sin hora. Además parafraseó el cierre del listado y la cancelación no se detectó. **Corregido**: horarios libres calculados en código y detector tolerante (conversación 42). |
| 42 | Reserva a las 12:00 → cancelar → «1» | Reserva correcta a la hora pedida. Cancelación real: registro `cancelled`, evento borrado y etiqueta de vuelta a `solicita_informacion`. |
| 43 | Estilo «Sin emojis» | Ningún emoji, ni en la bienvenida ni en las opciones. |
| 44 | Estilo «Solo comercial» | Emoji en la bienvenida y en la respuesta comercial. Las opciones de Prodeseg Test no traen emojis propios, así que no se añade ninguno; el caso «el negocio escribió un emoji» lo cubren las pruebas unitarias. |

**Tercera ronda (14 de octubre, tarde): bienvenida solo cuando conviene y catálogo.**

| Conversación | Caso | Resultado |
| --- | --- | --- |
| 45, 48 | «hola» como primer mensaje | Plantilla de bienvenida ✓ |
| 46 | «info» y luego «¿qué seguros tienen?» | Bienvenida ✓. La lista **no** salió: el modelo resumió el negocio aunque recibió la lista. **Corregido**: la lista la arma el código (conversaciones 53 y 54). |
| 47 | «¿cuánto cuesta el seguro vehicular?» como primer mensaje | Precio del catálogo y el nombre, **sin bienvenida** ✓ |
| 49, 51 | «quiero agendar una reunión» como primer mensaje | «Con gusto le ayudo a agendar.» + nombre, **sin bienvenida** ✓ |
| 52 | «¿qué hacen?» | Bienvenida + qué hace el negocio + nombre ✓ |
| 53 | «¿qué productos venden?» como primer mensaje | Bienvenida + **lista completa con nombre y precio** + nombre ✓ |
| 54 | Lista con P1 pendiente, «¿qué incluye el seguro médico?», «¿y cuánto cuesta?» | Lista ✓ y precio de la ficha ✓. Pero «¿qué incluye el seguro médico?» se tomó como **respuesta** a P1 («Médico»). **Corregido**: una pregunta concreta de 3+ palabras se responde y la pregunta filtro se retoma. |
| 55 | La misma pregunta tras el arreglo | Responde con la ficha, pero el modelo además **adelantó P2**. **Corregido**: con una pregunta pendiente se corta cualquier pregunta que añada el modelo. |
| 56 | La misma pregunta tras ambos arreglos | Respuesta con la ficha + una sola pregunta (P1); «2» avanza a P2 ✓ |

La clave QA solo se usó para estas pruebas. Al terminar se restauró la clave original (comprobada por hash), se restauró el horario del miércoles (09:00–18:00) y el estilo `moderate`, y se verificó que la clave QA no queda en el Vault ni en ningún archivo. El respaldo `qa_backup_prodeseg_test_openai_bot_20261013` se borró a mano el 14-oct; la clave QA tiene 0 copias y la del bot es la original (comprobado por hash).

**Reservas de prueba:** las de las conversaciones 36, 39 y 41 (jueves 15/10, 09:00-11:00) se cancelaron en el calendario y en `scheduled_appointments` el 14-oct; la de la 42 ya se había cancelado desde el chat.

## Cuarta ronda (15–16 de octubre): auditoría de las pruebas manuales

### Resumen ejecutivo

El 15-oct el usuario probó Prodeseg Test a mano (conversaciones 58 a 66, hora de
Guayaquil) y dejó la evidencia en un `.txt`/`.zip`. Se revisaron las nueve
conversaciones completas en `cw.messages_v2`, porque la API de Chatwoot solo devuelve
los últimos ~20 mensajes.

Se encontraron **20 fallos (B01-B20)**: 1 crítico, 8 altos, 7 medios y 4 bajos. El
patrón común: el asistente trataba como **dato** o como **«Otro»** cualquier cosa
que no fuera un dato (dudas, quejas, confusiones), y dejaba morir la conversación.
La regla de fondo del negocio es que el asistente es **vendedor**: responde, explica
y vuelve a invitar a agendar.

Se corrigieron 19 de los 20, todos para **todos los negocios** (nada específico de
Prodeseg); B16 queda como riesgo conocido. Las correcciones se probaron en vivo en las
rondas 4 y 5 (tablas más abajo). El 19-oct se corrigieron además tres cosas que esas
rondas dejaron abiertas: B08, el nombre por partes en los datos antes de agendar y la
cancelación determinista (sección «Cierre del 19 de octubre»).

Configuración de Prodeseg Test (v5) usada para juzgar:

- Nombre obligatorio al inicio; teléfono opcional; correo y ciudad obligatorios.
- P1: «Otro» y «Accidentes Personales» derivan a una persona.
- Cupo 1, intervalo de 30 minutos, reuniones de 15 minutos.

### Matriz de fallos

| ID | Sev. | Conv. | Fallo | Corrección | Estado |
|---|---|---|---|---|---|
| B01 | CRÍTICO | 58 | Tras elegir día y hora y decir «sí» dos veces, no agendó y volvió a pedir día y hora. | Paso de resumen y confirmación obligatorio. Si el bot acaba de resumir y el cliente confirma, el turno ordena emitir la plantilla de confirmación (`SCHEDULING_RULES_2026_10_15`, `confirmedLine`). | Corregido, probado (67, 68) |
| B02 | ALTO | 61, 63 | Una confusión ante P1 («pero qué vende», «¿para qué es esto?») cayó en «Otro», se derivó y el chat murió. | `looksLikeConfusion` + acción `explain_question` (explica la pregunta y repite las opciones). El clasificador nunca usa «Otro» para «no entendí». La derivación es reversible: «no quería un asesor» retoma donde estaba. | Corregido, probado (67, 71, ronda 5) |
| B03 | ALTO | 62 | «jaime» → «cevalos» → «cevalos es mi apellido»: pidió nombre y apellido para siempre. | `parsePersonNameParts` entiende «mi apellido es X», «X es mi apellido», «soy X Y». El nombre suelto se guarda como parcial (`full_name_partial`) y se combina con el apellido. Se guarda en formato título. | Corregido, probado (69) |
| B04 | ALTO | 58, 59, 64, 65 | Teléfonos inválidos aceptados («0000000000», 11 y 12 dígitos). | `normalizePhone`: Ecuador `09XXXXXXXX`, fijo `0[2-7]XXXXXXX`, `9XXXXXXXX` → `0…`, `+593…`; cualquier país con `+` y 8-15 dígitos. Rechaza dígitos repetidos y longitudes imposibles. El país sale del perfil de facturación del negocio o de su zona horaria. | Corregido, probado (69) |
| B05 | ALTO | 65 | El teléfono es opcional, pero ante «no» respondió «no válido». | `wantsToDeclineField` («no», «no tengo», «paso», «después»…) salta un dato opcional. Un valor inválido en un dato opcional se pide **una vez más** con «Es opcional: si prefiere no darlo, escriba "no"» y al segundo se salta. | Corregido, probado (67, ronda 5) |
| B06 | ALTO | 58, 59 | «es para mi mamá», «¿invitación de qué?» respondidos con «correo no válido». | `looksLikeFieldAttempt`: una pregunta, queja o comentario se responde y el dato se pide de nuevo; nunca «no parece válido». Un teléfono válido enviado mientras se pide otro dato se guarda («Gracias, guardé su teléfono.»). Una ciudad sin letras no se acepta. | Corregido, probado (67, ronda 5) |
| B07 | ALTO | 58 | «que opciones hay no se como funciona» se aceptó como respuesta de P2. | En preguntas de texto libre, una duda o confusión (con o sin «?») se trata como información. | Corregido |
| B08 | ALTO | 61, 63, 64, 66, 71 | Etiquetas que no correspondían al estado del lead. | **Corrección del diagnóstico (19-oct):** el 16-oct se atribuyó a un hueco de sincronización hacia `cw.*`, y era falso. `cw.conversation_label_events_v2` muestra que todo cambio llegó a la base en unos 2 s. Los fallos reales eran dos. (1) **Toda derivación sumaba `interesado`** (SQL facturable), incluidas las causadas por respuestas sin sentido o por confusión (61, 63, 71) y la de una opción configurada para derivar (66). La definición oficial (`DEFINICION_OPERATIVA_SQL_v2.0.md`) dice que solo es SQL si el cliente pidió un asesor. Ahora el motor devuelve `handoffReason` (`human_request` / `configured_option` / `no_match`) y `HANDOFF_SQL_2026_10_19` suma `interesado` solo si el cliente pidió una persona o ya había calificado. El registro `lead_sql_classifications` sigue a la etiqueta (`SQL_AUDIT_FOLLOWS_LABELS_2026_10_19`). (2) Cancelar bajaba a `solicita_informacion` (64): es B09. | Corregido (pruebas unitarias) |
| B09 | MEDIO | 64 | Cancelar quitó `interesado` a un lead ya calificado. | `CANCEL_KEEPS_INTERESADO`: al cancelar vuelve a `interesado` si el lead tenía `interesado`, `tiene_dudas` o `cita_agendada`; si no, a `solicita_informacion`. | Corregido, probado (68) |
| B10 | ALTO | todas | La LOPD nunca se enviaba. | `LOPD_2026_10_15`: el texto sale de `PLANTILLA_LOPDP` del prompt publicado. Se envía **una sola vez**: junto a «Mucho gusto, {nombre}» si el nombre se pidió al inicio, o justo antes de la confirmación de la reserva si no. Marca `_lopd_notified`. | Corregido, probado (67) |
| B11 | MEDIO | 58, 59, 64, 65 | Tras las preguntas filtro pedía el teléfono sin decir para qué. | Bandera `transition`: «Perfecto. Para coordinar su reunión con un asesor sobre {producto}, necesito algunos datos.» | Corregido, probado (67) |
| B12 | MEDIO | 58, 64, 65 | Horarios en una línea larga o como rango. | Horarios preformateados en código: hasta 2 días con 6 horas, una por línea, y «Si prefiere otro día u hora, dígamelo y lo reviso.» | Corregido, probado (67) |
| B13 | MEDIO | 58 | «jueves» tras «la siguiente semana» tomado como el de esta semana; 9:45 no ofreció 9:30 ni 10:00. | Reglas del turno: el día es el de la semana indicada, una fecha ambigua se pregunta, una hora fuera del intervalo ofrece las dos libres más cercanas y vale la última elección válida. | Corregido, probado (67: 9:45 → 9:30/10:00) |
| B14 | MEDIO | 60, 62 | Negarse a dar el nombre o volver a saludar recibía el mismo recordatorio robótico. | Negativa → explicación de por qué se pide y que mientras tanto responde dudas. Un nuevo saludo → «¡Hola de nuevo!» + el pedido. | Corregido, probado (70) |
| B15 | MEDIO | 61, 63, 64 | Tras responder dudas no invitaba a agendar. | `ctaLine`: tras una duda sin paso pendiente, una sola invitación a agendar (sin repetirla si el turno anterior ya hablaba de agendar). | Corregido |
| B16 | MEDIO | 59 | Respuestas desfasadas un mensaje cuando el cliente escribe muy rápido. | Cada mensaje que llega después de la espera de agrupación (40 s) lanza otra ejecución. No se encontró un punto seguro para descartar la respuesta vieja sin arriesgar que no salga ninguna. | **Riesgo conocido**, sin cambio |
| B17 | BAJO | 59, 70 | Doble pedido del nombre: lo pedía el modelo y lo añadía el sistema. | El turno le dice al modelo que no pida datos (`noDataAskLine`) y, si igual lo hace, `FIELD_ASK_DEDUPE_2026_10_16` retira su frase antes de añadir el pedido del sistema. | Corregido, probado (ronda 5) |
| B18 | BAJO | 64, 65 | Agendó sin resumen previo. | Igual que B01. | Corregido |
| B19 | BAJO | 64, 65 | Nombre en minúsculas; la cancelación mezclaba «tú» y «usted». | Nombre en formato título. La mezcla de «tú» no se repitió en las rondas 4 y 5. | Corregido (nombre) |
| B20 | BAJO | — | Las confirmaciones no avisaban de revisar spam. | `BOOKING_CONFIRMATION_2026_10_15` añade «📬 … revise Spam o Correo no deseado y márquelo como "No es spam".». En reuniones, el recorte de la confirmación completa (`RESPONSE_CHUNKER_FINAL`) lo borraba: `CONFIRMATION_NOTICES_2026_10_16` lo conserva, igual que la LOPD. | Corregido, probado (ronda 5) |

**Validado como correcto** en las pruebas del usuario:

- Reserva, invitación y correo entregados con **Yahoo** (64) y **Outlook** `outlook.es` (65).
- **Hotmail** aceptado y guardado (58).
- Cancelar (64) dejó la reserva `cancelled` y **borró el evento** del calendario.
- Lista del catálogo (61) y duda entre opciones resuelta con la ficha (66).
- «Agéndeme una reu» entró directo al flujo (65).
- «Para mi mamá» en P2 derivó (66), como lo tiene configurado el negocio.

El correo se valida solo por forma (`usuario@dominio.ext`), así que sirve cualquier
proveedor: Gmail, Outlook, Hotmail, Yahoo, corporativos o educativos. La
identificación acepta de 5 a 20 letras o dígitos, sin un formato fijo por país.

### QA en vivo (ronda 4, 16-oct: conversaciones 67-71)

| Conversación | Caso | Resultado |
|---|---|---|
| 67 | Confusión, teléfono opcional, duda durante los datos, Hotmail, 9:45, resumen y reserva | Bienvenida y LOPD tras el nombre ✓. «¿para qué es esto?» llegó al modelo: faltaba `explain_question` en la lista de respuestas directas de n8n. **Corregido** (ronda 5). Transición ✓, «no» salta el teléfono ✓, «¿invitación de qué?» respondido ✓, horarios en vertical ✓, 9:45 → 9:30/10:00 ✓, resumen + «¿Confirmo su reunión?» ✓, «sí» → reserva del lunes 19 a las 09:30 ✓. **Faltó el aviso de spam.** **Corregido** (`CONFIRMATION_NOTICES_2026_10_16`). |
| 68 | **Prueba de cupo**: pide exactamente el lunes 19 a las 09:30 que reservó la 67 | Rechazada con alternativas libres; reserva a las 10:00 ✓. Cancelada → etiqueta `interesado` ✓. En la base quedó una sola reserva activa en ese horario. |
| 69 | Nombre por partes y teléfonos inválidos | «jaime» + «cevallos es mi apellido» → «Mucho gusto, Jaime» ✓. «0000000000» y «098653123656» rechazados ✓. |
| 70 | Negarse al nombre, nuevo saludo, «¿parqueadero?» | Explicación ✓, «¡Hola de nuevo!» ✓, «son virtuales» ✓. El nombre se pidió **dos veces** (modelo + sistema). **Corregido** (B17). |
| 71 | Dos respuestas sin sentido y «no quería un asesor» | Derivación y vuelta a P1 ✓. |

### QA en vivo (ronda 5, 16-oct)

Reprueba de lo que la ronda 4 dejó abierto (juego `round5`, 19 turnos):

| Conversación | Caso | Resultado |
|---|---|---|
| 72 | «quiero agendar una reunión» → nombre → «¿para qué es esto?» → vehicular → valor → teléfono «1234567» → «7654321» → «0991234567» con el correo pendiente → Outlook → Guayaquil → «el martes 20 a las 11» → «sí» → cancelar | Entra directo al flujo ✓, LOPD tras el nombre ✓. **`explain_question`** explica la pregunta y repite las opciones, sin derivar ✓. Transición antes de los datos ✓ y etiqueta `interesado` ✓. Teléfono inválido: primero «Es opcional: si prefiere no darlo, escriba "no"», al segundo «Sin problema, seguimos sin ese dato.» ✓. El teléfono enviado con el correo pendiente se guarda («Gracias, guardé su teléfono.») ✓. Horarios en vertical, **sin el lunes 19 a las 09:30**, ocupado por la reserva de la 67 (cupo 1) ✓. Resumen + «¿Confirmo su reunión?» ✓. Reserva con el **aviso de spam** en la confirmación y etiquetas `cita_agendada` + `interesado` ✓. **Cancelar no terminó**: ante «quiero cancelar mi reunión» el modelo pidió nombre o correo y, tras «1», listó la reunión y pidió «sí o no» en vez del número; la prueba se acabó ahí. Hallazgo abierto: el listado de cancelación lo redacta el modelo y varía (en la 68 salió bien). La reserva se canceló a mano en la base. |
| 73 | «hola» → nombre → «pero qué vende» | Lista completa del catálogo con nombre y precio (singular «vende» reconocido) y P1 una sola vez ✓. |
| 74 | «hola» → «¿tienen parqueadero?» | «Las reuniones son virtuales» y **un solo** pedido del nombre ✓ (en la 70 salía dos veces). |

### Reservas de prueba que quedan

- **67** (lunes 19/10, 09:30) y **72** (martes 20/10, 11:00), creadas por la QA: `cancelled` en `scheduled_appointments` el 16-oct. **Sus eventos siguen en el calendario de Google de Prodeseg Test** y hay que borrarlos a mano (el código no tiene cliente de Calendar fuera de n8n).
- **65** (viernes 16/10, 13:00, prueba manual del usuario con `outlook.es`): sigue `scheduled`. Cancelarla si no se va a usar.

### Cierre del 19 de octubre

**Cancelación determinista (hallazgo de la conversación 72).** El listado para cancelar
lo redactaba el modelo. Unas veces pedía nombre o correo antes de listar y otras pedía
«sí o no» en vez del número, así que el camino que borra (número → `delete quote` →
evento eliminado) nunca corría. Ahora `CANCEL_LIST_2026_10_19` (`BOT_PARSE_RESPONSE`,
citas y reuniones) detecta la intención de cancelar («cancelar», «anular», «eliminar»;
no «reprogramar» ni «cambiar») y, si la conversación tiene reservas futuras,
**reemplaza** la respuesta del modelo por un listado armado en código. El listado sale
de las reservas reales de esa conversación: número, producto, fecha, hora y, en citas,
la sede. Termina con «Responda únicamente con el número». Sin reservas, queda la
respuesta del modelo. Además, con una sola reserva listada, «sí» o «confirmo» cuentan
como «1» (`CANCEL_YES_2026_10_19`). Una prueba ejecuta el detector real de n8n contra el
texto generado y confirma que lo reconoce en los dos workflows.

**Nombre por partes en los datos antes de agendar.** Al inicio ya funcionaba. Si el
nombre se pedía después (negocios que no lo piden al inicio), «jaime» → «cevallos»
pedía el apellido sin fin y no guardaba nada. Ahora ambos caminos usan
`resolveNameTurn`: con solo el nombre responde «Gracias, Jaime. Ahora solo me falta su
apellido. ¿Me lo comparte?», sin volver a pedir «nombre y apellido», y guarda «Jaime
Cevallos».

**Etiquetas (B08).** Ver la fila B08 de la matriz.

**SQL ya facturados por el fallo de B08 en Prodeseg Test:** las conversaciones 61, 63,
66 y 71 quedaron en `billing_qualified_leads` (la tabla es monotónica: el arreglo evita
casos nuevos, pero no borra los ya contados). No se tocaron; son de un negocio de prueba.

Estos cambios se verificaron con pruebas unitarias que ejecutan el código real de los
nodos, y con `verify:n8n` §61. No se repitió una conversación en vivo: la clave QA ya
se había borrado a pedido del usuario.

La clave QA solo se usó en estas pruebas. Al terminar (16-oct) se restauró la clave
original del bot (comprobada por hash), se restauró el horario del viernes
(09:00-18:00) y se verificó que la clave QA no queda en el Vault (0 copias por hash) ni
en ningún archivo. El respaldo `qa_backup_prodeseg_test_openai_bot_20261016` (que guarda
la clave **original**, no la QA) se borra a mano, porque el permiso de borrado en el
Vault se rechaza desde la sesión del asistente.

## Reversión

Si falla el recorrido, cambiar solo el rollout del negocio a `off`, restaurar el JSON previo del workflow y redesplegar las Edge Functions desde el commit anterior. Se puede restaurar la versión anterior del prompt desde el historial de Asistente de Ventas. Mantener solicitudes, avisos, auditoría y facturas ya emitidas; no recalcular consumos asentados. Volver a `enforce` solo tras comprobar saludo, derivación, correo y autorización de agenda.
