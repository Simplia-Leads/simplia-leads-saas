# Reporte de QA: mapa de la conversación, por el chat real

| Campo | Valor |
|---|---|
| Fecha | 2026-11-05 en la noche de Ecuador (2026-11-06 en UTC) |
| Alcance | Prueba final del [mapa de la conversación](../qualification/MAPA_DE_LA_CONVERSACION.md): citas y reuniones, en negocios de prueba. PRODESEG real no se tocó |
| Aprobación | Plantilla de costo de 59 turnos. El dueño respondió «esta es la de qa […] haz» |
| Clave | Clave de QA del dueño, por puntero en el Vault. Restaurada y comprobada por hash |
| Costo real | **$0.10** en el chat del asistente, más unos centavos del clasificador del motor. La clave rechazada costó $0 |
| Commits | `2abc338`, `966bcd7` y el de este reporte |
| Desplegado | `qualification-runtime-api` v43, citas 194 nodos, reuniones 196, migración `20261105170000` |
| Evidencia | [`evidencia_mapa_conversacion_2026-11-05/qa_chat/`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/) |
| Causas y cambios | [`N8N_WORKFLOW.md` §79](../../N8N_WORKFLOW.md) |

## Resultado

- **El mapa se comportó como está escrito.** 58 turnos, en 12 casos. Lo que no es una respuesta no elige ni deriva, «no me interesa» cierra y se puede volver, una pregunta en medio se responde y vuelve al paso pendiente, y pedir agendar retoma una derivación. Ninguna ejecución registró un error.
- **Encontró cinco fallos que ninguna prueba sin modelo podía ver.** Los cinco están corregidos. Tres ya se comprobaron en vivo y dos dependen de lo que redacta el modelo, así que falta verlos por el chat.
- **Una clave rechazada ya no deja al cliente sin respuesta, comprobado en vivo.** Una disculpa en lenguaje simple, incidente con la clave enmascarada, aviso en la app y alerta a Simplia. También con un audio.
- **La ficha del lead, la lista y el enlace de los correos funcionan en la app desplegada.** Son los puntos de las fotos que mandó el dueño.
- **La lentitud tiene una causa de fondo: n8n comparte servidor con los cinco Chatwoot de prueba.** Ver [Hallazgos para decidir](#hallazgos-para-decidir).
- **Falta una cosa por el chat:** una reunión completa después de los cambios de hoy. Necesita otra aprobación, porque es otra corrida. Ver [Lo que falta](#lo-que-falta).

## Qué se probó

Manda la base de datos, no el texto del asistente. Las conversaciones se borraron al terminar, así que el número ya no lleva a sus datos: los textos literales están en la evidencia.

| Caso | Negocio | Conv. | Qué se comprobó | Resultado |
|---|---|---|---|---|
| M01 | Prodeseg Test | 98 | «hola» y dos «gracias» en una pregunta no eligen ni derivan. El «2» elige Médico | Correcto. Bajo carga, una vez se repitió «Con gusto. Para continuar:» |
| M02 | Prodeseg Test | 99 | Todo en un mensaje: guarda los datos y va a Médico sin preguntar el producto | **Volvió a preguntar «para mí»** (fallo 2) |
| M03 | Prodeseg Test | 100 | Pide una persona, retoma con «mejor quiero cotizar», pide datos | Retoma bien. **Guardó una frase como nombre** (fallo 1). No llegó a reservar: el guion no nombraba un horario |
| M04 | Prodeseg Test | 101 | «No me interesa» cierra con la plantilla y puede volver | Correcto |
| M05 | Prodeseg Test | 102 | Dos preguntas en medio y vuelve al paso pendiente | Correcto |
| M06 | Prodeseg Test | 103 | «Lo voy a pensar» no insiste. «No quiero un asesor» no deriva. El «3» elige De Vida | Correcto |
| M07 | Prodeseg Test | 104 | Lo que no encaja se reformula. Pedir agendar vuelve a la pregunta | Correcto |
| M11 | Test 3 | 77 | Catálogo real al preguntar qué venden | Correcto. Chatwoot respondió 500 y el arnés abortó tras 3 turnos: se reintenta 5xx desde entonces |
| M11b | Test 3 | 80 | Sin preguntas filtro: datos, reserva real, «sí» y cancelación con la lista real | **Correcto de punta a punta.** Fila creada el 09/11 a las 10:00, termina `cancelled` |
| M12 | Test 3 | 78 | «Quiero cancelar mi cita» sin reserva dice que no ve ninguna y no entra a agendar | Correcto, pero tardó 2 min 47 s por la carga de esa hora |
| M13 | Test 3 | 79 | «Está muy caro» se responde. «No me interesa» cierra y queda `desinteresado` | Correcto |
| M21 | Test 100 | 26 | Opción que quiere agendar, con datos opcionales | **Tres fallos** (3, 4 y 5). No llegó a reservar: el guion no nombraba un horario |

**Lo que se probó sin modelo, directo al motor y por el widget:**

| Prueba | Evidencia | Resultado |
|---|---|---|
| Los arreglos, en vivo | [`arreglos_en_vivo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/arreglos_en_vivo.txt) | 20 comprobaciones correctas, en citas y reuniones |
| Clave rechazada, con nodos reales | [`clave_rechazada_en_vivo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/clave_rechazada_en_vivo.txt) | 21 comprobaciones correctas |
| Ficha, lista y enlace del correo en la app | `capturas/01` a `06` | 9 comprobaciones correctas |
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

**Corrección:** `BOT_BUILD_REQUEST` le dice que no use esa plantilla ni pida más datos, porque lo que no dio es opcional. **Falta verlo por el chat:** una prueba comprueba que la instrucción llega, pero solo el modelo puede demostrar que la obedece.

### 5. Preguntaba si quería ver horarios después de listarlos

```text
Asistente: • 09:00 • 10:00 … Si prefiere otro día u hora, dígamelo y lo reviso.
           ¿Desea que revisemos los horarios disponibles para coordinar una cita?
```

**Corrección:** si la respuesta ya trae dos horas o más, `BOT_PARSE_RESPONSE` pregunta «¿Cuál horario prefiere para su cita?». **Falta verlo por el chat:** corre el código real del nodo en una prueba, pero solo se dispara tras una respuesta del modelo.

## La clave rechazada

Era lo único de la fase 4 sin comprobar en vivo. Se apuntó el asistente de Test 100 y testpayhone a una clave falsa que OpenAI rechaza con 401, un negocio cada vez.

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

## Hallazgos para decidir

**1. n8n comparte servidor con los cinco Chatwoot de prueba. Es lo más importante de esta sección.** `n8n-padre` y `chatwoot-test1` a `chatwoot-test5` resuelven a la misma IP, 149.28.111.219, de Vultr. El Chatwoot de PRODESEG está en la nube, pero su asistente corre en ese servidor, así que **una carga sobre un Chatwoot de prueba hace más lento el asistente de todos los negocios, PRODESEG incluido.** La última cifra que consta, del 16-sep, es 2 vCPU y 4 GB ([decisión técnica](../architecture/Decision_Tecnica_Vultr_Coolify_para_Onboarding_BRE_Worker_2026-09-16.md)), y Chatwoot pide 4 GB por instancia como mínimo. No se pudo confirmar el plan actual, porque desde aquí no hay acceso al panel de Vultr.

| Momento | Carga | Por turno, con 10 s de espera |
|---|---|---|
| 00:35 a 00:50 UTC | 3 suites y 2 navegadores con el panel, que hace más de 50 llamadas a `chatwoot-proxy` | Unos 2 min, con 33 timeouts de Supabase y errores 500 de Chatwoot |
| Desde las 00:50 UTC | Solo las suites | 30 a 40 s |

Corrige lo que se dijo ayer («la lentitud la causaron las lecturas de ejecuciones»): esas lecturas suman carga, pero la causa de fondo es compartir la máquina. **Opciones:** sacar los Chatwoot de prueba a otro servidor, o agrandar este. No se hizo nada: es una decisión de infraestructura y de costo.

**2. `get_dashboard_freshness_evidence` responde 500 bajo esa carga** (timeout de la consulta). El panel se queda en «cargando» y por eso la primera revisión de la app falló. Sin carga pasa.

**3. Dos consultas de n8n tardaron 15 a 19 s bajo carga** por leer `pg_timezone_names`: `Bring records of all appointments…` y `bring all the client's…`. Sin carga no se notan, y no se tocaron.

**4. `Answer 7` repite un texto bajo carga.** Tiene `retryOnFail`: si Chatwoot tarda, reenvía. Se vio una vez («Con gusto. Para continuar:» dos veces). Quitarlo podría dejar un mensaje sin enviar, así que no se cambió.

**5. Test 3 no sirve para medir facturación.** Es el único negocio con `sqlTags` guardados a mano (`bienvenida`, `interesado`, `solicita_informacion`), así que un «hola» le cuenta como SQL. PRODESEG y los demás usan el estándar. Se comprobó en la base antes de borrar los datos.

**6. Un nombre suelto durante una derivación no se guarda.** «Marta Gil» recibe «Gracias por compartir su nombre», y al llegar a los datos se le vuelve a pedir. Es un límite conocido: «Ana Pérez» a secas no se distingue de «Toyota Corolla».

**7. Cosmético:** a veces el emoji del turno cae en la última opción («• Otro 🛡️»).

## Lo que falta

Son dos casos, `M31` y `M32`, listos en `scripts/qa/widget-multi-business-scenarios.mjs`. Necesitan su propia aprobación:

- **Una reunión completa después de los cambios de hoy,** con fila en `scheduled_appointments`. La última reservada por el chat es del 5-nov en la mañana, antes de los cambios de esta noche.
- **Los fallos 4 y 5,** que dependen de lo que redacta el modelo.

## Costo

Se leyó `usage` de `BOT_OPENAI_CHAT` una sola vez, al final, en orden y con una pausa: [`costo.txt`](./evidencia_mapa_conversacion_2026-11-05/qa_chat/costo.txt).

| Negocio | Ejecuciones | Con modelo | Entrada (caché) | Salida | Costo |
|---|---|---|---|---|---|
| Prodeseg Test | 41 | 9 | 114 632 (20 736) | 516 | $0.0405 |
| Test 3 | 13 | 6 | 96 574 (6 784) | 411 | $0.0373 |
| Test 100 | 7 | 3 | 54 313 (0) | 299 | $0.0222 |
| **Total** | **61** | **18** | | | **$0.0999** |

No incluye el clasificador ni la lectura de datos del motor, que no pasan por n8n y son llamadas cortas. **Solo 18 de 58 turnos usaron el modelo del asistente:** el resto lo decide el código, que es justo el objetivo del mapa.

## Entorno y limpieza

**Restaurado y comprobado:** las claves de los 3 negocios por hash, las esperas (40, 30 y 30 s) y el horario de Prodeseg Test. Ningún negocio apunta a una fila de QA.

**Borrado, solo de estas conversaciones:** 1 reserva, 14 solicitudes, 3 incidentes, 8 SQL y sus 40 eventos de etiquetas, porque si no el medidor los recrea en 15 minutos. Antes se comprobó que ninguna fila fuera anterior a la prueba. Las conversaciones quedaron resueltas en Chatwoot.

**Se conservan:** las 3 alertas en `n8n_error_logs`, como evidencia.

**Pendiente del dueño, porque el Vault rechaza el borrado desde aquí:** las 3 filas `qa_openai_bot_20261104` y la fila temporal `qa_clave_rechazada_20261105`, que guarda una clave falsa. Las 3 primeras salen como huérfanas en el aviso diario hasta que se borren.

## Errores de esta prueba

- **Dos guiones no nombraban un horario.** «El primer horario disponible» no es una hora, así que M03 y M21 gastaron sus turnos sin reservar. Sirvió para encontrar el fallo 1, pero dejó sin comprobar la reserva. `M31` y `M32` ya nombran una.
- **Se revisó la app mientras corrían las suites.** Eso provocó la peor parte de la carga y que esa revisión fallara. No volver a juntarlas.
- **El arnés abortaba un caso con un 500 de Chatwoot.** Ya reintenta los 5xx.

## Cómo repetir

```sh
# Sin red: qué se va a correr
node scripts/qa/widget-multi-business-suite.mjs --business=mapaProdtest --plan

# Sin modelo, en la app desplegada
SUPABASE_SERVICE_ROLE=… TEST_EMAIL=… CONVERSATION=96 node scripts/qa/ui-smoke-lead-card.mjs
```

Una corrida real necesita la clave de QA en esos negocios y una aprobación para esa corrida: [`BATERIA_CONVERSACIONAL.md`](./BATERIA_CONVERSACIONAL.md). Corre un negocio a la vez y sin la app abierta.
