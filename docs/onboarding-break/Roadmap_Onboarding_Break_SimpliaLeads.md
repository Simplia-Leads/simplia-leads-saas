**Simple Leads**

**Roadmap de Implementación - Onboarding Break**

*Plan operativo de una semana para integrar la nueva pestaña de onboarding, agentes IA, scraping, generación de prompt maestro, settings y persistencia en Supabase*

Versión 1.0 \| Junio 2026

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>Objetivo del roadmap</strong></p>
<p>Definir una ruta de implementación máxima de una semana para construir una primera versión funcional de Onboarding Break dentro del proyecto Simple Leads. El roadmap contempla la nueva pestaña del dashboard, captura de fuentes públicas, scraping, normalización, agentes IA, detección de brechas, generación del prompt maestro, settings editables, persistencia en Supabase y consumo posterior desde n8n.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# Contenido

> 1\. Resumen ejecutivo
>
> 2\. Supuestos de implementación
>
> 3\. Alcance de la semana
>
> 4\. Flujo objetivo de Onboarding Break
>
> 5\. Arquitectura mínima viable
>
> 6\. Roadmap de una semana por día
>
> 7\. Detalle técnico por frente de trabajo
>
> 8\. Modelo recomendado en Supabase
>
> 9\. Lógica de generación y publicación del prompt
>
> 10\. Integración con n8n
>
> 11\. Criterios de aceptación por día
>
> 12\. Riesgos y mitigaciones
>
> 13\. Backlog posterior a la semana

# 1. Resumen ejecutivo {#resumen-ejecutivo}

Este documento define un roadmap de implementación de una semana para incorporar Onboarding Break dentro del proyecto Simple Leads. La finalidad es crear una primera versión funcional que permita al cliente ingresar fuentes públicas del negocio, ejecutar scraping controlado, normalizar la información, detectar brechas obligatorias mediante agentes IA, solicitar datos faltantes, generar un prompt maestro inteligente y dejarlo guardado en Supabase para ser consumido por n8n o por el motor conversacional correspondiente.

La implementación se plantea como una versión inicial operativa, no como una versión final completa. El enfoque de la semana es validar el flujo end-to-end: desde la nueva pestaña en el dashboard hasta la generación y persistencia del prompt publicado. La edición avanzada, comparación visual de versiones, aprobaciones complejas y paneles gerenciales pueden quedar como backlog posterior.

El prompt maestro no se debe manejar únicamente como texto suelto. Debe guardarse completo para que n8n lo pueda consumir, pero también debe mantenerse segmentado por secciones y plantillas para permitir cambios desde settings, auditoría, versionado y regeneración controlada por IA.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>Decisión clave</strong></p>
<p>Para la primera semana se recomienda implementar un MVP funcional con una tabla principal de proyecto, tablas de fuentes, datos extraídos, brechas, respuestas, secciones del prompt, plantillas, versiones y auditoría. Esto permite avanzar rápido sin bloquear el diseño futuro.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 2. Supuestos de implementación {#supuestos-de-implementación}

| **Supuesto** | **Descripción** |
|:---|:---|
| Proyecto base | El desarrollo se realiza dentro del proyecto Simple Leads, agregando una nueva pestaña llamada Onboarding Break. |
| Dashboard | Existe o se habilitará un dashboard donde el usuario autenticado pueda completar el onboarding. |
| Persistencia | Supabase/PostgreSQL será la base principal para guardar proyectos, fuentes, datos, brechas, prompts, versiones y auditoría. |
| Scraping | El scraping se implementará como servicio o worker en Python, separado del frontend y preferiblemente ejecutado de forma asincrónica. |
| Agentes IA | Se usarán al menos dos responsabilidades IA: agente de análisis/brechas y agente generador/actualizador del prompt. |
| n8n | n8n consumirá la versión activa del prompt desde Supabase mediante business_id, bot_id o project_id, evitando pegar manualmente el prompt en cada workflow. |
| Alcance temporal | El roadmap cubre máximo una semana de implementación inicial y pruebas funcionales. |

# 3. Alcance de la semana {#alcance-de-la-semana}

Durante esta semana se debe construir un flujo inicial completo que permita probar Onboarding Break con un negocio piloto. La prioridad es demostrar que el sistema puede capturar información, procesarla, pedir faltantes, generar un prompt y dejarlo listo para consumo operativo.

| **Tipo** | **Elemento** |
|:---|:---|
| Incluido | Nueva pestaña Onboarding Break en Simple Leads. |
| Incluido | Formulario para ingresar web, Instagram, Facebook y TikTok, exigiendo mínimo una fuente. |
| Incluido | Worker Python para scraping básico/controlado de fuentes públicas. |
| Incluido | Normalización inicial de información pública en categorías útiles. |
| Incluido | Agente IA de brechas para detectar datos obligatorios faltantes. |
| Incluido | Formulario dinámico para que el usuario complete brechas hasta que estén resueltas. |
| Incluido | Agente IA generador del prompt maestro segmentado. |
| Incluido | Tabla de versiones con compiled_prompt completo para consumo por n8n. |
| Incluido | Primer apartado de settings para editar secciones y regenerar el prompt. |
| Incluido | Auditoría mínima de fuentes, brechas, respuestas, cambios y publicaciones. |
| No incluido | Scraping avanzado autenticado de redes privadas o cuentas que requieran login. |
| No incluido | Panel gerencial avanzado, métricas históricas y aprobación multirol compleja. |
| No incluido | Editor visual sofisticado de prompt con diff avanzado. |

# 4. Flujo objetivo de Onboarding Break {#flujo-objetivo-de-onboarding-break}

El flujo objetivo se diseñará como un ciclo controlado y auditable. El usuario no debe saltarse etapas obligatorias ni publicar un bot incompleto. A la vez, el proceso debe sentirse simple en el dashboard.

| **Paso** | **Fase** | **Descripción** |
|:---|:---|:---|
| 1 | Nueva pestaña | El usuario entra a Simple Leads y abre Onboarding Break. |
| 2 | Fuentes públicas | Ingresa web, Instagram, Facebook o TikTok. Debe existir mínimo una fuente válida. |
| 3 | Scraping Python | El worker captura texto, metadatos, enlaces, descripciones, horarios, servicios y señales públicas disponibles. |
| 4 | Normalización | La información se limpia, deduplica y clasifica en categorías: negocio, servicios, sedes, horarios, FAQs, tono, restricciones y canales. |
| 5 | Agente IA de brechas | Compara la información contra la matriz obligatoria y determina qué está completo, incompleto, ambiguo o contradictorio. |
| 6 | Preguntas al usuario | El dashboard muestra solo las brechas faltantes. El usuario responde en lenguaje natural o con opciones guiadas. |
| 7 | Agente IA de interpretación | Interpreta las respuestas del usuario, las normaliza y completa los campos técnicos. Si algo sigue faltando, vuelve a pedirlo. |
| 8 | Generación del prompt | Cuando todo está completo, el agente generador crea el prompt maestro por secciones y plantillas. |
| 9 | Prompt creado | El sistema informa que el flujo fue creado y muestra la estructura generada del bot. |
| 10 | Settings | El usuario puede editar comportamiento, objetivo, FAQs, plantillas, filtros, horarios, ubicaciones, restricciones e integraciones. |
| 11 | Regeneración | Al guardar settings, el cambio vuelve al agente IA, se valida, se regenera el bloque afectado y se crea una nueva versión. |
| 12 | Publicación | La versión publicada queda guardada en Supabase y n8n consume el compiled_prompt activo. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>Regla de oro del flujo</strong></p>
<p>El usuario puede escribir en lenguaje natural, pero el sistema siempre debe convertir esa respuesta en datos estructurados. Si un campo obligatorio no se entiende o queda incompleto, no se genera ni se publica el prompt.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 5. Arquitectura mínima viable {#arquitectura-mínima-viable}

| **Componente** | **Responsabilidad** |
|:---|:---|
| Frontend Simple Leads | Nueva pestaña Onboarding Break, formularios, estados, brechas, vista de prompt generado y settings. |
| Backend API | Crea proyectos, valida fuentes, dispara jobs, guarda datos, consulta estados, compila prompt y expone versión publicada. |
| Worker Python | Hace scraping, extracción de texto, limpieza, parsing básico y normalización inicial. |
| Agente IA de brechas | Clasifica datos extraídos, identifica faltantes y genera preguntas guiadas. |
| Agente IA generador | Construye prompt maestro, actualiza secciones desde settings y genera nuevas versiones. |
| Supabase | Persistencia de fuentes, datos extraídos, brechas, respuestas, secciones, plantillas, versiones y auditoría. |
| n8n | Consume el prompt activo desde Supabase y lo inyecta en el AI Engine conversacional. |

# 6. Roadmap de una semana por día {#roadmap-de-una-semana-por-día}

El siguiente roadmap está diseñado para entregar una versión funcional en máximo siete días. Puede ejecutarse como sprint técnico intensivo, priorizando un MVP probado de punta a punta.

| **Día** | **Objetivo** | **Actividades principales** | **Entregable** |
|:---|:---|:---|:---|
| Día 1 | Base del módulo y modelo de datos | Crear nueva pestaña Onboarding Break en Simple Leads. Definir estados del onboarding. Crear tablas principales en Supabase. Crear endpoints base para crear proyecto, guardar fuentes y consultar estado. | Pestaña visible, proyecto creado en Supabase, fuentes guardadas y estructura inicial lista. |
| Día 2 | Captura de fuentes y scraping Python | Implementar formulario de fuentes con mínimo una URL. Crear worker Python para web scraping básico de página web y captura simple de perfiles públicos. Guardar resultados crudos y errores por fuente. | Fuentes procesadas con status, extracted_data inicial y manejo de errores. |
| Día 3 | Normalización y agente de brechas | Normalizar datos extraídos por categoría. Implementar matriz obligatoria base. Conectar agente IA para detectar campos faltantes, ambiguos y contradictorios. Generar preguntas para el usuario. | Brechas creadas automáticamente y mostradas en dashboard. |
| Día 4 | Formulario dinámico de brechas e interpretación IA | Construir pantalla para responder brechas. Enviar respuestas al agente IA para normalizar. Actualizar estados hasta resolver campos obligatorios. Bloquear avance si falta algo. | El usuario completa brechas y el proyecto pasa a ready_for_generation. |
| Día 5 | Generación del prompt maestro | Crear agente generador del prompt. Construir secciones: contexto, comportamiento, objetivo, datos obligatorios, flujo, plantillas, FAQs, validaciones e integración. Guardar secciones y compiled_prompt. | Prompt maestro generado, segmentado y guardado como versión borrador. |
| Día 6 | Settings y regeneración controlada | Crear pantalla de settings por módulos. Permitir editar FAQs, plantillas, comportamiento, filtros, ubicaciones, horarios y restricciones. Al guardar, enviar al agente IA y crear nueva versión. | Settings funcionales, cambios auditados y nueva versión generada. |
| Día 7 | Publicación, integración n8n y QA end-to-end | Publicar una versión activa en Supabase. Crear endpoint/query para que n8n lea compiled_prompt por business_id/bot_id. Probar flujo completo con negocio piloto y documentar hallazgos. | Versión published consumible por n8n, QA funcional y checklist de aceptación completado. |

## Día 1 - Base del módulo y modelo de datos

- Crear ruta o pestaña Onboarding Break dentro del dashboard Simple Leads.

- Definir estados operativos: draft, sources_pending, scraping_in_progress, requires_client_input, ready_for_generation, prompt_generated, changes_pending, published.

- Crear tablas base en Supabase: onboarding_break_projects, onboarding_sources, onboarding_extracted_data, onboarding_gaps, onboarding_answers, prompt_sections, prompt_templates, prompt_versions, audit_logs.

- Crear endpoint POST /onboarding-break/projects para iniciar proyecto.

- Crear endpoint POST /onboarding-break/projects/{id}/sources para guardar fuentes.

- Registrar auditoría al crear proyecto y guardar fuentes.

## Día 2 - Captura de fuentes y scraping Python

- Validar que el usuario ingrese al menos una fuente: web, Instagram, Facebook o TikTok.

- Crear job asincrónico o endpoint interno para disparar scraping.

- Implementar scraping de página web con httpx/requests + BeautifulSoup/trafilatura.

- Implementar extracción limitada para perfiles públicos: bio, nombre, descripción, enlaces y texto visible cuando sea posible.

- Guardar cada fuente con status: pending, processing, completed, failed o limited.

- Guardar errores sin bloquear todo el onboarding si otras fuentes sí funcionan.

## Día 3 - Normalización y agente de brechas

- Convertir el texto extraído en categorías: identidad, servicios, productos, ubicaciones, horarios, FAQs, tono, restricciones, canales y evidencias.

- Crear matriz obligatoria base por negocio.

- Enviar datos normalizados al agente IA de brechas.

- Crear registros en onboarding_gaps para campos faltantes, ambiguos o contradictorios.

- Generar preguntas simples para el usuario, priorizando opciones cerradas.

- Cambiar estado del proyecto a requires_client_input si hay brechas obligatorias.

## Día 4 - Formulario dinámico de brechas e interpretación IA

- Mostrar en dashboard solo las brechas abiertas.

- Permitir que el usuario responda en lenguaje natural o selección guiada.

- Enviar cada respuesta al agente IA de interpretación para normalizar el valor.

- Guardar raw_answer y normalized_value.

- Si el dato sigue incompleto, mantener brecha abierta y volver a preguntar solo lo faltante.

- Cuando no existan brechas obligatorias abiertas, cambiar estado a ready_for_generation.

## Día 5 - Generación del prompt maestro

- Definir plantilla base del prompt maestro por secciones.

- Generar prompt_sections con bloques editables.

- Generar prompt_templates con condiciones, variables y contenido literal.

- Compilar el prompt completo en prompt_versions.compiled_prompt.

- Marcar versión como draft o generated.

- Mostrar al usuario estructura generada: comportamiento, objetivo, flujo, plantillas, FAQs, validaciones e integraciones.

## Día 6 - Settings y regeneración controlada

- Crear apartado settings luego de que el prompt exista.

- Permitir editar módulos: comportamiento, objetivo, preguntas filtro, datos obligatorios, FAQs, plantillas, ubicaciones, horarios, restricciones e integraciones.

- Guardar cada cambio en settings_changes o audit_logs.

- Enviar cambios al agente generador para validar consistencia.

- Regenerar solo secciones afectadas y crear una nueva versión borrador.

- Mantener versión anterior disponible para rollback.

## Día 7 - Publicación, integración n8n y QA end-to-end

- Permitir publicar una versión del prompt.

- Garantizar que solo exista una versión active/published por proyecto o bot.

- Crear query o endpoint para que n8n recupere compiled_prompt activo.

- Probar flujo completo: fuentes -\> scraping -\> brechas -\> respuestas -\> prompt -\> settings -\> nueva versión -\> publicación -\> consumo n8n.

- Validar auditoría y estados.

- Documentar bugs, mejoras y backlog posterior.

# 7. Detalle técnico por frente de trabajo {#detalle-técnico-por-frente-de-trabajo}

## 7.1 Nueva pestaña Onboarding Break en Simple Leads {#nueva-pestaña-onboarding-break-en-simple-leads}

La nueva pestaña debe funcionar como un wizard por pasos. El usuario no debe ver de entrada un prompt técnico completo, sino un proceso guiado: fuentes, procesamiento, brechas, generación, settings y publicación.

| **Paso del wizard** | **Funcionalidad** |
|:---|:---|
| Paso 1 - Fuentes | Formulario para web, Instagram, Facebook y TikTok. Debe bloquear si no existe ninguna fuente. |
| Paso 2 - Procesamiento | Pantalla de estados por fuente y mensajes de avance. |
| Paso 3 - Brechas | Preguntas generadas por IA para completar datos obligatorios. |
| Paso 4 - Prompt generado | Resumen estructurado del prompt maestro, no necesariamente todo el texto completo. |
| Paso 5 - Settings | Módulos editables para ajustar configuración posterior. |
| Paso 6 - Publicación | Botón para publicar versión activa y dejarla disponible para n8n. |

## 7.2 Scraping con Python {#scraping-con-python}

El scraping debe ejecutarse fuera del frontend. La recomendación es un worker Python porque permite manejar extracción, parsing, limpieza y procesamiento asincrónico con mayor flexibilidad. En la primera semana no se debe intentar scraping privado ni autenticado; se debe capturar solo información pública y disponible.

| **Elemento** | **Descripción** |
|:---|:---|
| Entrada | Lista de fuentes del proyecto: URL web, Instagram, Facebook, TikTok. |
| Proceso | Validar URL, descargar contenido público, limpiar HTML, extraer texto útil, detectar metadatos y dividir por bloques. |
| Salida | Registros normalizables con source_id, category, key, value, confidence y evidence_text. |
| Errores | Timeout, fuente privada, contenido bloqueado, HTML vacío, redirección inválida o perfil no accesible. |
| Persistencia | Guardar resultado por fuente, incluso si falla, para que exista trazabilidad. |

## 7.3 Agente IA de brechas {#agente-ia-de-brechas}

El agente de brechas recibe la información normalizada y la compara con la matriz obligatoria. Su salida debe ser estructurada, no texto libre. Debe indicar qué campo falta, por qué falta, qué pregunta se debe hacer y si el campo bloquea o no la generación del prompt.

| **Elemento** | **Descripción** |
|:---|:---|
| Input | Datos normalizados, fuentes, evidencias y matriz obligatoria. |
| Output | Lista de brechas con field_key, gap_type, severity, question_to_client, status y blocking. |
| Reglas | No generar prompt si existen brechas blocking abiertas. |
| Validación | Si una respuesta es ambigua, mantener la brecha abierta y pedir aclaración. |

## 7.4 Agente IA generador y actualizador del prompt {#agente-ia-generador-y-actualizador-del-prompt}

El agente generador se activa cuando la matriz obligatoria está completa. Construye el prompt maestro por secciones y plantillas. También se activa cuando el usuario edita settings, pero en ese caso debe regenerar solo las secciones afectadas para evitar romper todo el flujo.

| **Función** | **Descripción** |
|:---|:---|
| Generación inicial | Crea prompt_sections, prompt_templates y prompt_versions.compiled_prompt. |
| Actualización desde settings | Recibe sección editada, valida consistencia, actualiza bloque afectado y crea nueva versión. |
| Control de alucinación | Toda situación crítica debe resolverse con plantilla o regla explícita. |
| Versionado | Cada generación crea una versión, nunca sobrescribe silenciosamente la publicada. |

# 8. Modelo recomendado en Supabase {#modelo-recomendado-en-supabase}

La base de datos debe permitir dos cosas al mismo tiempo: ejecutar rápido el bot usando un compiled_prompt completo y mantener el contenido editable por módulos. Por eso se recomienda una estructura híbrida: secciones y plantillas separadas para edición, más una tabla de versiones compiladas para ejecución.

<table>
<colgroup>
<col style="width: 33%" />
<col style="width: 33%" />
<col style="width: 33%" />
</colgroup>
<thead>
<tr>
<th style="text-align: left;"><strong>Tabla</strong></th>
<th style="text-align: left;"><strong>Campos principales sugeridos</strong></th>
<th style="text-align: left;"><strong>Propósito</strong></th>
</tr>
</thead>
<tbody>
<tr>
<td style="text-align: left;">onboarding_break_projects</td>
<td style="text-align: left;">id uuid PK<br />
business_id uuid<br />
bot_id uuid nullable<br />
status text<br />
created_by uuid<br />
approved_by uuid nullable<br />
created_at timestamp<br />
updated_at timestamp</td>
<td style="text-align: left;">Proyecto principal de onboarding por negocio.</td>
</tr>
<tr>
<td style="text-align: left;">onboarding_sources</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
source_type text<br />
url text<br />
status text<br />
last_scraped_at timestamp<br />
error_message text<br />
raw_snapshot text nullable</td>
<td style="text-align: left;">Fuentes ingresadas y estado del scraping.</td>
</tr>
<tr>
<td style="text-align: left;">onboarding_extracted_data</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
source_id uuid FK<br />
category text<br />
field_key text<br />
value text<br />
confidence numeric<br />
evidence_text text<br />
status text</td>
<td style="text-align: left;">Datos candidatos extraídos y normalizados.</td>
</tr>
<tr>
<td style="text-align: left;">onboarding_required_matrix</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
category text<br />
field_key text<br />
label text<br />
requirement_type text<br />
validation_rule jsonb<br />
is_blocking boolean<br />
status text</td>
<td style="text-align: left;">Matriz de datos obligatorios, opcionales o condicionales.</td>
</tr>
<tr>
<td style="text-align: left;">onboarding_gaps</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
field_key text<br />
gap_type text<br />
severity text<br />
question_to_client text<br />
is_blocking boolean<br />
status text<br />
resolved_at timestamp</td>
<td style="text-align: left;">Brechas detectadas por el agente IA.</td>
</tr>
<tr>
<td style="text-align: left;">onboarding_answers</td>
<td style="text-align: left;">id uuid PK<br />
gap_id uuid FK<br />
project_id uuid FK<br />
raw_answer text<br />
normalized_value jsonb<br />
interpreted_by_ai boolean<br />
confidence numeric<br />
status text<br />
created_at timestamp</td>
<td style="text-align: left;">Respuestas del usuario e interpretación técnica.</td>
</tr>
<tr>
<td style="text-align: left;">prompt_sections</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
section_key text<br />
title text<br />
content text<br />
status text<br />
version_number int<br />
updated_by uuid<br />
updated_at timestamp</td>
<td style="text-align: left;">Secciones editables del prompt.</td>
</tr>
<tr>
<td style="text-align: left;">prompt_templates</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
template_key text<br />
trigger_condition text<br />
content text<br />
variables jsonb<br />
status text<br />
version_number int</td>
<td style="text-align: left;">Plantillas literales por intención o condición.</td>
</tr>
<tr>
<td style="text-align: left;">prompt_versions</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
version_number int<br />
compiled_prompt text<br />
status text<br />
is_active boolean<br />
created_by uuid<br />
published_at timestamp<br />
created_at timestamp</td>
<td style="text-align: left;">Prompt completo listo para ejecución por n8n.</td>
</tr>
<tr>
<td style="text-align: left;">settings_changes</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
section_key text<br />
old_value jsonb<br />
new_value jsonb<br />
change_reason text<br />
created_by uuid<br />
created_at timestamp</td>
<td style="text-align: left;">Cambios hechos desde settings.</td>
</tr>
<tr>
<td style="text-align: left;">audit_logs</td>
<td style="text-align: left;">id uuid PK<br />
project_id uuid FK<br />
actor_id uuid<br />
action text<br />
entity_type text<br />
entity_id uuid<br />
before_json jsonb<br />
after_json jsonb<br />
source text<br />
created_at timestamp</td>
<td style="text-align: left;">Auditoría transversal de todo el flujo.</td>
</tr>
</tbody>
</table>

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>Tabla crítica para n8n</strong></p>
<p>La tabla prompt_versions debe tener una fila publicada y activa por proyecto/bot. n8n no debería leer varias secciones sueltas; debería consultar el compiled_prompt activo y usarlo como system prompt o configuración principal del AI Engine conversacional.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

## 8.1 Query conceptual para que n8n consuma el prompt {#query-conceptual-para-que-n8n-consuma-el-prompt}

En n8n, el flujo puede consultar Supabase/PostgreSQL antes del AI Engine conversacional. La consulta debe recuperar únicamente la versión activa del negocio correspondiente.

SELECT compiled_prompt\
FROM prompt_versions\
WHERE project_id = :project_id\
AND status = \'published\'\
AND is_active = true\
ORDER BY version_number DESC\
LIMIT 1;

# 9. Lógica de generación y publicación del prompt {#lógica-de-generación-y-publicación-del-prompt}

| **Paso** | **Acción** | **Resultado** |
|:---|:---|:---|
| 1 | Validar brechas | Confirmar que no existan gaps blocking abiertos. |
| 2 | Generar secciones | Crear o actualizar prompt_sections por bloques: contexto, comportamiento, objetivo, flujo, reglas, plantillas, FAQs, validaciones e integraciones. |
| 3 | Generar plantillas | Crear prompt_templates con condición de activación, contenido literal y variables permitidas. |
| 4 | Compilar prompt | Unir secciones y plantillas en un compiled_prompt completo. |
| 5 | Crear versión | Guardar en prompt_versions como draft/generated. |
| 6 | Publicar | Marcar versión como published/is_active=true y desactivar versiones anteriores. |
| 7 | Consumir | n8n lee el compiled_prompt activo por project_id, business_id o bot_id. |

# 10. Integración con n8n {#integración-con-n8n}

La integración con n8n debe ser simple para la primera versión: antes de ejecutar el agente conversacional, el workflow consulta la versión activa del prompt en Supabase. Esto evita editar manualmente el prompt dentro del nodo cada vez que se cambian settings.

| **Elemento** | **Descripción** |
|:---|:---|
| Entrada del workflow | conversation_id, business_id o bot_id, mensaje entrante y canal. |
| Consulta a Supabase | Obtener compiled_prompt activo desde prompt_versions. |
| AI Engine conversacional | Usar compiled_prompt como configuración principal del asistente. |
| Memoria | Mantener Postgres Chat Memory o la memoria definida por el flujo actual. |
| Acciones externas | Crear cita, actualizar contacto, etiquetas, cancelar, reprogramar o derivar humano según reglas del prompt. |
| Auditoría | Registrar versión de prompt usada en cada conversación si se requiere trazabilidad avanzada. |

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<thead>
<tr>
<th><p><strong>Recomendación operativa</strong></p>
<p>Guardar también prompt_version_id en logs conversacionales o eventos relevantes. Así, si el bot responde mal, se puede saber exactamente qué versión del prompt estaba activa en ese momento.</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

# 11. Criterios de aceptación por día {#criterios-de-aceptación-por-día}

| **Día** | **Criterio de aceptación** |
|:---|:---|
| Día 1 | Se puede crear un proyecto Onboarding Break y guardar fuentes en Supabase. |
| Día 2 | El worker Python procesa al menos una página web y registra datos o error por fuente. |
| Día 3 | El agente IA crea brechas a partir de la matriz obligatoria. |
| Día 4 | El usuario completa brechas y el sistema bloquea avance si faltan datos obligatorios. |
| Día 5 | Se genera un prompt maestro segmentado y una versión compilada. |
| Día 6 | Un cambio en settings crea una nueva versión borrador y queda auditado. |
| Día 7 | n8n puede leer el compiled_prompt activo desde Supabase y usarlo en el flujo piloto. |

# 12. Riesgos y mitigaciones {#riesgos-y-mitigaciones}

| **Riesgo** | **Impacto** | **Mitigación** |
|:---|:---|:---|
| Scraping bloqueado por redes sociales | No se obtiene información suficiente. | Permitir continuar con fuentes disponibles y pedir datos faltantes al usuario. |
| Respuestas ambiguas del usuario | La brecha no se completa correctamente. | Usar interpretación IA y, si no hay confianza, volver a preguntar con opciones cerradas. |
| Prompt demasiado largo | Dificultad para mantener y actualizar. | Guardar secciones y plantillas por separado, compilar solo para ejecución. |
| Cambios en settings rompen reglas | Bot responde de forma inconsistente. | Regeneración controlada por IA, versionado y rollback. |
| n8n consume versión incorrecta | Bot usa prompt viejo o borrador. | Query estricta por status=published e is_active=true. |
| Falta de trazabilidad | No se sabe de dónde salió un dato. | Guardar evidence_text, source_id y audit_logs. |

# 13. Backlog posterior a la semana {#backlog-posterior-a-la-semana}

- Comparador visual de versiones del prompt.

- Aprobación multirol antes de publicar.

- Vista de calidad del prompt con score de completitud.

- Pruebas automáticas conversacionales con casos simulados.

- Métricas de tiempo de onboarding por negocio.

- Reintento programado de scraping y actualización periódica de fuentes.

- Integración con plantillas aprobadas por canal.

- Editor avanzado de plantillas con validación de variables.

- Registro de prompt_version_id por conversación en producción.

- Rollback desde dashboard con comparación antes/después.
