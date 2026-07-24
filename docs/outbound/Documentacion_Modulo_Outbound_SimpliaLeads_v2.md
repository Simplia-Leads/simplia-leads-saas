**SIMPLIA**

CONTROL COMERCIAL

**Especificación funcional y operativa**

**Módulo Outbound y Campañas Activas de Seguimiento**

| **Campo** | **Detalle** |
|----|----|
| Producto | SimpliaLeads - Control Comercial |
| Módulo | Outbound / Campañas salientes |
| Submódulo relacionado | Campañas Activas de Seguimiento |
| Alcance de esta versión | Email y WhatsApp. Llamadas queda contemplado como canal futuro, sin ejecución funcional en esta fase. |
| Versión | 0.2 - Ampliación con auditoría, modelo de datos y campañas activas |
| Fecha | 03/06/2026 |

# Control del documento

| **Versión** | **Fecha** | **Descripción del cambio** | **Estado** |
|----|----|----|----|
| 0.1 | 03/06/2026 | Primera especificación integral del módulo Outbound. | Borrador |
| 0.2 | 03/06/2026 | Se amplía auditoría end-to-end, tablas de almacenamiento, evidencias de envío y submódulo de Campañas Activas de Seguimiento. | Actualizado |

# Índice referencial

- Resumen ejecutivo

- Alcance y conceptos clave

- Flujo funcional de campañas puntuales outbound

- Canales Email y WhatsApp

- Audiencias, plantillas y variables

- Auditoría, trazabilidad y modelo de datos

- Campañas Activas de Seguimiento

- Requerimientos, pantallas, métricas, riesgos y backlog

| **Nota de uso:** Este documento está redactado como base funcional y operativa del módulo. No corresponde a una guía metodológica; únicamente describe lo que se implementará, cómo deberá funcionar, qué se almacenará y cómo se evidenciará cada acción dentro de SimpliaLeads. |
|----|

# 1. Resumen ejecutivo {#resumen-ejecutivo}

SimpliaLeads actualmente centraliza la gestión comercial de leads entrantes en un dashboard de control comercial, donde se visualizan métricas, conversaciones, estados del funnel y resultados de negocio. Sobre esa base se requiere implementar un módulo de Outbound que permita ejecutar campañas salientes hacia leads existentes o audiencias cargadas por el usuario, utilizando canales como Email y WhatsApp en la primera fase y Llamadas en segunda fase.

El módulo Outbound permitirá crear campañas puntuales, es decir, campañas que se preparan, validan y envían por acción directa del usuario. Además, se incorpora un submódulo relacionado denominado Campañas Activas de Seguimiento, orientado a mantener campañas encendidas bajo reglas automáticas sobre leads existentes del dashboard, sin carga de archivos externos.

Ambos enfoques deberán quedar completamente auditados. Cada configuración, audiencia, plantilla, envío, error, cambio de estado, ejecución automática y destinatario impactado deberá registrarse en tablas internas para que el negocio pueda consultar quién creó la campaña, cuándo se envió, a quiénes se envió, qué mensaje se envió, con qué variables, qué proveedor respondió y cuál fue el resultado final.

![](media/image1.png){width="6.8in" height="3.1088910761154858in"}

Figura 1. Dashboard actual de Simplia Control Comercial usado como base del módulo Outbound.

# 2. Objetivo del requerimiento {#objetivo-del-requerimiento}

Definir de forma clara y accionable el funcionamiento del módulo Outbound de SimpliaLeads y del submódulo Campañas Activas de Seguimiento, incluyendo flujo de usuario, reglas de negocio, integraciones, auditoría, tablas de almacenamiento, estados, métricas y criterios de aceptación.

## 2.1 Objetivos específicos {#objetivos-específicos}

- Permitir la creación de campañas salientes por Email y WhatsApp desde el dashboard de SimpliaLeads.

- Permitir campañas puntuales con audiencia cargada por archivo CSV/XLSX o seleccionada desde leads existentes.

- Permitir campañas activas de seguimiento únicamente sobre leads existentes del dashboard, bajo reglas de tiempo, estado y segmentación.

- Permitir crear plantillas con variables dinámicas y mapear cada variable contra columnas cargadas o campos del lead.

- Controlar la aprobación de plantillas de WhatsApp antes de habilitar el envío.

- Registrar auditoría completa de configuración, cambios, destinatarios, envíos, errores, reintentos, respuestas del proveedor y resultados.

- Evitar envíos duplicados al mismo lead bajo una misma campaña activa, salvo que la regla explícitamente permita recurrencia controlada.

# 3. Conceptos clave {#conceptos-clave}

| **Concepto** | **Definición operativa dentro de SimpliaLeads** |
|----|----|
| Outbound | Acción saliente realizada por el negocio para contactar leads, clientes o audiencias externas mediante campañas por Email, WhatsApp o llamadas en fase futura. |
| Campaña puntual | Campaña creada, validada y enviada por acción directa del usuario. No queda viva ni se ejecuta automáticamente después del envío, salvo que se programe una fecha puntual. |
| Campaña activa de seguimiento | Campaña que permanece activa o inactiva según configuración. Evalúa leads existentes bajo reglas de tiempo, estado, canal y condiciones para enviar mensajes automáticamente. |
| Audiencia | Conjunto de destinatarios a quienes se enviará una comunicación. Puede venir de archivo, en campañas puntuales, o de leads existentes del dashboard. |
| Plantilla | Mensaje base configurable con texto, asunto, botones, footer y variables. En WhatsApp puede requerir aprobación de Meta antes del envío. |
| Variable | Marcador dinámico dentro de la plantilla, por ejemplo {{nombre}}, que se reemplaza con un valor proveniente del archivo, del lead o de una constante de negocio. |
| Auditoría | Registro estructurado de eventos que permite reconstruir qué ocurrió, quién lo hizo, cuándo ocurrió, con qué datos y cuál fue el resultado. |

# 4. Alcance {#alcance}

## 4.1 Incluido en la primera fase {#incluido-en-la-primera-fase}

- Creación de campañas outbound puntuales.

- Canales Email y WhatsApp.

- Audiencias por carga CSV/XLSX para campañas puntuales.

- Audiencias por leads existentes para campañas puntuales y campañas activas.

- Constructor de plantillas con variables y vista previa.

- Configuración de proveedores de Email, iniciando con Resend como opción base.

- Configuración de WhatsApp mediante credenciales y datos de Meta: WABA_ID, token y Phone Number ID.

- Creación y consulta de estado de plantillas de WhatsApp mediante Graph API.

- Registro completo de auditoría, tablas de campaña, destinatarios, ejecuciones, plantillas, mensajes y logs.

- Métricas de envío, fallos, audiencias, campañas activas y resultados por canal.

## 4.2 Fuera de alcance para esta fase {#fuera-de-alcance-para-esta-fase}

- Ejecución funcional del canal llamadas.

- A/B testing avanzado.

- Motor predictivo de recomendación de horarios o plantillas.

- Gestión avanzada de reputación de dominio Email.

- Orquestación multicanal compleja con fallback automático entre Email y WhatsApp.

# 5. Tipos de campaña definidos {#tipos-de-campaña-definidos}

| **Tipo de campaña** | **Definición** | **Objetivo** | **Ejemplos** | **Aplicación** |
|----|----|----|----|----|
| Seguimiento | Contacto posterior a una interacción previa para continuar una conversación, recuperar interés o cerrar una gestión pendiente. | Mover al lead a la siguiente etapa comercial. | Lead calificado sin respuesta, cotización pendiente, conversación abierta. | Campañas puntuales y campañas activas. |
| Acción y activación | Comunicación diseñada para provocar una acción concreta o reactivar leads inactivos. | Activar leads dormidos o impulsar una decisión. | Completar datos, confirmar interés, retomar proceso. | Campañas puntuales y campañas activas. |
| Recordatorio | Mensaje oportuno para recordar una obligación, cita, pago, documentación, vencimiento o evento. | Reducir olvidos y aumentar cumplimiento. | Recordatorio de cita, pago pendiente, documentos faltantes. | Campañas puntuales y campañas activas con reglas de tiempo. |
| Ofertas y promociones | Comunicación con incentivo comercial, descuento, beneficio o promoción temporal. | Generar conversión, recompra o respuesta comercial. | Promoción por temporada, oferta limitada, beneficio personalizado. | Principalmente campañas puntuales; activas solo con control de frecuencia. |
| Informativa | Comunicación cuyo objetivo principal es informar sin exigir una acción inmediata. | Mantener informada a la audiencia. | Cambio de horario, aviso de proceso, comunicación institucional. | Campañas puntuales. |
| Encuesta / feedback | Solicitud de opinión o evaluación posterior a una interacción, cita, compra o atención. | Medir satisfacción y obtener retroalimentación. | Encuesta post-cita, NPS, feedback de atención. | Campañas puntuales y activas posteriores a eventos. |

# 6. Flujo funcional de campaña puntual Outbound {#flujo-funcional-de-campaña-puntual-outbound}

| **Definición:** La campaña puntual es el flujo principal del módulo Outbound: el usuario configura la campaña, selecciona audiencia, crea o selecciona plantilla, valida datos y ejecuta el envío. Una vez enviada, queda como registro histórico y no sigue evaluando nuevos leads automáticamente. |
|----|

| **Paso** | **Acción del usuario** | **Validación del sistema** | **Registro generado** | **Resultado** |
|----|----|----|----|----|
| 1\. Crear campaña | Ingresa nombre, descripción opcional y modo de ejecución puntual. | Nombre requerido, negocio activo y permisos del usuario. | outbound_campaigns + audit_event campaign_created. | Campaña en estado draft. |
| 2\. Seleccionar canal | Elige Email, WhatsApp o Llamadas. | Canal habilitado y proveedor configurado. Llamadas se muestra como futuro/deshabilitado. | campaign.channel + audit_event channel_selected. | Canal asociado a la campaña. |
| 3\. Seleccionar tipo | Escoge uno de los seis tipos de campaña. | Tipo activo dentro del catálogo. | campaign.campaign_type + audit_event campaign_type_selected. | Intención comercial definida. |
| 4\. Definir audiencia | Carga CSV/XLSX o selecciona leads existentes. | Formato, campos mínimos, duplicados, opt-out, canal válido. | outbound_audiences + outbound_recipients + audit_event audience_loaded. | Lista normalizada con válidos, inválidos y excluidos. |
| 5\. Crear plantilla | Configura texto, variables, asunto/HTML si Email, body/footer/botones si WhatsApp. | Variables mapeadas, longitud, categoría, proveedor y políticas del canal. | outbound_templates + template_variables + audit_event template_saved. | Plantilla lista o enviada a revisión. |
| 6\. Validar preview | Revisa ejemplos de mensajes por destinatario. | Variables resueltas o fallback aplicado. | preview_log opcional + audit_event preview_generated. | Usuario confirma antes de enviar. |
| 7\. Enviar o programar | Ejecuta envío inmediato o programa una fecha puntual. | Campaña ready, plantilla aprobada si WhatsApp, proveedor conectado. | campaign_run + message_jobs + audit_event send_requested. | Se crean jobs/batches de envío. |
| 8\. Consultar resultados | Revisa enviados, fallidos, pendientes y errores. | Sincronización con logs internos y proveedor. | message_events + provider_responses + audit_events. | Reporte auditable por destinatario. |

# 7. Audiencias {#audiencias}

## 7.1 Audiencia por archivo CSV/XLSX {#audiencia-por-archivo-csvxlsx}

Disponible únicamente para campañas puntuales Outbound. El usuario podrá cargar un archivo externo para ejecutar una campaña hacia una audiencia que no necesariamente existe en el funnel actual.

| **Elemento** | **Descripción** | **Validación / comportamiento** |
|----|----|----|
| Formatos permitidos | CSV y XLSX. | El sistema debe validar extensión, peso, estructura y lectura correcta. |
| Columnas mínimas | Email para canal Email; teléfono/celular para WhatsApp. Nombre recomendado. | No se permite enviar a registros sin el campo mínimo del canal. |
| Mapeo de variables | El usuario asigna cada variable de la plantilla a una columna del archivo. | Si una variable obligatoria no tiene columna ni fallback, se bloquea el envío o se excluye el destinatario. |
| Normalización | Limpieza de espacios, teléfonos, correos y duplicados. | Se debe mostrar conteo de importados, válidos, duplicados, inválidos y excluidos. |
| Auditoría | Se guarda archivo o referencia segura, columnas detectadas, mapeo, conteos y usuario que cargó. | Permite reconstruir de dónde salió cada destinatario. |

## 7.2 Audiencia por leads existentes {#audiencia-por-leads-existentes}

Disponible para campañas puntuales y campañas activas. El usuario selecciona leads que ya existen en SimpliaLeads y que fueron clasificados por el funnel, conversaciones, etapas comerciales o estados configurados.

| **Segmento** | **Definición funcional** | **Uso típico** | **Campos sugeridos** |
|----|----|----|----|
| Leads calificados | Leads que cumplen criterios comerciales y tienen potencial de conversión. | Seguimiento, activación, recordatorio. | lead_id, nombre, teléfono, correo, etapa, última interacción. |
| Agendamiento / citas | Leads con cita agendada o intención de visita. | Confirmación, recordatorio, reprogramación. | fecha, hora, agencia, responsable, estado cita. |
| Cierre / ventas | Leads con resultado comercial positivo. | Feedback, recompra, informativa. | fecha cierre, monto, producto/servicio. |
| No aplica | Leads que no cumplen condiciones actuales del negocio. | Exclusión o campañas informativas específicas. | motivo, fecha, canal, responsable. |
| Sin respuesta / inactivos | Leads que no respondieron después de cierto tiempo. | Seguimiento activo o reactivación. | último mensaje, etapa, canal, tiempo sin respuesta. |
| Tiene dudas / solicita información | Leads que requieren aclaración o información adicional. | Mensajes de soporte comercial, preguntas frecuentes. | motivo, categoría de duda, última conversación. |

# 8. Constructor de plantillas y variables {#constructor-de-plantillas-y-variables}

El constructor de plantillas debe permitir redactar mensajes reutilizables, configurar variables, validar el contenido y mostrar una vista previa por destinatario antes del envío. No todas las plantillas requieren variables; el usuario podrá crear plantillas estáticas cuando el mensaje sea general.

| **Componente** | **Email** | **WhatsApp** | **Auditoría requerida** |
|----|----|----|----|
| Nombre de plantilla | Sí | Sí, debe cumplir formato permitido por Meta. | Guardar nombre, versión y usuario creador. |
| Asunto | Sí | No aplica. | Guardar texto final usado en envío. |
| Preheader | Opcional | No aplica. | Guardar si se usa. |
| Cuerpo | Texto/HTML controlado. | BODY aprobado por Meta. | Guardar plantilla base y snapshot por envío. |
| Footer | Opcional. | Opcional según componente. | Guardar componente. |
| Botones | Fase posterior o enlaces. | Quick Reply / CTA según políticas. | Guardar configuración y proveedor. |
| Variables | {{nombre}}, {{fecha}}, etc. | Variables compatibles con plantilla Meta. | Guardar mapeo, fallback y valor resuelto por destinatario. |

| **Regla de variables:** Cuando la audiencia proviene de archivo, las variables se mapean contra columnas detectadas. Cuando la audiencia proviene de leads existentes, las variables se mapean contra el catálogo de campos internos disponibles: lead.nombre, lead.telefono, lead.correo, appointment.fecha, conversation_id, pipeline_stage, business.name, entre otros. También debe permitirse usar valores fijos o fallback. |
|----|

| **Variable** | **Fuente en archivo** | **Fuente en leads existentes** | **Fallback sugerido** | **Regla** |
|----|----|----|----|----|
| {{nombre}} | Columna Nombre / Cliente | lead.nombre | Estimado cliente | Recomendado, no siempre obligatorio. |
| {{fecha}} | Columna Fecha | appointment.fecha | Sin fallback para recordatorio | Obligatoria si el mensaje depende de fecha. |
| {{hora}} | Columna Hora | appointment.hora | Sin fallback para cita | Obligatoria si se menciona horario. |
| {{agencia}} | Columna Agencia | appointment.agencia | Agencia principal | Debe existir si se usa en cita. |
| {{empresa}} | Columna Empresa o valor fijo | business.name | Simplia | Puede ser constante global. |
| {{monto}} | Columna Monto | lead.amount / payment.amount | Excluir si vacío | Obligatoria en recordatorios de pago. |

# 9. Canal Email {#canal-email}

Para Email, el usuario seleccionará el canal y conectará un proveedor. El MVP puede iniciar con Resend por simplicidad operativa, sin cerrar la arquitectura a otros proveedores como Google Workspace, SendGrid, Mailersend o Amazon SES.

| **Proveedor** | **Tipo de conexión** | **Datos mínimos** | **Condición para enviar** | **Observación** |
|----|----|----|----|----|
| Resend | API Key | API Key, dominio verificado, remitente autorizado. | API Key válida y dominio configurado. | Proveedor base para MVP. |
| Google Workspace | OAuth | Cuenta, permisos de envío, remitente. | Autenticación vigente y límites controlados. | Fase posterior. |
| SendGrid / Mailersend / SES | API Key / credenciales | API Key, dominio, remitente. | Proveedor activo y remitente autorizado. | Extensible. |

- Las credenciales no deben mostrarse nuevamente en frontend después de guardarse.

- El sistema debe mostrar estado del proveedor: no configurado, conectado, error de credencial, dominio no verificado o listo para enviar.

- Cada envío debe guardar proveedor, remitente, destinatario, subject, body renderizado, estado, error y respuesta técnica del proveedor.

- El envío debe ejecutarse mediante jobs o batches para evitar timeouts en frontend.

# 10. Canal WhatsApp {#canal-whatsapp}

Para WhatsApp, el usuario debe seleccionar el canal y configurar los datos necesarios de Meta/WhatsApp Business Platform. El sistema debe permitir crear plantillas, consultar su estado y bloquear el envío hasta que la plantilla esté aprobada.

## 10.1 Preconfiguración requerida en Meta {#preconfiguración-requerida-en-meta}

**1.** Ingresar al Business Manager / configuración de negocio.

**2.** Entrar en Accounts \> WhatsApp accounts.

**3.** Seleccionar la cuenta correcta, por ejemplo Simplia Portafolio o la cuenta correspondiente del negocio.

**4.** Dar acceso al system user: Conversions API System User.

**5.** Asignar permiso recomendado: Full control.

**6.** Volver a System users \> Conversions API System User \> Generate token.

**7.** Seleccionar la app correcta y marcar permisos: whatsapp_business_management, whatsapp_business_messaging y business_management.

**8.** Generar token de larga duración y guardarlo de forma segura en SimpliaLeads.

## 10.2 Campos requeridos para WhatsApp {#campos-requeridos-para-whatsapp}

| **Campo** | **Descripción** | **Requerido** | **Almacenamiento / seguridad** |
|----|----|----|----|
| WABA_ID | ID de WhatsApp Business Account usado para crear y consultar plantillas. | Sí | Cifrado o protegido; no exponer en frontend si no es necesario. |
| Access Token | Token del system user con permisos de WhatsApp. | Sí | Secreto; nunca visible en frontend ni logs. |
| Phone Number ID | ID del número desde el cual se enviarán mensajes. | Sí para envío | Protegido. |
| Business ID | ID del negocio Meta. | Recomendado | Útil para auditoría y soporte. |
| Nombre de plantilla | Identificador único de plantilla. | Sí | Debe versionarse y relacionarse a campaña. |

## 10.3 Endpoint para crear plantilla WhatsApp {#endpoint-para-crear-plantilla-whatsapp}

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><strong>Endpoint:</strong> POST https://graph.facebook.com/v19.0/{WABA_ID}/message_templates<br />
Headers:<br />
Authorization: Bearer TU_TOKEN<br />
Content-Type: application/json<br />
<br />
Body ejemplo:<br />
{<br />
"name": "tres_creditos_gestionnn",<br />
"language": "es",<br />
"category": "UTILITY",<br />
"components": [<br />
{"type": "BODY", "text": "Se identificaron varios créditos activos registrados en su cuenta.\nPor favor, indique cuál desea gestionar para continuar."},<br />
{"type": "FOOTER", "text": "Almacenes POINT — Actualización de cuenta"},<br />
{"type": "BUTTONS", "buttons": [<br />
{"type": "QUICK_REPLY", "text": "Credito 1"},<br />
{"type": "QUICK_REPLY", "text": "Credito 2"},<br />
{"type": "QUICK_REPLY", "text": "Credito 3"}<br />
]}<br />
]<br />
}</th>
</tr>
</thead>
<tbody>
</tbody>
</table>

## 10.4 Endpoint para consultar estado de plantilla {#endpoint-para-consultar-estado-de-plantilla}

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><strong>Endpoint:</strong> GET https://graph.facebook.com/v19.0/{WABA_ID}/message_templates?name={nombre_de_la_plantilla}<br />
Headers:<br />
Authorization: Bearer TU_TOKEN<br />
Content-Type: application/json<br />
<br />
La respuesta debe registrar el estado actualizado de la plantilla: APPROVED, REJECTED o PENDING.</th>
</tr>
</thead>
<tbody>
</tbody>
</table>

| **Estado Meta** | **Comportamiento en SimpliaLeads** | **Acción permitida** |
|----|----|----|
| PENDING | La plantilla queda en revisión. La campaña no puede enviarse todavía. | Consultar periódicamente hasta cambio de estado. |
| APPROVED | La plantilla queda aprobada y habilita envío. | Permitir envío o programación. |
| REJECTED | La plantilla fue rechazada. Debe mostrarse motivo si Meta lo devuelve. | Permitir editar y reenviar a revisión. |

# 11. Estados del ciclo de campaña puntual {#estados-del-ciclo-de-campaña-puntual}

| **Estado** | **Descripción** | **Quién lo cambia** | **Siguiente estado** | **Auditoría** |
|----|----|----|----|----|
| draft | Campaña creada, incompleta. | Usuario / sistema | configured, cancelled | campaign_created |
| configured | Canal, tipo, audiencia y plantilla definidos. | Sistema | validating | campaign_configured |
| validating | Sistema valida campos, duplicados, proveedor y reglas. | Sistema | ready, invalid, template_pending | campaign_validating |
| template_pending | Plantilla WhatsApp enviada a Meta y pendiente. | Sistema / consulta API | ready, template_rejected | template_status_checked |
| ready | Campaña lista para enviar o programar. | Sistema | sending, scheduled | campaign_ready |
| scheduled | Campaña programada para fecha puntual. | Usuario / sistema | sending, cancelled | campaign_scheduled |
| sending | Jobs de envío en ejecución. | Worker/backend | sent, partial_failed, failed | campaign_sending |
| sent | Campaña procesada. | Sistema | closed | campaign_sent |
| partial_failed | Parte de la audiencia falló. | Sistema | closed, retrying | campaign_partial_failed |
| failed | No se pudo ejecutar la campaña. | Sistema | retrying, closed | campaign_failed |
| closed | Campaña finalizada históricamente. | Usuario / sistema | N/A | campaign_closed |

# 12. Auditoría y trazabilidad obligatoria {#auditoría-y-trazabilidad-obligatoria}

| **Principio obligatorio:** Todo el flujo debe quedar auditado de extremo a extremo. La auditoría no es un reporte adicional; es parte del diseño funcional del módulo. El usuario debe poder saber qué campaña se creó, quién la creó, qué audiencia se usó, qué plantilla se envió, a quién se envió, cuándo se envió, qué variables se resolvieron, qué proveedor procesó el envío y cuál fue el resultado. |
|----|

| **Evento auditable** | **Qué debe guardar** | **Motivo** |
|----|----|----|
| Creación de campaña | business_id, campaign_id, usuario, fecha, canal inicial, modo de ejecución. | Trazar quién inició la comunicación. |
| Cambio de configuración | Campo anterior, campo nuevo, usuario, fecha, IP/user agent si aplica. | Reconstruir cambios y responsables. |
| Carga de audiencia | Origen, archivo o filtros, conteos, columnas, duplicados, inválidos, excluidos. | Justificar por qué ciertos destinatarios fueron incluidos o excluidos. |
| Mapeo de variables | Variable, fuente, fallback, obligatoriedad. | Explicar cómo se personalizó el mensaje. |
| Creación/edición de plantilla | Versión, contenido, componentes, usuario, fecha. | Conservar evidencia del texto aprobado o usado. |
| Consulta de plantilla WhatsApp | Request, response resumido, estado, fecha. | Saber cuándo Meta aprobó, rechazó o dejó pendiente. |
| Solicitud de envío | Usuario, fecha, campaña, total destinatarios, canal, proveedor. | Evidencia de autorización de envío. |
| Envío por destinatario | recipient_id, lead_id, email/teléfono enmascarado, mensaje renderizado o hash, estado, proveedor, error. | Soporte operativo por contacto. |
| Reintentos | Intento número, causa, resultado, timestamp. | Controlar fallos y evitar duplicidad. |
| Respuesta del proveedor | provider_message_id, status, payload técnico seguro, timestamp. | Conciliar con Meta/Resend u otro proveedor. |
| Exclusión / opt-out | Destinatario, canal, motivo, fecha. | Evitar envíos no permitidos. |
| Campaña activa: evaluación | Regla evaluada, lead evaluado, condición cumplida o no, decisión de enviar/no enviar. | Explicar por qué una automatización impactó o no a un lead. |

| **Consulta que debe poder responder el sistema** | **Fuente de datos esperada** |
|----|----|
| ¿Quién creó esta campaña y cuándo? | outbound_campaigns + outbound_audit_events |
| ¿Qué audiencia se usó y de dónde salió? | outbound_audiences + outbound_recipients |
| ¿A cuántos destinatarios se intentó enviar? | outbound_campaign_runs + outbound_message_jobs |
| ¿A quiénes sí se envió y a quiénes falló? | outbound_message_events + outbound_provider_responses |
| ¿Qué mensaje exacto recibió un destinatario? | outbound_message_jobs.rendered_payload_json o snapshot seguro del mensaje |
| ¿Qué variables se usaron y con qué valores? | outbound_recipient_variables + rendered_payload_json |
| ¿Por qué no se envió a cierto lead? | outbound_exclusions + automation_evaluation_logs |
| ¿Qué plantilla estaba aprobada por WhatsApp? | outbound_templates + whatsapp_template_status_checks |
| ¿Cuándo se encendió o apagó una campaña activa? | followup_automation_rules + outbound_audit_events |

# 13. Modelo de datos conceptual recomendado {#modelo-de-datos-conceptual-recomendado}

El siguiente modelo no define necesariamente nombres finales de base de datos, pero sí las entidades mínimas que deben existir para garantizar operación, auditoría, soporte y reporting.

| **Tabla / entidad** | **Propósito** | **Campos principales sugeridos** | **Notas** |
|----|----|----|----|
| outbound_campaigns | Cabecera de campaña puntual o activa. | id, business_id, name, mode, channel, campaign_type, status, created_by, created_at, updated_at, scheduled_at, activated_at, deactivated_at. | mode: one_time / active_followup. |
| outbound_campaign_settings | Configuración versionada de campaña. | campaign_id, settings_json, timezone, send_window_json, cooldown_json, version, changed_by. | Permite snapshot de reglas por versión. |
| outbound_audiences | Fuente de audiencia. | campaign_id, source_type, file_url, filters_json, total_imported, total_valid, total_invalid, total_duplicates, total_excluded. | source_type: file / leads. En campañas activas solo leads. |
| outbound_recipients | Destinatarios normalizados por campaña/run. | campaign_id, run_id, lead_id, email, phone, status, exclusion_reason, variables_json. | Permite saber a quién se intentó impactar. |
| outbound_templates | Plantillas por canal. | id, business_id, channel, provider, name, language, category, subject, body, footer, buttons_json, status, external_template_id. | En WhatsApp guardar estado Meta. |
| outbound_template_variables | Variables configuradas. | template_id, variable_name, source_type, source_field, fallback_value, required. | Base para mapeo y validación. |
| outbound_campaign_runs | Ejecuciones de campaña. | id, campaign_id, run_type, requested_by, started_at, finished_at, status, totals_json. | run_type: manual, scheduled, automation. |
| outbound_message_jobs | Unidad de envío por destinatario. | id, run_id, recipient_id, provider, status, attempts, scheduled_at, sent_at, rendered_payload_json, error_message. | No depender solo de logs externos. |
| outbound_message_events | Eventos por mensaje. | message_job_id, event_type, provider_status, occurred_at, raw_payload_ref. | Enviado, entregado, fallido, leído si aplica. |
| outbound_provider_responses | Respuesta técnica del proveedor. | message_job_id, provider_message_id, http_status, response_json_safe, created_at. | Guardar sin exponer secretos. |
| outbound_audit_events | Bitácora transversal. | entity_type, entity_id, action, actor_id, timestamp, before_json, after_json, metadata_json. | Tabla central de auditoría. |
| outbound_provider_credentials | Configuración segura del proveedor. | business_id, provider, encrypted_credentials, status, last_checked_at. | Tokens/API Keys cifrados. |
| outbound_suppression_list | Exclusiones y opt-out. | business_id, channel, email, phone, lead_id, reason, created_at. | Evita envíos no permitidos. |

# 14. Campañas Activas de Seguimiento {#campañas-activas-de-seguimiento}

| **Definición:** Nombre recomendado: Campañas Activas de Seguimiento. También puede mostrarse en UI como "Seguimiento automático" o "Campañas activas". La idea principal es diferenciarlo de Outbound puntual: aquí la campaña puede quedar encendida, evaluar leads existentes y enviar mensajes automáticamente cuando se cumplan condiciones. |
|----|

Este submódulo pertenece al universo Outbound porque sigue siendo comunicación saliente iniciada por el negocio. Sin embargo, se diferencia porque no se ejecuta una sola vez por acción manual, sino que se mantiene activa/inactiva y opera sobre leads existentes del dashboard bajo reglas de tiempo, estado y canal.

| **Criterio** | **Campaña puntual Outbound** | **Campaña Activa de Seguimiento** |
|----|----|----|
| Modo de ejecución | Se envía por acción directa del usuario o programación puntual. | Queda activa y evalúa leads de forma recurrente. |
| Audiencia | CSV/XLSX o leads existentes. | Solo leads existentes del dashboard. No permite CSV/XLSX. |
| Duración | Finaliza luego del envío o cierre. | Permanece activa hasta que el usuario la desactive o venza una fecha fin. |
| Reglas | Validaciones de envío y proveedor. | Reglas de tiempo, etapa, no duplicidad, ventana horaria y exclusiones. |
| Duplicados | Se controla por campaña/run. | Se controla por lead, regla, ventana, campaña y cooldown. |
| Auditoría | Registra configuración, audiencia, envío y resultados. | Además registra evaluaciones automáticas y decisiones de enviar/no enviar. |

## 14.1 Flujo funcional de Campañas Activas de Seguimiento {#flujo-funcional-de-campañas-activas-de-seguimiento}

| **Paso** | **Acción** | **Validación** | **Registro generado** | **Resultado** |
|----|----|----|----|----|
| 1\. Crear campaña activa | Usuario elige crear campaña en modo activo/seguimiento. | Permisos y nombre requerido. | outbound_campaigns.mode = active_followup. | Campaña en draft. |
| 2\. Seleccionar canal | Email o WhatsApp. Llamadas futuro. | Proveedor conectado y canal permitido. | channel_selected auditado. | Canal listo para reglas. |
| 3\. Seleccionar tipo | Seguimiento, recordatorio, activación, feedback, etc. | Tipo activo del catálogo. | campaign_type guardado. | Intención definida. |
| 4\. Definir audiencia | Selecciona filtros sobre leads existentes. | No se permite carga CSV/XLSX. Deben existir campos del dashboard. | filters_json + snapshot de filtros. | Segmento dinámico o semidinámico. |
| 5\. Definir reglas | Configura condiciones: etapa, tiempo desde último mensaje, horario, frecuencia, cooldown. | Reglas coherentes y sin conflictos. | followup_automation_rules. | Motor sabe cuándo evaluar y enviar. |
| 6\. Crear plantilla | Configura mensaje y variables internas. | Variables mapeadas contra campos de lead. WhatsApp requiere aprobación. | outbound_templates + variables. | Plantilla lista/aprobada. |
| 7\. Activar campaña | Usuario enciende la campaña. | Campaña ready, proveedor conectado, reglas válidas. | campaign_activated auditado. | El scheduler empieza a evaluar leads. |
| 8\. Ejecutar evaluación | Backend revisa leads según frecuencia configurada. | Evalúa estado, tiempos, opt-out y no duplicidad. | automation_evaluation_logs. | Decide enviar, omitir o esperar. |
| 9\. Enviar mensaje | Si cumple condiciones, crea job de envío. | Controla duplicados, ventana horaria y límite de frecuencia. | campaign_run + message_job. | Mensaje enviado o pendiente. |
| 10\. Apagar/pausar | Usuario desactiva campaña o vence fecha fin. | Registrar actor y motivo. | campaign_deactivated auditado. | No se evalúan nuevos leads. |

## 14.2 Reglas configurables para campañas activas {#reglas-configurables-para-campañas-activas}

| **Regla** | **Descripción** | **Ejemplo** | **Control necesario** |
|----|----|----|----|
| Estado/etapa del lead | La campaña solo aplica a leads que estén en ciertas etapas. | Leads calificados, tiene dudas, solicita información, agenda cita. | Filtro por pipeline_stage y estado comercial. |
| Tiempo desde último mensaje del usuario | Evalúa cuánto tiempo pasó desde la última respuesta del lead. | Enviar seguimiento si pasaron 20 minutos sin respuesta. | last_user_message_at + timezone. |
| Tiempo desde evento comercial | Evalúa tiempo desde cita, pago, creación, cierre o cambio de etapa. | Recordatorio 24 horas antes de cita. | event_date y tipo de evento. |
| Ventana horaria | Define horarios permitidos de envío. | Lunes a viernes 09:00 a 18:00. | No enviar fuera de ventana; reprogramar. |
| Frecuencia / cooldown | Evita contactar muchas veces al mismo lead. | No enviar más de 1 mensaje cada 24 horas por campaña. | outbound_message_jobs + suppression temporal. |
| No duplicidad | Evita enviar el mismo paso al mismo lead más de una vez. | Si ya recibió seguimiento de 3 horas, no repetir. | Clave campaign_id + rule_id + lead_id. |
| Exclusiones | No enviar si el lead está en opt-out, no aplica o ya cerró. | Excluir NO APLICA, NO TIENE JOYAS DE ORO, AGENDA CITA según negocio. | suppression_list + filtros de etapa. |
| Fecha de inicio/fin | Controla vigencia de la campaña activa. | Activa del 1 al 30 de junio. | activated_at / end_at. |

| **Ejemplo de regla activa** | **Condición** | **Acción** | **No duplicidad** |
|----|----|----|----|
| Seguimiento 20 minutos | Lead calificado sin respuesta y último mensaje del usuario fue hace \>= 20 minutos. | Enviar plantilla de seguimiento por WhatsApp o Email. | No repetir si ya existe message_job successful/pending para campaign_id + rule_id + lead_id. |
| Seguimiento 3 horas | Lead sigue en etapa definida y no respondió después del primer seguimiento. | Enviar segundo mensaje de seguimiento. | No repetir si el lead respondió o si ya recibió este paso. |
| Recordatorio 24 horas | Lead con cita agendada dentro de 24 horas. | Enviar recordatorio con fecha, hora y agencia. | Enviar una sola vez por cita_id y regla. |
| Feedback post-cita | Lead con cita atendida o venta cerrada. | Enviar encuesta/feedback. | No repetir para el mismo evento comercial. |

## 14.3 Tablas adicionales para Campañas Activas de Seguimiento {#tablas-adicionales-para-campañas-activas-de-seguimiento}

| **Tabla / entidad** | **Propósito** | **Campos principales sugeridos** | **Regla clave** |
|----|----|----|----|
| followup_automation_rules | Reglas de activación y evaluación. | id, campaign_id, rule_name, trigger_type, delay_minutes, conditions_json, send_window_json, cooldown_minutes, priority, is_active. | Cada regla debe ser versionada o registrar cambios en auditoría. |
| automation_evaluation_logs | Historial de evaluación de leads. | id, campaign_id, rule_id, lead_id, evaluated_at, matched, decision, reason, metadata_json. | Debe registrar también cuando NO se envía y por qué. |
| automation_lead_state | Estado acumulado por lead dentro de campaña activa. | campaign_id, lead_id, current_step, last_sent_at, last_rule_id, completed, stopped_reason. | Evita duplicados y permite continuidad. |
| automation_dedup_keys | Control de no duplicidad. | dedup_key, campaign_id, rule_id, lead_id, event_id, created_at, expires_at. | Clave única para impedir envíos repetidos. |
| automation_schedule_runs | Ejecuciones del scheduler. | id, campaign_id, started_at, finished_at, total_evaluated, total_matched, total_sent, total_skipped, status. | Permite auditar cada corrida automática. |
| automation_pause_history | Historial de pausas/reactivaciones. | campaign_id, action, actor_id, reason, created_at. | Saber quién prendió o apagó una campaña. |

# 15. Flujo de backend recomendado {#flujo-de-backend-recomendado}

**1.** Crear campaña y guardar cabecera en outbound_campaigns.

**2.** Guardar configuración versionada en outbound_campaign_settings.

**3.** Validar canal y proveedor mediante outbound_provider_credentials.

**4.** Registrar audiencia en outbound_audiences. Si es archivo, parsear y normalizar. Si son leads existentes, guardar filtros y snapshot de selección.

**5.** Crear destinatarios normalizados en outbound_recipients.

**6.** Guardar plantilla en outbound_templates y variables en outbound_template_variables.

**7.** Para WhatsApp, enviar plantilla a Meta y guardar respuesta inicial. Consultar estado hasta obtener APPROVED o REJECTED.

**8.** Cuando el usuario envía, crear outbound_campaign_runs y jobs por destinatario en outbound_message_jobs.

**9.** Procesar jobs por batches/reintentos controlados. Guardar cada respuesta en outbound_provider_responses y cada cambio en outbound_message_events.

**10.** Registrar eventos de auditoría en outbound_audit_events en cada paso crítico.

**11.** Para campañas activas, ejecutar scheduler recurrente que evalúe reglas, cree logs de evaluación, aplique deduplicación y genere jobs solo cuando corresponda.

# 16. Requerimientos funcionales {#requerimientos-funcionales}

| **ID** | **Requerimiento** | **Entrada** | **Proceso** | **Salida** | **Criterio de aceptación** |
|----|----|----|----|----|----|
| RF-01 | Crear campaña outbound puntual. | Nombre, canal, tipo. | Validar permisos y datos mínimos. | Campaña en draft/configured. | El usuario puede crear y ver campaña listada. |
| RF-02 | Crear campaña activa de seguimiento. | Nombre, canal, tipo, modo activo. | Validar que la audiencia sea leads existentes. | Campaña activa en draft. | No permite CSV/XLSX en modo activo. |
| RF-03 | Seleccionar canal disponible. | Email o WhatsApp. | Validar proveedor configurado. | Canal asociado. | Llamadas aparece deshabilitado/futuro. |
| RF-04 | Seleccionar tipo de campaña. | Tipo de catálogo. | Guardar intención comercial. | campaign_type. | Permite los seis tipos definidos. |
| RF-05 | Cargar audiencia por archivo en campaña puntual. | CSV/XLSX. | Parsear, validar, normalizar. | Destinatarios válidos/inválidos. | Muestra conteos y bloquea inválidos críticos. |
| RF-06 | Seleccionar leads existentes como audiencia. | Filtros del dashboard. | Consultar y guardar filtros/snapshot. | Audiencia guardada. | Permite segmentos como calificados, citas, ventas, inactivos. |
| RF-07 | Crear plantilla con variables. | Texto y variables. | Validar mapeo y preview. | Plantilla guardada. | El usuario ve ejemplo renderizado. |
| RF-08 | Crear y consultar plantilla WhatsApp. | WABA_ID, token, payload. | POST a Meta y GET de estado. | Estado PENDING/APPROVED/REJECTED. | No permite enviar si no está APPROVED. |
| RF-09 | Ejecutar envío por batches. | Campaña ready. | Crear run y jobs por destinatario. | Mensajes procesados. | Frontend no se bloquea; resultados visibles. |
| RF-10 | Auditar todo el flujo. | Eventos del sistema. | Guardar audit_events y logs relacionados. | Historial consultable. | Se puede reconstruir qué pasó con una campaña y destinatario. |
| RF-11 | Activar/desactivar campaña de seguimiento. | Acción usuario. | Validar estado y reglas. | Campaña active/inactive. | Scheduler solo evalúa campañas activas. |
| RF-12 | Evitar duplicidad en campañas activas. | lead_id, campaign_id, rule_id. | Consultar dedup keys y jobs previos. | Enviar u omitir. | El mismo lead no recibe dos veces el mismo paso. |

# 17. Requerimientos no funcionales {#requerimientos-no-funcionales}

| **ID** | **Categoría** | **Requerimiento** | **Criterio mínimo** |
|----|----|----|----|
| RNF-01 | Seguridad | Las credenciales de Meta, Resend u otros proveedores deben almacenarse cifradas y no exponerse en frontend ni logs. | 0 secretos visibles en UI o respuestas API. |
| RNF-02 | Auditoría | Toda acción crítica debe guardar actor, fecha, entidad, antes/después cuando aplique y metadata. | 100% de eventos críticos registrados. |
| RNF-03 | Trazabilidad | Debe poder rastrearse una campaña desde configuración hasta destinatario y respuesta del proveedor. | Consulta por campaign_id, run_id, lead_id y recipient_id. |
| RNF-04 | Escalabilidad | Los envíos deben ejecutarse por jobs/batches con reintentos controlados. | Sin timeouts por envío masivo. |
| RNF-05 | Disponibilidad | Fallas de proveedor no deben tumbar el dashboard principal. | Errores aislados por campaña/proveedor. |
| RNF-06 | Integridad | No se debe enviar si faltan campos mínimos, plantilla aprobada o proveedor conectado. | Validaciones bloqueantes antes de enviar. |
| RNF-07 | No duplicidad | Las campañas activas deben impedir envíos repetidos no deseados. | Clave única por campaign_id + rule_id + lead_id + event_id cuando aplique. |
| RNF-08 | Observabilidad | Debe existir historial de runs, jobs, eventos y errores. | Reportes y soporte pueden diagnosticar fallos. |

# 18. Pantallas y experiencia de usuario sugerida {#pantallas-y-experiencia-de-usuario-sugerida}

| **Pantalla** | **Objetivo** | **Componentes** | **Validaciones visibles** |
|----|----|----|----|
| Listado de campañas | Ver campañas puntuales y activas. | Tabla, filtros por canal/tipo/estado/modo/fecha, botón crear. | Estados y errores resaltados. |
| Selector de modo | Diferenciar campaña puntual vs activa. | Cards: Envío puntual / Campaña activa de seguimiento. | Explicación breve de diferencias. |
| Wizard - Canal | Elegir medio de contacto. | Cards Email, WhatsApp, Llamadas futuro. | Proveedor configurado o acción de conectar. |
| Wizard - Tipo | Definir intención. | Seis tipos de campaña con descripción. | Debe seleccionar uno. |
| Wizard - Audiencia puntual | Seleccionar destinatarios. | Upload CSV/XLSX o leads existentes, preview. | Campos mínimos, duplicados, opt-out. |
| Wizard - Audiencia activa | Definir segmento dinámico. | Filtros de leads existentes. | No mostrar opción CSV/XLSX. |
| Wizard - Reglas activas | Configurar automatización. | Delay, horarios, etapas, cooldown, no duplicidad. | Bloquear reglas contradictorias. |
| Wizard - Plantilla | Crear mensaje. | Editor, variables, preview, botones. | Variables mapeadas y contenido válido. |
| Revisión final | Confirmar campaña. | Resumen de canal, audiencia, plantilla, reglas y auditoría. | Botón enviar/activar según modo. |
| Detalle de campaña | Auditar y monitorear. | Resumen, runs, destinatarios, mensajes, errores, cambios. | Exportar evidencias. |

# 19. Métricas y reportes {#métricas-y-reportes}

| **Métrica** | **Definición** | **Aplica a** | **Fuente** |
|----|----|----|----|
| Total audiencia | Destinatarios importados o seleccionados. | Puntual / activa | outbound_audiences |
| Válidos | Destinatarios que cumplen reglas del canal. | Puntual / activa | outbound_recipients |
| Excluidos | Destinatarios omitidos por opt-out, duplicidad o reglas. | Puntual / activa | outbound_recipients + suppression_list |
| Enviados | Mensajes aceptados por proveedor. | Puntual / activa | message_jobs/events |
| Fallidos | Mensajes rechazados o con error. | Puntual / activa | message_jobs/provider_responses |
| Plantillas pendientes | Plantillas WhatsApp en revisión. | WhatsApp | outbound_templates |
| Campañas activas | Cantidad de campañas encendidas. | Activa | outbound_campaigns |
| Leads evaluados | Leads revisados por scheduler. | Activa | automation_evaluation_logs |
| Leads impactados | Leads que recibieron mensaje automático. | Activa | message_jobs |
| No enviados por duplicidad | Leads omitidos porque ya recibieron el paso. | Activa | automation_evaluation_logs + dedup_keys |

# 20. Controles de seguridad y operación {#controles-de-seguridad-y-operación}

- Separar permisos de administrador técnico, usuario comercial y auditor/solo lectura.

- Cifrar tokens, API Keys y credenciales de proveedores.

- Enmascarar teléfonos, correos o identificadores sensibles en reportes cuando sea necesario.

- Registrar antes/después en cambios de configuración, plantillas, reglas y activación/desactivación.

- Implementar opt-out o lista de supresión por canal.

- Aplicar control de frecuencia para evitar saturar leads.

- No guardar secretos completos en logs técnicos.

- Permitir exportar evidencias de campaña sin exponer credenciales ni datos sensibles innecesarios.

- Bloquear envíos cuando WhatsApp esté en PENDING/REJECTED o cuando Email no tenga proveedor conectado.

# 21. Riesgos y mitigaciones {#riesgos-y-mitigaciones}

| **Riesgo** | **Impacto** | **Mitigación** |
|----|----|----|
| Plantilla WhatsApp rechazada por Meta. | Retrasa campaña y bloquea envío. | Validar categoría/contenido, mostrar estado y permitir edición/reenvío. |
| Dominio Email no verificado. | Correos no salen o caen en error. | Checklist de configuración y estado visible. |
| Variables sin valor. | Mensajes incompletos o incorrectos. | Mapeo obligatorio, fallback y preview por destinatario. |
| Envíos duplicados en campañas activas. | Molestia al usuario y pérdida de confianza. | Dedup keys, cooldown y logs de evaluación. |
| Tokens expuestos. | Riesgo crítico de seguridad. | Cifrado, backend-only, rotación y logs seguros. |
| Audiencia mal segmentada. | Campaña enviada a contactos incorrectos. | Preview, conteos, filtros claros y revisión final. |
| Scheduler falla o se detiene. | Campañas activas no se ejecutan. | schedule_runs, alertas, reintentos y monitoreo. |

# 22. Backlog inicial sugerido {#backlog-inicial-sugerido}

| **Épica** | **Historia de usuario** | **Prioridad** | **Criterio de terminado** |
|----|----|----|----|
| OUT-01 Configuración de proveedores | Como administrador quiero conectar Email y WhatsApp para habilitar campañas. | Alta | Proveedor conectado/error visible; credenciales seguras. |
| OUT-02 Wizard campaña puntual | Como usuario quiero crear campañas paso a paso. | Alta | Wizard completo con validaciones y estados. |
| OUT-03 Audiencia por archivo | Como usuario quiero subir CSV/XLSX y mapear variables. | Alta | Preview, conteos y destinatarios normalizados. |
| OUT-04 Audiencia por leads | Como usuario quiero seleccionar leads existentes por filtros. | Alta | Filtros guardados y snapshot auditable. |
| OUT-05 Plantillas y variables | Como usuario quiero crear plantillas con variables. | Alta | Vista previa y validación de campos. |
| OUT-06 WhatsApp templates | Como sistema quiero crear y consultar plantillas Meta. | Alta | Estados PENDING/APPROVED/REJECTED actualizados. |
| OUT-07 Jobs de envío | Como sistema quiero enviar por batches. | Alta | Jobs por destinatario, reintentos y logs. |
| OUT-08 Auditoría end-to-end | Como negocio quiero ver evidencia completa de cada campaña. | Alta | Audit events y reportes por campaña/destinatario. |
| OUT-09 Campañas activas | Como usuario quiero dejar una campaña de seguimiento encendida. | Alta | Reglas activas, scheduler, dedup y activar/desactivar. |
| OUT-10 Reportería | Como usuario quiero medir envíos y errores. | Media | Dashboard por campaña, canal y destinatario. |

# 23. Criterios de aceptación generales {#criterios-de-aceptación-generales}

- El usuario puede crear una campaña puntual y seleccionar Email o WhatsApp.

- El usuario puede cargar CSV/XLSX únicamente en campañas puntuales.

- El usuario puede seleccionar leads existentes en campañas puntuales y activas.

- El usuario puede crear una campaña activa de seguimiento sin opción de carga de archivos.

- El usuario puede configurar reglas de tiempo, etapa, horario y no duplicidad en campañas activas.

- El sistema impide enviar WhatsApp si la plantilla está pendiente o rechazada.

- El sistema guarda auditoría de cada acción crítica y cada destinatario impactado.

- El sistema permite consultar quién envió, cuándo envió, a quiénes envió, qué mensaje envió y qué resultado tuvo.

- El sistema evita duplicar envíos al mismo lead en campañas activas bajo la misma regla.

- El detalle de campaña muestra configuración, audiencia, plantilla, runs, mensajes, errores y auditoría.

# 24. Decisiones pendientes antes de desarrollo {#decisiones-pendientes-antes-de-desarrollo}

| **Pregunta** | **Decisión requerida** | **Recomendación inicial** |
|----|----|----|
| ¿El usuario podrá programar campañas puntuales o solo enviar ahora? | Enviar ahora / programar. | Permitir ambos si ya existe infraestructura de jobs. |
| ¿Las campañas requieren aprobación interna antes de envío? | Sí/No por negocio o rol. | No bloquear MVP, pero dejar estado preparado. |
| ¿Qué campos exactos existen en leads actuales? | Inventario del schema real. | Crear catálogo de campos disponibles por negocio. |
| ¿Qué estados deben excluirse siempre? | Lista por negocio. | Configurable; ejemplo NO APLICA, NO TIENE JOYAS DE ORO, AGENDA CITA según caso. |
| ¿Qué ventana horaria se usará por defecto? | Horario por negocio/canal. | Configurar por negocio y permitir override. |
| ¿Qué política de opt-out se aplicará? | Global o por canal. | Crear suppression_list por canal. |

# 25. Roadmap propuesto {#roadmap-propuesto}

| **Fase** | **Alcance** | **Resultado esperado** |
|----|----|----|
| Fase 1 - MVP Outbound puntual | Email Resend, WhatsApp Meta, audiencia archivo/leads, plantillas, variables, envío y auditoría. | Módulo operativo para campañas puntuales auditadas. |
| Fase 2 - Campañas Activas de Seguimiento | Modo activo, reglas, scheduler, no duplicidad, auditoría de evaluaciones y activación/desactivación. | Automatización controlada sobre leads existentes. |
| Fase 3 - Métricas avanzadas | Webhooks de proveedor, entregas, lecturas, clicks, respuestas y conversiones. | Medición más completa de rendimiento. |
| Fase 4 - Optimización | Plantillas sugeridas, segmentos recomendados, horarios inteligentes y A/B testing. | Mejora continua de conversión. |
| Fase 5 - Llamadas | Canal llamadas, proveedor, registro de llamadas, resultados y auditoría. | Outbound omnicanal. |

# 26. Anexo: evidencia de levantamiento inicial {#anexo-evidencia-de-levantamiento-inicial}

![](media/image2.png){width="6.8in" height="5.1in"}

Figura 2. Levantamiento inicial de ideas del módulo Outbound, canales, audiencias, plantillas y auditoría.

| **Cierre del levantamiento:** Las ideas levantadas se consolidan en este documento como funcionalidades, reglas, entidades de datos y criterios de aceptación. El resultado esperado es que el módulo no solo permita enviar campañas, sino también demostrar con evidencia histórica cada acción ejecutada. |
|----|
