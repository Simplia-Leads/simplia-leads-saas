# Reporte de QA: conversación 8 de PRODESEG

| Campo | Valor |
|---|---|
| Fecha | 2026-11-04 y 2026-11-05 |
| Alcance | Corrección para todos los negocios, en citas y reuniones |
| Commits | `cb797f6`, `d0205b2`, `a60a481` y el de este reporte |
| Evidencia | [`evidencia_conversacion_8_prodeseg_2026-11-04/`](./evidencia_conversacion_8_prodeseg_2026-11-04/) |
| Causas y cambios | [`N8N_WORKFLOW.md` §78](../../N8N_WORKFLOW.md) |
| Protección | [`CONTRATO_CONVERSACIONAL.md`](./CONTRATO_CONVERSACIONAL.md) |
| Modelo | [`COMPARATIVA_MODELOS_2026-11-04.md`](../qualification/COMPARATIVA_MODELOS_2026-11-04.md) |

## Resultado

- **La conversación 8 ya funciona de punta a punta.** En PRODESEG real, repetirla llega a la Pregunta 4 sin volver a preguntar lo que el cliente ya dijo. No se respondió esa pregunta, así que no hubo reserva, SQL ni correo.
- **La QA en vivo encontró dos fallos que el simulador no puede ver.** Los dos se corrigieron y se comprobaron después en vivo.
- **`gpt-6-luna` no se adoptó.** Todos los negocios siguen con `gpt-4.1-mini`.
- **Quedan seis filas de la clave de QA en el Vault.** El sistema rechazó su borrado durante esta sesión; el SQL está en [Pendientes](#pendientes).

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

## Pendientes

**1. Borrar la clave de QA del Vault.** El sistema rechazó esta operación durante la sesión. Hasta que se ejecute, el monitor enviará un aviso diario de seis huérfanos a las 13:00 UTC:

```sql
delete from vault.secrets s
where s.name like 'org:%:qa_openai_bot_20261104'
  and s.id in (select d.id from vault.decrypted_secrets d where md5(d.decrypted_secret) = '922b6ef172d2f88879cd5adc1a144352')
  and not exists (select 1 from public.organization_integration_secrets p where p.vault_secret_id = s.id);

-- Respaldo antiguo con la clave original de Prodeseg Test, que ya no hace falta:
delete from vault.secrets where name = 'qa_backup_prodeseg_test_openai_bot_20261016';
```

**2. Revocar en OpenAI la clave de QA y rotar el token de Chatwoot de PRODESEG.** Los dos se pegaron en el chat. Revocar es la única garantía real: la clave también queda en el historial de la sesión y puede estar en los registros de ejecución de n8n.

**3. Borrar a mano dos eventos de calendario de Prodeseg Test.** Reuniones del 2026-11-05 y del 2026-11-12 a las 10:00. Cancelar la fila no borra el evento.

**4. Pedir a PRODESEG que configure sus correos** en Ajustes → Notificaciones. Mientras tanto, los avisos llegan al correo del dueño.

**5. Decidir sobre 4 SQLs facturados a Prodeseg Test** (conversaciones 61, 63, 66 y 71). Es probable que vengan del despachador que agregaba `interesado` a toda derivación con correo enviado, ya corregido; no se comprobó caso por caso.

## Visto y sin cambiar

- **Cierre redundante.** Tras listar horarios, el asistente puede terminar con «Si prefiere otro día u hora…» seguido de «¿Desea que revisemos los horarios disponibles…?». Es anterior a este trabajo.
- **Pregunta repetida en una consulta.** «Quiero información para viajar a la Costa» recibe la respuesta y después «¿A dónde quieres viajar?», aunque ya nombró la Costa. Pasa con los dos modelos, porque se trata como consulta y no como respuesta.
- **PRODESEG sin productos cargados.** «¿Qué seguros tienen?» recibe un resumen del modelo, no la lista.
- **Test 4 tarda unos 120 s por turno**, el doble que los demás, con los dos modelos. No se investigó.
- **El canario de n8n sigue sin construir:** un parche publicado llega a todos los negocios a la vez.
