# Recordatorios de Pago

**SL-PMO-018 · v1.0 · 8 de septiembre de 2026 · actualizado 9 de septiembre de 2026**

Documento de investigación y decisión sobre recordar por chat un pago pendiente que el negocio ya originó. Complementa SL-PMO-016, que es su prerrequisito: sin el módulo de Cobros no hay nada que recordar ni forma de cobrarlo.

> ## ⏸️ Decisión del 9 de septiembre: TODO este documento pasa a Fase 2. No se construye nada de aquí en la v1.
>
> **La razón es una simplificación deliberada, no una limitación descubierta.** Para evitar toda la logística de plantillas aprobadas por Meta (envío a revisión, espera, gestión de rechazo, y más adelante automatizarlo por cada negocio — ver 4-bis), **SL-PMO-016 adoptó la regla de que ningún mensaje automático de cobro sale fuera de la ventana de 24 h de WhatsApp** (SL-PMO-016 §7.1, RN-13). Sin plantillas, no hace falta nada de lo que este documento diseña: ni el validador de contenido, ni el motor de recordatorios propio, ni la automatización por API.
>
> **Lo que sí queda vigente y sin cambios de SL-PMO-016, sin depender de este documento:** los dos recordatorios dentro de la conversación (1 h y 6 h) y el aviso de vencimiento, ambos condicionados a seguir dentro de la ventana de 24 h. Si el cliente se queda callado más de 24 h, **no recibe ningún aviso automático** hasta que él mismo vuelva a escribir. Es una consecuencia aceptada, no un descuido — está explicada en SL-PMO-016 §7.1.
>
> **Qué se conserva de este documento para cuando se retome:** la frontera regulatoria completa (§1, sigue siendo la referencia de qué se puede decir y qué no en cualquier mensaje de cobro, dentro o fuera de ventana), y el hallazgo de la sección 4-bis: **las plantillas no tienen que crearse a mano por cada negocio** — se pueden enviar por API a la cuenta de WhatsApp de cada cliente usando las mismas credenciales que ya entrega al conectar su canal, sin que el negocio toque el panel de Meta. Eso es lo que hace viable retomar esto más adelante sin convertirlo en trabajo manual por cliente.
>
> **Cuándo se retoma:** cuando SL-PMO-016 lleve tiempo en producción y se sepa si la pérdida de alcance de "nada fuera de 24 h" es un problema real y frecuente, o cuando un negocio lo pida explícitamente.

**Este documento empieza con la frontera regulatoria porque sin ella el resto es peligroso**, y esa parte es la que sigue vigente aunque el resto se posponga.

---

## 1. La frontera regulatoria, primero

### 1.1 Meta prohíbe la cobranza de deudas en WhatsApp

**[VERIFICADO — Política Comercial de Meta, texto literal]** Entre los bienes y servicios prohibidos figura:

> *"Payday loans, paycheck advances, peer-to-peer lending, debt collection, and bail bonds"*

Y añade una cláusula que cierra la vía habitual de argumentación:

> *"irrespective of the global or local licenses… your business may hold"*

Es decir: **tener licencia de casa de cobranza no habilita el canal.** La prohibición no aparece en las excepciones de la sección 5 de la política, y **no distingue entre el acreedor original y una agencia de cobranza contratada.**

### 1.2 Que otros lo hagan no lo vuelve permitido

Durante la investigación se identificaron operadores activos de cobranza por WhatsApp en la región, incluido Ecuador, que publican resultados de recuperación del 25 % al 40 %.

**Eso no cambia la política.** Significa que están operando contra los términos de la plataforma, y que **su riesgo es perder la cuenta de WhatsApp de un día para otro**. Para SimpliaLeads ese riesgo sería peor que para ellos: no perdería una cuenta, perdería la cuenta de cada cliente que hubiera activado la función, todas a la vez.

**Conclusión: el módulo no puede llamarse cobranza ni comportarse como cobranza.**

### 1.3 Qué sí es legítimo

**Recordatorios de pago de primera parte, categoría utility.** Los requisitos que lo mantienen del lado correcto:

| Requisito | Por qué |
|---|---|
| **El acreedor es el propio negocio** | No es cobranza de cartera de terceros |
| **La deuda la originó una relación comercial que el cliente conoce** | Un recordatorio informa; no descubre una deuda |
| **El cliente ya tuvo contacto con ese negocio** | Existe relación previa |
| **El tono es informativo, no de presión** | La diferencia entre recordar y cobrar |
| **La plantilla se clasifica como utility, no marketing** | Es una actualización transaccional |
| **Hay una vía inmediata para pagar** | El recordatorio resuelve, no solo reclama |

**[VERIFICADO]** Meta describe la categoría utility precisamente para *notificaciones de servicio, actualizaciones de transacción, estado de pedido, recordatorios de cita y **recordatorios de pago***, siempre relacionados con una acción del usuario que ya ocurrió.

**Y hay un beneficio económico que alinea lo correcto con lo barato:** en Ecuador una plantilla utility cuesta del orden de 0,018 euros frente a 0,117 de una de marketing. **La vía que cumple es 6,5 veces más económica.**

> ⚠️ Recordar el cambio de precios del 1 de octubre de 2026: Meta empieza a cobrar las plantillas utility **también dentro** de la ventana de 24 horas, que hasta ahora era gratuita. El costo sigue siendo bajo, pero deja de ser cero.

### 1.4 Ejemplos lado a lado

Esto es lo que hay que llevarse de esta sección.

| Permitido (recordatorio, utility) | Prohibido (cobranza) |
|---|---|
| "Hola Ana. Te recordamos que la cuota de tu plan vence el 12 de septiembre por USD 45,00. Puedes pagar aquí: [link]" | "Ana, tienes una deuda vencida de USD 45,00. Regulariza para evitar acciones de cobro." |
| "Tu póliza vence el 30 de septiembre. Para renovarla, el valor es USD 320,00: [link]" | "Última oportunidad antes de reportarte a la central de riesgo." |
| "Tu pedido SL-000123 quedó con un saldo de USD 15,00. Cuando quieras completarlo: [link]" | "No has pagado. Nos comunicaremos con tus referencias." |
| "¿Necesitas más tiempo o quieres hablar con alguien del equipo?" | "Si no pagas hoy, se aplicarán recargos e intereses de mora." |

**Las cuatro diferencias que separan las dos columnas:**

1. La izquierda **informa un hecho**; la derecha **ejerce presión**.
2. La izquierda **ofrece resolver**; la derecha **amenaza con consecuencias**.
3. La izquierda **nombra el compromiso original**; la derecha nombra la mora.
4. La izquierda **abre una salida humana**; la derecha cierra opciones.

**Estas cuatro reglas se codifican en el producto** (sección 4.3), no se dejan al criterio de quien redacta la plantilla.

### 1.5 Qué se le impide al negocio hacer

El módulo **no permite**, ni con configuración:

- Mencionar centrales de riesgo, acciones legales, embargos o recargos por mora.
- Contactar a terceros: referencias, familiares, empleador, garantes.
- Enviar más recordatorios de los que la configuración permite.
- Enviar fuera del horario permitido.
- Clasificar la plantilla como marketing.

**Un negocio que necesita hacer eso necesita una casa de cobranza, no SimpliaLeads.** Y conviene decírselo así en la venta.

---

## 2. La restricción legal, por país

### 2.1 Ecuador

**[VERIFICADO — Ley Orgánica de Defensa del Consumidor, Art. 49]** La gestión de cobranza está regulada de forma específica:

| Restricción | Valor |
|---|---|
| Horario permitido | **07:00 a 20:00** |
| Frecuencia | **Una vez al día, por canal** |
| Días | **No fines de semana ni feriados** |
| Destinatarios | **Solo deudor, codeudor o garante** |
| Sanción por incumplir | Hasta aproximadamente **USD 4.820** |

**La coincidencia arquitectónica es afortunada:** esto tiene exactamente la misma forma que dos mecanismos que ya existen en el producto: la función que evalúa si el horario de atención está abierto, y la compuerta de elegibilidad del motor de campañas. **No hay que inventar el mecanismo, hay que parametrizarlo.**

### 2.2 Diseño multi-país

Como en SL-PMO-016 §16, las reglas viven en una tabla por país y **nunca escritas en el código**:

```
resolveReminderRules(countryCode) → {
  allowedHoursStart, allowedHoursEnd,
  maxPerDayPerChannel,
  allowWeekends, allowHolidays,
  allowedRecipients,
  prohibitedTopics
}
```

Ecuador es la primera fila de esa tabla, no el caso por defecto disfrazado.

**Y un detalle que se olvida: los feriados varían por país y por año.** Hace falta un calendario de feriados por país, mantenido. Sin él, la regla de "no feriados" no se puede cumplir, y en Ecuador eso es una infracción sancionable.

---

## 3. Qué se reutiliza y qué hay que construir

### 3.1 Ya existe y sirve tal cual

| Pieza | Para qué |
|---|---|
| Módulo de Cobros de SL-PMO-016 | **Todo el cobro.** El recordatorio solo avisa; el pago es el mismo |
| Función de horario de atención abierto | Base de la compuerta horaria |
| Función de si el plan permite automatización | Compuerta de plan |
| Resolución del token de Chatwoot desde el almacén cifrado | Envío |
| Patrón de reclamo con índice único | Entrega como máximo una vez |
| Guarda de no retroactividad por marca de activación | Que encender no dispare a todo el histórico |
| Generador de flujos de n8n desde script | El flujo nuevo |
| Manejador de errores técnicos | Alertas |

### 3.2 La deuda que este documento cierra

**Hallazgo del propio repositorio:** el documento de especificación del módulo outbound **ya definió esto y nunca se construyó**.

En `docs/outbound/Documentacion_Modulo_Outbound_SimpliaLeads_v2.md`:

- Línea 132: tipo de campaña **"Recordatorio"**, con el ejemplo literal *"pago pendiente"*.
- Línea 204: variable `{{monto}}`, mapeada a `lead.amount` / `payment.amount`, con la anotación **"Obligatoria en recordatorios de pago"**.
- Línea 421: regla de activación por "tiempo desde evento comercial", listando *pago* entre los eventos.

**Ese `payment.amount` no existe en ninguna parte del código.** Se especificó una variable obligatoria sobre un dato que nunca tuvo dónde vivir.

**SL-PMO-016 es lo que finalmente le da un lugar.** Este documento cierra el círculo.

### 3.3 Por qué no se puede reutilizar el motor de campañas tal cual

Es la pregunta técnica central y la respuesta es no. Hay que **duplicar el patrón, no la función**.

| Dimensión | Campañas de seguimiento | Recordatorios de pago |
|---|---|---|
| **El reloj** | Último mensaje del cliente | **Fecha de vencimiento** |
| **Condición terminal** | El cliente respondió | **El cliente pagó** |
| **Elegibilidad** | Etapa del embudo en Chatwoot | Existencia de una obligación pendiente |
| **Ventana** | 24 h de recencia de mensajes | Días o meses antes y después del vencimiento |
| **Configuración** | **Una fila por organización**, con tres pasos fijos en restricciones | Varias obligaciones simultáneas por cliente |

Las dos primeras filas son las decisivas: **el reloj y la condición terminal son distintos**, y son justamente lo que la función de reclamo encapsula. Y la configuración actual es de una sola fila por organización con un esquema de tres pasos fijado en restricciones de base de datos, así que **un segundo tipo de campaña no puede coexistir en ella.**

Lo que sí se copia: la arquitectura (Postgres decide, n8n ejecuta), el modismo de reclamo con índice único, la guarda de no retroactividad, y los scripts de generación y verificación.

### 3.4 Advertencia de colisión de nombres

**Ya existe un motor de cobranza en el producto, apuntando en la dirección opuesta:** el que Simplia usa para reclamarse sus propias facturas a los negocios (recordatorios de facturación, dunning recurrente, suspensión por mora).

Su estructura de política es una **buena forma a copiar**: días de aviso preventivo antes del vencimiento, días de gestión después, umbral de vencido, umbral de suspensión, umbral de escalamiento, más interruptores de simulación y de apagado.

**Pero nada de eso está delimitado por cliente final del negocio**, y confundir los dos sistemas sería el mismo error de dirección del dinero que SL-PMO-016 §11.1 advierte. Nombres distintos, tablas distintas.

---

## 4. Diseño

### 4.1 De dónde sale la obligación

Tres orígenes posibles, en orden de menor a mayor esfuerzo — y con una decisión explícita sobre cuáles entran en el alcance de esta fase:

| Origen | Cómo entra | Esfuerzo | Alcance |
|---|---|---|---|
| **Un cobro de SL-PMO-016 que expiró** | Automático: una intención en `expired` con la conversación viva | **Ninguno.** Ya existe la fila | **v1 — el único origen que se construye ahora** |
| **Saldo pendiente de un pedido o servicio** | Automático desde el pedido | Bajo | Futuro, junto con SL-PMO-017 |
| **Carga manual o importación ("cartera vencida")** | El negocio sube una lista de deudores: cliente, monto, concepto, vencimiento | Medio: hace falta interfaz de importación | **DIFERIDO — decisión pendiente, revisar en unos meses. Ver 4.1-bis** |

**Alcance de esta fase: solo el primer origen.** Un cobro que expiró tiene una conversación reciente y un compromiso que la persona reconoció hace horas — es el caso menos parecido a cobranza de los tres, no requiere nada nuevo salvo el motor de envío, y ya representa valor real.

### 4.1-bis Por qué la carga de cartera vencida se pospone, no se cancela

**Es deliberadamente el más fácil de construir y el que más se deja para después.** Es "solo" un CSV. La razón para no tocarlo todavía no es de esfuerzo, es de riesgo.

Los otros dos orígenes son **uno a uno y reactivos**: hay una conversación real, reciente, donde la persona ya interactuó con el negocio. Una lista importada es **masiva y proactiva** — el bot le escribe a alguien que no inició nada, sobre una deuda de la que no hay rastro de conversación. Eso es, en la forma, indistinguible de lo que hace una agencia de cobranza, que es exactamente lo que la política de Meta prohíbe (§1.1). Con un envío uno a uno, un reporte de abuso afecta a un mensaje. Con un envío masivo desde una lista, afecta a cientos a la vez y a la misma plantilla, lo que es un patrón de suspensión mucho más fácil de gatillar.

**Se retoma cuando haya evidencia de dos cosas**: que el origen "cobro expirado" ya está funcionando y se entiende su tasa real de recuperación (sección 11), y que hay una necesidad de negocio concreta pidiéndolo — no una capacidad genérica que suena útil. Hasta entonces, queda fuera del alcance de construcción, aunque el análisis de por qué es riesgoso permanece en este documento para no repetir la investigación.

### 4.2 El calendario de recordatorios

Por defecto, y configurable:

| Momento | Tono | Contenido |
|---|---|---|
| **3 días antes del vencimiento** | Informativo | Recuerda el compromiso y el monto, con link |
| **El día del vencimiento** | Informativo | "Vence hoy", con link |
| **3 días después** | Informativo, con salida humana | Ofrece hablar con alguien |
| Después | **Nada automático** | Escala a decisión humana del negocio |

**Máximo tres recordatorios automáticos por obligación.** Pasado eso, la decisión es del negocio y **no la toma el software**, porque la línea entre recordar e insistir se cruza ahí y del otro lado está la sección 1.

### 4.3 El validador de contenido

Ésta es la pieza que hace que las reglas de 1.4 sean reales.

Antes de guardar una plantilla de recordatorio, un validador determinista (no un modelo) rechaza la que contenga temas prohibidos: referencias a centrales de riesgo, acciones legales, embargos, recargos por mora, o mención a terceros.

**Por qué determinista y no un modelo:** tiene que ser explicable y reproducible. Cuando se rechaza una plantilla, el negocio debe entender exactamente qué palabra sobra y por qué, y el resultado no puede variar entre ejecuciones.

**Y por qué en el guardado y no en el envío:** rechazar en el envío deja al negocio con una plantilla configurada que no funciona y sin saberlo. Rechazar al guardar lo obliga a corregirla cuando tiene el contexto en la cabeza.

### 4.4 Cómo se detiene

Un recordatorio se detiene, inmediatamente y sin excepción, cuando:

- El cliente **paga** (condición terminal).
- El cliente **pide no ser contactado** por ese asunto.
- El negocio **cancela la obligación**.
- Un humano **toma la conversación** (la casilla `agente`).
- Se alcanza el **máximo de recordatorios**.
- Se **desactiva el módulo** (más detalle en 4.5).

**El segundo caso merece énfasis: una petición de no contacto es absoluta.** No es una preferencia configurable, y hay que detectarla en lenguaje natural, no solo con una palabra clave exacta. Ignorarla es lo que convierte un recordatorio en acoso, con la sanción de 2.1 detrás.

### 4-bis Cómo se crearían las plantillas sin que cada negocio entre a Meta (hallazgo para cuando se retome)

**No tiene sentido para un SaaS que cada cliente cree sus propias plantillas a mano en el panel de WhatsApp Manager** — eso funciona para un negocio individual, no para una plataforma con muchos.

La alternativa real: WhatsApp expone una API para gestionar plantillas, no solo el panel visual.

```
POST https://graph.facebook.com/v20.0/{ID_DE_SU_WABA}/message_templates
Authorization: Bearer <token del negocio>
{ name, language, category, components: [...] }
```

**Y el producto ya captura, por cada negocio, exactamente lo que hace falta para llamar a ese endpoint en su nombre**: su token de acceso y el identificador de su cuenta de WhatsApp (WABA), capturados en el mismo momento en que conecta el canal por API. Con eso, SimpliaLeads podría enviar las plantillas aprobadas automáticamente al conectar WhatsApp, sin que el negocio vea ni toque nada de Meta.

**Lo que no cambia aunque se automatice:** la aprobación sigue siendo por cuenta de WhatsApp, una por una — eso es una regla de Meta, no una limitación de la plataforma. Lo que cambia es quién hace el envío. El resultado (aprobada, rechazada, en revisión) llega por un aviso de Meta (webhook `message_template_status_update`) que se puede escuchar y mostrar en el paso "Cobros" del onboarding.

**Dos cosas que había que verificar antes de prometer esto como automático, y que siguen sin comprobarse porque el punto entero de la decisión del 9 de septiembre es no necesitarlas todavía:**

1. Que el token que el negocio ya entrega tenga el permiso `whatsapp_business_management`, no solo el de enviar mensajes.
2. Que una cuenta de WhatsApp recién creada no tenga restricciones especiales al enviar sus primeras plantillas.

### 4.5 Activar y desactivar

Aplica todo SL-PMO-016 §14. Lo específico:

| Situación | Qué se hace |
|---|---|
| Al activar | **No retroactivo.** Solo obligaciones creadas o vencidas después de la activación |
| Al desactivar | **Se detienen todos los recordatorios.** Las obligaciones siguen existiendo y visibles |
| Obligación con recordatorio en vuelo | El programado no se envía |
| Baja de plan o suspensión | Se detienen los recordatorios; **los cobros vivos se honran** |

**Al desactivar sí se detiene todo de inmediato**, y aquí la asimetría con SL-PMO-016 es deliberada: en cobros un link ya emitido se honra porque es una promesa al cliente; **un recordatorio no enviado no es una promesa de nada**, y enviarlo tras desactivar el módulo sería justo lo que no se quiere.

---

## 5. Casos de uso

| # | Caso | Comportamiento |
|---|---|---|
| 1 | Paga tras el primer recordatorio | Se detiene todo. Se registra la atribución |
| 2 | No responde a ninguno | Tres recordatorios y para. Queda en la lista para decisión humana |
| 3 ★ | **Pide que no lo contacten** | **Se detiene de inmediato y para siempre.** Se registra |
| 4 | Responde con una pregunta | El bot responde normalmente. **El recordatorio no bloquea la conversación** |
| 5 | Pide más plazo | Se puede reprogramar el vencimiento si el negocio lo permite |
| 6 | Dice que ya pagó | Se le pide comprobante. Entra al flujo de SL-PMO-016 |
| 7 | Discute el monto | Traspaso a humano. **El bot no negocia deuda** |
| 8 ★ | **Fuera de la ventana de 24 h de WhatsApp** | Solo plantilla utility aprobada. Sin ella, no se envía |
| 9 ★ | El recordatorio caería en horario prohibido | **Se posterga**, no se cancela |
| 10 ★ | Caería en fin de semana o feriado | Se posterga al siguiente día hábil |
| 11 | Dos obligaciones del mismo cliente el mismo día | **Un solo mensaje** que las agrupa. Nunca dos |
| 12 | El canal no es WhatsApp | Sin restricción de ventana. Sí de horario |
| 13 | Un humano tomó la conversación | Se suspenden los recordatorios |
| 14 | El cliente ya no existe en Chatwoot | Se marca como no contactable y se cierra |
| 15 ★ | El negocio intenta guardar una plantilla amenazante | **Rechazada al guardar**, con el motivo exacto (4.3) |
| 16 | El negocio quiere un cuarto recordatorio | El tope lo impide. Se explica por qué |
| 17 | Pide contactar al garante | **Rechazado.** Solo el titular, aunque la ley del país permitiera más |
| 18 | La obligación se cancela a mitad del calendario | Se detienen los pendientes |
| 19 | Paga parcialmente | El recordatorio pasa al saldo restante, con el monto actualizado |
| 20 | Vuelve meses después por su cuenta | Conversación normal. La obligación aparece en el contexto |

**El caso 17 es más restrictivo que la ley ecuatoriana**, que permite contactar a codeudor y garante. Es una decisión de producto: contactar a terceros exige verificar la relación, exponerse a error, y sostener una conversación con alguien que no inició el contacto. **El riesgo no compensa el beneficio.**

---

## 6. Reglas de negocio

**RR-01 — Un recordatorio informa, nunca presiona.** Las cuatro diferencias de 1.4 se codifican en el validador.

**RR-02 — Máximo tres recordatorios automáticos por obligación.**

**RR-03 — Máximo uno por día y por canal.** Regla legal en Ecuador.

**RR-04 — Solo entre 07:00 y 20:00 del país del cliente, sin fines de semana ni feriados.** Se posterga, no se cancela.

**RR-05 — Solo al titular.** Nunca terceros, aunque la ley lo permita.

**RR-06 — Una petición de no contacto es absoluta e inmediata.**

**RR-07 — Pagar detiene todo.** Es la condición terminal.

**RR-08 — Toda plantilla pasa el validador al guardarse.**
*Por qué al guardar y no al enviar:* para que el negocio se entere cuando puede corregirlo.

**RR-09 — La plantilla se clasifica como utility.** Nunca marketing.

**RR-10 — Todo recordatorio lleva una vía inmediata de pago.** Un recordatorio sin link es solo un reclamo.

**RR-11 — Activar no es retroactivo.**

**RR-12 — Desactivar detiene todos los recordatorios de inmediato.** Asimetría deliberada con SL-PMO-016 (4.5).

**RR-13 — Nunca se mencionan centrales de riesgo, acciones legales, embargos ni recargos por mora.**

**RR-14 — El bot no negocia deuda.** Traspasa a un humano.

**RR-15 — Dos obligaciones del mismo cliente en el mismo día se agrupan en un solo mensaje.**

---

## 7. Base de datos

| Tabla | Contenido |
|---|---|
| `organization_reminder_settings` | Activo, calendario, topes, plantillas, país aplicable |
| `lead_payment_obligations` | La obligación: cliente, conversación, monto, moneda, concepto, vencimiento, estado, origen |
| `lead_reminder_schedule` | Un recordatorio programado: obligación, momento previsto, momento real, estado, motivo de postergación |
| `lead_reminder_events` | Auditoría de solo inserción: enviados, postergados, bloqueados, con el motivo |
| `lead_contact_preferences` | **Peticiones de no contacto.** Tabla propia, porque debe sobrevivir al borrado de la obligación |

**La última tabla es un control, no una comodidad.** Si la preferencia de no contacto viviera dentro de la obligación, cancelar y recrear la obligación resucitaría los recordatorios de alguien que pidió expresamente que no le escribieran. Es la misma lógica por la que la memoria antiabuso de la prueba gratuita sobrevive al borrado de un negocio.

**Función de reclamo:** `public.claim_due_payment_reminders(p_limit int)`, con el mismo patrón e idempotencia que SL-PMO-016 §11.4, y **con las compuertas horaria, de frecuencia, de feriados y de preferencia de contacto dentro de la propia función**.

**Que las compuertas vivan en SQL y no en n8n es deliberado:** son requisitos legales, y su cumplimiento tiene que ser demostrable leyendo una función, no reconstruible inspeccionando nodos de un lienzo.

---

## 8. Cambios en el dashboard

Aplica SL-PMO-016 §13. Lo adicional:

### 8.1 Dentro de la pestaña Cobros

Sección nueva **"Pendientes de pago"**, no una pestaña aparte: es la misma preocupación (dinero por entrar) vista desde el otro lado.

Columnas: cliente · monto · concepto · vencimiento · días de atraso · recordatorios enviados · próximo recordatorio · estado.

Acciones: pausar recordatorios · reprogramar vencimiento · cancelar obligación · **marcar como pagado a mano** · registrar no contactar.

### 8.2 La pantalla que evita una sanción

Un panel de **cumplimiento**: recordatorios postergados por horario, por feriado, por tope diario, y peticiones de no contacto registradas.

**Es la evidencia de que el negocio cumple.** Ante un reclamo, esa pantalla es la defensa; sin ella, la buena conducta no se puede demostrar.

### 8.3 Permisos

Igual que en Cobros (SL-PMO-016 §13.13): administradores gestionan, `operator` ve. **Configurar las plantillas y el calendario es solo de administradores**, porque una plantilla mal redactada es una infracción, no un error de estilo.

---

## 9. Riesgos

| # | Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|---|
| RR-R01 | **Meta suspende la cuenta por considerarlo cobranza** | Media | **Muy alto** | Validador determinista, categoría utility, tono informativo, topes. **El riesgo no se elimina: se reduce** |
| RR-R02 | Un negocio redacta una plantilla amenazante | **Alta** | Alto | Validador al guardar (4.3) |
| RR-R03 | Se envía en horario prohibido | Baja | Alto | Compuerta en SQL, no en el lienzo |
| RR-R04 | Se ignora una petición de no contacto | Baja | **Muy alto** | Tabla propia que sobrevive al borrado |
| RR-R05 | El calendario de feriados queda desactualizado | **Alta** | Medio | Mantenimiento explícito, con dueño asignado |
| RR-R06 | Se percibe como acoso aunque cumpla | Media | Medio | Tope de tres, salida humana desde el primer mensaje |
| RR-R07 | Se confunde con el motor de cobranza de Simplia | Media | Medio | Nombres y tablas distintos (3.4) |
| RR-R08 | El negocio espera cobranza real y se decepciona | **Alta** | Medio | **Decirlo en la venta** (1.5) |

**RR-R01 no se puede eliminar.** Meta interpreta su propia política, y un revisor podría clasificar un recordatorio legítimo como cobranza. Lo que se puede hacer es que cada mensaje sea defendible: **si hay que discutirlo con Meta, conviene tener razón.**

---

## 10. Limitaciones y lo no verificado

### 10.1 No verificado

| # | Qué | Impacto | Quién lo resuelve |
|---|---|---|---|
| 1 | **Si Meta aceptaría plantillas utility de recordatorio de pago en la práctica** | **Alto.** Es la viabilidad del módulo | Enviar 3 plantillas reales a revisión. **Barato y decisivo** |
| 2 | Si algún proveedor de la plataforma añade restricciones propias | Medio | Preguntar al proveedor |
| 3 | Fuente fiable de calendarios de feriados por país | Medio | Evaluar proveedores |
| 4 | Si la regla de una vez al día es por canal o total | Medio | Abogado ecuatoriano |
| 5 | Si un recordatorio preventivo, antes del vencimiento, cuenta como gestión de cobranza | Medio | Abogado ecuatoriano |

**El punto 1 es la prueba más rentable de los tres documentos.** Enviar tres plantillas a revisión de Meta cuesta días y responde si el módulo es viable.

**Los puntos 4 y 5 van en la misma consulta legal de SL-PMO-016 §19.1**, para no pagar dos veces.

### 10.2 Limitaciones conscientes

| Limitación | Por qué |
|---|---|
| **Máximo tres recordatorios** | Más cruza la línea de la sección 1 |
| **Solo al titular** | Terceros exigen verificar relación y exponen a error |
| **Sin escalamiento automático** | Después del tercero decide una persona |
| **Sin cálculo de mora ni recargos** | Mencionarlos es lo que convierte esto en cobranza |
| **Sin integración con centrales de riesgo** | Prohibido mencionarlas |
| **Sin cobro recurrente automático** | Requiere tokenización, sin resolver (SL-PMO-016 §17.4) |

### 10.3 Supuestos que conviene discutir

1. **Un recordatorio informativo recupera pagos de forma significativa.** Las cifras de recuperación disponibles son de operadores de **cobranza**, con presión y escalamiento. **Un recordatorio suave probablemente recupera menos, y no hay dato limpio de cuánto menos.** Conviene medirlo antes de prometerlo.
2. **Los negocios aceptarán las restricciones.** Un negocio que quiere presionar va a percibir el validador como un estorbo.
3. **Tres recordatorios es el punto correcto.** Es un juicio, no un dato.
4. **La mayoría de las obligaciones vendrá de cobros expirados.** Si en realidad se necesita importación masiva, el alcance crece.

---

## 11. Métricas de éxito

| Métrica | Qué diagnostica |
|---|---|
| **Tasa de recuperación** | El valor del módulo. Comparar contra un grupo de control |
| Recuperación por posición del recordatorio | Si tres es el número correcto |
| Tiempo desde recordatorio hasta pago | Qué momento funciona |
| Tasa de peticiones de no contacto | **Contra-métrica principal: si sube, molesta más de lo que recupera** |
| Recordatorios postergados por cumplimiento | Que las compuertas funcionan |
| Plantillas rechazadas por el validador | Si los negocios entienden la frontera |
| **Rechazos de plantilla por Meta** | **Viabilidad del módulo** |
| Traspasos a humano desde un recordatorio | Si el bot alcanza |

**Medir contra un grupo de control no es opcional.** Sin grupo de control, la tasa de recuperación mide "cuántos habrían pagado igual", no el efecto del recordatorio. Es el error metodológico que hace inservibles casi todas las cifras publicadas por proveedores en este espacio: los rangos van del 8 % al 40 % **para la misma métrica**, y esa dispersión es en sí el hallazgo.

---

## 12. Recomendación

**Nada de esto se construye en la v1.** Ver la decisión del 9 de septiembre al inicio del documento.

| Orden anterior | Qué decía | Estado ahora |
|---|---|---|
| ~~1~~ | ~~Enviar 3 plantillas utility a revisión de Meta~~ | **Ya no hace falta.** SL-PMO-016 no usa plantillas en v1 |
| ~~2-7~~ | ~~Construir el motor de recordatorios, validador, compuertas, panel~~ | **Fase 2 completa**, sin orden interno hasta que se retome |
| ~~8~~ | ~~Importación manual de obligaciones ("cartera vencida")~~ | Sigue siendo lo último de todo, si algún día se retoma |

**Lo único activo hoy es lo que ya vive en SL-PMO-016**: los recordatorios de 1 h y 6 h y el aviso de vencimiento, ambos limitados a la ventana de 24 h, sin ninguna plantilla. Ese trabajo se hace y se termina en SL-PMO-016, no aquí.

**Disparador para retomar este documento:** ver la sección de decisión al inicio.

---

## 13. Fuentes

**Meta**
- Política Comercial (bienes y servicios prohibidos): https://www.facebook.com/policies_center/commerce
- Categorías de plantilla y casos de uso: https://www.wati.io/en/blog/whatsapp-api-templates-guide/
- Ventana de 24 horas: https://www.ycloud.com/blog/whatsapp-24-hour-conversation-window-explained
- Cambios de precios 2026: https://mmdsmart.com/blog/whatsapp-business-pricing-changes-2026-how-to-prepare/

**Legal Ecuador**
- Ley Orgánica de Defensa del Consumidor: https://www.dpe.gob.ec/lotaip/pdfenero/JURIDICO/a2/a2_ley_org_defen_consum.pdf

**Operadores del mercado (contexto, no validación)**
- Colektia, chatbot de WhatsApp para cobranza: https://colektia.com/blog/chatbot-whatsapp-para-cobranza
- Plataformas de recuperación de cartera en Latinoamérica: https://colektia.com/blog/plataformas-digitales-recuperacion-cartera-america-latina
- Indicadores de cobranza: https://www.moonflow.ai/blog/indicadores-de-cobranza

**Metodología**
- Baymard Institute, sobre medición contra grupo de control: https://baymard.com/blog/ecommerce-checkout-usability-report-and-benchmark

**Interno**
- `docs/outbound/Documentacion_Modulo_Outbound_SimpliaLeads_v2.md` — la especificación previa que este documento cierra (3.2)
- `docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md` — el patrón de reclamo que se copia

---

## 14. Control del documento

| Control | Valor |
|---|---|
| Código y versión | SL-PMO-018 · v1.0 |
| Fecha | 8 de septiembre de 2026 · actualizado 9 de septiembre de 2026 |
| Estado | **Fase 2 — pospuesto en su totalidad.** SL-PMO-016 adoptó la regla de no enviar nada fuera de la ventana de 24 h, así que este módulo no hace falta para la v1 |
| Audiencia | Dirección, Producto, Tecnología, Operaciones, Legal, Comercial |
| Prerrequisito | SL-PMO-016, y evidencia de que la limitación de 24 h es un problema real en producción |
| Bloqueante para avanzar | Ninguno activo — nada de este documento está en el plan de construcción actual |
| Cambio de alcance respecto a lo pedido | **Sí, dos veces.** Primero se pidió "cobranza" y se entregó "recordatorios de pago" porque Meta prohíbe la cobranza en WhatsApp (§1). Después, el 9 de septiembre, se decidió no construir ni siquiera eso todavía, para evitar la logística de plantillas aprobadas |
| Próxima revisión | Cuando se decida retomarlo — ver la decisión al inicio del documento |
