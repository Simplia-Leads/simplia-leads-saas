# Resumen técnico de cambios: segunda prueba de Jorge, Plan 6 y Plan 7 (2026-11-18 y 2026-11-19)

| | |
|---|---|
| **Origen** | Segunda prueba de Jorge en PRODESEG (conversación 19) y las correcciones que pidió el dueño sobre las opciones resultantes |
| **Periodo** | 2026-11-18 15:11 – 2026-11-19 16:45 (hora de Ecuador) |
| **Estado** | Todo en producción: migraciones aplicadas, `qualification-runtime-api` v52, `onboarding-bre-api` v175, frontend `simplialeads.com` y flujos de n8n `citas`/`reuniones` |
| **Detalle vigente** | [Manual del asistente](./MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §8 y §18, [mapa de la conversación](./MAPA_DE_LA_CONVERSACION.md), [preguntas y datos por ruta](../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md), `N8N_WORKFLOW.md` §80 y §81 |

Este documento es el registro fechado de qué se cambió. El comportamiento actual se describe en los documentos de arriba.

## 1. Correcciones (aplican a todos los negocios)

| Problema visto | Corrección | Dónde | Commit |
|---|---|---|---|
| El celular se pegaba a la cédula cuando venían en líneas seguidas | La expresión del teléfono ya no cruza saltos de línea; cada número va a su campo | `_shared/lead-field-grouping.ts`, `qualification-runtime-api` | `44e6dba` |
| Una etiqueta de dato de 104 caracteres se cortaba en 100 | Las etiquetas se muestran completas | `qualification-runtime-api` | `44e6dba` |
| «Estoy buscando un seguro para mi carro» no contaba como deseo | Cuenta como elegir esa ruta | `_shared/qualification-intent.ts` | `44e6dba` |
| «No quiero reunión» se leía como querer una | Se lee como no querer agendar | `_shared/qualification-turn-policy.ts` | `44e6dba` |
| «Que me llame un asesor» no era pedir una persona | Pasa el caso al equipo | `_shared/visitor-message.ts`, `qualification-turn-policy.ts` | `44e6dba` |
| Pedir otro producto después de agendar repetía la primera pregunta o no hacía nada | Abre la ruta de ese producto sin repetir la pregunta ni los datos de contacto | `qualification-runtime-api` | `44e6dba` |
| Volver a guardar un árbol con preguntas encadenadas fallaba según el orden de las filas (CHECK 23514) | Borrado ordenado (opciones → soltar salidas → preguntas) y disparadores de inquilino que solo revisan una columna al insertar o si cambia | `onboarding-bre-api` (`saveQualifyingTree`), migración `20261118160000` | `a9ae540` |

## 2. Opciones nuevas por negocio y cómo quedaron

| Opción | Plan 6 (2026-11-18) | Corrección del Plan 7 (2026-11-19) | Datos y código |
|---|---|---|---|
| **Sinónimos** | «Otras formas de decirlo» en cada opción: «carro» cuenta como «Seguro Vehicular» | Se llama «Sinónimos (otras palabras que usan tus clientes)», con contador de 12 y una frase en vivo: «Si el cliente escribe «carro», el asistente lo entiende como «Seguro Vehicular»» | `bre.qualifying_options.aliases` (migración `20261118120000`); `src/domain/bre/qualifyingAliases.ts`. Commits `2a44ee7`, `145c0f7` |
| **Pedir los datos en varios mensajes** | El negocio elegía en qué mensaje iba cada dato y el encabezado del segundo | Solo un interruptor. Con más de 5 datos, el código reparte: primero los generales y después los de la ruta, en tandas de 5 como máximo. Encabezados automáticos sin «cotizar» («Gracias. Ahora, para su Seguro Vehicular, compártame:») | `bre.qualifying_config.split_lead_request`; `leadMessageChunks`/`leadChunkHeading` en `_shared/lead-field-grouping.ts` ↔ `src/domain/bre/leadMessages.ts`. Columnas `second_message_lead` y `lead_message_groups` vaciadas (`20261119120000`) y borradas (`20261119140000`). Commits `a8ee985`, `f277021`, `e4f27ff` |
| **Ofrecer contacto con un asesor sin agendar** | Interruptor, momento (al mostrar los horarios o al pedir los datos) y texto | «Al mostrar los horarios» marcado como Recomendado; ejemplos de qué frases lo activan y cuáles no, comprobados contra el reconocedor real; deshabilitado si ninguna respuesta lleva a la agenda; vista previa con la conversación del negocio | `bre.qualifying_config.offer_contact_*` (`20261118140000`); `_shared/contact-offer.ts`; n8n `CONTACT_OFFER_2026_11_18`. Commits `4a0aa1f`, `5d2d42b` |
| **Pedir datos antes de pasar al equipo** | Casilla en las opciones que derivan; pedía los datos generales de la agenda. No se cobra como SQL | Cada salida que pasa al equipo —una opción, «Si no responde ninguna opción clara» o una respuesta libre— tiene su casilla y su propia lista de datos (por ejemplo, solo el celular). La lista arranca con los generales de la agenda | `collect_data_before_handoff` (`20261118150000`), `handoff_field_keys`, `fallback_collect_data(_keys)`, `completion_collect_data(_keys)` (`20261119150000`), `bre.lead_capture_fields.general_scope` (`20261119130000`); el motor copia la lista a `state.handoffFieldKeys`; `leadFieldApplies` ↔ SQL `qualification_field_condition_matches`; n8n `HANDOFF_AFTER_DATA_2026_11_18`. Commits `5161fa5`, `00f9cd6`, `3f6a887` |
| **«Cómo conversa el asistente» en el onboarding** | No existía; las opciones solo estaban en Ajustes | Subpaso final de los datos, con y sin preguntas filtro: las dos opciones de conversación con la vista previa del negocio. «Ahora no» lo salta | Acción `save_conversation_options` (solo `split_lead_request` y `offer_contact_*`, no mueve `current_step`); `src/shared/ui/conversation-options/`. Commit `d0869d8` |

**Vista previa de la conversación** (`src/domain/bre/conversationPreview.ts`): arma la conversación con los textos reales del asistente: transición y derivación de n8n, preguntas del runtime, tandas y encabezados. La usan Ajustes, el onboarding y la vista simulada de las preguntas. Una prueba compara sus textos con `n8n/workflows/*.json` y el runtime.

## 3. Despliegue

| Pieza | Qué cambió | Versión viva |
|---|---|---|
| Migraciones | `20261118120000` a `20261118160000` (Plan 6); `20261119120000`, `130000`, `140000`, `150000` (Plan 7) | Base al día (`db push --dry-run`: sin pendientes) |
| `qualification-runtime-api` | Reparto automático, alcance por etapa, listas por salida, motivo `no_match` con datos | v52 |
| `onboarding-bre-api` | Guardado de alcance y listas, `save_conversation_options`, normalizador compartido de la oferta, resumen `runtime_rules` | v175 |
| n8n `citas`/`reuniones` | Plan 6: oferta de contacto y etiqueta `tiene_dudas` al pedir datos antes de pasar al equipo. El Plan 7 no tocó n8n | Desplegado por `n8n_guarded_deploy.mjs` |
| Frontend | Editor de preguntas (sinónimos, casillas y listas por salida), formularios de Ajustes con vista previa, subpaso del onboarding, resumen de «Revisa y genera» | `simplialeads.com` |

## 4. Configuración aplicada a los negocios

| Negocio | Antes | Ahora |
|---|---|---|
| **PRODESEG** (real) | v4; espera de respuesta de 20 s | **v6**: sinónimos en Seguro Vehicular, datos en varios mensajes, oferta de contacto al mostrar los horarios; **ninguna respuesta pide datos antes de pasar al equipo** (pasan directo; se agregan por respuesta cuando lo decidan). **Horario de atención: 18:00 a 09:00 todos los días** (America/Guayaquil). **Espera de respuesta: 10 s** (desde el 2026-11-18). Sin canales conectados desde la plataforma |
| **Prodeseg Test** | Su propia configuración | **v8**: copia de PRODESEG con las opciones del Plan 6, P1 «sin respuesta clara» → solo el celular y P2 «Otro seguro» → solo el nombre. Asistente apagado |

## 5. Pruebas

| Tipo | Resultado |
|---|---|
| Sin modelo (`npm run check`) | Verde en cada entrega. Pruebas nuevas: `qualifyingAliases`, `leadMessagesParity`, `leadFieldGrouping`, `leadFieldGeneralScope`, `conversationPreview`, `conversationOptions`, `handoffExitFields`, `contactOffer`, `handoffAfterData`; goldens nuevos en `tests/conversation/goldens.test.mjs` (los dos ejemplos del dueño, en citas y reuniones) |
| En vivo, Plan 6 | 10/10 turnos en Prodeseg Test ([reporte](../qa/REPORTE_QA_PLAN6_PRODESEG_TEST_2026-11-19.md)) |
| En vivo, Plan 7 | 15/15 turnos en Prodeseg Test, con aprobación del dueño ([reporte](../qa/REPORTE_QA_PLAN7_PRODESEG_TEST_2026-11-19.md)) |

## 6. Hallazgos y pendientes

- «Envíenme la información por correo», sin la palabra cotización, no se reconoce como pedir contacto. No se agregó a los ejemplos de la pantalla.
- La batería `run-bot-suite.mjs` no llega al asistente: hace falta repararla para que entre por el widget. Mientras tanto, la prueba en vivo usa el arnés del widget.
- Pendiente probar el borrado de un negocio con preguntas encadenadas (`purge_organization_data`).
- Pendiente decidir el reintento que alguien puso a mano en el flujo de campañas.
- Pendiente que el dueño rote la clave de QA pegada en el chat el 2026-11-19.
