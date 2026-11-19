# Prueba en vivo del Plan 6 en Prodeseg Test (2026-11-19)

| | |
|---|---|
| **Fecha** | 2026-11-19, 00:15–00:35 (hora de Ecuador) |
| **Negocio** | Prodeseg Test (reuniones), con la configuración de PRODESEG copiada. PRODESEG real no se tocó |
| **Arnés** | `scripts/qa/widget-multi-business-suite.mjs --business=plan6Prodtest --confirm-cost --max-turns=12`: widget de Chatwoot → webhook firmado → n8n → motor, el camino de un cliente real |
| **Clave** | `openai_api_key_bot` de Prodeseg Test, una clave de QA que pegó el dueño (Vault, 2026-11-19 05:07 UTC) |
| **Aprobación** | Aprobada por el dueño: 2 casos, 10 turnos, como máximo $0.50 |
| **Resultado** | **10/10 turnos como se esperaba**, sin reservas creadas |

## Qué se probó

La segunda prueba de Jorge (PRODESEG, conversación 19) y las opciones por negocio del Plan 6, encendidas en Prodeseg Test sobre la copia de PRODESEG:

| Opción | Cómo quedó configurada |
|---|---|
| B. «Otras formas de decirlo» | Seguro Vehicular: carro, auto, vehículo, moto, camioneta |
| C. «Pedir los datos en dos mensajes» | Encendida, con el texto y los grupos por defecto |
| D. «Ofrecer contacto con un asesor sin agendar» | Encendida, al mostrar los horarios |
| E. «Pedir datos antes de pasar al equipo» | En las 6 opciones de la rama de asesoría |

**La copia.** Se hizo con `get_bot_settings` y `update_bot_settings_module`, sin IA, y quedó publicada como v7. Diferencias que quedaron:
- **Texto LOPDP:** Prodeseg Test conserva el suyo, porque el módulo de restricciones no se puede guardar sin restricciones.
- **Calendario:** Prodeseg Test usa Google y PRODESEG Microsoft.

Para igualar la copia se borraron dos cosas de Prodeseg Test, que guarda el respaldo del scratchpad de la sesión:
- sus 8 filtros, porque PRODESEG no tiene ninguno;
- su horario de atención, porque PRODESEG atiende a toda hora.

## Conversaciones literales

### P6E: asesoría con datos antes de pasar al equipo (conversación 111)

| Cliente | Asistente |
|---|---|
| Hola | Bienvenida de Prodeseg y «¿En qué puedo ayudarle hoy?» |
| Quiero asesoría | «¿Sobre qué tipo de seguro necesitas asesoría?» y las 6 opciones |
| Seguro Vehicular | «Perfecto. **Para que un asesor de nuestro equipo le contacte** sobre Seguro Vehicular, necesito algunos datos.» y los 5 datos generales |
| Ana Pérez / 0995657852 / correo / Quito | «Gracias por contarnos. Ya le avisé a nuestro equipo…» y «Si prefiere agendar ahora mismo, dígamelo…» |

**Evidencia en la base:**
- Solicitud `handoff`, con `handoffAfterData: true` y `handoffReason: configured_option`.
- Etiquetas: `tiene_dudas`, **sin `interesado`**, y **0 eventos de cobro**.
- El aviso al equipo dice «Eligió una respuesta del filtro que pasa al equipo y dejó sus datos.» y se envió.
- La identificación es opcional: no la dio y no se le volvió a pedir.

### P6BCD: la conversación 19 de Jorge (conversación 112)

| Cliente | Asistente |
|---|---|
| Hola | Bienvenida |
| Quiero una cotización | «¿Qué tipo de seguro quieres cotizar?» y las 6 opciones |
| Hola! estoy buscando un seguro para **mi carro** | **B:** elige Seguro Vehicular. **C:** primer mensaje solo con los 5 datos generales, sin placa |
| Ana Pérez / **0995657852 / 1723223995** / correo / Quito | **C:** «Gracias. **Para cotizar su Seguro Vehicular, compártame:**» con la placa o RAMV, la cédula del propietario y el valor. **No vuelve a pedir el celular** |
| Placa PBA1234 / Valor aproximado 15000 dólares | Aviso LOPDP, horarios del jueves y el viernes, «¿Cuál prefiere?» y **D:** «Si prefiere que un asesor le contacte sin agendar, dígamelo.» |
| **Solo envíeme la cotización** | **D:** «Ya le avisé a nuestro equipo…». No insiste en la reunión |

**Evidencia en la base:**
- Datos guardados por separado: celular `0995657852` y cédula `1723223995`. En la conversación 19 se pegaban en un solo número de 20 dígitos. También se guardaron la placa y el valor.
- Solicitud `handoff` con `human_request`, etiquetas `tiene_dudas` e `interesado`, y 1 evento de cobro. Es lo correcto: había calificado y pidió que lo contacten.
- La cédula del propietario es opcional: no la dio y no se le volvió a pedir.

## Hallazgos

1. **La batería `run-bot-suite.mjs` no llega al asistente.** Su conductor llama directo al webhook de n8n sin token `?integration=`, sin firma y sin id de entrega. n8n lo descarta en `Resolve Business`. El primer intento de esta prueba se perdió así: dos turnos sin respuesta y sin costo. Detalle en [`BATERIA_CONVERSACIONAL.md`](./BATERIA_CONVERSACIONAL.md).
2. **Copiar el horario de atención crea uno.** `update_service_hours` guarda una fila aunque el origen no tenga horario configurado. El negocio dejaba de responder fuera de 09:00–18:00, y se corrigió antes de la prueba.
3. **Volver a guardar un árbol encadenado fallaba según el orden de las filas.** Ya está corregido (migración `20261118160000` y `saveQualifyingTree`; [`PREGUNTAS_Y_DATOS_POR_RUTA.md`](../onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md) §4).

## Después de la prueba

El mismo día, a pedido del dueño, las cuatro opciones se encendieron en **PRODESEG real** con la misma configuración, y se publicó la **v5**:
- **Qué cambia:** frente a la v4, solo `runtime_rules`; el texto del prompt no cambia.
- **Respaldo:** la configuración anterior quedó en el scratchpad de la sesión.
- **Cuándo aplica:** una conversación que ya estaba abierta sigue con la versión con la que empezó; las nuevas usan la v5.

## Costo y limpieza

- **Costo:** 10 turnos, en su mayoría sin modelo, porque las preguntas, los datos y las derivaciones salen en código. El modelo solo leyó los datos y redactó los horarios. No hay cifra exacta por turno; el estimador de la batería daba entre $0.08 y $0.50 como techo.
- **Limpieza:** no se creó ninguna reserva ni evento de calendario, y el asistente de Prodeseg Test se apagó al terminar.
- **Clave:** se quedó en Prodeseg Test. Como se escribió en el chat de la sesión, conviene rotarla.
