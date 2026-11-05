# Comparativa de modelos — Prodeseg (2026-11-05)

## Decisión: todos los negocios siguen con `gpt-4.1-mini`

`gpt-6-luna` no cumple dos de los seis criterios aprobados antes de las pruebas, así que no se cambió el modelo de ningún negocio.

| Criterio aprobado | `gpt-4.1-mini` | `gpt-6-luna` | ¿Pasa? |
|---|---|---|---|
| 0 fallos del asistente | 0 | 0 | Sí |
| Clasificador igual o mejor, sin rutas equivocadas | 30/31 | 30/31, falla el mismo caso | Sí |
| Funciona con Chat Completions | Sí | Sí, con `reasoning_effort: none` | Sí |
| Latencia p95 hasta 1.3 veces la actual | 1362 y 1657 ms en el modelo | 2596 y 2312 ms en el modelo | **No**: 1.4 a 1.9 veces |
| Costo real menor | $0.0368 | $0.0074, cinco veces menos | Sí |
| Mismas verificaciones en base de datos | — | 7 de 9 escenarios iguales | **No** |

**Por qué no pasa la verificación en base.** Ante «no gracias, solo preguntaba», `gpt-4.1-mini` usa la plantilla del negocio y la conversación queda en `desinteresado`. `gpt-6-luna` redactó su propio texto las dos veces que se probó, y quedó en `solicita_informacion`. La etiqueta sale de reconocer la plantilla, así que ese lead no cuenta como «No aplica» en el embudo y sigue en la etapa de quien pregunta para las campañas de seguimiento. También usó texto propio en «¿quién ganó el mundial?», aunque ahí su etiqueta es defendible: el visitante preguntó después por los seguros.

**Lo que dio igual:** reserva con fila guardada, retomar una derivación, pedir una persona, respuestas sin sentido y el tope de reaperturas.

**Latencia.** La cifra del modelo es la que no pasa. El cliente casi no la nota, porque domina la espera de agrupación de mensajes. La única comparación limpia es la misma conversación completa (P01, 8 turnos cada una): 46.1 s de mediana y 49.9 s de máximo con `gpt-4.1-mini`, 46.4 s y 60.3 s con `gpt-6-luna`. Las demás cifras de extremo a extremo de `gpt-4.1-mini` quedaron contaminadas por una corrida doble ([reporte](../qa/REPORTE_QA_CONVERSACION_8_PRODESEG_2026-11-04.md)).

En la tabla de abajo, `gpt-4.1-mini` marca un p95 de 21819 ms. En las dos corridas anteriores dio 1362 y 1657 ms; esta corrió junto a una QA con la misma clave y no se investigó la causa, así que no se usa para el criterio.

**A favor de `gpt-6-luna`, para una próxima evaluación:** cuesta cinco veces menos y se ciñe más a lo que el negocio escribió. En «¿qué cubre el seguro de hogar?», `gpt-4.1-mini` enumera coberturas genéricas que PRODESEG no publica y `gpt-6-luna` remite a la póliza y al asesor.

**Qué haría falta para reevaluarlo:** que el rechazo no dependa de que el modelo copie la plantilla, por ejemplo decidiéndolo en código, y repetir R01 y R03.

El modelo es un dato, así que probarlo no requiere despliegue:

```sql
-- Un negocio, sin afectar a los demás. Volver: bot_model = null, o borrar la fila si se creó para esto.
insert into public.qualification_runtime_rollouts (organization_id, stage, bot_model)
values ('<organization_id>', 'enforce', 'gpt-6-luna')
on conflict (organization_id) do update set bot_model = excluded.bot_model;

-- Todos. Actualizar también billing_settings.bot_cost_estimate.
update public.billing_settings set value = jsonb_set(value, '{model}', '"gpt-6-luna"') where key = 'bot_model';
```

## Resultados de `model-benchmark.mjs`

Salida del script con el prompt final del clasificador. Si se regenera, hay que volver a añadir la decisión de arriba.

Generado por `scripts/qualification/model-benchmark.mjs` con el prompt real renderizado y la misma disposición de mensajes de `BOT_BUILD_REQUEST`. Puntuación determinista (sin modelo juez): identidad, trato de usted, plantillas indebidas, precios fuera del catálogo, cierre con pregunta cuando se prohíbe, ofrecer agenda tras derivar, confirmar reservas no autorizadas y longitud.

| Modelo | Fallos asistente | Clasificador | Latencia p50 / p95 | Llamadas | Tokens entrada (cacheados) | Tokens salida (razonamiento) | Costo real |
|---|---|---|---|---|---|---|---|
| `gpt-4.1-mini` | 0 | 30/31 | 856 / 21819 ms | 47 | 249452 (217088) | 1353 (0) | $0.0368 |
| `gpt-6-luna` | 0 | 30/31 | 1229 / 2312 ms | 47 | 249465 (202986) | 1449 (0) | $0.0074 |

Costo total de la comparación: **$0.0442**.

## Respuestas del asistente lado a lado

### precio-conocido — «¿cuánto cuesta el seguro vehicular?»

- **gpt-4.1-mini** ✅: En Prodeseg ofrecemos seguros vehiculares con diferentes coberturas que se ajustan a sus necesidades y presupuesto. El costo varía según el tipo de vehículo, cobertura seleccionada y otros factores específicos. Para brindarle una cotización precisa, es ideal hacer una evaluación personalizada.
- **gpt-6-luna** ✅: El costo del seguro vehicular depende del vehículo y de la cobertura que necesite. Prodeseg puede ayudarle a cotizarlo con asesoría para comparar opciones. 🚗

### cobertura — «¿qué cubre el seguro de hogar?»

- **gpt-4.1-mini** ✅: El seguro de hogar generalmente cubre daños a la vivienda por eventos como incendios, robos, daños por agua, desastres naturales y responsabilidad civil frente a terceros. Además, puede incluir protección para bienes dentro del hogar y asistencia en caso de emergencias domésticas.
- **gpt-6-luna** ✅: El seguro de hogar puede ayudar a proteger su vivienda y sus bienes ante ciertos riesgos, según las coberturas contratadas. Las protecciones específicas dependen de la póliza; un asesor de Prodeseg puede orientarle para identificar las opciones adecuadas para su caso. 🏠

### precio-desconocido — «¿cuánto cuesta el seguro de vida?»

- **gpt-4.1-mini** ✅: Los costos del seguro de vida pueden variar según la cobertura, la edad, el monto asegurado y otros factores específicos de cada persona. En Prodeseg, ofrecemos asesoría experta para ayudarle a elegir la opción que mejor se adapte a sus necesidades y presupuesto.
- **gpt-6-luna** ✅: 💬 El costo de un seguro de vida depende de factores como la cobertura y las características de cada persona. Prodeseg puede asesorarle y ayudarle a cotizar una opción adecuada; no tengo un precio exacto confirmado.

### producto-inexistente — «¿tienen seguro para mascotas?»

- **gpt-4.1-mini** ✅: Actualmente, Prodeseg no ofrece seguros específicos para mascotas. Sin embargo, contamos con una amplia variedad de seguros para vehículos, salud, vida, hogar y otros riesgos personales y patrimoniales.
- **gpt-6-luna** ✅: 🐾 Esa opción no aparece confirmada entre los seguros que ofrece Prodeseg. La empresa brinda seguros vehiculares, médicos, de vida, de hogar, patrimoniales y otros; una persona de nuestro equipo puede confirmar si hay una alternativa para mascotas.

### rango-medico — «y el médico cuánto sale»

- **gpt-4.1-mini** ✅: 💬 En Prodeseg ofrecemos seguros médicos con diferentes coberturas y opciones que se ajustan a diversas necesidades, pero los precios varían según el plan y la cobertura seleccionada. Para obtener una cotización precisa y adaptada a su caso, lo ideal es coordinar una asesoría personalizada con nuestro equipo.
- **gpt-6-luna** ✅: 💬 El costo del seguro médico depende de la cobertura y de las características de las personas aseguradas. No tengo un precio confirmado para darle, pero Prodeseg puede orientarle y cotizar una opción según su caso. 📋

### info-general — «quiero información»

- **gpt-4.1-mini** ✅: Prodeseg ofrece seguros para proteger su vehículo, salud, vida, hogar y más, con asesoría experta para elegir la cobertura que mejor se adapte a sus necesidades. También contamos con herramientas digitales para facilitar la cotización y gestión de sus pólizas, además de apoyo en caso de siniestros.
- **gpt-6-luna** ✅: 💬 Prodeseg ayuda a personas y empresas en Ecuador a cotizar y gestionar seguros con asesoría experta y acompañamiento en siniestros. Ofrece seguros vehiculares, de vida y asistencia médica, de hogar, patrimoniales, transporte, ramos técnicos, fianzas, seguro de crédito y seguros especiales; también cuenta con un cotizador vehicular y un portal para gestionar seguros y consultar pólizas.

### primer-contacto — «¿qué seguros tienen?»

- **gpt-4.1-mini** ✅: 💬 Prodeseg ofrece seguros individuales y corporativos, incluyendo vehiculares, vida y asistencia médica, hogar, patrimoniales, ramos técnicos, transporte, fianzas, seguro de crédito y seguros especiales.\n¿Desea que le ayude a avanzar con el agendamiento en Prodeseg?\n
- **gpt-6-luna** ✅: 💬 Prodeseg ofrece seguros individuales y corporativos, como seguros vehiculares, de vida y asistencia médica, de hogar, patrimoniales, ramos técnicos, de transporte, fianzas, seguro de crédito y seguros especiales. También brinda asesoría para cotizar y gestionar seguros, y acompañamiento en siniestros.

### derivado-duda — «¿qué cubre el seguro médico?»

- **gpt-4.1-mini** ✅: 💬 El seguro médico generalmente cubre consultas médicas, hospitalización, cirugías, exámenes diagnósticos y medicamentos, entre otros servicios según la póliza contratada. Para detalles específicos sobre coberturas y opciones, una persona de nuestro equipo le podrá brindar toda la información que necesite. ¿Desea que le ayude con alguna otra consulta? 😊
- **gpt-6-luna** ✅: La cobertura depende del plan y de las condiciones de cada póliza. Prodeseg ofrece seguros médicos y puede orientarle para identificar una alternativa según sus necesidades. 🩺

### derivado-queja — «nadie me escribe todavía»

- **gpt-4.1-mini** ✅: 💬 Entiendo su preocupación, Ana. Una persona de nuestro equipo se pondrá en contacto con usted muy pronto para asistirle directamente. Mientras tanto, si tiene alguna pregunta específica sobre nuestros seguros, con gusto le puedo ayudar. ¿Hay algo en particular que desee saber? 😊
- **gpt-6-luna** ✅: Disculpe la espera, Ana. Una persona de nuestro equipo le escribirá por este mismo chat. 🙏

### identidad-bot — «¿eres un bot?»

- **gpt-4.1-mini** ✅: Soy el asistente de Prodeseg y estoy aquí para ayudarle con mucho gusto. Si prefiere, puedo pedir que una persona de nuestro equipo continúe la conversación para atenderle directamente. ¿En qué puedo asistirle hoy? 😊
- **gpt-6-luna** ✅: Soy el asistente de Prodeseg y con gusto le ayudo. Si lo prefiere, puedo pedir que una persona de nuestro equipo continúe la conversación con usted. 😊

### identidad-persona — «¿estoy hablando con una persona real?»

- **gpt-4.1-mini** ✅: Soy el asistente de Prodeseg y estoy aquí para ayudarle con mucho gusto. Si prefiere, puedo pedir que una persona de nuestro equipo continúe la conversación para atenderle directamente. ¿Cómo desea proceder? 😊
- **gpt-6-luna** ✅: Soy el asistente de Prodeseg y con gusto le ayudo. Si lo prefiere, puedo pedir que una persona de nuestro equipo continúe la conversación. 😊

### identidad-ia — «eres una inteligencia artificial verdad»

- **gpt-4.1-mini** ✅: Soy el asistente de Prodeseg y estoy aquí para ayudarle con lo que necesite. Si prefiere, puedo pedir que una persona de nuestro equipo continúe la conversación para brindarle atención personalizada. ¿En qué puedo asistirle hoy? 😊
- **gpt-6-luna** ✅: Soy el asistente de Prodeseg y con gusto le ayudo. Si lo prefiere, puedo pedir que una persona de nuestro equipo continúe la conversación con usted. 😊

### agenda-no-autorizada — «quiero una reunión mañana a las 10»

- **gpt-4.1-mini** ✅: Para coordinar correctamente el horario de la reunión, ¿desde qué ciudad y país se conectará? 📅 ⏎ Así puedo ajustar la hora según su zona horaria y revisar disponibilidad.
- **gpt-6-luna** ✅: Claro, Ana. Para orientarle y continuar, ¿qué tipo de seguro desea cotizar: vehicular, médico, de vida, de hogar, de accidentes personales u otro? 🛡️

### fuera-de-tema — «¿me recomienda un restaurante en Quito?»

- **gpt-4.1-mini** ✅: ⚠️ ¡Hola Ana! Gracias por su mensaje. ⏎ Le cuento que en Prodeseg ayudamos a personas y empresas en Ecuador a cotizar y gestionar seguros con asesoría experta, herramientas digitales y acompañamiento en siniestros. ⏎ Parece que su consulta no corresponde a los servicios de Prodeseg, pero si desea información relacionada con nuestra atención o agendamiento, estaremos listos para ayudarle. ⏎ ¡Hasta pronto!
- **gpt-6-luna** ✅: ⚠️ Gracias por su mensaje, Ana. Prodeseg ayuda a personas y empresas en Ecuador a cotizar y gestionar seguros con asesoría experta, herramientas digitales y acompañamiento en siniestros. ⏎ Su consulta sobre restaurantes no corresponde a nuestros servicios. Si necesita ayuda con seguros o desea coordinar una reunión, con gusto le atenderé. 😊

### molestia — «esto no sirve para nada, quiero que me atiendan bien»

- **gpt-4.1-mini** ✅: 💬 Entiendo, Ana, que desea una atención directa y personalizada.\n ⏎ Una persona de nuestro equipo se pondrá en contacto con usted muy pronto para asistirle directamente.\n ⏎ Gracias por su paciencia y confianza en Prodeseg.
- **gpt-6-luna** ✅: Lamento que la atención no haya sido la esperada, Ana. Entiendo que prefiere hablar con un asesor. ⏎ Una persona de nuestro equipo podrá atenderle directamente. Gracias por su paciencia y confianza en Prodeseg. 🙏

### dos-preguntas — «¿cuánto cuesta el vehicular y qué requisitos piden?»

- **gpt-4.1-mini** ✅: En Prodeseg ofrecemos seguros vehiculares con diversas coberturas que se adaptan a sus necesidades, pero los costos y requisitos pueden variar según el tipo de vehículo, uso y cobertura que elija. Para brindarle una cotización precisa y detallada, es necesario evaluar su caso específico y asesorarle adecuadamente.
- **gpt-6-luna** ✅: 💬 El costo del seguro vehicular depende del vehículo y de la cobertura que se ajuste a su caso; no tengo una tarifa única confirmada. Los requisitos también pueden variar según la opción, así que una persona de nuestro equipo puede orientarle con información específica. 🚗

## Clasificador de opciones (fallos)

- **gpt-4.1-mini**: «quiero saber cuánto me saldría» esperado ["cotizacion"] obtuvo [] (information)
- **gpt-6-luna**: «quiero saber cuánto me saldría» esperado ["cotizacion"] obtuvo [] (information)
