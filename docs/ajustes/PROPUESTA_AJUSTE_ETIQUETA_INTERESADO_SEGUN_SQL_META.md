# Propuesta: ajustar qué plantillas marcan "interesado" (SQL) según la definición de Meta

**Fecha:** 2026-08-24 · **Estado: SUPERADA — ver [PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md)**

> Este documento fue el borrador inicial enviado para revisión. La versión revisada y aprobada
> (con reglas más precisas — compuerta de calificación, plantillas condicionales según la
> intención real del usuario, plantilla nueva recomendada) es
> `PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md`, que además ya está implementada y
> desplegada en producción (2026-08-24). Se conserva este documento como referencia histórica
> del razonamiento inicial, no como la clasificación vigente.

**Backup del estado actual:** [BACKUP_CLASIFICACION_ETIQUETA_INTERESADO_2026-08-24.md](BACKUP_CLASIFICACION_ETIQUETA_INTERESADO_2026-08-24.md)
**Catálogo completo de plantillas:** [CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md](CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md)

---

## 1. Por qué se hace este ajuste

Hoy, `interesado` se está aplicando en más momentos de la conversación de los que corresponde a un **SQL (Sales Qualified Lead)** real. Resultado: hay muchas conversaciones marcadas `interesado` que en realidad son solo un cliente pidiendo información o navegando ubicaciones, sin haber mostrado todavía intención de compra concreta.

### Definición de referencia (Meta Leads)

> Un **SQL** en el contexto de leads de Meta (Facebook e Instagram Ads) es un **Sales Qualified Lead**: un contacto que ya demostró **intención de compra** y cumple los requisitos para ser atendido por el equipo comercial — pasó el filtro inicial y tiene **un problema claro y disposición para hablar con un vendedor / avanzar**.

Aplicando este criterio a nuestro bot: una conversación debería marcarse `interesado` solo cuando el usuario **ya mostró intención de compra explícita o ya está tomando una acción concreta hacia agendar** (dio sus datos, intentó una fecha/hora, confirmó que quiere avanzar). Si el usuario solo está preguntando, navegando ubicaciones o recibiendo información general, la etiqueta correcta es `solicita_informacion` — que ya existe en el sistema y es exactamente para eso.

### Por qué importa (no es solo cosmético)

`interesado` es la etiqueta `sqlTags` del embudo (`DEFAULT_TAG_CONFIG` en `src/domain/dashboard/tagConfig.ts`) y es la que dispara el **conteo de SQL facturable** (`public.billing_qualified_leads`: la primera vez que una conversación recibe esta etiqueta, se cuenta como SQL cobrable, y ese conteo **nunca se revierte**). Es decir: este ajuste no solo limpia el funnel/reportería — **cambia cuántos SQLs se le cobran a cada negocio por periodo**. Por eso se documenta como propuesta formal antes de tocar nada, y por eso existe el backup.

---

## 2. Metodología

Se revisó cada plantilla que hoy dispara `interesado` (ver backup) y se le aplicó esta pregunta: **¿el usuario, en el momento en que el bot usa esta plantilla, ya mostró intención de compra o ya está actuando para agendar (dio datos, propuso fecha/hora, confirmó que quiere avanzar)?**

- **Sí** → se queda en `interesado`.
- **No** (es solo información, navegación de ubicación, o un cierre genérico) → pasa a `solicita_informacion`.

---

## 3. Tabla de cambios propuestos

### Comunes (citas y reuniones)

| Plantilla | Etapa actual | Etapa propuesta | Justificación |
|---|---|---|---|
| `PLANTILLA_CLIENTE_INTERESADO` | interesado | **interesado (sin cambio)** | Es la respuesta directa a que el usuario dijo explícitamente que le interesa. Es la señal de SQL más clara que existe en el flujo. |
| `PLANTILLA_DATOS_CITA` / `PLANTILLA_DATOS_INCOMPLETOS` (citas) | interesado | **interesado (sin cambio)** | El usuario ya está entregando sus datos para agendar — acción concreta hacia la compra/servicio. |
| `PLANTILLA_DATOS_REUNION` / `PLANTILLA_DATOS_REUNION_INCOMPLETOS` (reuniones) | interesado | **interesado (sin cambio)** | Mismo criterio: recolección de datos para agendar. |
| `PLANTILLA_AGRADECIMIENTO_UTIL` | interesado | **→ solicita_informacion** | Es un cierre genérico tras responder una pregunta ("me alegra haber podido ayudar con la información que necesita"). No hay intención de compra confirmada — es prácticamente el mismo caso que `PLANTILLA_AGRADECIMIENTO_LIMITADO`, que **ya está** en `solicita_informacion`. Es la inconsistencia más clara del catálogo actual. |

### Solo citas

| Plantilla | Etapa actual | Etapa propuesta | Justificación |
|---|---|---|---|
| `PLANTILLA_INTERES_CON_CIUDAD` | interesado | **interesado (sin cambio)** | Responde a interés explícito ya expresado por el usuario ("me alegra que le interese"), variante de `PLANTILLA_CLIENTE_INTERESADO` cuando ya se conoce la ciudad. |
| `PLANTILLA_INTERES_CON_AGENCIA` | interesado | **interesado (sin cambio)** | Mismo caso: interés explícito ya expresado, con sede ya identificada. |
| `PLANTILLA_FECHA_PASADA` | interesado | **interesado (sin cambio)** | El usuario ya propuso una fecha para agendar (aunque inválida) — es una acción concreta de intento de compra. |
| `PLANTILLA_HORA_INTERVALO` | interesado | **interesado (sin cambio)** | El usuario ya propuso una hora concreta para agendar. |
| `PLANTILLA_HORA_FUERA_DE_ATENCION` | interesado | **interesado (sin cambio)** | Igual: intento activo de agendar una hora. |
| `PLANTILLA_HORA_OCUPADA` | interesado | **interesado (sin cambio)** | Igual: intento activo de agendar, el horario ya estaba tomado. |
| `PLANTILLA_NO_AGENDAR_HOY` | interesado | **interesado (sin cambio)** | El usuario quiere agendar hoy mismo — intención de compra inmediata. |
| `PLANTILLA_REFERENCIA_MATCH` (sede con detalle: nombre, dirección, horario, maps) | interesado | **→ solicita_informacion** | Es solo mostrar el detalle de una sede que coincidió con una referencia de ubicación dada por el usuario. Es información, no una acción de agendamiento todavía. |
| `PLANTILLA_CIUDADES` | interesado | **→ solicita_informacion** | Es solo preguntar desde qué ciudad escribe el usuario, para poder mostrarle sedes — un paso de navegación/ubicación, no una señal de intención de compra por sí sola. |
| `PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA` | interesado | **→ solicita_informacion** | Es mostrar sedes de una zona deducida — información, no acción de agendar. |
| `PLANTILLA_UBICACIONES_CON_CIUDAD` | interesado | **→ solicita_informacion** | Es un listado informativo de sedes ya con la ciudad conocida — mismo criterio que el listado sin ciudad, que ya es `solicita_informacion`. |

### Solo reuniones

| Plantilla | Etapa actual | Etapa propuesta | Justificación |
|---|---|---|---|
| `PLANTILLA_MOSTRAR_HORARIOS` | interesado | **interesado (sin cambio)** | El usuario ya completó los datos y está a un paso de confirmar — señal fuerte de intención de compra. |
| `PLANTILLA_DIA_NO_HABIL`, `PLANTILLA_HORA_NO_EN_PUNTO`, `PLANTILLA_HORA_FUERA_DE_ATENCION`, `PLANTILLA_HORA_OCUPADA`, `PLANTILLA_FECHA_PASADA`, `PLANTILLA_NO_AGENDAR_HOY` | interesado | **interesado (sin cambio)** | Mismo criterio que en citas: el usuario ya propuso una fecha/hora concreta para la reunión. |
| `PLANTILLA_PEDIR_UBICACION_REUNION` | interesado | **interesado (sin cambio) — marcar como punto a validar con el equipo** | Ocurre justo antes de pedir fecha/hora, ya con el usuario avanzando hacia agendar. Se deja como interesado, pero es el caso más cercano a la frontera — si el equipo prefiere un criterio más estricto, este sería el primer candidato a mover. |

---

## 4. Resumen ejecutivo de los cambios

**Pasan de `interesado` a `solicita_informacion` (5 plantillas):**

1. `PLANTILLA_AGRADECIMIENTO_UTIL` (común)
2. `PLANTILLA_REFERENCIA_MATCH` (citas)
3. `PLANTILLA_CIUDADES` (citas)
4. `PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA` (citas)
5. `PLANTILLA_UBICACIONES_CON_CIUDAD` (citas)

**Se quedan en `interesado`, con justificación de SQL real:** todas las plantillas donde el usuario ya expresó interés explícito, ya entregó datos para agendar, o ya intentó una fecha/hora concreta (14 plantillas entre citas y reuniones — ver tabla completa arriba).

**Punto a validar con el equipo:** `PLANTILLA_PEDIR_UBICACION_REUNION` — se mantiene en interesado pero es el caso limítrofe.

---

## 5. Impacto esperado

- El número de conversaciones marcadas `interesado` **debería bajar**, porque los pasos puramente informativos/de navegación de ubicación dejan de contar.
- Como `interesado` alimenta `billing_qualified_leads`, esto **reduce el conteo de SQLs facturables** frente al criterio actual (más permisivo). Es un efecto esperado y deseado del ajuste — el negocio pagaría solo por leads que de verdad cumplen la definición de SQL — pero es información que debe confirmarse antes de aprobar el cambio, porque afecta ingresos por cliente.
- El funnel del dashboard (Estrategia → Embudo) también se ve más "realista": menos SQLs, pero más alineados con clientes que de verdad muestran intención de compra.

---

## 6. Cómo se aplicaría si se aprueba (no hecho todavía)

1. Editar el bloque de clasificación (comentario + reglas) dentro de `buildMatcherCode()` en `supabase/functions/onboarding-bre-api/index.ts` (líneas ~1584-1595), moviendo las 5 plantillas de la sección "interesado" a la sección "solicita_informacion".
2. Desplegar la Edge Function.
3. **Importante:** el cambio en el generador solo afecta matchers **nuevos**. Los negocios que ya tienen una versión de matcher publicada (`bre.matcher_versions`) no se actualizan solos — hay que regenerar (nuevo "Generar" desde Ajustes → Bot) para cada negocio activo, o programar una migración que regenere en lote.
4. Verificar en 1-2 negocios de prueba que la reclasificación funciona como se espera antes de propagar a producción.

---

## 7. Pendiente por confirmar

- Confirmar si las 5 plantillas propuestas para mover a `solicita_informacion` están de acuerdo con el criterio de Meta.
- Decidir sobre el caso límite `PLANTILLA_PEDIR_UBICACION_REUNION` (reuniones): hoy se propone dejarla en `interesado` porque ocurre justo antes de pedir fecha/hora, con el usuario ya avanzando hacia agendar — pero es la plantilla más cercana a la frontera del criterio. Falta confirmar si se queda así o si debe pasar también a `solicita_informacion`.
- Confirmar el impacto en el conteo de SQLs facturables antes de tocar código en producción (ver sección 5).
