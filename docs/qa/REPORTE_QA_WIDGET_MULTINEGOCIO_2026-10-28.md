# Informe de QA en vivo por el widget de Chatwoot — 28 de octubre de 2026

**Qué es.** Una sesión de pruebas con conversaciones reales (un visitante por el widget público de Chatwoot, que recorre el webhook firmado, n8n y el motor) contra los negocios de prueba, con el objetivo de comprobar el flujo *pregunta → datos → reserva* y de no cambiar lo que ya estaba bien.
**Resultado.** Se encontraron y corrigieron **siete defectos reales**, se dejó una **ventana de disponibilidad de 30 días** y se agregó la opción de **desconectar correo y calendario desde la app**. **No queda ningún punto abierto** (sección 5).
**Detalle técnico:** `N8N_WORKFLOW.md` §75 y §76. **Cómo actúa hoy el asistente:** `docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md` §19. **Cómo repetirlo:** `docs/qa/BATERIA_CONVERSACIONAL.md` § «Arnés por el widget de Chatwoot».

## 1. Cómo se probó

| | |
|---|---|
| Arnés | `scripts/qa/widget-multi-business-suite.mjs` + `widget-multi-business-scenarios.mjs` |
| Visitante | Mensajes fijos o un visitante simulado (`gpt-4.1-mini`) que responde solo a lo que el asistente pregunta |
| Evidencia | Mensajes del asistente, etiquetas de Chatwoot, `qualification_requests` y `scheduled_appointments` |
| Costo | Cada turno lo paga el negocio con su propia clave del bot; se usó una **clave de QA dedicada**, cargada solo durante las corridas y retirada después |
| Turnos | **500 turnos reales** en toda la sesión (≈ 2–3 centavos cada uno: unos **10–15 USD**; confirmarlo en el panel de OpenAI) |
| Límites | `--confirm-cost` y `--max-turns` obligatorios; **un negocio a la vez** (en paralelo saturó los Chatwoot autoalojados) |

Negocios: **Coriesgos** (Test 3, citas, 21 + 3 escenarios), **VISIT360** (360world, reuniones, sin correo conectado), **Test 100** (citas, prueba gratuita), **Prodeseg Test** (reuniones) y **Test 4** (reuniones, Microsoft conectado).

## 2. Defectos reales encontrados y corregidos

| # | Defecto | Cómo se vio | Corrección |
|---|---|---|---|
| 1 | **Confirmaba una fecha que el cliente no eligió** | Tras «sí, revisemos los horarios» el modelo confirmaba el primer hueco de la lista; una persona terminó con dos citas. También en una reunión real de VISIT360 | `BOOKING_ANCHOR_GUARD`: la confirmación solo vale para lo que el cliente dijo o aceptó; si no, pregunta «¿Confirma…?» |
| 2 | **Confirmación falsa y luego «sin cupo»** | Dos personas pedían el mismo horario; la segunda leía «agendada» y después «Ese horario acaba de completarse» | `SLOT_FULL_GUARD`: solo recibe el aviso de «sin cupo» |
| 3 | **Cancelar en bucle** | «Quiero cancelar la cita número 1» repetía la lista | `CANCEL_NUMBER_LENIENT`: acepta «la 1», «cita número 1» |
| 4 | **Reuniones sin correo conectado no se guardaban** | El asistente decía «registrada» y `scheduled_appointments` seguía vacía. Desde el 26-oct | `MEETING_NO_EMAIL_BLOCK`: la fecha con hora es la segunda marca de la confirmación |
| 5 | **Un dato opcional bloqueaba la reserva** | Con solo el nombre, el asistente confirmaba y la reserva **no se guardaba**. Había dos candados de «al menos un contacto» | Se quitaron del motor y de `authorize_qualification_booking` (migración `20261028120000`) |
| 6 | **Solo se aceptaban los 6 primeros días abiertos** | «El jueves 12 de noviembre» se rechazaba con el día vacío. No era el modelo: era nuestra regla | Ventana de **30 días** en el motor y en `BOT_BUILD_REQUEST`; el resolutor entiende «12 de noviembre» y «jueves 12» |
| 7 | **Calendario roto → reunión perdida** | Test 4 (Microsoft con la suscripción vencida): `Create an event` daba 404, la ejecución se cortaba y no había fila aunque el cliente ya tenía «registrada correctamente» | La reunión se guarda igual; aviso honesto al cliente, nota privada al asesor y aviso fijo en la app (`N8N_WORKFLOW.md` §77) |

Extras: el rechazo largo de un dato («prefiero no dar mi número de teléfono») cuenta como rechazo; la reserva guarda el **correo del lead** aunque la confirmación no lo traiga; y `n8n_set_wait_seconds.mjs` tenía un defecto que le impedía llegar a `reuniones`.

## 3. Resultados verificados en vivo

| Escenario | Resultado |
|---|---|
| C02 Agenda tras un «sí» | ✅ 29/10 10:00, como pidió el cliente |
| C03 Solo el nombre, teléfono opcional | ✅ Cita guardada sin teléfono (antes: confirmada y no guardada) |
| C05/C06 Colisión de horario | ✅ La segunda persona solo recibe «sin cupo», elige otra hora y se agenda; sin citas dobles |
| C13–C21 (datos, identidad, cancelar, cambio de hora, fuera de horario, fecha pasada, segunda cita, pregunta durante la captura) | ✅ |
| **C22** Fecha libre a 15 días (12/11 10:00) | ✅ Se agenda (fuera de la lista corta) |
| **C23** Fecha a 36 días (3/12) | ✅ «Solo podemos agendar hasta el jueves 26 de noviembre»; agenda el 26/11 |
| **C24** Hora ocupada de un día lejano | ✅ Ofrece las horas cercanas y agenda las 10:30 del 12/11 (la guarda atrapó un primer intento con la fecha equivocada) |
| VISIT360 P01 (preguntas filtro + reserva, sin correo conectado) | ✅ Reunión guardada (`modo no_email`) con el correo del lead |
| Prodeseg Test S01 | ✅ Reunión guardada con correo |
| Test 100 T01 (prueba gratuita) | ✅ Flujo correcto; la prueba gratuita no guarda la reserva, por diseño |
| Test 4 R01–R07 | ✅ Conversación correcta (la reserva dependía del calendario, ver abajo) |
| **VISIT360 P07** Reunión a 15 días (12/11 10:00), sin correo conectado | ✅ Agendada y guardada con el correo del lead |
| **Test 4 R02 con el calendario de Microsoft roto (404)** | ✅ La reunión **se guardó** (`metadata.calendar_error`), el cliente recibió el aviso honesto, el asesor la nota privada y la app el registro del fallo |

## 4. Lo que no era un fallo (hallazgos negativos)

- **«Solo estas horas»:** la ventana de 6 días no la causaba el modelo; **cambiar de modelo no la habría resuelto**.
- **C03 al principio:** parecía un asistente terco; eran dos reglas nuestras de «al menos un contacto».
- **Escenarios con fechas a más de 7 días** daban «no disponible» correctos: el guion estaba mal, no el asistente.
- **Un 👍 sin respuesta:** los mensajes de solo emojis se ignoran a propósito (`emojis check` → «No Operation»).
- **Tablas de citas vacías en Test 100:** es una prueba gratuita.
- **Evidencia con citas viejas:** los Chatwoot de prueba reinician la numeración de conversaciones y la evidencia se busca por `conversation_id`.
- **Silencio en VISIT360 por la tarde:** el negocio estaba fuera de su horario de atención.

## 5. Lo que estaba abierto y se cerró

1. **Calendario del negocio roto → reserva perdida.** Cerrado: la reunión se guarda igual. Avisos: al cliente (honesto), al asesor (nota privada en Chatwoot, porque por correo no se puede) y al administrador (barra roja fija y alerta en `/integraciones`, hasta reconectar o desconectar). Probado con el calendario de Microsoft real de Test 4, que sigue vencido (su aviso en la app es verdadero y se queda hasta que reconecten).
2. **Reunión a 15 días en VISIT360 (P07).** Cerrado: se agenda y guarda el correo. Había fallado antes porque el negocio estaba fuera de su horario de atención.
3. **Desconectar correo y calendario desde la app** (pedido nuevo): `/integraciones` → Correo y Calendario. Borra las credenciales de Gmail/Google Calendar u Outlook/Teams y el negocio pasa a agendar en modo «sin correo». La clave de OpenAI **no** se puede quitar. Verificado por pruebas del repositorio y el paquete servido en producción; no se desconectó ningún negocio real.

**Límites que quedan:** el modelo puede contradecirse sobre una hora suelta (el resolutor de código lo corrige cuando el cliente nombra día y hora); la ventana de 30 días es una constante del motor; si cambian de modelo hay que correr la batería completa con el modelo nuevo antes.

## 6. Estado final

- Desplegado: `qualification-runtime-api` **v35**, `organization-integrations-api` v144, callbacks de Google v55 y Microsoft v10, migración `20261028120000`, `citas` (189 nodos) y `reuniones` (191), ambos activos con `errorWorkflow` e inventario versionado igual a lo vivo, y la app en el Worker `simplia-leads-saas` (comprobado que producción sirve el bloque nuevo y Faro).
- Pruebas del repositorio: 392+ unitarias, `verify:n8n` y `typecheck:functions` en verde.
- Limpieza: claves originales de los 5 negocios restauradas (ninguna con la clave de QA), Wait en producción, sin citas de prueba. **Pendiente de la persona responsable: revocar la clave OpenAI de QA y rotar los tokens que se pegaron en el chat.**

## 7. Evidencia

`docs/qa/evidencia_widget_multinegocio_2026-10-28/`: `antes/` (primeras pasadas, con los defectos) y `despues/` (tras cada corrección). Cada JSON trae, por escenario, la conversación completa, las etiquetas y las citas leídas de la base. Sin secretos (comprobado con búsqueda de claves y tokens).
