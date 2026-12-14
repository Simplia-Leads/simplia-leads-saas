# SIMPLIALEADS — Definición operativa de SQL

Qué se cobra como SQL calificado y cuándo el asistente marca a un lead como «interesado»

| **Versión** | 2.1 |
|----|----|
| **Fecha** | 8 de diciembre de 2026 |
| **Estado** | Vigente. La v1.0 (24 de agosto de 2026) cobraba la primera vez que una conversación recibía «interesado»; esa regla se conserva solo para las filas anteriores al corte |
| **Aplicación** | Cobro, evidencia de facturación, agentes, plantillas, dashboard y reportería de SimpliaLeads |

## Control del documento

| Versión | Fecha | Cambio |
|----|----|----|
| 1.0 | 2026-08-24 | Definición oficial: SQL = lead con intención comercial clara («interesado»), y ese mismo evento se cobraba. |
| 2.0 | 2026-12-08 | Decisión del dueño: **el SQL cobrable es la cita o reunión agendada por el asistente**. «Interesado» sigue siendo la etiqueta de intención comercial (tarjeta «Leads calificados» del dashboard), pero ya no cobra. Se quita «Marcar SQL». |
| 2.1 | 2026-12-08 | Una sola etiqueta por conversación (`docs/operacion/BANDEJAS_Y_APROBACIONES.md`): pedir una persona da `tiene_dudas` y la derivación que decide el árbol da `gestion_humana`; ninguna de las dos suma «interesado». |

| **SQL calificado (lo que se cobra).** Cada cita o reunión que el asistente de IA deja agendada. Se cobra la calificación efectiva hecha por la IA: llevó al lead hasta reservar. |
|----|

## 0. SQL calificado: qué se cobra

**Cuenta como SQL** cada fila de `public.scheduled_appointments` creada por el asistente (n8n es lo único que inserta ahí; en prueba gratuita no hay fila, `TRIAL_PERSIST_GATE`, y por eso tampoco cobro).

| Caso | ¿Cuenta? | Por qué |
|----|----|----|
| El asistente agenda una cita o reunión | **Sí** | Es la calificación efectiva hecha por la IA. |
| La misma conversación agenda otra cita después de que pasó la fecha de la anterior (días o meses después) | **Sí, otra vez** | Cada cita cuenta. |
| El lead cambia la hora, o cancela y vuelve a agendar **antes** de la fecha de la cita anterior | **No** (`rescheduled`) | Reagendar no cobra otra vez (decisión del dueño, 2026-12-08). |
| El lead cancela después de agendar | **Sí, ya contó** | La calificación ocurrió; la cita cancelada no devuelve el SQL. |
| «interesado», «tiene_dudas», «gestion_humana» | No | Son etapas de la conversación, no una reserva. |
| Una persona registra la cita (`cita_agendada_humano`) o la venta (`venta_exitosa`, `venta_perdida`) | No | No es calificación de la IA. |
| Venta manual o lead importado | No | No pasó por el asistente. |

**El corte.** `billing_settings.sql_rule.effective_at` (el momento del despliegue, igual para todos los negocios). Antes del corte rige la v1.0: las 206 filas `legacy_label` de `billing_qualified_leads` se conservan como evidencia y no se tocan.

**Sin doble cobro en el período del corte.** La primera cita posterior al corte de una conversación que ya se cobró como «interesado» en ese mismo período queda `already_counted` (no cobra). Una segunda cita posterior sí cobra.

**Cómo se mide** (`public.run_qualified_leads_metering()`, cron `billing-qualified-leads-metering` cada 15 min, migración `20261208110000`):

1. Termina de medir la regla anterior solo para eventos de etiqueta anteriores al corte.
2. Recorre cada cita del asistente posterior al corte que todavía no tiene decisión, en el orden en que se agendó.
3. Si existe una reserva anterior de la misma conversación cuya fecha todavía no llegaba cuando se hizo esta → `rescheduled`.
4. Si la conversación ya se cobró como «interesado» en el período abierto (una sola vez) → `already_counted`.
5. Si no → una fila `bot_booking` en `billing_qualified_leads` con `appointment_id` y una copia de la cita en `evidence`.

Cada cita se decide **una sola vez** y la decisión queda en `public.billing_appointment_decisions`: una cita que no cobró no cobra al cambiar de período. Esa tabla y `billing_qualified_leads` son evidencia de cobro y nunca se purgan por antigüedad.

**Evidencia para el negocio** (Ajustes → Facturación → «Detalle de SQLs calificados», `public.qualified_leads_evidence`, solo propietario, administrador y Simplia): por cada SQL, el lead, la cita (fecha, hora, producto, sede), el mensaje del asistente más cercano al momento de la reserva y el historial de etiquetas hasta ese momento. Las citas que no cobraron aparecen con su motivo. Las filas anteriores al corte dicen «Contado con la regla anterior».

**Se quitó «Marcar SQL»** (regla alternativa de `qualification_billing_cutovers`, nunca activada en producción): las funciones `record_human_qualification` y `record_qualification_billing_event`, el botón de Seguimiento y las acciones `human_eligibility`/`mark_human_sql` de `qualification-runtime-api`. `qualification_billing_events` (77 eventos que nunca cobraron) queda congelada, sin escritores.

**Los T&C no cambian:** delegan el cálculo del SQL a las reglas del plan y del dashboard (§13), y esta es esa regla.

---

# Lead calificado por intención: la etiqueta «interesado»

Lo que sigue es la regla con la que el asistente marca «interesado». Ya **no cobra**, pero sigue siendo la etapa de intención comercial del embudo y la tarjeta «Leads calificados» del dashboard (cuenta los leads que pasaron por esa etiqueta).

| **Definición central.** Un lead «interesado» es un lead cuya necesidad puede ser atendida, que cumple los filtros obligatorios aplicables, no presenta una condición de descalificación y ha expresado una intención comercial clara mediante la solicitud o aceptación de un siguiente paso con ventas. |
|----|

## 1. Propósito

Este estándar define cuándo SimpliaLeads debe marcar una conversación como «interesado». Su objetivo es priorizar oportunidades accionables para el equipo comercial sin inflar la métrica con personas que únicamente están solicitando información.

La clasificación «interesado» no significa que el lead ya compró ni que la venta está asegurada. Significa que existe suficiente evidencia para que ventas lo atienda con prioridad.

## 2. Regla de clasificación

Un lead se clasifica como «interesado» únicamente cuando se cumplen todas las condiciones aplicables:

1. **Necesidad resoluble.** La necesidad, interés o caso del lead puede ser atendido por la oferta configurada para el cliente.
2. **Filtros aprobados.** El lead cumple las preguntas o criterios obligatorios definidos durante el onboarding, si esos filtros existen.
3. **Sin descalificación.** No aparece una condición excluyente definida por el negocio, como zona no atendida, producto no disponible o perfil expresamente fuera del alcance.
4. **Intención y siguiente paso.** El lead solicita o acepta avanzar con una cita, reunión, visita, llamada, cotización formal u otro contacto comercial equivalente. Si lo que pide es hablar con una persona del equipo, la etiqueta es «tiene_dudas» (§3).

| **Regla sin filtros.** Cuando el flujo no tenga preguntas filtro, estas no deben inventarse ni convertirse en un requisito. En ese caso, «interesado» exige una necesidad resoluble, ausencia de descalificación y una acción explícita para avanzar con ventas. |
|----|

## 3. Evidencias que sí activan «interesado»

| **Señal del usuario** | **Interpretación operativa** | **Resultado** |
|----|----|----|
| Solicita o acepta una cita, reunión, visita o llamada | Acepta un siguiente paso comercial accionable | interesado |
| Pide hablar con un asesor o ser contactado | Solicita intervención directa de ventas: el lead pasa a «Leads por atender» | tiene_dudas (reemplaza a «interesado», una sola etiqueta) |
| Confirma que desea comprar, contratar, reservar o inscribirse y avanzar | Existe intención comercial explícita y acción de avance | interesado |
| Propone o comparte fecha y hora | Inició o aceptó el proceso de agendamiento | interesado |
| Selecciona sede o disponibilidad dentro de un agendamiento | La selección forma parte de un paso comercial ya aceptado | interesado |
| Entrega parte o todos los datos solicitados para una cita | El agendamiento ya fue iniciado o aceptado | interesado |

## 4. Situaciones que no activan «interesado»

| **Situación** | **Por qué no basta** | **Clasificación** |
|----|----|----|
| Bienvenida o saludo | No demuestra necesidad ni intención comercial | Sin clasificar |
| Pide información general | Está explorando; aún no acepta avanzar | solicita_informacion |
| Pregunta precio, disponibilidad o formas de pago sin confirmar avance | La consulta aislada no constituye un siguiente paso | solicita_informacion |
| Consulta ciudades, sectores, sedes, direcciones u horarios | Ubicación y horario pueden ser solo información | solicita_informacion |
| Recibe un listado de ubicaciones | La salida del bot no prueba intención del usuario | solicita_informacion |
| Dice "me interesa" sin contexto suficiente | La frase es ambigua y no confirma una acción | solicita_informacion |
| Recibe un cierre genérico o una oferta de ayuda | Una plantilla de salida no califica por sí sola | Sin clasificar |
| No cumple un filtro obligatorio o presenta una exclusión | No corresponde al perfil comercial configurado | no_calificado |
| Elige una respuesta del filtro que pasa al equipo (con o sin «Pedir datos antes de pasar al equipo»), o el árbol lo deriva por «sin respuesta clara» | Dejar datos para que lo contacten no es pedir una persona; la derivación la configuró el negocio | gestion_humana. Mientras deja sus datos sigue en solicita_informacion; si en ese tramo pide una persona, tiene_dudas |

| **Criterio conservador.** Ante una señal ambigua, clasificar como solicita_informacion. No debe marcarse «interesado» por inferencia débil. |
|----|

## 5. Intención y estado de la cita son campos distintos

La intención comercial y la ejecución del agendamiento deben registrarse por separado. El campo sql_status responde si la oportunidad merece atención prioritaria; appointment_status informa en qué punto se encuentra la cita.

| **Campo** | **Pregunta que responde** | **Ejemplos de valores** |
|----|----|----|
| sql_status | ¿El lead tiene intención comercial clara («interesado»)? La columna conserva su nombre histórico | true / false |
| appointment_status | ¿En qué estado está la cita? | not_started, proposed, pending_data, scheduled, completed, cancelled, no_show |

Ejemplo: una persona pide hablar con un asesor y propone el martes a las 10:00. Puede ser «interesado» desde ese momento, aunque appointment_status permanezca en pending_data hasta completar y confirmar la reserva.

## 6. Regla para plantillas y automatizaciones

La clasificación debe apoyarse en el mensaje o evento del usuario que disparó la respuesta, no únicamente en el nombre o contenido de la plantilla enviada por el bot.

| **Plantilla o evento** | **Regla** |
|----|----|
| PLANTILLA_CLIENTE_INTERESADO | Marcar «interesado» solo si el mensaje previo contiene un disparador inequívoco de avance comercial. |
| PLANTILLA_DATOS_CITA | Sí puede marcar «interesado» porque aparece después de que el usuario solicitó o aceptó agendar. |
| PLANTILLA_DATOS_INCOMPLETOS | Marcar «interesado» solo si el usuario ya inició el agendamiento y entregó parte de la información. |
| PLANTILLA_CLIENTE_TIENE_DUDAS | No marcar «interesado» por una duda informativa; hacerlo únicamente si el usuario pidió un asesor o contacto comercial. |
| Plantillas de bienvenida, información o ubicaciones | No marcar «interesado» por la plantilla. Esperar una acción explícita del usuario. |

## 7. Lógica de decisión

1. ¿La necesidad puede ser atendida por la oferta configurada? Si no, no_calificado.
2. ¿Existen filtros obligatorios? Si existen, verificar que todos estén aprobados; si no existen, continuar.
3. ¿Existe alguna condición de descalificación? Si sí, no_calificado.
4. ¿El usuario solicitó o aceptó un siguiente paso con ventas? Si sí, «interesado»; si no, solicita_informacion o sin clasificar según el contexto.

## 8. Datos mínimos de auditoría

Cada cambio a «interesado» debe poder explicarse y reconstruirse. Se recomienda almacenar:

- sql_status y qualified_at.
- sql_reason con una razón breve y específica.
- trigger_message_id o referencia al mensaje/evento que produjo la clasificación.
- Resultado de cada filtro aplicable y cualquier causal de descalificación.
- appointment_status como campo independiente.
- Versión de la regla o configuración utilizada.

## 9. Ejemplos de aplicación

| **Mensaje o contexto** | **Decisión** | **Motivo** |
|----|----|----|
| "¿Tienen proyectos en Cumbayá?" | No «interesado» | Consulta de ubicación sin aceptación de avance. |
| "Sí, quiero visitar el proyecto. ¿Puede ser el jueves a las 16:00?" | interesado | Acepta visita y propone fecha/hora. |
| "¿Cuánto cuesta?" | No «interesado» | Pregunta informativa aislada. |
| "Me interesa el plan premium. Quiero que un asesor me llame hoy." | interesado | Necesidad concreta y solicitud de contacto comercial. |
| "Me interesa." | No «interesado» | Señal ambigua sin contexto ni siguiente paso. |
| El bot solicita datos de cita y el usuario envía nombre y fecha, pero falta email | interesado | El usuario inició el agendamiento y entregó datos parciales. |
| El lead quiere comprar, pero se encuentra fuera de la zona obligatoria de atención | No «interesado» | Existe una causal configurada de descalificación. |
