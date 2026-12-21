# Contrato conversacional del asistente

| | |
|---|---|
| **Versión** | 1.5 |
| **Fecha** | 2026-12-21 (1.5: sedes, horario de la sede y SQL calificado) |
| **Alcance** | Motor de calificación, política de turnos y nodos de n8n de citas y reuniones |
| **Dónde corre** | `npm run test:conversation`, dentro de `npm run check`. Sin modelo, sin base de datos y sin costo |

## Por qué existe

El 4-nov PRODESEG probó su asistente y nunca llegó a agendar, aunque lo pidió. Su configuración estaba bien: el fallo venía de tres arreglos anteriores, cada uno validado contra **un solo negocio**:

| Arreglo | Se validó con | Lo que rompió |
|---|---|---|
| §63, consumir la primera pregunta sin mostrarla | Opciones de tema (Costa, Sierra) | Con opciones de intención, el modelo elegía «Quiero asesoría» por adivinar |
| §69, `/start` es una apertura | `/start` solo | `/start` + «estoy buscando un seguro» se trataba como saludo y perdía el tema |
| §72, pedir agendar reabre la pregunta | Un árbol de una pregunta | Reabría una pregunta cuyas opciones derivan todas: bucle sin salida |

n8n es un flujo compartido: cada parche llega a todos los negocios al instante. Por eso una corrección no se da por buena hasta que pasa contra el árbol **de todos**.

## Qué se comprueba

`tests/conversation/` corre el código real (`qualifying-runtime`, `qualification-turn-policy`, `qualification-intent` y los nodos `QUALIFICATION_RUNTIME_ADVANCE` y `QUALIFICATION_DIRECT_REPLY` de los dos flujos) contra:

- **Árboles reales:** `fixtures/real/`, lo publicado por cada negocio.
- **Arquetipos que hoy nadie usa:** `fixtures/synthetic/` (varias opciones, raíz abierta, sin camino a agenda, ciudad → sede, sede → otra pregunta → cita), para no descubrirlos con un cliente.

| Archivo | Qué contiene |
|---|---|
| `invariants.test.mjs` | Reglas generadas de la configuración de cada negocio. No nombran productos ni sectores |
| `goldens.test.mjs` | Conversaciones reales que fallaron, con sus mensajes literales |
| `units.test.mjs` | Piezas sueltas: rutas, menciones, modelo, avisos, etiquetas y cómo se clasifica un mensaje |
| `matrix.test.mjs` | Cada etapa × cada tipo de mensaje × cada negocio. Una combinación sin decisión falla |

### Las reglas

1. Cada ruta del árbol llega a su destino respondiendo con el texto, con el número o con un error de escritura.
2. En un recorrido normal, ninguna pregunta se hace dos veces.
3. Al preguntar se muestran el texto y todas las opciones.
4. Un modelo que siempre elige mal no puede mover una pregunta que el cliente no ha visto.
5. Un número no elige nada en una pregunta sin mostrar, y el de una pregunta no se arrastra a la siguiente.
6. Una consulta o un «no entiendo» no gastan intentos ni mueven la pregunta.
7. Pedir agendar nunca reabre una pregunta sin camino a agenda ni entra en bucle: como máximo dos reaperturas, y después el equipo coordina.
8. Reabrir no deja capturas ni pasos de la rama abandonada, porque de ellos dependen los datos que se piden por ruta.
9. Nombrar una opción de una pregunta posterior no gasta intentos ni elige por el cliente.
10. Una negación («no quiero…») no se guarda como lo que el cliente quiere.
11. Dos respuestas sin sentido derivan, y pedir agendar lo retoma si hay camino.
12. Cambiar de idea («mejor X») lleva a esa opción sin dejar capturas de la rama anterior, dos veces como máximo.
13. Dar un dato, nombrar una opción suelta o preguntar por ella nunca cambia la ruta.
14. Pedir una persona deriva también durante los datos, y pedir agendar después vuelve a los datos sin repetir preguntas.
15. Cada etapa tiene una decisión para cada tipo de mensaje, en cada negocio. Si falta una, la prueba falla ([mapa](../qualification/MAPA_DE_LA_CONVERSACION.md)).
16. Lo que no es una respuesta (saludo, acuse, dato adelantado, rechazar a la persona, pedir agendar) no gasta intentos ni cambia lo ya respondido.
17. Ninguna palabra de todos los días elige una opción por parecerse a ella, en ningún negocio.
18. Solo «Otra cosa» cuenta como intento fallido, y tras dos intentos se respeta el destino que configuró el negocio.
19. Un deseo claro retoma una derivación, también tras pedir una persona, y lo que el cliente nombró no se le vuelve a preguntar.
20. Un descartado puede elegir otra opción, y nunca se le promete que alguien coordinará.
21. Tras reservar, solo pedir agendar, otro producto o una persona abren solicitud, y esta hereda solo los datos generales.
22. Lo que el cliente da antes de tiempo no se le vuelve a pedir, y un dato que el negocio no pide no se guarda.
23. Si falla el modelo, el audio, el motor, la base o un nodo de código antes de la primera respuesta, el cliente recibe una respuesta, queda el incidente y el error sigue su curso, para que Simplia reciba su alerta. El asistente no sigue con datos vacíos (`tests/features/noCustomerLeft.test.mjs`, que recorre el grafo: un nodo nuevo en ese camino sin salida de error hace fallar la prueba).
24. Fuera de horario sale un solo aviso con la hora real de apertura, y ninguno con el asistente apagado o con una persona atendiendo (misma prueba).
25. Lo que se responde pensando en agendar («el primer horario disponible») nunca se guarda como nombre, al inicio ni en los datos.
26. Una opción de palabras comunes («Para mí») solo se toma de lo adelantado si el mensaje termina exactamente en ella: «para mi esposa» no la elige.
27. Un reintento de la cola no produce una segunda respuesta: la primera ejecución marca la entrega, y si la marca falla el mensaje pasa (`tests/features/durableBotDelivery.test.mjs`).
28. El emoji del turno nunca queda sobre una opción; si la burbuja solo tiene opciones, no se agrega (`tests/features/emojiAndCachePolicy.test.mjs`, con el literal de PRODESEG).
29. Si el modelo adelanta una pregunta con opciones o ejemplos, se van con ella; una respuesta real después de la pregunta se conserva (misma prueba y `conversationIdentityLabels.test.mjs`).
30. En reuniones, la regla interna de agenda no llega al modelo como un dato de la empresa, y la plataforma sale del calendario: ninguna si no hay uno conectado (misma prueba). Lo que redacta el modelo se comprueba aparte, con `scripts/qa/model-rules-check.mjs`.
31. Ninguna salida «sin respuesta clara» produce un SQL calificado, aunque el cliente dé sus datos, y ninguna solicitud produce dos. La regla es la misma en TypeScript y en Postgres (`tests/features/qualificationSqlV3.test.mjs`, caso por caso).
32. La sede de la cita es la que el cliente eligió en las preguntas, no la que escriba el modelo, y una hora fuera de su horario ni se confirma ni se guarda (`tests/features/branchHoursN8n.test.mjs`, con el código real de los nodos).
33. Una pregunta por las sedes se responde solo con las que el negocio configuró; un lugar que no está en ellas no se contesta sin modelo (`tests/features/branchQuestions.test.mjs`).
34. En reuniones, correo y ciudad no frenan el paso al equipo y siguen siendo obligatorios hacia la reunión.

## Cómo se usa

**Antes de corregir un fallo del asistente:**

1. Agrega la conversación real a `goldens.test.mjs`, con sus mensajes literales.
2. Comprueba que falla con el código actual. Una prueba que nunca falló no demuestra nada.
3. Corrige y corre `npm run test:conversation`.

Ningún fallo se cierra sin su conversación en ese archivo.

**Si una regla se rompe en un negocio que no estabas arreglando,** esa es la regresión que este archivo existe para detectar. No se ajusta la regla para que pase: se revisa la corrección.

**Cuando un negocio publica un árbol distinto:**

```sh
MGMT_TOKEN=… node scripts/qa/export-conversation-fixtures.mjs           # actualiza fixtures/real/
MGMT_TOKEN=… node scripts/qa/export-conversation-fixtures.mjs --check   # solo compara con lo publicado
```

Si la configuración nueva rompe una regla, es información valiosa: el negocio configuró algo que el asistente no sabe recorrer.

## Qué no cubre

El simulador guarda en memoria los datos adelantados, `book()` da por hecha una reserva y `travelTo()` y `resolveByTeam()` cierran un caso, pero no simula la captura temprana del nombre ni la lectura real de los datos, que dependen de la base y del modelo. Tampoco juzga lo que redacta el modelo, solo lo que decide el código. Para eso sigue la QA en vivo ([arnés por el widget](./BATERIA_CONVERSACIONAL.md#arnés-por-el-widget-de-chatwoot-2026-10-28)), que cuesta dinero y exige aprobación. El 5-nov encontró cinco fallos con todo esto en verde ([reporte](./REPORTE_QA_MAPA_CONVERSACION_2026-11-05.md)).

`send()` en `simulator.mjs` sigue el orden de la acción `advance` de `qualification-runtime-api`, pero es una copia. Si cambias ese orden, cámbialo en los dos lados: las decisiones viven en módulos compartidos justo para que esa copia sea mínima.

## Lo que protege en producción

| Pieza | Qué hace |
|---|---|
| `scripts/n8n_guarded_deploy.mjs` | Se detiene si lo vivo + el parche no da lo versionado o si tocaría sticky notes. Guarda respaldo, aplica, vuelve a leer. Con `--restore=<respaldo> --apply` vuelve atrás. Aplicar exige `--env=pruebas` o `--env=produccion --confirmar-produccion` (`docs/operacion/ENTORNO_DE_PRUEBAS.md` §14) |
| `conversation_health_findings()` + `cron-heartbeat-monitor` | Una vez al día avisa a Simplia de lo que degrada una conversación sin dar error: avisos sin destinatario, retomadas que vuelven a derivar, preguntas repetidas y confirmaciones sin reserva (el asistente dijo «registrada» y no hay fila en `scheduled_appointments`) |
| `assistant_incidents` + `AssistantIncidentBanner` | Lo que el asistente no pudo responder llega al negocio: aviso en la app y motivo en «Leads por atender». Un incidente deja de contar en cuanto alguien le responde al cliente |
| `path[].source` en el estado | Cada paso del recorrido guarda si lo decidió el código (`code`), lo que el cliente dijo antes (`mention`) o el modelo (`model`) |
| `claim_bot_event_execution` + `BOT_DELIVERY_FIRST_TIME` | Un reintento de la cola durable termina sin responder, en citas y reuniones |

## Siguiente paso, sin construir

Un canario de n8n: un flujo paralelo que reciba primero a los negocios de prueba y solo después a los reales, para que un parche no llegue a todos a la vez. Hoy el riesgo se reduce con el simulador y el despliegue con respaldo, pero un parche publicado sigue llegando a todos al mismo tiempo.
