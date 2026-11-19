# Prueba en vivo del Plan 7 en Prodeseg Test (2026-11-19)

| | |
|---|---|
| **Fecha** | 2026-11-19, 15:08–15:25 (hora de Ecuador) |
| **Negocio** | Prodeseg Test (reuniones), copia de PRODESEG. PRODESEG real no se tocó |
| **Arnés** | `scripts/qa/widget-multi-business-suite.mjs --business=plan7Prodtest --confirm-cost --max-turns=16`: widget de Chatwoot → webhook firmado → n8n → motor, el camino de un cliente real |
| **Clave** | `openai_api_key_bot` de Prodeseg Test, la clave de QA que guardó el dueño (Vault, 2026-11-19 05:07 UTC) |
| **Modelo** | `gpt-4.1-mini` |
| **Aprobación** | Aprobada por el dueño: 3 casos, 15 turnos (tope 16), estimado $0.05–$0.75 |
| **Resultado** | **15/15 turnos como se esperaba**, sin reservas creadas |

## Qué se probó

Las opciones corregidas del Plan 7, sobre la configuración de PRODESEG que Prodeseg Test tiene desde el Plan 6 ([reporte del Plan 6](./REPORTE_QA_PLAN6_PRODESEG_TEST_2026-11-19.md)):

| Opción | Cómo quedó configurada |
|---|---|
| Cada salida al equipo elige sus datos | P1 «Si no responde ninguna opción clara» → solo el celular; P2 «Otro seguro» → solo el nombre |
| «Pedir los datos en varios mensajes» | Encendida (interruptor; el reparto lo decide el código) |
| «Ofrecer contacto con un asesor sin agendar» | Encendida, al mostrar los horarios |

**Preparación, sin IA.** `get_bot_settings` y `update_bot_settings_module` (módulo `qualifying_flow`) con las dos listas, y `publish_prompt_version`: quedó publicada la **v8**. Se comprobó en `bre.prompt_versions.qualifying_tree_snapshot` que la P1 lleva `fallbackHandoffFieldKeys: ["phone"]`. El asistente de Prodeseg Test se encendió solo para la corrida y se apagó al terminar. Respaldo de la configuración previa en el scratchpad de la sesión.

## Resultados

| Caso | Conversación | Qué pasó | Base de datos |
|---|---|---|---|
| **P7F** P1 sin respuesta clara | #113 | «azul marino» muestra la P1; «el perro ladra» pide aclarar; «la luna es grande» → «Perfecto. Para que un asesor de nuestro equipo le contacte, necesito algunos datos.» y **solo** «¿A qué número le podemos contactar?». Con el número, avisa al equipo | `handoffReason: no_match`, `handoffFieldKeys: ["phone"]`, guardado solo `phone`; aviso «No respondió con una opción clara del filtro y dejó sus datos.»; etiqueta `tiene_dudas`; sin SQL |
| **P7O** P2 «Otro seguro» | #114 | Pide **solo** «Para atenderle mejor, ¿me comparte su nombre y apellido?» y, con el nombre, avisa al equipo | `configured_option`, `handoffFieldKeys: ["full_name"]`, guardado solo `full_name`; aviso «Eligió una respuesta del filtro que pasa al equipo y dejó sus datos.»; `tiene_dudas`; sin SQL |
| **P7CD** Vehicular + contacto | #115 | Primer mensaje con los 5 datos generales; segundo con «Gracias. Ahora, para su Seguro Vehicular, compártame:» y los 3 de la ruta; los horarios llevan «Si prefiere que un asesor le contacte sin agendar, dígamelo.»; «Prefiero que me contacten» deriva | `human_request`, 7 datos guardados (la cédula del propietario, opcional, no se dio y no bloqueó); `tiene_dudas` + `interesado` (pedir una persona sí es lead calificado; la fila de cobro sale de las etiquetas al sincronizar) |

`scheduled_appointments`: 0 filas nuevas de Prodeseg Test.

## Hallazgos

- Ninguno bloqueante. Lo que el dueño pidió («en P1 sin respuesta clara solo el celular, en P2 otro seguro solo el nombre») se comporta igual en vivo que en el simulador (`goldens.test.mjs`).
- En P7F el modelo interpretó las dos respuestas sin sentido como «sin respuesta», que es lo esperado: la segunda lleva a la salida «sin respuesta clara».

## Costo y limpieza

- **Costo:** 15 turnos; la mayoría sin modelo (preguntas, datos y derivaciones salen en código). El modelo leyó las respuestas sin sentido, los datos y redactó los horarios. No hay cifra exacta por turno; el estimado aprobado era de $0.05 a $0.75.
- **Limpieza:** asistente de Prodeseg Test apagado al terminar. Las tres conversaciones (#113, #114, #115 en `chatwoot-test3`) quedan como evidencia. Prodeseg Test queda publicado en la v8.
