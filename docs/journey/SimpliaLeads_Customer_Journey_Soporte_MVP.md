**SIMPLIALEADS | Customer Journey Soporte MVP**

**SIMPLIA**

**CONTROL COMERCIAL**

**Customer Journey de Soporte MVP**

Sistema de soporte para primeros clientes de SimpliaLeads

|**Producto**|**SimpliaLeads**|
| :- | :- |
|**Documento**|Customer Journey de Soporte MVP|
|**Versión**|v1.0|
|**Perfil inicial del cliente**|Gerencia|
|**Modelo de soporte MVP**|Tutoriales + FAQs, grupo de WhatsApp por empresa y ticketing interno manual|
|**Fecha**|Julio 2026|
|<p>**Resumen ejecutivo**</p><p>El soporte MVP de SimpliaLeads debe operar bajo una lógica high-touch controlada: autoservicio primero, WhatsApp por empresa para los primeros 20 clientes, registro obligatorio de tickets internos y mejora continua de tutoriales/FAQs. El objetivo es dar cercanía sin perder trazabilidad ni escalabilidad.</p>|
| :- |


# **1. Objetivo del customer journey de soporte**
Definir el recorrido completo que sigue una empresa cliente cuando necesita ayuda dentro de SimpliaLeads, desde la duda inicial hasta la resolución, cierre del caso y retroalimentación hacia Tutoriales + FAQs.

Este journey aplica al MVP, donde el soporte todavía será mayoritariamente manual y la empresa cliente tendrá inicialmente un solo perfil de usuario: Gerencia.

|<p>**Principio operativo**</p><p>WhatsApp será el canal de conversación durante el MVP, pero no será la fuente oficial de gestión. La fuente oficial será una tabla interna de tickets con estado, prioridad, responsable y resolución.</p>|
| :- |

# **2. Supuestos del modelo MVP**

|**Variable**|**Definición MVP**|
| :- | :- |
|Tipo de cliente|Empresa LATAM usando SimpliaLeads para control comercial y seguimiento de leads|
|Usuario inicial|Gerencia|
|Primeros clientes|Hasta 20 empresas con acompañamiento cercano|
|Primer nivel de soporte|Tutoriales + FAQs dentro de la plataforma|
|Canal humano MVP|Grupo de WhatsApp por empresa|
|Gestión interna|Tabla de tickets manual o semi-automatizada|
|Automatización MVP|Baja. Puede incluir link prellenado a WhatsApp y registro manual de tickets|
|Fase 2|Chatbot de soporte entrenado con Tutoriales + FAQs y WhatsApp general|
|WhatsApp premium futuro|Disponible para planes de USD 499 o más|

# **3. Journey general de soporte MVP**

|**Etapa**|**Qué vive el cliente**|**Canal**|**Tiempo esperado**|**Dueño interno**|
| :- | :- | :- | :- | :- |
|1\. Duda inicial|El cliente no entiende algo o detecta un problema|Dashboard / uso de plataforma|Inmediato|Cliente|
|2\. Autoservicio|Busca respuesta en tutoriales o FAQs|Tutoriales + FAQs|2-10 min|Cliente|
|3\. Escalamiento|Si no resuelve, escribe al grupo de WhatsApp|WhatsApp empresa|5-30 min para reportar|Cliente / Simplia|
|4\. Registro|Simplia convierte el caso relevante en ticket|Tabla interna|2-5 min|Soporte|
|5\. Clasificación|Se define categoría, prioridad y responsable|Interno|5-10 min|Soporte|
|6\. Resolución|Se responde, corrige, explica o escala|WhatsApp + interno|15 min-48 h|Soporte / Técnico / Comercial|
|7\. Cierre|Se documenta solución y estado final|Tabla interna|3-5 min|Soporte|
|8\. Aprendizaje|Se marca si debe convertirse en FAQ/video/mejora|Interno|Revisión semanal|Producto / Soporte|
|9\. Migración|Se migra de grupos a WhatsApp general|WhatsApp oficial|Mes 2-3 o al superar 20 clientes|Operaciones|
|10\. Fase 2|Chatbot responde dudas repetidas y crea tickets|Chatbot + WhatsApp|Automático|Producto|

|<p>**Journey resumido**</p><p>Cliente tiene duda -> revisa Tutoriales + FAQs -> si no resuelve, escribe al grupo de WhatsApp -> Simplia registra ticket -> se clasifica -> se resuelve o escala -> se cierra -> la duda alimenta FAQs, videos o backlog de producto.</p>|
| :- |

# **4. Etapa 1: Duda inicial**
La duda nace cuando Gerencia está usando la plataforma, revisando métricas, validando reportes, entendiendo SQLs, verificando pagos o detectando un comportamiento inesperado.

|**Tipo de duda**|**Ejemplo**|**Severidad probable**|**Debe crear ticket**|
| :- | :- | :- | :- |
|Uso básico|Dónde descargo reportes|Baja|Solo si se repite o requiere seguimiento|
|Interpretación de datos|Por qué tengo cero leads|Media|Sí|
|Facturación|Por qué tengo SQLs extra|Media|Sí|
|Configuración|Quiero cambiar mi embudo|Media/Alta|Sí|
|Error técnico|No carga el dashboard|Alta|Sí, obligatorio|
|Comercial|Quiero cambiar de plan|Media|Sí|
|Cancelación|Quiero cancelar|Alta comercial|Sí, obligatorio|

|**Semana del cliente**|**Solicitudes esperadas por cliente**|**Lectura operativa**|
| :- | :- | :- |
|Semana 1|3-5|Etapa de mayor fricción. Dudas de navegación, datos y uso básico.|
|Semana 2|2-3|El cliente empieza a entender el sistema, pero surgen dudas de interpretación.|
|Semana 3|1-2|Dudas más específicas o de configuración.|
|Semana 4|0-2|Soporte debería bajar si Tutoriales + FAQs funcionan.|

|<p>**Cálculo primer mes**</p><p>Para 20 clientes se deben esperar aproximadamente 120 a 240 solicitudes de soporte durante el primer mes. Esto exige ticketing desde el día uno.</p>|
| :- |

# **5. Etapa 2: Autoservicio con Tutoriales + FAQs**
El primer intento de resolución debe ocurrir dentro del módulo de Tutoriales + FAQs. El objetivo no es bloquear el soporte humano, sino reducir preguntas repetitivas y enseñar al cliente a resolver dudas simples por sí mismo.

|**Elemento**|**Uso esperado**|
| :- | :- |
|Tutoriales por módulo|Explicar el uso de dashboard, reportes, seguimiento, conversaciones, facturación y SQLs.|
|FAQs por categoría|Responder preguntas comunes sobre datos en cero, filtros, fechas, reportes y soporte.|
|Problemas comunes|Dar pasos concretos antes de contactar soporte.|
|Botón Contactar soporte|Disponible si el cliente no resuelve con tutoriales/FAQs.|

|**Métrica**|**Objetivo MVP**|
| :- | :- |
|Dudas resueltas por Tutoriales + FAQs|40-60%|
|Dudas que pasan a WhatsApp|40-60%|
|Tiempo promedio de autoservicio|2-10 min|
|Videos clave vistos por cliente|3-5 videos durante primera semana|

|<p>**Respuesta estándar de soporte**</p><p>Te comparto el tutorial correspondiente. Revísalo y, si la duda continúa, lo revisamos contigo por este canal.</p>|
| :- |

# **6. Etapa 3: Escalamiento por WhatsApp**
Durante el MVP, los primeros 20 clientes tendrán un grupo manual de WhatsApp por empresa. Este canal da confianza y cercanía, pero debe operar con reglas claras para evitar desorden.

|**Elemento**|**Definición**|
| :- | :- |
|Nombre del grupo|SimpliaLeads | [Nombre Empresa]|
|Participante cliente|Gerencia y máximo 1-2 usuarios adicionales si son necesarios|
|Participantes Simplia|Account Manager, soporte operativo y técnico solo si aplica|
|Uso permitido|Dudas de uso, datos, facturación, reportes, errores, configuración y soporte general|
|Uso no permitido|Soporte 24/7, solicitudes fuera de alcance, cambios técnicos sin revisión, decisiones comerciales informales|

|<p>**Mensaje inicial del grupo**</p><p>Hola equipo, este será el canal de soporte inicial de SimpliaLeads para [Empresa]. Para ayudarlos más rápido, cuando reporten una duda indiquen: módulo, descripción breve, captura si aplica y urgencia. La mayoría de dudas de uso también están disponibles en Tutoriales y FAQs dentro de la plataforma.</p>|
| :- |

|**Tipo de solicitud**|**Tiempo de primera respuesta recomendado**|
| :- | :- |
|Duda simple|2-6 horas hábiles|
|Problema operativo|Menos de 24 horas hábiles|
|Error crítico|Mismo día hábil|
|Cambio comercial o facturación|24-48 horas hábiles|

# **7. Etapa 4: Registro interno del ticket**
Cada caso relevante debe registrarse como ticket. El objetivo es tener trazabilidad, medir fricción, asignar responsables y convertir dudas frecuentes en mejoras del producto.

|**Debe convertirse en ticket**|**No necesariamente debe convertirse en ticket**|
| :- | :- |
|Error técnico|Mensajes de gracias o confirmación|
|Problema de datos o métricas|Pregunta respondida en menos de 3 minutos con link a tutorial|
|Facturación, pago o SQLs extra|Interacción sin acción requerida|
|Cambio de plan o cancelación|Confirmación de que el cliente ya resolvió|
|Solicitud de configuración|Conversación social o administrativa menor|
|Cualquier caso que requiera seguimiento||

|**Acción**|**Tiempo estimado**|
| :- | :- |
|Crear ticket simple|2-3 min|
|Crear ticket con contexto/captura|5-7 min|
|Clasificar ticket|2-5 min|
|Asignar responsable|1-2 min|

# **8. Etapa 5: Clasificación del ticket**

|**Categoría**|**Ejemplo**|
| :- | :- |
|Uso de plataforma|No sabe usar un módulo|
|Datos / métricas|No entiende números o ve datos en cero|
|Reportes|Duda descargando o leyendo reportes|
|Facturación|Fecha de pago, SQLs extra, plan actual|
|Pagos|Comprobante, estado de pago, validación manual|
|Cambio de plan|Upgrade o downgrade|
|Cancelación|Solicitud de baja|
|Error técnico|Bug, caída o fallo|
|Configuración|Cambio de embudo, estados, contexto o reglas|
|Feature request|Solicitud de mejora futura|

|**Prioridad**|**Definición**|**SLA recomendado**|
| :- | :- | :- |
|P0 - Crítico|El cliente no puede usar la plataforma o está bloqueado injustamente|Mismo día hábil|
|P1 - Alto|Afecta operación, datos o conversaciones importantes|<24 h hábiles|
|P2 - Medio|Duda funcional, facturación normal o solicitud de revisión|24-48 h hábiles|
|P3 - Bajo|Mejora, duda menor o solicitud no urgente|48-72 h hábiles|

# **9. Etapa 6: Resolución**

|**Tipo de caso**|**Responsable**|**Resolución esperada**|**Tiempo interno estimado**|
| :- | :- | :- | :- |
|Duda básica|Soporte|Link a tutorial + explicación breve|5-10 min|
|Duda de datos|Soporte / implementación|Explicación con contexto o revisión de filtros|15-30 min|
|Facturación|Administración / account manager|Validación de plan, SQLs o pago|15-30 min|
|Cambio de plan|Account manager|Solicitud registrada y aprobada/rechazada/programada|20-40 min|
|Error técnico simple|Técnico|Corrección o workaround|30-60 min|
|Error técnico complejo|Técnico / producto|Investigación, corrección y seguimiento|2-6 h|
|Cancelación|Account manager / gerencia|Retención, baja programada o cierre administrativo|30-60 min|

|<p>**Regla de comunicación**</p><p>La resolución se comunica por WhatsApp, pero la solución definitiva debe quedar documentada en el ticket interno.</p>|
| :- |

# **10. Etapa 7: Cierre del ticket**
Un ticket no debe cerrarse únicamente porque ya se respondió por WhatsApp. Debe cerrarse cuando existe una solución registrada y el cliente recibió una respuesta clara.

|**Campo de cierre**|**Descripción**|
| :- | :- |
|Solución aplicada|Qué se hizo o qué se explicó|
|Responsable|Persona que resolvió o cerró el caso|
|Fecha de resolución|Momento de resolución operativa|
|Respuesta al cliente|Confirmación de que se comunicó por WhatsApp u otro canal|
|Debe ser FAQ|Sí/No según recurrencia|
|Debe ser video|Sí/No si requiere explicación visual|
|Revela bug o UX issue|Sí/No para backlog de producto|

|**Estado**|**Uso**|
| :- | :- |
|Nuevo|Ticket creado, sin revisión|
|En revisión|Alguien de Simplia lo está revisando|
|Esperando cliente|Falta información o captura del cliente|
|Escalado técnico|Requiere intervención técnica|
|Escalado comercial|Requiere decisión comercial, facturación o cuenta|
|Resuelto|Solución entregada al cliente|
|Cerrado|Caso archivado con notas completas|

# **11. Etapa 8: Aprendizaje y mejora continua**
El soporte MVP debe producir aprendizaje de producto. Cada semana se revisan tickets para mejorar FAQs, tutoriales, onboarding, UX y backlog técnico.

|**Pregunta semanal**|**Acción**|
| :- | :- |
|¿Se repitió 3 o más veces?|Crear o actualizar FAQ|
|¿Requiere explicación visual?|Crear video corto o tutorial|
|¿Es un problema de UX?|Crear mejora de producto|
|¿Es un bug?|Pasar a backlog técnico|
|¿Es problema comercial o de expectativa?|Ajustar ventas, onboarding o documentación|
|¿Es problema de datos o configuración?|Actualizar checklist interno de implementación|

|**Métrica**|**Objetivo MVP**|
| :- | :- |
|Dudas repetidas transformadas en FAQ/video|20-30%|
|Reducción de tickets básicos después de semana 2|30-50%|
|Tickets resueltos con tutorial existente|30-50%|
|Tickets escalados a técnico|Controlar y reducir por estabilidad|

# **12. Cálculo operativo para primeros 20 clientes**

|**Semana**|**Tickets por cliente**|**Tickets esperados para 20 clientes**|
| :- | :- | :- |
|Semana 1|3-5|60-100|
|Semana 2|2-3|40-60|
|Semana 3|1-2|20-40|
|Semana 4|0-2|0-40|
|Total mes 1|6-12|120-240|

|**Categoría**|**% esperado**|**Tickets esperados en 20 clientes**|
| :- | :- | :- |
|Uso de plataforma|35%|42-84|
|Datos / métricas|20%|24-48|
|Facturación / pagos|15%|18-36|
|Configuración|10%|12-24|
|Error técnico|10%|12-24|
|Comercial / plan / cancelación|10%|12-24|

|**Escenario**|**Tickets**|**Tiempo promedio por ticket**|**Horas soporte primer mes**|
| :- | :- | :- | :- |
|Eficiente|120|20 min|40 h|
|Medio|180|25 min|75 h|
|Pesado|240|30 min|120 h|

|<p>**Lectura operativa**</p><p>Para los primeros 20 clientes, solo soporte puede consumir entre 40 y 120 horas durante el primer mes. Por eso, la disciplina de tickets y el uso de tutoriales/FAQs no es opcional.</p>|
| :- |

# **13. Tabla interna de tickets sugerida**

|**Campo**|**Tipo sugerido**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador interno del ticket|
|ticket\_number|text|Código visible, ejemplo SUP-000123|
|company\_id|uuid|Empresa asociada|
|company\_name|text|Nombre de empresa|
|contact\_name|text|Contacto que reporta|
|contact\_phone|text|WhatsApp del contacto|
|source\_channel|text|whatsapp\_group / whatsapp\_general / dashboard / internal|
|module|text|Módulo relacionado|
|category|text|Tipo de solicitud|
|priority|text|P0 / P1 / P2 / P3|
|status|text|nuevo / en revisión / esperando cliente / escalado / resuelto / cerrado|
|title|text|Resumen corto del caso|
|description|text|Descripción completa|
|attachment\_url|text|Captura o archivo adjunto|
|assigned\_to|text|Responsable interno|
|resolution\_notes|text|Solución aplicada|
|should\_be\_faq|boolean|Debe convertirse en FAQ|
|should\_be\_video|boolean|Debe convertirse en tutorial/video|
|created\_at|timestamp|Fecha de creación|
|resolved\_at|timestamp|Fecha de resolución|
|closed\_at|timestamp|Fecha de cierre|

# **14. Tabla de canales de soporte sugerida**

|**Campo**|**Tipo sugerido**|**Descripción**|
| :- | :- | :- |
|id|uuid|ID del canal|
|company\_id|uuid|Empresa asociada|
|channel\_type|text|whatsapp\_group / whatsapp\_general / dashboard|
|group\_name|text|Nombre del grupo|
|group\_link|text|Link del grupo si aplica|
|status|text|active / migrated / archived|
|assigned\_owner|text|Responsable de Simplia|
|created\_at|timestamp|Fecha de creación|
|migrated\_at|timestamp|Fecha de migración|
|notes|text|Notas internas|

# **15. Migración a WhatsApp general**
La migración no debe ser hacia un grupo con todos los clientes. Debe ser hacia un número oficial de soporte SimpliaLeads. Esto protege la privacidad, reduce ruido y centraliza la operación.

|**Señal para migrar**|**Criterio**|
| :- | :- |
|Número de clientes|Más de 20 empresas activas|
|Madurez de FAQs|Tutoriales + FAQs resuelven una parte relevante de dudas básicas|
|Ticketing estable|Todas las solicitudes relevantes ya se registran internamente|
|Volumen controlado|Tickets básicos bajan después de primeras semanas|
|Capacidad del equipo|Soporte puede responder desde canal centralizado|

|**Etapa de migración**|**Acción**|
| :- | :- |
|Aviso|Comunicar que el soporte se centralizará en un número oficial|
|Transición|Mantener grupo y WhatsApp general conviviendo durante 2 semanas|
|Nuevo canal|Cliente escribe al número oficial indicando empresa, módulo y problema|
|Ticketing|Cada caso se registra en la tabla interna|
|Cierre|El grupo por empresa se archiva o queda solo para temas estratégicos|

|<p>**Mensaje de migración sugerido**</p><p>A partir del [fecha], centralizaremos el soporte de SimpliaLeads en nuestro canal oficial de WhatsApp. Esto nos permitirá dar mejor seguimiento y responder de forma más ordenada. Este grupo quedará activo solo para temas estratégicos o avisos importantes.</p>|
| :- |

# **16. Fase 2: Chatbot de soporte**
La fase 2 debe usar como base todo el contenido de Tutoriales + FAQs, la documentación de facturación, la definición de SQLs y los tickets resueltos del MVP.

|**Plan**|**Tutoriales/FAQs**|**Chatbot dashboard**|**WhatsApp soporte**|
| :- | :- | :- | :- |
|Menor a USD 499|Sí|Sí|Limitado o por formulario|
|USD 499 o más|Sí|Sí|Sí|
|Plan alto / enterprise|Sí|Sí|Prioritario|

|**Condición de escalamiento del chatbot**|**Acción**|
| :- | :- |
|No sabe responder|Crear ticket o escalar a humano|
|Cliente reporta bug|Crear ticket técnico|
|Cliente pide cancelar|Escalar a account manager|
|Cliente quiere cambiar plan|Crear solicitud comercial|
|Problema de pago|Escalar a facturación|
|Cliente molesto o reclamo|Escalar a humano|
|Baja confianza en respuesta|Ofrecer contacto con soporte|

# **17. Métricas principales de soporte**

|**Métrica**|**Uso operativo**|
| :- | :- |
|% de dudas resueltas sin intervención humana|North Star Metric de soporte|
|Tickets por empresa|Detectar clientes con fricción alta|
|Tickets por módulo|Detectar módulos confusos|
|Tickets por categoría|Separar dudas, bugs, facturación y configuración|
|Tiempo de primera respuesta|Medir velocidad de soporte|
|Tiempo de resolución|Medir eficiencia real|
|Tickets resueltos con tutorial|Medir valor de autoservicio|
|Dudas repetidas|Priorizar FAQs/videos|
|Tickets escalados técnico|Medir estabilidad del producto|
|Cancelaciones iniciadas desde soporte|Detectar riesgo comercial|

|**Fase**|**Meta de autoservicio**|
| :- | :- |
|Inicio MVP|20-30%|
|Después de 1 mes|40-50%|
|Fase 2 con chatbot|60-75%|

# **18. Criterios de aceptación del MVP**
**•** Existe una sección de Tutoriales + FAQs antes de contactar soporte.

**•** Cada empresa dentro de los primeros 20 clientes tiene un grupo manual de WhatsApp.

**•** El grupo tiene reglas claras de uso y mensaje de bienvenida.

**•** Existe una tabla interna de tickets.

**•** Cada ticket tiene categoría, prioridad, estado y responsable.

**•** Los casos relevantes de WhatsApp se registran como tickets.

**•** Los tickets pueden cerrarse con notas de resolución.

**•** Cada ticket cerrado puede marcarse como futuro FAQ o video.

**•** Existen SLAs internos por prioridad.

**•** Existe una política de migración futura a WhatsApp general.

**•** Existe una definición clara para fase 2 con chatbot.

**•** El equipo puede medir volumen, categoría y tiempo de resolución de soporte.
# **19. Definition of Done**

|<p>**MVP listo**</p><p>El customer journey de soporte MVP está implementado cuando el cliente puede intentar resolver dudas con Tutoriales + FAQs, escalar por WhatsApp si no resuelve, y Simplia puede registrar, clasificar, resolver, cerrar y aprender de cada caso mediante una tabla interna de tickets.</p>|
| :- |

# **20. Conclusión operativa**
Para SimpliaLeads, el soporte MVP debe ser cercano pero disciplinado. Los grupos de WhatsApp por empresa son adecuados para los primeros 20 clientes porque generan confianza y permiten aprender rápido. Sin embargo, sin ticketing interno, el soporte se vuelve invisible, repetitivo e imposible de escalar.

La arquitectura correcta es: autoservicio primero, WhatsApp como canal humano inicial, ticketing como fuente de verdad y mejora continua de FAQs/videos. Esta base permite migrar luego hacia WhatsApp general y chatbot de soporte para planes superiores.
Documento interno de producto y operaciones - Simplia
