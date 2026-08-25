# SL-PMO-015 — Definición y clasificación de SQL: visión de producto

**Versión:** 1.0
**Fecha:** 2026-08-24
**Estado:** VISIÓN / PROPUESTA DE PRODUCTO — no implementada. Documento de dirección de largo plazo, distinto del
ajuste puntual de plantillas ya implementado y desplegado (ver
[docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](../ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md)).
**Origen:** documento de trabajo (.docx) de gerencia, convertido a Markdown para versionarlo junto al resto de
decisiones formales del producto (serie SL-PMO).

---

## 1. Relación con el ajuste ya implementado

El 2026-08-24 se implementó y desplegó un ajuste puntual sobre qué plantillas del bot disparan la etiqueta
`interesado` (SQL) — ver `docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`. Ese ajuste resuelve el
problema inmediato (demasiadas conversaciones marcadas `interesado` sin intención comercial real) dentro de la
arquitectura actual: un clasificador determinista que lee la última plantilla que envió el bot.

Este documento (SL-PMO-015) describe una visión más amplia: **cómo debería funcionar la calificación de SQL
como producto**, no solo como una regla de clasificación de texto. Introduce tres ideas que el ajuste de
plantillas no cubre:

1. Que la calificación de un lead como SQL sea **configurable por cliente** (qué necesidades atiende, qué
   preguntas filtro son obligatorias, qué descalifica, qué acciones cuentan como intención de avance).
2. Que la clasificación se base en **lo que dijo o hizo el usuario**, no en qué plantilla usó el bot — el mismo
   principio que ya guio el ajuste de plantillas, pero llevado a una clasificación de propósito general en vez
   de una lista fija de nombres de plantilla.
3. Que la plataforma **muestre el razonamiento** de por qué un lead es SQL (motivo, filtros cumplidos, fecha y
   mensaje que activaron la clasificación), y que separe explícitamente "es SQL" de "tiene una cita agendada".

## 2. Definición de SQL (versión de producto)

> En SimpliaLeads, consideramos un SQL (Sales Qualified Lead) a una persona que no solo solicita información,
> sino que demuestra una intención real de avanzar en el proceso comercial. Esto ocurre cuando su necesidad
> puede ser atendida, cumple los criterios de calificación definidos por tu empresa —si existen— y solicita o
> acepta un siguiente paso, como hablar con un asesor, recibir una llamada, pedir una cotización o agendar una
> cita. En pocas palabras: es un lead que ya merece atención prioritaria de tu equipo comercial.

Esta definición es consistente con la usada en el ajuste de plantillas ya implementado (intención comercial
explícita + compuerta de calificación cuando existen preguntas filtro), pero la expresa como concepto de
producto en vez de como regla de clasificador.

## 3. Arquitectura propuesta, en tres niveles

### 3.1. Configuración por cliente (onboarding)

Durante el onboarding se definiría, por negocio:

- Qué necesidades puede atender la empresa.
- Qué preguntas filtro son obligatorias, si existen.
- Qué condiciones descalifican al lead.
- Qué acciones demuestran intención de avanzar: pedir asesor, cotización, llamada, visita o cita.

Nota de continuidad con lo ya construido: el árbol de preguntas filtro (`bre.qualifying_config`,
`bre.qualifying_questions`, ver `CLAUDE.md` sección "catálogo de productos/servicios + RAG, y preguntas
filtro") ya cubre buena parte de "qué preguntas son obligatorias" y "qué descalifica". Lo que falta es
formalizar "qué acciones demuestran intención de avanzar" como configuración explícita del negocio, en vez de
una lista de nombres de plantilla fija en el código (que es como funciona hoy tras el ajuste del 2026-08-24).

### 3.2. Clasificación automática

SimpliaLeads analizaría cada respuesta del usuario y asignaría uno de estos estados:

- Solicita información.
- SQL / interesado.
- No calificado.

La clasificación se basaría en lo que dijo o hizo el usuario, **no únicamente en la plantilla enviada por el
bot**. Esto es exactamente la limitación que el ajuste de plantillas del 2026-08-24 empezó a resolver de forma
parcial (compuerta de intención comercial explícita en las plantillas condicionales, ver
`hasExplicitCommercialIntent` en `supabase/functions/_shared/bre-matcher.ts`), pero de forma acotada a dos
plantillas específicas por restricciones de arquitectura (el nodo clasificador de n8n es determinista, sin IA,
y solo puede devolver una etapa por turno). Una clasificación de propósito general como la que describe este
documento requeriría replantear esa arquitectura — no es una extensión trivial del clasificador actual.

### 3.3. Visualización en la plataforma

En cada conversación aparecería:

- Una etiqueta visible: SQL / interesado.
- La razón: por ejemplo, "Solicitó hablar con un asesor".
- Los filtros cumplidos.
- La fecha y el mensaje que activaron la clasificación.
- El estado de la cita por separado: pendiente, agendada, completada o cancelada.

Cuando un lead pase a SQL, la plataforma podría asignarlo a un vendedor, notificar al equipo y crear la
oportunidad en el CRM.

Ejemplo de la experiencia propuesta:

```
SQL / interesado
Motivo: solicitó una visita y propuso una fecha.
Calificación: cumple los filtros definidos.
Cita: pendiente de confirmación.
```

## 4. Principio rector

> El punto importante es separar siempre "es un SQL" de "tiene una cita agendada". Puede ser un SQL aunque la
> cita todavía esté pendiente.

Este principio ya es parcialmente cierto en el modelo actual — `interesado` y `cita_agendada` son etiquetas de
Chatwoot independientes que pueden coexistir en la misma conversación (ver la nota sobre "labels aditivos" en
`docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`, sección de pendientes) — pero el clasificador
actual solo devuelve UNA etapa por turno, así que hoy no está garantizado que una conversación que llega
directo a `cita_agendada` haya pasado antes por `interesado`. Formalizar esta separación como principio de
producto (con auditoría explícita del motivo, como describe la sección 3.3) resolvería esa garantía de forma
estructural, no como parche puntual.

## 5. Qué falta para implementar esta visión

Este documento describe una dirección, no un plan de implementación con fechas. Antes de convertirlo en trabajo
de ingeniería haría falta al menos:

1. Decidir si la clasificación sigue siendo un nodo determinista (sin IA, como hoy) o pasa a incorporar
   evaluación por modelo — con el costo/latencia que eso implica por mensaje, dado el volumen (cada turno de
   cada conversación de cada negocio).
2. Diseñar el esquema de auditoría de SQL (motivo, filtros cumplidos, mensaje y fecha que activaron la
   clasificación) — hoy no existe una tabla de eventos separada de `pipeline_stage`; sería una migración de
   esquema nueva. La sección 11 de `PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md` ya identificó esta misma
   necesidad (`lead_created`, `qualification_started`, `qualification_passed`, `qualification_failed`,
   `sql_created`, `appointment_started`, `appointment_booked`, `appointment_cancelled`) sin implementarla.
3. Definir cómo "asignar a un vendedor", "notificar al equipo" y "crear la oportunidad en el CRM" se integran
   con lo que ya existe (Seguimiento / Lead Action Queue, `humanFollowupQueueTags`) en vez de construir un
   sistema paralelo.
4. Evaluar el impacto en `public.billing_qualified_leads` — si SQL pasa a ser una clasificación configurable
   por cliente en vez de una etiqueta fija (`sqlTags: ["interesado"]`), el conteo facturable necesita seguir
   siendo consistente y auditable entre negocios.

## 6. Referencias

- [docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](../ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md) — ajuste puntual ya implementado, primer paso concreto hacia esta visión.
- [docs/ajustes/CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md](../ajustes/CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md) — catálogo de plantillas actual.
- [docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md](../catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md) — árbol de preguntas filtro existente, base de la configuración por cliente descrita en la sección 3.1.
