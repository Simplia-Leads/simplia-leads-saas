**SIMPLIALEADS | Customer Journey MVP**

**SIMPLIA**

CONTROL COMERCIAL

**Customer Journey del Módulo de Tutoriales y FAQs**

SimpliaLeads MVP | Centro de Ayuda, autoservicio y escalamiento a soporte

|<p>**Propósito del documento**</p><p>Definir el recorrido del cliente dentro del módulo de Tutoriales y FAQs para el MVP de SimpliaLeads, incluyendo etapas del journey, puntos de contacto, videos mínimos, FAQs, escalamiento a soporte, métricas y criterios de aceptación.</p>|
| :- |

|**Campo**|**Detalle**|
| :- | :- |
|Producto|SimpliaLeads|
|Módulo|Tutoriales y FAQs / Centro de Ayuda|
|Versión|MVP v1.0|
|Perfil inicial de cliente|Gerencia|
|Canal de escalamiento MVP|WhatsApp por empresa + ticket interno|
|Fecha|06/07/2026|


# **1. Objetivo del Customer Journey**
El objetivo del journey es reducir la dependencia del soporte humano durante el uso inicial de SimpliaLeads, permitiendo que Gerencia aprenda a usar la plataforma mediante videos cortos, FAQs ordenadas y guías simples.

El módulo no busca ser interactivo en el MVP. Su función es actuar como una biblioteca de autoservicio clara, ordenada y fácil de consultar.

|<p>**Lógica base del journey**</p><p>Cliente tiene duda → entra al Centro de Ayuda → ve video recomendado → revisa FAQ → resuelve solo o contacta soporte → Simplia registra la duda → se mejora el contenido.</p>|
| :- |

# **2. Supuestos del MVP**

|**Supuesto**|**Definición**|
| :- | :- |
|Tipo de módulo|Página estática dentro del dashboard|
|Interactividad|Baja. Sin flujos guiados ni tooltips dinámicos en MVP|
|Usuario inicial|Gerencia por empresa|
|Objetivo de autoservicio|Resolver 40% a 60% de dudas básicas en la primera versión|
|Canal de soporte|WhatsApp por empresa durante primeros 20 clientes|
|Fuente de mejora continua|Tickets y preguntas repetidas|
|Fase 2 esperada|Chatbot de soporte entrenado con tutoriales, FAQs y documentación|

# **3. Journey general del cliente**

|**Etapa**|**Acción del cliente**|**Canal**|**Resultado esperado**|
| :- | :- | :- | :- |
|1\. Primer ingreso|Cliente entra a SimpliaLeads y necesita orientación inicial|Centro de Ayuda|Entiende por dónde empezar|
|2\. Aprendizaje inicial|Ve videos recomendados de primeros pasos|Videos|Aprende navegación, estrategia, seguimiento, conversaciones, facturación y soporte|
|3\. Duda por módulo|Busca un tutorial específico por pantalla o funcionalidad|Tutoriales por módulo|Comprende una sección concreta del dashboard|
|4\. Duda puntual|Consulta una pregunta frecuente|FAQs|Resuelve una duda en menos de 2 minutos|
|5\. No resuelve|Contacta a soporte con contexto mínimo|WhatsApp|Recibe ayuda humana|
|6\. Registro interno|Simplia registra ticket si la duda requiere seguimiento|Tabla de tickets|Queda trazabilidad del caso|
|7\. Aprendizaje|La duda se marca como FAQ, video, bug o mejora|Interno|El Centro de Ayuda mejora con el tiempo|

# **4. Customer Journey detallado por etapa**
## **4.1 Etapa 1: Primer ingreso al Centro de Ayuda**
Momento: después de la reunión de alta o durante los primeros días de uso.

Necesidad del cliente: entender cómo moverse en el dashboard, qué significan los módulos, dónde ver resultados, cómo revisar leads, cómo entender facturación y cómo pedir soporte.

Experiencia esperada: dentro del dashboard, Gerencia ve un módulo llamado Centro de Ayuda o Tutoriales y FAQs. Al entrar, aparece una sección destacada llamada Empieza aquí.

- Bienvenida a SimpliaLeads
- Acceso, navegación, filtros y exportación
- Cómo leer Estrategia
- Cómo usar Seguimiento
- Cómo revisar Conversaciones
- Facturación, planes y SQLs
- Soporte y problemas comunes

Resultado esperado: el cliente entiende por dónde empezar y no se enfrenta a una biblioteca desordenada.
## **4.2 Etapa 2: Aprendizaje de un módulo específico**
Momento: el cliente entra a Estrategia, Embudo, Seguimiento, Reportes o Facturación y no entiende algo.

Experiencia esperada: el cliente entra al Centro de Ayuda y encuentra tutoriales agrupados por módulo. Cada card de video muestra título, descripción, duración, módulo relacionado, prioridad y botón Ver tutorial.

Resultado esperado: el cliente encuentra rápido el video correcto sin tener que preguntar por WhatsApp.
## **4.3 Etapa 3: Resolución de una duda puntual**
Momento: el cliente tiene una pregunta concreta y quiere resolverla rápido, sin ver un video completo.

- ¿Por qué veo todo en cero?
- ¿Qué es un SQL?
- ¿Dónde veo cuántos SQLs me quedan?
- ¿Qué significa lead calificado?
- ¿Por qué cambia el número cuando cambio la fecha?
- ¿Cuándo registro una venta manual?

Experiencia esperada: el cliente baja a la sección de FAQs, organizada por categorías y acordeones simples.

Resultado esperado: el cliente resuelve dudas simples en menos de 2 minutos.
## **4.4 Etapa 4: Escalamiento a soporte**
Momento: el cliente revisó videos o FAQs, pero la duda sigue.

Experiencia esperada: al final del módulo aparece la sección ¿No encontraste lo que buscabas?, con botón Contactar soporte. El botón abre WhatsApp con un mensaje prellenado.

|<p>**Mensaje prellenado sugerido**</p><p>Hola, necesito soporte con SimpliaLeads.<br>Empresa: [nombre empresa]<br>Módulo: [módulo]<br>Problema: [descripción]<br>Urgencia: [baja/media/alta]</p>|
| :- |

Resultado esperado: el cliente puede escalar sin fricción, pero llega a soporte con contexto mínimo.
## **4.5 Etapa 5: Registro y aprendizaje interno**
Después de resolver la duda por WhatsApp, Simplia debe marcar internamente si el caso debe convertirse en nueva FAQ, nuevo video, mejora de UX, bug, ajuste de onboarding o actualización de tutorial existente.

|<p>**Regla operativa**</p><p>Si una duda se repite 3 veces, debe convertirse en FAQ o video.</p>|
| :- |

# **5. Customer Journey visual**
1\. Cliente entra a SimpliaLeads

2\. Tiene duda o quiere aprender

**3. Entra a Centro de Ayuda**

4\. Ve sección Empieza aquí

5\. Elige video inicial o tutorial por módulo

6\. Si se resolvió: continúa usando plataforma

7\. Si no se resolvió: revisa FAQs

**8. Si no se resolvió: contacta soporte por WhatsApp**

9\. Simplia responde y registra ticket si aplica

**10. Duda se marca como posible FAQ, video o mejora**

11\. Centro de Ayuda mejora con el tiempo
# **6. Layout general del módulo**
El módulo debe llamarse Centro de Ayuda y contener tres grandes bloques: Tutoriales, FAQs y Soporte. El diseño debe mantener el lenguaje visual del dashboard actual de SimpliaLeads: cards, secciones claras, encabezados simples, botones azules y estructura consistente.

|**Bloque**|**Descripción**|
| :- | :- |
|Header|Centro de Ayuda + descripción breve + botones rápidos|
|Buscador|Campo simple para buscar tutoriales, FAQs o módulos. Opcional si es rápido de implementar.|
|Empieza aquí|Card destacada con los videos obligatorios para primer uso|
|Tutoriales por módulo|Cards de video agrupadas por módulos del dashboard|
|FAQs|Acordeones por categoría|
|Contacto soporte|Bloque final con WhatsApp prellenado|

# **7. Videos dentro del journey**
El MVP debe tener 12 videos mínimos. Los primeros 7 forman la ruta obligatoria de primer uso. Los otros 5 son videos de profundización para análisis gerencial y operación.

|**#**|**Video**|**Duración**|**Prioridad**|**Objetivo**|
| :- | :- | :- | :- | :- |
|1|Bienvenida a SimpliaLeads|2-3 min|Crítica|Entender qué es la plataforma y qué problema resuelve|
|2|Acceso, navegación, filtros y exportación|4-5 min|Crítica|Aprender a moverse por el dashboard|
|3|Cómo leer Estrategia|4-5 min|Crítica|Entender salud comercial general|
|4|Cómo leer Embudo|4-5 min|Alta|Detectar dónde se pierden oportunidades|
|5|Cómo usar Operación|4-5 min|Alta|Controlar respuesta, asignación y desempeño operativo|
|6|Cómo usar Seguimiento|5-6 min|Crítica|Entender la cola de trabajo diaria|
|7|Cómo revisar Conversaciones|5-6 min|Crítica|Auditar historial y contexto de leads|
|8|Cómo leer Rendimiento Humano|4-5 min|Media|Medir intervención humana, citas y ventas|
|9|Cómo leer Tendencias y Calidad|6-7 min|Alta|Analizar canales, campañas y calidad de leads|
|10|Cómo descargar y usar Reportes|4-5 min|Alta|Entender reportes y exportaciones|
|11|Facturación, planes y SQLs|5-6 min|Crítica|Evitar confusión sobre consumo, cargos y cambios de plan|
|12|Soporte y problemas comunes|4-5 min|Crítica|Explicar cómo pedir ayuda correctamente|

# **8. Rutas recomendadas de visualización**

|**Ruta**|**Videos**|
| :- | :- |
|Primer uso obligatorio|Bienvenida, navegación, Estrategia, Seguimiento, Conversaciones, Facturación, Soporte|
|Análisis gerencial|Estrategia, Embudo, Tendencias y Calidad, Reportes, Rendimiento Humano|
|Operación|Operación, Seguimiento, Conversaciones, Rendimiento Humano|
|Administración y soporte|Facturación, planes y SQLs; Soporte y problemas comunes|

# **9. FAQs mínimas por categoría**

|**Categoría**|**Preguntas mínimas**|
| :- | :- |
|Acceso y navegación|Dónde ingreso, qué hago si no puedo entrar, qué significa Datos en vivo + historial|
|Filtros y fechas|Por qué cambian los números, qué significa Todos los canales, por qué no veo datos|
|Estrategia y embudo|Qué significa lead calificado, conversión a cita, embudo vacío|
|Operación y seguimiento|Qué es la cola diaria, qué hago con un lead en seguimiento, qué significa lead sin respuesta|
|Conversaciones|Para qué sirve Conversaciones, cómo busco un lead, cuándo debo revisar una conversación|
|Reportes|Qué reporte usa Gerencia, qué reporte revisa calidad, cómo exportar|
|Facturación y SQLs|Qué es un SQL, dónde veo SQLs restantes, qué pasa si supero incluidos, cambio de plan, cancelación|
|Soporte|Primer paso si tengo duda, cuándo escribir por WhatsApp, qué información enviar, qué pasa con mi solicitud|

# **10. Reglas de escalamiento a soporte**
- El cliente debe encontrar primero tutoriales y FAQs antes de contactar soporte, salvo errores críticos.
- El botón de soporte debe abrir WhatsApp con mensaje prellenado.
- Si la pregunta ya está cubierta por un tutorial, soporte debe responder con el link correspondiente.
- Si la duda requiere revisión, seguimiento, configuración o análisis, debe crearse ticket interno.
- Cada ticket cerrado debe indicar si la duda debe convertirse en FAQ, video o mejora de UX.
# **11. Eventos recomendados**

|**Evento**|**Descripción**|
| :- | :- |
|help\_center\_viewed|Cliente abrió Centro de Ayuda|
|tutorial\_video\_clicked|Cliente abrió un video|
|faq\_category\_opened|Cliente abrió una categoría FAQ|
|faq\_item\_opened|Cliente abrió una pregunta|
|support\_contact\_clicked|Cliente hizo clic en soporte|
|billing\_tutorial\_clicked|Cliente abrió tutorial de facturación|
|support\_tutorial\_clicked|Cliente abrió tutorial de soporte|

# **12. Métricas de éxito del customer journey**

|**Métrica**|**Meta MVP**|
| :- | :- |
|Clientes que entran al Centro de Ayuda en primera semana|70%+|
|Clientes que ven videos iniciales|60%+|
|Dudas básicas resueltas sin WhatsApp|40-60%|
|Tickets evitados por contenido|Medición mensual|
|Preguntas frecuentes más abiertas|Identificadas semanalmente|
|Videos más vistos|Identificados semanalmente|
|Dudas repetidas convertidas en FAQ/video|20-30%|
|Reducción de tickets básicos después del primer mes|30-50%|

# **13. Momentos críticos del journey**

|**Momento crítico**|**Requisito del journey**|
| :- | :- |
|Primer ingreso|El cliente debe ver claramente Empieza aquí para no sentirse perdido.|
|Datos en cero|Debe existir FAQ y video que expliquen filtros, fechas, canales, falta de leads e integraciones pendientes.|
|SQLs y facturación|Debe quedar claro qué es un SQL, cuántos incluye el plan, cuándo se cobra extra y cómo cambiar de plan.|
|Soporte|El cliente debe saber qué información enviar para evitar mensajes desordenados como No funciona.|

# **14. Criterios de aceptación**
- El cliente puede acceder al Centro de Ayuda desde el dashboard.
- La sección Empieza aquí está visible en la parte superior.
- Los 12 videos mínimos están listados con título, descripción, duración y prioridad.
- Las FAQs están agrupadas por categoría.
- Existe un botón de Contactar soporte al final del módulo.
- El botón de soporte abre WhatsApp con mensaje prellenado.
- El módulo orienta al cliente a revisar contenido antes de escalar soporte.
- Las dudas que llegan a soporte pueden alimentar nuevas FAQs o videos.
- El equipo puede actualizar contenido sin desarrollo pesado, idealmente desde una tabla o CMS simple.
# **15. Definition of Done del Customer Journey**

|**Criterio**|**Condición de cumplimiento**|
| :- | :- |
|Journey documentado|Las etapas del recorrido están definidas y aprobadas|
|Layout definido|Centro de Ayuda tiene estructura clara: Empieza aquí, Tutoriales, FAQs, Soporte|
|Videos mínimos definidos|12 videos mínimos priorizados|
|FAQs mínimas definidas|Categorías y preguntas base documentadas|
|Escalamiento definido|WhatsApp con mensaje prellenado y ticket interno si aplica|
|Métricas definidas|Eventos y KPIs de autoservicio definidos|
|Loop de mejora definido|Dudas repetidas se convierten en FAQ, video o mejora de UX|

# **16. Recomendación final**
El journey ideal del módulo es: Cliente entra al Centro de Ayuda → ve ruta inicial → aprende con videos → busca dudas puntuales en FAQs → contacta soporte solo si no resuelve → Simplia registra y aprende → el contenido mejora semana a semana.

|<p>**Conclusión**</p><p>Para el MVP, el éxito no es tener un módulo sofisticado. El éxito es que el cliente piense: Antes de escribirle a soporte, puedo encontrar la respuesta aquí.</p>|
| :- |

Documento técnico formal - Uso interno Simplia

Página 
