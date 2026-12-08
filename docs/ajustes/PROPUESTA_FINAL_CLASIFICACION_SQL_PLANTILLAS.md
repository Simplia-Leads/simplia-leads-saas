# Clasificación final de leads como SQL (`interesado`)

**Versión:** 1.0  
**Fecha:** 2026-08-24  
**Estado:** SUPERADO como definición — ver [DEFINICION_OPERATIVA_SQL_v2.0.md](DEFINICION_OPERATIVA_SQL_v2.0.md)
(reemplaza a este documento desde el 2026-08-25). **Este documento se conserva como el registro técnico de
implementación** — qué se construyó, con qué alcance y qué quedó reducido — porque `DEFINICION_OPERATIVA_SQL_v2.0.md`
apunta aquí para esos detalles en vez de duplicarlos.  
**Alcance:** Bots con objetivo `citas` y `reuniones`

## Estado de implementación (actualizado 2026-08-25)

Implementado en `supabase/functions/_shared/bre-matcher.ts` (fuente de verdad,
testeada en `tests/features/breMatcher.test.mjs`) y espejado en
`buildMatcherCode()` dentro de `supabase/functions/onboarding-bre-api/index.ts`
(el código que realmente corre como nodo de n8n en cada negocio). Desplegado a
producción el 2026-08-24.

**Implementado tal cual:**
- Reclasificación completa de §6/§7/§8: `PLANTILLA_AGRADECIMIENTO_UTIL`,
  `PLANTILLA_CIUDADES`, `PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA` y
  `PLANTILLA_UBICACIONES_CON_CIUDAD` pasan a `solicita_informacion`.
- §7.2 condicionales `PLANTILLA_REFERENCIA_MATCH` y `PLANTILLA_VISITA_SIN_CITA`:
  implementadas con una compuerta determinista (`hasExplicitCommercialIntent`)
  que exige que el ÚLTIMO MENSAJE DEL USUARIO contenga una frase de intención
  comercial explícita (ej. "sí quiero agendar", "quiero ir") antes de contar
  como `interesado`; sin ese mensaje, caen a `solicita_informacion`. Es una
  aproximación por palabras clave (el nodo no llama IA, es determinista por
  diseño) — puede dar falsos negativos con frases de intención no listadas;
  ver `COMMERCIAL_INTENT_PHRASES` en `bre-matcher.ts` para ampliar la lista.
- El *fallback* de contenido ad-hoc (respuestas del modelo que no calzan con
  ninguna plantilla conocida, pero mencionan dirección + "agendar") recibió la
  MISMA compuerta, porque es el mismo caso ambiguo que `PLANTILLA_REFERENCIA_MATCH`
  sin pasar por un nombre de plantilla reconocible.
- §4 (qualification_gate cuando existen preguntas filtro): ya estaba
  estructuralmente garantizado sin cambios — `DESCALIFICA` siempre enruta a
  `PLANTILLA_NO_APLICA`, que nunca es `interesado` en ningún caso, con o sin
  árbol.

**Resuelto el 2026-08-25 (con acceso a la instancia de n8n, no disponible el día anterior):**
- §6, `PLANTILLA_CLIENTE_TIENE_DUDAS`: también deja aplicado `interesado`. No
  vive en el clasificador (sigue devolviendo únicamente `tiene_dudas` — una
  sola etapa por turno) sino en el nodo `label lead` de n8n, que ahora agrega
  `'interesado'` cuando `pipeline_stage === 'tiene_dudas'`. Ver `N8N_WORKFLOW.md §41`
  y `scripts/n8n_add_interesado_safety_net.mjs`.
- §7.1/§8.1, mecanismo de seguridad en `PLANTILLA_CONFIRMACION`/
  `PLANTILLA_CONFIRMACION_REUNION`: resuelto de la misma forma — los nodos
  `label "Cita Agendada"1`/`label "CITA AGENDADA"` (ninguno pasa por el
  matcher) ahora escriben `["cita_agendada", "interesado"]` en vez de un solo
  elemento. Verificado en vivo que ningún nodo de labels lee el estado actual
  antes de escribir (Chatwoot reemplaza el set completo), así que no hizo
  falta un mecanismo general de lectura-fusión — bastó con que la misma
  escritura incluyera las dos etiquetas.
- §9, `PLANTILLA_LEAD_CALIFICADO`: **implementada.** Catálogo (`buildAppointmentTemplates`/
  `buildMeetingTemplates`, `hasQualifyingTree`), instrucción en
  `buildQualifyingTreeBlock` (`_shared/qualifying-tree.ts` y
  `src/domain/bre/qualifyingTree.ts`, con el nuevo parámetro `objective`) y el
  `renderCase()` correspondiente en ambos prompts compilados — sin el
  `renderCase()` el modelo habría recibido la instrucción sin ver nunca el
  texto de la plantilla. Clasifica a `solicita_informacion` (no aplica
  `interesado` al enviarse, per diseño). **No verificado con la batería
  conversacional real** (`scripts/qa/run-bot-suite.mjs`) en esta sesión — es el
  cambio de mayor riesgo conversacional de los tres, a diferencia de los dos
  anteriores que son ediciones de contenido de nodo sin tocar el grafo de
  routing.
- §5/§8, auditoría (`sql_status`, `sql_reason`, `trigger_message_id`,
  `appointment_status`, versión de regla): **implementada, con un único punto
  de alcance reducido** (ver abajo), ver
  `supabase/migrations/20260825120000_lead_sql_audit_trail.sql`,
  `scripts/n8n_add_sql_audit_log.mjs`, `scripts/n8n_add_appointment_cancelled_log.mjs`
  y `scripts/n8n_add_sql_classification_message_id.mjs` (`N8N_WORKFLOW.md §42`).
  `trigger_message_id` **sí se resuelve**: se agregó `chatwoot_message_id` al
  nodo `Variables` (`body.conversation.messages[0].id`, mismo path de campo
  que ya usa `chatwoot-label-webhook/index.ts`). `sql_reason`/el resultado de
  cada filtro se reducen a la plantilla disparadora (`trigger_template`),
  porque el matcher no tiene acceso estructurado al resultado de cada
  pregunta del árbol — este sí queda como reducción de alcance real, no hay
  una forma barata de resolverlo sin integrar el matcher con el árbol en
  runtime. `appointment_status` cubre `not_started` (default)/`scheduled`/`cancelled`
  — `delete quote` (el nodo real de cancelación, verificado en vivo con el
  mismo nombre y query en citas y reuniones) también alimenta el log de
  auditoría desde el 2026-08-25. `proposed`/`pending_data` **también quedaron
  resueltos el mismo día**: `appointment progress gate` + `log appointment
  progress` (`N8N_WORKFLOW.md §43`, `scripts/n8n_add_appointment_progress_log.mjs`),
  reusando el punto de enganche de `sql classification gate` — IF sobre 12
  nombres de plantilla combinando citas y reuniones. `completed`/`no_show`
  **no tienen forma automática** (necesitarían saber si el cliente
  efectivamente llegó, algo que no existe en el producto) y se resolvieron
  como **botón manual del asesor**: migración
  `20260825140000_appointment_status_full_states.sql` (CHECK con los 7
  estados + columna `created_by`), acción `record_appointment_status_event`
  en `onboarding-bre-api`, y dos botones ("Completada"/"No se presentó") en
  la tabla "Citas Agendadas" de Seguimiento (`FollowupQueueTable.tsx` +
  `useAppointmentStatusEvent`).

**Resuelto el 2026-08-25 (continuación — eventos granulares y consumo):**
- §11, eventos granulares por pregunta: **resuelto a alcance reducido**, no
  al alcance ideal. El árbol completo vive en el razonamiento del modelo —
  nada en n8n rastrea qué nodo P1..Pn está activo turno a turno — y exponer
  el catálogo de opciones de cada pregunta exigiría tocar `Resolve Business`
  (el nodo más crítico del sistema, corre en cada mensaje de cada negocio),
  sin poder verificarlo con la batería conversacional real. Se implementó en
  cambio el registro de las 4 variables "wired" ya existentes
  (`producto_interes`/`necesidad_principal`/`volumen_o_frecuencia`/`rango_inversion`)
  como filas de auditoría reales (`public.lead_qualifying_answers`, migración
  `20260825160000`, `N8N_WORKFLOW.md §44`, `scripts/n8n_add_qualifying_answers_log.mjs`)
  — fan-out desde el mismo punto que ya alimenta `save data1`, sin tocar
  `Resolve Business`. Hereda la misma limitación que ya tiene `producto_interes`:
  solo se registra si el lead llega a confirmar.
- Consumo de la auditoría: **resuelto, alcance acotado a Calidad.** Panel de
  solo lectura en `ScoringHistoryDialog` (`LeadAuditTrailPanel.tsx`,
  `useLeadAuditTrail`, `LeadAuditTrailClient.ts`) mostrando las tres tablas de
  auditoría del lead abierto — se oculta si no hay filas (leads previos a esta
  migración). Deliberadamente NO en Conversaciones/Seguimiento por ahora.
- **Regeneración de negocios existentes**: decisión explícita de NO
  regenerar negocios reales en producción hoy (cambiaría lo que el bot le
  dice a clientes reales sin poder verificarlo con la batería conversacional).
  Se regeneró únicamente `Test 3 Leads SaaS` (`bre_project_id`
  `c17cce97-577d-42be-96b3-73717a37dd1b`, negocio de prueba real del propio
  equipo, prompt/matcher v67 publicados 2026-08-25) vía
  `scripts/regenerate_bot_version.mjs`. Todo negocio real sigue con su
  versión anterior hasta que regenere manualmente desde "Generar" en
  Ajustes → Bot. La red de seguridad de `interesado` (§6/§7.1/§8.1) y toda la
  auditoría (§5/§8/§11) NO tienen este problema — viven directamente en el
  workflow de n8n, compartido por todos los negocios, y ya aplican de
  inmediato sin necesidad de regenerar nada.

**Sigue pendiente:**
- Verificación con la batería conversacional real (`scripts/qa/run-bot-suite.mjs`)
  de `PLANTILLA_LEAD_CALIFICADO` y del árbol condicional — sigue bloqueado
  por falta de credenciales `.env.qa` en esta sesión.

---

## 1. Objetivo

Definir en qué momento una conversación debe recibir la etiqueta `interesado`, entendida como un **SQL (Sales Qualified Lead)**, sin inflar el indicador con personas que únicamente solicitan información, consultan ubicaciones o navegan por el flujo.

La clasificación debe funcionar para dos configuraciones distintas:

1. Negocios que tienen preguntas filtro.
2. Negocios que no tienen preguntas filtro.

Las preguntas filtro mejoran la calidad de la calificación, pero **no son obligatorias** para que un lead pueda convertirse en SQL.

---

## 2. Definición operativa de SQL

Un lead se clasifica como SQL cuando demuestra una **intención comercial explícita de avanzar** y, únicamente cuando el negocio ha configurado preguntas filtro, supera la calificación correspondiente.

```text
SQL = intención comercial explícita
      + filtros aprobados, únicamente si existen
```

No es suficiente que una persona:

- Inicie una conversación.
- Solicite información general.
- Pregunte por una sede, ciudad, producto o servicio.
- Reciba una respuesta útil del bot.
- Comparta datos personales al inicio.
- Navegue por las ubicaciones disponibles.

Debe existir una acción o respuesta que demuestre voluntad de avanzar hacia una cita, reunión o contacto comercial.

---

## 3. Reglas según la configuración del negocio

### 3.1. Negocios con preguntas filtro

El lead pasa a `interesado` cuando se cumplen ambas condiciones:

1. El árbol de preguntas termina en `CALIFICA`.
2. El lead acepta avanzar comercialmente, solicita agendar o empieza el proceso de agenda.

```text
SI existen_preguntas_filtro
Y resultado_filtros = CALIFICA
Y intencion_comercial = true
ENTONCES interesado = true
```

Si el árbol termina en `DESCALIFICA`, no se aplica la etiqueta, aunque la persona haya mostrado interés inicialmente.

```text
SI resultado_filtros = DESCALIFICA
ENTONCES interesado = false
```

### 3.2. Negocios sin preguntas filtro

El lead pasa a `interesado` cuando demuestra una intención comercial explícita.

```text
SI no_existen_preguntas_filtro
Y intencion_comercial = true
ENTONCES interesado = true
```

En esta configuración, el negocio ha decidido que no necesita condiciones adicionales de calificación. Por tanto, la aceptación de una cita, reunión o conversación con un asesor constituye el criterio suficiente.

---

## 4. Qué cuenta como intención comercial explícita

Se considera intención comercial cuando el usuario realiza al menos una de estas acciones:

- Solicita agendar una cita o reunión.
- Acepta avanzar con el agendamiento.
- Pide revisar fechas u horarios disponibles.
- Selecciona una sede con intención de visitarla.
- Comparte una fecha u hora para agendar.
- Continúa entregando datos necesarios para confirmar la agenda.
- Pide conversar con un asesor comercial.
- Confirma que desea avanzar con el producto o servicio.

La intención debe provenir del mensaje o acción del usuario. **No debe inferirse únicamente porque el bot envió una plantilla con una invitación a agendar.**

---

## 5. Regla de implementación recomendada

La etiqueta no debería depender únicamente del nombre de la plantilla enviada. La plantilla puede utilizarse como señal del punto del flujo, pero debe combinarse con el estado de calificación y con la acción previa del usuario.

```text
qualification_gate =
  no_existen_preguntas_filtro
  OR resultado_filtros = CALIFICA

sql_event =
  qualification_gate
  AND usuario_demostro_intencion_comercial

SI sql_event = true
ENTONCES agregar etiqueta "interesado"
```

La etiqueta debe aplicarse una sola vez y mantenerse como un atributo histórico. Una cancelación posterior no elimina el hecho de que el contacto llegó a convertirse en SQL.

---

## 6. Clasificación de las plantillas universales

| Plantilla | ¿Puede activar `interesado`? | Regla |
|---|---:|---|
| `PLANTILLA_CLIENTE_INTERESADO` | Condicional | Sí, si responde a una manifestación explícita de interés y se cumple `qualification_gate`. En negocios con filtros todavía pendientes, no debe marcar por sí sola. |
| `PLANTILLA_CLIENTE_TIENE_DUDAS` | Condicional | Sí, cuando el usuario pide conversar con un asesor y se cumple `qualification_gate`. |
| `PLANTILLA_NO_INTERES` | No | Expresa falta de interés. |
| `PLANTILLA_NO_APLICA` | No | La conversación está fuera de alcance o descalificada. |
| `PLANTILLA_AGRADECIMIENTO_UTIL` | No | Solo cierra una interacción informativa. |
| `PLANTILLA_AGRADECIMIENTO_LIMITADO` | No | No demuestra avance comercial. |
| `PLANTILLA_LOPDP` | No | Es únicamente un aviso legal. |
| `PLANTILLA_LENGUAJE_OFENSIVO_CIERRE` | No | Cierre de conversación. |
| `PLANTILLA_EQUIVOCACION_CHAT` | No | Conversación iniciada por error. |
| `PLANTILLA_NO_AYUDA` | No | No existe avance comercial. |

---

## 7. Plantillas de citas

### 7.1. Plantillas que pueden activar `interesado`

Estas plantillas representan un avance real hacia la cita. Pueden activar la etiqueta siempre que se cumpla `qualification_gate` y que hayan sido provocadas por una acción comercial del usuario.

| Plantilla | Motivo |
|---|---|
| `PLANTILLA_INTERES_CON_AGENCIA` | El usuario ya mostró interés y tiene una sede definida. |
| `PLANTILLA_DATOS_CITA` | El usuario aceptó iniciar el proceso de agenda. |
| `PLANTILLA_DATOS_INCOMPLETOS` | El usuario ya está proporcionando información para agendar. |
| `PLANTILLA_FECHA_PASADA` | El usuario intentó seleccionar una fecha. |
| `PLANTILLA_NO_AGENDAR_HOY` | El usuario intentó agendar para el mismo día. |
| `PLANTILLA_DIA_NO_HABIL` | El usuario intentó seleccionar un día concreto. |
| `PLANTILLA_HORA_INTERVALO` | El usuario intentó seleccionar una hora. |
| `PLANTILLA_HORA_FUERA_DE_ATENCION` | Existe un intento explícito de agendamiento. |
| `PLANTILLA_HORA_OCUPADA` | Existe un intento explícito de agendamiento. |
| `PLANTILLA_CONFIRMACION` | La cita fue agendada; debe garantizar que el contacto esté etiquetado. |

`PLANTILLA_CONFIRMACION` funciona además como mecanismo de seguridad: si por cualquier motivo la etiqueta no se aplicó antes, debe aplicarse al confirmar la cita.

### 7.2. Plantillas condicionales

| Plantilla | Regla |
|---|---|
| `PLANTILLA_INTERES_CON_CIUDAD` | Marca únicamente cuando la ciudad fue compartida después de que el usuario aceptó avanzar. No marca si la persona solo preguntó por cobertura. |
| `PLANTILLA_REFERENCIA_MATCH` | Marca únicamente cuando la referencia fue compartida como parte del agendamiento. Consultar cuál sede queda cerca no es suficiente. |
| `PLANTILLA_VISITA_SIN_CITA` | Marca si el usuario expresa intención real de visitar. No marca si solo pregunta si se puede acudir sin cita. |

### 7.3. Plantillas que no deben activar `interesado`

- `PLANTILLA_BIENVENIDA`
- `PLANTILLA_BIENVENIDA_FALTAN_DATOS`
- `PLANTILLA_BIENVENIDA_CON_DATOS`
- `PLANTILLA_BIENVENIDA_SIN_DATOS`
- `PLANTILLA_CIUDADES`
- `PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA`
- `PLANTILLA_UBICACION_DESCONOCIDA`
- `PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA`
- `PLANTILLA_CIUDAD_SIN_AGENCIA`
- `PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE`
- `PLANTILLA_UBICACIONES_SIN_CIUDAD`
- `PLANTILLA_UBICACIONES_CON_CIUDAD`
- `PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD`
- `PLANTILLA_MIS_CITAS`
- `PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR`
- `PLANTILLA_SIN_CITAS`
- `PLANTILLA_NUMERO_OBLIGATORIO`
- `PLANTILLA_CANCELACION_CITA_ABORTADA`
- `PLANTILLA_CITA_CANCELADA`

Las plantillas de consulta, cancelación o gestión de citas existentes no deben crear un SQL nuevo. Si el contacto ya tenía la etiqueta, debe conservarla.

---

## 8. Plantillas de reuniones

### 8.1. Plantillas que pueden activar `interesado`

Estas plantillas pueden activar la etiqueta cuando se cumple `qualification_gate` y existe una acción comercial previa del usuario.

| Plantilla | Motivo |
|---|---|
| `PLANTILLA_PEDIR_UBICACION_REUNION` | El usuario ya está avanzando hacia la coordinación de la reunión. |
| `PLANTILLA_MOSTRAR_HORARIOS` | El usuario aceptó revisar disponibilidad. |
| `PLANTILLA_DATOS_REUNION` | El usuario inició el proceso de agenda. |
| `PLANTILLA_DATOS_REUNION_INCOMPLETOS` | El usuario está proporcionando datos para confirmar. |
| `PLANTILLA_FECHA_PASADA` | El usuario intentó seleccionar una fecha. |
| `PLANTILLA_NO_AGENDAR_HOY` | El usuario intentó agendar para el mismo día. |
| `PLANTILLA_DIA_NO_HABIL` | El usuario intentó seleccionar un día concreto. |
| `PLANTILLA_HORA_NO_EN_PUNTO` | El usuario intentó seleccionar una hora. |
| `PLANTILLA_HORA_FUERA_DE_ATENCION` | Existe un intento explícito de agendamiento. |
| `PLANTILLA_HORA_OCUPADA` | Existe un intento explícito de agendamiento. |
| `PLANTILLA_CONFIRMACION_REUNION` | La reunión fue agendada; debe garantizar que el contacto esté etiquetado. |

`PLANTILLA_CONFIRMACION_REUNION` también funciona como mecanismo de seguridad para aplicar la etiqueta si no se registró en un paso anterior.

### 8.2. Plantillas que no deben activar `interesado`

- `PLANTILLA_BIENVENIDA`
- `PLANTILLA_BIENVENIDA_FALTAN_DATOS`
- `PLANTILLA_BIENVENIDA_CON_DATOS`
- `PLANTILLA_BIENVENIDA_SIN_DATOS`
- `PLANTILLA_CONSULTA_UNA_REUNION`
- `PLANTILLA_CONSULTA_VARIAS_REUNIONES`
- `PLANTILLA_CONSULTA_SIN_REUNIONES`
- `PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR`
- `PLANTILLA_NUMERO_OBLIGATORIO`
- `PLANTILLA_CANCELACION_ABORTADA`

Las plantillas para consultar o cancelar reuniones existentes no crean un SQL nuevo, pero tampoco eliminan una clasificación previa.

---

## 9. Plantilla adicional recomendada

Cuando exista un árbol de preguntas filtro, se recomienda añadir una plantilla específica para separar claramente la calificación del agendamiento.

### `PLANTILLA_LEAD_CALIFICADO`

```text
Perfecto, [nombre]. Por lo que me comenta, veo que [producto/servicio] podría encajar con lo que necesita.

El siguiente paso sería coordinar una [cita/reunión] con nuestro equipo para revisar su caso y explicarle cómo podemos ayudarle.

¿Desea que revisemos los horarios disponibles?
```

Esta plantilla no debe aplicar la etiqueta en el momento de enviarse. La etiqueta se activa cuando el usuario responde afirmativamente o solicita avanzar.

---

## 10. Casos de prueba obligatorios

| Caso | Preguntas filtro | Comportamiento esperado |
|---|---:|---|
| Pregunta precios y se retira | No | No marcar. |
| Consulta sedes disponibles | No | No marcar. |
| Pregunta por una sede cercana | No | No marcar, salvo que confirme intención de visitarla. |
| Dice “sí, quiero agendar” | No | Marcar. |
| Selecciona fecha y hora | No | Marcar. |
| Pide hablar con un asesor | No | Marcar. |
| Muestra interés, pero todavía no completa filtros | Sí | No marcar todavía. |
| Completa filtros con resultado `CALIFICA`, pero no acepta avanzar | Sí | No marcar todavía. |
| Obtiene `CALIFICA` y acepta revisar horarios | Sí | Marcar. |
| Obtiene `DESCALIFICA`, aunque diga que está interesado | Sí | No marcar. |
| Agenda exitosamente | Cualquiera | Garantizar que esté marcado. |
| Cancela una cita o reunión después de agendar | Cualquiera | Conservar la etiqueta histórica. |
| Consulta una cita o reunión ya existente | Cualquiera | No crear una etiqueta nueva. |

---

## 11. Métricas resultantes

La implementación debe permitir diferenciar al menos estos eventos:

| Evento | Significado |
|---|---|
| `lead_created` | Se inició o registró una conversación. |
| `qualification_started` | Comenzó el árbol de preguntas filtro. |
| `qualification_passed` | El lead terminó en `CALIFICA`. |
| `qualification_failed` | El lead terminó en `DESCALIFICA`. |
| `sql_created` | Demostró intención explícita y superó la compuerta aplicable. |
| `appointment_started` | Comenzó a entregar información de agenda. |
| `appointment_booked` | La cita o reunión fue confirmada. |
| `appointment_cancelled` | La cita o reunión fue cancelada. |

Esto permite medir por separado:

- Lead → SQL.
- SQL → intento de agenda.
- SQL → cita o reunión confirmada.
- Cita confirmada → asistencia.
- SQL → venta.

---

## 12. Criterio final aprobado

La clasificación definitiva es:

```text
CON preguntas filtro:
SQL = CALIFICA + intención comercial explícita

SIN preguntas filtro:
SQL = intención comercial explícita
```

Las plantillas de bienvenida, información, ubicación, consulta y cierre no convierten por sí solas al lead en SQL. Las plantillas relacionadas con el inicio o continuación efectiva del agendamiento sí pueden hacerlo, siempre que reflejen una acción previa del usuario y se respete la compuerta de calificación cuando exista.

