SimpliaLeads | Implementación módulo Tutoriales y FAQs MVP

**SIMPLIALEADS**

Documento formal de implementación

**Módulo de Tutoriales y FAQs - MVP**

Centro de Ayuda para clientes de SimpliaLeads, diseñado para reducir soporte manual, estandarizar la alta de clientes y cubrir el uso de la plataforma mediante videos y FAQs estructuradas.

|**Versión**|1\.0|
| :- | :- |
|**Producto**|SimpliaLeads|
|**Módulo**|Tutoriales y FAQs / Centro de Ayuda|
|**Fase**|MVP|
|**Usuario objetivo**|Gerencia de la empresa cliente|

**Principio de implementación**

El módulo debe ser simple, estático y útil. La prioridad del MVP no es construir una experiencia interactiva compleja, sino crear una biblioteca clara de videos y FAQs que resuelva la mayoría de dudas iniciales y reduzca dependencia del soporte por WhatsApp.


# **Índice de contenido**
- 1. Objetivo del módulo
- 2. Alcance del MVP
- 3. Principios de experiencia de usuario
- 4. Layout general del módulo
- 5. Estructura de secciones
- 6. Videos mínimos requeridos
- 7. FAQs mínimas del MVP
- 8. Flujos principales del cliente
- 9. Requerimientos funcionales
- 10. Modelo de datos recomendado
- 11. Eventos y métricas
- 12. Criterios de aceptación
- 13. Definition of Done
- 14. Fase 2 recomendada


# **1. Objetivo del módulo**
Implementar un módulo de Centro de Ayuda dentro de SimpliaLeads que permita a Gerencia aprender a usar la plataforma, interpretar los dashboards, resolver dudas recurrentes y contactar soporte solo cuando los tutoriales y FAQs no resuelvan el problema.

El objetivo operativo del MVP es reducir la carga de soporte manual durante las primeras semanas de uso y estandarizar la alta de clientes con contenido reutilizable.

|**Objetivo**|**Descripción**|**Impacto esperado**|
| :- | :- | :- |
|Reducir soporte básico|Evitar que preguntas repetitivas lleguen al grupo de WhatsApp.|Menos tickets por dudas simples.|
|Estandarizar explicación|Asegurar que todos los clientes reciban la misma explicación de la plataforma.|Mejor onboarding y menor variación operativa.|
|Acelerar adopción|Dar una ruta clara de videos para el primer uso.|Cliente entiende el dashboard más rápido.|
|Preparar fase 2|Crear base de conocimiento que luego alimente un chatbot de soporte.|Menor dependencia humana futura.|

# **2. Alcance del MVP**
El MVP debe ser una sección estática y administrable. No se requiere una experiencia interactiva avanzada, seguimiento complejo de progreso ni chatbot dentro de esta fase.
## **2.1 Incluido en MVP**
- Página visible dentro del dashboard llamada Centro de Ayuda o Tutoriales y FAQs.
- Sección “Empieza aquí” con la ruta mínima de aprendizaje.
- Biblioteca de videos mínimos requeridos.
- FAQs agrupadas por categoría.
- Botón de contacto a soporte por WhatsApp con mensaje prellenado.
- Diseño consistente con el dashboard actual de SimpliaLeads.
- Estructura de datos simple para administrar videos y FAQs desde tabla o CMS básico.
- Eventos básicos para medir uso del módulo.
## **2.2 Excluido del MVP**
- Chatbot de soporte dentro del módulo.
- Quizzes, certificaciones o LMS completo.
- Personalización avanzada por usuario.
- Progreso interactivo obligatorio.
- Comentarios por video o votaciones complejas.
- Búsqueda semántica avanzada.
- Automatizaciones de soporte complejas.
# **3. Principios de experiencia de usuario**

|**Principio**|**Aplicación práctica**|
| :- | :- |
|Videos primero|La primera respuesta a dudas de uso debe ser un video claro y corto.|
|FAQs después|Las FAQs resuelven preguntas puntuales, especialmente errores comunes y definiciones.|
|Soporte al final|El contacto por WhatsApp debe aparecer después de guiar al cliente a contenido de ayuda.|
|Ruta clara|El usuario debe saber exactamente qué videos ver para empezar.|
|Lenguaje ejecutivo|El contenido debe hablarle a Gerencia, no a un usuario técnico.|
|Cero complejidad innecesaria|Para MVP, evitar funcionalidades que requieran mucha administración interna.|

# **4. Layout general del módulo**
El módulo debe seguir la estética actual de SimpliaLeads: cards, botones claros, secciones con bordes suaves, jerarquía visual limpia y navegación por bloques.
## **4.1 Estructura de pantalla recomendada**

|**Sección**|**Descripción funcional**|
| :- | :- |
|Header|Título “Centro de Ayuda” y subtítulo explicativo.|
|Buscador simple|Campo para buscar por módulo, tema o palabra clave. Puede ser opcional si retrasa el MVP.|
|Empieza aquí|Bloque destacado con los videos iniciales obligatorios.|
|Tutoriales por módulo|Cards de videos ordenadas según el dashboard.|
|FAQs por categoría|Acordeones o listas agrupadas por temas.|
|Contactar soporte|Bloque final con WhatsApp y mensaje prellenado.|

## **4.2 Wireframe textual**
**Centro de Ayuda**\
Aprende a usar SimpliaLeads con videos cortos, FAQs y soporte guiado.\
\
[Buscador: Buscar tutoriales, FAQs o módulos]\
\
[Card destacada: Empieza aquí]\
\- Bienvenida\
\- Navegación, filtros y exportación\
\- Estrategia\
\- Seguimiento\
\- Conversaciones\
\- Facturación y SQLs\
\- Soporte\
\
[Tutoriales por módulo]\
Cards de videos con título, descripción, duración, módulo y prioridad.\
\
[Preguntas frecuentes]\
Acordeones por categoría.\
\
[¿Necesitas ayuda?]\
Botón: Contactar soporte por WhatsApp
# **5. Estructura de secciones**
## **5.1 Sección: Empieza aquí**
Esta sección debe estar arriba de todo y debe orientar al cliente durante su primer uso de la plataforma. La ruta recomendada debe estar predefinida para evitar que el usuario no sepa por dónde empezar.

|**Orden**|**Video**|**Propósito**|
| :- | :- | :- |
|1|Bienvenida a SimpliaLeads|Entender qué es la plataforma y cómo se debe usar.|
|2|Acceso, navegación, filtros y exportación|Aprender a moverse por el dashboard.|
|3|Cómo leer Estrategia|Entender la salud comercial general.|
|4|Cómo usar Seguimiento|Saber qué leads requieren acción humana.|
|5|Cómo revisar Conversaciones|Auditar el historial de leads.|
|6|Facturación, planes y SQLs|Entender consumo, pagos y posibles cargos extra.|
|7|Soporte y problemas comunes|Saber cómo pedir ayuda correctamente.|

## **5.2 Sección: Tutoriales por módulo**
Cada módulo del dashboard debe tener su tutorial asociado. La visualización recomendada es mediante cards con duración, prioridad y botón “Ver tutorial”.

|**Campo de card**|**Descripción**|
| :- | :- |
|Título|Nombre claro del tutorial.|
|Descripción|Una línea que explique qué aprende el cliente.|
|Duración|Tiempo estimado del video.|
|Módulo|Área del dashboard relacionada.|
|Prioridad|Crítica, alta o media.|
|CTA|Botón “Ver tutorial”.|

## **5.3 Sección: FAQs**
Las FAQs deben estar organizadas por categorías y presentarse como acordeones o listas desplegables. No se recomienda una página larga sin agrupación, porque aumenta la fricción de búsqueda.
## **5.4 Sección: Contactar soporte**
El bloque de soporte debe aparecer al final, para reforzar el comportamiento esperado: primero revisar tutoriales y FAQs, luego escalar a soporte si la duda continúa.

Texto recomendado: “¿No encontraste lo que buscabas? Revisa primero los tutoriales y FAQs. Si tu duda continúa, contáctanos por WhatsApp.”
# **6. Videos mínimos requeridos**
El MVP debe contar con 12 videos mínimos. Estos videos cubren el uso funcional del dashboard, facturación, soporte y problemas comunes. La duración total estimada es de 51 a 63 minutos.

|**#**|**Video**|**Duración**|**Prioridad**|**Contenido mínimo**|
| :- | :- | :- | :- | :- |
|1|Bienvenida a SimpliaLeads|2-3 min|Crítica|Qué es la plataforma, qué problema resuelve, módulos principales y rol de Gerencia.|
|2|Acceso, navegación, filtros y exportación|4-5 min|Crítica|Login, barra superior, módulos, filtros, fechas, actualizar, exportar y salir.|
|3|Cómo leer Estrategia|4-5 min|Crítica|Total leads, calificados, citas, ventas, conversión, ganancias y datos en cero.|
|4|Cómo leer Embudo|4-5 min|Alta|Embudo orgánico, calificación, conversión a cita, venta y cuellos de botella.|
|5|Cómo usar Operación|4-5 min|Alta|Tiempo de respuesta, leads sin respuesta, responsables y desempeño operativo.|
|6|Cómo usar Seguimiento|5-6 min|Crítica|Cola diaria, seguimiento humano, citas, cambio de estado y venta manual.|
|7|Cómo revisar Conversaciones|5-6 min|Crítica|Listado, búsqueda, historial, estado, canal, producto, URL y auditoría.|
|8|Cómo leer Rendimiento Humano|4-5 min|Media|Citas por humano, ventas, total vendido, ticket promedio y conversión.|
|9|Cómo leer Tendencias y Calidad|6-7 min|Alta|Origen, campañas, motivos de descalificación, puntaje, leads calientes/fríos.|
|10|Cómo descargar y usar Reportes|4-5 min|Alta|Tipos de reportes, formatos, exportación y uso en reuniones internas.|
|11|Facturación, planes y SQLs|5-6 min|Crítica|Plan, pago, ciclo, SQLs incluidos/usados/restantes/extra, cambios y cancelación.|
|12|Soporte y problemas comunes|4-5 min|Crítica|Cómo pedir ayuda, WhatsApp, capturas, urgencia, tiempos y ticket interno.|

## **6.1 Guion mínimo por video**
Cada video debe seguir una estructura uniforme para que el cliente aprenda rápido y para que el equipo de Simplia pueda producirlos con consistencia.

- Introducción: qué problema resuelve este módulo o función.
- Ubicación: dónde encontrarlo dentro del dashboard.
- Lectura principal: qué métricas o campos revisar.
- Acción esperada: qué debe hacer Gerencia después de revisar esa pantalla.
- Errores comunes: qué significa ver datos en cero o vacíos.
- Cierre: cuándo consultar FAQs o soporte.
# **7. FAQs mínimas del MVP**
Las FAQs deben resolver dudas puntuales y repetitivas. Cada pregunta debe ser breve, responder con lenguaje directo y, cuando aplique, enlazar al video correspondiente.
## **Acceso y navegación**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Dónde ingreso a SimpliaLeads?|Desde el link enviado por el equipo de Simplia durante la activación.|
|¿Qué hago si no puedo entrar?|Verifica correo, contraseña y conexión. Si el problema continúa, contacta soporte.|
|¿Qué significa “Datos en vivo + historial”?|Que el dashboard combina información actual con registros históricos disponibles.|

## **Filtros y fechas**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Por qué cambian los números cuando cambio la fecha?|Porque las métricas se recalculan según el periodo seleccionado.|
|¿Qué significa “Todos los canales”?|Que estás viendo información consolidada de todos los canales conectados.|
|¿Por qué no veo datos?|Puede ser por rango de fechas, canal seleccionado, falta de leads o integración pendiente.|

## **Estrategia y embudo**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Qué significa lead calificado?|Es un lead que cumple los criterios comerciales definidos para tu negocio.|
|¿Qué significa conversión a cita?|Es el porcentaje de leads que avanzan hasta una cita agendada.|
|¿Por qué mi embudo aparece vacío?|Porque no hay leads en el periodo filtrado o aún no avanzan por las etapas configuradas.|

## **Operación y seguimiento**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Qué es la cola de trabajo diaria?|Es la lista de leads que requieren acción humana para avanzar.|
|¿Qué hago con un lead en seguimiento humano?|Revisarlo, contactar al prospecto si aplica y actualizar su estado.|
|¿Qué significa lead sin respuesta?|Un lead donde hubo interacción del cliente pero no se registró una respuesta posterior.|

## **Conversaciones**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Para qué sirve Conversaciones?|Para revisar el historial completo de interacción con cada lead.|
|¿Cómo busco un lead?|Por nombre, número, ID u otro dato disponible.|
|¿Cuándo debo revisar una conversación?|Cuando necesitas auditar un caso, resolver una duda o validar historial antes de actuar.|

## **Reportes**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Qué reporte debe usar Gerencia?|El Reporte Gerencial.|
|¿Qué reporte uso para revisar calidad de leads?|El Reporte Calidad Leads.|
|¿Puedo exportar información?|Sí, desde el botón Exportar en los módulos disponibles.|

## **Facturación y SQLs**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Qué es un SQL?|Un lead que cumple los criterios comerciales configurados y es apto para seguimiento o conversión.|
|¿Dónde veo cuántos SQLs me quedan?|En el módulo de Facturación.|
|¿Qué pasa si supero mis SQLs incluidos?|Los SQLs adicionales se calculan como cargo extra estimado para el ciclo actual.|
|¿Puedo cambiar de plan?|Sí. En el MVP, el cambio se solicita desde Facturación y Simplia lo valida internamente.|
|¿Puedo cancelar mi suscripción?|Sí. La cancelación se solicita desde Facturación y se procesa según condiciones del ciclo vigente.|

## **Soporte**

|**Pregunta**|**Respuesta**|
| :- | :- |
|¿Cuál es el primer paso si tengo una duda?|Revisar el tutorial o FAQ correspondiente.|
|¿Cuándo debo escribir por WhatsApp?|Cuando no encuentres respuesta en Tutoriales o FAQs, o ante un problema técnico/administrativo.|
|¿Qué debo enviar al pedir soporte?|Empresa, módulo, descripción del problema, captura si aplica y urgencia.|
|¿Qué pasa con mi solicitud de soporte?|Simplia la registra internamente como ticket si requiere seguimiento.|

# **8. Flujos principales del cliente**
## **8.1 Flujo de primer uso**
1. Cliente entra al Centro de Ayuda después de la reunión de alta.
1. Visualiza la sección “Empieza aquí”.
1. Mira los videos iniciales en orden sugerido.
1. Ingresa al dashboard y usa filtros, fechas y módulos principales.
1. Consulta FAQs si aparece una duda puntual.
1. Contacta soporte solo si la duda continúa.
## **8.2 Flujo de duda funcional**
1. Cliente detecta una duda de uso.
1. Busca el video del módulo correspondiente.
1. Revisa la FAQ asociada.
1. Si la duda persiste, usa el botón Contactar soporte.
1. WhatsApp se abre con mensaje prellenado.
1. Simplia registra ticket si el caso requiere seguimiento.
## **8.3 Flujo de soporte desde Centro de Ayuda**
El botón de soporte debe abrir WhatsApp con un mensaje estructurado. El objetivo es que el cliente entregue contexto desde el primer contacto.

Mensaje sugerido: “Hola, necesito soporte con SimpliaLeads. Empresa: [empresa]. Módulo: [módulo]. Problema: [descripción]. Urgencia: [baja/media/alta].”
# **9. Requerimientos funcionales**

|**ID**|**Requerimiento**|
| :- | :- |
|RF-01|El usuario debe poder acceder al Centro de Ayuda desde el dashboard.|
|RF-02|El módulo debe mostrar una sección “Empieza aquí”.|
|RF-03|El módulo debe mostrar 12 videos mínimos con título, descripción, duración, módulo y prioridad.|
|RF-04|El usuario debe poder abrir cada video desde una card.|
|RF-05|Las FAQs deben estar agrupadas por categoría.|
|RF-06|Debe existir botón de contacto a soporte.|
|RF-07|El botón de soporte debe abrir WhatsApp con mensaje prellenado.|
|RF-08|El equipo interno debe poder actualizar videos y FAQs sin tocar código pesado.|
|RF-09|El módulo debe registrar eventos básicos de uso.|
|RF-10|El diseño debe ser responsive y consistente con la interfaz actual.|

# **10. Modelo de datos recomendado**
Para MVP, se recomienda manejar videos y FAQs desde tablas simples en Supabase o una fuente equivalente. Esto permite actualizar contenido sin depender de despliegues frecuentes.
## **10.1 Tabla: tutorial\_videos**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador del video.|
|title|text|Título visible del tutorial.|
|description|text|Descripción corta.|
|module|text|Módulo relacionado.|
|priority|text|critical / high / medium / low.|
|duration\_minutes|numeric|Duración estimada.|
|video\_url|text|URL del video embebido.|
|thumbnail\_url|text|Imagen miniatura opcional.|
|display\_order|integer|Orden de aparición.|
|is\_start\_here|boolean|Define si aparece en la sección inicial.|
|is\_active|boolean|Permite ocultar o activar el video.|
|created\_at|timestamp|Fecha de creación.|
|updated\_at|timestamp|Última actualización.|

## **10.2 Tabla: faq\_items**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador de FAQ.|
|category|text|Categoría de la pregunta.|
|question|text|Pregunta visible.|
|answer|text|Respuesta.|
|related\_module|text|Módulo relacionado.|
|related\_video\_id|uuid|Video asociado opcional.|
|display\_order|integer|Orden dentro de la categoría.|
|is\_active|boolean|Permite ocultar o activar la FAQ.|
|created\_at|timestamp|Fecha de creación.|
|updated\_at|timestamp|Última actualización.|

## **10.3 Tabla: help\_center\_events**

|**Campo**|**Tipo**|**Descripción**|
| :- | :- | :- |
|id|uuid|Identificador del evento.|
|company\_id|uuid|Empresa que realizó la acción.|
|user\_id|uuid|Usuario asociado.|
|event\_name|text|Nombre del evento.|
|metadata|jsonb|Información adicional.|
|created\_at|timestamp|Fecha del evento.|

# **11. Eventos y métricas**

|**Evento**|**Descripción**|
| :- | :- |
|help\_center\_viewed|Cliente abrió el Centro de Ayuda.|
|tutorial\_video\_clicked|Cliente abrió un video.|
|faq\_category\_opened|Cliente abrió una categoría de FAQ.|
|faq\_item\_opened|Cliente abrió una pregunta específica.|
|support\_contact\_clicked|Cliente hizo clic en contactar soporte.|
|billing\_tutorial\_clicked|Cliente abrió tutorial de facturación.|
|support\_tutorial\_clicked|Cliente abrió tutorial de soporte.|

## **11.1 Métricas de éxito**

|**Métrica**|**Meta MVP**|
| :- | :- |
|Clientes que abren Centro de Ayuda en la primera semana|70%+|
|Clientes que ven videos iniciales|60%+|
|Dudas básicas resueltas sin WhatsApp|40%-60%|
|Tickets repetidos reducidos después de 1 mes|30%-50%|
|Videos más vistos identificados|Sí|
|FAQs más abiertas identificadas|Sí|
|Dudas convertidas en nuevos videos/FAQs|Revisión semanal|

# **12. Criterios de aceptación**
- El módulo aparece dentro del dashboard y es accesible para Gerencia.
- La sección “Empieza aquí” muestra la ruta de aprendizaje inicial.
- Los 12 videos mínimos están cargados y son reproducibles.
- Cada video tiene título, descripción, duración, módulo y prioridad.
- Las FAQs están agrupadas por categoría.
- El usuario puede contactar soporte desde el módulo.
- El botón de soporte abre WhatsApp con mensaje prellenado.
- El diseño es consistente con SimpliaLeads.
- El equipo puede actualizar contenido sin despliegue complejo.
- Se registran eventos básicos de uso.
# **13. Definition of Done**
- Página de Centro de Ayuda implementada en ambiente productivo o staging aprobado.
- Videos mínimos cargados con URLs válidas.
- FAQs mínimas cargadas y revisadas.
- Botón de WhatsApp probado con mensaje prellenado.
- Eventos básicos validados en logs o tabla de eventos.
- Contenido revisado por producto/operación.
- Diseño aprobado visualmente contra el dashboard existente.
- Pruebas realizadas en desktop y mobile.
- No existen links rotos en videos o soporte.
- El equipo de soporte conoce el flujo: tutorial primero, FAQ después, WhatsApp al final.
# **14. Fase 2 recomendada**
La fase 2 debe evolucionar el Centro de Ayuda hacia una base de conocimiento más automatizada y conectada con soporte.

|**Funcionalidad fase 2**|**Valor esperado**|
| :- | :- |
|Chatbot de soporte|Responder dudas usando Tutoriales y FAQs como base de conocimiento.|
|Búsqueda semántica|Permitir preguntas en lenguaje natural.|
|Tracking de progreso|Identificar qué clientes completaron videos clave.|
|Feedback de utilidad|Saber qué contenidos no están resolviendo dudas.|
|Creación automática de tickets|Escalar al equipo humano cuando el chatbot no resuelva.|
|Segmentación por plan|WhatsApp humano para planes de $499 o más; autoservicio para planes menores.|
|Base de conocimiento interna|Conectar soporte, FAQs, documentación técnica y políticas comerciales.|

# **15. Recomendación final**
Para el MVP, este módulo debe ser un Centro de Ayuda claro, ordenado y operativo. Su éxito no depende de sofisticación técnica, sino de que el cliente encuentre rápido el video correcto, entienda las FAQs y solo llegue a soporte cuando realmente lo necesite.

La estructura recomendada es: Centro de Ayuda -> Empieza aquí -> Tutoriales por módulo -> FAQs por categoría -> Contactar soporte.
Documento interno de producto y desarrollo
