# Escalabilidad y capacidad: que la app aguante 1.000+ sesiones sin caerse

| Campo | Valor |
|---|---|
| Versión | 1.1 |
| Fecha | 2026-12-11 |
| Estado | Plan. Hecho el 2026-12-01: 0.1 (presupuesto del dashboard), 1.1, 1.1 b y 1.1 c (el dashboard lee de la base y la copia no se reescribe sin cambios). 0.2, en parte: Pro desde el 2026-12-09 y producción en Micro desde el 2026-12-11 |
| Origen | [`INCIDENTE_SATURACION_BD_2026-12-01.md`](../operacion/INCIDENTE_SATURACION_BD_2026-12-01.md): unas pocas pestañas de una sola computadora tumbaron la base para todos los negocios |
| Relacionado | [`CAPACIDAD_Y_RESILIENCIA_N8N.md`](./CAPACIDAD_Y_RESILIENCIA_N8N.md) (el asistente), [`RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`](../operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md) (espacio) |

## 1. El diagnóstico en una frase

Hasta el 2026-12-01, **cada pestaña abierta le preguntaba a Chatwoot por su cuenta** a través de `chatwoot-proxy`
(~5 consultas a la base por llamada), en una base del **plan gratuito**. El costo crecía con la cantidad de pestañas,
no con la de negocios ni mensajes: con decenas de llamadas por minuto por pestaña, 1.000 sesiones habrían sido decenas
de miles de llamadas por minuto, y la API de Chatwoot Cloud además tiene sus propios límites por cuenta.

**Desde el 2026-12-01 (1.1, 1.1 b y 1.1 c):** el dashboard lee de la base. Una pestaña visible hace **una consulta
chica cada 30 s** («¿qué cambió desde el último `updated_at`?»), que casi siempre vuelve vacía; las pestañas ocultas no
hacen nada; y la carga completa es una vez al abrir y cada 15 min. La carga ahora crece con los **mensajes reales**
(un webhook por evento), no con las pestañas: 1.000 sesiones ≈ 2.000 consultas indexadas por minuto, de lo que la base
puede con un cómputo adecuado (§4). Lo que falta para ese número está en §2.

## 2. Qué hacer, por prioridad

### Prioridad 0: que no se vuelva a caer (esta semana)

| # | Qué | Por qué | Estado |
|---|---|---|---|
| 0.1 | **Presupuesto de llamadas del dashboard**: sin refresco en pestañas ocultas, tiempo real filtrado por negocio y espaciado, detalle de 50 conversaciones cada 15 min | Fue la causa directa del incidente | ✅ Hecho (`dashboardRefreshBudget.test.mjs`) |
| 0.2 | **Pasar Supabase a Pro y subir el cómputo** (Small o Medium) | El plan gratuito es una máquina compartida mínima, sin copias de seguridad de un punto en el tiempo y con un límite de 500 MB. Un SaaS con clientes que pagan no puede depender de ella. Al cambiar, subir `billing_settings.log_retention.database_limit_mb` | En parte: Pro desde el 2026-12-09 y producción en Micro desde el 2026-12-11. Small, decisión del dueño (US$5 más al mes). `database_limit_mb` = 8192 llega con la migración `20261210120000` («a producción») |
| 0.3 | **Alertas externas de disponibilidad**: un monitor que pida `/auth/v1/health` y la página cada minuto y avise por correo/WhatsApp | El incidente se supo porque alguien vio el spinner. Healthchecks.io ya vigila los crons, no la app | Pendiente |
| 0.4 | **Retroceso ante fallas en el navegador**: si el backend falla o tarda, el refresco espera cada vez más (1 → 2 → 4 → … min) en vez de seguir al mismo ritmo | Mientras la base se moría, cada pestaña seguía golpeándola cada 30 s | Pendiente |
| 0.5 | **Límite de ritmo por usuario en `chatwoot-proxy`**: p. ej. 60 llamadas/min por usuario, después `429` | Un error en el navegador de UNA persona no puede tumbar a todos los negocios | Pendiente |

### Prioridad 1: que la carga no dependa de cuántas pestañas haya (próximas semanas)

| # | Qué | Por qué |
|---|---|---|
| 1.1 | ✅ **El navegador lee de Supabase, no de Chatwoot** (2026-12-01). El dashboard lee `cw.conversations_current_v2` (todo al cargar, después solo lo que cambió por `updated_at`, todo cada 15 min) y Operación lee `cw.messages_v2`. `chatwoot-proxy` queda para acciones, para abrir una conversación y para bandejas, etiquetas y atributos una vez al cargar | Es el cambio de fondo: la carga pasa a crecer con los **mensajes** (un webhook por evento) y deja de crecer con las **pestañas** |
| 1.1 b | ✅ **Sin recarga desde Chatwoot de las conversaciones viejas** (2026-12-01) | Era la consulta que más pesaba en el incidente: un `GET /conversations/{id}` por cada conversación de antes de ayer |
| 1.1 c | ✅ **La copia no se reescribe sin cambios** (2026-12-01, migración `20261201170000`): el disparador `zz_skip_noop_update` descarta el `UPDATE` si solo cambiaría `updated_at` | El cron `reconcile-chatwoot-inventory` reescribía todas las filas de todos los negocios cada 5 min: cada fila era un evento de tiempo real, escritura en el WAL y una tupla muerta |
| 1.2 | **`chatwoot-proxy` resuelve sesión, negocio y token en una sola llamada y lo cachea** unos segundos por usuario dentro de la función | Hoy son ~5 consultas por llamada. Una RPC única más caché lo baja a ~0–1 |
| 1.3 | **Un entorno de pruebas** (rama de Supabase o un segundo proyecto) donde corren migraciones y pruebas de carga antes de producción | Hoy todo se despliega directo a producción, y los negocios de prueba viven ahí mismo |
| 1.4 | **Prueba de carga antes de cada versión grande** (k6 o Artillery): 100, 500 y 1.000 sesiones simuladas contra el entorno de pruebas, midiendo llamadas por sesión, latencia y CPU de la base | Hoy no hay forma de saber cuánto aguanta sin descubrirlo en producción |
| 1.5 | **Presupuesto por sesión como prueba**: igual que `dashboardRefreshBudget`, una prueba por cada refresco automático (Seguimiento, Campañas, Cobros, Admin) | Que nadie agregue un `refetchInterval` de 5 s sin que una prueba lo pare |
| 1.6 | **Una sola pestaña sondea por usuario**: las demás reciben los datos de esa (BroadcastChannel con elección de líder) | Con la sesión por pestaña, cada pestaña duplica el trabajo |
| 1.7 | **Corregir los cruces con cast**: `cv.chatwoot_conversation_id::text = la.conversation_id` (en `leads_to_attend` v3 y `lead_advisor_attend_conversations`, migraciones `20261201150000`/`20261201160000`) impide usar el índice. Hay que comparar en el tipo de la columna (`= la.conversation_id::bigint` cuando es numérico) | Con pocas asignaciones no se nota; con miles es un recorrido completo por fila |
| 1.8 | **Revisar las consultas más caras cada mes**: `pg_stat_statements` y los avisos de rendimiento de Supabase, con índices para lo que salga | Prevención barata |

### Prioridad 2: para 1.000+ negocios y equipos grandes

| # | Qué | Por qué |
|---|---|---|
| 2.1 | **Indicadores calculados en SQL**, no en el navegador sobre todas las conversaciones: vistas materializadas o tablas resumen que un cron actualiza | Hoy cada pestaña baja todas las conversaciones del negocio y calcula los KPI ella misma. Con negocios de 50.000 conversaciones no entra |
| 2.2 | **Tiempo real por Broadcast desde disparadores** en vez de `postgres_changes` | `postgres_changes` revisa la RLS de cada cambio para cada suscriptor; Supabase recomienda Broadcast para muchos usuarios |
| 2.3 | **Réplica de lectura** para reportes y exportaciones | Que un reporte grande no compita con la operación |
| 2.4 | **n8n en su propio servidor**, separado de los Chatwoot de prueba, y con más workers cuando lo pida la medición | Ya corre en modo cola (Primary + Worker + Redis), pero comparte servidor con cinco Chatwoot de prueba ([`CAPACIDAD_Y_RESILIENCIA_N8N.md`](./CAPACIDAD_Y_RESILIENCIA_N8N.md)) |
| 2.5 | **Objetivos de servicio escritos** (p. ej. 99,5 % mensual), página de estado y guía de guardia | Para medir y comunicar, no solo apagar incendios |

## 3. Reglas para todo código nuevo

1. **Nada se pregunta en bucle a un servicio externo desde el navegador.** Si hace falta que algo se actualice
   solo, se escucha un cambio (tiempo real filtrado por negocio) y se espacia; nunca un temporizador corto.
2. **Todo refresco automático pausa con la pestaña oculta y espera más cuando falla.**
3. **Toda suscripción en tiempo real lleva filtro por negocio** (`organization_id=eq.<id>`).
4. **Toda Edge Function que el navegador llame seguido tiene un límite de ritmo por usuario.**
5. **Un número de llamadas por sesión se trata como presupuesto** y lo vigila una prueba.

## 4. Qué resuelve Supabase Pro (y qué no)

Datos de la documentación oficial de Supabase, revisada el 2026-12-01: [Compute and Disk](https://supabase.com/docs/guides/platform/compute-and-disk)
y [Pricing](https://supabase.com/pricing). El pedido de compra original, por los respaldos, es
[`SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md`](../operations/SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md).

| Cómputo | Memoria | CPU | Conexiones directas | Conexiones por pooler | Precio aprox. |
|---|---|---|---|---|---|
| Nano (plan gratuito; producción hasta el 2026-12-11) | 0,5 GB | compartida | 60 | 200 | — |
| Micro (producción y pruebas desde el 2026-12-11) | 1 GB | compartida | 60 | 200 | USD 10/mes, **cubierto por el crédito de Pro** |
| Small | 2 GB | compartida | 90 | 400 | USD 15/mes |
| Medium | 4 GB | compartida | 120 | 600 | USD 60/mes |
| Large en adelante | 8 GB o más | dedicada | más | más | más |

Pro cuesta USD 25/mes e incluye USD 10/mes de crédito de cómputo (un Micro).

**Qué resuelve:**
- **Respaldos diarios administrados** (7 días), desde el paso a Pro del 2026-12-09.
- **Más memoria.** El incidente fue una base sin recursos (consultas internas de 12–14 s), no un error. Con 0,5 GB,
  Postgres, Realtime, Auth y PostgREST compiten por muy poco; Micro la duplica, Small la cuadruplica.
- **Más conexiones** a partir de Small (90 directas / 400 por pooler), que es lo que piden muchas sesiones y Edge
  Functions a la vez. El límite del pooler solo sube cambiando de cómputo.
- **Proyecto de producción:** no se pausa por inactividad, soporte por correo, más límites de uso (Realtime, Edge
  Functions, almacenamiento) y control de gasto.

**Qué no resuelve:** un diseño que crece con las pestañas. Con el código de antes del 2026-12-01, una base 8 veces más
grande solo habría tardado más en caer. Por eso primero se corrigió el diseño (1.1, 1.1 b, 1.1 c) y después va la
compra.

**Recomendación:** Pro con **Small** ahora: unos USD 30/mes (25 de Pro + 15 de Small − 10 de crédito de cómputo; verificar
en la factura del primer mes). Es lo que da margen de memoria y conexiones a un SaaS con clientes que pagan.
Medium cuando las pruebas de carga (1.4) lo pidan. El pedido de agosto dejaba Small «para cuando haya métricas
reales»; el incidente del 2026-12-01 es esa métrica.

## 5. Cómo se detecta a tiempo

- **Disponibilidad:** `GET /v1/projects/<ref>/health?services=db&services=auth&services=rest` (API de
  administración) y un monitor externo sobre `/auth/v1/health`.
- **Abuso o ciclo:** en los logs, `function_edge_logs` agrupado por `request.pathname` y
  `request.headers.cf_connecting_ip`. Cientos de llamadas desde pocas IPs indican un ciclo o un refresco agresivo.
- **Base:** `postgres_logs` con consultas internas de varios segundos (la de Realtime que lee el WAL) significa que
  la base se está quedando sin recursos.
