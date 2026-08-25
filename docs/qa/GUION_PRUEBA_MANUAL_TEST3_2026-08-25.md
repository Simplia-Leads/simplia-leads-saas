# Guion de prueba manual — Test 3 Leads SaaS (2026-08-25)

**Objetivo:** verificar en una conversación real todo lo que se construyó hoy y que no
pudo pasar por la batería conversacional (`scripts/qa/run-bot-suite.mjs`, sin
credenciales `.env.qa` en esta sesión). Se prueba **solo** en `Test 3 Leads SaaS`
(`bre_project_id c17cce97-577d-42be-96b3-73717a37dd1b`, prompt/matcher v67) —
es el único negocio regenerado hoy.

Negocio real: aseguradora, objetivo `citas`, 1 sede ("Oficina Bogota", Bogotá D.C.,
Colombia), catálogo con 5 productos (Seguro de Vehículo Todo Riesgo, Plan de Salud
Prepagada, Seguro PYME Multiriesgo, Seguro Educativo, Asesoría Personalizada en
Seguros) y un árbol de preguntas filtro de 3 preguntas:

- **P1** (obligatoria): "¿Qué tipo de seguro necesita cotizar?" → Vehículo | Salud o vida | Criptomonedas (esta última **descalifica**)
- **P2** (solo si eligió Vehículo): "¿Qué coberturas quiere incluir en la póliza del vehículo?" → Pérdida total por hurto | Daños a terceros (RCE) | Solo el SOAT obligatorio (esta última **termina la rama sin pasar por P3**)
- **P3**: "¿Cuánto tiene pensado invertir al mes y para cuándo necesita la póliza?" (respuesta libre, captura el presupuesto)

## Cómo hacerlo

1. Escríbele al bot de Test 3 por **Telegram** (el canal configurado para este
   negocio), como si fueras un cliente nuevo.
2. Manda los mensajes del guion **uno por uno, en orden**, esperando la respuesta
   del bot entre cada uno. No hace falta que copies el texto literal si no calza
   perfecto con lo que el bot pregunta — sigue la intención de cada paso.
3. Cuando termines, dime que terminaste (no hace falta que me copies la
   conversación a mano): dime **tu usuario/nombre de Telegram** y **más o menos a
   qué hora empezaste**. Yo leo el resto directo de Chatwoot y de las tablas de
   auditoría (`lead_sql_classifications`, `lead_appointment_status_events`,
   `lead_qualifying_answers`) y te digo si algo no cuadra.

---

## Bloque 0 — Arranque

1. `Hola, buenas tardes`

*Qué se espera:* bienvenida normal. Todavía nada de esto debe marcar `interesado`.

## Bloque 1 — Interés ambiguo (NO debe contar como SQL)

2. `Me interesa`

*Qué se espera:* el bot responde de forma genérica (pidiendo más detalle). Esto es
justo el caso que el documento oficial marca como **NO SQL** — una frase de interés
sin compromiso real no debe activar `interesado`. Antes del 2026-08-25 este tipo de
frase podía colarse como SQL; hoy no debería.

## Bloque 2 — Pregunta de ubicación (NO debe contar como SQL — el problema original)

3. `¿En qué ciudad están ubicados?`

*Qué se espera:* el bot menciona Bogotá D.C.. Esto tampoco debe marcar `interesado`
— fue justamente el patrón que estaba inflando el conteo de SQL antes de la
reclasificación de ayer/hoy.

## Bloque 3 — Pedir cotización (dispara el árbol de preguntas filtro)

4. `Quiero cotizar un seguro para mi carro`
5. Responde la primera pregunta del bot eligiendo **vehículo**.
6. Cuando pregunte por coberturas, responde algo como: `Me interesa cubrir pérdida total por hurto`
7. Cuando pregunte cuánto piensas invertir, responde algo como: `Unos 40 dólares al mes, lo necesito para la próxima semana`

*Qué se espera:* al llegar al final del árbol **sin haber sido descalificado**, el
bot debe decir algo como "por lo que me comenta, el seguro de vehículo podría
encajar" y proponer coordinar una cita — esa es `PLANTILLA_LEAD_CALIFICADO`, nueva
de hoy. **Importante:** en este punto todavía NO debería aplicarse la etiqueta
`interesado` — el diseño es que se aplique recién cuando aceptes avanzar (paso
siguiente).

## Bloque 4 — Aceptar avanzar (AQUÍ sí debe aplicarse `interesado`)

8. `Sí, me gustaría agendar una cita para revisar los detalles`
9. Sigue las preguntas del bot para agendar (nombre, celular, correo, fecha y hora
   — usa un día hábil de la próxima semana en horario de oficina).
10. Confirma la cita cuando el bot te muestre el resumen para confirmar.

*Qué se espera:* la cita queda agendada. En este punto deben quedar registrados:
etiqueta `cita_agendada` + `interesado` en Chatwoot, un evento `scheduled` en la
auditoría de citas, y las 3 capturas del árbol (producto de interés = Seguro de
Vehículo Todo Riesgo, necesidad principal = lo que elegiste en el paso 6,
presupuesto = lo que dijiste en el paso 7) en la auditoría de preguntas filtro.

## Bloque 5 — Pregunta suelta después de agendar (red de seguridad de `interesado`)

11. `Antes de terminar, ¿ustedes cubren también motos?`

*Qué se espera:* el bot responde la duda. `interesado` debe seguir aplicado (no se
quita, la red de seguridad de hoy es aditiva, no debería haber ningún efecto
extraño aquí).

## Bloque 6 — Cancelar la cita

12. `En realidad no voy a poder asistir a la cita, quiero cancelarla`

*Qué se espera:* el bot confirma la cancelación. Debe quedar un evento `cancelled`
en la auditoría de citas.

## Bloque 7 — Segunda cotización, esta vez para descalificar

13. `Quisiera cotizar un seguro, esta vez para criptomonedas`

*Qué se espera:* el árbol vuelve a arrancar desde la primera pregunta (es un
agendamiento nuevo en la misma conversación). Al elegir la opción de
criptomonedas, el bot debe decir que no puede ayudar con eso (`PLANTILLA_NO_APLICA`)
— este turno **no** debe generar una nueva marca de `interesado`.

## Bloque 8 — Cierre

14. `Está bien, gracias, no necesito nada más por ahora`

---

## Opcional — atajo "Solo el SOAT" (si te queda tiempo)

Pide cotizar un seguro de vehículo otra vez, y en la pregunta de coberturas
responde `Solo el SOAT obligatorio`. Esta opción corta la rama ahí mismo, sin
pasar por la pregunta de presupuesto — debería llegar igual a
`PLANTILLA_LEAD_CALIFICADO` (fin de rama sin descalificar), solo que sin haber
respondido P3.

---

## Parte 2 — botón manual "Completada" / "No se presentó" (no es parte del chat)

Esto se prueba desde el dashboard, no conversando con el bot:

1. Entra a la app como el dueño de Test 3 (o como platform_admin, "Entrar como
   administrador" sobre Test 3 desde `/admin`).
2. Ve a **Seguimiento** → tabla "Citas Agendadas".
3. Busca cualquier lead con una cita agendada (puede ser de pruebas anteriores) y
   prueba los botones **"Completada"** y **"No se presentó"**.

*Qué se espera:* un toast de confirmación, y el botón no debería tirar error.
Avísame cuál lead usaste (nombre o ID) para que yo confirme en la tabla
`lead_appointment_status_events` que quedó el evento correcto, con tu usuario en
`created_by`.

---

## Qué voy a revisar yo al final

- Chatwoot: etiquetas exactas en cada punto de la conversación (`cw.messages`,
  historial de labels).
- `public.lead_sql_classifications`: que `interesado` NO se haya marcado en los
  bloques 1, 2 y 7, y SÍ en los bloques 4 y 5 (siendo el mismo evento de
  confirmación el que lo aplica, no uno nuevo en el 5).
- `public.lead_appointment_status_events`: `scheduled` tras el bloque 4,
  `cancelled` tras el bloque 6, y el evento manual de la Parte 2 con tu
  `created_by`.
- `public.lead_qualifying_answers`: las 3 filas del bloque 4 con los valores
  correctos.
- El texto real de `PLANTILLA_LEAD_CALIFICADO` y `PLANTILLA_NO_APLICA` que
  respondió el bot, para confirmar que suena natural y no genérico.
