# Capacidad, límites y resiliencia de n8n (asistente conversacional)

**Fecha:** 2026-11-06 (§15: 2026-11-09; §14.2: 2026-12-10; §14.3: 2026-12-23)
**Estado:** n8n corre en Vultr. El uso de CPU y memoria de ese servidor **no se ha medido** (§14). Las cifras de capacidad de aquí son cálculos, y están marcadas como tales.

## 0. Resumen

- Todos los negocios entran al mismo flujo: un cambio malo los afecta a todos a la vez. Ese es el riesgo real, no el rendimiento.
- **No se migra fuera de n8n por ahora**, con umbrales para reabrirlo (§4).
- Los mensajes ya no se pierden si n8n cae un rato: la entrega es durable (§7).
- **Lo que sí frena hoy al asistente es compartir servidor con los Chatwoot de prueba** (§14). Se quedan en ese servidor y se apagan cuando no se usan. Los flujos del entorno de pruebas corren en este mismo `n8n-padre`, en su propia carpeta (§14.2).
- **Las campañas puntuales no usan n8n** (§15): el envío masivo corre en una Edge Function para no competir con el bot.

## 1. Infraestructura

| Pieza | Dónde |
|---|---|
| n8n (`n8n-padre.simpliaconsulting.com`) | Vultr, 149.28.111.219 |
| `chatwoot-test1` a `chatwoot-test5` | El mismo servidor; apagables (§14.2) |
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
| n8n acepta el mensaje y la ejecución muere antes del primer nodo (su base interna no responde) | **Resuelto:** `claim_bot_event_deliveries` reentrega lo `delivered` sin marca y sin respuesta en la conversación, a los 6 min (§14.1) |
| Un worker cae a mitad de una ejecución y repite evento o correo | **Abierto:** falta una clave de idempotencia en cada efecto externo |
| «Vivo pero sin responder» | **Parcial:** `ASSISTANT_FAILURE_NOTICE` e incidentes, más el monitor diario. No hay un negocio canario que lo pruebe cada pocos minutos |
| Una ejecución colgada ocupa un slot para siempre | **No verificado:** depende de `EXECUTIONS_TIMEOUT`. Si se fija, que sea por flujo y de 600 s o más |
| Un negocio con una ráfaga ocupa todos los slots | **Abierto:** n8n no reparte la cola por negocio. Solo se diseña si se observa |

## 8. Runbook: si n8n falla

1. **Confirma qué falló:** `GET https://n8n-padre.simpliaconsulting.com/healthz`, y en Coolify el estado del servicio y su último despliegue.
2. **Si está en bucle de reinicio:** lee los logs antes de reintentar. Si lo causó un cambio de flujo, `node scripts/n8n_guarded_deploy.mjs --restore=scripts/.n8n_backups/<respaldo>.json --env=produccion --confirmar-produccion --apply` (un flujo de pruebas: `--env=pruebas` y un respaldo `pruebas_…`).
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

**Decisión del dueño (2026-12-08): los Chatwoot de prueba se quedan en este servidor y se apagan cuando no se usan** (§14.2). Mientras estén prendidos, las pruebas se corren de a un negocio, sin la app abierta y fuera del horario de los clientes.

**Hay que revisarlo si:**

- Sube el tiempo de primera respuesta de un negocio real sin ninguna prueba corriendo.
- Hay que correr baterías grandes en horario de clientes.
- Entran varios negocios reales activos, porque entonces el que crece es n8n.

**Las opciones serían** sacar los Chatwoot de prueba a otro servidor, que es lo que aísla de verdad a los clientes reales, o agrandar este. La medición previa de la memoria se descartó (decisión del dueño, 2026-12-12): la señal para decidir es las alertas «timeout exceeded when trying to connect» de §14.1.

### 14.1 La base interna de n8n deja de responder unos minutos (2026-12-05 y 2026-12-07)

**Qué llegó:** dos alertas por WhatsApp el sábado 5-dic a las 7:32 (Ecuador), una de `Follow-up Campaigns SaaS` y otra del recordatorio de 1 h del **proyecto interno** (`ufxnpRZeyKGZW1bs`, credenciales `simplia.social@gmail.com`, flujo de errores `Technical Support Simplia Leads Interno`: no es del SaaS). Volvió a pasar en campañas el 7-dic a las 00:02 UTC.

**Qué fue:** `Error: timeout exceeded when trying to connect`, sin nodo, con el *stack* en `bull/lib/job.js` (`Queue.onFailed`). Es la cola interna de n8n descartando el trabajo **antes del primer nodo**, porque n8n no pudo conectarse a **su propia base de datos**. No es la base de Supabase del SaaS: ahí no están las tablas de n8n (`execution_entity`). Que fallaran a la misma hora dos flujos de proyectos distintos lo confirma: el problema es del servidor.

**Medido en las ejecuciones guardadas** (5-dic 20:05 a 7-dic 21:30 UTC, ~49 h): campañas corrió 588 veces cada 5 min; faltan 6 turnos (tres huecos de 10 min y uno de 20), casi todos entre las 22:00 y las 00:30 UTC, más los 2 que fallaron. Cerca del 1 % de los turnos.

**Qué se perdió: nada.** Un turno de campañas que muere antes de empezar no reclama nada (`claim_due_followups` no corrió), y el siguiente se lleva lo pendiente: es un atraso de 5 a 20 min. Ningún cliente le escribió al asistente en esos minutos (`bot_event_deliveries` vacía en las dos ventanas).

**El riesgo real era el asistente, y quedó cerrado.** El `Webhook` responde «recibido» al recibir (`onReceived`), la cola durable marca `delivered`, y si la ejecución muere antes de empezar nadie lo reintentaba: el cliente quedaba sin respuesta y sin disculpa, porque `ASSISTANT_FAILURE_NOTICE` es un nodo y ninguno corrió. Desde la migración `20261207120000`, `claim_bot_event_deliveries` también reentrega lo que cumpla todo esto:

| Condición | Por qué |
|---|---|
| `execution_claimed_at` nulo | `BOT_DELIVERY_CLAIM`, a ~3 s de empezar, nunca corrió. Desde que existe la marca, 100 % de las entregas la tienen (las 979 sin marca son anteriores al 6-nov 01:34) |
| Ningún mensaje saliente en la conversación después de la entrega | `BOT_DELIVERY_CLAIM` sigue aunque falle (`continueRegularOutput`, `first_time !== false`): un reclamo fallido deja la marca nula con el mensaje respondido. Sin esta condición, eso daría dos respuestas |
| Más de 6 min desde la entrega | La espera del asistente (90 s) más su proceso, con margen. Si aun así corrieran dos, la marca deja pasar a una |
| Menos de 45 min desde que llegó y 3 reentregas como máximo | Una respuesta de horas después no sirve, y un negocio con la suscripción bloqueada corta antes de la marca |

Cada reentrega deja `last_error = 'Reentregado: n8n aceptó el evento y nunca empezó la ejecución.'`, que el worker conserva al entregar: es la única señal de que n8n perdió una ejecución. El texto sale igual cuando la ejecución sí empezó pero murió antes de `BOT_DELIVERY_CLAIM` (§14.3). Guarda: `tests/features/durableBotDelivery.test.mjs`.

**Lo que hay en el servidor (leído en Coolify 4.7.10, 2026-12-07; el dueño confirma 2 vCPU y 4 GB):**

| Qué | Detalle |
|---|---|
| n8n del asistente | `n8n-padre` + `n8n-padre-worker` (modo cola), `postgres-n8n-padre` (`postgis/postgis:17`), `redis-n8n-padre` |
| Otro n8n | `simplia-n8n`, con `postgres` y `redis` propios, más `simplia-api` y `simplia-web` |
| 5 Chatwoot de prueba | test1 = Test 3 (último mensaje 25-nov), test2 = Test 4 (**unhealthy**, 5-nov), test3 = Prodeseg Test (26-nov), test4 = testpayhone (6-nov), test5 = Test 100 (6-nov). Los clientes reales están en Chatwoot Cloud |
| Almacenamiento y respaldos | `garage` y `garage-backup` (S3), «Backup Point S3» (`rustfs`, de otro proyecto) y `backup-cron` |

**Lo que eso explica:** ningún contenedor tiene límite de memoria (`limits_memory = 0`), y 5 Chatwoot (cada uno con Rails, Sidekiq, Postgres y Redis) más dos n8n no caben en 4 GB. La decisión técnica del 16-sep ya decía que ese plan no alcanzaba ni para 2 Chatwoot. Cuando la memoria se agota, la base de n8n tarda en aceptar conexiones, que es exactamente el error. **No se pudo medir la memoria:** la API de Vultr solo acepta IPs autorizadas, y la de Coolify no da métricas del servidor (y responde 404 a cualquier recurso pedido por `uuid`, aunque las listas funcionan).

**Descartado:** `backup-cron` corre a las 08:00 UTC (03:00 en Ecuador) y respalda la base `postgres`, no la de n8n.

**Otros riesgos encontrados:**

- **La base de n8n-padre no tiene ningún respaldo** (`backup_configs` vacío). Los flujos están en git; las credenciales de n8n, no.
- **`n8n-padre` usa `n8nio/n8n:latest`:** un reinicio o redespliegue puede actualizar n8n sin aviso.
- **La API de Coolify devuelve la contraseña de Postgres en texto plano** (`internal_db_url`): un script que la lea tiene que enmascararla.

Las alertas de estos cortes se mantienen a propósito: son la única señal de que el servidor se está degradando.

### 14.2 El entorno de pruebas en este mismo n8n (2026-12-10)

Decisiones del dueño (2026-12-08 y 2026-12-10), con el detalle en [`ENTORNO_DE_PRUEBAS.md`](../operacion/ENTORNO_DE_PRUEBAS.md) §1 y §14.2:

- **El entorno de pruebas usa este mismo `n8n-padre`.** Sus 4 flujos van en la carpeta «Simplia Leads SaaS Pruebas», con el nombre de producción más « - Entorno Pruebas», sus propias rutas de webhook y sus propias credenciales de Postgres, Supabase y cobros. Redis, Gmail y WhatsApp son los de producción. La carpeta existe desde el 2026-12-10; los flujos se crean cuando exista el proyecto de Supabase de pruebas.
- **Cada Chatwoot de prueba queda conectado a un solo entorno:**

  | Chatwoot | Negocio | Entorno |
  |---|---|---|
  | `chatwoot-test1` | Test 3 | Producción (flujos de «Simplia Leads SaaS») |
  | `chatwoot-test2` | Test 4 | Pruebas (flujos « - Entorno Pruebas») |
  | `chatwoot-test3` | Prodeseg Test | Pruebas |
  | `chatwoot-test4` | testpayhone | Pruebas |
  | `chatwoot-test5` | Test 100 | Pruebas |

- **Se apaga y se prende contenedor por contenedor en Coolify; el servidor nunca se apaga**, porque aquí vive `n8n-padre`, el asistente de los clientes reales. Solo se prende el Chatwoot del negocio que se prueba.
- **Apagar uno de los 5 Chatwoot de prueba no avisa ni pierde nada** (`ENTORNO_DE_PRUEBAS.md` §10). Ningún otro Chatwoot queda exento. Está construido y espera «a producción»: hasta entonces, apagar uno sigue mandando el correo «sin latido: reconcile-chatwoot-inventory».

**Lo que comparten los dos entornos, y se acepta:**

| Qué | Consecuencia |
|---|---|
| Proceso, cola y memoria de `n8n-padre` | Un flujo de pruebas en bucle o una prueba pesada frena también a los clientes. Por eso las pruebas con el asistente se hacen de una en una, como hoy (§14.1) |
| La versión de n8n | `n8n-padre` usa `latest` (§14.1): una versión nueva no se puede probar antes en pruebas. Fijarla sigue pendiente |
| Redis | La llave del búfer es `project_id::conversation_id`. Un cliente real nunca comparte llave con pruebas; los 4 negocios que se mudan sí con su pasado en producción, y por eso sus webhooks de producción se retiran antes de probar |
| Gmail y WhatsApp de los avisos | El aviso de un flujo de pruebas llega al dueño, reconocible por el sufijo del nombre del flujo |

**Lo que no arregla:** los Chatwoot siguen sin límite de memoria. Un Chatwoot de prueba prendido compite con el asistente real igual que antes. Lo que sí cambia es que, apagados, dejan de ocupar memoria, que es la causa probable de §14.1.

**La memoria no se mide antes de prender algo para pruebas** (decisión del dueño, 2026-12-12). La señal a vigilar con un Chatwoot de prueba prendido son las alertas «timeout exceeded when trying to connect» de §14.1. Si aparecen, hay que agrandar el servidor o sacar los Chatwoot de prueba, y eso cambia el costo del entorno de pruebas (`ENTORNO_DE_PRUEBAS.md` §3).

### 14.3 «Expression timed out» en `Resolve Business` (2026-12-23)

**Qué llegó:** el correo «[SimpliaLeads][n8n][Error] Onborading Meeting scheduling», nodo `Resolve Business`, «Expression timed out», severidad *warning*, el 23-dic a las 17:41 UTC (12:41 en Ecuador; ejecución 301606, una conversación de un negocio real).

**Qué fue: el servidor sin recursos de §14.1, con otro síntoma.** Desde la versión 2.35, n8n evalúa cada expresión en un sandbox aislado (motor `vm`, el predeterminado), con un límite de 5 s por expresión (`N8N_EXPRESSION_ENGINE_TIMEOUT`, [documentación de n8n](https://docs.n8n.io/deploy/host-n8n/configure-n8n/expression-engines)). `n8n-padre` lo tomó solo, porque usa `latest`. La expresión que se cortó es el `queryReplacement`, que solo lee dos campos del `Webhook`: no es lenta por sí misma. En esa ejecución todo iba lento a la vez:

| Nodo | Normal (60 ejecuciones del 22 y 23-dic) | 17:41 |
|---|---|---|
| `CAPTURE_RAW_BODY` | Mediana 0,7 s, p90 2 s | 13,5 s |
| `Check if the message arrives empty…` | Menos de 1,6 s | 2,7 s |
| `Resolve Business` | 0,4 a 1,3 s | 8 s, cortado |

En esos dos minutos, un flujo del proyecto interno que corre cada minuto en este mismo n8n pasó de 4 s a 14 s. Los 5 Chatwoot de prueba estaban prendidos (los 5 respondían `GET /api` ese día).

**Qué se perdió: nada.** La ejecución murió antes de `BOT_DELIVERY_CLAIM`, así que la reentrega de §14.1 la tomó a los 6 min: `attempts = 2`, procesada a las 17:47. Además, ese negocio tenía el asistente apagado. Fue la única alerta en `n8n_error_logs` desde el 16-dic.

**Qué hacer, en Coolify (lo hace el dueño):** apagar los Chatwoot de prueba que no se están usando, porque solo se prende el del negocio que se prueba (§14.2). Es la señal que §14.2 pide vigilar. Si se repite con uno solo prendido, toca agrandar el servidor o sacar de ahí los Chatwoot de prueba.

**Descartado:**

- **Subir `N8N_EXPRESSION_ENGINE_TIMEOUT`.** Va en el proceso principal y en el worker. Cargarlo exige redesplegar `n8n-padre`, que con `latest` puede actualizar n8n sin aviso (§14.1). Y solo esconde el síntoma: con el servidor sin memoria, el paso siguiente se corta igual o tarda más. Se reevalúa cuando se fije la versión.
- **`retryOnFail` en `Resolve Business`.** Reintentaría a los pocos segundos con el servidor igual de cargado, y la reentrega durable ya cubre el caso sin tocar el flujo de producción.

## 15. Campañas: qué corre en n8n y qué no (2026-11-09)

**Seguimiento automático** (`ATNXwyxqaiQCwUWG`): un solo flujo para todos los negocios, porque cada ítem que devuelve `claim_due_followups` trae su URL y su token de Chatwoot. Su límite no es el número de negocios sino el rendimiento: 200 ítems cada 5 min, o sea **unos 2 400 mensajes por hora entre todos** (cálculo, no medición). Para recordatorios sobra.

**Campañas puntuales** (ventana abierta y plantillas de WhatsApp): **no van en n8n**. Una sola tanda puede ser de miles de mensajes, y en este servidor competiría con el bot, que es lo que cobra. Las envía `campaign-dispatch-worker` (Edge Function, cron `4-59/5`), con la misma regla de «Postgres decide» (`claim_campaign_recipients`). Detalle: [`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](../campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §2.
