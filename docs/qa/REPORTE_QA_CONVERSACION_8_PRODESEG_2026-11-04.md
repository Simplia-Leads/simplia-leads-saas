# Reporte de QA: conversación 8 de PRODESEG

| Campo | Valor |
|---|---|
| Fecha | 2026-11-04 y 2026-11-05 |
| Alcance | Corrección para todos los negocios, en citas y reuniones |
| Commits | `cb797f6`, `d0205b2`, `a60a481`, `2bffaac`, `947589e` y los de este reporte |
| Evidencia | [`evidencia_conversacion_8_prodeseg_2026-11-04/`](./evidencia_conversacion_8_prodeseg_2026-11-04/) |
| Causas y cambios | [`N8N_WORKFLOW.md` §78](../../N8N_WORKFLOW.md) |
| Protección | [`CONTRATO_CONVERSACIONAL.md`](./CONTRATO_CONVERSACIONAL.md) |
| Modelo | [`COMPARATIVA_MODELOS_2026-11-04.md`](../qualification/COMPARATIVA_MODELOS_2026-11-04.md) |

## Resultado

- **La parte de la conversación 8 que falló ya funciona.** En PRODESEG real, una conversación con esos mensajes llega a la Pregunta 4 sin volver a preguntar lo que el cliente ya dijo. No se respondió esa pregunta, así que no hubo reserva, SQL ni correo.
- **La segunda mitad de esa conversación se probó solo en parte.** Cambiar de producto durante los datos se corrigió y se comprobó en vivo en un negocio de prueba. El resto cae en la etapa de datos, que en PRODESEG no se recorrió por sus efectos reales. Ver [Límites](#límites-de-esta-prueba).
- **Pedir una persona durante los datos no derivaba.** El asistente prometía que alguien atendería y nadie recibía aviso. Corregido el 2026-11-05.
- **Los datos para cotizar no le llegan al negocio.** Se piden y se guardan, pero no están en los correos ni en la app. Ver [Comentario de PRODESEG](#comentario-de-prodeseg-4-nov-antes-de-estos-cambios).
- **La QA en vivo encontró dos fallos que el simulador no puede ver.** Los dos se corrigieron y se comprobaron después en vivo.
- **`gpt-6-luna` no se adoptó.** Todos los negocios siguen con `gpt-4.1-mini`.

## Resultados con `gpt-4.1-mini`

En vivo manda la base de datos, no el texto del asistente: `qualification_requests`, `scheduled_appointments` y las etiquetas.

| Negocio | Escenario | Conv. | Qué se comprobó | Resultado |
|---|---|---|---|---|
| PRODESEG | G01 | 10 | Repite la conversación 8: lo mencionado se usa y llega a la Pregunta 4 | Correcto |
| PRODESEG | G02 | 11 | «Quiero cotizar un seguro médico» va directo a la Pregunta 4 | Correcto |
| PRODESEG | G03 | 12 | «¿Qué seguros tienen?» recibe una respuesta y la Pregunta 1 | Correcto, sin lista: PRODESEG tiene 0 productos cargados |
| PRODESEG | G04 | 13 | «2» a la bienvenida muestra la Pregunta 1, no deriva | Correcto |
| Prodeseg Test | S01 | 84 | Bienvenida, nombre, pregunta y reserva | Fila guardada |
| Prodeseg Test | S02 | 86 | «carro» elige Vehicular | Correcto |
| Prodeseg Test | S03 | 88 | Pide una persona, `tiene_dudas` + `interesado`; pedir agendar lo retoma | Correcto |
| Prodeseg Test | S06 | 90 | El primer mensaje se conserva después de dar el nombre | Correcto |
| Prodeseg Test | S08 | 92 | Respuestas sin sentido dejan solo `tiene_dudas`, sin facturar; nombrar la opción retoma | Correcto |
| Test 100 | T01, T02 | 18, 20 | Opción de agendar, y orientación seguida de agendar | Filas guardadas |
| Test 100 | T05 | 22 | Primer mensaje «quiero agendar» | Correcto |
| Test 3 | C02 | 72 | Reserva tras un «sí» | Fila guardada. El turno sin respuesta cayó en el minuto fuera del horario de prueba |
| Test 3 | C13 | 74 | Primer mensaje «quiero agendar una cita» | Correcto hasta el tope de turnos de la corrida |
| Test 4 | R01, R03 | 13, 14 | Consulta y rechazo; fuera de tema | `desinteresado`, sin pedir datos |
| testpayhone | P01 | 25 → 30 | Tres preguntas y reserva | **Falló**, corregido: ver abajo |
| testpayhone | P03 | 28 | «Quiero agendar» entra a las preguntas | Correcto |
| testpayhone | P08 | 29 | Reabre dos veces y después `booking_unreachable`, sin bucle | Correcto |

## Fallos que encontró la QA en vivo

**1. El modelo escribía su propia pregunta encima de la Pregunta 1.** En el primer turno real, `gpt-4.1-mini` leyó «Hola, estoy buscando un seguro» como consulta y redactó una pregunta suya, con todo en verde en el simulador. Ahora una pregunta sin mostrar nunca llega al modelo, y `BOT_PARSE_RESPONSE` quita cualquier pregunta que escriba mientras haya una pendiente.

**2. Una reunión confirmada no se guardaba si la fecha iba en palabras.** Solo reuniones, sin correo conectado: el cliente recibió «registrada» y no se creó ninguna fila, sin ningún error (testpayhone, conversación 25). Tras la corrección, la misma conversación guardó la fila y puso `cita_agendada` (conversación 30). Quedó como conversación fija en `goldens.test.mjs`, y el monitor diario ahora reporta `confirmed_without_booking`.

## Límites de esta prueba

Los mensajes literales de la conversación 8 se pasaron por el código real, sin modelo y con tres comportamientos del clasificador (no decide, y elige siempre la primera o la última opción). Los cinco primeros dan el mismo resultado en los tres: la Pregunta 1 se repite hasta que el cliente elige, y «si, necesito una cotización para mi vehículo!» entra a cotización + vehicular y pide los datos de esa ruta.

| Mensaje | Etapa | Estado |
|---|---|---|
| `/start` + «Hola, estoy buscando un seguro» a «cotización para mi vehículo» | Preguntas | Comprobado con los mensajes literales. En vivo se recorrió la ruta médica, no la vehicular |
| «Toyota, Corolla cross, 2024» | Datos | Sin probar en vivo: la responde el modelo y recuerda los datos que faltan. La ruta no cambia |
| «busco un seguro médico» | Datos | **Corregido el 2026-11-05:** ver [Cambiar de idea](#cambiar-de-idea-2026-11-05) |
| «Quiero agendar una cita», «Seguro médico» | Pregunta 4 tras el cambio | Sin probar en vivo: no cambian la ruta (comprobado en el simulador) |
| «tuve un siniestro, necesito ayuda» | Datos | Sin probar en vivo. PRODESEG no tiene un camino para siniestros: su Pregunta 1 solo ofrece cotización o asesoría |

## Cambiar de idea (2026-11-05)

Corrección del límite anterior, con aprobación de 34 turnos estimados y costo de $0.05 a $0.70. Se usaron 37, con el tope de 40. Con el código anterior fallaban las 8 pruebas nuevas de cambio de ruta (4 por workflow). Reglas y cambios en [`N8N_WORKFLOW.md` §78](../../N8N_WORKFLOW.md). Registros en `evidencia_conversacion_8_prodeseg_2026-11-04/en_vivo/cambio_de_ruta_2026-11-05/`.

| Negocio | Escenario | Conv. | Qué se comprobó | Resultado |
|---|---|---|---|---|
| Prodeseg Test | S09 | 96 | De vehicular a médico durante los datos, y reserva | «Perfecto, cambiamos a Médico», sus preguntas, sin volver a pedir el nombre. Fila con producto **Seguro Médico** |
| Prodeseg Test | S10 | 97 | Preguntar por otro producto y nombrarlo suelto | La ruta sigue en Vehicular |
| Prodeseg Test | S10 | 97 | Pedir una persona durante los datos | **Falló:** respondió que alguien le atendería, la solicitud siguió en `qualified` y no hubo aviso. Corregido el mismo día; ver abajo |
| testpayhone | P09 | 35 | Cambiar a una opción que deriva | Deriva, avisa al dueño y pedir agendar reabre la pregunta, sin bucle |
| testpayhone | P01 | 34 | Reunión normal, sin cambio | Fila guardada |
| Test 100 | T01 | 24 | Cita normal, sin cambio | Fila guardada |

Ningún negocio de prueba tiene datos que dependan de la ruta, así que «ya no pide la placa» solo está comprobado en el simulador, con el árbol real de PRODESEG.

**Pedir una persona durante los datos, corregido.** Con el código anterior fallaban las 4 pruebas nuevas (2 por workflow). Esa petición ahora se resuelve antes que las ramas de nombre y de datos, y pedir agendar después vuelve a los datos sin repetir preguntas. Se comprobó repitiendo el mensaje directo contra el motor desplegado en la conversación 97, sin modelo y sin clave de QA. La rama de nombre no se comprobó en vivo: usa el mismo código, y el simulador no cubre esa etapa.

## Comentario de PRODESEG (4-nov, antes de estos cambios)

| Punto de Jorge | Estado | Detalle |
|---|---|---|
| 1. Seguir el flujo configurado | **Corregido** | Comprobado en PRODESEG real hasta la Pregunta 4, y con sus mensajes literales en el simulador |
| 2. Filtrar y hacer las preguntas | **Corregido** | Hace las preguntas de su árbol antes de pedir datos |
| 2. Recopilar lo necesario para cotizar | **A medias** | Pide los datos configurados por ruta y los guarda en `lead_request_values`, pero **no le llegan**: ver abajo |
| 3. Tiempo de respuesta | **Sin cambio** | Mediana medida de 41 a 65 s, máximo 79 s, no 2 minutos. Esa medición es con 30 s de espera; PRODESEG la bajó a 20 s el 2026-11-05, falta medirlo (`bre.projects.response_wait_seconds`, editable entre 10 y 180 en Asistente de Ventas) |
| 4. Aviso al derivar | **Corregido** | Va al dueño si no hay correos configurados. Comprobado en testpayhone, no en PRODESEG |
| 4. Aviso al agendar | **A medias** | Le llega al organizador del calendario, pero solo con cliente, correo, fecha y hora. No se probó en PRODESEG por sus efectos reales |

**Lo que falta para el punto 2, que Jorge llama el más importante:**

- **Los datos para cotizar no le llegan.** `Business Meeting Email` no lleva producto, teléfono ni datos por ruta, `QUALIFICATION_HANDOFF_EMAIL` solo lleva nombre, contacto, producto y respuestas del árbol, y ninguna pantalla de la app lee `lead_request_values`. Hoy Jorge tiene que abrir la conversación y leerlos en el chat.
- **Un lead calificado que no agenda no genera aviso.** Da sus datos, se detiene y nadie se entera, salvo por la etiqueta en el dashboard.
- **Configuración de PRODESEG, que decide Jorge:**
  - Seguro de Hogar no tiene datos propios: solo pide los generales.
  - Toda la ruta «Quiero asesoría» y «Otro seguro» derivan de inmediato, sin recopilar nada.
  - No hay productos cargados, así que las respuestas sobre seguros siguen siendo generales.

## Resultados con `gpt-6-luna`

Solo en negocios de prueba, nunca en PRODESEG.

| Escenario | Conv. con `gpt-6-luna` | `gpt-4.1-mini` | `gpt-6-luna` | ¿Igual? |
|---|---|---|---|---|
| S01 | 93 | `cita_agendada` + `interesado`, fila | Lo mismo | Sí |
| S03 | 94 | `tiene_dudas` + `interesado` | Lo mismo | Sí |
| S08 | 95 | `tiene_dudas` | Lo mismo | Sí |
| T02 | 23 | `cita_agendada` + `interesado`, fila | Lo mismo | Sí |
| C02 | 75 | `cita_agendada` + `interesado`, fila | Lo mismo | Sí |
| P01 | 33 | `cita_agendada` + `interesado`, fila | Lo mismo | Sí |
| P08 | 32 | Reabre dos veces y termina sin bucle | Lo mismo | Sí |
| R01 | 15, 16 | `desinteresado`, con plantilla | `solicita_informacion`, texto propio, las dos veces | **No** |
| R03 | 17 | `desinteresado`, con plantilla | `solicita_informacion`, texto propio | **No** |

La primera corrida de P01 con `gpt-6-luna` (conversación 31) no se cuenta: el horario estaba ocupado por una reserva de la comprobación anterior. El modelo respondió bien que no estaba disponible y no confirmó en falso.

## Errores de la corrida

**Corrida doble.** La primera corrida se detuvo con `TaskStop`, pero el guion siguió vivo y corrió en paralelo con la segunda. Efectos:

- 157 mensajes de cliente en vez de unos 70 con `gpt-4.1-mini`, y reservas duplicadas.
- Respuestas «no disponible» que no eran del asistente, sino de las dos corridas chocando.
- Latencias de `gpt-4.1-mini` contaminadas. Por eso la comparación de latencia usa P01 limpio.

Los registros de esa corrida pueden no coincidir con cada conversación; las verificaciones de la tabla salen de la base. Las corridas siguientes llevan un candado.

**Horario ocupado.** La reserva de la comprobación anterior no se canceló antes de la primera corrida de `gpt-6-luna`. Costó repetir P01.

## Costo

El tope aprobado era USD 4. El gasto de las conversaciones en vivo no se midió; la cifra exacta está en el panel de OpenAI.

| Concepto | Llamadas | Estimación |
|---|---|---|
| Comparativas de modelos | 4 corridas | Unos $0.18, según el script |
| `gpt-4.1-mini` en vivo | unas 165 | Entre $0.20 con caché y $2.10 sin caché |
| `gpt-6-luna` en vivo | unas 65 | Hasta $0.30 |
| Visitante simulado | hasta 230 | Menos de $0.20 |

Entre **$0.60 y $2.80** en total, por debajo del tope.

## Estado después de la limpieza

| Elemento | Estado |
|---|---|
| Claves originales de los 6 negocios | Restauradas y comprobadas por hash |
| Horarios de los negocios de prueba | Restaurados |
| Modelo | `gpt-4.1-mini` global; ningún negocio con modelo propio |
| Reservas de prueba | Las 14 canceladas |
| Conversaciones de QA en PRODESEG (9 a 13) | Resueltas en Chatwoot; solo llevan `solicita_informacion` |
| n8n vivo contra `n8n/workflows/` | Iguales, y sin cambios en sticky notes |
| Clave de QA en el Vault | Borrada a mano el 2026-11-05, igual que el respaldo antiguo de Prodeseg Test; 0 copias, comprobado por hash |
| Aviso al dueño sin correos configurados | Comprobado en vivo: 5 de 5 avisos enviados en testpayhone |

## Primeros avisos del monitor (2026-11-05, 13:09 UTC)

Llegaron dos correos, los dos correctos:

- **Salud de las conversaciones (5).** Conversación 8 de PRODESEG sin destinatario, anterior a la corrección; conversaciones 27, 29 y 32 de testpayhone, forzadas por el escenario P08; y conversación 25 de testpayhone, el fallo de la fecha en palabras. No se repiten: el monitor mira las últimas 24 horas.
- **Integridad de secretos (6).** Las filas de la clave de QA, que aún no se habían borrado a esa hora.

## SQLs borrados de Prodeseg Test (2026-11-05)

Se borraron 4 filas de `billing_qualified_leads` (conversaciones 61, 63, 66 y 71, del 15 y 16 de octubre), con aprobación. Son anteriores a la regla del 19-oct, cuando toda derivación se facturaba, y ninguna estaba en un periodo cerrado.

**Borrar la fila no basta:** `run_qualified_leads_metering()` lee todo el historial de etiquetas cada 15 minutos y la recrearía. También se borró el evento de `cw.conversation_label_events_v2` que la originaba (uno por conversación) y se comprobó que no volvieron tras varios ciclos. Las conversaciones conservan la etiqueta `interesado`, así que el dashboard las sigue mostrando así.

## Pendientes

**1. Borrar las 3 filas de la clave de QA del Vault** de la corrida del 2026-11-05. El sistema rechazó ese borrado la vez anterior, así que queda para una persona. Hasta que se ejecute, el monitor enviará un aviso diario de huérfanos a las 13:00 UTC:

```sql
delete from vault.secrets s
where s.name like 'org:%:qa_openai_bot_20261104'
  and s.id in (select d.id from vault.decrypted_secrets d where md5(d.decrypted_secret) = '922b6ef172d2f88879cd5adc1a144352')
  and not exists (select 1 from public.organization_integration_secrets p where p.vault_secret_id = s.id);
```

**2. Revocar en OpenAI la clave de QA y rotar el token de Chatwoot de PRODESEG.** Los dos se pegaron en el chat. Revocar es la única garantía real: la clave también queda en el historial de la sesión y puede estar en los registros de ejecución de n8n.

**3. Borrar a mano la reunión de prueba del 2026-11-19 a las 10:00** en el calendario de Prodeseg Test (`meet.google.com/mqn-pity-ytx`). Cancelar la fila no borra el evento.

**4. Pedir a PRODESEG que configure sus correos** en Ajustes → Notificaciones. Mientras tanto, los avisos llegan al correo del dueño.

**5. Construir la ficha del lead en la app.** Aprobado el 2026-11-05 para más adelante. Se descartó llevar los datos a los correos: en un negocio con muchos leads sería un correo tras otro, y el despachador ya se niega a copiar identificación y salud a un correo (`dato reservado`). La propuesta, igual para todos los negocios y sin ningún correo nuevo: una ficha con los datos en la ventana de la conversación, y una lista «Leads para atender» en Seguimiento, cuya cola hoy solo muestra `seguimiento_humano` y citas, así que un lead calificado o derivado no aparece ahí. `lead_request_values` y `qualification_requests` no tienen política de lectura, así que hace falta una.

## Visto y sin cambiar

- **«No quiero un asesor» se lee como si pidiera uno,** en todos los negocios. `classifyGlobalConversationIntent` no mira la negación: «no quiero un asesor», «no necesito un asesor» y «no quiero hablar con una persona» devuelven `human_request`, así que el asistente deriva y avisa al equipo, o responde «Ya le avisé». «No quería un asesor» y «prefiero seguir por aquí» sí funcionan.
- **Tras pedir una persona, solo «agendar» retoma.** «Quiero cotizar un seguro médico» sigue derivado, y lo que el cliente nombró durante la derivación no se recuerda: al retomar vuelve a preguntar qué seguro. Tras una derivación por opción («Quiero asesoría» → «Seguro médico») sí retoma y sí lo recuerda.
- **Texto inexacto en el aviso al equipo.** Dice «el visitante solicitó atención de una persona» siempre que no había pregunta activa, también si eligió una opción que deriva. No afecta las etiquetas.
- **PRODESEG no tiene camino para siniestros.** Un cliente con un siniestro recibe la respuesta del modelo. Se resuelve con una opción en su Pregunta 1.
- **Cierre redundante.** Tras listar horarios, el asistente puede terminar con «Si prefiere otro día u hora…» seguido de «¿Desea que revisemos los horarios disponibles…?». Es anterior a este trabajo.
- **Pregunta repetida en una consulta.** «Quiero información para viajar a la Costa» recibe la respuesta y después «¿A dónde quieres viajar?», aunque ya nombró la Costa. Pasa con los dos modelos, porque se trata como consulta y no como respuesta.
- **PRODESEG sin productos cargados.** «¿Qué seguros tienen?» recibe un resumen del modelo, no la lista.
- **Test 4 tarda unos 120 s por turno**, el doble que los demás, con los dos modelos. No se investigó.
- **El canario de n8n sigue sin construir:** un parche publicado llega a todos los negocios a la vez.
