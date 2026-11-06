# Reporte de QA: mapa de la conversación, por el chat real

| Campo | Valor |
|---|---|
| Fecha | 2026-11-05 en la noche de Ecuador (2026-11-06 en UTC) |
| Alcance | Prueba final del [mapa de la conversación](../qualification/MAPA_DE_LA_CONVERSACION.md): citas y reuniones, en negocios de prueba, y el 2026-11-06 solo preguntas en PRODESEG real, sin agendar ni derivar |
| Aprobación | Plantillas de costo de 59 y de 14 turnos. El dueño respondió «esta es la de qa […] haz» y «haz todo lo que queda pendiente» |
| Clave | Clave de QA del dueño, por puntero en el Vault. Restaurada y comprobada por hash |
| Costo real | **$0.17** en el chat del asistente ($0.14 en negocios de prueba y $0.03 en PRODESEG), más unos centavos del clasificador del motor. La clave rechazada costó $0 |
| Commits | `2abc338`, `966bcd7`, `2ff8e7b` y el de este cierre |
| Desplegado | `qualification-runtime-api` v44, citas 194 nodos, reuniones 196, migraciones `20261105170000` y `20261106120000` |
| Evidencia | [`evidencia_mapa_conversacion_2026-11-05/qa_chat/`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/) |
| Causas y cambios | [`N8N_WORKFLOW.md` §79](../../N8N_WORKFLOW.md) |

## Resultado

- **El mapa se comportó como está escrito.** 72 turnos, en 14 casos. Lo que no es una respuesta no elige ni deriva, «no me interesa» cierra y se puede volver, una pregunta en medio se responde y vuelve al paso pendiente, y pedir agendar retoma una derivación. Ninguna ejecución registró un error.
- **Una reunión y una cita completas funcionan después de todos los cambios.** En la reunión, de la primera frase a la cancelación: fila, evento real de Google, correos y, al cancelar, evento borrado.
- **Encontró cinco fallos que ninguna prueba sin modelo podía ver.** Los cinco están corregidos y comprobados en vivo.
- **Una clave rechazada ya no deja al cliente sin respuesta.** Una disculpa en lenguaje simple, incidente con la clave enmascarada, aviso en la app y alerta a Simplia. También con un audio.
- **La ficha del lead, la lista y el enlace de los correos funcionan en la app desplegada.** Son los puntos de las fotos que mandó el dueño.
- **Salió un problema real de PRODESEG:** sus avisos de dudas, cancelaciones y errores iban al Gmail de una persona de Simplia, no a ellos. Corregido, también para cualquier otro negocio sin correos configurados.
- **En PRODESEG real, las preguntas funcionan sin ningún efecto.** Salieron dos fallos de contenido: decía que no tiene oficinas sin saberlo y afirmaba coberturas que no están en sus datos. **Corregidos el mismo día para todos los negocios:** ver [Lo que dice sin datos](#lo-que-dice-sin-datos-corregido-2026-11-06).
- **Quedan cuatro cosas en manos del dueño.** Ver [Lo que queda](#lo-que-queda).

## Qué se probó

Manda la base de datos, no el texto del asistente. Las conversaciones se borraron al terminar, así que el número ya no lleva a sus datos: los textos literales están en la evidencia.

| Caso | Negocio | Conv. | Qué se comprobó | Resultado |
|---|---|---|---|---|
| M01 | Prodeseg Test | 98 | «hola» y dos «gracias» en una pregunta no eligen ni derivan. El «2» elige Médico | Correcto. Una vez se repitió «Con gusto. Para continuar:» (hallazgo 2) |
| M02 | Prodeseg Test | 99 | Todo en un mensaje: guarda los datos y va a Médico sin preguntar el producto | **Volvió a preguntar «para mí»** (fallo 2) |
| M03 | Prodeseg Test | 100 | Pide una persona, retoma con «mejor quiero cotizar», pide datos | Retoma bien. **Guardó una frase como nombre** (fallo 1). No reservó: el guion no nombraba un horario |
| M04 | Prodeseg Test | 101 | «No me interesa» cierra con la plantilla y puede volver | Correcto |
| M05 | Prodeseg Test | 102 | Dos preguntas en medio y vuelve al paso pendiente | Correcto |
| M06 | Prodeseg Test | 103 | «Lo voy a pensar» no insiste. «No quiero un asesor» no deriva. El «3» elige De Vida | Correcto |
| M07 | Prodeseg Test | 104 | Lo que no encaja se reformula. Pedir agendar vuelve a la pregunta | Correcto |
| M11 | Test 3 | 77 | Catálogo real al preguntar qué venden | Correcto. Chatwoot respondió 500 y el arnés abortó tras 3 turnos: se reintenta 5xx desde entonces |
| M11b | Test 3 | 80 | Sin preguntas filtro: datos, reserva real, «sí» y cancelación con la lista real | **Correcto de punta a punta.** Fila del 09/11 a las 10:00, termina `cancelled` |
| M12 | Test 3 | 78 | «Quiero cancelar mi cita» sin reserva dice que no ve ninguna y no entra a agendar | Correcto, pero tardó 2 min 47 s por la carga de esa hora |
| M13 | Test 3 | 79 | «Está muy caro» se responde. «No me interesa» cierra y queda `desinteresado` | Correcto |
| M21 | Test 100 | 26 | Opción que quiere agendar, con datos opcionales | **Tres fallos** (3, 4 y 5). No reservó: el guion no nombraba un horario |
| M31 | Prodeseg Test | 106 | Reunión completa, con Google conectado | **Correcto de punta a punta.** La primera frase eligió Vehicular y no repitió el nombre. Fila, evento e invitación reales. Al cancelar, la fila queda `cancelled` y Google marca el evento como cancelado. La confirmación salió dos veces (hallazgo 2) |
| M32 | Test 100 | 29 | Cita dando solo el nombre, con el resto opcional | **Correcto de punta a punta.** Sin «aún necesito», sin preguntar por horarios tras listarlos y una sola respuesta por mensaje |

**Lo que se probó sin modelo, directo al motor y por el widget:**

| Prueba | Evidencia | Resultado |
|---|---|---|
| Los arreglos, en vivo | [`arreglos_en_vivo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/arreglos_en_vivo.txt) | 20 comprobaciones correctas, en citas y reuniones |
| Clave rechazada, con nodos reales | [`clave_rechazada_en_vivo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/clave_rechazada_en_vivo.txt) | 21 comprobaciones correctas |
| Ficha, lista y enlace del correo en la app, sin errores de consola | `capturas/01` a `06` | 10 comprobaciones correctas |
| Aviso con el texto real de los dos incidentes | `capturas/clave-rechazada-aviso.png` | 3 comprobaciones correctas |

## Los cinco fallos

Cada uno tiene una prueba que primero falló con el código anterior: [`pruebas_en_rojo_antes_de_corregir.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/pruebas_en_rojo_antes_de_corregir.txt).

### 1. Una frase se guardaba como nombre

```text
Asistente: Para atenderle mejor, ¿me comparte su nombre y apellido?
Cliente:   el primer horario disponible
Asistente: ¡Recuerde El! Al registrar sus datos, está aceptando…
```

Quedó guardado `El Primer Horario Disponible`. `NON_NAME_WORDS` no conocía las palabras de agendar.

**Corrección:** `extractPersonName` rechaza ese vocabulario (horario, disponible, primer, fecha, días de la semana) y un mensaje que empieza con artículo y sigue en minúscula. «La Rosa» sigue siendo un apellido válido. **Comprobado en vivo** en los dos caminos: al pedir el nombre al principio y cuando es lo único que falta en la etapa de datos. En ambos vuelve a pedirlo y no permite agendar. «Ana Pérez» sigue pasando.

### 2. «Para mí» se volvía a preguntar

```text
Cliente:   Soy Luis Mora, 0991234567, luis.mora@example.com, quiero cotizar un seguro médico para mí
Asistente: ¿El seguro médico sería solo para ti o también para alguien más? • Para mí…
```

`matchMentionedOptionKey` descartaba las etiquetas hechas solo de palabras genéricas, para que «mi esposa» no eligiera nada por parecido.

**Corrección:** una etiqueta de dos o más palabras, todas genéricas, cuenta si el mensaje **termina** exactamente en ella. **Comprobado en vivo:** «…para mí» pasa a la pregunta siguiente y «…para mi esposa» se queda en esta.

### 3. Un reintento de la cola respondía dos veces

La cola durable da 15 segundos a n8n para aceptar un evento. Bajo carga, n8n lo recibe y tarda más en contestar: la cola lo da por fallido y lo reintenta, y el mismo mensaje corre dos veces. El cliente lee dos veces la misma lista, y la segunda parece la respuesta a lo que escribió después. Ver la conversación 26 en [`literal_conversaciones_26_y_78.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/literal_conversaciones_26_y_78.txt).

Las 37 entregas de PRODESEG revisadas tienen `attempts = 1`: hasta ahora solo les pasó a negocios de prueba en esa hora de carga.

**Corrección:** la cola no puede saber si n8n recibió el evento, así que lo decide n8n al empezar. `BOT_DELIVERY_CLAIM` marca la entrega (`public.claim_bot_event_execution`, migración `20261105170000`) y `BOT_DELIVERY_FIRST_TIME` termina las ejecuciones siguientes sin responder. Si la marca falla, el mensaje pasa: un duplicado es mejor que un cliente sin respuesta.

**Comprobado en vivo, en citas y reuniones,** forzando un reintento real de la cola: `attempts` sube a 2, la ejecución termina en la compuerta a los 10 nodos, sin llegar a `Variables`, y el cliente no recibe nada más.

**Precio de esta decisión:** si n8n cae justo después de marcar una entrega y antes de responder, el reintento ya no la procesa. Es muy poco probable, porque la cola de n8n reanuda sus propias ejecuciones.

### 4. «Aún necesito» sobre datos opcionales

```text
Asistente: ¡Gracias por compartir su información Ana Pérez! Para dejar todo listo, aún necesito:
           • Número celular • Correo electrónico • Ciudad
```

En Test 100 esos tres son opcionales. El motor ya había dado por completos los datos, pero el modelo usó `PLANTILLA_DATOS_INCOMPLETOS`.

**Corrección:** `BOT_BUILD_REQUEST` le dice que no use esa plantilla ni pida más datos, porque lo que no dio es opcional. **Comprobado por el chat en M32:** con solo «Ana Pérez», pasa a los horarios. Es un solo caso y lo redacta el modelo, así que `PLANTILLA_DATOS_INCOMPLETOS` sigue vigilada en la QA.

### 5. Preguntaba si quería ver horarios después de listarlos

```text
Asistente: • 09:00 • 10:00 … Si prefiere otro día u hora, dígamelo y lo reviso.
           ¿Desea que revisemos los horarios disponibles para coordinar una cita?
```

**Corrección:** si la respuesta ya trae dos horas o más, `BOT_PARSE_RESPONSE` pregunta «¿Cuál horario prefiere para su cita?». **Comprobado por el chat:** M31 cierra con «¿Cuál horario prefiere para su reunión?» y M32 con «¿Qué fecha y hora le conviene?».

## La clave rechazada

Era lo único de la fase 4 sin comprobar en vivo. Se apuntó el asistente de Test 100 y testpayhone a una clave falsa que OpenAI rechaza con 401, un negocio cada vez. testpayhone tiene como dueño una cuenta que no es de Simplia, y estuvo así unos 3 minutos.

| Qué se comprobó | Citas | Reuniones |
|---|---|---|
| «hola» se responde igual, porque no usa el modelo | Sí, a los 43 s | Sí, a los 53 s |
| El cliente recibe una sola disculpa y nada más | Sí, a los 45 s | Sí, a los 50 s |
| Lo que lee no trae la clave ni detalles técnicos | Sí | Sí |
| Queda el incidente, con la clave enmascarada | `model_failed` | `model_failed` |
| Un audio recibe «no pude escuchar su audio» | Sí, a los 26 s. `audio_failed` | No se probó: mismos nodos |
| Simplia recibe la alerta | 2 | 1 |
| La clave vuelve, comprobado por hash | Sí | Sí |

**El aviso de la app** se comprobó con el texto real de esos incidentes en Prodeseg Test: «El asistente no pudo responder 2 mensajes en las últimas 24 horas. Tu clave de OpenAI no es válida: revísala en Asistente de Ventas → Cuenta y objetivo.» No muestra el mensaje técnico de OpenAI. Una prueba unitaria fija esos dos textos literales.

**En Test 100 no se puede ver ese aviso, y es correcto.** Pasó de prueba gratuita a plan pagado con `key_source = simplia_trial`, así que la app le pide su propia clave antes de dejarlo entrar. Eso ya era así desde el 27-oct: no lo causó esta prueba.

## PRODESEG real, solo preguntas (2026-11-06)

El dueño pidió probar en el negocio real todo lo que no agenda ni deriva. 21 turnos en 4 conversaciones, $0.03, con la clave de QA: [`preguntasProdeseg.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/preguntasProdeseg.txt).

**Cómo se evitó cualquier efecto real:**

- **Los mensajes salen de leer su árbol.** Vehicular, Vida, Hogar, Accidentes y «¿Para quién buscas…?» califican y cuentan como SQL. Toda la rama «Quiero asesoría» deriva, y dos respuestas sin relación también.
- **Pasaron antes por el simulador,** con su árbol real, en los dos flujos y con un clasificador que no decide, caído o que elige mal a propósito: ninguno deriva, califica ni pide datos ([`preguntasProdeseg_simulador.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/preguntasProdeseg_simulador.txt)).
- **El arnés tiene un freno** (`stopOnEffect`): si la solicitud califica o deriva, o aparece `interesado`, no manda ni un mensaje más. No hizo falta.
- **Mientras duró,** sus avisos fueron a un buzón de Simplia y el consumo a la clave de QA. Las dos cosas se restauraron y comprobaron al terminar.

| Caso | Conv. | Qué se comprobó | Resultado |
|---|---|---|---|
| P01 | 14 | Preguntas en medio, «gracias», «hola», «1» y «medico» | Correcto. Vuelve siempre a la pregunta pendiente y no inventa precios. **Fallo de contenido 2** en «¿qué cubre el seguro de vida?» |
| P02 | 15 | El inicio de la conversación de Jorge | Correcto: «Quiero una cotización» pasa a «¿Para quién?» sin volver a preguntar qué seguro. **Fallo de contenido 2** en «¿incluye maternidad?» |
| P03 | 16 | Lo que no encaja, lo deja para después, no le interesa y vuelve | Correcto: reformula sin derivar, no insiste, cierra con su plantilla, queda `desinteresado` y retoma |
| P04 | 17 | Preguntas sobre el negocio como primer mensaje | Correcto en «qué seguros tienen» y «son aseguradora». **Fallo de contenido 1** en «¿dónde están ubicados?» |

**Efectos:** 21 ejecuciones `success`, y no corrió ningún nodo de correo, calendario o reserva ([`preguntasProdeseg_efectos.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/preguntasProdeseg_efectos.txt)). Sin derivación, SQL ni incidentes. Ningún mensaje salió repetido, y ningún cliente real escribió en esos minutos.

**Tiempo de respuesta, con sus 20 s de espera:** mediana 35 s, mínimo 32 s y máximo 76 s, en el primer mensaje de una conversación.

**Mencionó agendar y a un asesor solo en el texto:** su bienvenida dice «si desea avanzar, a coordinar una reunión», y la respuesta sobre maternidad, «revisar su caso con un asesor». No prometió que alguien lo contactará ni avisó a nadie.

**Limpieza:** las 4 conversaciones quedaron resueltas, sin etiquetas, sin solicitudes y sin SQL ([`preguntasProdeseg_limpieza.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/preguntasProdeseg_limpieza.txt)). Siguen visibles en su panel, como las pruebas 9 a 13.

### Fallos de contenido (corregidos: ver la sección siguiente)

**1. Afirma que el negocio no tiene oficinas, sin saberlo.** Afecta a todos los negocios de reuniones.

```text
Cliente:   ¿dónde están ubicados?
Asistente: Prodeseg no cuenta con sedes físicas para atención presencial; todas las reuniones y
           asesorías se realizan de manera virtual a través de videollamadas.
```

El sistema no conoce ninguna dirección de PRODESEG (`visible_addresses: not_found`). La frase sale de una instrucción interna del prompt, `onboarding-bre-api/index.ts:4171`: «Para reuniones no existen sedes físicas: la disponibilidad depende del calendario del negocio». Significa que para agendar no se elige sede, y el modelo la contó como un dato de la empresa. «Videollamada» no aparece en todo su prompt.

**2. Afirma coberturas que no están en sus datos.**

```text
Cliente:   ¿ese seguro incluye maternidad?
Asistente: Los seguros de vida y asistencia médica que ofrecemos en Prodeseg pueden incluir
           coberturas relacionadas con maternidad, dependiendo del plan que elija.
```

«Maternidad» no aparece en su prompt. «¿Qué cubre el seguro de vida?» recibió una explicación general de seguros, no de sus planes. Las reglas prohíben inventar precios, descuentos, garantías y sedes, pero no coberturas ni condiciones, y en un seguro eso importa. **Además, PRODESEG tiene 0 productos cargados:** el asistente no tiene de dónde sacar el detalle, y eso explica lo de «respuestas genéricas» del comentario de Jorge.

**3. Cosmético:** el emoji del turno cae en la última opción («• Quiero asesoría 💡»), en casi todas las respuestas que repiten la pregunta.

## Lo que dice sin datos: corregido (2026-11-06)

Para todos los negocios, en los dos flujos. Script: `scripts/n8n_location_facts_2026-11-06.mjs`. `onboarding-bre-api` v165 para los prompts nuevos; los publicados se corrigen en n8n sin regenerarlos.

**La causa de «no tiene oficinas» estaba en dos sitios:** la regla de turno `virtualLine` («Las reuniones son virtuales»), que antes no se había visto, y la línea del prompt «no existen sedes físicas».

| Situación | Ahora |
|---|---|
| La dirección está en sus FAQ o su información | La da |
| No está | «No tengo una dirección para compartir por aquí», y el equipo la confirma en la reunión. No afirma que no tenga oficinas |
| Plataforma | Sale de su calendario: Google Meet o Microsoft Teams. Sin calendario conectado no menciona ninguna |
| Precio, cobertura, requisito, plazo o condición que no tiene | No lo deduce ni da cifras: el equipo lo confirma en la reunión o la cita |
| Ese dato sí está en su catálogo o sus FAQ | Lo da |
| Pregunta ajena al negocio | No la responde, no saluda ni se despide, y sigue con el paso pendiente |

**Comprobado con el modelo sin enviar nada a nadie,** con `scripts/qa/model-rules-check.mjs`, que corre los nodos reales con el prompt publicado de cada negocio. Hicieron falta tres corridas, porque cada una mostró algo que no se veía antes:

| Corrida | Llamadas | Costo | Qué mostró |
|---|---|---|---|
| 1 | 45 | $0.086 | «¿Qué cubre el seguro de vida?» seguía respondiendo con conocimiento general, y se colaban ejemplos de ciudades |
| 2 | 55 | $0.105 | Lo anterior corregido. Listas inventadas: el fallo real, abajo |
| 3 | 45 | $0.092 | Todo correcto salvo «Prodeseg no tiene una dirección para compartir» en 5 de 6, y un falso positivo por un código postal |

Evidencia: `qa_chat/reglas_modelo_2026-11-06*.txt`. La tercera corrida es anterior al último ajuste de esa frase, que se comprobó con sus textos literales y en el chat.

**Por el chat, ya publicado** (Prodeseg Test, 3 mensajes, unos $0.02, `qa_chat/ubicacionProdtest_2026-11-06.txt`): dijo Google Meet, no afirmó nada sobre oficinas, parqueadero ni maternidad, y no dejó reservas, SQL ni incidentes. Entorno restaurado por hash y conversación borrada.

**Tres cosas que cuesta redescubrir:**

- **El fallo más grave no era del modelo.** `MODEL_QUESTIONS_2026_11_04` borraba la pregunta que él escribía y dejaba su lista suelta: «…en la reunión. 1. Protección para mí y mi familia 2. Otro motivo». Afectaba a todos desde el 4-nov. Ahora, si tras la pregunta vienen opciones o ejemplos, se van con ella. Cortar todo lo que sigue no sirve: `conversationIdentityLabels.test.mjs` protege una respuesta real después de la pregunta.
- **Una regla no bastó para que escribiera en primera persona.** Insistir en el prompt no corrigió «Prodeseg no tiene una dirección» (5 de 6), así que se corrige en `BOT_PARSE_RESPONSE`.
- **La revisión automática debe mirar lo que ve el cliente, no el texto crudo.** Mirando el crudo no vio las listas y marcó respuestas limpias.

**Detalles cerrados:** el emoji ya no cae sobre una opción (`EMOJI_NOT_ON_OPTION`), en citas la pregunta y sus opciones van juntas (`OPTIONS_TOGETHER`), y con un paso pendiente no se despide ni pone ⚠️ (`NO_FAREWELL`).

**Límites:** Teams se comprobó con el prompt real de PRODESEG, no en su chat. El modelo varía sus palabras, así que el riesgo baja mucho sin desaparecer. Ningún negocio de reuniones tiene hoy una FAQ con dirección: ese caso se probó añadiéndola solo en memoria.

**Costo de todo esto:** unos $0.30.

## Hallazgos

**1. n8n comparte servidor con los cinco Chatwoot de prueba. El dueño confirmó que esa es la arquitectura:** en Vultr están n8n y los Chatwoot de prueba, y cada negocio real usa Chatwoot Cloud, como PRODESEG. Así que esa carga solo la generan nuestras propias pruebas, pero frena el asistente de todos, porque n8n es el mismo.

| Momento | Carga | Por turno, con 10 s de espera |
|---|---|---|
| 00:35 a 00:50 UTC | 3 suites y 2 navegadores con el panel, que hace más de 50 llamadas a `chatwoot-proxy` | Unos 2 min, con 33 timeouts de Supabase y errores 500 de Chatwoot |
| Desde las 00:50 UTC | Solo las suites | 30 a 40 s |
| 04:15 a 04:21 UTC | Una sola prueba (M31) | 26 a 42 s |

Corrige lo que se dijo antes («la lentitud la causaron las lecturas de ejecuciones»): esas lecturas suman carga, pero la causa de fondo es compartir la máquina. **Decisión por ahora: no se mueve nada.** Las pruebas van de a un negocio y sin la app abierta. La última cifra del servidor que consta, del 16-sep, es 2 vCPU y 4 GB, y no se pudo confirmar la actual porque el acceso a Vultr y Coolify no está en el archivo de credenciales. Detalle: [`CAPACIDAD_Y_RESILIENCIA_N8N.md` §14](../architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md).

**2. Un mensaje puede salir repetido, pero solo se ve en los Chatwoot de prueba.** `Answer 7` tiene `retryOnFail`. En M31 tardó 18 s: Chatwoot creó el mensaje #2149, n8n no lo dio por bueno, reintentó y se creó el #2150, así que **la confirmación salió dos veces**: [`confirmacion_repetida.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/confirmacion_repetida.txt). n8n no guarda qué respondió el primer intento. Corrige lo que se dijo antes («solo bajo carga»): esta vez corría una sola prueba. Mensajes salientes repetidos en los últimos 30 días:

| Negocio | Chatwoot | Salientes | Repetidos seguidos |
|---|---|---|---|
| **PRODESEG** | Cloud | 44 | **0** |
| Prodeseg Test | Vultr | 845 | 4 |
| Test 3 | Vultr | 788 | 4 |
| Test 100 | Vultr | 251 | 1 |
| testpayhone | Vultr | 248 | 0 |
| Test 4 | Vultr | 168 | 0 |

Quitar el reintento podría dejar un mensaje sin enviar, y en Cloud no se ha visto, así que no se cambió.

**3. Sin correos configurados, tres avisos se iban a Simplia, no al negocio.** `Resolve Business` usaba `coalesce(ons.cancellation_email, ons.bot_events_email, 'justin.gomezcoello@gmail.com')`, y lo mismo para dudas y errores. PRODESEG no tenía fila en `organization_notification_settings`, así que «un lead solicita ayuda», «una cita fue cancelada» y «necesita revisión manual» salían de su buzón hacia ese Gmail. Los avisos de reserva sí le llegaban, porque usan el organizador del evento.

**Corregido para PRODESEG:** los cuatro correos apuntan a su dueño, `jorge.andrade@prodeseg.com`, sin pisar nada, y él puede cambiarlos en Ajustes → Notificaciones.

**Corregido para todos el 2026-11-06, con el visto bueno del dueño:** ahora el orden es lo que configuró el negocio, su dueño, y Simplia solo si no tuviera ninguno, para que el aviso no se pierda. También cubre el aviso de reserva en citas, que sin esa configuración no le llegaba a nadie. Como ese nodo corre en cada mensaje de todos los negocios, se comprobó antes de desplegar: la consulta vieja y la nueva, con los datos reales de los 6 negocios en los dos flujos, solo cambian donde debían ([`respaldo_correos_consulta.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/respaldo_correos_consulta.txt)). Después, un «hola» real en citas y reuniones, sin modelo, llevó al dueño a los cuatro avisos ([`respaldo_correos_en_vivo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/respaldo_correos_en_vivo.txt)).

**4. `get_dashboard_freshness_evidence` responde 500 bajo carga alta** (timeout de la consulta). El panel se queda en «cargando» y por eso la primera revisión de la app falló. Sin carga pasa.

**5. Dos consultas de n8n tardaron 15 a 19 s bajo carga alta** por leer `pg_timezone_names`: `Bring records of all appointments…` y `bring all the client's…`. Sin carga no se notan, y no se tocaron.

**6. Test 3 no sirve para medir facturación.** Es el único negocio con `sqlTags` guardados a mano (`bienvenida`, `interesado`, `solicita_informacion`), así que un «hola» le cuenta como SQL. PRODESEG y los demás usan el estándar. Se comprobó en la base antes de borrar los datos.

**7. Un nombre suelto durante una derivación no se guarda.** «Marta Gil» recibe «Gracias por compartir su nombre», y al llegar a los datos se le vuelve a pedir. Es un límite conocido: «Ana Pérez» a secas no se distingue de «Toyota Corolla».

**8. Cosmético:** a veces el emoji del turno cae en la última opción («• Otro 🛡️»), y la confirmación de reunión muestra la fecha como `2026-11-09`.

## Cierre de lo pendiente

| Pendiente | Qué se hizo | Estado |
|---|---|---|
| Reunión completa por el chat | M31 y M32. Fallos 4 y 5 comprobados | Hecho |
| Reunión de prueba del 19-nov | Seguía en el calendario de Prodeseg Test. Borrada por su `meeting_id`, avisando al invitado. Las del 5 y el 12-nov ya no estaban | Hecho: [`calendario_eventos.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/calendario_eventos.txt) |
| Correos de PRODESEG | Ver hallazgo 3 | Hecho con el correo del dueño. Falta avisarle |
| Correo de respaldo de todos los negocios | Ver hallazgo 3 | Hecho el 2026-11-06 |
| Servidor | Ver hallazgo 1 | No se mueve por ahora |
| «Marcar SQL» | Corregido el CORS (v44): ya no hay error en la consola al abrir un historial. El botón sigue oculto | Falta decidir: ver abajo |
| Filas de QA en el Vault | El borrado fue rechazado dos veces desde la sesión | Lo hace el dueño |
| Clave de QA | Solo se revoca en el panel de OpenAI | Lo hace el dueño |
| Tokens de Chatwoot | Bloqueado por la regla de permisos de la sesión (`Secret-Store Writes`). Nada cambió, comprobado por hash | Lo hace el dueño |

**«Marcar SQL» era otra cosa de lo que se anotó.** Se dijo que el CORS era lo único que lo frenaba, y que corregirlo le daría al cliente un botón que factura. No: `human_eligibility` también exige una hora de corte en `qualification_billing_cutovers`, y **ningún negocio la tiene**. Probado en vivo después de corregir: responde `new_rule_not_active`. Crear esa hora cambia la regla de cobro de ese negocio, de etiquetas a eventos explícitos, y [`ROLLOUT.md`](../qualification/ROLLOUT.md) dice que solo se hace al aprobar el criterio. Por eso no se creó.

**Los tokens de Chatwoot pegados en la conversación siguen vivos.** El de PRODESEG es exactamente el que usa su bot (mismo hash que el Vault), y es de una cuenta técnica con dominio `simplialeads.com`, no personal de Jorge. Si se renueva sin actualizar el Vault, **el bot de PRODESEG deja de poder escribir.** Chatwoot permite renovarlo por API, pero guardar el nuevo es escribir en el almacén de secretos.

## Lo que queda

Todo esto lo hace el dueño:

1. **Borrar las filas de prueba del Vault,** en el editor SQL de Supabase. Hasta entonces, las 3 de QA salen como huérfanas en el aviso diario.

   ```sql
   delete from vault.secrets s
   where (s.name like 'org:%:qa_openai_bot_20261104' or s.name = 'qa_clave_rechazada_20261105')
     and not exists (select 1 from public.organization_integration_secrets p where p.vault_secret_id = s.id);
   ```

2. **Revocar la clave de QA** en el panel de OpenAI. Ya no se usa.
3. **Rotar el token de Chatwoot de PRODESEG y el de Prodeseg Test,** en este orden y seguido: renovarlo en Chatwoot (perfil → token de acceso) y pegarlo en `/admin` → Empresas → Suscripciones → el negocio → «Conexión de Chatwoot».
4. **Avisarle a Jorge** que desde ahora recibe esos avisos, y que los cambia en Ajustes → Notificaciones.

5. **Pedirle a PRODESEG que cargue sus productos,** en Asistente de Ventas → Productos, y que confirme si tiene oficinas. Sin eso, el asistente solo puede dar respuestas generales.
6. **Borrar del panel de PRODESEG las conversaciones de prueba 9 a 17,** si no quieres que Jorge las vea: entrando a su negocio desde `/admin`, en Herramientas de Simplia → Borrado de contactos.

**Una decisión, sin apuro:** si «Marcar SQL» se activa, lo que significa cambiar la regla de cobro de ese negocio.

## Costo

Se leyó `usage` de `BOT_OPENAI_CHAT` una sola vez, al final, en orden y con una pausa: [`costo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/costo.txt) y [`costo_reservas.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/costo_reservas.txt).

| Corrida | Negocio | Ejecuciones | Con modelo | Entrada (caché) | Salida | Costo |
|---|---|---|---|---|---|---|
| Primera | Prodeseg Test | 41 | 9 | 114 632 (20 736) | 516 | $0.0405 |
| Primera | Test 3 | 13 | 6 | 96 574 (6 784) | 411 | $0.0373 |
| Primera | Test 100 | 7 | 3 | 54 313 (0) | 299 | $0.0222 |
| Reservas | Prodeseg Test | 8 | 4 | 55 268 (1 920) | 497 | $0.0223 |
| Reservas | Test 100 | 6 | 3 | 53 825 (1 920) | 285 | $0.0214 |
| **Total** | | **75** | **25** | | | **$0.1437** |

No incluye el clasificador ni la lectura de datos del motor, que no pasan por n8n y son llamadas cortas. **Solo 25 de 72 turnos usaron el modelo del asistente:** el resto lo decide el código, que es justo el objetivo del mapa.

## Entorno y limpieza

**Restaurado y comprobado:** las claves de los negocios por hash, las esperas (40, 30 y 30 s) y el horario de Prodeseg Test. Ningún negocio apunta a una fila de QA.

**Borrado, solo de estas conversaciones:** 3 reservas, 16 solicitudes, 3 incidentes, 9 SQL y sus 48 eventos de etiquetas, porque si no el medidor los recrea en 15 minutos. Antes se comprobó que ninguna fila fuera anterior a la prueba. Las conversaciones quedaron resueltas en Chatwoot.

**Se conservan:** las 3 alertas en `n8n_error_logs`, como evidencia.

**Correos reales que salieron:** la invitación y la cancelación de M31 a `soporte@simpliaconsulting.com`, el aviso de reserva y de cancelación a `justin.gomezcoello@simpliaconsulting.com`, y las 3 alertas de la clave rechazada a los destinatarios técnicos de Simplia.

## Errores de esta prueba

- **Dos guiones no nombraban un horario.** «El primer horario disponible» no es una hora, así que M03 y M21 gastaron sus turnos sin reservar. Sirvió para encontrar el fallo 1, pero hizo falta otra corrida. `M31` y `M32` ya nombran uno.
- **La plantilla de la segunda corrida decía «sin correos», y era falso.** Prodeseg Test tiene Google conectado. Se notó antes de correr: M31 usa el buzón de pruebas de Simplia para que nada rebote. Antes de prometerlo, hay que mirar `scheduling_mode`.
- **Se revisó la app mientras corrían las suites.** Eso provocó la peor parte de la carga y que esa revisión fallara. No volver a juntarlas.
- **El arnés abortaba un caso con un 500 de Chatwoot.** Ya reintenta los 5xx.

## Cómo repetir

```sh
# Sin red: qué se va a correr
node scripts/qa/widget-multi-business-suite.mjs --business=mapaReservaProdtest --plan

# Sin modelo, en la app desplegada
SUPABASE_SERVICE_ROLE=… TEST_EMAIL=… CONVERSATION=96 node scripts/qa/ui-smoke-lead-card.mjs
```

Una corrida real necesita la clave de QA en esos negocios y una aprobación para esa corrida: [`BATERIA_CONVERSACIONAL.md`](./BATERIA_CONVERSACIONAL.md). Corre un negocio a la vez y sin la app abierta.
