# Capacidad, límites y resiliencia de n8n (asistente conversacional)

**Fecha:** 2026-11-06 (§15: 2026-11-09)
**Estado:** n8n corre en Vultr. El uso de CPU y memoria de ese servidor **no se ha medido** (§14). Las cifras de capacidad de aquí son cálculos, y están marcadas como tales.

## 0. Resumen

- Todos los negocios entran al mismo flujo: un cambio malo los afecta a todos a la vez. Ese es el riesgo real, no el rendimiento.
- **No se migra fuera de n8n por ahora**, con umbrales para reabrirlo (§4).
- Los mensajes ya no se pierden si n8n cae un rato: la entrega es durable (§7).
- **Lo que sí frena hoy al asistente es compartir servidor con los Chatwoot de prueba** (§14).
- **Las campañas puntuales no usan n8n** (§15): el envío masivo corre en una Edge Function para no competir con el bot.

## 1. Infraestructura

| Pieza | Dónde |
|---|---|
| n8n (`n8n-padre.simpliaconsulting.com`) | Vultr, 149.28.111.219 |
| `chatwoot-test1` a `chatwoot-test5` | El mismo servidor |
| Chatwoot de cada negocio real | Chatwoot Cloud |

**No verificado en esta instancia:** modo cola, réplicas, concurrencia por worker, `EXECUTIONS_TIMEOUT` y purga de ejecuciones. El acceso a Vultr y a Coolify no está en el archivo local de credenciales. Lo primero al tener acceso es leer esas variables y el plan real.

## 3. Capacidad

**Qué ocupa un turno.** Cada turno pasa por `Wait_0s`, que agrupa los mensajes seguidos del cliente. Su valor es `bre.projects.response_wait_seconds` (entre 10 y 180; por defecto 90). PRODESEG usa 20.

**Trampa, según la documentación de n8n:** un `Wait` de más de 65 s se guarda en la base y libera el worker; uno más corto lo sigue ocupando. Así que **bajar la espera a 20 s hace que cada turno ocupe el worker durante esa espera**: unos 35 s en vez de unos 12.

**Cálculo, no medición,** con el valor por defecto de n8n de 10 ejecuciones por worker, que no está confirmado aquí:

| | Espera > 65 s | Espera de 20 s |
|---|---|---|
| Worker ocupado por turno | ~12 s | ~35 s |
| Techo teórico | ~2 900 turnos/h | ~1 000 turnos/h |
| Operable, al 50-60 % de uso | ~1 500 turnos/h | ~550 turnos/h |

Cada mensaje genera además un segundo disparo, el eco de la respuesta, que el flujo descarta en 0.1 s en `Incoming Message?`.

**Por encima de la capacidad no se colapsa:** crece la espera en cola, y el cliente tarda más en recibir respuesta. Lo que de verdad deja al asistente mudo es que se caiga el proceso (§8).

**Qué se satura primero al crecer:**

1. **Este servidor**, porque los Chatwoot de prueba comparten recursos con n8n (§14).
2. Los proveedores de cada negocio: su clave de OpenAI, su Chatwoot y los límites de su correo. Son por negocio, así que uno no frena a otro.
3. La base de n8n, por volumen de ejecuciones.

Subir réplicas de workers solo ayuda si el servidor tiene con qué.

## 4. Decisión: no migrar fuera de n8n ahora

El argumento para salir de n8n nunca fue el rendimiento, sino la seguridad del cambio y el aislamiento entre negocios. Eso hoy se cubre con `scripts/n8n_guarded_deploy.mjs`, `npm run verify:n8n`, los flujos versionados y las pruebas de `tests/conversation/`. Reescribir los 390 nodos sería el mayor riesgo de todos los caminos.

**Reabrir la decisión si:**

- Hace falta bifurcar el flujo por negocio y ya hay más de 2 copias.
- Un cambio al árbol o al prompt exige más de 1 día de regresión manual.
- Ocurre una fuga real de datos entre negocios.
- La latencia p95 la domina n8n y no la espera configurada.

**Si se avanza, por partes:** sacar a un servicio propio la resolución del negocio, el RAG y los efectos externos (correo, calendario, CAPI) detrás de una clave de idempotencia. n8n sigue orquestando el resto.

## 5. Opciones

| | **A. Seguir en n8n y ajustar** | **B. Sacar piezas a un servicio propio** | **C. Migrar todo a un backend propio** |
|---|---|---|---|
| Qué es | Mantener los flujos y aplicar los ajustes de §7 | RAG y efectos externos fuera, con idempotencia; n8n orquesta el resto | Reescribir los nodos con pruebas, staging y despliegue por negocio |
| Esfuerzo | Días | Semanas | Meses |
| Riesgo de la migración | Ninguno | Bajo y reversible por pieza | Alto |
| Cuándo conviene | **Ahora** | Cuando se cumpla un umbral de §4 | Solo si un incidente por el flujo compartido cuesta más que reescribirlo |

## 7. Riesgos

| Riesgo | Estado |
|---|---|
| Un edit rompe a todos los negocios | **Mitigado:** despliegue con respaldo, `verify:n8n`, flujos en git |
| n8n caído pierde webhooks de Chatwoot | **Resuelto:** `bot_event_deliveries` guarda el mensaje y un cron reintenta |
| Un reintento responde dos veces | **Resuelto para la respuesta:** `BOT_DELIVERY_CLAIM`, `public.claim_bot_event_execution` |
| Un worker cae a mitad de una ejecución y repite evento o correo | **Abierto:** falta una clave de idempotencia en cada efecto externo |
| «Vivo pero sin responder» | **Parcial:** `ASSISTANT_FAILURE_NOTICE` e incidentes, más el monitor diario. No hay un negocio canario que lo pruebe cada pocos minutos |
| Una ejecución colgada ocupa un slot para siempre | **No verificado:** depende de `EXECUTIONS_TIMEOUT`. Si se fija, que sea por flujo y de 600 s o más |
| Un negocio con una ráfaga ocupa todos los slots | **Abierto:** n8n no reparte la cola por negocio. Solo se diseña si se observa |

## 8. Runbook: si n8n falla

1. **Confirma qué falló:** `GET https://n8n-padre.simpliaconsulting.com/healthz`, y en Coolify el estado del servicio y su último despliegue.
2. **Si está en bucle de reinicio:** lee los logs antes de reintentar. Si lo causó un cambio de flujo, `node scripts/n8n_guarded_deploy.mjs --restore=scripts/.n8n_backups/<respaldo>.json --apply`.
3. **Mientras esté caído:** los mensajes quedan en `bot_event_deliveries` y la cola los entrega al volver. Compruébalo con `select status, count(*) from public.bot_event_deliveries group by 1`.
4. **Al volver:** prueba con un negocio de prueba, nunca con un cliente real, sin ninguna ejecución huérfana (`GET /api/v1/executions?status=running`).
5. **Revisa duplicados:** si una conversación estaba activa durante la caída, comprueba a mano que no tenga dos eventos ni dos correos.

## 9. Qué medir

- Tiempo hasta la primera respuesta, por negocio. Es lo que le importa al cliente.
- CPU y memoria del servidor, antes y durante una prueba.
- Filas `pending` en `bot_event_deliveries` y su antigüedad.
- Ejecuciones en `waiting` antiguas, y las `error` por día.
- Crecimiento de la base de n8n.

## 11. Proyección a 100 negocios

**Cálculo, no medición,** con las cifras medidas en Railway el 2026-09-01. Hay que rehacerlo con los datos del servidor actual.

**Supuesto:** unos 1 000 mensajes por día por negocio, unos 2.5 mensajes por turno y 15-20 % del volumen en la hora pico: unos 72 turnos por hora y negocio. Si los 100 coinciden, **unos 7 200 turnos por hora**.

| | Cálculo | Resultado |
|---|---|---|
| Workers con espera > 65 s | 7 200 ÷ 1 500 | Unos 5 |
| Workers con espera de 20 s | 7 200 ÷ 550 | Unos 13 |
| Costo de referencia en Railway, con 5 workers | $7.35 de RAM por worker, más el resto | Unos $47-50 al mes |

**Lo que cambia a esa escala:**

1. Si el proceso principal cae, afecta a 100 negocios. La entrega durable evita perder mensajes, pero no la demora.
2. La purga por defecto de n8n (10 000 ejecuciones) se alcanza en menos de 3 horas con unas 80 000 ejecuciones al día. Hay que subir `EXECUTIONS_DATA_PRUNE_MAX_COUNT` o purgar solo por edad.
3. La idempotencia de §7 pasa a ser urgente, **antes** de escalar: un crash coincidirá con conversaciones reales.
4. Chatwoot y OpenAI no son cuello compartido: cada negocio tiene los suyos.
5. Una ráfaga de un negocio puede ocupar los slots de un worker. Se diseña si un negocio pasa del 30 % de las ejecuciones por hora.

**Conclusión:** escalar n8n sigue siendo mecánico, resolviendo antes la idempotencia y sacando los Chatwoot de prueba del servidor.

## 12. Simplia Collect: ¿n8n compartido o separado?

**Instancia separada por producto.** No es por capacidad, sino por aislamiento de fallos:

- Un error de filtrado podría cruzar datos entre clientes de dos productos sin relación.
- Una caída se llevaría a los dos a la vez.
- Los cambios de uno coincidirían con la operación del otro.

No comparte nada con este n8n: tiene sus propios flujos, credenciales, webhooks y flujo de errores. El costo de operar otra instancia hay que cotizarlo sobre la infraestructura real, porque la cifra anterior era de Railway.

## 14. n8n comparte servidor con los Chatwoot de prueba (2026-11-05)

**Hallazgo de la prueba final por el chat:**

| Host | IP |
|---|---|
| `n8n-padre.simpliaconsulting.com` | 149.28.111.219 (Vultr) |
| `chatwoot-test1` a `chatwoot-test5.simpliaconsulting.com` | 149.28.111.219 |
| `app.chatwoot.com`, donde está PRODESEG | Otra red |

**Confirmado por el dueño:** en Vultr están n8n y los Chatwoot de prueba, y cada negocio real usa Chatwoot Cloud, como PRODESEG.

**Por qué importa:** la carga de esos Chatwoot solo la generan nuestras pruebas, ningún cliente real. Pero el asistente de todos los negocios corre en ese mismo servidor, así que **una prueba pesada también frena a PRODESEG.**

| Momento (UTC) | Carga | Por turno, con 10 s de espera |
|---|---|---|
| 00:35 a 00:50 | 3 suites de QA y 2 navegadores con el panel, que hace más de 50 llamadas a `chatwoot-proxy` | Unos 2 min. 33 timeouts de Supabase y errores 500 de Chatwoot |
| Desde las 00:50 | Solo las suites | 30 a 40 s |
| Después, sin QA | Un «hola» por vez | 31 a 38 s hasta la primera respuesta |
| 04:15 a 04:21 | Una sola prueba, con modelo | 26 a 42 s |

**Efectos vistos bajo esa carga:** la cola durable reintentó entregas porque n8n tardó más de 15 s en contestar, lo que producía respuestas dobles hasta `BOT_DELIVERY_CLAIM`, y `get_dashboard_freshness_evidence` respondió 500 por timeout. Las 37 entregas de PRODESEG revisadas tienen `attempts = 1`: el daño de esa noche se quedó en los negocios de prueba.

**Mensajes repetidos:** en 30 días salieron repetidos 9 de 2 300 mensajes en los Chatwoot de Vultr, por el reintento de `Answer N`, y 0 de 44 en PRODESEG, en Cloud. Es un efecto de los Chatwoot de prueba, no del flujo.

**Lo que no se sabe:** el plan actual del servidor. La última cifra que consta es `vc2-2c-4gb`, 2 vCPU y 4 GB, del 16-sep ([decisión técnica](./Decision_Tecnica_Vultr_Coolify_para_Onboarding_BRE_Worker_2026-09-16.md)), y esa misma decisión registra que Chatwoot pide 4 GB por instancia como mínimo. No se midió CPU ni memoria.

**Por ahora no se mueve nada.** Mientras solo nuestras pruebas carguen esos Chatwoot, basta con correrlas de a un negocio, sin la app abierta y fuera del horario de los clientes.

**Hay que revisarlo si:**

- Sube el tiempo de primera respuesta de un negocio real sin ninguna prueba corriendo.
- Hay que correr baterías grandes en horario de clientes.
- Entran varios negocios reales activos, porque entonces el que crece es n8n.

**Las opciones serían** sacar los Chatwoot de prueba a otro servidor, que es lo que aísla de verdad a los clientes reales, o agrandar este. Antes hay que ver en Vultr el plan y el uso real de memoria.

## 15. Campañas: qué corre en n8n y qué no (2026-11-09)

**Seguimiento automático** (`ATNXwyxqaiQCwUWG`): un solo flujo para todos los negocios, porque cada ítem que devuelve `claim_due_followups` trae su URL y su token de Chatwoot. Su límite no es el número de negocios sino el rendimiento: 200 ítems cada 5 min, o sea **unos 2 400 mensajes por hora entre todos** (cálculo, no medición). Para recordatorios sobra.

**Campañas puntuales** (ventana abierta y plantillas de WhatsApp): **no van en n8n**. Una sola tanda puede ser de miles de mensajes, y en este servidor competiría con el bot, que es lo que cobra. Las envía `campaign-dispatch-worker` (Edge Function, cron `4-59/5`), con la misma regla de «Postgres decide» (`claim_campaign_recipients`). Detalle: [`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](../campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §2.
