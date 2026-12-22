# Manual del asistente de ventas: cómo actúa hoy

| | |
|---|---|
| **Versión** | 2.2 |
| **Fecha** | 2026-12-21 (2.2: la sede sale de la respuesta y su horario manda en citas, la salida de las preguntas queda registrada para el SQL calificado, y correo y ciudad no frenan el paso al equipo; 2.1: la derivación tras «Pedir datos antes de pasar al equipo» lleva el aviso; 2.0: el aviso de protección de datos sale con el primer dato; 1.9: ir directo a la rama de las preguntas filtro) |
| **Estado** | Vigente en producción para todos los negocios (citas y reuniones), salvo §21 y §22 (sedes, salida del árbol y registro del SQL), construidos en `feat/motor-sql-v3` y pendientes de publicar |
| **Alcance** | Bot conversacional de n8n (`citas.json`, `reuniones.json`), motor de calificación (`qualification-runtime-api`), compilador de prompt (`onboarding-bre-api`) |

Este es el documento de referencia del comportamiento **actual** del asistente.
Los documentos con fecha ([comportamiento del 12-oct](./COMPORTAMIENTO_Y_CAMBIOS_2026-10-12.md),
[conversaciones y derivaciones](./CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md)) guardan el
historial y la evidencia de cada cambio; ante una diferencia, manda este manual. El
detalle técnico nodo a nodo está en `N8N_WORKFLOW.md` §58-§61, §78, §79 y §84. Qué hace el asistente con
cada tipo de mensaje en cada etapa está en el [mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md).

## 1. Regla general: código para lo estricto, modelo para conversar

| Parte del flujo | Quién la resuelve | Por qué |
|---|---|---|
| Bienvenida, pedir y validar datos, recordatorio de datos pendientes | Código | Son reglas fijas; el modelo las variaba. |
| Elegir opción en una pregunta filtro (números, ordinales, errores de escritura, emojis) | Código | Sin costo y sin errores de interpretación. |
| Sinónimos o «Otro» en una pregunta filtro | `gpt-4.1-mini` (clasificador), solo si el código no decide | Una llamada pequeña en JSON. |
| Lista del catálogo y ficha de un producto | Código (la ficha se le pasa al modelo) | El modelo resumía en vez de listar. |
| Horarios libres | Código (`_shared/agenda-slots.ts`) | El modelo inventaba conflictos. |
| Derivación a una persona y sus textos | Código | — |
| Etiquetas, identidad, emojis | Código | — |
| Responder dudas libres y conversar la agenda | `gpt-4.1-mini` | Necesita lenguaje natural; las compuertas de reserva siguen siendo código. |

Cada respuesta que resuelve el código ahorra una llamada completa al modelo
(unos 13-16k tokens). Costos y comparativa de modelos:
[`Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`](../architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md) §10.

## 2. El primer mensaje: la bienvenida no es obligatoria

`classifyFirstMessage` (`_shared/qualification-intent.ts`, con copia idéntica en
`QUALIFICATION_RUNTIME_ADVANCE` y prueba de paridad) clasifica el primer mensaje sin modelo:

| Primer mensaje | Ejemplos | Respuesta |
|---|---|---|
| Apertura sin tema | «hola», «buenas», «info», «quiero información», «una consulta», un emoji | La `PLANTILLA_BIENVENIDA` del negocio, tal cual (con motor: su saludo + el primer dato configurado). |
| Qué es el negocio | «¿qué hacen?», «a qué se dedican», «quiénes son», «qué productos venden» | Saludo de la plantilla + respuesta breve (o la lista del catálogo) + el dato pendiente. |
| Pregunta o intención concreta | «¿cuánto cuesta el seguro vehicular?», «información del seguro médico» | Respuesta directa, **sin bienvenida** (+ el dato pendiente si el negocio lo pide al inicio). |
| Quiere agendar | «quiero agendar una reunión», «quisiera una cita» | «Con gusto le ayudo a agendar.» y entra al flujo: dato inicial → preguntas filtro → datos → horarios. **Sin bienvenida.** |

`/start` de Telegram solo es una apertura si viene solo. Lo que el cliente escriba después es su
mensaje y se clasifica como cualquier otro.

La agenda nunca se abre antes de terminar las preguntas filtro: la compuerta
`authorize_qualification_booking` es código, no una instrucción al modelo.

## 3. Datos del lead al inicio

**Lo que el cliente da antes de que se le pida no se le vuelve a pedir (2026-11-05):** un correo, un
teléfono o «soy Ana Pérez», también todo en un solo mensaje. Las reglas están en el
[mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md).

Si el negocio pide un dato al inicio (normalmente nombre y apellido):

- Se pide una sola vez. Un texto que no es un nombre («quiero información», «el primer
  horario disponible») nunca se guarda como nombre (`extractPersonName`), tampoco cuando el
  nombre es lo único que falta en la etapa de datos.
- Si el visitante pregunta algo antes, se le responde y se añade
  «🔒 Para continuar, aún necesito: • Su nombre y apellido».
- Con el nombre: «Mucho gusto, {nombre}.» y la primera pregunta filtro.
- **Nombre por partes** (`resolveNameTurn` + `parsePersonNameParts`): si da solo
  «jaime», responde «Gracias, Jaime. Ahora solo me falta su apellido. ¿Me lo
  comparte?» y nunca vuelve a pedir «nombre y apellido». «cevallos» o «cevallos es mi
  apellido» lo completa y se guarda «Jaime Cevallos». Entiende «mi apellido es X», «X es
  mi apellido», «mi nombre es X», «soy X Y». La pieza suelta se guarda como parcial
  (`full_name_partial`). Funciona igual si el nombre se pide al inicio o en los datos
  antes de agendar.
- Si se niega («no»), recibe por qué se pide el dato y que mientras tanto puede
  preguntar lo que quiera. Si vuelve a saludar: «¡Hola de nuevo!» y el pedido. Nunca el
  mismo recordatorio robótico.

**LOPD, una sola vez, con el primer dato.** El texto sale de la `PLANTILLA_LOPDP` del prompt
publicado: el que el negocio ya tenía guardado (`bre.lopdp_config`), el de la normativa de su
país o, si no hay ninguno, el estándar de `_shared/lopd-notice.ts`. **Ya no se edita en
Ajustes** (Restricciones solo tiene «Restricciones generales»). Sale en la primera respuesta
después de que el cliente comparte **cualquier dato** (nombre, incluso a medias, teléfono,
correo o un campo de «Datos del lead»), no al final:
- al inicio, junto a «Mucho gusto, {nombre}» o antes de pedir el apellido;
- en la etapa de datos, delante de la pregunta del siguiente dato (`lopd: true` en `ask_field`);
- si el cliente lo da todo junto, delante de los horarios (`lopdPending`, lo pega n8n);
- con «Pedir datos antes de pasar al equipo», si lo da todo junto, delante del aviso de derivación
  (`handoffAfterData` manda `lopdPending`; `QUALIFICATION_DIRECT_REPLY` lo antepone).

Queda marcada (`_lopd_notified`, `lopdNoticeDue`) y no se repite, ni en la derivación ni en la
confirmación. Si el aviso ya salió con un dato anterior, la derivación no lo repite.

## 4. Preguntas filtro

- Las opciones salen en viñetas. Se aceptan número («2», «opción 2»), ordinal
  («la segunda»), el texto con errores («vehciul») y el emoji de la opción («🚗»),
  todo sin modelo. **Los «Sinónimos» que el negocio escribe en cada opción**
  («carro, auto, moto» en Seguro Vehicular, hasta 12 por opción) cuentan igual que el nombre,
  también sin modelo y en cualquier momento: durante los datos para cambiar de ruta y tras
  agendar para pedir otro producto. **De una respuesta de varias líneas cuenta la primera línea** y, si
  es una sede, también el nombre de la sede. Un sinónimo que el negocio no declaró va al clasificador,
  que usa el modelo del bot y solo cuenta si responde con confianza alta, **y solo en la
  pregunta que está en pantalla**. Una opción redactada como negación («No estoy seguro») solo
  se elige con su texto exacto.
- **Una pregunta que el cliente no ha visto solo la contestan sus propias palabras** («quiero
  cotizar»), o la deducción de la regla siguiente. Un número no elige nada y el modelo ni se
  consulta: se muestra la pregunta.
- **Ir directo a la rama (decisión del dueño, 2026-12-10).** Si el cliente nombra una opción de una
  pregunta posterior, el asistente no empieza desde arriba. **Deduce lo de arriba solo si un único
  camino lleva hasta esa opción**, y sigue en la pregunta que viene después. Caso real de
  Metrovalores (conversación 26): «quiero invertir en papel comercial AAA o AA+» → «Papel Comercial»
  solo existe en la rama Comprar, así que pregunta el monto sin preguntar «¿comprar o vender?».
  - **Si la opción está en dos ramas** («acciones», que está en Comprar y en Vender), pregunta solo
    lo que falta para decidir y guarda lo que dijo para usarlo al bajar: «Vender» lleva directo a la
    pregunta de Acciones de Vender.
  - **Funciona en tres momentos:** en el primer mensaje; con una pregunta en pantalla («papel
    comercial» cuando se le preguntó «¿comprar o vender?»); y cuando el cliente pregunta algo
    («¿cuál es la rentabilidad del papel comercial?» se responde y el asistente queda ya en el
    monto).
  - **Límites:**
    - lo nombrado se lee igual de estricto que «ya lo dijo» (abajo): nombre completo de la opción o
      un sinónimo, sin número, sin negación y una sola coincidencia;
    - solo se deduce en preguntas de una opción, y solo a través de opciones que siguen a otra
      pregunta;
    - una salida final (agenda, equipo, no aplica) nunca se deduce: el cliente tiene que nombrarla;
    - en una pregunta de texto libre o de varias opciones se detiene y la hace.
  - **Qué se cobra:** la deducción nunca toma una salida final, así que un SQL calificado siempre sale
    de algo que el cliente respondió (§22).
  - **Dónde se ve:** el paso deducido queda con `path[].source = "inferred"` en la solicitud.
  - **Con un negocio de ejemplo:** [Preguntas filtro en acción](./PREGUNTAS_FILTRO_EN_ACCION.html), 27 conversaciones
    sacadas del simulador (ábrelo en el navegador).
  - **Código:** `inferOptionToward` y `positionForQuestion` en `_shared/qualifying-runtime.ts`
    (copia en `src/domain/bre/qualifyingRuntime.ts`); pruebas en `tests/conversation/goldens.test.mjs`
    (bloque Metrovalores) y en la invariante «va a su rama si solo una lleva ahí».
- **Lo que el cliente ya dijo no se vuelve a preguntar.** Si nombra una opción de una pregunta
  posterior y no hay un solo camino hasta ella, se guarda (`state.mentions`) y se usa al llegar
  allí, sin contar como intento fallido. «Quiero cotizar un seguro médico» responde dos preguntas
  de una vez. Solo cuenta la etiqueta completa o un sinónimo, sin negación y sin opciones tipo
  «Otro». Lo que nombra **dentro de una pregunta suya** («¿cuánto pagan por las acciones?») se
  guarda aparte (`state.questionMentions`) y solo sirve para deducir y para tomar opciones que
  siguen a otra pregunta: preguntar no es elegir una salida.
- **Una pregunta concreta no es una respuesta.** «¿Qué incluye el seguro médico?» con P1 pendiente
  se responde (con la ficha del producto). Si un solo camino lleva a esa opción, el asistente queda
  en la pregunta siguiente; si no, P1 se repite una sola vez. Preguntar qué es una opción **de la
  pregunta en pantalla** («¿qué son las obligaciones?») no la elige. Una respuesta corta («médico»,
  «el médico») sí elige la opción.
- El modelo no puede adelantar otra pregunta del árbol: si lo intenta, se corta y
  solo sale la pendiente.
- Respuesta ajena: se reformula una vez y luego va al destino que el negocio configuró en esa
  pregunta; sin destino, a una persona. Una pregunta bloqueante nunca se salta.
- **Lo que no es una respuesta no gasta intentos (2026-11-05).** Un saludo, un «gracias», un
  dato adelantado, «no quiero un asesor» o pedir agendar repiten la pregunta con una frase
  amable. Una palabra de todos los días tampoco elige una opción por parecerse: «hola» ya no
  elige Hogar. La tabla completa está en el [mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md).
- **No entender no es «Otro».** «¿Para qué es esto?», «pero qué vende», «no le
  entiendo» reciben la acción `explain_question`: para qué es la pregunta y las
  opciones otra vez. Nunca cuentan como intento fallido ni van a «Otro» (que deriva en
  algunos negocios). Solo una respuesta con contenido que no encaja va a «Otro».
- «Tengo dudas» o una queja, sin nada más en el mensaje, ofrecen pasar con una persona: «sí»
  deriva y «no» retoma. La oferta solo vale para el mensaje siguiente. «Necesito ayuda con un
  seguro vehicular» es una respuesta, no una duda.
- **«No me interesa» cierra sin insistir** con la plantilla del negocio y deja al lead
  `desinteresado`. **«Lo voy a pensar» no insiste ni descarta.** Si vuelve, sigue donde iba.
- **En una pregunta abierta,** «hola», «gracias» o «quiero agendar» no se guardan como la
  respuesta. «Sí» y «no» pueden ser respuesta, y un número responde a «¿Cuántas personas?».
- **«Quiero cancelar mi cita» no se lee como pedir una cita.** Con reserva, la gestiona el
  asistente normal. Sin reserva, avisa que no ve ninguna y sigue con el paso pendiente.
- Sin coincidencia en una pregunta **bloqueante**, no se avanza a agendar.
- **Un mensaje que es solo un enlace o una mención en una historia** recibe «Por aquí no puedo abrir enlaces ni historias. Cuénteme en un mensaje qué necesita…», sin modelo. El siguiente mensaje sigue donde iba.
- **Cambiar de idea (2026-11-05).** Si el cliente dice «mejor», «prefiero», «busco»,
  «estoy buscando», «quiero», «deseo», «me gustaría» o «también quiero» más el nombre
  completo de otra opción de una pregunta ya respondida, la ruta lo
  sigue, también mientras da sus datos: «Perfecto, cambiamos a …», hace las preguntas de
  esa opción y borra los datos que solo aplicaban a la anterior. Dos cambios como máximo
  por solicitud.
  - **Desde el 2026-12-10, ese cambio gana aunque el mensaje también responda la pregunta en
    pantalla:** «mejor quiero vender acciones» mientras elige qué comprar va a Vender → Acciones,
    aunque «Acciones» también sea una opción de Comprar.
  - **También cambia si nombra una opción que solo existe en otra rama** (se deduce igual que al
    entrar). Ese cambio deducido no le gana a una respuesta directa a la pregunta en pantalla. Una opción suelta, una pregunta sobre ella o una negación no cambian nada.
  La reserva guarda el producto que eligió, no el que redactó el modelo.
- **Pedir una persona gana en cualquier etapa (2026-11-05),** también mientras da su
  nombre o sus datos: deriva y avisa al equipo. Si después pide agendar, vuelve a los datos
  sin repetir preguntas.

## 5. Catálogo de productos y servicios

| El cliente pregunta | Respuesta |
|---|---|
| «¿Qué venden?», «¿qué seguros tienen?», «lista de precios» | La **lista completa** con **nombre y precio**, agrupada por categoría, sin descripciones, armada en código. Termina con «Si desea el detalle de alguno, pregúnteme por su nombre.» |
| Por un producto concreto («¿qué incluye el seguro médico?», «cuánto cuesta el vehicluar») | La **ficha completa** (nombre, tipo, categoría, precio o «sin precio publicado», descripción y atributos) se le pasa al modelo, que responde solo con eso. |
| «¿Y cuánto cuesta?» | Usa el producto del mensaje anterior. |
| Algo que no coincide por nombre | Búsqueda por significado (RAG) entre documentos subidos y fichas. |

Las fichas escritas a mano se indexan en el RAG en cada guardado del catálogo
Detalle:
[`CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md`](../catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md) §2.

## 6. Agenda

**Datos antes de la agenda.** Al terminar las preguntas filtro, el primer pedido lleva
una transición: «Perfecto. Para coordinar su reunión con un asesor sobre {producto},
necesito algunos datos.». Validaciones (código, `qualification-runtime-api`):

Cada dato estándar o propio puede configurarse como **siempre aplicable** o como
**condicionado a una respuesta de Preguntas filtro**. La condición usa el valor que
el árbol guardó, no el texto libre de la conversación. Por ejemplo, «Placa o RAMV»
con `producto_interes = Seguro Vehicular` no aparece, no se captura y no bloquea una
reserva de Seguro Médico. Si el campo condicionado es obligatorio, solo bloquea en
la rama donde su condición coincide. Correo y ciudad en reuniones son requisitos
de la reunión y no pueden condicionarse. **Hacia el equipo no son obligatorios:** ver §8.

| Dato | Se acepta | Se rechaza |
|---|---|---|
| Correo | Cualquier `usuario@dominio.ext`: Gmail, Outlook, Hotmail, Yahoo, corporativos, educativos | Sin `@` o sin dominio |
| Teléfono (Ecuador) | `09XXXXXXXX`, fijo `0[2-7]XXXXXXX`, `9XXXXXXXX` (se guarda con 0), `+593…` | Todos los dígitos iguales, 11-12 dígitos sin `+` |
| Teléfono (otro país) | `+` con 8-15 dígitos | — |
| Identificación | 5-20 letras o dígitos, sin formato fijo por país | Menos de 5 o más de 20 |
| Ciudad | Texto con letras | Solo números |

El país sale del perfil de facturación del negocio (`tax_id_country`) o, si no hay, de
su zona horaria.

- **Un mensaje que no es un dato** (pregunta, queja, comentario: «¿invitación de
  qué?») se responde y el dato se pide de nuevo. Nunca «no parece válido».
- **Dato opcional**: «no», «no tengo», «paso», «después» lo saltan. Un valor inválido
  se pide una vez más con «Es opcional: si prefiere no darlo, escriba "no"» y al
  segundo se salta. Un dato opcional nunca bloquea.
- Un teléfono válido enviado mientras se pide otro dato se guarda («Gracias, guardé su
  teléfono.»).
- Con un dato pendiente, el modelo no pide datos: si lo hace, su frase se retira y solo
  queda el pedido del sistema.

**Horarios y confirmación:**

- Al terminar las preguntas filtro y los datos, el modelo recibe los datos ya dados
  (no vuelve a pedir la ciudad) y los **horarios libres reales**. Estos se calculan en
  código con `bre.agenda_configs`: horario por día, intervalo, duración y cupo, menos
  las reservas que se solapan y con 60 minutos de margen para el mismo día. **En citas con sede
  elegida, el horario por día es el de esa sede** (§21).
- Solo ofrece y acepta esas horas. Nunca dice que una hora libre está ocupada.
- No confirma sin día y hora explícitos: un «sí» sin hora no basta.
- Los horarios salen **en vertical**: hasta 2 días con 6 horas, una por línea, y
  «Si prefiere otro día u hora, dígamelo y lo reviso.».
- Una hora fuera del intervalo (9:45 con intervalos de 30 min) ofrece las dos libres
  más cercanas (9:30 o 10:00). «La próxima semana» + un día es el de esa semana; una
  fecha ambigua se pregunta. Vale la última elección válida.
- **Resumen y confirmación**: al elegir día y hora, resume (fecha, hora, nombre,
  correo) y pregunta «¿Confirmo su reunión?». Ante el «sí», emite la confirmación sin
  más preguntas (si el modelo duda, el turno se lo ordena).
- **Cupo**: una hora llena nunca se ofrece ni se acepta (`computeFreeSlots`). Además, el
  índice único `scheduled_appointments_activa_unica` impide dos reservas activas en el
  mismo horario. Probado en vivo el 16-oct (conversaciones 67 y 68).
- La confirmación avisa: «📬 … revise Spam o Correo no deseado y márquelo como "No es
  spam".».
- En reuniones, a «¿dónde están?» o «¿parqueadero?» explica que la reunión es virtual,
  salvo que el FAQ diga otra cosa. Nunca inventa sedes ni horarios.
- Los días de la semana vienen de un calendario calculado en código (`CALENDARIO_OFICIAL`).
- Zonas horarias (reuniones): la hora del cliente se convierte a la del negocio y se
  valida contra su horario (`N8N_WORKFLOW.md` §38).
- Tras reservar: confirmación, enlace de Meet o Teams, correo al cliente y al negocio, y la
  etiqueta `cita_agendada`.

## 7. Después de agendar

- La reserva cierra la solicitud del motor. Cancelar, reprogramar o preguntar algo lo
  atiende el asistente normal, sin volver a pedir datos.
- **Pedir agendar o pedir otro producto abren una solicitud nueva (2026-11-05),** que hereda
  solo los datos que no dependen de una ruta. Pedir otro producto («hola, estoy buscando un
  seguro vehicular» tras agendar el médico) arranca **en esa ruta**: no repite la primera
  pregunta y pide solo los datos de ese producto (`afterBookingRouteChange`, PRODESEG,
  conversación 19, 2026-11-18). «No quiero reunión» no abre nada.
- **Cancelar** lista sus reservas y pide el número. El listado lo arma
  el **código** con las reservas reales de esa conversación (`CANCEL_LIST_2026_10_19`).
  Con una sola reserva, «sí» cuenta como «1». Al elegirlo, la reserva queda
  `cancelled`, se borra el evento del calendario y se avisa por correo. La etiqueta
  vuelve a `interesado` si el lead ya había calificado, o a `solicita_informacion` si
  no (desde el 15-oct). (Hasta el 14-oct cancelar una **reunión** no borraba nada: el
  detector solo reconocía «citas».)
- «Quiero agendar otra reunión» abre una solicitud nueva que hereda los datos ya dados
  y recorre otra vez las preguntas filtro.
- **Si su cita o reunión ya pasó** (2026-12-21), quien vuelve empieza desde la primera pregunta aunque lo diga
  de otra forma: «quiero otra cita», «sí, agendemos» o un día con hora. Lo mismo si el equipo ya resolvió su caso y
  salió de «Leads por atender». `appointmentHasPassed` (`_shared/qualification-case.ts`) exige que **todas** sus citas
  activas hayan pasado; una cancelada no cierra nada.

## 8. Derivación a una persona

- «Quiero hablar con un asesor» deriva de inmediato; también la opción configurada
  como «pasa al equipo humano» o dos respuestas sin sentido seguidas.
- Se envía al negocio un correo con el caso, el ID de la conversación y los pasos para
  activar **Seguimiento manual**.
- La conversación **no se silencia**: el asistente sigue respondiendo dudas, sin agenda,
  hasta que una persona active el seguimiento manual.
- **Se retoma** si el cliente pide agendar, dice que no quería un asesor o pide algo concreto
  («quiero un seguro médico»). Una opción suelta también retoma, salvo si pidió una persona: ahí
  solo se guarda para no volver a preguntarla. Vuelve a la última pregunta visitada que
  sí lleva a agendar y nunca elige la opción por el cliente, porque es un dato suyo. Máximo dos
  veces por solicitud; después, o si ninguna respuesta lleva a agendar, responde que el equipo
  coordinará por el chat, sin volver a preguntar.
- **Cuenta como pedir una persona:** «quiero hablar con un asesor», «asesor» o «un asesor» solos,
  «que me llame un asesor», «prefiero que me llamen» y «que me contacten». «No quiero reunión,
  quiero que un asesor me llame» también: la negación solo alcanza a lo que viene antes del
  nuevo deseo. «No quiero un asesor» y «no necesito que me llamen» lo rechazan.
- **«Ofrecer contacto con un asesor sin agendar»** (2026-11-18, opción de cada negocio en Ajustes →
  Asistente de Ventas → Agenda, citas y reuniones; apagada por defecto). Nació del punto 4 de Jorge:
  «solo envíeme la cotización» insistía en la reunión.
  - El asistente ofrece **una vez por solicitud** que un asesor lo contacte sin agendar, con el texto del
    negocio (por defecto «Si prefiere que un asesor le contacte sin agendar, dígamelo.»). El negocio elige
    el momento: **al mostrar los horarios** (por defecto) o **al pedir los datos**. La línea la arma el
    runtime y n8n la agrega en código (`N8N_WORKFLOW.md` §80); nunca en una confirmación.
  - **Mientras se piden los datos o se elige la hora,** cuentan como aceptar: «solo envíeme la cotización»,
    «envíenme la cotización por correo», «sin agendar», «no quiero reunión, solo la cotización», «que me
    contacten», «llámenme». Se deriva como si hubiera pedido una persona: aviso al equipo y lead calificado.
  - **No cuentan:** un «sí» suelto, porque junto a los horarios también responde a otra pregunta; «no me
    llamen»; «no quiero agendar todavía», que es posponer; y «no quiero cita el lunes, mejor el martes»,
    que es cambiar el día.
  - Código: `_shared/contact-offer.ts` (`contactOfferSettings`, `acceptsContactOffer`), marca
    `_contact_offered` en `lead_request_values`. Ajustes: `bre.qualifying_config.offer_contact_*`, en la
    instantánea, así que se aplica al publicar y el borrador lo anuncia en «Reglas de respuestas y datos».
  - **Pantalla** (2026-11-19, Plan 7, componente compartido `ContactOfferOption`): «Al mostrar los horarios» va
    marcado **Recomendado** (`RECOMMENDED_CONTACT_OFFER_MOMENT`: el cliente ya dejó sus datos, así que el equipo
    igual puede contactarlo; ofrecerlo antes resta agenda). Los ejemplos «lo entiende como que me contacten» y
    «no lo activan» salen de `CONTACT_OFFER_TRIGGER_EXAMPLES` y `CONTACT_OFFER_NON_TRIGGER_EXAMPLES`
    (`src/domain/bre/contactOffer.ts`), y `conversationPreview.test.mjs` los pasa por `acceptsContactOffer`: la
    pantalla no puede prometer una frase que el runtime no reconoce. Si ninguna respuesta lleva a la agenda, la
    opción queda deshabilitada. Al lado va la vista previa de la conversación del negocio (§18).
  - Límite conocido: «envíenme la información por correo», sin la palabra cotización, no se reconoce
    (comprobado el 2026-11-19); no se agregó a los ejemplos.
- **«Pedir datos antes de pasar al equipo»** (2026-11-18; desde el 2026-11-19, en **cada salida que pasa a una
  persona**: una opción, «Si no responde ninguna opción clara» y «Después de su respuesta» de una pregunta de
  texto libre; editor de preguntas en onboarding y Ajustes; apagada por defecto). Nació del pedido de PRODESEG de
  que la rama de asesoría no derive sin datos.
  - Al salir por ahí, el motor deja la solicitud en la etapa de datos con `state.handoffAfterData`. Con los datos
    completos deriva en vez de ofrecer horarios, y el correo al equipo dice «Eligió una respuesta del filtro que
    pasa al equipo y dejó sus datos» o, si fue sin respuesta clara, «No respondió con una opción clara del filtro
    y dejó sus datos» (`handoffReason: no_match`).
  - **Cada salida elige sus datos** (2026-11-19, pedido del dueño: «en otro seguro solo el nombre, y sin respuesta
    clara solo el celular»). Al marcar la casilla arranca con los datos generales de la agenda; en el paso de
    datos de esa pregunta se quitan o suman, de todos los definidos, o se crea uno nuevo. La lista vive en el
    árbol (`bre.qualifying_options.handoff_field_keys`; `bre.qualifying_questions.fallback_collect_data`,
    `fallback_handoff_field_keys`, `completion_collect_data`, `completion_handoff_field_keys`; migración
    `20261119150000`) y viaja en la instantánea. El motor la copia a `state.handoffFieldKeys` y esa lista manda
    sobre la ruta y el alcance: `leadFieldApplies` (`_shared/lead-field-conditions.ts` y su espejo) y, en SQL,
    `qualification_field_condition_matches`. **En reuniones, correo y ciudad nunca frenan el paso al equipo**
    (2026-12-21, decisión del dueño): si la lista los trae se piden una vez, en el mismo mensaje, y si el cliente no
    los da se omiten y pasa al equipo, aunque el dato esté guardado como obligatorio (`leadFieldIsRequired` y, en SQL,
    `skip_qualification_lead_field`, migración `20261220140000`). Si después decide agendar, ahí sí se los pide. El servidor quita de las listas los datos apagados al guardar
    (`pruneHandoffFieldKeys`).
  - **Salidas sin lista propia** (guardadas antes del 2026-11-19) siguen igual:
    piden los datos generales que no son solo de la agenda (`bre.lead_capture_fields.general_scope`, `all` o
    `handoff`) y los extras de la salida. El editor muestra lo que piden y estrena la lista en cuanto se toca.
  - **Datos solo del equipo:** un dato apagado que se marca en una salida se enciende con `general_scope =
    'handoff'` (no se pide al agendar); si ya ninguna salida lo pide, se apaga y su definición se conserva.
    Apagar en «Datos generales» un dato que pide alguna salida lo deja solo del equipo. «Obligatorio» sigue
    siendo uno por dato. Cambiar de ruta nunca olvida un dato general (`forgetAbandonedRouteValues` usa la regla
    de ruta, no la de etapa).
  - **Etiqueta** (`N8N_WORKFLOW.md` §81, §83): mientras deja sus datos sigue en `solicita_informacion`; al
    derivar queda `gestion_humana`. Si en ese tramo pide una persona, la marca se quita y queda `tiene_dudas`.
    Ninguna se cobra (el SQL es la cita que agenda el asistente). Tampoco se le ofrece «contacto sin agendar»:
    ya va al equipo.
  - Transición propia: «Perfecto. Para que un asesor de nuestro equipo le contacte, necesito algunos datos.»
  - Código: `terminal`/`transition` en `_shared/qualifying-runtime.ts` (y su espejo), `handoffAfterData` en
    `qualification-runtime-api`, columnas `bre.qualifying_options.collect_data_before_handoff` y
    `bre.lead_capture_fields.general_scope` (migración `20261119130000`). Pruebas:
    `tests/features/handoffAfterData.test.mjs`, `tests/features/leadFieldGeneralScope.test.mjs`, `tests/features/handoffExitFields.test.mjs` (listas por salida, motor, SQL, editor, avisos y vista previa) y la rama de
    asesoría de PRODESEG en `goldens.test.mjs` (grupo reducido, dato solo del equipo, correo conservado).
- **Se le dice que puede:** el aviso agrega «Si prefiere agendar ahora mismo, dígamelo y seguimos
  por aquí» solo si es cierto. Detalle en el [mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md).
- **Una opción que descarta tampoco es el final:** puede elegir otra. Si ninguna lleva a agendar,
  responde sin prometer que alguien coordinará, porque nadie fue avisado.
- **«Tengo dudas», «necesito ayuda» o una queja suelta** no derivan solos: el asistente responde y ofrece
  «¿desea que le avise a una persona del equipo?». Lo acepta el **mensaje siguiente** si dice que sí como
  habla la gente: «sí», «claro», «sí claro», «sí, avísele», «sí por favor avísenme», «ok, que me contacten»
  (`acceptsHumanHandoff`, lista cerrada de palabras desde el 2026-11-30; antes solo valía un «sí» pelado y
  «sí claro» dejaba al cliente creyendo que lo habían pasado con alguien). No aceptan: «sí, ¿cuánto
  cuesta?», «sí pero mañana», «sí, el vehicular». «No entiendo» frente a una pregunta filtro explica la
  pregunta, no ofrece una persona.
- **Si el modelo promete una persona por su cuenta** (escribe `PLANTILLA_CLIENTE_TIENE_DUDAS` sin que el
  motor haya derivado), n8n lo registra como derivación real con motivo `model_promised` para que el aviso
  salga (`N8N_WORKFLOW.md` §82). No se cobra como SQL: no pidió una persona.
- **El aviso siempre llega a alguien, y solo a quien corresponde:** al **asesor asignado** —uno solo, nunca
  a los demás asesores— y al negocio (correo de dudas → correo de eventos → dueño). Hay asesor aunque el
  negocio no tenga preguntas filtro, porque el producto sale también de lo que n8n detectó del catálogo; sin
  producto, el lead va a un asesor sin productos. Con «Enviar copia al negocio» apagada (Ajustes →
  Notificaciones) le llega solo al asesor, **salvo** que no haya asesor: entonces al negocio, siempre. Si el
  correo del asesor rebota, se reenvía al negocio y queda el motivo en `last_error`. `notify_doubts = false`
  lo apaga a propósito, también para el asesor. Si el cliente retoma y vuelve a pedir una persona, se avisa
  otra vez (hasta tres por solicitud). Reglas del reparto:
  [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](../operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md).
- **También avisan al asesor y al negocio, sin ser una derivación** (bandeja `lead_team_notices`, sin
  etiquetas ni cobro): el asistente sin versión publicada que promete una persona, la reserva que no se pudo
  guardar («Un asesor revisará tu solicitud») y el fallo del modelo («le responderemos por este mismo
  chat»). No avisan, por decisión del dueño: «Un asesor le compartirá el enlace de la reunión» y «Le
  responderemos a partir de…», que son informativos.
- **Los demás avisos del negocio** —«una cita fue cancelada», «necesita revisión manual» y el de reserva—
  van a los correos de Ajustes → Notificaciones o, si no hay, al dueño (`public.organization_owner_email`).
  Esos sí salen desde el buzón del negocio, así que solo con uno conectado.
- Mientras está derivado, el asistente no inventa requisitos, documentos ni plazos.
- Tras responder una duda sin paso pendiente, el asistente invita una vez a agendar.
  El asistente es vendedor: nunca deja morir la conversación.

- **Lo que recopila llega a la app (2026-11-05):** ficha del lead en cada ventana de conversación
  y lista «Leads por atender» en Seguimiento. Sin correos nuevos: los dos que ya salen llevan
  un botón «Ver datos del lead». Detalle en el [mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md).

## 9. Etiquetas

**Una sola etiqueta por conversación** (2026-12-08). La decide el servidor con las etiquetas
vivas, no n8n: [`BANDEJAS_Y_APROBACIONES.md`](../operacion/BANDEJAS_Y_APROBACIONES.md) §3 y
`N8N_WORKFLOW.md` §83. Ninguna etiqueta del asistente se cobra: el SQL es la cita que agenda.

- La escalera avanza y nunca retrocede: `bienvenida` → `solicita_informacion` → `interesado`.
  `fuera_de_horario` está por debajo de todas: cualquier turno la reemplaza.
- `cita_agendada` solo la ponen los nodos de reserva real (también la reserva de prueba
  gratuita), y reemplaza a la etiqueta anterior. Cancelar vuelve a `interesado` si el lead ya
  calificó, o a `solicita_informacion` si no.
- `desinteresado`: si el cliente dice que no le interesa o eligió una opción configurada para
  descartar. Reemplaza hasta `interesado`. Si vuelve y califica, la etiqueta avanza.
- **Derivar:** si el cliente **pidió** una persona (o el asistente se la prometió) → `tiene_dudas`;
  si lo decidió el árbol (opción que pasa al equipo, «sin respuesta clara») → `gestion_humana`.
  Ninguna suma `interesado`. El motor informa el motivo en `handoffReason`.
- `tiene_dudas`, `gestion_humana` y `seguimiento_humano` quedan congeladas: el asistente sigue
  respondiendo, pero solo una reserva las cambia.
- Lo que cerró una persona (`cita_agendada_humano`, `venta_exitosa`, `venta_perdida`) y lo que
  está en el Historial (`en_historial`) no se toca.

## 10. Identidad, tono y emojis

- Se presenta como «el asistente de {negocio}». Nunca dice bot, chatbot, asistente
  virtual, agente ni IA. Si le preguntan en serio si es una persona, no lo afirma y
  ofrece pasar con alguien del equipo. Siempre trata de usted.
- Emojis según el estilo elegido en Asistente de Ventas → Estilo:
  - «Sin emojis» quita todos, también los del negocio;
  - «Moderado» y «Solo comercial» conservan los que el negocio escribió en productos y
    preguntas filtro;
  - el asistente solo añade emojis coherentes con el tema.

## 11. Horario de atención

Fuera del horario de Asistente de Ventas → Disponibilidad, n8n corta el flujo antes de
llegar al modelo (`activation schedule`), pero el cliente ya no se queda sin respuesta
(2026-11-05): recibe un aviso con la hora en que le responderán, una vez cada 12 horas
por conversación, y el lead aparece en «Leads por atender» (`OUT_OF_HOURS_NOTICE`). No
hay aviso con el asistente apagado ni con una persona atendiendo. Al abrir, nadie le
responde solo: el asistente sigue cuando el cliente vuelve a escribir, o lo atiende una
persona. Qué pasa cuando falla el modelo o el audio está en el
[mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md).

Para probar de noche hay que ampliar el horario temporalmente y restaurarlo.

## 12. Estado por negocio (comprobado en la base el 2026-11-06)

Sin fila en `qualification_runtime_rollouts` el motor queda en `enforce`. Sin una
versión publicada con instantánea del árbol, el negocio sigue con el asistente normal
(nunca un traspaso). La bienvenida, las etiquetas, el catálogo, la agenda y la
cancelación aplican a todos.

| Negocio | Objetivo | Motor | Versión publicada | Fichas |
|---|---|---|---|---|
| PRODESEG (real) | reuniones | activo | v6 | 0 |
| Prodeseg Test | reuniones | activo | v8 | 6 |
| testpayhone | reuniones | activo | v3 | 0 |
| Test 3 (Coriesgos) | citas | activo | v75 | 5 |
| Test 100 | citas | activo | v4 | 0 |
| Test 4 | reuniones | asistente normal | sin versión publicada | — |

Para activar el motor en un negocio basta con publicar desde Asistente de Ventas una
versión que incluya el árbol. Para revertirlo, se pone su fila de rollout en `off`.

## 13. Cómo se prueba

- **Automático** (`npm run check`):
  - `tests/conversation/`: el código real contra el árbol publicado de **todos** los negocios, sin modelo ni costo. Reglas y uso en [`docs/qa/CONTRATO_CONVERSACIONAL.md`](../qa/CONTRATO_CONVERSACIONAL.md). Ningún fallo del asistente se cierra sin su conversación en `goldens.test.mjs`;
  - `tests/features/conversationIdentityLabels.test.mjs`, `catalogTurn.test.mjs`, `agendaSlots.test.mjs` y `emojiAndCachePolicy.test.mjs`, que ejecutan el código real de los nodos;
  - `tests/domain/qualifyingRuntime.test.mjs` y `qualificationIntent.test.mjs`.
- **Contra los workflows vivos:** `npm run verify:n8n`, reglas §58-§62.
- **En vivo:** `scripts/qualification/qa-widget-prodeseg-test.mjs` (API del widget de Chatwoot, con conversaciones reales en Prodeseg Test).
  - Exige `--confirm-cost` y la aprobación de costo de `CLAUDE.md`.
  - Se usa una clave QA temporal: se respalda la original, se restaura al terminar y se comprueba por hash que la QA no quede en el Vault ni en archivos.
  - Juegos disponibles: `full`, `round2`, `round2b`, `round2c`, `round3`, `round3k`, `round4` (auditoría del 15-oct, incluida la prueba de cupo), `round5` (reprueba del 16-oct), `emoji`.
  - Resultados y conversaciones que quedaron: [`CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md`](./CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md).

## 14. Dónde está cada cosa

| Pieza | Archivo |
|---|---|
| Motor (solicitudes, preguntas, derivación, agenda) | `supabase/functions/qualification-runtime-api/index.ts` |
| Intenciones (primer mensaje, persona, dudas, nombre, otra reserva) | `supabase/functions/_shared/qualification-intent.ts` |
| Emparejador de opciones | `supabase/functions/_shared/qualifying-runtime.ts` (espejo `src/domain/bre/qualifyingRuntime.ts`) |
| Clasificador con modelo | `supabase/functions/_shared/qualification-classifier.ts` |
| Horarios libres y horario de la sede | `supabase/functions/_shared/agenda-slots.ts` |
| Preguntas sobre las sedes («¿dónde están?») | `supabase/functions/_shared/branch-questions.ts` |
| Salida del árbol: mensaje, hora y si su cita ya pasó | `supabase/functions/_shared/qualification-case.ts` |
| Qué salida es un SQL calificado | `supabase/functions/_shared/qualified-sql-rule.ts` (espejo `src/domain/bre/qualifiedSqlRule.ts`) y `public.qualification_sql_rule` |
| Fichas en el RAG | `supabase/functions/_shared/catalog-item-chunks.ts` + `scripts/catalog/backfill-catalog-item-chunks.mjs` |
| Índice del catálogo en el prompt | `supabase/functions/_shared/catalog-summary.ts` (espejo `src/domain/bre/catalog.ts`) |
| Nodos de n8n | `n8n/workflows/{citas,reuniones}.json`, parcheados por `scripts/qualification/fix-welcome-labels-all-businesses-2026-10-14.mjs` y desplegados con `deploy-welcome-labels-all-businesses.mjs` |

## 15. Campos condicionados y n8n (2026-10-22)

La condición de un dato no se implementa con ramas duplicadas dentro de n8n. Los
workflows activos de **citas** y **reuniones** llaman a
`qualification-runtime-api` en cada turno (`advance`), y el runtime devuelve un
único `ask_field` con la pregunta exacta que corresponde a las respuestas filtro
ya capturadas. n8n se limita a enviar esa pregunta; no mantiene una segunda lista
de campos ni decide si «Placa o RAMV» aplica.

Antes de ofrecer horarios y antes de crear la reserva, ambos workflows vuelven a
llamar `authorize_booking`. Esa acción filtra las condiciones en el runtime y el
RPC de Postgres las revalida de nuevo. Por eso el comportamiento es el mismo para
citas y reuniones: una rama vehicular pide los extras vehiculares; otra rama no
los pide. En reuniones, correo y ciudad siguen siendo requisitos globales del
objetivo, independientes de esos extras; hacia el equipo son opcionales (§8).

No fue necesario modificar los workflows para agregar cada condición: ya estaban
conectados al contrato genérico correcto. La regla `verify:n8n` §62 comprueba en
los workflows vivos que `advance`, `ask_field`, `knownFields` y las dos llamadas
de `authorize_booking` no se pierdan por una edición futura de n8n.

## 16. Pendientes conocidos

- **Lo que redacta el modelo sin datos (corregido el 2026-11-06, [reporte](../qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md#lo-que-dice-sin-datos-corregido-2026-11-06)):** a «¿dónde están?» responde con sus FAQ o su información; si no está, «no tengo una dirección para compartir por aquí», y menciona Google Meet o Microsoft Teams según su calendario, o ninguna sin calendario. Precios, coberturas y condiciones: solo los que el negocio dio. Para que los dé, hay que cargarlos en Productos o en las FAQ.
- Las preguntas filtro de Prodeseg Test están escritas en «tú». Es texto del negocio y se cambia en Asistente de Ventas → Preguntas filtro.
- **Respuestas desfasadas** (B16 de la auditoría del 15-oct): si el cliente escribe un mensaje justo después de la espera de agrupación, cada mensaje lanza su propia ejecución y una respuesta puede llegar un turno tarde. Riesgo conocido, sin cambio todavía.
- Auditoría del 15-oct (B01-B20), con matriz, correcciones y QA en vivo: [`CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md`](./CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md) § Cuarta ronda.

## 17. Inicio del árbol sin repetir ni adelantar opciones (2026-10-23)

Cuando todavía no existe estado, el runtime interpreta el mensaje contra la P1
real de la versión publicada. No existe una lista fija de intenciones, productos
o palabras comerciales. Una coincidencia única en las palabras del cliente, literal o con
errores comunes, se registra como respuesta a esa P1 y continúa en la ruta configurada.
Si no la hay, P1 no se omite. **Desde el 2026-11-04 esa decisión no pasa por el modelo**,
que elegía opciones por adivinar (`N8N_WORKFLOW.md` §78).

Durante `enforce`, n8n quita del contexto conversacional el bloque que contiene
el árbol. El modelo conserva identidad, catálogo, FAQ, reglas y demás información
del negocio, pero no conoce por adelantado las preguntas ni sus opciones. Solo
`qualification-runtime-api` puede emitirlas. Por eso una respuesta informativa
anterior al árbol no puede anticipar alternativas que luego vuelvan a aparecer.

Mensajes vagos o preguntas de información no seleccionan una rama. Una aceptación
breve puede iniciar el flujo, pero sin opción válida solo muestra P1. Si el modelo
intentara cerrar la respuesta informativa con una pregunta propia antes de P1,
`BOT_PARSE_RESPONSE` la retira de forma genérica, sin comparar etiquetas de un
negocio. La agenda sigue bloqueada hasta completar preguntas y datos aplicables.

## 18. Datos en un solo mensaje y agendamiento sin correo (2026-10-26)

- Los datos para agendar se piden **todos juntos** en un mensaje («Para continuar, compártame por favor: • …»), sin decir cuáles son opcionales.
  - Si falta un obligatorio, se pide solo ese.
  - Si falta un opcional, se sigue sin volver a pedirlo.
  - Correo y teléfono se leen sin modelo; el resto lo extrae `gpt-4.1-mini` con la clave del bot del negocio.
  - **El teléfono se busca línea por línea** y solo cuenta si es un número válido para el país del negocio (`phoneCandidates`). Antes la búsqueda cruzaba saltos de línea y pegaba el celular a la cédula de la línea siguiente: el número no validaba y se volvía a pedir sin explicación (PRODESEG, conversación 19). Si ningún número valida, lo lee el modelo.
  - **Un dato mal escrito, aunque sea opcional, se vuelve a pedir con el motivo** («Ese número no parece válido…»). A la segunda, un opcional se omite.
  - **Nada se corta:** el nombre de un dato admite hasta 300 caracteres (`LEAD_FIELD_LABEL_MAX`) y la respuesta hasta 1 000 (`LEAD_FIELD_VALUE_MAX`). Con el tope de 100, un dato de 104 caracteres llegó al cliente cortado a media palabra.
- **«Pedir los datos en varios mensajes»** (opción de cada negocio en Ajustes → Asistente de Ventas → Datos del lead; apagada por defecto). Nació del punto 5 de Jorge (PRODESEG), que vio ocho datos en un mensaje. Desde el 2026-11-19 es **solo un interruptor**: el negocio no elige en qué mensaje va cada dato ni el encabezado, porque así no se entendía.
  - **El reparto lo decide el código, igual para todos** (`leadMessageChunks`, `_shared/lead-field-grouping.ts`):
    - con 5 datos pendientes o menos (`LEAD_MESSAGE_MAX_FIELDS`), un solo mensaje;
    - con más, primero los generales y después los de la ruta, cada grupo en tandas parejas de 5 como máximo. PRODESEG vehicular: 5 y 3; médico, vida y accidentes: 5 y 1; 11 datos generales: 4, 4 y 3.
  - **Se decide sobre lo pendiente:** si falta un obligatorio de la tanda anterior, se junta con la siguiente y no cuesta un turno de más. Lo que el cliente adelanta de otra tanda se guarda igual, y **solo se omite lo opcional de la tanda que vio**.
  - **Encabezados automáticos** (`leadChunkHeading`), sin «cotizar», porque los usan también clínicas y derivaciones:
    - la primera tanda usa «Para continuar, compártame por favor:»;
    - tras guardar parte, «Gracias. Para continuar, aún necesito:» si repite algo de la tanda anterior, o «Gracias. Ahora, para su {producto}, compártame:» si la tanda nueva es solo de la ruta y hay un solo producto elegido; si no, «Gracias. Ahora, compártame por favor:».
  - Los archivos no entran en las tandas: se piden con su enlace cuando ya no queda nada más.
  - Vive en `bre.qualifying_config.split_lead_request` y viaja en `qualifying_tree_snapshot.config`, así que **se aplica al publicar** y el borrador lo anuncia como «Reglas de respuestas y datos» (`runtime_rules`). Las columnas `second_message_lead` y `lead_message_groups` se vaciaron (migración `20261119120000`) y se borraron con las funciones ya desplegadas sin nombrarlas (`20261119140000`); una versión publicada que aún traiga esas claves se lee igual, porque se ignoran.
  - Copia para el navegador en `src/domain/bre/leadMessages.ts`, con prueba de paridad `tests/features/leadMessagesParity.test.mjs`. Pruebas: `leadFieldGrouping.test.mjs` (las rutas de PRODESEG y los encabezados) y `invariants.test.mjs` (en cada ruta de cada negocio, las tandas piden lo mismo que un mensaje, ninguna pasa de 5 y nada se repite).
  - **n8n no cambia:** `ask_field` es una acción directa y escribe `field.question` tal cual.
  - **Pantalla y vista previa** (2026-11-19, Plan 7): el interruptor (`LeadMessagesOption`) muestra «Recomendado para
    ti» cuando alguna ruta pide más de 5 datos (`largestDataRequest`). Al lado, en Ajustes, la conversación del
    propio negocio (`ConversationOptionsPreview`), que arranca en la ruta que más datos pide y deja elegir otra,
    también las que pasan al equipo pidiendo datos. La arma `buildConversationPreview`
    (`src/domain/bre/conversationPreview.ts`) con los textos reales: transición y derivación de
    QUALIFICATION_DIRECT_REPLY, preguntas de `fieldQuestion`, tandas, encabezados y etiquetas del runtime, la
    oferta de contacto y qué datos aplican (`leadFieldApplies`). Los horarios los escribe el modelo: en la vista
    previa son de ejemplo. `tests/features/conversationPreview.test.mjs` comprueba esos textos contra
    `n8n/workflows/*.json` y el runtime: **si cambias la transición o el texto de derivación en n8n, cambia la
    vista previa**, o la prueba falla.
  - **También en el onboarding** (2026-11-19): el subpaso «Cómo conversa el asistente» (`como_conversa`) cierra el paso de datos, con preguntas filtro después de «Configurar preguntas y rutas» y sin ellas después de «Datos propios». Mismos componentes y misma vista previa que Ajustes, para las dos opciones; guarda con `save_conversation_options`, que solo escribe `split_lead_request` y `offer_contact_*` con el normalizador de Ajustes (`normalizeContactOfferPayload`, `writeQualifyingConfigOptions`) y no mueve `current_step`. «Ahora no» sigue sin guardar. No pasa por el candado de prueba de Ajustes. El resumen de «Revisa y genera» muestra la fila «Cómo conversa» y, si alguna respuesta pasa al equipo pidiendo datos, «Para pasar al equipo». Prueba: `tests/features/conversationOptions.test.mjs` (también comprueba que guardar el árbol no pise esas columnas).
- Si el negocio de pago no conectó su correo (modo `no_email`), la cita o reunión se guarda igual, pero sin evento, enlace ni correos. La confirmación no promete invitación: «Un asesor le compartirá el enlace…».
- En prueba (modo `demo`) no se crea evento ni se envían correos.
- Detalle: `docs/onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md`.

## 19. Agenda a 30 días, reservas que solo confirman lo elegido y datos opcionales (2026-10-28)

Cómo actúa hoy el asistente al agendar, tras el QA en vivo por el widget de Chatwoot (informe: [`docs/qa/REPORTE_QA_WIDGET_MULTINEGOCIO_2026-10-28.md`](../qa/REPORTE_QA_WIDGET_MULTINEGOCIO_2026-10-28.md); detalle técnico: `N8N_WORKFLOW.md` §75 y §76).

**Qué fechas acepta.**
- Ofrece las primeras opciones (la lista corta de seis días abiertos), pero **acepta cualquier hora libre de los próximos 30 días**. Pedir «el jueves 12 de noviembre a las 10:00» con el día vacío se agenda; antes se rechazaba.
- Si la hora pedida está ocupada, ofrece las horas libres más cercanas **del mismo día**.
- Si el día está cerrado, dice que no hay horarios y ofrece los días que sí tienen.
- Si la fecha está más allá de los 30 días, responde que todavía no se agenda tan adelante («solo podemos agendar hasta el jueves 26 de noviembre») y ofrece la fecha libre más cercana.
- Entiende «12 de noviembre», «jueves 12», `12/11`, «mañana» y una hora suelta tras hablar de un día concreto.

**Cuándo confirma.** Solo cuando el cliente **eligió** un día y una hora, o respondió «sí» a una propuesta concreta del asistente.
- Si el modelo intenta confirmar otra fecha (por ejemplo, el primer hueco de la lista tras un «sí, revisemos los horarios»), el sistema no agenda: pregunta «¿Confirma que desea su cita/reunión el … a las …?».
- Si el horario ya lo llenó otra conversación, el cliente recibe solo «Ese horario acaba de completarse…», sin una confirmación falsa antes.
- Para cancelar sirve «la 1», «cita número 1» o «quiero cancelar la cita 1», no solo «1».

**Datos del lead.**
- **Un dato opcional no bloquea.** Se pide una vez en el mensaje agrupado y, si no lo dan, se omite; «prefiero no dar mi número de teléfono» también cuenta como rechazo. La regla antigua de «al menos un medio de contacto» ya no existe (ni en el motor ni en `authorize_qualification_booking`).
- **En reuniones, correo y ciudad siguen siendo obligatorios** aunque el negocio no tenga correo conectado: un asesor puede ver los datos en el chat y agendar a mano. Solo valen como obligatorios hacia la reunión; hacia el equipo se omiten si no los da (§8).
- La reserva guarda el correo del lead aunque la plantilla de confirmación del negocio no lo muestre.
- Una reunión de un negocio **sin correo ni calendario conectados** (`no_email`) se guarda en `scheduled_appointments` con `metadata.scheduling_mode = no_email`. Entre el 26 y el 28 de octubre esas reuniones se confirmaban al cliente y **no se guardaban**.

**Límites conocidos.**
- Un mensaje de solo emojis (un 👍) no recibe respuesta, a propósito.
- La ventana de 30 días es una constante del motor, no una opción por negocio.

**Si el calendario del negocio falla** (token vencido, suscripción cancelada, cuenta sin buzón; Test 4 devolvía 404 de Microsoft), **la reunión se guarda igual**:
- El cliente recibe un aviso honesto: «no pudimos generar la invitación automática… un asesor le compartirá el enlace antes de la hora».
- El asesor ve una **nota privada** en la conversación de Chatwoot: la reunión sí quedó registrada y debe compartir el enlace él mismo. Por correo no se puede avisar porque es justo lo que falló.
- La reserva guarda el motivo en `metadata.calendar_error` y la app muestra un aviso fijo (barra roja y alerta en `/integraciones`) hasta que el negocio reconecte la cuenta o la desconecte.

**El negocio puede desconectar su correo y su calendario desde la app** (`/integraciones` → Correo y Calendario → «Desconectar correo y calendario»). Se borran las credenciales de ese proveedor y el asistente sigue funcionando en modo «sin correo». **La clave de OpenAI del asistente no se puede quitar**: sin ella no hay asistente. Si desconecta Gmail y mantiene Outlook, Outlook pasa a ser el proveedor activo.

## 20. Cuánto tarda en responder (medido el 2026-11-05)

La espera de agrupación no es todo el tiempo. Un mensaje real de PRODESEG, con 20 segundos
configurados, recibió respuesta a los **48 segundos**:

| Tramo | Tiempo |
|---|---|
| De Chatwoot a n8n, pasando por nuestra cola | ~5 s |
| n8n hasta la espera: negocio, firma, horario y guardar el mensaje | 5.7 s |
| **Espera de agrupación**, la que configura el negocio | 20 s |
| Historial, prompt y motor de calificación | 12.4 s |
| Modelo | 2.3 s |
| Guardar y recortar la respuesta, hasta el primer envío | 3 s |
| **Primera respuesta** | **~48 s** |

- **Bajar la espera reduce el tiempo uno a uno,** pero con muy poca espera los mensajes
  seguidos del cliente se responden por separado.
- **El modelo casi no pesa.** Cambiar de modelo no lo arregla.
- **Los otros ~26 segundos están repartidos en muchos nodos de n8n.** El más lento es
  `QUALIFICATION_RUNTIME_ADVANCE` (4 s). No hay un solo cuello de botella, y reducirlos es
  un trabajo aparte que no se ha hecho.
- **Lo que n8n hace después de responder** (etiquetas, puntaje, reservas) no retrasa la
  respuesta, aunque alargue la ejecución.
- **PRODESEG usa 10 s desde el 2026-11-18,** el mínimo, a pedido de su equipo: prefieren una
  conversación más ágil aunque a veces se respondan por separado mensajes seguidos.
- **La espera la configura cada negocio** en Asistente de Ventas → Disponibilidad, y se suma
  entera: el mismo día, testpayhone con 25 s respondió entre 46 y 54 s, y las respuestas de
  Prodeseg Test con 40 s tardaron entre 80 y 104 s.
- **La carga se nota en todos los negocios.** n8n comparte servidor con los cinco Chatwoot de
  prueba: con 3 suites de QA y 2 navegadores a la vez, un turno tardó unos 2 minutos aunque la
  espera era de 10 s ([reporte](../qa/REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md)).
- Es una sola medición con desglose completo. Cambia con la carga y con lo que escriba el
  cliente. Para repetirla, lee `runData` de la ejecución en la API de n8n **una vez, al
  final**: leer ejecuciones completas en bucle suma carga a ese servidor (`N8N_WORKFLOW.md` §79).

## 21. Sedes en citas (2026-12-21)

Una respuesta de «Qué preguntar antes» puede ser una sede, con nombre, dirección, horario semanal y, si el negocio
quiere, enlace de Maps y referencias ([datos por ruta](../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md) §1). Un
negocio sin sedes en sus respuestas no cambia en nada: el texto al cliente es idéntico, byte a byte.

**Cómo se muestra.** Cada sede sale entera, un dato por línea, separada de la siguiente por una línea en blanco. El
troceador nunca parte una sede entre dos mensajes.

**Cuál es la sede de la cita.** La última respuesta del recorrido que es una sede (`state.location`). Manda sobre lo
que escriba el modelo: la confirmación lleva ese nombre. Un cambio de ruta que quita esa respuesta quita la sede.

**Ir directo a una sede.** «Quiero una cita en Centro Comercial Condado Shopping» salta a esa sede por su nombre, por la
primera línea de la respuesta o por un sinónimo. Lo que se preguntaba antes (la ciudad, u otra cosa) no se hace: es lo
esperado (decisión del dueño).

**Preguntas sobre las sedes,** sin modelo (`planBranchQuestion`):

| El cliente escribe | Respuesta |
|---|---|
| «¿Dónde tienen agencias?» | Las sedes agrupadas por la respuesta anterior («Quito: …», «Guayaquil: …») y la pregunta que las separa |
| «¿Tienen en Quito?» | Las sedes de Quito con sus datos, y sigue desde ahí |
| «¿Dónde queda la sede Norte?» | Sus datos y «¿Desea agendar su cita en esta sede?». «Sí» la elige; «no» vuelve a la pregunta pendiente |
| «¿Qué horario tiene la sede Norte?» | Su horario de la semana |
| «¿Tienen en Otavalo?», sin sede ahí | Lo responde el modelo con las preguntas frecuentes. No se inventan zonas ni distancias |

Mientras da sus datos o elige la hora solo se informa: el recorrido no se mueve. «¿Qué horarios tienen disponibles?»
pregunta por la agenda, no por la sede.

**Horario.** En citas con sede manda su horario semanal, combinado con la duración, el intervalo, el cupo, la
anticipación y la ventana de «Reglas de tiempo». El cupo se cuenta por sede; una reserva sin sede guardada ocupa en
todas, para no sobrevender.
- Si pide un día u hora en que esa sede no atiende, la respuesta sale sin modelo: «Los sábados atendemos en {sede} de
  09:00 a 13:00, así que a las 16:00 no es posible» y hasta cuatro horas libres de ese día, o las de los días más
  cercanos.
- **Una cita fuera de ese horario no se puede guardar,** aunque el modelo la confirme: lo frenan `BOT_PARSE_RESPONSE` y,
  antes de reservar, `authorize_booking` (`outside_branch_hours`).
- Al mover una cita ya hecha se comprueba el horario solo si sigue en la misma sede.

**Sin sedes estructuradas** (una sede vieja con el horario en texto) todo sigue como en §6 hasta que el negocio publique
de nuevo.

## 22. La salida de las preguntas y el SQL calificado (2026-12-21)

**Salida.** Cuando el recorrido termina, el motor escribe `state.exit`: por qué salió (`option`, `completion` = respuesta
libre, `fallback` = sin respuesta clara), la pregunta, la respuesta, el destino, si pide datos, el producto y la sede
relacionados, el mensaje del cliente que la produjo y la hora. Se borra al reabrir el recorrido (cambio de ruta,
retomada, solicitud nueva). Pedir una persona, una promesa del modelo o cancelar no crean una salida.

**Cuándo hay un SQL calificado** (`sqlRuleForExit`; la definición para el cliente y el cobro van en la
[definición operativa](../ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md)):

| Salida | Hay SQL | Regla |
|---|---|---|
| Opción → cita o reunión | Con el primer dato | `option_to_booking` |
| Opción → equipo con «Pedir datos» | Con el primer dato | `option_to_team_with_data` |
| Opción → equipo sin «Pedir datos» | Al responder | `option_to_team` |
| Respuesta libre → los tres destinos | Igual que la opción | `free_text_to_…` |
| Opción → otra pregunta, «No aplica» o «Si no responde ninguna opción clara» | Nunca, aunque dé datos | — |

- Elegir con palabras, por mención, por deducción o con ayuda del modelo cuenta igual que con el número.
- **Dato** es algo que el cliente compartió, antes o después de la respuesta, también en una solicitud anterior. El número
  con el que escribe por WhatsApp y lo que anota el equipo no cuentan.
- Sin respuesta clara → otra pregunta → una respuesta válida: sí cuenta, por la última salida.

**Registro.** `public.qualification_sql_events` (solo inserción, migración `20261220130000`): una fila por solicitud, con la
pregunta, la respuesta, el dato y los mensajes que la produjeron. La escriben dos disparadores, sobre
`qualification_requests` y `lead_request_values`; el orden en que lleguen la respuesta y el dato da igual. Si algo falla, el
turno del cliente sigue y queda la alerta `sql_register_failed` en `qualification_runtime_alerts`.

**Mismo caso.** Si ese lead ya tiene un SQL y su caso sigue abierto, el nuevo se guarda con `counts = false` y
`same_open_case`. El caso se cierra cuando su cita o reunión ya pasó, o cuando el equipo lo resolvió y salió de «Leads por
atender». Una cita cancelada no lo cierra, y ante la duda está abierto. Reagendar nunca cuenta. Una conversación silenciosa
de QA queda con `silent_test`.

**Hoy no cobra:** la facturación sigue con la regla vigente de la definición operativa; esta tabla es la evidencia que
leerá la siguiente.

## 23. Trato de tú o de usted (2026-12-21)

El negocio elige en «Tono y emojis» si su asistente trata al cliente **de tú** o **de usted**. Antes
el asistente hablaba siempre de usted.

- **Un negocio que no eligió sigue de usted**, palabra por palabra: nadie nota un cambio que no pidió.
- Cambia **todo** lo que el cliente lee: las plantillas del prompt, los textos deterministas del
  motor (preguntas, pedidos de datos, avisos, confirmaciones) y los literales de n8n. No se mezclan
  los dos tratos en un mismo mensaje.
- **Lo que el negocio escribió, manda:** una plantilla que editó a mano no se traduce, y las FAQs
  tampoco. La app le avisa cuáles quedaron en el otro trato.
- El «usted» que no habla del cliente se conserva: «según su horario confirmado» es el horario de
  la sede, no el del cliente.
- **Derivar al equipo sigue funcionando en los dos tratos**: el reconocimiento de la plantilla de
  dudas acepta ambas versiones, así que un negocio en «tú» no deja de pasar leads.

Detalle técnico y catálogo: [docs/ajustes/TRATO_DE_TU_O_DE_USTED.md](../ajustes/TRATO_DE_TU_O_DE_USTED.md).
