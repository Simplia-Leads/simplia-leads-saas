# Capacidad, límites y resiliencia de n8n (bot conversacional)

**Fecha:** 2026-09-01
**Estado:** Investigación cerrada, con datos medidos en vivo (API de Railway + API de n8n + documentación oficial de n8n citada). Sin cambios de código en producción.

> **⚠️ Actualización 2026-11-05:** este análisis midió n8n en Railway. Hoy `n8n-padre` resuelve a la misma IP de Vultr que los cinco Chatwoot de prueba, así que la capacidad medida aquí ya no aplica tal cual. Ver §14.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-09-01 | Primer corte: capacidad medida, cuello de botella real, decisión de no migrar con umbrales, modos de fallo, runbook. |
| 1.1 | 2026-09-01 | Añade §11 (proyección a 100 negocios) y §12 (n8n compartido o separado para un segundo producto SaaS). |
| 1.2 | 2026-09-01 | Corrige §11 punto 5: Chatwoot NO es una cuenta compartida entre negocios — cada negocio tiene su propia cuenta de Chatwoot (Cloud o auto-hospedada), confirmado contra `organization_chatwoot_accounts` (una fila por organización, con su propio `chatwoot_base_url`/`account_id`). Se descarta como riesgo agregado de plataforma. Añade §3.1, el detalle de cuántas conversaciones procesa el flujo en el mismo instante. §12 nombra explícitamente al segundo producto: **Simplia Collect**. |
| 1.3 | 2026-09-01 | Añade §13, costos consolidados: hoy medido, proyección a 100 negocios, y costo de resolver cada hallazgo de §7. |
| 1.4 | 2026-11-05 | Añade §14: n8n comparte servidor con los cinco Chatwoot de prueba, y lo que eso provocó en la prueba final por el chat. |

## 0. Por qué existe

Todos los negocios entran al **mismo** flujo de n8n. Preguntas a responder con datos, no con supuestos: cuántos mensajes/negocios aguanta antes de colapsar, qué pasa si colapsa (Railway se queda en bucle/actualización), qué se hace para recuperarse rápido, si conviene subir CPU, y si conviene dejar de usar n8n.

**Dos documentos internos previos quedan corregidos por esta investigación** (ver §6): `Decision_Tecnica_Docker_Microservicios_2026-08-28.md` asumió que Railway "no soporta modo cola por diseño" — sí lo soporta y ya está desplegado. `Decision_Arquitectura_SaaS_Multiempresa` §6.8 recomendó "no usar n8n como motor por mensaje cuando el volumen crezca" sin dar un umbral — aquí se le da uno.

## 1. Infraestructura real (Railway, proyecto "N8N Padre")

Verificado vía API GraphQL de Railway el 2026-09-01, no por inspección visual del dashboard:

| Servicio | Réplicas | Restart policy | Healthcheck |
|---|---|---|---|
| `Primary` (webhooks, editor, API) | 1 | `ALWAYS`, máx. 10 reintentos | `/healthz` ✓ |
| `Worker` (ejecuta la cola) | 1 | `ALWAYS`, máx. 10 reintentos | **sin configurar** |
| `Postgres` (propio de n8n) | 1 | `ALWAYS` | — |
| `Redis` (cola BullMQ) | 1 | `ALWAYS` | — |

**`EXECUTIONS_MODE=queue` ya está desplegado.** Primary recibe webhooks/API y encola; Worker consume la cola. No es una instancia monolítica — es la arquitectura escalable de n8n, con separación de responsabilidades real.

**Configuración relevante confirmada por variables de entorno**:
- `startCommand` del Worker = `n8n worker`, **sin `--concurrency`** → aplica el default de n8n: **10 ejecuciones concurrentes por worker**.
- `N8N_CONCURRENCY_PRODUCTION_LIMIT` no está seteado (default `-1`, sin efecto en modo cola salvo que se fije).
- `QUEUE_HEALTH_CHECK_ACTIVE` no está seteado → por eso el Worker no expone `/healthz` y Railway no puede saber si quedó "vivo pero colgado" (sus 10 slots ocupados por ejecuciones atascadas seguiría respondiendo 200 si el healthcheck estuviera activo, pero ni eso está activo).
- `EXECUTIONS_TIMEOUT` no está seteado → una ejecución puede colgarse indefinidamente sin que nada la corte.
- `NODE_OPTIONS=--max_old_space_size=8192` — 8 GB de heap permitido a V8, muy por encima del uso real (ver §2).
- **Redis: `maxmemory-policy = noeviction`, `evicted_keys = 0`** — verificado con `CONFIG GET`/`INFO` en vivo. Configuración correcta: bajo presión de memoria, Redis rechaza escrituras en vez de borrar jobs de la cola en silencio. **No es un riesgo** (se investigó como sospecha inicial y quedó descartada).
- **Pruning de datos de ejecución**: no hay variables `EXECUTIONS_DATA_PRUNE*` seteadas explícitamente, lo que significa que aplica el **default de n8n, que ya viene activado**: purga ejecuciones con más de 336 horas (14 días) o por encima de 10.000, con 1h de margen de seguridad. No hay evidencia de que la base vaya a crecer sin control.

## 2. Uso real de recursos (8 días de métricas)

| Servicio | CPU pico | RAM pico |
|---|---|---|
| Primary | 0.007 vCPU (0.7% de 1 núcleo) | 0.578 GB |
| Worker | 0.007 vCPU (0.7% de 1 núcleo) | 0.735 GB |
| Postgres | 0.002 vCPU | 0.355 GB |
| Redis | 0.002 vCPU | 0.014 GB |

**Costo real del período** (tarifas oficiales de Railway: $20/vCPU/mes, $10/GB/mes): CPU $0.28 + RAM $14.89 ≈ **$15/mes**. **El 98% del costo es RAM, no CPU** — la pregunta "¿tocaría subir el CPU?" tiene una respuesta directa: no, el CPU está al 0.7% de un núcleo y es el 2% de la factura. Si algún día hay que pagar más, será por RAM/réplicas, no por CPU.

## 3. Cuánto aguanta — la capacidad real

### 3.1 Cuántos mensajes entran a la par, ahora mismo, sin que colapse

Esta es la pregunta más directa que se hizo, así que la respuesta va primero y sin rodeos.

**Con el único worker desplegado hoy, n8n puede tener hasta 10 conversaciones siendo procesadas en el mismo instante exacto.** Es el número real, no una aproximación: son los 10 slots de concurrencia del worker (§1). Cada uno de esos 10 "slots" es una ejecución completa del flujo de citas/reuniones — desde que llega el webhook de Chatwoot hasta que el bot termina de responder — corriendo en paralelo con las otras 9.

**Qué pasa con el mensaje número 11, 50 o 500 que llega al mismo tiempo — la pregunta real de "colapsa o no":**

1. `Primary` **siempre** acepta el webhook y lo pone en la cola de Redis — no lo rechaza, no le da error a Chatwoot, no se pierde. Redis acepta miles de jobs en cola sin esfuerzo (medido: 0.014 GB de uso, prácticamente sin límite práctico a este volumen).
2. El worker sigue tomando de la cola en cuanto libera un slot (cada ~10-15s, ver §3). El mensaje 11 espera a que se libere el primero de los 10; el 12, al segundo; y así.
3. **No hay un punto en el que el sistema "colapse" o deje de aceptar mensajes.** Lo único que pasa bajo carga sostenida por encima de la capacidad es que **la espera en cola crece** — el cliente tarda más en recibir respuesta, pero la recibe. Es degradación de latencia, no una caída.
4. La única forma real de "colapso" (en el sentido de que el bot deje de responder) es que el proceso mismo se caiga — un crash, un OOM, un despliegue fallido — cubierto en §7 y §8, no un exceso de mensajes simultáneos.

**Entonces, ¿hay un límite de mensajes simultáneos que sí sea un problema?** Sí, pero es de *latencia*, no de disponibilidad: si la demanda sostenida supera ~1.500 turnos/hora (§3.2) durante mucho tiempo, la cola no se vacía nunca y la espera crece sin límite — en la práctica, el bot se vuelve inutilizablemente lento mucho antes de que eso ocurra. Ese es el umbral real a vigilar (§9), no un número de mensajes concurrentes.

### 3.2 El cálculo de fondo (turnos/hora)

**Duración de ejecuciones del bot** (100 ejecuciones citas, 66 reuniones, muestreadas 2026-08-28): distribución **bimodal**.
- p50 ≈ 0.1 s → ejecuciones que cortan temprano en el nodo `Incoming Message?` (justo después de `Resolve Business → Variables`). Esto **no es ruido accidental**: Chatwoot emite el mismo evento `message_created` tanto para el mensaje del cliente como para la respuesta saliente del bot (Chatwoot no ofrece un evento "solo entrante" a nivel de suscripción de webhook), así que cada turno genera un segundo disparo que el workflow descarta lo más barato posible. Está ya mitigado de la forma más eficiente disponible sin cambiar de proveedor de webhooks.
- p90-p99 ≈ 100 s → turno conversacional real, dominado por `Wait_0s = 90 s` (el buffer que agrupa mensajes seguidos del cliente en una sola respuesta).

**Dato decisivo, verificado contra la documentación oficial de n8n**: un nodo `Wait` de más de 65 segundos se descarga a la base de datos y **no consume slot de concurrencia** mientras espera — n8n libera el worker y lo retoma cuando se cumple el plazo. Los 4 `Wait` cortos del flujo (~2 s cada uno) sí ocupan un slot. **El tiempo real de worker ocupado por turno es ≈10-15 s, no ~100 s.**

**Cálculo de capacidad, con las correcciones que un segundo análisis crítico introdujo sobre mi primer número**:
- 10 slots concurrentes ÷ ~12 s de worker-time por turno → techo teórico ~2.900 turnos/hora si se pudiera operar al 100%.
- **No se puede operar al 100%**: con llegadas tipo Poisson, mantener la espera en cola por debajo de ~2 s exige quedarse en ~50-60% de utilización. Techo operativo real ≈ **1.500 turnos/hora**.
- El tráfico real no se reparte parejo en 24 h — se concentra en 8-10 h, con la hora pico en ~15-20% del volumen diario.
- El agrupador de 90 s convierte varios mensajes seguidos en un solo turno (divide la demanda por ~2-2.5).
- **Cifra honesta: del orden de 20 negocios de tráfico típico por worker**, no 30-60. Hoy (5 negocios de prueba, 1.7 + 0.4 ejecuciones/hora) están al **1-3% de esa capacidad pico**, no al 0.1% como sugería un cálculo más optimista sin corregir por hora pico ni por utilización máxima operable.

**El cuello de botella real no es n8n.** Orden de quién se satura primero al crecer:
1. ~~OpenAI TPM compartido~~ — **descartado tras verificar la arquitectura real**: `openai_api_key_bot` es una clave **por negocio**. Simplia financia una temporal durante la demo y cada cliente crea y paga la suya al contratar. Desde 2026-07-31 no queda ninguna credencial OpenAI fija compartida en los workflows. No hay un único techo de TPM entre tenants: cada clave conserva su límite por negocio.
2. Chatwoot (instancia única) y los tiers de mensajería de WhatsApp por número de negocio.
3. Gmail del negocio para el envío de correos del bot — techo de producto (cuota diaria de envío), no de infraestructura.
4. Postgres de n8n, por volumen de filas de `execution_data` (los snapshots versionados actuales tienen 189 nodos en Citas y 191 en Reuniones).
5. **Slots del worker de n8n — el último de la lista, y el más barato y rápido de escalar** (subir réplicas es un ajuste de configuración, no una migración).

## 4. Decisión: NO migrar fuera de n8n ahora — con umbrales para reabrirlo

**Por qué no ahora**: el modo cola ya está desplegado y escala horizontalmente sin reescribir nada; el uso de CPU es 0.7%; los dos workflows del bot suman 380 nodos en los snapshots versionados actuales — reescribirlos es un riesgo grande sin beneficio medible con la carga actual.

**El argumento real a favor de salir de n8n nunca fue el rendimiento — es la seguridad del cambio y el aislamiento entre tenants.** Es un workflow único, compartido por todos los negocios, sin tests automatizados, sin entorno de staging, sin despliegue canario. Un edit que rompe algo rompe a todos los negocios a la vez. Y todo el multi-tenant se apoya en que cada uno de los ~22 nodos Postgres del flujo filtre correctamente por la organización que resolvió `Resolve Business` — si alguno no lo hiciera, sería fuga de datos entre negocios, no solo un bug de disponibilidad.

**Umbrales medibles para reabrir la decisión** (reemplazan la recomendación sin fecha de `Decision_Arquitectura_SaaS_Multiempresa` §6.8):
- Hace falta bifurcar el workflow por tenant (comportamiento distinto que ya no cabe en un flujo compartido) y ya existen >2 forks.
- Un cambio al árbol de preguntas o al prompt requiere más de 1 día de regresión manual para confiar en que no rompió nada.
- Un negocio individual consume de forma sostenida un % alto de su propio tier de OpenAI (señal de que hace falta aislar/priorizar tráfico, no de que n8n colapse).
- Ocurre un incidente real de fuga de datos entre tenants.
- La latencia p95 empieza a estar dominada por overhead propio de n8n (hoy la domina un `Wait` que el propio equipo configuró, no el motor).

**Camino intermedio, si se decide avanzar en algún momento — patrón estrangulador, no reescritura total**: sacar del lienzo a un servicio propio solo tres cosas — (a) resolución de tenant/config, (b) RAG/embeddings, (c) los escritores de efectos externos (Gmail, Calendar, Meta CAPI) detrás de una clave de idempotencia. El workflow se adelgaza sin tocar la orquestación de negocio que ya funciona.

## 5. Comparación de opciones (respuesta directa a "es posible dejar de usar n8n, qué es mejor")

| | **A. Quedarse en n8n, ajustar config** | **B. Patrón estrangulador (parcial)** | **C. Migrar todo a backend propio** |
|---|---|---|---|
| **Qué es** | Mantener los 2 workflows, aplicar los ajustes de §7 (timeouts, healthcheck, exportar JSON a git) | Sacar RAG + efectos externos (Gmail/Calendar/CAPI) a un servicio propio con idempotencia; n8n sigue orquestando el resto | Reescribir los 380 nodos actuales como backend (Node/Python) con tests, staging, despliegue por tenant |
| **Esfuerzo** | Bajo (días) | Medio (semanas) | Alto (meses) — el equivalente a reconstruir el producto conversacional entero |
| **Riesgo de la migración en sí** | Ninguno (no se toca el flujo) | Bajo-medio, incremental y reversible por pieza | Alto — 380 nodos de lógica de negocio probada en producción, sin red de pruebas automatizada hoy |
| **Costo de infraestructura** | ~$15-25/mes (igual + healthcheck/timeouts) | +1 servicio pequeño (~$10-20/mes) | Backend propio + posible mantener n8n para lo que quede (probablemente **más** caro en infra, y bastante más en ingeniería) |
| **Resuelve el cuello de botella real (§3)** | No lo necesita — el cuello de botella no es n8n | Parcialmente (aísla lo que más varía) | Sí, pero para un problema que hoy no existe |
| **Resuelve el problema real (cambio inseguro, sin tests)** | No | Parcialmente | Sí, si se construye con tests/staging desde el inicio |
| **Cuándo conviene** | Ahora | Cuando se cumpla alguno de los umbrales de §4 | Solo si el negocio crece a un punto donde el costo de un incidente por el flujo compartido supera el costo de reescribirlo (no es el caso hoy, con 5 negocios de prueba) |

**Recomendación**: A ahora, con los ajustes de §7. B es la palanca correcta cuando se cumpla un umbral de §4 — no antes, porque adelanta costo de ingeniería a un riesgo que hoy no se ha materializado. C no se justifica con los datos actuales: sería resolver un problema de capacidad que no existe (el cuello de botella real está en proveedores externos, no en n8n) pagando el riesgo más alto de todos los caminos.

## 6. Correcciones a documentos previos

- **`docs/architecture/Decision_Tecnica_Docker_Microservicios_2026-08-28.md` §4** decía que "el despliegue single-instance de Railway no soporta modo cola ni escalamiento horizontal por diseño". **Es incorrecto** — el modo cola ya está desplegado (Primary + Worker + Redis + Postgres separados). El error se originó en una inspección superficial que infirió "instancia única" sin leer las variables de entorno reales. Corregido en el propio documento (§4, nota 2026-09-01).
- **`docs/architecture/Decision_Arquitectura_SaaS_Multiempresa_SimpliaLeads.md` §6.8** recomendó "no usar n8n como motor principal por mensaje cuando el volumen crezca" sin definir cuándo. No estaba mal — estaba sin disparador. Reemplazado por los umbrales medibles de §4 de este documento.
- **`CLAUDE.md`**: no tenía ninguna línea sobre modo cola, concurrencia o el comportamiento del `Wait` de 90 s. Se añade un resumen en la sección de arquitectura n8n.

## 7. Hallazgos de riesgo y qué hacer, priorizados

**Confirmados como riesgo real — acción recomendada, esfuerzo bajo**

1. **Efectos duplicados en reintento** (el más grave; no estaba documentado en ningún sitio). Con `restartPolicy=ALWAYS` y modo cola: si el worker muere a mitad de una ejecución (OOM, deploy, reinicio de Railway), el job vuelve a la cola y **el workflow se re-ejecuta desde el nodo 1**. Si ya había creado el evento de Calendar, enviado el correo o posteado a Meta CAPI, la segunda pasada **los duplica** — el cliente recibe dos correos y dos citas. Es el comportamiento por defecto de la configuración actual, no un caso extremo.
   → Acción: verificar/añadir una clave de idempotencia (conversación + turno + tipo de efecto) antes de cada escritor externo. Empezar por los 3-4 nodos que crean el efecto visible al cliente (Calendar, Gmail, inserción en `scheduled_appointments`).
2. **`Primary` es el punto único de ingesta de webhooks y no se arregla con réplicas**: multi-main (varias instancias Primary) es una función Enterprise de n8n, no disponible en este plan. Si `Primary` cae, los webhooks de Chatwoot se pierden en silencio (Chatwoot no reintenta de forma fiable las entregas fallidas) y las conversaciones en `Wait` quedan congeladas hasta que vuelva.
   → Acción: no hay arreglo de infraestructura barato para esto hoy; el mitigante es reducir el tiempo de caída (ver §8) y, si se justifica más adelante, un receptor de webhooks externo que persista el evento y reintente entregarlo a n8n.
3. **Monitoreo real, no solo un healthcheck**: un worker con sus 10 slots ocupados por ejecuciones colgadas puede seguir devolviendo 200 OK en un healthcheck simple (comprueba conexión a BD/Redis, no si hay ejecuciones atascadas). Un ping de infraestructura no habría detectado, por ejemplo, el incidente ya documentado del 2026-08-17 (OpenAI devolvió HTML en vez de JSON y el cliente se quedó sin respuesta, con la ejecución en verde).
   → Acción: monitoreo sintético end-to-end — un negocio canario al que se le manda un mensaje de prueba cada pocos minutos y se verifica que el bot responde dentro de un tiempo razonable. Es lo único que detecta "vivo pero no funciona".

**Ajustes de configuración, esfuerzo bajo, sin tocar los workflows**

4. `QUEUE_HEALTH_CHECK_ACTIVE=true` + healthcheck en el servicio `Worker` — barato, mejora la detección de procesos realmente muertos (no de colgados, ver punto 3), y hoy cuesta cero implementarlo.
5. `EXECUTIONS_TIMEOUT` **por workflow**, no global — un timeout global corto mataría conversaciones legítimas que duran >90 s por diseño. Ponerlo ≥600 s en citas/reuniones como red de seguridad amplia, y ajustar `N8N_GRACEFUL_SHUTDOWN_TIMEOUT` por encima del p99 de un segmento de worker para que un deploy no mate turnos en curso (lo que alimentaría el punto 1).
6. Bajar `NODE_OPTIONS=--max_old_space_size` del Worker de 8 GB a ~1.5-2 GB — hoy permite que el heap crezca mucho más de lo que el uso real (0.7 GB pico) necesita, en el componente que es el 98% del costo de infraestructura (§2).
7. Exportar el JSON de los dos workflows a git en cada cambio, con diff visible — es la red de seguridad real contra el riesgo de "un edit rompe a todos los negocios", más barata que cualquier reescritura.

**Diferir — no urgente con los datos actuales**

- **Segundo worker ahora**: con 1-3% de la capacidad pico en uso, añadir una réplica solo suma coste (~$6-10/mes) y presión sobre los cuellos de botella reales (Postgres, proveedores externos), sin resolver nada hoy. Reservarlo detrás de una métrica real: `p95 de espera en cola > 2 s` sostenido en hora pico, o `>50% de utilización de slots` sostenido varios días.
- **Subir CPU**: no es el problema — 0.7% de uso, 2% del costo. Ver §2.
- **Equidad entre tenants** (una campaña de un negocio que dispara muchos mensajes seguidos podría ocupar los 10 slots y demorar a los demás): real en teoría, pero con 5 negocios de prueba no se ha materializado. Vale la pena diseñarlo cuando haya más negocios activos simultáneamente, no antes.

## 8. Runbook — si n8n/Railway falla o queda en bucle

Con `restartPolicy=ALWAYS` (máx. 10 reintentos) ya configurado en los 4 servicios, la primera respuesta a un crash simple es automática. Esto cubre "qué hacer" para los casos que **no** se resuelven solos:

1. **Confirmar qué servicio falló** — Railway → proyecto "N8N Padre" → ver el estado de los 4 servicios (Primary/Worker/Postgres/Redis) y el historial de despliegues de cada uno. Un Worker caído afecta solo el procesamiento (los webhooks se siguen aceptando y encolando); un Primary caído afecta la ingesta completa.
2. **Si quedó en bucle de reinicio** (crashea, reinicia, vuelve a crashear): revisar los logs del último deploy fallido en Railway antes de reintentar manualmente — reintentar sin diagnosticar solo repite el mismo fallo. Si el bucle lo causó un despliegue reciente de n8n o de un workflow, el rollback más rápido es redeploy al build anterior desde Railway (conserva Postgres/Redis intactos, no pierde datos).
3. **Si `Primary` está caído más de unos minutos**: los webhooks de Chatwoot que lleguen en ese lapso se pierden (no hay reintento fiable del lado de Chatwoot) — no hay forma de recuperarlos retroactivamente hoy. Notificar a los negocios afectados si el lapso fue significativo; no hay automatismo que lo detecte todavía (ver punto 3 de §7, monitoreo sintético, pendiente).
4. **Si `Worker` está caído pero `Primary` sigue vivo**: los webhooks se siguen aceptando y quedan en la cola de Redis; en cuanto el Worker vuelva, los procesa en orden — no se pierden, solo se retrasan. Es el escenario menos grave de los cuatro servicios.
5. **Verificar después de cualquier recuperación**: correr una conversación de prueba real contra uno de los 5 negocios de prueba (nunca contra un cliente real) y confirmar que el bot responde y que no quedó ninguna ejecución en estado `running`/`waiting` huérfana (`GET /api/v1/executions?status=running` vía la API de n8n).
6. **Ejecuciones duplicadas tras una recuperación**: si el punto 1 de §7 (idempotencia) no está implementado todavía, revisar manualmente si alguna conversación activa durante el fallo recibió un correo o una cita duplicada, y corregir a mano — es el efecto colateral esperado de un crash a mitad de ejecución con la configuración actual.

## 9. Qué medir para dejar de adivinar

- **Latencia end-to-end real**: desde que el mensaje llega a Chatwoot hasta que el bot responde, p50/p95, por negocio. Es el indicador que de verdad le importa al cliente; todo lo demás es un proxy.
- Profundidad de la cola de Redis/BullMQ y tiempo de espera de cada job.
- Ejecuciones en estado `waiting` y su antigüedad (conversaciones colgadas que hoy son invisibles).
- Ejecuciones `error`/`crashed` por negocio y por día.
- % del tier de OpenAI que consume cada negocio con su propia clave (ya no es un techo compartido, pero sigue siendo un límite individual a vigilar).
- Crecimiento de la base de Postgres de n8n en GB/semana.

## 10. Notas de método

Todos los datos de este documento se rastrean a una consulta real: API GraphQL de Railway (config de servicios, métricas de CPU/RAM, tarifas), API REST de n8n (ejecuciones, duración, configuración de nodos), o documentación oficial de n8n citada explícitamente (comportamiento del `Wait` >65s, default de concurrencia por worker, default de pruning). Las cifras de capacidad en turnos/hora y negocios/worker son un cálculo derivado de esos datos, no una medición directa — están marcadas como tal.

**Corrección de trazabilidad**: un primer borrador de este análisis (mismo día) calculó ~30-60 negocios por worker y señaló el TPM compartido de OpenAI y la política de Redis como riesgos P0. Una segunda pasada, verificando en vivo en vez de asumir, corrigió los tres: la capacidad real es ~20 negocios/worker (el primer cálculo no corregía por hora pico ni por utilización máxima operable), Redis está correctamente configurado (`noeviction`, 0 evictions), y OpenAI es por-negocio, no compartido. Se deja constancia del proceso porque es la misma disciplina que el resto del proyecto exige: verificar antes de documentar.

## 11. Proyección a 100 negocios (cálculo, no medición)

**Importante**: la flota real hoy son 5 negocios de prueba con tráfico casi nulo (1.7 + 0.4 ejecuciones/hora combinadas). Todo lo que sigue es un cálculo derivado del ~20 negocios/worker de §3, no una medición — se marca así a propósito.

**Supuesto de tráfico "típico"** (el mismo que usa §3): ~1.000 mensajes/día por negocio ÷ ~2.5 mensajes por turno (el agrupador de 90s) ≈ 400 turnos/día por negocio, concentrados en la hora pico (~15-20% del volumen diario) ≈ **72 turnos/hora en la hora más cargada de cada negocio**.

**Escenario conservador**: los 100 negocios comparten zona horaria y horario comercial similar (peor caso razonable — sus horas pico coinciden). Demanda agregada en esa hora ≈ 100 × 72 = **7.200 turnos/hora**.

| | Cálculo | Resultado |
|---|---|---|
| Capacidad operativa por worker (§3) | — | 1.500 turnos/hora |
| Workers necesarios | 7.200 ÷ 1.500 | **≈ 5 réplicas de `Worker`** |
| Costo adicional de RAM (5× el perfil medido de §2) | 5 × $7.35/mes | **≈ $37/mes** |
| Costo adicional de CPU | 5 × $0.14/mes | Insignificante |

**Lo que sí cambia de verdad a esta escala — y no aplicaba con 5 negocios de prueba:**

1. **`Primary` no necesita escalar por volumen** — solo recibe y encola webhooks, es liviano incluso a 100 negocios. Lo que sí sigue sin resolverse es que no puede tener una segunda réplica activa (multi-main es Enterprise en n8n) — el riesgo de §7 punto 2 no cambia de tamaño con el número de negocios, pero si `Primary` cae, ahora son 100 negocios los que pierden webhooks en silencio, no 5.
2. **La purga de ejecuciones por defecto deja de alcanzar por días y pasa a alcanzar por horas.** Con ~80.000 ejecuciones/día agregadas (turnos reales + los ecos de salida que el propio Chatwoot genera, ver §3), el tope de 10.000 ejecuciones de la purga por defecto se alcanza en **menos de 3 horas**, no en 14 días. No es pérdida de datos de negocio (son solo registros de ejecución para depuración), pero sí reduce a horas la ventana para investigar un incidente pasado. **Acción concreta a esta escala**: subir `EXECUTIONS_DATA_PRUNE_MAX_COUNT` o depender solo de `EXECUTIONS_DATA_MAX_AGE` para conservar al menos 1-2 días de historial.
3. **Redis y Postgres de n8n no se acercan a su límite** — ~1 ejecución/segundo sostenida en la hora pico es un volumen trivial para ambos en Railway. Solo vale la pena vigilar el crecimiento en disco de Postgres (§9), no actuar preventivamente.
4. **El hallazgo de duplicados por reintento (§7, punto 1) se vuelve más urgente, no solo más grave.** Con 100 negocios activos en vez de 5 de prueba, la probabilidad de que un crash del worker coincida con una conversación real en curso durante cualquier mes deja de ser remota. Es el primer punto a resolver **antes** de escalar más allá de la carga actual, no después.
5. ~~Chatwoot compartido~~ — **descartado, confirmado 2026-09-01**: cada negocio tiene **su propia cuenta de Chatwoot** (Cloud o auto-hospedada, `organization_chatwoot_accounts` guarda un `chatwoot_base_url`/`account_id` por organización, nunca uno compartido entre varias). No hay una sola cuenta de Chatwoot absorbiendo el tráfico de los 100 negocios a la vez — cada uno tiene su propio límite de API y su propia cola, aislados entre sí, igual que cada uno tiene su propia clave de OpenAI (punto 1). Esto refuerza la conclusión de §3: el cuello de botella real que queda por delante de n8n a 100 negocios es, sobre todo, Postgres de n8n por volumen de filas (punto 2 de esta lista) y el propio Gmail de cada negocio — ya no hay ningún componente compartido entre negocios además de n8n mismo.
6. **Equidad entre tenants dentro de un mismo worker.** Con 5 workers × 10 slots = 50 espacios concurrentes repartidos entre 100 negocios, una ráfaga de un solo negocio (una campaña de WhatsApp, un pico viral) puede seguir ocupando de forma desproporcionada los 10 slots del worker que le tocó — n8n no reparte la cola por tenant. Diluido por tener más workers, pero no resuelto. Vale la pena diseñarlo si se observa en la métrica de "un negocio > 30% de las ejecuciones/hora" (§9), no antes.

**Conclusión, con el dato de Chatwoot corregido**: escalar el motor mismo (subir réplicas del `Worker`) sigue siendo barato y mecánico incluso a 100 negocios, y con Chatwoot y OpenAI confirmados como aislados por negocio, **no queda ningún componente compartido entre los 100 negocios además del propio n8n**. La respuesta a "¿soporta este mismo n8n 100 negocios de SimpliaLeads?" es: **sí, con ~5 réplicas del `Worker` (§11) y resolviendo antes la idempotencia (§7, punto 1)** — no hace falta ni Chatwoot separado por fuera de lo que ya existe, ni un motor distinto.

## 12. Simplia Collect — un segundo producto SaaS, también ~100 negocios: ¿n8n compartido o separado?

Pregunta real y distinta a la de arriba: un producto **con intención de negocio distinta** — **Simplia Collect** —, también planeado como SaaS multi-tenant con del orden de 100 negocios propios, también sobre n8n. ¿Comparte la instancia "N8N Padre" de SimpliaLeads, o levanta la suya?

**Recomendación: instancia separada — un stack de n8n en modo cola por producto, no por negocio.**

La razón no es de capacidad — ya se vio en §11 que el motor escala barato y de forma mecánica. Es de **aislamiento de fallos y de riesgo entre productos que no tienen nada que ver entre sí**:

- **El aislamiento entre negocios que ya existe aquí (`Resolve Business` + `project_id` en cada nodo Postgres) es un patrón probado, pero es un patrón *dentro de un mismo producto*.** Extenderlo para separar además dos productos distintos en la misma instancia multiplica la superficie de un error de filtrado: hoy un bug de aislamiento fuga datos entre dos negocios de SimpliaLeads; compartiendo instancia, el mismo tipo de bug podría fugar entre un negocio de SimpliaLeads y un negocio del otro producto — dos bases de clientes que no deberían tener ninguna relación entre sí.
- **Blast radius de una caída**: si `Primary` se cae o un despliegue queda en bucle (§8), hoy afecta a los negocios de SimpliaLeads. Compartiendo instancia, la misma caída afecta *también* a los ~100 negocios del otro producto al mismo tiempo — dos SaaS con clientes reales cayendo juntos por una causa que probablemente solo tiene que ver con uno de los dos.
- **Cadencia de cambios independiente**: los workflows de un producto se editan, prueban y a veces rompen sin querer (es justamente el riesgo que documenta este mismo informe). Compartir instancia significa que un cambio arriesgado en el producto nuevo puede coincidir en el tiempo con la operación normal del otro — sin ninguna relación funcional entre ambos, solo comparten el mismo proceso.
- **El costo de separar es marginal, no significativo.** Railway cobra por uso real (CPU/RAM), no una tarifa fija por proyecto — el único costo genuinamente duplicado al levantar un segundo stack completo (`Primary` + `Worker` + `Postgres` + `Redis`) es el uso base de esos 4 servicios en reposo, medido en este mismo informe (§2): **≈$9-12/mes**. Todo lo demás (los workers adicionales que cada producto necesite a su propia escala) se paga igual, sea una instancia o dos — es la misma demanda agregada repartida distinto.

| | Compartir "N8N Padre" | Instancia separada por producto |
|---|---|---|
| Costo adicional | $0 | ≈ $9-12/mes (Postgres+Redis+Primary en reposo, una vez) |
| Un incidente de un producto afecta al otro | Sí | No |
| Un bug de aislamiento puede fugar entre productos | Posible | Descartado por diseño |
| Cadencia de despliegue | Acoplada | Independiente |
| Complejidad operativa | Un proyecto de Railway menos que vigilar | Un proyecto más — mismo patrón ya operado aquí, sin curva de aprendizaje nueva |

**Cómo implementarlo**: un segundo proyecto de Railway (puede vivir en la misma cuenta/workspace de Railway sin problema — la separación que importa es de *proyecto*, no de cuenta), con su propio stack en modo cola desde el día uno — ya se sabe, por este mismo informe, que desplegarlo así de entrada es barato y evita la migración que le tocó a "N8N Padre". El otro producto construye sus propios workflows (lógica de negocio distinta, no hay nada que reutilizar del lienzo de SimpliaLeads) sobre ese stack propio, con su propio `Technical Support` como error workflow, sus propias credenciales y sus propios webhooks — sin ningún punto de contacto con el n8n de SimpliaLeads.

**Cuándo SÍ tendría sentido compartir** (no es el caso hoy, se deja como referencia): si en algún momento se conoce que los dos productos tienen patrones de tráfico complementarios (por ejemplo, uno pico en horario comercial y el otro fuera de él), un pool de workers compartido podría dar mejor aprovechamiento por multiplexado. Es una optimización de eficiencia, no de seguridad — y prematura mientras ninguno de los dos productos esté cerca de necesitar más capacidad de la que ya sale barata por separado.

## 13. Costos consolidados — hoy, a 100 negocios, y por hallazgo

Todos los montos de esta sección vienen de una fuente real: uso medido en Railway (facturado por uso, no por instancia) o un cálculo derivado de ese uso, marcado como tal — nunca una cifra inventada.

### 13.1 Hoy — medido, no estimado

| | Monto |
|---|---|
| CPU (4 servicios) | $0.28/mes |
| RAM (4 servicios) | $14.89/mes |
| **Total del período actual** | **$15.17/mes** |
| % del costo que es RAM | 98% |

Medido con la propia API de uso de Railway sobre el consumo real del período (tarifas oficiales: $20/vCPU/mes, $10/GB de RAM/mes). Subir el CPU en Railway no resolvería nada — está al 0.7% de un núcleo y es el 2% de la factura.

### 13.2 Proyección a 100 negocios

| Componente | Cambia con 100 negocios | Costo estimado |
|---|---|---|
| `Worker` ×5 réplicas | Sí — es lo único que hay que escalar | ≈ $37/mes |
| `Primary` | No — sigue liviano, solo recibe webhooks | ≈ $6/mes (sin cambio) |
| `Postgres` de n8n | Más filas — vigilar crecimiento, no urgente | ≈ $4/mes + monitorear |
| `Redis` | No — ni cerca de su límite a este volumen | ≈ $0.15/mes (sin cambio) |
| **Total estimado a 100 negocios** | | **≈ $47-50/mes** |

De ~$15/mes hoy a ~$47-50/mes con 100 negocios — sigue siendo un costo bajo en términos absolutos. El salto es casi todo en `Worker`: subir réplicas es un ajuste de configuración en Railway (minutos), no una migración.

### 13.3 Qué toca pagar, gap por gap

| Hallazgo (§7) | Tipo de costo | Monto |
|---|---|---|
| Idempotencia (efectos duplicados) — el más importante | Desarrollo, no infraestructura | $0 de infra |
| Healthcheck del `Worker` | Configuración | $0 |
| Timeout por workflow | Configuración | $0 |
| Bajar la memoria asignada al `Worker` | Configuración | $0 (puede ahorrar) |
| Exportar workflows a git | Proceso / CI | $0 |
| Monitoreo sintético end-to-end | Desarrollo, reutiliza infra existente | $0 de infra nueva |
| `Primary` sin 2ª réplica (multi-main) | Requiere plan Enterprise de n8n | No cotizado — el mitigante actual (receptor de webhooks externo) es desarrollo, no una tarifa recurrente |
| 2ª réplica de `Worker` antes de necesitarla | Infraestructura — no urgente hoy | ≈ $6-7/mes |
| Simplia Collect en instancia separada | Infraestructura — recomendado | ≈ $9-12/mes |

**Conclusión**: casi todos los gaps encontrados cuestan **$0 en infraestructura** — son configuración o desarrollo, no una tarifa recurrente nueva. Lo único con costo real y ya cuantificado es escalar `Worker` (barato, mecánico) y separar Simplia Collect (barato, y es la protección contra el riesgo más caro: un incidente que se lleve dos productos a la vez).

## 14. n8n comparte servidor con los Chatwoot de prueba (2026-11-05)

**Hallazgo de la prueba final por el chat.** Las secciones anteriores miden n8n en Railway. Hoy `n8n-padre` está en la misma máquina que los Chatwoot de prueba:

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

**Lo que no se sabe:** el plan actual del servidor. La última cifra que consta es `vc2-2c-4gb`, 2 vCPU y 4 GB, del 16-sep ([decisión técnica](./Decision_Tecnica_Vultr_Coolify_para_Onboarding_BRE_Worker_2026-09-16.md)), y esa misma decisión registra que Chatwoot pide 4 GB por instancia como mínimo. No se midió CPU ni memoria: el acceso a Vultr y a Coolify no está en el archivo local de credenciales.

**Por ahora no se mueve nada.** Mientras solo nuestras pruebas carguen esos Chatwoot, basta con correrlas de a un negocio, sin la app abierta y fuera del horario de los clientes.

**Hay que revisarlo si:**

- Sube el tiempo de primera respuesta de un negocio real sin ninguna prueba corriendo.
- Hay que correr baterías grandes en horario de clientes.
- Entran varios negocios reales activos, porque entonces el que crece es n8n.

**Las opciones serían** sacar los Chatwoot de prueba a otro servidor, que es lo que aísla de verdad a los clientes reales, o agrandar este. Antes hay que ver en Vultr el plan y el uso real de memoria.
