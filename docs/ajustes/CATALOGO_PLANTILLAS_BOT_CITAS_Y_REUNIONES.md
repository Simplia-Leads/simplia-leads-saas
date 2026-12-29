# Catálogo de plantillas del bot — Citas y Reuniones

**Versión:** 1.1 · **Fecha:** 2026-12-29 · **Estado:** vigente (1.1: §«Datos de una plantilla»)

## 1. Qué es este documento

Este es el **catálogo completo de las plantillas por defecto** que el compilador de prompts (`buildUniversalTemplates`, `buildAppointmentTemplates`, `buildMeetingTemplates` en [supabase/functions/onboarding-bre-api/index.ts](../../supabase/functions/onboarding-bre-api/index.ts)) inserta en el prompt del bot conversacional de n8n cuando un negocio nuevo se activa. Son el texto **literal** que el modelo debe copiar tal cual (el prompt exige "usar la plantilla literal", ver `CLAUDE.md` — nunca resumirla ni reordenar sus líneas).

Cada negocio puede luego **editarlas** desde `Asistente de Ventas → Configuración del asistente` (módulo "Plantillas", ver [PLAN_MODULO_AJUSTES_SETTINGS_BOT.md](PLAN_MODULO_AJUSTES_SETTINGS_BOT.md)); lo que aparece aquí es el valor con el que nace cada negocio, no necesariamente lo que un negocio concreto tiene publicado hoy.

**Objetivo comercial**: cada negocio tiene UNO de los dos objetivos, fijado en el onboarding y **inmutable** después (ver `CLAUDE.md`, sección "settings"):
- **`citas`** → agenda visitas presenciales en una sede/agencia.
- **`reuniones`** → agenda reuniones comerciales (Google Meet), con soporte de zona horaria del solicitante.

Las plantillas se dividen en tres grupos:
1. **Universales** — se usan en ambos objetivos, texto idéntico.
2. **Solo citas** — exclusivas de negocios con objetivo `citas`.
3. **Solo reuniones** — exclusivas de negocios con objetivo `reuniones`.

### Convenciones de los placeholders

- `[nombre]`, `[fecha]`, `[hora]`, `[agencia]`, etc. → el bot los rellena con el dato real de la conversación.
- `{listado_agencias_con_formato}`, `{zona_deducida}`, `{ciudad_no_cubierta}` → variables resueltas por el prompt/n8n antes de mostrarse.
- `${businessName}`, `${locationTerm}` (p. ej. "sucursales", "agencias", "sedes" — configurable por negocio), `${locationTermOne}` (forma singular) → se interpolan con la configuración real del negocio al compilar.
- `\\n` en el código fuente son saltos de línea dentro del texto de la plantilla; aquí se muestran ya como saltos de línea reales.
- Un bloque `{{ ... }}` es una expresión de n8n (no texto fijo) que decide si una línea se incluye o no (p. ej. pedir celular solo en ciertos canales).

### Datos de una plantilla

Cómo se editan los datos (`[nombre]`, `[fecha]`, `{listado_agencias_con_formato}`…) en Asistente de Ventas → Configuración del asistente → Plantillas, desde el 2026-12-28 (pedido del dueño). Antes se editaban letra por letra, y un dato a medias (`[nomb`) dejaba de ser un dato y le llegaba al cliente tal cual.

- **Cada dato es una sola pieza.** Reglas en `src/domain/bre/templateVariables.ts`; el editor (`src/features/sales-assistant/ui/TemplateVariableEditor.tsx`, el único módulo que lo usa) solo las aplica.
  - Se pinta como una pastilla.
  - «Borrar» o «Supr» junto a él lo quitan entero. El editor selecciona el dato y deja que el navegador lo borre, así Ctrl+Z lo devuelve.
  - El cursor no puede quedar dentro de un dato, y una selección que corta uno lo toma entero.
  - **Con el teclado del celular también** (Codex, PR #174): Gboard en Android borra sin mandar «Borrar» (la tecla llega como `Unidentified`, o el borrado va dentro de una composición), así que el editor revisa cada cambio del texto, no la tecla (`repairTemplateEdit`). Un cambio que borra parte de un dato lo quita entero y conserva lo escrito (`Hola [nombre]` → `Hola [nombre` queda `Hola `); lo que se escribe dentro de un dato pasa a su borde más cercano. Un dato entero en lugar de otro (pegar `[fecha]` sobre `[nombre]`, o un botón con el dato seleccionado) se guarda tal cual: el diff más corto no distingue eso de cambiar lo de adentro, porque los dos comparten `[` y `]`. Por eso la regla ubica el cambio con el cursor (lo que sigue al cursor no cambió) y, si aun así no hay certeza, solo arregla cuando algo del dato anterior quedó fuera de un dato entero. Durante una composición (sugerencias, autocorrector) el texto no se toca, para no cortarla: se revisa al terminar. Guardas: `tests/domain/templateVariables.test.mjs` y `tests/features/templateVariableEditor.test.mjs`.
- **Qué cuenta como dato:** una palabra entre corchetes (`[nombre]`, también con tildes, como `[día]`) o entre llaves simples (`{zona_deducida}`). `{{ }}` no es un dato: es una expresión de n8n, y el servidor la rechaza en una plantilla.
- **Los botones** (`templateVariableOptions`):
  - «Nombre del cliente» siempre, porque el asistente lo conoce en cualquier plantilla;
  - después, cada dato conocido que esa plantilla ya usa, en el orden en que aparece. Un dato de otra situación no tendría valor en esta y el asistente lo dejaría vacío, así que no se ofrece.

  Los nombres en español están en `TEMPLATE_VARIABLE_LABELS`. Un dato que no esté ahí se muestra con su nombre técnico legible y no tiene botón.
- **Al ponerlo**, se agrega un espacio si va pegado a una palabra o a una coma (`buildVariableInsertion`): «Hola|!» → «Hola [nombre]!».
- **Si el cliente todavía no dio su nombre:**
  - el prompt le ordena al asistente poner `[nombre]` solo si el cliente lo escribió en la conversación y, si no, quitarlo junto con el espacio o la coma que lo acompaña;
  - las plantillas que salen sin modelo (bienvenida y «no le interesa», nodo `QUALIFICATION_DIRECT_REPLY` de n8n) lo quitan y limpian el espacio antes de la puntuación.

  «Así lo verá el cliente» (`previewTemplateText`) muestra las dos versiones: «Si ya dio su nombre (por ejemplo, Ana)» y «Si todavía no lo dio».
- **Lo que se guarda no cambió:** el texto, con `[nombre]` como texto. El compilador, el prompt y n8n siguen igual.
- **Prueba:** `tests/domain/templateVariables.test.mjs`.

---

## 2. Plantillas universales (citas Y reuniones)

Fuente: `buildUniversalTemplates` (`onboarding-bre-api/index.ts:3054-3114`).

### PLANTILLA_LOPDP
Aviso legal de protección de datos. Se envía **una sola vez** por conversación, con el **primer dato** que el cliente comparte (embebido en `PLANTILLA_BIENVENIDA_CON_DATOS` si lo da desde el primer mensaje; suelto si no). El texto varía por país (el guardado del negocio, o el de su normativa, o el estándar de `_shared/lopd-notice.ts`); **el cliente ya no lo edita desde Ajustes**. Ejemplo Ecuador:

```
¡Recuerde [nombre]! Al registrar sus datos, está aceptando que sean tratados conforme
a la Ley Orgánica de Protección de Datos Personales (LOPDP) de Ecuador. Puede solicitar
el acceso, corrección o eliminación de sus datos en cualquier momento.
```

### PLANTILLA_NO_INTERES
```
Apreciamos mucho su tiempo [nombre].

Si en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.

${businessName} siempre estará a su disposición.
```

### PLANTILLA_CLIENTE_INTERESADO
Dos variantes según objetivo (se compila solo una, la que corresponde al negocio):

- **Citas:**
```
¡Qué bueno saber que le interesa [nombre]!

${valueText}

Para ayudarle a agendar correctamente, necesito confirmar la ${locationTermOne} donde
desea atenderse.

¿En cuál de nuestras ${locationTerm} le gustaría agendar su cita?
```

- **Reuniones:**
```
¡Qué bueno saber que le interesa [nombre]!

Para orientarle mejor, puedo hacerle unas preguntas rápidas y luego ayudarle a agendar
una reunión comercial.
```

### PLANTILLA_AGRADECIMIENTO_UTIL
```
Con mucho gusto [nombre].

Me alegra haberle podido ayudar con la información que necesita.

Si en algún momento desea más detalles o tiene nuevas preguntas, no dude en volver a
contactarnos.

Estaremos listos para ayudarle.
```

### PLANTILLA_AGRADECIMIENTO_LIMITADO
```
Agradecemos su contacto [nombre].

Si en algún momento desea más detalles o tiene nuevas preguntas, no dude en volver a
contactarnos.

Estaremos listos para ayudarle.
```

### PLANTILLA_LENGUAJE_OFENSIVO_CIERRE
```
Disculpe [nombre], esperamos poder servirle en otra ocasión.

Gracias por contactar a ${businessName}. Hasta luego.
```

### PLANTILLA_EQUIVOCACION_CHAT
```
Agradecemos su contacto [nombre].

No se preocupe, entendemos que pudo ser una equivocación.

Si en otro momento necesita información sobre ${businessName}, estaremos listos para
ayudarle.
```

### PLANTILLA_NO_APLICA
Se usa para consultas fuera del alcance del negocio (y, desde 2026-08-24, también es el destino de `DESCALIFICA` en el árbol de preguntas filtro — ver `CLAUDE.md`, sección "catálogo de productos/servicios + RAG, y preguntas filtro"):
```
¡Hola [nombre]! Gracias por su mensaje.

Le contamos que ${valueText}

Parece que su consulta no corresponde a los servicios de ${businessName}, pero si desea
información relacionada con nuestra atención o agendamiento, estaremos listos para
ayudarle.

¡Hasta pronto!
```

### PLANTILLA_NO_AYUDA
```
Estimad@ [nombre], entendemos que está pasando una situación difícil.

Lamentamos no poder ayudarle por el momento. Sin embargo, si necesita información
adicional con gusto podemos ayudarle.

Saludos.
```

### PLANTILLA_CLIENTE_TIENE_DUDAS
```
Entiendo [nombre] que tiene dudas y prefiere conversar con un asesor.

Uno de nuestros agentes se pondrá en contacto con usted muy pronto para asistirle
directamente.

Gracias por su paciencia y confianza en ${businessName}.
```

---

## 3. Plantillas exclusivas de CITAS

Fuente: `buildAppointmentTemplates` (`onboarding-bre-api/index.ts:3116-3255`).

### PLANTILLA_BIENVENIDA
Con campos que se piden desde el inicio de la conversación:
```
Bienvenido a ${businessName}.

Para brindarle información detallada y una atención personalizada, necesitamos los
siguientes datos:

[líneas de campos configurados con captureTiming = "conversation_start"]
```
Sin campos al inicio:
```
Bienvenido a ${businessName}.

Puedo ayudarle a elegir la ${locationTermOne} más conveniente y dejar encaminada su
cita de forma rápida y ordenada.

¿En cuál de nuestras ${locationTerm} le gustaría agendar su cita?
```

### PLANTILLA_BIENVENIDA_FALTAN_DATOS
Con campos bloqueantes pendientes:
```
¡Gracias por compartir su información!

Para dejar todo listo, aún necesito:

[líneas de campos obligatorios/bloqueantes faltantes]

Cuando tenga esa información, compártala por aquí.
```
Sin bloqueantes:
```
¡Gracias por compartir su información!

No existen datos bloqueantes pendientes al inicio. Puedo continuar con información del
negocio y volver a pedir los datos obligatorios antes de confirmar la cita.
```

### PLANTILLA_BIENVENIDA_CON_DATOS
> **Gotcha documentado (2026-08-16):** esta plantilla es lo ÚLTIMO que el bot dice antes del turno siguiente, así que pesa más que reglas enterradas en el resto del prompt. Por eso, si el negocio tiene árbol de preguntas filtro, la variante **anuncia las preguntas** en vez de saltar directo a sede/fecha — de lo contrario el bot se saltaba el árbol la mitad de las veces con la misma entrada. Ver `N8N_WORKFLOW.md §27`.

Con árbol de preguntas filtro:
```
[PLANTILLA_LOPDP]

Perfecto [nombre], ya tengo sus datos iniciales.

Ahora puedo hacerle unas preguntas rápidas para orientarle mejor y luego revisar la
${locationTermOne}, la fecha y la hora de su cita.
```
Sin árbol:
```
[PLANTILLA_LOPDP]

Perfecto [nombre], ya tengo sus datos iniciales.

Ahora puedo ayudarle a elegir la ${locationTermOne} y revisar una fecha y hora
disponible para su cita.

¿En cuál de nuestras ${locationTerm} le gustaría agendar su cita?
```

### PLANTILLA_BIENVENIDA_SIN_DATOS
```
¡Qué gusto saludarle! Muchas gracias por ponerse en contacto con ${businessName}.

Puedo ayudarle con información del negocio y guiarle hacia el agendamiento de su cita.

¿En cuál de nuestras ${locationTerm} le gustaría agendar su cita?
```

### PLANTILLA_LEAD_CALIFICADO
> Agregada 2026-08-25 ([DEFINICION_OPERATIVA_SQL_v3.0.md](DEFINICION_OPERATIVA_SQL_v3.0.md) §9). Solo existe en el catálogo cuando el negocio tiene árbol de preguntas filtro (`hasQualifyingTree`). Se envía al llegar a FIN DE RAMA sin haber pasado por DESCALIFICA — ver la instrucción en `qualifying-tree.ts`. **No aplica la etiqueta `interesado` al enviarse**: se activa en el turno siguiente si el usuario acepta avanzar (esa siguiente plantilla, p. ej. `PLANTILLA_DATOS_CITA`, ya clasifica a `interesado` por su cuenta).
```
Perfecto, [nombre]. Por lo que me comenta, veo que [producto] podría encajar
con lo que necesita.

El siguiente paso sería coordinar una cita con nuestro equipo para revisar su
caso y explicarle cómo podemos ayudarle.

¿Desea que revisemos una fecha y hora disponible para su cita?
```

### PLANTILLA_INTERES_CON_CIUDAD
```
¡Excelente! Me alegra que le interese [nombre].

Como ya tenemos su ciudad o zona, puedo mostrarle las ${locationTerm} disponibles para
que elija la que le quede mejor.

¿Desea que le muestre las ${locationTerm} ahora?
```

### PLANTILLA_INTERES_CON_AGENCIA
```
¡Perfecto! Me alegra que le interese [nombre] y que ya tengamos su ${locationTermOne}.

Si está listo, puedo tomar sus datos para agendar su cita de inmediato.

¿Desea que avancemos con el agendamiento?
```

### PLANTILLA_CIUDADES
Si la estrategia de ubicación pide ciudad primero:
```
Es un gusto atenderle [nombre] desde ${businessName}.

Contamos con varias ${locationTerm} para su mayor comodidad.

¿Me indica desde qué ciudad nos escribe para guiarle mejor?
```
Si no, lista las sedes directamente:
```
Es un gusto atenderle [nombre] desde ${businessName}.

Tenemos estas ${locationTerm} para su mayor comodidad:

{listado_agencias_con_formato}

[pregunta de ubicación configurada]
```

### PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA
```
Gracias por compartir su ubicación [nombre].

Por la referencia indicada, su zona corresponde a {zona_deducida}.

Estas son nuestras ${locationTerm} en esa zona:

{listado_agencias_con_formato}

¿En cuál ${locationTermOne} prefiere agendar?
```

### PLANTILLA_UBICACION_DESCONOCIDA
```
Gracias por compartir su ubicación [nombre].

Actualmente no identifico una ${locationTermOne} exacta para esa referencia.

{listado_agencias_con_formato}

¿En cuál de estas ${locationTerm} le gustaría agendar su cita?
```

### PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA
```
Gracias por compartir su ubicación [nombre].

Por ahora no contamos con una ${locationTermOne} registrada directamente en esa ciudad
o sector.

{listado_agencias_con_formato}

¿En cuál de estas ${locationTerm} le gustaría agendar su cita?
```

### PLANTILLA_CIUDAD_SIN_AGENCIA
```
Gracias por compartir su ubicación [nombre].

Actualmente no tenemos una ${locationTermOne} registrada directamente en
{ciudad_no_cubierta}.

{listado_agencias_con_formato}

¿En cuál de estas ${locationTerm} le gustaría agendar su cita?
```

### PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE
```
Gracias por confirmar que se encuentra en {ciudad_no_cubierta} [nombre].

Por ahora no contamos con una ${locationTermOne} registrada directamente en esa ciudad.

{listado_agencias_con_formato}

Esperamos pronto poder estar en su ciudad.

${businessName} siempre a su disposición.
```

### PLANTILLA_UBICACIONES_SIN_CIUDAD
```
Con mucho gusto [nombre]. Estas son nuestras ${locationTerm} disponibles:

{listado_agencias_con_formato}

[pregunta de ubicación configurada]
```

### PLANTILLA_UBICACIONES_CON_CIUDAD
```
Con mucho gusto [nombre]. Estas son nuestras ${locationTerm} en {zona_o_ciudad}:

{listado_agencias_con_formato}

¿En qué ${locationTerm} desea agendar su cita?
```

### PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD
```
¡Gracias por compartir su ubicación de referencia [nombre]!

Para ayudarle mejor, ¿podría confirmarme desde qué ciudad nos escribe?

Así podré mostrarle todas las ${locationTerm} disponibles en su zona.
```

### PLANTILLA_REFERENCIA_MATCH
```
¡Gracias por compartir su ubicación [nombre]!

Por la referencia que nos da, la ${locationTermOne} más cercana sería:

• [Nombre de la sede]
Dirección: [dirección completa]
Horario: [horario de atención]
Google Maps: [Google maps link]

¿Desea agendar su cita en esta ${locationTermOne}?
```

### PLANTILLA_DATOS_CITA
> Solo se compila (y solo puede usarse) cuando **ningún campo** se pide desde el inicio de la conversación — si `PLANTILLA_BIENVENIDA` ya pide datos, esta ni siquiera entra al catálogo del prompt (ver el comentario "no basta con pedirle que no use una plantilla, hay que no dársela" en el código fuente).
```
¡${businessName}! Encantados de atenderle [nombre]

Para agendar su cita y brindarle una atención segura y personalizada, necesitamos los
siguientes datos:

[líneas de todos los campos configurados]
• Fecha de Visita
• Hora de Visita

¡Compártanos esta información y le agendamos su cita hoy mismo!
```

### PLANTILLA_DATOS_INCOMPLETOS
```
¡Gracias por compartir su información [nombre]!

Para dejar todo listo, aún necesito:

[líneas de campos obligatorios faltantes]
• La fecha en que desea visitarnos
• La hora en que desea visitarnos

Cuando tenga esa información, compártala por aquí y dejamos su cita confirmada.
```

### PLANTILLA_FECHA_PASADA
```
Entiendo, con gusto le ayudo [nombre].

Solo un detalle: no puedo agendar en una fecha pasada.

Hoy es [fecha_base_oficial] en la zona horaria [time_zone] de la sede seleccionada.

¿Para qué fecha desea agendar su cita? Puede ser desde mañana o un día posterior.
```

### PLANTILLA_NO_AGENDAR_HOY
```
Gracias por su interés [nombre].

Por organización de agenda, las citas de ${businessName} no se agendan para el mismo
día.

Puedo ayudarle a revisar disponibilidad desde mañana o desde el siguiente día hábil
disponible.

¿Le gustaría que revisemos una fecha disponible desde [siguiente_dia_habil]?
```

### PLANTILLA_DIA_NO_HABIL
```
Gracias por indicarlo [nombre].

La ${locationTermOne} [agencia] no atiende el día seleccionado según su horario
confirmado.

Le puedo ayudar a revisar disponibilidad desde [siguiente_dia_habil].
```

### PLANTILLA_HORA_INTERVALO
```
Gracias, [nombre].

En ${businessName} las citas se agendan únicamente respetando intervalos de [N]
minutos.

La hora que indicó, [hora_indicada], no está disponible porque no coincide con el
intervalo configurado.

Para ayudarle, puede elegir una de estas opciones:

• [opcion_1]
• [opcion_2]
• [opcion_3]

¿Cuál le funciona?
```

### PLANTILLA_HORA_FUERA_DE_ATENCION
```
Gracias por compartir su interés [nombre] en agendar a las [hora_indicada].

Sin embargo, la ${locationTermOne} [agencia] atiende únicamente en el horario de
[horario_agencia].

Para ayudarle, le sugiero [sugerencia_cercana]. ¿Le funciona esa hora?
```

### PLANTILLA_HORA_OCUPADA
```
¡Gracias, [nombre]!

Para la ${locationTermOne} [agencia], ya tenemos una cita agendada el [día] a las
[hora].

Para evitar conflictos, por favor elija una de estas horas disponibles para ese mismo
día:

[opciones_horarias]

Si prefiere, también puedo ayudarle a agendar en otro horario o en el siguiente día
hábil.
```

### PLANTILLA_MIS_CITAS
```
¡Claro, [nombre]!

Estas son las citas que tiene agendadas actualmente:

[lista_mis_citas]

Si necesita algo adicional, estoy aquí para ayudarle.
```

### PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR
```
Estas son sus citas agendadas:

[lista_mis_citas]

¿Cuál desea eliminar o cancelar?

Responda únicamente con el número de la cita, por ejemplo: 1.

No escriba nada más, solo el número.
```

### PLANTILLA_SIN_CITAS
```
¡Gracias, [nombre]!

Por el momento no veo citas agendadas a su nombre.

Si desea, puedo ayudarle a agendar una nueva cita. [pregunta de ubicación configurada]
```

### PLANTILLA_NUMERO_OBLIGATORIO
```
Para poder continuar, responda únicamente con el número de la cita que desea eliminar.

Ejemplo: 1

No escriba nada más, solo el número.
```

### PLANTILLA_CANCELACION_CITA_ABORTADA
```
Perfecto [nombre]. No se realizará ningún cambio sobre su cita.

Su cita se mantiene como estaba agendada.
```

### PLANTILLA_CITA_CANCELADA
```
Listo [nombre]. La cita seleccionada quedó marcada para cancelación.

Si desea agendar una nueva cita, puedo ayudarle a elegir la ${locationTermOne} y
revisar disponibilidad.
```

### PLANTILLA_VISITA_SIN_CITA
```
Comprendo perfectamente [nombre].

Puede acercarse directamente a cualquiera de nuestras ${locationTerm} en el horario de
atención, si el negocio permite atención sin cita previa.

Sin embargo, le recomiendo agendar su cita para asegurar una atención más rápida y
organizada.
```

### PLANTILLA_CONFIRMACION
> El aviso legal (LOPDP) **no** va embebido aquí — ver el comentario del código fuente: iba antes y se duplicaba con `PLANTILLA_BIENVENIDA_CON_DATOS` cuando el usuario daba su nombre al saludar.
```
Hemos recibido todos sus datos, le agradecemos mucho [nombre].

¡Su cita ha sido agendada con éxito!

Le esperamos el [fecha] a las [hora] en la ${locationTermOne} [agencia].
Zona horaria: [time_zone]
[línea de celular, condicional por canal]
[líneas de campos adicionales configurados + variables capturadas por el árbol de
preguntas filtro, p. ej. "Producto de interés: [producto]"]
Por favor, no olvide llevar los requisitos o documentos indicados para su cita.

Será un placer recibirle y brindarle la atención que corresponde.
```

---

## 4. Plantillas exclusivas de REUNIONES

Fuente: `buildMeetingTemplates` (`onboarding-bre-api/index.ts:3257-3339`).

### PLANTILLA_BIENVENIDA
Con campos desde el inicio:
```
Bienvenido a ${businessName}.

Para brindarle información detallada y coordinar una reunión útil, necesitamos estos
datos iniciales:

[líneas de campos configurados con captureTiming = "conversation_start"]
```
Sin campos al inicio:
```
¡Qué gusto saludarle! Muchas gracias por ponerse en contacto con ${businessName}.

Puedo ayudarle a entender qué solución se adapta mejor a su empresa y, si tiene
sentido, agendar una reunión con nuestro equipo comercial.

¿Desea revisar la solución que mejor encaja con su empresa?
```

### PLANTILLA_BIENVENIDA_FALTAN_DATOS
Con bloqueantes pendientes:
```
¡Gracias por compartir su información!

Para continuar, aún necesito:

[líneas de campos obligatorios/bloqueantes faltantes]

Cuando tenga esa información, compártala por aquí.
```
Sin bloqueantes:
```
¡Gracias por compartir su información!

No existen datos bloqueantes pendientes al inicio. Puedo continuar con información del
negocio y volver a pedir los datos obligatorios antes de confirmar la reunión.
```

### PLANTILLA_BIENVENIDA_CON_DATOS
```
[PLANTILLA_LOPDP]

Perfecto [nombre], ya tengo sus datos iniciales.

Ahora puedo hacerle unas preguntas rápidas para que la reunión sea más útil y luego
revisar horarios disponibles.
```

### PLANTILLA_BIENVENIDA_SIN_DATOS
```
¡Qué gusto saludarle! Muchas gracias por ponerse en contacto con ${businessName}.

Puedo ayudarle con información del negocio y guiarle hacia el agendamiento de una
reunión comercial.

¿Desea avanzar con unas preguntas rápidas para revisar su caso?
```

### PLANTILLA_LEAD_CALIFICADO
> Agregada 2026-08-25 ([DEFINICION_OPERATIVA_SQL_v3.0.md](DEFINICION_OPERATIVA_SQL_v3.0.md) §9). Solo existe en el catálogo cuando el negocio tiene árbol de preguntas filtro (`hasQualifyingTree`). Se envía al llegar a FIN DE RAMA sin haber pasado por DESCALIFICA — ver la instrucción en `qualifying-tree.ts`. **No aplica la etiqueta `interesado` al enviarse**: se activa en el turno siguiente si el usuario acepta avanzar (esa siguiente plantilla, p. ej. `PLANTILLA_MOSTRAR_HORARIOS`, ya clasifica a `interesado` por su cuenta).
```
Perfecto, [nombre]. Por lo que me comenta, veo que [producto] podría encajar
con lo que necesita.

El siguiente paso sería coordinar una reunión con nuestro equipo para revisar
su caso y explicarle cómo podemos ayudarle.

¿Desea que revisemos los horarios disponibles?
```

### PLANTILLA_PEDIR_UBICACION_REUNION
> Exclusiva de reuniones: no existe equivalente en citas porque ahí la ubicación es la sede física, no la zona horaria del solicitante. Se usa antes de pedir fecha/hora cuando aún no se conoce `requester_timezone`.
```
Para coordinar correctamente el horario de la reunión, ¿desde qué ciudad y país se
conectará?

Ejemplos:

Quito, Ecuador

Madrid, España

Miami, Florida, Estados Unidos

Si se encuentra en un país con varios husos horarios, incluya también el estado,
provincia o región.
```

### PLANTILLA_FECHA_PASADA
```
Entiendo, con gusto le ayudo [nombre].

Solo un detalle: no puedo agendar en una fecha pasada.

Hoy es [fecha_base_oficial] en la zona horaria del negocio.

¿Para qué fecha desea agendar la reunión? Puede ser desde mañana o un siguiente día
hábil.
```

### PLANTILLA_NO_AGENDAR_HOY
```
Gracias por su interés [nombre].

Por organización de agenda, las reuniones comerciales de ${businessName} no se
agendan para el mismo día.

Puedo ayudarle a revisar disponibilidad desde el siguiente día hábil.

¿Le gustaría que revisemos horarios disponibles desde [siguiente_dia_habil]?
```

### PLANTILLA_DIA_NO_HABIL
```
Gracias por indicarlo [nombre].

La agenda comercial de ${businessName} atiende reuniones en los días configurados,
dentro del horario confirmado del negocio.

El día seleccionado no está disponible para reuniones comerciales.

Le puedo ayudar a revisar disponibilidad desde [siguiente_dia_habil].
```

### PLANTILLA_HORA_NO_EN_PUNTO
```
Gracias, [nombre].

Las reuniones comerciales de ${businessName} se agendan únicamente en intervalos
válidos según la agenda configurada.

La hora que indicó, [hora_indicada], no está disponible para ese intervalo.

Para ayudarle, puede elegir una de estas opciones:

[opciones_horarias]

¿Cuál le funciona mejor?
```

### PLANTILLA_HORA_FUERA_DE_ATENCION
```
Gracias por compartir su interés [nombre] en agendar a las [hora_indicada].

Sin embargo, la agenda comercial de ${businessName} atiende únicamente dentro del
horario configurado del negocio.

Para ayudarle, le sugiero estas opciones:

[opciones_horarias]

¿Cuál le funciona mejor?
```

### PLANTILLA_HORA_OCUPADA
```
Gracias, [nombre].

Ese horario ya no se encuentra disponible porque existe una reunión agendada dentro de
ese bloque.

Le puedo ofrecer estas alternativas:

[opciones_horarias]

¿Cuál prefiere?
```

### PLANTILLA_MOSTRAR_HORARIOS
```
Tengo estos horarios disponibles para una reunión de [duración] minutos:

[lista_horarios]

¿Cuál prefiere?
```

### PLANTILLA_DATOS_REUNION
```
¡${businessName}! Encantados de atenderle [nombre]

Para agendar su reunión y brindarle una atención segura y personalizada, necesitamos
los siguientes datos:

[líneas de todos los campos configurados]
• Fecha de Reunión
• Hora de Reunión

¡Compártanos esta información y le agendamos su reunión!
```

### PLANTILLA_DATOS_REUNION_INCOMPLETOS
```
¡Gracias por compartir su información [nombre]!

Para dejar todo listo, aún necesito:

[líneas de campos obligatorios faltantes]
• La ciudad, estado/provincia si aplica y país desde donde se conectará
• La fecha en que desea agendar su reunión
• La hora en que desea agendar su reunión

Cuando tenga esa información, compártala por aquí y seguimos con la agenda.
```

### PLANTILLA_CONFIRMACION_REUNION
> Muestra **dos** horarios — el del solicitante y el del negocio — porque ambos pueden estar en zonas horarias distintas (ver `N8N_WORKFLOW.md §13-§16/§38`, verificado end-to-end Quito↔Madrid).
```
Listo, [nombre_apellido]. Su reunión ha sido registrada correctamente.

📅 Reunión agendada:
[fecha_usuario] a las [hora_usuario], hora de [ciudad_usuario], [pais_usuario]

📅 Para el equipo:
[fecha_negocio] a las [hora_negocio], hora del negocio

[líneas de campos adicionales + variables capturadas por el árbol de preguntas filtro]
[línea de celular, condicional — se omite en WhatsApp]
🎥 Plataforma: Google Meet

📩 Invitación enviada a: [correo]

Inicio del evento: [inicio_evento]

Fin del evento: [fin_evento]

Descripcion: [resumen_ia]
```

### PLANTILLA_CONSULTA_UNA_REUNION
```
Claro, [nombre]. Esta es la reunión que tiene agendada:

[lista_mis_reuniones]
```

### PLANTILLA_CONSULTA_VARIAS_REUNIONES
```
Claro, [nombre]. Estas son las reuniones que tiene agendadas:

[lista_mis_reuniones]

Si desea cancelar una reunión, responda con el número correspondiente.

Para reprogramar una reunión, primero debe cancelar la reunión actual y luego agendar
una nueva.
```

### PLANTILLA_CONSULTA_SIN_REUNIONES
```
Actualmente no veo reuniones agendadas a su nombre.

Si desea, puedo ayudarle a agendar una nueva reunión comercial con el equipo de
${businessName}.
```

### PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR
```
Estas son sus reuniones agendadas:

[lista_mis_reuniones]

¿Cuál desea cancelar o reprogramar?

Responda únicamente con el número de la reunión, por ejemplo: 1.

No escriba nada más, solo el número.
```

### PLANTILLA_NUMERO_OBLIGATORIO
```
Para poder continuar, responda únicamente con el número de la reunión que desea
cancelar o reprogramar.

Ejemplo: 1

No escriba nada más, solo el número.
```

### PLANTILLA_CANCELACION_ABORTADA
```
Perfecto [nombre]. No se realizará ningún cambio sobre su reunión.

Su reunión se mantiene como estaba agendada.
```

---

## 5. Tabla resumen (para ubicar rápido cada plantilla)

| Plantilla | Citas | Reuniones | Notas |
|---|---|---|---|
| PLANTILLA_LOPDP | ✅ | ✅ | Universal, texto legal por país |
| PLANTILLA_NO_INTERES | ✅ | ✅ | Universal |
| PLANTILLA_CLIENTE_INTERESADO | ✅ | ✅ | Universal, contenido distinto por objetivo |
| PLANTILLA_AGRADECIMIENTO_UTIL | ✅ | ✅ | Universal |
| PLANTILLA_AGRADECIMIENTO_LIMITADO | ✅ | ✅ | Universal |
| PLANTILLA_LENGUAJE_OFENSIVO_CIERRE | ✅ | ✅ | Universal |
| PLANTILLA_EQUIVOCACION_CHAT | ✅ | ✅ | Universal |
| PLANTILLA_NO_APLICA | ✅ | ✅ | Universal; también destino de `DESCALIFICA` en árbol filtro |
| PLANTILLA_NO_AYUDA | ✅ | ✅ | Universal |
| PLANTILLA_CLIENTE_TIENE_DUDAS | ✅ | ✅ | Universal |
| PLANTILLA_BIENVENIDA | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_BIENVENIDA_FALTAN_DATOS | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_BIENVENIDA_CON_DATOS | ✅ | ✅ | Texto distinto; citas anuncia árbol si existe |
| PLANTILLA_BIENVENIDA_SIN_DATOS | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_LEAD_CALIFICADO | ✅ | ✅ | Texto distinto; solo si hay árbol de preguntas filtro (`hasQualifyingTree`) |
| PLANTILLA_FECHA_PASADA | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_NO_AGENDAR_HOY | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_DIA_NO_HABIL | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_HORA_FUERA_DE_ATENCION | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_HORA_OCUPADA | ✅ | ✅ | Texto distinto por objetivo |
| PLANTILLA_NUMERO_OBLIGATORIO | ✅ | ✅ | Texto distinto (cita/reunión) |
| PLANTILLA_INTERES_CON_CIUDAD | ✅ | ❌ | Solo citas |
| PLANTILLA_INTERES_CON_AGENCIA | ✅ | ❌ | Solo citas |
| PLANTILLA_CIUDADES | ✅ | ❌ | Solo citas |
| PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA | ✅ | ❌ | Solo citas |
| PLANTILLA_UBICACION_DESCONOCIDA | ✅ | ❌ | Solo citas |
| PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA | ✅ | ❌ | Solo citas |
| PLANTILLA_CIUDAD_SIN_AGENCIA | ✅ | ❌ | Solo citas |
| PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE | ✅ | ❌ | Solo citas |
| PLANTILLA_UBICACIONES_SIN_CIUDAD | ✅ | ❌ | Solo citas |
| PLANTILLA_UBICACIONES_CON_CIUDAD | ✅ | ❌ | Solo citas |
| PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD | ✅ | ❌ | Solo citas |
| PLANTILLA_REFERENCIA_MATCH | ✅ | ❌ | Solo citas |
| PLANTILLA_DATOS_CITA | ✅ | ❌ | Solo citas; solo se compila sin campos al inicio |
| PLANTILLA_DATOS_INCOMPLETOS | ✅ | ❌ | Solo citas |
| PLANTILLA_HORA_INTERVALO | ✅ | ❌ | Solo citas |
| PLANTILLA_MIS_CITAS | ✅ | ❌ | Solo citas |
| PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR | ✅ | ❌ | Solo citas |
| PLANTILLA_SIN_CITAS | ✅ | ❌ | Solo citas |
| PLANTILLA_CANCELACION_CITA_ABORTADA | ✅ | ❌ | Solo citas |
| PLANTILLA_CITA_CANCELADA | ✅ | ❌ | Solo citas |
| PLANTILLA_VISITA_SIN_CITA | ✅ | ❌ | Solo citas |
| PLANTILLA_CONFIRMACION | ✅ | ❌ | Solo citas |
| PLANTILLA_PEDIR_UBICACION_REUNION | ❌ | ✅ | Solo reuniones |
| PLANTILLA_HORA_NO_EN_PUNTO | ❌ | ✅ | Solo reuniones (equivalente a HORA_INTERVALO en citas) |
| PLANTILLA_MOSTRAR_HORARIOS | ❌ | ✅ | Solo reuniones |
| PLANTILLA_DATOS_REUNION | ❌ | ✅ | Solo reuniones |
| PLANTILLA_DATOS_REUNION_INCOMPLETOS | ❌ | ✅ | Solo reuniones |
| PLANTILLA_CONFIRMACION_REUNION | ❌ | ✅ | Solo reuniones |
| PLANTILLA_CONSULTA_UNA_REUNION | ❌ | ✅ | Solo reuniones |
| PLANTILLA_CONSULTA_VARIAS_REUNIONES | ❌ | ✅ | Solo reuniones |
| PLANTILLA_CONSULTA_SIN_REUNIONES | ❌ | ✅ | Solo reuniones |
| PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR | ❌ | ✅ | Solo reuniones |
| PLANTILLA_CANCELACION_ABORTADA | ❌ | ✅ | Solo reuniones |

## 6. Dónde vive esto en el código

- **Fuente de verdad (default):** `supabase/functions/onboarding-bre-api/index.ts`
  - `buildUniversalTemplates` — líneas 3054-3114.
  - `buildAppointmentTemplates` (citas) — líneas 3116-3255.
  - `buildMeetingTemplates` (reuniones) — líneas 3257-3339.
- **Personalización por negocio:** `bre.context_fields` / `bre.prompt_versions` (candidate → published → archived, ver `CLAUDE.md` sección "settings"), editable desde `Asistente de Ventas`.
- **Lectura en runtime:** n8n resuelve la versión `published` más reciente del proyecto (`ORDER BY (status='published') DESC, version_number DESC`) y compila el prompt final que el modelo recibe.
- **Consumo de la confirmación:** `EXTRACT_CONFIRMATION_TEMPLATE` (ambos workflows) parsea `PLANTILLA_CONFIRMACION` / `PLANTILLA_CONFIRMACION_REUNION` para extraer los datos que se guardan en `scheduled_appointments` y los atributos de contacto en Chatwoot — cualquier línea añadida a estas dos plantillas necesita su contraparte en el extractor o el dato se pierde en silencio (ver `CLAUDE.md`, "persistencia de las capturas").

## 7.5. Qué etapa dispara cada plantilla (interesado/SQL, solicita_informacion, etc.)

Este catálogo documenta el TEXTO de cada plantilla. Qué ETAPA de pipeline
(`bienvenida` / `solicita_informacion` / `interesado` / `desinteresado` /
`cita_agendada` / `tiene_dudas`) dispara cada una — y por qué, ya que
`interesado` es literalmente el SQL facturable — está documentado aparte en
[DEFINICION_OPERATIVA_SQL_v3.0.md](DEFINICION_OPERATIVA_SQL_v3.0.md)
(definición oficial vigente desde 2026-08-25; detalle técnico de implementación en
[PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md](PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md))
y su fuente de código es `supabase/functions/_shared/bre-matcher.ts`
(`inferMatcherStageForTemplate`). La red de seguridad que aplica `interesado`
también en `tiene_dudas` y al confirmar vive en n8n, no en este archivo — ver
`N8N_WORKFLOW.md §41`.

## 7. Notas y gotchas relevantes ya documentados

- Nunca "resumir" o reordenar una plantilla: el prompt exige copiarla literal, y el modelo prioriza corregir texto que "parece" un error tipográfico salvo instrucción explícita en contra (`CLAUDE.md`, gotcha 2026-08-04).
- `PLANTILLA_BIENVENIDA_CON_DATOS` es sensible al orden de lectura del modelo: por ser la última frase antes del turno del usuario, puede pesar más que una regla enterrada más abajo en el prompt (`N8N_WORKFLOW.md §27`).
- `PLANTILLA_DATOS_CITA` se **retira del catálogo entero** (no solo de las reglas de uso) cuando hay campos en `conversation_start`, porque "prohibirle" al modelo usar una plantilla que sigue disponible no basta.
- El aviso LOPDP se envía una única vez por conversación; va embebido en `PLANTILLA_BIENVENIDA_CON_DATOS` o suelto como `PLANTILLA_LOPDP`, nunca ambos.
