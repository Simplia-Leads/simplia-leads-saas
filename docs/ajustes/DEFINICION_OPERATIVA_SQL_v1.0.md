# SIMPLIALEADS — Definición operativa de SQL

Criterios para clasificar un lead como Sales Qualified Lead (SQL) o interesado

| **Versión** | 1.0 |
|----|----|
| **Fecha** | 24 de agosto de 2026 |
| **Estado** | Definición oficial para configuración y auditoría — **reemplaza a [PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md)** desde el 2026-08-25 |
| **Aplicación** | Agentes, plantillas, automatizaciones, CRM y reportería de SimpliaLeads |

> **Nota de implementación (2026-08-25):** este documento fue entregado por gerencia como definición oficial,
> reemplazando al documento aprobado el día anterior. El estado de implementación real (qué parte de este
> documento ya está en producción, qué quedó con alcance reducido y por qué) se documenta en
> [PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md) — se
> conserva ese documento como registro de la implementación técnica en vez de duplicar esa sección aquí, para
> no tener dos lugares que puedan desincronizarse. Resumen: §6 (plantillas condicionales) y la red de seguridad
> de `tiene_dudas`/confirmación ya están implementadas (`N8N_WORKFLOW.md §41`); §9 (`PLANTILLA_LEAD_CALIFICADO`)
> está implementada; §5/§8 (auditoría) están implementadas con alcance reducido — ver
> `supabase/migrations/20260825120000_lead_sql_audit_trail.sql` y `scripts/n8n_add_sql_audit_log.mjs`.

| **Definición central.** Un SQL es un lead cuya necesidad puede ser atendida, que cumple los filtros obligatorios aplicables, no presenta una condición de descalificación y ha expresado una intención comercial clara mediante la solicitud o aceptación de un siguiente paso con ventas. |
|----|

## 1. Propósito

Este estándar define cuándo SimpliaLeads debe marcar una conversación como SQL/interesado. Su objetivo es priorizar oportunidades accionables para el equipo comercial sin inflar la métrica con personas que únicamente están solicitando información.

La clasificación SQL no significa que el lead ya compró ni que la venta está asegurada. Significa que existe suficiente evidencia para que ventas lo atienda con prioridad.

## 2. Regla de clasificación

Un lead se clasifica como SQL únicamente cuando se cumplen todas las condiciones aplicables:

1. **Necesidad resoluble.** La necesidad, interés o caso del lead puede ser atendido por la oferta configurada para el cliente.
2. **Filtros aprobados.** El lead cumple las preguntas o criterios obligatorios definidos durante el onboarding, si esos filtros existen.
3. **Sin descalificación.** No aparece una condición excluyente definida por el negocio, como zona no atendida, producto no disponible o perfil expresamente fuera del alcance.
4. **Intención y siguiente paso.** El lead solicita o acepta avanzar con una cita, reunión, visita, asesor, llamada, cotización formal u otro contacto comercial equivalente.

| **Regla sin filtros.** Cuando el flujo no tenga preguntas filtro, estas no deben inventarse ni convertirse en un requisito. En ese caso, SQL exige una necesidad resoluble, ausencia de descalificación y una acción explícita para avanzar con ventas. |
|----|

## 3. Evidencias que sí activan SQL

| **Señal del usuario** | **Interpretación operativa** | **Resultado** |
|----|----|----|
| Solicita o acepta una cita, reunión, visita o llamada | Acepta un siguiente paso comercial accionable | SQL |
| Pide hablar con un asesor o ser contactado | Solicita intervención directa de ventas | SQL |
| Confirma que desea comprar, contratar, reservar o inscribirse y avanzar | Existe intención comercial explícita y acción de avance | SQL |
| Propone o comparte fecha y hora | Inició o aceptó el proceso de agendamiento | SQL |
| Selecciona sede o disponibilidad dentro de un agendamiento | La selección forma parte de un paso comercial ya aceptado | SQL |
| Entrega parte o todos los datos solicitados para una cita | El agendamiento ya fue iniciado o aceptado | SQL |

## 4. Situaciones que no activan SQL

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
| Elige una respuesta del filtro que pasa al equipo con «Pedir datos antes de pasar al equipo» y deja sus datos (2026-11-18, decisión del dueño) | Dejar datos para que lo contacten no es pedir una persona; la respuesta la configuró el negocio como derivación | tiene_dudas (sin interesado). Si en ese tramo pide una persona, sí es SQL |

| **Criterio conservador.** Ante una señal ambigua, clasificar como solicita_informacion. No debe marcarse SQL por inferencia débil, especialmente cuando la etiqueta puede activar un cobro o evento irreversible. |
|----|

## 5. SQL y estado de la cita son campos distintos

La intención comercial y la ejecución del agendamiento deben registrarse por separado. El campo SQL responde si la oportunidad merece atención prioritaria; appointment_status informa en qué punto se encuentra la cita.

| **Campo** | **Pregunta que responde** | **Ejemplos de valores** |
|----|----|----|
| sql_status | ¿El lead cumple la definición comercial de SQL? | true / false |
| appointment_status | ¿En qué estado está la cita? | not_started, proposed, pending_data, scheduled, completed, cancelled, no_show |

Ejemplo: una persona pide hablar con un asesor y propone el martes a las 10:00. Puede ser SQL desde ese momento, aunque appointment_status permanezca en pending_data hasta completar y confirmar la reserva.

## 6. Regla para plantillas y automatizaciones

La clasificación debe apoyarse en el mensaje o evento del usuario que disparó la respuesta, no únicamente en el nombre o contenido de la plantilla enviada por el bot.

| **Plantilla o evento** | **Regla** |
|----|----|
| PLANTILLA_CLIENTE_INTERESADO | Marcar SQL solo si el mensaje previo contiene un disparador inequívoco de avance comercial. |
| PLANTILLA_DATOS_CITA | Sí puede marcar SQL porque aparece después de que el usuario solicitó o aceptó agendar. |
| PLANTILLA_DATOS_INCOMPLETOS | Marcar SQL solo si el usuario ya inició el agendamiento y entregó parte de la información. |
| PLANTILLA_CLIENTE_TIENE_DUDAS | No marcar SQL por una duda informativa; hacerlo únicamente si el usuario pidió un asesor o contacto comercial. |
| Plantillas de bienvenida, información o ubicaciones | No marcar SQL por la plantilla. Esperar una acción explícita del usuario. |

## 7. Lógica de decisión

1. ¿La necesidad puede ser atendida por la oferta configurada? Si no, no_calificado.
2. ¿Existen filtros obligatorios? Si existen, verificar que todos estén aprobados; si no existen, continuar.
3. ¿Existe alguna condición de descalificación? Si sí, no_calificado.
4. ¿El usuario solicitó o aceptó un siguiente paso con ventas? Si sí, SQL; si no, solicita_informacion o sin clasificar según el contexto.

## 8. Datos mínimos de auditoría

Cada cambio a SQL debe poder explicarse y reconstruirse. Se recomienda almacenar:

- sql_status y qualified_at.
- sql_reason con una razón breve y específica.
- trigger_message_id o referencia al mensaje/evento que produjo la clasificación.
- Resultado de cada filtro aplicable y cualquier causal de descalificación.
- appointment_status como campo independiente.
- Versión de la regla o configuración utilizada.

## 9. Ejemplos de aplicación

| **Mensaje o contexto** | **Decisión** | **Motivo** |
|----|----|----|
| "¿Tienen proyectos en Cumbayá?" | No SQL | Consulta de ubicación sin aceptación de avance. |
| "Sí, quiero visitar el proyecto. ¿Puede ser el jueves a las 16:00?" | SQL | Acepta visita y propone fecha/hora. |
| "¿Cuánto cuesta?" | No SQL | Pregunta informativa aislada. |
| "Me interesa el plan premium. Quiero que un asesor me llame hoy." | SQL | Necesidad concreta y solicitud de contacto comercial. |
| "Me interesa." | No SQL | Señal ambigua sin contexto ni siguiente paso. |
| El bot solicita datos de cita y el usuario envía nombre y fecha, pero falta email | SQL | El usuario inició el agendamiento y entregó datos parciales. |
| El lead quiere comprar, pero se encuentra fuera de la zona obligatoria de atención | No SQL | Existe una causal configurada de descalificación. |
