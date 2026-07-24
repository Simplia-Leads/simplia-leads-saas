**SimpliaLeads\
Onboarding Break\**
Documento funcional, técnico y operativo para implementación en dashboard\
*Versión 2.0 \| Junio 2026*

**Propósito del documento\**
Definir el comportamiento, alcance, flujo técnico, modelo de datos, auditoría y criterios de aceptación del apartado Onboarding Break, encargado de convertir información inicial de un negocio en un prompt maestro conversacional configurable, auditable y listo para operar.

# Índice

1.  1\. Resumen ejecutivo

2.  2\. Contexto y problema actual

3.  3\. Objetivo del apartado Onboarding Break

4.  4\. Alcance funcional

5.  5\. Flujo de trabajo propuesto

6.  6\. Detalle técnico por fase

7.  7\. Arquitectura sugerida

8.  8\. Componentes principales

9.  9\. Estructura del prompt maestro

10. 10\. Datos obligatorios y brechas

11. 11\. Modelo de información y tablas sugeridas

12. 12\. Requerimientos funcionales

13. 13\. Requerimientos no funcionales

14. 14\. Auditoría transversal

15. 15\. Settings posteriores a la creación del bot

16. 16\. Integración con n8n, Chatwoot y servicios externos

17. 17\. Estados operativos

18. 18\. Criterios de aceptación

19. 19\. Riesgos, decisiones y recomendaciones

20. 20\. Roadmap de implementación

21. 21\. Anexos técnicos

# 1. Resumen ejecutivo {#resumen-ejecutivo}

Onboarding Break será el apartado del dashboard de SimpliaLeads encargado de automatizar la construcción inicial de la configuración conversacional de cada nuevo negocio. Su función principal será transformar información pública, información entregada por el cliente y reglas de negocio validadas en un prompt maestro segmentado, editable, versionado y compatible con el flujo conversacional existente.

Para definir este apartado se analizaron diferentes prompts conversacionales ya construidos, con el objetivo de identificar patrones comunes de comportamiento, datos obligatorios, plantillas, filtros, reglas de agendamiento, manejo de preguntas frecuentes, tono de comunicación, restricciones y estructura operativa. El documento no depende de una empresa específica; estandariza el proceso para que pueda aplicarse a nuevos negocios de forma escalable.

La solución propuesta mantiene un principio clave: el bot no debe improvisar información crítica. Por eso, cada situación relevante se debe manejar mediante plantillas, reglas, datos obligatorios y validaciones previas. El agente IA no reemplaza la estructura; la construye, la completa, la valida y la actualiza bajo un esquema controlado.

# 2. Contexto y problema actual {#contexto-y-problema-actual}

- Actualmente la configuración de un nuevo negocio depende de levantamiento manual, interpretación humana, reuniones, revisión de canales públicos y redacción manual del prompt.

- El proceso manual funciona para pocos negocios, pero se vuelve difícil de escalar cuando se necesita implementar varios clientes con reglas, sedes, plantillas y objetivos distintos.

- Los prompts analizados muestran que la estructura base suele repetirse: contexto general, tono, memoria, datos obligatorios, flujo principal, plantillas, validaciones, reglas de prioridad, manejo de agenda y respuestas frecuentes.

- Lo que cambia por negocio son las reglas específicas: objetivo comercial, filtros iniciales, servicios/productos, ubicaciones, horarios, restricciones, datos que bloquean el avance, plantillas y condiciones de uso.

- Sin un onboarding estructurado, existe riesgo de publicar bots incompletos, con respuestas inventadas, reglas contradictorias o información no trazable.

# 3. Objetivo del apartado Onboarding Break {#objetivo-del-apartado-onboarding-break}

Implementar un apartado dentro del dashboard de SimpliaLeads que permita capturar fuentes públicas del negocio, extraer y normalizar información, identificar brechas obligatorias, solicitar datos faltantes al cliente, generar un prompt maestro segmentado y permitir su edición posterior mediante settings configurables.

## 3.1 Objetivos específicos {#objetivos-específicos}

- Reducir el tiempo de construcción manual del prompt por negocio.

- Estandarizar la información mínima obligatoria que debe existir antes de activar un bot.

- Usar scraping y análisis IA para obtener información pública inicial sin depender únicamente de entrevistas.

- Evitar que el bot alucine mediante uso obligatorio de plantillas, reglas y fuentes trazables.

- Permitir que el cliente complete información faltante en lenguaje natural, pero almacenarla en estructura técnica.

- Versionar el prompt maestro y permitir rollback si una actualización no es correcta.

- Habilitar settings para modificar FAQs, plantillas, filtros, reglas, tono y objetivos sin reescribir todo desde cero.

- Registrar auditoría completa de creación, edición, aprobación, publicación y actualización.

# 4. Alcance funcional {#alcance-funcional}

| **Incluye** | **No incluye en primera versión** |
|----|----|
| Ingreso de enlaces públicos: web, Instagram, Facebook y TikTok. | Automatización completa de pauta publicitaria o campañas pagadas. |
| Extracción de información pública mediante scraping controlado. | Garantía de extracción cuando la red social bloquee contenido o requiera autenticación. |
| Análisis IA para detectar información disponible y brechas obligatorias. | Aprobación automática sin revisión cuando existan contradicciones críticas. |
| Generación de prompt maestro segmentado por módulos. | Edición directa del prompt completo por parte del cliente final sin interfaz guiada. |
| Settings editables para modificar componentes del bot. | Entrenamiento de modelos propietarios desde cero. |
| Auditoría, historial de cambios, versiones y rollback. | Eliminación física irreversible de configuraciones críticas. |

# 5. Flujo de trabajo propuesto {#flujo-de-trabajo-propuesto}

![](media/image1.png){width="7.4in" height="5.344444444444444in"}

Figura 1. Flujo funcional propuesto para Onboarding Break.

## 5.1 Descripción del flujo end-to-end {#descripción-del-flujo-end-to-end}

**1. Datos iniciales:** El cliente, luego de completar el pago o habilitación comercial, entra al apartado Onboarding Break y registra al menos una fuente pública. Las fuentes esperadas son página web, Instagram, Facebook o TikTok. Se debe exigir mínimo una fuente para iniciar.

**2. Captura externa:** Un servicio técnico ejecuta scraping o consulta pública sobre las fuentes registradas. El objetivo no es copiar todo el contenido, sino extraer datos útiles: nombre comercial, servicios, productos, sedes, horarios, tono, promociones, preguntas frecuentes, restricciones visibles y canales de contacto.

**3. Normalización:** La información extraída se limpia, se deduplica, se clasifica por categoría y se guarda con fuente, fecha, estado y nivel de confianza. Ejemplo: una dirección detectada en la web y repetida en Facebook aumenta su confiabilidad.

**4. Agente IA de Brechas:** El agente IA compara la información recolectada contra una matriz obligatoria. Detecta qué datos están completos, cuáles están incompletos, cuáles son ambiguos y cuáles requieren confirmación humana.

**5. Solicitud de datos faltantes:** El sistema muestra al cliente preguntas cerradas y guiadas. Si el cliente responde parcialmente, el sistema no avanza: vuelve a pedir únicamente lo que falte. El usuario puede responder en lenguaje natural, pero el backend lo convierte a campos estructurados.

**6. Generador de prompt maestro:** Cuando los datos obligatorios están completos, el agente IA genera el prompt maestro siguiendo una estructura estándar: contexto, tono, objetivo, memoria, reglas de prioridad, datos obligatorios, flujo, validaciones, plantillas, FAQ, restricciones y variables de control.

**7. Publicación controlada:** El prompt se guarda como versión borrador. Luego puede pasar a revisión, aprobación y publicación. La versión publicada será la que se sincronice con el flujo conversacional utilizado por el bot.

**8. Settings editables:** Después de creado el bot, el dashboard muestra el contenido dividido en módulos editables: comportamiento, objetivo, FAQs, plantillas, filtros, reglas de agenda, ubicaciones, horarios, restricciones y mensajes de cierre.

**9. Reprocesamiento IA:** Cuando el usuario guarda cambios en settings, el sistema no modifica texto suelto sin control. Envía la sección editada al agente IA, valida impacto, regenera el bloque correspondiente y crea una nueva versión del prompt.

**10. Auditoría transversal:** Cada fuente, dato, edición, decisión, versión, error, aprobación y publicación queda registrada. Esto permite saber quién cambió qué, cuándo, desde dónde y por qué.

# 6. Detalle técnico por fase {#detalle-técnico-por-fase}

## 6.1 Captura inicial de fuentes {#captura-inicial-de-fuentes}

El dashboard debe presentar un formulario simple con campos para URL de página web, perfil de Instagram, página de Facebook y perfil de TikTok. WhatsApp puede contemplarse como canal operativo, pero no debe tratarse como fuente principal de scraping porque normalmente contiene conversación privada y no información pública estructurada.

| **Campo** | **Regla funcional** | **Validación técnica** |
|----|----|----|
| Página web | Opcional, pero recomendado. | Validar URL, dominio accesible, HTTPS si aplica y respuesta HTTP. |
| Instagram | Opcional. | Validar formato de URL o usuario público. Marcar como no extraíble si requiere login o está privado. |
| Facebook | Opcional. | Validar URL pública de página. Manejar límites de acceso y contenido incompleto. |
| TikTok | Opcional. | Validar perfil público y extraer biografía, enlaces y descripciones visibles. |
| Mínimo requerido | Debe existir al menos una fuente. | Bloquear inicio de análisis si todas las fuentes están vacías. |

## 6.2 Servicio de scraping y normalización {#servicio-de-scraping-y-normalización}

Se recomienda implementar el servicio de captura externa en Python, separado del dashboard principal. Python es adecuado por su ecosistema para extracción, parsing, automatización controlada, limpieza de texto y procesamiento asincrónico.

| **Elemento técnico** | **Recomendación** |
|----|----|
| Lenguaje sugerido | Python para scraping, normalización y preparación de texto. |
| Librerías posibles | Requests/httpx para páginas estáticas, BeautifulSoup/lxml para HTML, Playwright para páginas renderizadas con JavaScript y trafilatura/readability para extracción limpia de contenido. |
| Ejecución | Job asincrónico en cola para no bloquear el dashboard mientras se captura información. |
| Tiempo de procesamiento | El dashboard debe mostrar estado: pendiente, en proceso, fuente procesada, fuente fallida, análisis completado o requiere datos. No se debe depender de una respuesta inmediata. |
| Manejo de errores | Si una fuente falla, se registra el error y se continúa con las demás. El onboarding solo se bloquea si no queda información suficiente y faltan datos obligatorios. |
| Respeto de límites | Aplicar timeouts, rate limits, user-agent identificable y manejo de robots/condiciones de acceso cuando corresponda. |

La salida del scraping no debe enviarse directamente al prompt. Primero debe transformarse en una estructura intermedia, por ejemplo: datos_del_negocio, productos_servicios, ubicaciones, horarios, preguntas_frecuentes_detectadas, tono_detectado, restricciones_detectadas, enlaces_relevantes y evidencias_por_fuente.

## 6.3 Agente IA de análisis de brechas {#agente-ia-de-análisis-de-brechas}

El agente IA de análisis de brechas será el primer cerebro inteligente del flujo. Su responsabilidad no es generar todavía el prompt final, sino comparar lo obtenido contra la matriz de información obligatoria. Debe devolver un diagnóstico estructurado: completo, incompleto, ambiguo, contradictorio o requiere_confirmación.

| **Categoría** | **Qué valida el agente** | **Ejemplo de brecha** |
|----|----|----|
| Identidad del negocio | Nombre comercial, rubro, propuesta de valor y descripción breve. | Se detecta nombre, pero no se entiende el servicio principal. |
| Objetivo conversacional | Agendar cita, vender producto, calificar lead, responder dudas, derivar a humano o cobrar. | El negocio tiene servicios, pero no se definió objetivo final del bot. |
| Flujo principal | Orden de conversación, gates, preguntas filtro, cierre y acciones esperadas. | Se sabe que agenda citas, pero no cuándo pedir datos personales. |
| Plantillas | Mensajes literales por situación crítica. | Existe confirmación de cita, pero no plantilla de fecha no disponible. |
| Reglas de negocio | Restricciones, horarios, bloqueos, palabras prohibidas, condiciones de atención. | Hay sedes, pero faltan horarios o reglas de disponibilidad. |
| FAQs | Preguntas frecuentes y respuestas permitidas. | Hay preguntas de precios, pero no respuesta aprobada. |
| Datos obligatorios | Campos que bloquean avance, según canal y objetivo. | Falta saber si teléfono es obligatorio para Instagram o solo opcional. |

## 6.4 Recolección guiada de datos faltantes {#recolección-guiada-de-datos-faltantes}

Cuando existan brechas, el sistema debe pedir datos faltantes en lenguaje claro para el cliente, pero almacenarlos en campos técnicos. El principio operativo es: no avanzar si falta un dato obligatorio y no volver a pedir datos ya completados.

- Las preguntas deben ser cerradas cuando sea posible: opciones, sí/no, selección de sede, selección de objetivo o selección de canal.

- Si el cliente responde parcialmente, se actualiza lo recibido y se vuelven a pedir solo los campos faltantes.

- Si hay contradicción entre scraping y respuesta del cliente, prevalece la confirmación del cliente, pero se registra la discrepancia.

- Si el cliente indica que un dato no aplica, el sistema debe pedir motivo y marcarlo como no_aplica_aprobado o requiere_revision.

- El sistema debe permitir intervención interna si el cliente no logra completar correctamente una sección.

## 6.5 Generador de prompt maestro {#generador-de-prompt-maestro}

Una vez completada la matriz obligatoria, el generador de prompt maestro construye una versión inicial lista para revisión. Este prompt no debe ser un texto plano desordenado; debe componerse por bloques segmentados para permitir edición posterior desde settings.

| **Bloque del prompt** | **Contenido esperado** |
|----|----|
| Contexto general | Rol del bot, empresa, misión, idioma, tono, límites y objetivo principal. |
| Comportamiento conversacional | Trato de usted/tú, calidez, estilo comercial, prohibiciones, manejo de ambigüedad y reglas de no invención. |
| Datos del negocio | Servicios, productos, sedes, horarios, canales, cobertura, condiciones y restricciones. |
| Memoria y variables | Variables que deben recordarse: nombre, canal, objetivo, datos de cita, producto, intención, última plantilla, estado del flujo. |
| Datos obligatorios | Campos que bloquean avance antes de confirmar una acción: contacto, fecha, hora, sede, consentimiento, filtros, etc. |
| Orquestador | Orden de prioridad para decidir qué hacer en cada turno: ofensivo, no aplica, consulta, cancelación, FAQ, flujo principal, cierre. |
| Flujo principal | Secuencia paso a paso que el bot debe seguir para llegar al objetivo del negocio. |
| Plantillas | Mensajes literales por situación, con variables controladas y reglas de uso. |
| FAQs | Preguntas frecuentes con respuestas aprobadas y acción posterior para retomar el flujo. |
| Validaciones | Fechas, horarios, sedes, disponibilidad, palabras prohibidas, reglas por canal y condiciones de bloqueo. |
| Integración | Datos que el flujo externo necesita recibir: payload para agenda, etiquetas, campos de contacto, estado de lead o resultado. |

# 7. Arquitectura sugerida {#arquitectura-sugerida}

La arquitectura recomendada separa el dashboard, la extracción externa, el análisis IA, el almacenamiento versionado, los settings y la publicación del prompt. Esta separación permite escalar, auditar y corregir sin afectar el flujo conversacional en producción.

| **Capa** | **Responsabilidad** | **Tecnología sugerida** |
|----|----|----|
| Frontend dashboard | Captura de fuentes, visualización de avance, formularios de brechas, settings y vista de versiones. | React/Next.js o stack actual del dashboard. |
| Backend API | Orquestar onboarding, validar permisos, guardar datos, exponer endpoints y controlar estados. | Node.js/TypeScript o backend actual. |
| Servicio scraping | Extraer información pública y normalizar contenido. | Python + Playwright/BeautifulSoup/httpx. |
| Agente IA de Brechas | Clasificar información, detectar faltantes y generar preguntas guiadas. | LLM con salida estructurada validada por schema interno. |
| Agente Generador | Construir y regenerar prompt maestro por segmentos. | LLM con plantilla base y validadores. |
| Base de datos | Guardar fuentes, datos, brechas, prompt, versiones, settings y auditoría. | PostgreSQL/Supabase. |
| Integración conversacional | Publicar prompt vigente hacia el flujo del bot. | n8n, Chatwoot, Postgres Memory y servicios existentes. |

## 7.1 Decisión técnica recomendada {#decisión-técnica-recomendada}

La mejor decisión es implementar scraping en Python como microservicio interno o worker separado, mientras el dashboard y el backend mantienen la orquestación, permisos y persistencia. Esto evita meter lógica pesada de scraping dentro del frontend o dentro de n8n, y permite reutilizar el servicio para varios negocios.

# 8. Componentes principales {#componentes-principales}

| **Componente** | **Descripción detallada** |
|----|----|
| Formulario de fuentes | Pantalla inicial donde el cliente ingresa enlaces públicos. Debe validar formato, evitar duplicados y permitir guardar borrador. |
| Monitor de procesamiento | Muestra el avance por fuente: pendiente, procesando, completado, fallido o requiere revisión. |
| Extractor público | Worker Python que obtiene texto, metadatos, enlaces y señales relevantes de las fuentes. |
| Normalizador | Convierte información no estructurada en campos candidatos y elimina duplicados. |
| Agente de brechas | Evalúa si la información es suficiente para construir el prompt y genera preguntas faltantes. |
| Formulario dinámico de brechas | Interfaz que pregunta solo lo faltante y permite respuestas en lenguaje natural o selección guiada. |
| Generador de prompt | Construye el prompt maestro por segmentos, no como texto plano único. |
| Settings del bot | Panel posterior donde el usuario edita plantillas, FAQs, reglas, filtros, tono y restricciones. |
| Versionador | Crea versiones del prompt, permite comparar cambios, publicar, revertir y aprobar. |
| Auditoría | Registro transversal de acciones, cambios, fuentes, errores y decisiones. |

# 9. Estructura del prompt maestro {#estructura-del-prompt-maestro}

El prompt maestro debe construirse siguiendo una estructura estándar. Esta estructura facilita que nuevos negocios mantengan consistencia, pero permite adaptar reglas y plantillas según cada caso.

| **Orden** | **Sección** | **Propósito** |
|----|----|----|
| 1 | Contexto general | Define identidad del asistente, empresa, objetivo, idioma y límites. |
| 2 | Estilo y comportamiento | Define tono, trato, empatía, enfoque comercial, qué no debe mencionar y cómo debe responder. |
| 3 | Datos del negocio | Contiene servicios, productos, sedes, horarios, enlaces aprobados y cobertura. |
| 4 | Datos obligatorios | Define campos requeridos según canal, objetivo y fase del flujo. |
| 5 | Memoria y variables | Define qué debe recordar y cómo interpretar respuestas cortas o numéricas. |
| 6 | Reglas de prioridad | Define qué intención prevalece cuando hay conflicto. |
| 7 | Orquestador principal | Define el árbol de decisión por turno. |
| 8 | Flujo conversacional | Define pasos para calificar, filtrar, informar, agendar, vender o derivar. |
| 9 | Plantillas | Mensajes literales obligatorios por situación. |
| 10 | FAQs | Respuestas aprobadas para preguntas frecuentes. |
| 11 | Validaciones | Reglas de horario, fechas, disponibilidad, restricciones, datos incompletos y no aplicación. |
| 12 | Salida técnica | Define qué datos debe preparar para acciones externas como agenda, contacto, etiqueta o resumen. |

## 9.1 Uso obligatorio de plantillas {#uso-obligatorio-de-plantillas}

El diseño debe mantener el uso de plantillas porque es la forma principal de controlar la respuesta del bot y evitar alucinaciones. Cada intención importante debe mapearse a una plantilla o a una regla que indique cuándo puede redactar libremente. Si existe plantilla para un caso, el bot debe usarla completa, sin agregar texto antes o después, salvo que la regla lo permita.

- Plantilla de bienvenida.

- Plantillas de datos faltantes.

- Plantillas de preguntas filtro.

- Plantillas de información de servicios o productos.

- Plantillas de ubicaciones y horarios.

- Plantillas de confirmación de cita/reunión.

- Plantillas de fecha/hora no válida.

- Plantillas de rechazo, no aplica o cierre.

- Plantillas de derivación a humano.

- Plantillas de FAQ y objeciones frecuentes.

# 10. Datos obligatorios y brechas {#datos-obligatorios-y-brechas}

Los datos obligatorios no son iguales para todos los negocios, pero Onboarding Break debe tener una matriz base para saber qué información necesita antes de generar o publicar el bot. La matriz debe permitir que un campo sea obligatorio, opcional, condicional o no aplicable.

| **Categoría** | **Datos que se deben confirmar** |
|----|----|
| Identidad | Nombre comercial, descripción breve, sector, propuesta de valor, productos o servicios. |
| Objetivo del bot | Agendar cita, agendar reunión, vender, calificar lead, responder FAQs, derivar a humano o cobrar. |
| Canales | WhatsApp, Instagram, Facebook, TikTok, webchat u otros canales donde operará. |
| Tono y trato | Uso de usted/tú, estilo comercial, nivel de cercanía, palabras permitidas y prohibidas. |
| Flujo | Inicio, preguntas filtro, requisitos, datos personales, validaciones, cierre y acción final. |
| Datos obligatorios por canal | Nombre, apellido, teléfono, correo, cédula, ciudad, edad, fecha, hora, sede u otros según negocio. |
| Ubicaciones | Sedes, direcciones, teléfonos, horarios, links aprobados, cobertura y ciudades no atendidas. |
| Agenda | Duración, slots permitidos, días hábiles, reglas de bloqueo, disponibilidad y reprogramación. |
| Plantillas | Bienvenida, datos incompletos, confirmación, FAQ, rechazo, horario inválido, no aplica, cierre. |
| FAQs | Preguntas frecuentes aprobadas, respuestas permitidas y acción posterior. |
| Restricciones | Información que no puede inventar, precios no aprobados, palabras prohibidas, condiciones legales. |
| Integraciones | Campos que se enviarán a Chatwoot, n8n, calendario, CRM, base de datos o reportes. |

# 11. Modelo de información y tablas sugeridas {#modelo-de-información-y-tablas-sugeridas}

La información debe almacenarse de forma estructurada. Guardar únicamente el prompt final sería insuficiente, porque impediría auditar, editar por módulos, regenerar secciones o detectar de dónde salió cada dato.

| **Tabla** | **Propósito** | **Campos principales** |
|----|----|----|
| onboarding_break_projects | Representa cada onboarding iniciado por un negocio. | id, business_id, status, created_by, approved_by, created_at, updated_at. |
| onboarding_sources | Guarda fuentes ingresadas por el cliente. | id, project_id, source_type, url, status, last_scraped_at, error_message. |
| onboarding_extracted_data | Guarda datos candidatos extraídos por scraping. | id, project_id, source_id, category, key, value, confidence, evidence_text, status. |
| onboarding_required_matrix | Define qué datos son obligatorios, opcionales o condicionales. | id, project_id, category, field_key, requirement_type, validation_rule, status. |
| onboarding_gaps | Lista brechas detectadas por el agente IA. | id, project_id, field_key, gap_type, question_to_client, status, resolved_at. |
| onboarding_answers | Guarda respuestas del cliente a las brechas. | id, gap_id, raw_answer, normalized_value, interpreted_by_ai, confidence, status. |
| prompt_sections | Guarda el prompt dividido por secciones editables. | id, project_id, section_key, title, content, status, version_number. |
| prompt_templates | Guarda plantillas conversacionales. | id, project_id, template_key, trigger_condition, content, variables, status. |
| prompt_versions | Guarda versiones completas publicables. | id, project_id, version_number, compiled_prompt, status, published_at, created_by. |
| settings_changes | Registra cambios desde settings. | id, project_id, section_key, old_value, new_value, change_reason, created_by. |
| audit_logs | Auditoría transversal. | id, actor_id, action, entity_type, entity_id, before_json, after_json, source, created_at. |

## 11.1 Relación con el prompt final {#relación-con-el-prompt-final}

El prompt final publicado debe ser el resultado compilado de prompt_sections + prompt_templates + required_matrix + reglas de integración. Es decir, el sistema puede guardar una columna compiled_prompt para ejecución, pero la fuente editable debe permanecer segmentada.

# 12. Requerimientos funcionales {#requerimientos-funcionales}

| **ID** | **Requerimiento** | **Criterio de cumplimiento** |
|----|----|----|
| RF-01 | El sistema debe permitir registrar fuentes públicas del negocio. | El usuario puede guardar web, Instagram, Facebook o TikTok, con mínimo una fuente válida. |
| RF-02 | El sistema debe ejecutar captura externa y normalización. | Cada fuente queda con estado, datos extraídos, errores y fecha de procesamiento. |
| RF-03 | El agente IA debe detectar brechas obligatorias. | Se genera una lista de datos faltantes, ambiguos o contradictorios. |
| RF-04 | El cliente debe completar brechas sin avanzar si faltan datos obligatorios. | El sistema pide solo lo faltante y bloquea generación hasta completar. |
| RF-05 | El sistema debe generar prompt maestro segmentado. | Se crean secciones editables y una versión compilada. |
| RF-06 | El sistema debe administrar plantillas por intención. | Cada plantilla tiene condición, contenido, variables y estado. |
| RF-07 | El usuario debe poder modificar settings después de crear el bot. | Cambios en FAQ, plantillas, reglas o tono generan una nueva versión. |
| RF-08 | El sistema debe permitir publicación y rollback. | Solo una versión puede estar publicada y se puede revertir a una versión anterior. |
| RF-09 | El sistema debe auditar todas las acciones. | Cada creación, edición, publicación, error o reversión queda registrada. |
| RF-10 | El sistema debe integrarse con el flujo conversacional. | La versión publicada puede ser consumida por n8n/Chatwoot o el motor conversacional definido. |

# 13. Requerimientos no funcionales {#requerimientos-no-funcionales}

| **Categoría** | **Requerimiento** |
|----|----|
| Escalabilidad | Debe soportar múltiples negocios, cada uno con fuentes, prompts, settings y versiones independientes. |
| Mantenibilidad | El prompt debe estar dividido por secciones para evitar mantenimiento manual de textos gigantes. |
| Trazabilidad | Todo dato debe registrar origen: scraping, respuesta del cliente, edición interna o generación IA. |
| Seguridad | El acceso a proyectos, settings y publicación debe manejar permisos por usuario/rol. |
| Privacidad | No se deben solicitar ni procesar datos personales antes de la fase definida y aprobada por el flujo. |
| Disponibilidad | Fallos de scraping no deben tumbar el dashboard; deben registrarse y permitir reintento. |
| Control de calidad | No se debe publicar una versión con brechas obligatorias abiertas. |
| Auditabilidad | Debe existir historial de cambios y comparación entre versiones. |
| Usabilidad | El usuario no debe editar un prompt técnico completo, sino módulos comprensibles. |

# 14. Auditoría transversal {#auditoría-transversal}

La auditoría no debe ser un componente aislado al final del proceso. Debe atravesar todo Onboarding Break desde el ingreso de fuentes hasta la publicación del prompt. La finalidad es que el equipo pueda responder: qué se capturó, de dónde salió, quién lo cambió, qué versión se publicó y por qué se tomó una decisión.

- Registrar cada fuente ingresada, procesada o fallida.

- Guardar evidencias de extracción y nivel de confianza por dato.

- Guardar preguntas realizadas al cliente y respuestas originales.

- Guardar valor anterior y valor nuevo en cada edición de settings.

- Registrar cuándo el agente IA generó o regeneró una sección.

- Registrar aprobaciones, publicaciones, rollback y eliminación lógica.

- Guardar errores técnicos de scraping, normalización, generación o integración.

- Permitir comparación entre versiones publicadas y borradores.

- Evitar eliminación física de información crítica; aplicar soft delete con motivo.

# 15. Settings posteriores a la creación del bot {#settings-posteriores-a-la-creación-del-bot}

Después de generar el prompt inicial, el usuario debe tener una sección de settings donde pueda ver y modificar la configuración de forma entendible. La interfaz debe ocultar la complejidad del prompt y mostrar módulos editables.

| **Módulo de settings** | **Qué puede modificar el usuario** | **Qué hace el sistema al guardar** |
|----|----|----|
| Comportamiento | Tono, trato, frases permitidas, nivel de formalidad. | Valida consistencia y regenera sección de comportamiento. |
| Objetivo del bot | Agendar, vender, calificar, informar, derivar o combinación. | Revisa impacto en flujo y datos obligatorios. |
| Preguntas filtro | Agregar, editar, eliminar o reordenar filtros iniciales. | Actualiza flujo y condiciones de avance. |
| Datos obligatorios | Definir qué campos bloquean una acción. | Actualiza matriz de datos y validaciones. |
| FAQs | Agregar preguntas frecuentes y respuestas aprobadas. | Crea o actualiza plantillas FAQ. |
| Plantillas | Editar mensajes de bienvenida, confirmación, cierre, error o rechazo. | Valida variables y condiciones de activación. |
| Ubicaciones y horarios | Agregar sedes, horarios, cobertura y reglas de agenda. | Actualiza datos del negocio y validadores. |
| Restricciones | Palabras prohibidas, información que no se puede inventar, precios no aprobados. | Actualiza reglas de seguridad conversacional. |
| Integraciones | Campos que deben enviarse a agenda, CRM, Chatwoot o reportes. | Actualiza salida técnica del prompt y payload esperado. |

## 15.1 Ciclo de actualización desde settings {#ciclo-de-actualización-desde-settings}

1\. El usuario entra a settings y modifica una sección específica.

2\. El dashboard guarda el cambio como borrador y registra auditoría.

3\. El backend envía la sección modificada al agente IA para validar consistencia.

4\. El agente IA regenera únicamente los bloques afectados del prompt.

5\. El sistema crea una nueva versión borrador.

6\. El usuario o un perfil interno revisa y aprueba.

7\. La versión se publica y reemplaza la versión activa.

8\. La versión anterior queda disponible para comparación o rollback.

# 16. Integración con n8n, Chatwoot y servicios externos {#integración-con-n8n-chatwoot-y-servicios-externos}

Onboarding Break no reemplaza el flujo conversacional existente; lo alimenta con una configuración más ordenada y generada desde dashboard. La versión publicada del prompt debe quedar disponible para que el flujo conversacional la consuma desde una ubicación controlada, por ejemplo una tabla de versiones publicadas o un endpoint interno.

| **Elemento** | **Uso esperado** |
|----|----|
| Chatwoot | Canal de entrada y salida de conversaciones, atributos de contacto, etiquetas y seguimiento humano. |
| n8n | Orquestación del flujo conversacional, memoria, validaciones externas, envío de mensajes, agenda y acciones. |
| Postgres/Supabase | Persistencia de memoria, leads, citas, prompt publicado, versiones y auditoría. |
| Calendario | Validación de disponibilidad, creación, cancelación o reprogramación de reuniones/citas. |
| Agente IA | Interpretación de brechas, generación de prompt, actualización de secciones y validación de consistencia. |
| Servicio scraping | Extracción externa de datos públicos y normalización inicial. |

## 16.1 Forma recomendada de publicar el prompt {#forma-recomendada-de-publicar-el-prompt}

El prompt compilado debe guardarse como una versión publicada en base de datos. El flujo conversacional debe leer la versión activa por business_id o bot_id. De esta forma no se requiere editar manualmente cada workflow cuando se actualiza una configuración; se actualiza la versión activa y el flujo consume el contenido vigente.

# 17. Estados operativos {#estados-operativos}

| **Estado** | **Significado** |
|----|----|
| draft | Onboarding creado pero incompleto. |
| sources_pending | Existen fuentes registradas, pero aún no se procesan. |
| scraping_in_progress | El servicio Python está extrayendo información. |
| scraping_completed | La captura externa finalizó con datos útiles. |
| requires_client_input | Existen brechas obligatorias por completar. |
| ready_for_generation | La matriz obligatoria está completa. |
| prompt_generated | El prompt maestro fue creado como borrador. |
| in_review | El prompt está pendiente de revisión o aprobación. |
| published | La versión está activa para el bot. |
| changes_pending | Existen cambios de settings no publicados. |
| archived | Configuración cerrada o reemplazada, no activa. |

# 18. Criterios de aceptación {#criterios-de-aceptación}

- El apartado se llama Onboarding Break en el dashboard y en la documentación.

- El usuario puede ingresar al menos una fuente pública y guardar el onboarding.

- El servicio de scraping procesa fuentes válidas y registra errores por fuente fallida.

- El agente IA identifica brechas obligatorias y no permite generar el prompt si faltan datos bloqueantes.

- El cliente puede completar brechas y el sistema actualiza solo los campos faltantes.

- El prompt maestro se genera dividido por secciones editables.

- Las situaciones críticas del bot quedan definidas mediante plantillas.

- El usuario puede modificar settings y generar una nueva versión del prompt.

- Existe auditoría de fuentes, cambios, versiones, publicación y rollback.

- La versión publicada queda disponible para consumo por el flujo conversacional existente.

# 19. Riesgos, decisiones y recomendaciones {#riesgos-decisiones-y-recomendaciones}

| **Riesgo** | **Impacto** | **Mitigación** |
|----|----|----|
| Scraping incompleto por bloqueos de redes sociales. | Datos públicos insuficientes. | Permitir carga manual, reintentos y marcar fuente como limitada. |
| Información pública desactualizada. | Prompt con datos incorrectos. | Solicitar confirmación del cliente para datos críticos. |
| Cliente responde brechas de forma ambigua. | No se puede estructurar el prompt. | Usar preguntas cerradas y validación iterativa. |
| Prompt demasiado largo o difícil de mantener. | Errores en edición y publicación. | Guardar secciones y plantillas por separado. |
| Cambios de settings rompen el flujo. | Bot responde mal o contradice reglas. | Validar impacto con agente IA y publicar por versiones. |
| Falta de auditoría. | No se sabe quién cambió qué. | Registrar audit_logs en cada acción sensible. |
| Publicación sin revisión. | Riesgo comercial y operativo. | Usar estados de revisión/aprobación antes de published. |

# 20. Roadmap de implementación {#roadmap-de-implementación}

| **Fase** | **Entregables principales** |
|----|----|
| Fase 1 - Base del onboarding | Formulario de fuentes, tablas principales, estados, permisos y guardado de proyecto. |
| Fase 2 - Scraping Python | Worker de extracción, normalización, manejo de errores y almacenamiento de datos candidatos. |
| Fase 3 - Agente de brechas | Matriz obligatoria, detección de faltantes, preguntas dinámicas y bloqueo por datos incompletos. |
| Fase 4 - Generador de prompt | Prompt maestro segmentado, plantillas, versión borrador y compilación. |
| Fase 5 - Settings | Edición por módulos, reprocesamiento IA, creación de nuevas versiones y comparación. |
| Fase 6 - Publicación | Integración con n8n/Chatwoot, lectura de versión activa y rollback. |
| Fase 7 - QA y monitoreo | Criterios de aceptación, pruebas con negocios piloto, auditoría y optimización. |

# 21. Anexos técnicos {#anexos-técnicos}

## 21.1 Ejemplo de salida estructurada del scraping {#ejemplo-de-salida-estructurada-del-scraping}

La extracción debe convertirse en datos estructurados similares a este modelo conceptual:

| **Campo** | **Ejemplo conceptual** |
|----|----|
| business_name | Nombre comercial detectado. |
| business_category | Categoría o industria. |
| services | Lista de servicios o productos detectados. |
| locations | Sedes con dirección, horario, teléfono y enlaces si existen. |
| detected_faqs | Preguntas y respuestas frecuentes detectadas en fuentes públicas. |
| tone_signals | Señales de tono: formal, cercano, técnico, comercial. |
| restrictions | Restricciones explícitas: no precios, no promesas, no ciertos términos. |
| source_evidence | Fuente, texto encontrado, fecha de captura y nivel de confianza. |

## 21.2 Reglas mínimas de calidad antes de publicar {#reglas-mínimas-de-calidad-antes-de-publicar}

- No publicar si existen brechas obligatorias abiertas.

- No publicar si existen plantillas críticas vacías.

- No publicar si el objetivo del bot no está definido.

- No publicar si no existe regla de qué hacer cuando el usuario pregunta algo fuera del alcance.

- No publicar si no se define qué datos personales se piden y en qué momento.

- No publicar si no existe historial de versión y usuario aprobador.

- No publicar si las variables de plantilla no tienen reglas para cuando el dato no existe.
