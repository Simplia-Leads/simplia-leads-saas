# Mapa de la conversación

| | |
|---|---|
| **Versión** | 1.7 |
| **Fecha** | 2026-12-21 (1.7: preguntas sobre las sedes, hora fuera del horario de la sede y volver después de una cita que ya pasó; 1.6: la negación no se corrige sin un caso real; 1.5: ir directo a la rama de las preguntas filtro cuando un solo camino lleva ahí) |
| **Alcance** | Todos los negocios, citas y reuniones. Motor de calificación y nodos directos de n8n |
| **Dónde se comprueba** | `tests/conversation/matrix.test.mjs`, dentro de `npm run check`. Sin modelo y sin costo |
| **Relacionado** | [Manual del asistente](./MANUAL_DEL_ASISTENTE_DE_VENTAS.md) · [Contrato conversacional](../qa/CONTRATO_CONVERSACIONAL.md) · `N8N_WORKFLOW.md` §79 y §84 |

## Para qué sirve

El objetivo del asistente es **llegar a la cita o reunión por el camino que el negocio configuró**. Este documento dice qué hace con cada mensaje en cada etapa. Si cambias algo de esto, cámbialo aquí y en la tabla de la prueba.

Existe porque los fallos aparecían de uno en uno: nadie había escrito «hola» en la Pregunta 2 de PRODESEG, y elegía Seguro de Hogar. Al recorrer todas las etapas con todo lo que un cliente escribe, salieron de golpe. Ahora **cada etapa × cada tipo de mensaje × cada negocio** es una prueba, y una combinación sin decisión hace fallar `npm run check`.

## Cómo se lee un mensaje

Primero se identifica qué quiso decir el cliente, sin modelo (`classifyVisitorMessage`, `supabase/functions/_shared/visitor-message.ts`). Luego la etapa decide qué hacer.

| Tipo | Ejemplos |
|---|---|
| Saludo | «hola», «buenas tardes», «hola, qué tal» |
| Acuse | «gracias», «ok», «listo», 👍, «ok, gracias por la información» |
| Rechaza a la persona | «no quiero un asesor», «prefiero seguir por aquí» |
| Gestiona una reserva | «quiero cancelar mi cita», «quiero cambiar la hora», «reagendar» |
| No le interesa | «no me interesa», «no gracias», «solo preguntaba», «ya no quiero nada» |
| Lo deja para después | «después», «lo voy a pensar», «ahora no puedo», «hasta luego», «no» |
| Objeción | «está muy caro», «no tengo presupuesto» |
| Se adelanta con un dato | «Ana Pérez», «me llamo Ana», un teléfono, un correo, «el martes a las 10» |
| Cualquier otra cosa | Lo único que puede contar como respuesta equivocada |

También se reconocen fuera de ese módulo: pedir agendar (`wantsToBook`), una duda o queja **sin nada más en el mensaje** (`standsAloneAsDoubt`), no entender (`looksLikeConfusion`), pedir una persona (`classifyGlobalConversationIntent`) y una pregunta (`looksLikeInformationRequest`).

**La opción del negocio siempre gana.** Si el cliente escribe el número, el texto exacto o el emoji de una opción, es su respuesta, aunque esa opción se llame «No me interesa» o «Después». «Sí» y «no» eligen la única opción que empieza con esa palabra («Sí, quiero», «No tengo seguro»). Igual con una sola palabra que aparece en una opción: «persona» responde a «Persona natural», y pide una persona si ninguna opción la lleva.

## Qué hace en cada etapa

| Mensaje | Pregunta con opciones | Pregunta abierta | Faltan datos | Derivado | Descartado | Ya reservó |
|---|---|---|---|---|---|---|
| Saludo | Repite la pregunta | Repite la pregunta | Vuelve a pedir el dato | Responde | Responde | Asistente normal |
| Acuse | Repite la pregunta | Repite la pregunta. «Sí» es respuesta | Vuelve a pedir el dato | Responde | Responde | Asistente normal |
| Rechaza a la persona | Repite la pregunta | Repite la pregunta | Vuelve a pedir el dato | Retoma | Responde | Asistente normal |
| No le interesa | Cierra | Cierra | Cierra, salvo que rechace dar ese dato | Cierra | Cierra | Asistente normal |
| Lo deja para después | No insiste | No insiste. «No» es respuesta | No insiste, salvo que rechace dar ese dato | No insiste | No insiste | Asistente normal |
| Objeción | Responde y repite | Es la respuesta | Responde y vuelve a pedir | Responde | Responde | Asistente normal |
| Se adelanta con un dato | Lo guarda y repite | Es la respuesta | Es el dato | Lo guarda y responde | Lo guarda y responde | Asistente normal |
| Gestiona una reserva | «No veo reservas» y repite | «No veo reservas» y repite | «No veo reservas» y vuelve a pedir | «No veo reservas» | «No veo reservas» | Asistente normal |
| Pide agendar | La guarda y repite | Repite la pregunta | Vuelve a pedir el dato | Retoma | Retoma si hay camino | Solicitud nueva |
| Pide algo concreto | Sigue esa ruta | Sigue esa ruta | Sigue esa ruta | Retoma por esa ruta | Retoma por esa ruta | Solicitud nueva |
| Nombra una opción suelta | Es la respuesta; si es de más abajo, va a su rama o la guarda (ver «Ir directo a la rama») | Es la respuesta | La lee como el dato | La guarda. Retoma si no pidió una persona | Retoma | Asistente normal |
| Duda o queja sola | Ofrece una persona | Ofrece una persona | Ofrece una persona | Responde | Ofrece una persona | Ofrece una persona |
| No entiende | Explica la pregunta | Explica la pregunta | Ofrece una persona | Responde | Ofrece una persona | Ofrece una persona |
| Pide una persona | Deriva | Deriva | Deriva | «Ya le avisé» | Deriva | Solicitud nueva y deriva |
| Pregunta por las sedes (citas con sedes) | Las muestra sin modelo y sigue en su pregunta | Igual | Informa y vuelve a pedir | Responde el modelo | Responde el modelo | Asistente normal |
| Pregunta | Responde y repite, o queda en su rama si un solo camino lleva ahí | Responde y repite | Responde y vuelve a pedir | Responde | Responde | Asistente normal |
| Otra cosa | Reformula, luego al destino configurado | Es la respuesta | La lee como el dato | Responde | Responde | Asistente normal |

**Ninguna de estas salidas gasta intentos ni cambia lo ya respondido, salvo «Otra cosa» en una pregunta con opciones.** Solo ahí cuenta como intento fallido.

Con reserva activa en esa conversación, gestionarla pasa al asistente normal, que lleva la cancelación y el cambio de hora. Mientras elige horario sin reservar todavía, «cambiar la hora» sigue siendo parte de esa conversación y lo atiende el modelo.

## Ir directo a la rama

Decisión del dueño del 2026-12-10, a partir de Metrovalores: su cliente escribió «quiero invertir en papel comercial AAA o AA+» y el asistente le preguntó «¿comprar o vender?», aunque «Papel Comercial» solo existe comprando.

**La regla: se deduce solo lo que es igual en todas las formas de leer al cliente.** En cada pregunta pendiente:

1. Si el mensaje, o lo que el cliente dijo antes, nombra una opción de esa pregunta, la toma.
2. Si no, mira qué opciones de esa pregunta llevan a alguna pregunta de más abajo donde el mensaje sí nombra una opción. Si es **exactamente una**, la elige sola, guarda su captura y sigue bajando.
3. Si son dos o más, se detiene y hace esa pregunta, con lo que dijo guardado para más abajo.

| Momento | Ejemplo (árbol real de Metrovalores) | Qué hace |
|---|---|---|
| Primer mensaje | «quiero invertir en papel comercial AAA o AA+» | Comprar (deducido) → Papel Comercial → pregunta el monto |
| Primer mensaje, opción de dos ramas | «tengo una nota de crédito que quiero negociar» | Pregunta «¿comprar o vender?». Con «Vender», va directo a la pregunta de la nota |
| Pregunta en pantalla | «¿comprar o vender?» → «papel comercial» | Salta al monto |
| Pregunta del cliente | «¿cuál es la rentabilidad del papel comercial?» | Responde y queda en el monto |
| Pregunta sobre una opción en pantalla | «¿qué son las obligaciones?» con los instrumentos en pantalla | Responde y repite: preguntar qué es algo no es elegirlo |
| Cambio de rama | eligiendo qué comprar: «mejor quiero vender acciones» | Vender → Acciones |

**Límites:** se lee igual de estricto que «ya lo dijo» (nombre completo o sinónimo, sin número ni negación, una sola coincidencia). Solo deduce en preguntas de una opción y solo por opciones que siguen a otra pregunta. Una salida final (agenda, equipo, no aplica) nunca se deduce. De una respuesta de varias líneas cuenta la primera y, si es sede, también su nombre. Lo nombrado dentro de una pregunta del cliente se guarda aparte (`state.questionMentions`) y solo sirve para deducir. El paso deducido queda con `source: "inferred"`.

**Lo comprueban** los goldens literales de Metrovalores (`tests/conversation/goldens.test.mjs`) y la invariante «va a su rama si solo una lleva ahí; si no, pregunta sin gastar intentos», sobre los árboles reales de todos los negocios.

## Sedes, solo en citas

Detalle en el [manual](./MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §21. Todo sale sin modelo (`_shared/branch-questions.ts`, `_shared/agenda-slots.ts`).

| Momento | Ejemplo | Qué hace |
|---|---|---|
| Al empezar o con una pregunta en pantalla | «¿dónde tienen agencias?» | Lista por ciudad y queda en «¿De qué ciudad nos escribe?» |
| Igual | «Quito» después de esa lista | Las sedes de Quito, con todos sus datos |
| Igual | «quiero una cita en Condado Shopping» | Salta a esa sede y pide los datos |
| Igual | «¿dónde queda la sede Norte?» | Sus datos y «¿Desea agendar su cita en esta sede?» |
| Faltan datos | «¿qué horario tienen?» | El de su sede, y vuelve a pedir el dato |
| Eligiendo la hora | «el sábado a las 4», cerrado a esa hora | El horario de esa sede ese día y horas libres |
| Cualquiera | «¿tienen en Otavalo?», sin sede ahí | Lo responde el modelo con las preguntas frecuentes |

## Retomar

Todo vuelve al camino que lleva a agendar, sin bucles.

| Situación | Qué retoma | A dónde vuelve |
|---|---|---|
| Pidió una persona | Pedir agendar, un deseo claro («quiero un seguro médico») o rechazar a la persona | A la última pregunta que sí lleva a agendar |
| Derivado por una opción o por no encajar | También una opción suelta de esa ruta | Igual |
| Pidió una persona durante los datos | Pedir agendar | A los datos, sin repetir preguntas. Si pide otro producto, a esa ruta |
| Descartado por una opción | Pedir agendar o nombrar otra opción | Igual. Si ninguna lleva a agendar, responde sin prometer nada: nadie fue avisado |

- **Nunca elige por el cliente:** si falta saber si cotiza o quiere asesoría, lo pregunta. Lo que ya nombró se usa al llegar a esa pregunta, y no se le pregunta otra vez.
- **Dos veces como máximo por solicitud.** Después, o si ninguna respuesta lleva a agendar, el equipo coordina por el chat.
- **Se le dice que puede:** el aviso de derivación agrega «Si prefiere agendar ahora mismo, dígamelo y seguimos por aquí» solo si es cierto (`canResumeBooking`).
- **Sin otro correo:** el aviso al equipo sale una sola vez por solicitud.

## Después de reservar

Cancelar, cambiar la hora y las preguntas siguen con el asistente normal. **Pedir agendar o pedir otro producto abren una solicitud nueva** (`planAfterBooking`); «no quiero reunión» no abre nada.

- **Otro producto:** un deseo («busco», «estoy buscando», «quiero», «me gustaría», «también quiero»…) más el nombre completo de otra opción del árbol. La solicitud nueva **arranca en esa ruta** (`afterBookingRouteChange`): conserva las respuestas que siguen valiendo, no repite la primera pregunta y pide solo los datos de esa ruta.
- **Pedir agendar sin nombrar otro producto:** la solicitud nueva vuelve a recorrer las preguntas desde la primera.
- **Si su cita ya pasó, o el equipo ya resolvió su caso:** también lo reabren un «sí, agendemos» o un día con hora, siempre desde la primera pregunta. Con la cita todavía por venir, ese mismo mensaje es del asistente normal, que la reagenda.

La solicitud nueva **solo hereda los datos que no dependen de una ruta** (nombre, teléfono, correo, identificación, ciudad). Lo que aplicaba a esa ruta (una placa, unas edades) es de la reserva anterior.

**Sinónimos:** «carro» abre la ruta de «Seguro Vehicular» solo si el negocio lo escribió en los «Sinónimos» de esa opción (`aliases`). Un alias cuenta como el nombre completo. Un sinónimo no declarado no abre la ruta: fuera de la pregunta que está en pantalla, el clasificador no se consulta.

«Ya tengo mi cita agendada» o «¿a qué hora es mi reunión?» hablan de la que ya tiene: no abren nada.

## Datos que el cliente da antes de tiempo

Se guardan y no se le vuelven a pedir (`extractHeldValues`). Solo lo que no puede ser otra cosa:

| Dato | Se guarda si | No se guarda |
|---|---|---|
| Correo | Aparece en el mensaje | |
| Teléfono | Va solo en su parte del mensaje, o el mensaje dice que es un teléfono | «Mi presupuesto es 1500000» |
| Nombre | Se presenta: «soy Ana Pérez», «me llamo Ana Pérez» | «Ana Pérez» a secas, porque «Toyota Corolla» también lo parece. «Soy de Quito», «soy abogado» |
| Solo el nombre de pila | «Soy Ana», con mayúscula: después solo se le pide el apellido | «soy abogado», en minúscula |

Solo se guardan los datos que ese negocio pide, y solo si son válidos. En una pregunta abierta no se guarda nada, porque ese mensaje es la respuesta.

**Lo que responde pensando en agendar no es un nombre.** «El primer horario disponible» se rechaza y se vuelve a pedir el nombre, también cuando es lo único que falta en la etapa de datos. Antes se guardaba, y el cliente leía «¡Recuerde El!» (`extractPersonName`).

**Una opción de palabras comunes** solo se toma de lo adelantado si el mensaje termina exactamente en ella: «…un seguro médico para mí» elige «Para mí», y «…para mi esposa» no elige nada (`matchMentionedOptionKey`).

**Datos en varios mensajes** (opción de cada negocio, apagada por defecto, solo un interruptor): con más de 5 datos, primero los generales y después los de la ruta, en tandas de 5 como máximo, con encabezados automáticos («Gracias. Ahora, para su {producto}, compártame:»). Lo que el cliente adelanta de otra tanda se guarda igual. Detalle en el manual, §18.

**Todo en un mensaje:** «Soy Ana Pérez, 0991234567, ana@correo.com, quiero cotizar un seguro vehicular» guarda los tres datos, responde las preguntas que pueda y pide solo lo que falta. Lo que quiere el cliente se lee sin sus datos (`withoutHeldValues`), porque si no ocupaban el lugar de «quiero cotizar» y no se elegía nada.

La fecha que pide no se guarda aparte: el modelo la ve en el historial al ofrecer horarios.

### Qué responde en cada salida

| Salida | Texto |
|---|---|
| Saludo | ¡Hola! 😊 Con gusto seguimos. *(y el paso pendiente)* |
| Acuse | Con gusto. Para continuar: *(y el paso pendiente)* |
| Se adelanta con un dato | Gracias. Primero, para orientarle mejor: *(y la pregunta)* |
| Rechaza a la persona | De acuerdo, seguimos por aquí. *(y el paso pendiente)* |
| Pide agendar, en una pregunta abierta o en los datos | Con gusto le ayudo a agendar. Primero: *(y el paso pendiente)* |
| No le interesa | La plantilla `PLANTILLA_NO_INTERES` del negocio. Si no existe: «Apreciamos mucho su tiempo. Si en otra ocasión…» |
| Lo deja para después | Sin problema. Cuando guste, aquí estaré para seguir con usted. |
| Gestiona sin reserva | No veo ninguna reserva registrada en esta conversación. *(y el paso pendiente)* |
| Queja | Disculpe las molestias. Si prefiere que una persona de nuestro equipo continúe con usted, ¿desea que le avise? |
| Duda | Con gusto le ayudo a aclararlo. Si prefiere que una persona… |

## Cuándo se da por descartado

Solo en tres casos, y siempre puede volver:

1. **El cliente dice que no le interesa.** Queda `desinteresado`, salvo que ya haya una persona avisada (`tiene_dudas`) o una cita (`cita_agendada`). No recibe recordatorios, porque esa etiqueta no entra en la campaña de seguimiento.
2. **Eligió una opción que el negocio configuró para descartar.**
3. **Una persona lo cierra.**

Un error del asistente nunca descarta a nadie. Si vuelve después de decir que no le interesa, sigue donde iba: nada de lo que respondió se borra, y si califica la etiqueta avanza como siempre.

## Cuándo pasa a una persona

- Si la pide, en cualquier etapa. Una frase («quiero hablar con alguien») o la palabra sola («persona»).
- Si acepta la oferta, y solo en el mensaje siguiente a esa oferta. Un «sí» más adelante ya contesta otra cosa.
- Si eligió una opción configurada para derivar. **Si esa salida tiene «Pedir datos antes de pasar al equipo»** (una opción, «sin respuesta clara» o una respuesta libre), primero pide solo los datos que eligió esa salida (en reuniones, correo y ciudad se omiten si no los da) y después deriva (manual, §8). Qué salidas quedan registradas como SQL calificado: manual, §22.
- **Con «Ofrecer contacto con un asesor sin agendar» encendida** (opción del negocio), mientras se piden los datos o se elige la hora: «solo envíeme la cotización», «sin agendar», «que me contacten». Un «sí» suelto no cuenta. Detalle en el manual, §8.
- Tras dos respuestas sin relación, cuando el negocio no configuró otro destino. **Si lo configuró, se respeta:** seguir con otra pregunta, calificar o descartar. Una pregunta bloqueante nunca se salta. Hasta el 2026-11-05 este ajuste no se aplicaba y siempre derivaba.

## Cuando algo falla o el negocio está cerrado

**Un cliente nunca se queda sin respuesta, y el negocio se entera.** Antes, si fallaba el modelo o la transcripción, o si escribía fuera de horario, el cliente no recibía nada y el aviso solo le llegaba a Simplia.

| Qué pasa | Qué recibe el cliente | Qué queda |
|---|---|---|
| La cuenta de OpenAI **del negocio** no tiene saldo o su clave es inválida | «Disculpe, tuve un inconveniente para responderle en este momento. Su mensaje quedó registrado y le responderemos por este mismo chat lo antes posible.» | Incidente `model_failed`, aviso **urgente** en la app («Recargar saldo en OpenAI» / «Cambiar la clave»), correo al negocio con la causa y motivo en «Leads por atender». **Simplia no recibe alerta** (2026-12-02): solo lo arregla el negocio. Con la clave de Simplia (prueba gratuita, QA) sí la recibe. Detalle: `N8N_WORKFLOW.md` §79, «Única excepción» |
| OpenAI rechaza la petición por otra causa o responde vacío | Lo mismo | Incidente `model_failed`, aviso en la app y motivo en «Leads por atender». Simplia recibe su alerta de siempre |
| La llamada a OpenAI ni siquiera responde | Lo mismo | Igual |
| Falla el motor, la base de datos o un nodo de código, en cualquier paso antes de la primera respuesta | Lo mismo | Igual, y el incidente y la alerta dicen qué nodo falló |
| No se puede descargar o transcribir un audio | «Disculpe, no pude escuchar su audio. ¿Me lo puede escribir, por favor?» | Incidente `audio_failed`, y lo demás igual |
| Escribe fuera del horario configurado | «Gracias por escribirnos. En este momento estamos fuera de horario. Le responderemos a partir de mañana a las 09:00.» Una vez cada 12 horas por conversación | Incidente `out_of_hours` y motivo en «Leads por atender». Sin alerta: no es un fallo |

**Sin aviso de horario** con el asistente apagado (`bot_disabled`) o con una persona atendiendo (`agente`). Un negocio sin horario configurado nunca llega a esa rama. Si ningún día abre, dice «en cuanto estemos disponibles» en vez de inventar una hora.

**El aviso en la app** (`AssistantIncidentBanner`) lo ve quien administra el negocio, durante 24 horas, y dice qué hacer según la causa: recargar su cuenta de OpenAI, revisar la clave en Asistente de Ventas → Cuenta y objetivo, o que Simplia ya recibió el aviso. No aparece en la prueba gratuita, porque la clave es de Simplia y el negocio no podría hacer nada.

**El error sigue su curso a propósito.** Los nodos avisan al cliente, registran y vuelven a lanzar el error, para que el flujo de soporte técnico alerte a Simplia. `continueRegularOutput` enmascararía el fallo. Si Chatwoot tampoco responde, el registro y la alerta salen igual.

**La posición del aviso en el lienzo es parte del comportamiento.** Un nodo con `alwaysOutputData` activa sus dos salidas al fallar, y n8n corre primero la rama de más arriba. Por eso `ASSISTANT_FAILURE_NOTICE` está arriba de todo: al lanzar el error corta la ejecución. Si se mueve hacia abajo, el asistente responde sin memoria y después se disculpa, sin ningún error visible. Lo vigilan `verify:n8n` y una prueba.

**La clave no se guarda.** El mensaje de OpenAI puede traer parte de ella, así que `record_assistant_incident` enmascara cualquier `sk-…`. Los incidentes se borran a los 30 días.

**Comprobado en vivo con una clave rechazada** (2026-11-05), en citas y reuniones, también con un audio: [reporte](../qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md).

**Un reintento no responde dos veces.** La cola durable da 15 segundos a n8n para aceptar un evento. Bajo carga, n8n lo recibe y tarda más en contestar, y la cola lo reintenta. La primera ejecución marca la entrega (`BOT_DELIVERY_CLAIM`) y las demás terminan sin responder (`BOT_DELIVERY_FIRST_TIME`). Si la marca falla, el mensaje pasa: un duplicado es mejor que un cliente sin respuesta.

**Campaña de seguimiento:** `interesado` entra en las etapas por defecto de quien la encienda. No se enciende sola, porque consume mensajes del negocio.

## Qué ve el negocio

Lo que el asistente recopila llega a la app. **No hay correos nuevos:** con muchos leads, un correo por cada uno sería ruido. Los dos que ya existen (derivación y reserva) ganan un botón «Ver datos del lead», que abre esa conversación con la ficha a la derecha.

**A quién le llegan los correos:** a los que el negocio configuró en Ajustes → Notificaciones y, si no lo hizo, a su dueño. Solo salen si tiene un buzón conectado. **El de derivación va además al asesor asignado**, cuando el lead tiene uno (`resolveHandoffRecipients`); sin asesor, es idéntico a antes.

| Dónde | Qué muestra | Quién lo ve |
|---|---|---|
| **Ficha del lead**, en la ventana de conversación de Conversaciones (las dos vistas), Seguimiento y Calidad | Qué le interesa, qué respondió, sus datos, qué falta y un botón para copiar todo. Si el negocio no usa el motor, no aparece | Quien ve esa pestaña |
| **Recorrido**, en la misma ficha | Qué pasó y cuándo, desde el primer mensaje hasta la reserva o la cancelación | Igual |
| **Leads por atender**, en Conversaciones (`/?tab=chats&view=atender`) | Quién necesita a una persona, por qué, desde cuándo, qué hacer, su prioridad, su asesor y si alguien del equipo ya le respondió | Todo el equipo. Arranca en «Mis leads» para el asesor y en «Todas» para quien administra; las pastillas cambian de asesor |
| **Dónde se quedan los leads** | Por pregunta, en 30 días: cuántos llegaron, cuántos no respondieron y cuántos pasaron a una persona. **Oculta desde el 2026-12-01** por decisión del dueño; el componente y sus RPC se conservan | Nadie, por ahora |
| **Avisos en el editor de preguntas** | Lo que contradice o pierde algo: la 4.ª pregunta seguida, una salida al equipo que pide datos sin elegir ninguno, datos que ninguna salida pide, una respuesta libre que no se guarda, un dato personal en una pregunta, opciones repetidas. No impiden guardar. **No avisa** (decisión del dueño, 2026-12-22) de una pregunta que no lleva a agendar ni de una opción que pasa al equipo sin pedir datos: son formas válidas de armar el recorrido | Quien edita |
| **Aviso en la app** | El asistente no pudo responder en las últimas 24 horas, y qué hacer | Administrador, salvo en prueba gratuita |
| **Monitor diario** | Una pregunta donde 60 % o más se queda o deriva, con al menos 10 leads en 7 días | Simplia |

**Qué aparece en «Leads por atender»:**

| Motivo | Cuándo |
|---|---|
| El asistente no pudo responder | Falló el modelo o el audio, y nadie le ha respondido todavía |
| Pidió hablar con una persona | Lo pidió él |
| Necesita una persona | Eligió una opción que deriva o no encajó |
| Datos completos, sin agendar | Tiene todo y no reservó |
| Faltan datos | Respondió las preguntas y le falta algo obligatorio |
| Escribió fuera de horario | Recibió el aviso, y nadie le ha respondido todavía |
| Lo dejó para después | Dijo que lo pensaría |
| Agendó | Tiene una cita o reunión futura |

Van en ese orden, de lo más urgente a lo menos, y dentro de cada motivo primero quien lleva más tiempo esperando. El orden es la **prioridad** que muestra la tabla (`priority` del RPC, `leadAttendPriorityLevel`): **Alta**, el asistente falló o pidió una persona; **Media**, faltan datos o se derivó; **Baja**, el resto.

**Dónde vive y por qué (2026-12-01).** Es una vista de Conversaciones, junto al Listado, porque es donde el asesor atiende y es a donde lleva el correo de derivación (`/?tab=chats&view=atender&conversation=<id>`, `leadsToAttendHref` ↔ `leadsToAttendLink` de `_shared/handoff-email.ts`, comparados en `tests/features/conversationsView.test.mjs`). Seguimiento quedó con el trabajo de todo el equipo (Cola de Trabajo Diaria, Citas Agendadas, ventas). La base devuelve los leads de **todo** el negocio con su asesor (`assigned_user_id`/`assigned_user_name`, fila `open` de `lead_assignments`): las pastillas filtran en la pantalla, es una vista y no un permiso, igual que el Listado. **Columnas:** Prioridad · Nombre + ID · Motivo · Qué hacer · Espera · Respuesta del equipo · Asesor · Producto · Contacto · Ver historial de conversación. Encima va la franja «Cómo atender un lead»: revisar, activar «Seguimiento manual», resolver dudas y cambiar el estado.

**«Respuesta del equipo»** sale de `last_human_reply_at`: la última respuesta de una persona **enviada desde la app** (`lead_human_replies`) desde que el lead entró a la lista. Sin ella el lead dice «Sin responder». Hacía falta porque un lead ya atendido se veía igual que uno que nadie tocó hasta que alguien le cambiaba la etapa. Una respuesta escrita fuera de la app no se registra.

**Una fila por conversación, nunca por persona.** La misma persona aparece tantas veces como conversaciones haya tenido, y eso es correcto: cada conversación es un trabajo pendiente distinto, con su propio motivo y su propia espera. Se vio como un error en Prodeseg Test, donde «Ana Pérez» es un nombre de prueba reusado en once conversaciones (29, 46, 75, 81, 82, 84, 93, 111, 112, 114, 115) y la tarjeta mostraba solo el nombre. Lo que se arregló es poder distinguirlas: **cada fila muestra su `ID`**, igual que las tablas de leads, y la búsqueda encuentra ese número tal cual, como `#115` o como `ID 115`. **No deduplicar por nombre:** esconder una conversación que espera es perder el trabajo. Guarda: `tests/features/leadsToAttendFilters.test.mjs`.

**Filtros de la tabla** (`filterLeadsToAttend`, en `src/domain/lead/leadCard.ts`): el asesor de la pastilla, búsqueda libre (nombre, contacto, producto, ID), motivo —solo se ofrecen los motivos que de verdad hay en la lista—, tiempo esperando (más de 1 h / 1 día / 3 días / 7 días) y «Solo sin responder». **Arrancan vacíos a propósito:** un filtro que el usuario no puso y que esconde leads pendientes es un agujero operativo. El filtro de espera es antigüedad, no un rango de calendario, porque esto es una cola de trabajo y no un reporte; para eso están los filtros de arriba del módulo.

**El detalle de «Dónde se quedan los leads»** sale de `public.qualification_question_dropoff_leads` (migración `20261126150000`). Sus tres cubetas (`reached`, `stuck`, `handed_off`) son **copia exacta** de los predicados de la función agregada: si se cambia uno hay que cambiar el otro, o la lista dirá una cosa y el número otra. A diferencia de la agregada, trae nombre y contacto, así que solo la puede leer quien ve todo el negocio (`company_owner`, `company_admin`, `project_admin`, `platform_admin` o `service_role`) — los mismos roles con los que la tarjeta ya se mostraba.

**Un incidente deja de contar** en cuanto sale un mensaje hacia el cliente, del asistente o de una persona, o hay un turno posterior del motor. Se mira lo que ve el cliente porque la etapa de datos y lo que sigue a una reserva no escriben turnos. Hay un margen de 30 segundos para no contar el aviso que acompaña al incidente. Dura como máximo 3 días.

**Lo que no aparece:** quien dijo que no le interesa, quien sigue respondiendo preguntas, quien ya está con una persona (`seguimiento_humano`, `cita_agendada_humano` o `venta_exitosa`, porque está en la Cola de Trabajo Diaria o en Citas Agendadas) y lo que lleva más de 30 días sin movimiento. **Límite conocido:** marcar «Seguimiento manual» o responder no lo saca de la lista; lo saca pasarlo a cita agendada o a venta. Por eso existe «Respuesta del equipo».

**Dónde vive:** `public.lead_card`, `public.leads_to_attend` (migración `20261105140000`; columnas de asesor, prioridad y respuesta en `20261201100000`) y `public.qualification_question_dropoff` (`20261105150000` y `20261105160000` para `public.assistant_incidents` y sus dos motivos), `public.qualification_question_dropoff_leads` (migración `20261126150000`), `src/domain/lead/leadCard.ts`, `src/shared/ui/lead-card/LeadCardPanel.tsx`, `src/features/conversations/components/LeadsToAttendTable.tsx`, `src/features/conversations/hooks/useLeadsToAttend.ts`, `src/features/followup/components/QuestionDropoffCard.tsx` (oculta) y `src/features/followup/hooks/useQuestionDropoffLeads.ts` (el detalle se pide solo al abrirlo: son tantas consultas como preguntas tenga el árbol y casi ninguna se mira). Las tablas de calificación siguen sin políticas de lectura, a propósito: guardan el árbol y el prompt de cada versión. Estas funciones entregan solo lo que se muestra y comprueban que quien pregunta sea del negocio.

## Errores de escritura

El motor corrige sin modelo. Cuanto más corta la palabra, menos cambios admite, porque con una sola letra se forma otra palabra real.

| Largo | Qué admite | Ejemplos |
|---|---|---|
| 4 o menos | Solo el principio de la palabra | «hoga» → Hogar. «hola» y «hora» ya no eligen Hogar, ni «cosa» elige Costa |
| 5 | Dos letras cambiadas de lugar | «hogra» → Hogar. «medio» no es Médico ni «costo» es Costa |
| 6 | También una letra de más o de menos | «meidco» → Médico. «tierra» no es Sierra |
| 7 | Cualquier cambio de una letra | «vehciul» → Vehicular |
| 8 o más | Dos cambios | «veicular» → Vehicular |

El mismo término en otro género siempre vale («médica» → Médico). **Lo que se queda sin leer va al clasificador,** que cuesta una fracción de centavo y solo cuenta si responde con confianza alta. Nunca se elige por parecido dudoso.

En una frase, una palabra de una opción de varias palabras no basta si el mensaje tiene más de dos palabras con contenido: «ayer tuve un accidente con mi carro» no elige Accidentes Personales. Eso también lo lee el clasificador. Un alias del negocio sí cuenta en una frase, porque es un nombre completo: si Seguro Vehicular declara «carro», «algo para mi carro» lo elige, y también «ayer tuve un accidente con mi carro». «No tengo carro» no elige nada.

## Cómo se prueba

```sh
npm run test:conversation      # incluye matrix.test.mjs
```

| Prueba | Qué comprueba |
|---|---|
| `el mapa tiene una decisión para cada etapa y cada tipo de mensaje` | Falta una celda: falla |
| `cada frase de la tabla es de verdad de su tipo` | Las frases de la prueba siguen clasificándose como se dice |
| `<flujo> · <negocio> · <etapa> × <tipo>` | Lo que dice la tabla, con los árboles publicados de cada negocio |
| `las palabras de todos los días no eligen una opción de ningún negocio` | Más de 150 palabras comunes contra cada opción de cada árbol |

`tests/features/noCustomerLeft.test.mjs` corre el código real de los nodos de n8n con la red simulada: qué recibe el cliente, qué se registra y si el error sigue su curso. `scripts/qa/ui-smoke-assistant-incident.mjs` comprueba el aviso y la lista en la app desplegada, y borra lo que crea. La prueba final por el chat real, que sí gasta modelo y necesita aprobación, son las suites `mapaProdtest`, `mapaTest3` y `mapaTest100` de `scripts/qa/widget-multi-business-suite.mjs`; con `--business=<suite> --plan` se ven sin tocar la red. Resultado: [reporte del 5-nov](../qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md). `mapaReservaProdtest` y `mapaReservaTest100` cubren la reserva completa, con Google conectado en el primero. También corrieron, y repetirlas necesita otra aprobación.

**Si agregas una etapa o un tipo de mensaje,** la prueba te obliga a decidir qué pasa en cada combinación. Si una frase real se clasifica mal, agrégala a la lista del tipo correcto y a `tests/conversation/units.test.mjs`.

**Antes de agregar una frase a una lista, piensa en quién más la escribe.** «No funciona» dicho a secas es una queja, y «mi sistema no funciona» es lo que el cliente necesita. Por eso las quejas solo cuentan si son el mensaje completo.

## Límites conocidos

- **El reconocimiento es en español.** Un mensaje en otro idioma se trata como «Cualquier otra cosa» y lo lee el clasificador.
- **Las listas de frases nunca cubren todo.** Lo que no se reconoce cuenta como respuesta que no encaja: nunca elige por el cliente.
- **Los textos libres los redacta el modelo.** Esta prueba comprueba lo que decide el código, no lo que escribe el modelo. Para eso sigue la batería en vivo.
- **El simulador no cubre** la captura temprana del nombre ni la lectura real de los datos, que usa el modelo. Se comprobó en vivo contra el motor: `docs/qa/evidencia_mapa_conversacion_2026-11-05/`.
- **El mensaje no se guarda en los turnos `ask`.** Por eso no se puede saber si estos fallos ya les pasaron a clientes reales.
- **Al abrir, nadie responde solo.** El aviso de horario dice cuándo le responderán, pero el asistente sigue cuando el cliente vuelve a escribir. Mientras tanto, el lead queda en la lista para que lo atienda una persona.
- **Un fallo del modelo no se reintenta.** El cliente recibe la disculpa y el lead queda en la lista. Recargar el saldo no hace que se le responda solo.
- **Hay fallos que no se le pueden avisar al cliente.** Solo llega la alerta a Simplia si falla algo antes de saber de qué negocio se trata (la firma o `Resolve Business`), si el problema es de la infraestructura de n8n («Driver not Connected» el 28-oct, sin nodo asociado) o si es Chatwoot quien no acepta el mensaje.
- **Lo que falla después de la primera respuesta** (etiquetas, puntaje) tampoco avisa: el cliente ya tiene su respuesta. La reserva tiene su propio manejo.
- **Dos mensajes en el mismo instante** fuera de horario pueden recibir dos avisos. No se agregó un candado porque el costo de ese caso es un mensaje repetido.
- **La negación anula el mensaje entero.** «No quiero comprar, quiero papel comercial» no deduce nada: con una negación no se guarda ni se deduce ninguna opción, y se hace la pregunta. **No se corrige sin un caso real** (decisión del dueño, 2026-12-10). En 60 días, 0 de 28 mensajes de clientes que nombraban una opción traían un «no». Leer mal a qué se refiere un «no» llevaría a la rama equivocada, que es peor que una pregunta de más. Detalle en `PROJECT_STATUS.md`.
- **Un nombre suelto durante una derivación no se guarda.** «Marta Gil» se agradece, pero al llegar a los datos se le vuelve a pedir: «Ana Pérez» a secas no se distingue de «Toyota Corolla».
- **Si n8n cae justo después de marcar una entrega** y antes de responder, el reintento ya no la procesa. Es muy poco probable, porque la cola de n8n reanuda sus propias ejecuciones.
- **Lo que dice sin datos, corregido el 2026-11-06 ([reporte](../qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md#lo-que-dice-sin-datos-corregido-2026-11-06)):** usa lo que el negocio configuró; si no lo tiene, no lo deduce y el equipo lo confirma. Es redacción del modelo: el riesgo baja mucho sin desaparecer.
- **El tiempo de respuesta depende de la carga del servidor,** que n8n comparte con los Chatwoot de prueba ([capacidad](../architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §14).
- **Un mensaje puede salir repetido en un Chatwoot de prueba.** Si Chatwoot crea el mensaje pero n8n no lo da por bueno, el reintento lo envía otra vez: pasó en 9 de 2 300 mensajes en 30 días, y en 0 de 44 de PRODESEG, que está en Cloud. Quitar el reintento podría dejar un mensaje sin enviar.