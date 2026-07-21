SimpliaLeads - Documento de Implementación MVP

**SIMPLIALEADS**

**Documento Formal de Implementación**

Sistema de Soporte MVP: Tutoriales, FAQs, WhatsApp por Empresa y Ticketing Interno

Versión 1.0 | Julio 2026

|<p>**Resumen ejecutivo**</p><p>El MVP de soporte de SimpliaLeads operará con Tutoriales y FAQs como primera línea de autoservicio, grupos manuales de WhatsApp por empresa para los primeros 20 clientes y una tabla interna de tickets como fuente oficial de trazabilidad. En fase posterior, el soporte migrará a un WhatsApp general y a un chatbot entrenado con la base de conocimiento del sistema.</p>|
| :- |

|**Campo**|**Definición**|
| :- | :- |
|Producto|SimpliaLeads|
|Módulo|Soporte y atención al cliente|
|Fase|MVP - Primeros 20 clientes|
|Perfil inicial del cliente|Gerencia por empresa|
|Canal operativo inicial|Grupo manual de WhatsApp por empresa|
|Fuente oficial de gestión|Tabla interna de tickets|
|Evolución prevista|WhatsApp general + chatbot de soporte en Fase 2|


# **1. Objetivo del documento**
Definir la implementación formal del sistema de soporte MVP de SimpliaLeads, incluyendo el flujo de atención inicial, la operación de grupos de WhatsApp por empresa, el registro obligatorio de tickets internos, las reglas de escalamiento y la migración futura hacia un canal general de WhatsApp y chatbot de soporte.

|<p>**Principio operativo clave**</p><p>WhatsApp será un canal de comunicación, pero no será la fuente oficial de gestión. La fuente oficial será el sistema interno de tickets, aunque inicialmente sea una tabla simple en Supabase o una vista administrativa del dashboard.</p>|
| :- |
# **2. Alcance del MVP**
El MVP de soporte cubre la atención de los primeros 20 clientes de SimpliaLeads mediante grupos de WhatsApp independientes por empresa, apoyados por la sección de Tutoriales y FAQs y por una tabla interna de tickets.

|**Incluido en MVP**|**No incluido en MVP**|
| :- | :- |
|Grupos manuales de WhatsApp por empresa para primeros 20 clientes|Chatbot de soporte automatizado|
|Tutoriales y FAQs como primera línea de ayuda|Centro de ayuda interactivo avanzado|
|Tabla interna de tickets con estados, prioridad y responsable|Mesa de ayuda enterprise con automatizaciones complejas|
|Registro manual de solicitudes relevantes|Integración bidireccional completa WhatsApp-ticketing|
|SLA interno básico y clasificación por prioridad|Soporte 24/7 o SLA contractual avanzado|
|Marcado de dudas para convertirlas en FAQ o video|Base de conocimiento dinámica entrenada automáticamente|
|Plan de migración a WhatsApp general|Migración automática sin intervención humana|
# **3. Arquitectura del soporte MVP**
La arquitectura inicial tendrá tres capas. La primera capa será autoservicio; la segunda será comunicación humana por WhatsApp; la tercera será gestión interna mediante tickets.

|**Capa**|**Componente**|**Función**|
| :- | :- | :- |
|Nivel 1|Tutoriales y FAQs|Resolver la mayoría de dudas de uso sin intervención humana.|
|Nivel 2|Grupo de WhatsApp por empresa|Atender dudas, problemas y acompañamiento inicial de los primeros 20 clientes.|
|Nivel 3|Ticketing interno|Registrar, clasificar, asignar, resolver y cerrar cada solicitud relevante.|
|Fase 2|<p>WhatsApp general (fase 1.1) + </p><p>Chatbot (fase 2)</p>|Centralizar soporte, automatizar respuestas frecuentes y escalar casos complejos.|
# **4. Flujo general del cliente**

|**Etapa**|**Acción del cliente**|**Acción de Simplia**|**Resultado esperado**|
| :- | :- | :- | :- |
|1\. Duda inicial|Cliente tiene una duda o problema dentro de la plataforma.|La plataforma dirige primero a Tutoriales y FAQs.|Se intenta resolver por autoservicio.|
|2\. No resuelve con ayuda|Cliente solicita apoyo en el grupo de WhatsApp.|Equipo de Simplia recibe el caso y pide contexto si falta información.|Caso identificado y listo para clasificación.|
|3\. Registro interno|Cliente entrega módulo, descripción y captura si aplica.|Simplia crea ticket interno si el caso requiere seguimiento.|Existe trazabilidad formal.|
|4\. Clasificación|Cliente espera respuesta según prioridad.|Simplia asigna categoría, prioridad, responsable y estado.|Caso entra a flujo de resolución.|
|5\. Resolución|Cliente recibe respuesta, corrección o explicación.|Simplia actualiza notas y solución en el ticket.|Problema resuelto o escalado.|
|6\. Cierre y aprendizaje|Cliente confirma solución o no responde después de seguimiento.|Simplia cierra ticket y marca si debe convertirse en FAQ/video.|La base de ayuda mejora con dudas reales.|
# **5. Grupos de WhatsApp por empresa**
Durante el MVP se creará un grupo manual de WhatsApp para cada uno de los primeros 20 clientes. El objetivo es dar acompañamiento cercano durante la adopción inicial de SimpliaLeads, sin perder orden operativo.
## **5.1 Nomenclatura del grupo**

|**Elemento**|**Formato recomendado**|
| :- | :- |
|Nombre del grupo|SimpliaLeads | [Nombre Empresa]|
|Ejemplo 1|SimpliaLeads | Quski Oro|
|Ejemplo 2|SimpliaLeads | Monte Midas|
|Ejemplo 3|SimpliaLeads | Dentrix|
## **5.2 Participantes recomendados**

|**Lado**|**Participantes**|**Regla**|
| :- | :- | :- |
|Cliente|Gerencia y máximo 1-2 personas adicionales|Evitar grupos grandes que generen ruido.|
|Simplia|Account Manager o responsable comercial|Dueño de la relación y seguimiento.|
|Simplia|Soporte operativo|Primera línea de respuesta funcional.|
|Simplia|Técnico|Solo incluir si el caso o cliente lo requiere. No meter a todo el equipo técnico por defecto.|
## **5.3 Mensaje de bienvenida al grupo**

|<p>**Mensaje sugerido**</p><p>Hola equipo, bienvenidos al grupo de soporte de SimpliaLeads para [Empresa]. Este canal será utilizado para dudas operativas, soporte inicial y seguimiento durante la etapa de implementación. Para ayudarlos más rápido, cuando reporten una duda o problema, por favor incluyan: 1) módulo donde ocurre el problema, 2) descripción breve, 3) captura de pantalla si aplica y 4) nivel de urgencia. La mayoría de dudas de uso también estarán disponibles en la sección de Tutoriales y FAQs dentro de la plataforma.</p>|
| :- |
## **5.4 Reglas de uso del grupo**

|**Regla**|**Descripción**|
| :- | :- |
|Uso permitido|Dudas de uso, problemas de acceso, problemas con datos, dudas de facturación, SQLs, reportes, errores técnicos y solicitudes puntuales de soporte.|
|Uso no permitido|Soporte 24/7, cambios fuera de alcance, decisiones comerciales sin registro, conversaciones sin contexto o solicitudes técnicas sin validación.|
|Contexto mínimo|Cada solicitud debe incluir módulo, problema, captura si aplica y urgencia.|
|Ticket obligatorio|Toda solicitud que requiera análisis, seguimiento, configuración, escalamiento o resolución técnica debe registrarse como ticket.|
|Tutoriales primero|Si la duda ya está resuelta en Tutoriales/FAQs, el equipo debe responder con el enlace correspondiente y una explicación breve.|
|Control de promesas|No prometer cambios técnicos, descuentos, cambios de plan o fechas de entrega sin validación interna.|
# **6. Ticketing interno MVP**
El sistema de ticketing puede iniciar como una tabla simple. Lo importante es que toda solicitud relevante tenga trazabilidad, responsable, estado y resolución.

|<p>**Regla de registro**</p><p>No es necesario registrar mensajes menores como agradecimientos o confirmaciones simples. Sí debe registrarse todo problema real, duda recurrente, solicitud de configuración, incidencia técnica, reclamo, cambio de plan, cancelación o asunto de facturación.</p>|
| :- |
## **6.1 Tabla support\_tickets**

|**Campo**|**Tipo sugerido**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador interno del ticket.|
|ticket\_number|text|Código visible o interno, por ejemplo SUP-000123.|
|company\_id|uuid|Empresa asociada al ticket.|
|company\_name|text|Nombre de la empresa para lectura rápida.|
|contact\_name|text|Persona que reportó la solicitud.|
|contact\_phone|text|WhatsApp del contacto.|
|contact\_email|text|Correo del contacto, si aplica.|
|source\_channel|text|whatsapp\_group / whatsapp\_general / dashboard / internal.|
|module|text|Módulo relacionado: facturación, reportes, conversaciones, seguimiento, etc.|
|category|text|Tipo de solicitud.|
|priority|text|P0 / P1 / P2 / P3.|
|status|text|Nuevo / En revisión / Esperando cliente / Escalado / Resuelto / Cerrado.|
|title|text|Resumen corto del caso.|
|description|text|Descripción completa del problema.|
|attachment\_url|text|Captura, video o archivo relacionado.|
|assigned\_to|text|Responsable interno.|
|resolution\_notes|text|Solución aplicada o explicación final.|
|should\_be\_faq|boolean|Marcar si debe agregarse a FAQs.|
|should\_be\_video|boolean|Marcar si amerita tutorial.|
|created\_at|timestamp|Fecha de creación.|
|updated\_at|timestamp|Última actualización.|
|resolved\_at|timestamp|Fecha de resolución.|
|closed\_at|timestamp|Fecha de cierre.|
## **6.2 Tabla support\_channels**

|**Campo**|**Tipo sugerido**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador del canal de soporte.|
|company\_id|uuid|Empresa asociada.|
|channel\_type|text|whatsapp\_group / whatsapp\_general / dashboard.|
|group\_name|text|Nombre del grupo de WhatsApp.|
|group\_link|text|Link del grupo, si aplica.|
|status|text|active / migrated / archived.|
|assigned\_owner|text|Responsable principal de Simplia.|
|created\_at|timestamp|Fecha de creación del grupo.|
|migrated\_at|timestamp|Fecha de migración a canal general.|
|notes|text|Notas internas sobre el canal.|
# **7. Categorías, estados y prioridades**
## **7.1 Categorías de ticket**

|**Categoría**|**Ejemplos**|
| :- | :- |
|Uso de plataforma|Cómo navegar, cómo usar filtros, cómo descargar reportes.|
|Datos / métricas|Datos en cero, diferencias de fechas, métricas no entendidas.|
|Reportes|Exportación, reporte gerencial, reporte de calidad.|
|Conversaciones|Historial de mensajes, búsqueda de leads, auditoría.|
|Seguimiento|Cola de trabajo, cambio de estado, ventas manuales.|
|Facturación|Fecha de pago, SQLs restantes, cargos extra.|
|Pagos|Comprobante, validación, pago pendiente.|
|Cambio de plan|Upgrade, downgrade, solicitud comercial.|
|Cancelación|Solicitud de baja o riesgo de churn.|
|Error técnico|No carga, bug, datos no sincronizados, permisos.|
|Configuración|Cambios de embudo, usuarios, empresa, integraciones.|
|Mejora / feature request|Solicitud de nueva funcionalidad.|
## **7.2 Estados del ticket**

|**Estado**|**Uso**|
| :- | :- |
|Nuevo|Ticket recién creado y pendiente de revisión.|
|En revisión|Un responsable interno ya está analizando el caso.|
|Esperando cliente|Falta información, captura, confirmación o acción del cliente.|
|Escalado técnico|Requiere revisión de desarrollo o infraestructura.|
|Escalado comercial|Requiere decisión de cuenta, plan, facturación o cancelación.|
|Resuelto|Se entregó solución y falta cierre administrativo o confirmación.|
|Cerrado|Caso finalizado y archivado.|
## **7.3 Prioridades y SLA interno**

|**Prioridad**|**Descripción**|**Tiempo objetivo MVP**|
| :- | :- | :- |
|P0 - Crítico|Cliente no puede acceder o usar la plataforma de forma crítica.|Mismo día hábil|
|P1 - Alto|Afecta operación comercial importante: leads no aparecen, dashboard no carga, error relevante.|24 horas hábiles|
|P2 - Medio|Duda funcional, interpretación de métricas, facturación o cambio de plan.|24-48 horas hábiles|
|P3 - Bajo|Consulta general, mejora o solicitud no urgente.|48-72 horas hábiles|
# **8. Flujos operativos por tipo de caso**

|**Tipo de caso**|**Flujo MVP**|**Ticket requerido**|
| :- | :- | :- |
|Duda básica|Responder con video/FAQ y explicación breve. Registrar si se repite o si el cliente requiere más ayuda.|Opcional según recurrencia|
|Duda operativa|Solicitar contexto, revisar módulo, responder en grupo y registrar solución.|Sí, si requiere análisis|
|Error técnico|Crear ticket, asignar técnico, pedir captura, actualizar estado y comunicar resolución.|Sí, obligatorio|
|Facturación / pagos|Registrar solicitud, validar datos internos, responder con desglose o escalar a responsable administrativo.|Sí, obligatorio|
|Cambio de plan|Crear ticket comercial, validar condiciones, confirmar reglas y actualizar módulo de facturación.|Sí, obligatorio|
|Cancelación|Crear ticket de churn, registrar motivo, escalar a account manager y definir fecha efectiva.|Sí, obligatorio|
|Feature request|Registrar como mejora, no prometer fecha, revisar en backlog.|Sí|
# **9. Vista interna requerida**
La vista interna puede ser una tabla administrativa simple. Debe permitir filtrar, asignar y cerrar tickets con rapidez.

|**Elemento**|**Requerimiento MVP**|
| :- | :- |
|Filtros|Empresa, estado, prioridad, categoría, módulo, responsable, fecha.|
|Columnas visibles|Ticket, empresa, módulo, categoría, prioridad, estado, responsable, fecha y acción.|
|Acciones|Crear ticket, editar, asignar responsable, cambiar estado, añadir nota, marcar resuelto, cerrar.|
|Campos de mejora|should\_be\_faq y should\_be\_video para convertir dudas repetidas en contenido de ayuda.|
|Permisos|Solo equipo interno de Simplia puede editar tickets.|
# **10. Relación con Tutoriales y FAQs**
El soporte MVP debe alimentar directamente la base de Tutoriales y FAQs. Cada ticket cerrado debe evaluarse como posible contenido de autoservicio.

|**Condición**|**Acción**|
| :- | :- |
|Duda aparece 3 veces o más|Agregar a FAQs.|
|Duda requiere explicación visual|Crear o actualizar video tutorial.|
|Duda revela confusión de UX|Reportar como mejora de producto.|
|Duda revela bug|Registrar incidencia técnica y hacer seguimiento.|
|Duda comercial/facturación recurrente|Agregar explicación en módulo de Facturación o FAQs.|
# **11. Migración a WhatsApp general**
Después de los primeros 20 clientes o cuando el volumen operativo lo requiera, SimpliaLeads deberá migrar desde grupos individuales a un canal oficial general de soporte por WhatsApp. No se recomienda crear un grupo con todos los clientes por privacidad, ruido y riesgo comercial.

|<p>**Recomendación crítica**</p><p>La migración debe ser hacia un número general de soporte de SimpliaLeads, no hacia un grupo general con todos los clientes.</p>|
| :- |
## **11.1 Flujo de migración**

|**Paso**|**Acción**|
| :- | :- |
|1\. Aviso|Informar en cada grupo que el soporte se centralizará en un canal oficial desde una fecha definida.|
|2\. Contacto oficial|Enviar link o número del WhatsApp general de soporte.|
|3\. Nuevo formato|Indicar que cada solicitud debe incluir empresa, módulo, problema y captura si aplica.|
|4\. Transición|Mantener grupo abierto por un periodo corto para transición.|
|5\. Archivo|Archivar grupo o dejarlo solo para anuncios estratégicos.|
|6\. Actualización interna|Cambiar support\_channels.status de active a migrated o archived.|
## **11.2 Mensaje sugerido de migración**

|<p>**Mensaje sugerido**</p><p>A partir del [fecha], centralizaremos el soporte de SimpliaLeads en nuestro canal oficial de WhatsApp. Este cambio nos permitirá responder de forma más ordenada y dar mejor seguimiento a cada solicitud. Nuevo canal de soporte: [link]. Para recibir ayuda, por favor indícanos empresa, módulo, descripción del problema y captura si aplica.</p>|
| :- |
# **12. Fase 2: chatbot de soporte y soporte por plan**
En Fase 2, SimpliaLeads deberá implementar un chatbot de soporte entrenado con Tutoriales, FAQs, documentación de facturación, definición de SQLs, guías de uso y troubleshooting básico.

|**Plan**|**Soporte dashboard**|**WhatsApp**|**Chatbot**|
| :- | :- | :- | :- |
|Menor a $499|Tutoriales, FAQs y formulario/ticket|Limitado o no incluido|Dashboard, si aplica|
|$499 o más|Tutoriales, FAQs y soporte humano|Incluido|Dashboard + WhatsApp|
|Plan superior|Soporte prioritario|Incluido con prioridad|Dashboard + WhatsApp + escalamiento|
|**Condición de escalamiento chatbot**|**Acción**|||
|No encuentra respuesta|Crear ticket o escalar a humano.|||
|Cliente insiste o reporta error|Crear ticket y pedir captura.|||
|Facturación sensible|Escalar a equipo administrativo/comercial.|||
|Cancelación o downgrade|Escalar a account manager.|||
|Bug técnico|Escalar a soporte técnico.|||
# **13. Métricas de soporte**

|**Métrica**|**Objetivo**|
| :- | :- |
|Tickets por empresa|Detectar clientes con fricción o riesgo de churn.|
|Tickets por módulo|Identificar áreas confusas del producto.|
|Tickets por categoría|Separar dudas, bugs, facturación y mejoras.|
|Tiempo promedio de primera respuesta|Medir rapidez operativa.|
|Tiempo promedio de resolución|Medir eficiencia de soporte.|
|Tickets resueltos con FAQ/video|Medir efectividad del autoservicio.|
|Dudas repetidas|Priorizar nuevos tutoriales y FAQs.|
|Tickets escalados técnico|Medir estabilidad del producto.|
|Tickets de cancelación|Detectar motivos de churn.|
# **14. Reglas de negocio críticas**

|**Regla**|**Descripción**|
| :- | :- |
|Tutoriales primero|La primera línea de soporte debe ser Tutoriales y FAQs.|
|WhatsApp no es sistema|WhatsApp sirve para comunicación, pero toda gestión relevante debe quedar en tickets.|
|Primeros 20 clientes|Tendrán grupo manual por empresa como acompañamiento MVP.|
|Privacidad|No crear un grupo general con todos los clientes. Migrar a número general de soporte.|
|Ticket obligatorio|Toda incidencia, configuración, facturación, cambio de plan o cancelación requiere ticket.|
|Sin promesas informales|No prometer desarrollos, fechas o condiciones comerciales sin revisión interna.|
|Mejora continua|Cada ticket cerrado debe evaluarse para FAQs, videos, UX o backlog.|
# **15. Plan de implementación**

|**Fase**|**Acciones**|**Resultado**|
| :- | :- | :- |
|Fase 1 - Preparación|Definir WhatsApp de soporte, responsables, categorías, estados, prioridades y tabla de tickets.|Base operativa lista.|
|Fase 2 - Creación de grupos|Crear grupo por empresa para primeros 20 clientes y enviar mensaje de bienvenida.|Canales de soporte activos.|
|Fase 3 - Operación MVP|Atender por WhatsApp, registrar tickets, resolver y cerrar con notas.|Soporte manual con trazabilidad.|
|Fase 4 - Mejora de contenido|Convertir dudas repetidas en FAQs y videos.|Reducción progresiva de soporte repetitivo.|
|Fase 5 - Migración|Migrar a WhatsApp general y archivar grupos individuales.|Soporte centralizado.|
|Fase 6 - Chatbot|Implementar chatbot entrenado con base de conocimiento.|Soporte escalable en Fase 2.|
# **16. Criterios de aceptación**
• Existe una sección de Tutoriales y FAQs disponible para clientes.

• Existe un grupo de WhatsApp por empresa para los primeros 20 clientes.

• Cada grupo tiene nombre estandarizado y mensaje de bienvenida.

• Existe una tabla interna de tickets con los campos mínimos definidos.

• El equipo puede crear, asignar, actualizar, resolver y cerrar tickets.

• Los tickets tienen categoría, prioridad, estado y responsable.

• Los casos técnicos, facturación, cambios de plan y cancelación se registran obligatoriamente.

• Cada ticket cerrado permite marcar si debe convertirse en FAQ o video.

• Existe un SLA interno básico por prioridad.

• Existe una tabla de canales de soporte para controlar grupos activos, migrados o archivados.

• Existe una política clara de migración a WhatsApp general.

• No se crea un grupo general con todos los clientes.

• El soporte WhatsApp premium para planes de $499 o más queda definido para fase posterior.

• El sistema queda preparado para integrar chatbot de soporte en Fase 2.
# **17. Definition of Done**

|<p>**MVP completo**</p><p>El sistema de soporte MVP estará listo cuando Simplia pueda operar los primeros 20 clientes con grupos de WhatsApp individuales, registrar toda solicitud relevante en una tabla interna de tickets, medir fricción por empresa/módulo, alimentar Tutoriales y FAQs con dudas reales y tener definido el camino de migración hacia WhatsApp general y chatbot de soporte.</p>|
| :- |
# **18. Recomendación final**
Para el MVP, SimpliaLeads debe priorizar cercanía sin sacrificar orden. Los grupos de WhatsApp por empresa son adecuados para los primeros 20 clientes porque permiten acompañamiento directo y aprendizaje rápido. Sin embargo, el soporte debe operar con disciplina: toda solicitud relevante se registra como ticket, toda duda repetida alimenta Tutoriales/FAQs y la migración futura debe ir hacia un WhatsApp general, no hacia un grupo compartido entre clientes.
Confidencial - SimpliaLeads
