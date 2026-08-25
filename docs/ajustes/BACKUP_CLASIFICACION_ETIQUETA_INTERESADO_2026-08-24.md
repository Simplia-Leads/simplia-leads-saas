# Backup — Clasificación oficial de etapas del bot (antes del ajuste "interesado" vs "solicita_informacion")

**Fecha del backup:** 2026-08-24
**Estado (actualizado 2026-08-24):** el ajuste ya fue aprobado, implementado y desplegado — ver
[PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md) para la
clasificación vigente. Este documento queda como el punto de restauración/comparación del ESTADO ANTERIOR al
cambio (útil para diferenciar "antes/después" o para revertir si hiciera falta), no como el estado actual.

**Motivo original:** punto de restauración antes de evaluar el ajuste propuesto en [PROPUESTA_AJUSTE_ETIQUETA_INTERESADO_SEGUN_SQL_META.md](PROPUESTA_AJUSTE_ETIQUETA_INTERESADO_SEGUN_SQL_META.md). Este documento es la copia fiel de lo que había en producción antes del cambio del 2026-08-24.

**Fuente exacta:** `supabase/functions/onboarding-bre-api/index.ts`, líneas 1575-1632 — el generador `buildMatcherCode()` que produce el clasificador de conversaciones (`bre.matcher_versions.matcher_code`) para cada negocio. La lógica de `STAGES`/reglas es **compartida por todos los negocios**; solo `TEMPLATE_GROUPS` (las frases de cada plantilla) varía por negocio.

## STAGES (etiquetas válidas)

```js
const STAGES = {
  WELCOME: "bienvenida",
  REQUESTS_INFORMATION: "solicita_informacion",
  INTERESTED: "interesado",
  NOT_INTERESTED: "desinteresado",
  APPOINTMENT_SCHEDULED: "cita_agendada",
  HAS_DOUBTS: "tiene_dudas"
};

const DEFAULT_STAGE_WHEN_NO_MATCH = STAGES.REQUESTS_INFORMATION;
```

## Clasificación oficial vigente (comentario fuente, verbatim)

```
- bienvenida: aplica para citas y reuniones. SOLO PLANTILLA_BIENVENIDA, PLANTILLA_BIENVENIDA_CON_DATOS, PLANTILLA_BIENVENIDA_FALTAN_DATOS y PLANTILLA_BIENVENIDA_SIN_DATOS.

- solicita_informacion: aplica para citas y reuniones. Va toda la información del
  negocio, preguntas FAQ, guía del usuario hacia agendamiento, consultas/respuestas
  sobre preguntas del usuario y PLANTILLA_AGRADECIMIENTO_LIMITADO. También es el
  fallback cuando no hay match claro.
- solicita_informacion solo citas: PLANTILLA_SIN_CITAS, PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR,
  PLANTILLA_NUMERO_OBLIGATORIO, PLANTILLA_MIS_CITAS.
- solicita_informacion solo reuniones: PLANTILLA_CONSULTA_UNA_REUNION,
  PLANTILLA_CONSULTA_VARIAS_REUNIONES, PLANTILLA_CONSULTA_SIN_REUNIONES,
  PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR, PLANTILLA_NUMERO_OBLIGATORIO,
  PLANTILLA_CANCELACION_ABORTADA.

- interesado común: PLANTILLA_CLIENTE_INTERESADO, PLANTILLA_AGRADECIMIENTO_UTIL y
  plantillas de recolección/datos incompletos de cita o reunión.
- interesado solo citas: cuando se muestra la sede con detalle (nombre, dirección,
  horario, maps) [PLANTILLA_REFERENCIA_MATCH]; además PLANTILLA_INTERES_CON_CIUDAD,
  PLANTILLA_INTERES_CON_AGENCIA, PLANTILLA_CIUDADES, PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA,
  PLANTILLA_UBICACIONES_CON_CIUDAD, PLANTILLA_DATOS_CITA, PLANTILLA_DATOS_INCOMPLETOS,
  PLANTILLA_FECHA_PASADA, PLANTILLA_HORA_INTERVALO, PLANTILLA_HORA_FUERA_DE_ATENCION,
  PLANTILLA_HORA_OCUPADA, PLANTILLA_NO_AGENDAR_HOY.
- interesado solo reuniones: cuando se muestran horarios disponibles
  [PLANTILLA_MOSTRAR_HORARIOS]; además PLANTILLA_NO_AGENDAR_HOY, PLANTILLA_FECHA_PASADA,
  PLANTILLA_DIA_NO_HABIL, PLANTILLA_HORA_NO_EN_PUNTO, PLANTILLA_HORA_FUERA_DE_ATENCION,
  PLANTILLA_HORA_OCUPADA, PLANTILLA_MOSTRAR_HORARIOS, PLANTILLA_DATOS_REUNION,
  PLANTILLA_DATOS_REUNION_INCOMPLETOS, PLANTILLA_PEDIR_UBICACION_REUNION.

- desinteresado común: SOLO PLANTILLA_NO_INTERES, PLANTILLA_NO_APLICA,
  PLANTILLA_LENGUAJE_OFENSIVO_CIERRE, PLANTILLA_NO_AYUDA o PLANTILLA_EQUIVOCACION_CHAT.
- desinteresado solo citas: PLANTILLA_UBICACION_DESCONOCIDA,
  PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA, PLANTILLA_CIUDAD_SIN_AGENCIA,
  PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE, PLANTILLA_UBICACIONES_SIN_CIUDAD,
  PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD.

- cita_agendada: SOLO PLANTILLA_CONFIRMACION o PLANTILLA_CONFIRMACION_REUNION.
- tiene_dudas: solo PLANTILLA_CLIENTE_TIENE_DUDAS.
```

## STAGE_ALIASES (sinónimos que el clasificador normaliza a cada etapa)

```js
const STAGE_ALIASES = {
  bienvenida: STAGES.WELCOME,
  welcome: STAGES.WELCOME,

  solicita_informacion: STAGES.REQUESTS_INFORMATION,
  solicita_inforamcion: STAGES.REQUESTS_INFORMATION,
  solicitud_informacion: STAGES.REQUESTS_INFORMATION,
  solicitud_de_informacion: STAGES.REQUESTS_INFORMATION,
  pedir_datos: STAGES.REQUESTS_INFORMATION,

  interesado: STAGES.INTERESTED,
  interes: STAGES.INTERESTED,
  lead_calificado: STAGES.INTERESTED,
  marcar_interesado: STAGES.INTERESTED,

  desinteresado: STAGES.NOT_INTERESTED,
  no_interesado: STAGES.NOT_INTERESTED,
  no_interes: STAGES.NOT_INTERESTED,
  no_aplica: STAGES.NOT_INTERESTED,

  cita_agendada: STAGES.APPOINTMENT_SCHEDULED,
  agenda_cita: STAGES.APPOINTMENT_SCHEDULED,
  agendar_cita: STAGES.APPOINTMENT_SCHEDULED,
  reunion_agendada: STAGES.APPOINTMENT_SCHEDULED,
  reunion_registrada: STAGES.APPOINTMENT_SCHEDULED,
  agendado: STAGES.APPOINTMENT_SCHEDULED,

  tiene_dudas: STAGES.HAS_DOUBTS,
  dudas: STAGES.HAS_DOUBTS,
  cliente_tiene_dudas: STAGES.HAS_DOUBTS,
  derivacion_humano: STAGES.HAS_DOUBTS,
  asesor: STAGES.HAS_DOUBTS
};
```

## Por qué importa este backup (impacto en facturación)

`interesado` **no es solo una etiqueta de funnel**: es literalmente `sqlTags` en `DEFAULT_TAG_CONFIG` (`src/domain/dashboard/tagConfig.ts:63`), y es la etiqueta que dispara el conteo de **"SQL calificado" facturable** (`public.billing_qualified_leads`, cuenta la PRIMERA vez que una conversación recibe esta etiqueta — ver `CLAUDE.md`). Cualquier cambio en qué plantillas disparan `interesado` cambia, para **todos los negocios**, cuántos SQLs se les cobra por periodo. Por eso este backup existe: para poder comparar "antes/después" con evidencia exacta si el ajuste se aprueba y hay que auditar el impacto, o revertirlo.

## Cómo restaurar si hace falta

Si el ajuste se aplica en código y se necesita revertir: reemplazar el bloque de comentario de clasificación (líneas ~1584-1595 de `onboarding-bre-api/index.ts`) por el texto de la sección "Clasificación oficial vigente" de este documento, y volver a desplegar la función. Los negocios que ya tengan una versión de matcher generada con la regla nueva **no se revierten solos** — hay que regenerar (nuevo "Generar" en Ajustes → Bot) para que tomen el matcher restaurado.
