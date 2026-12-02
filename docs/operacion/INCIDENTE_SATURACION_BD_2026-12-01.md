# Incidente 2026-12-01: la base del plan gratuito se saturó y la app dejó de cargar para todos

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01, ~17:15–17:40 (hora de Ecuador, UTC−5) |
| Impacto | La app se quedaba en el spinner de inicio (`ProtectedRoute`) para todos los negocios: Auth, REST y base de datos sin responder |
| Causa | El dashboard de cada pestaña abierta llamaba a `chatwoot-proxy` demasiado seguido; una sola computadora llegó a 90 llamadas por minuto |
| Recuperación | Reiniciar el proyecto de Supabase (desde el panel, por el dueño) |
| Arreglo | Presupuesto de llamadas en `src/context/DashboardDataContext.tsx`, vigilado por `tests/features/dashboardRefreshBudget.test.mjs` |

## Qué se vio

- La app abría y se quedaba en el spinner de `ProtectedRoute` (`AuthContext.loading` nunca terminaba), sin errores en consola.
- `GET /auth/v1/health` y cualquier `GET /rest/v1/...` no respondían en 20 s. La API de administración marcaba `db`, `auth` y `rest` como `UNHEALTHY` (solo el pooler respondía) aunque el proyecto figuraba `ACTIVE_HEALTHY`.
- En `postgres_logs`, consultas internas de 12–14 s (la de Realtime que lee el WAL y la de `pg_stat_statements`) y conexiones cortadas: la base estaba sin recursos, no caída por un error.

## Por qué

Los logs (`function_edge_logs`, `edge_logs`) mostraron el patrón:

- **`chatwoot-proxy` recibió ~2.700 POST en 45 min**, casi todos desde **una sola IP** (la del equipo de Simplia), entre 40 y 90 por minuto desde las 15:20, subiendo después de las 16:30. Otra IP, de uso normal, hacía ~1,4 por minuto.
- Cada llamada al proxy consulta la base unas cinco veces antes de llegar a Chatwoot (`/auth/v1/user`, `user_profiles`, `organization_chatwoot_accounts`, `organization_has_operational_access`, `get_organization_secret`), y esas cinco rutas encabezaban `edge_logs` con ~1.700 cada una.

El origen era el refresco automático de `DashboardDataContext`, **que corre en cada pestaña abierta por su cuenta**:

| Qué | Antes | Llamadas a `chatwoot-proxy` |
|---|---|---|
| Detalle de conversaciones viejas (fuera de la ventana en vivo) | Hasta **250** conversaciones **cada 2 min** | Una por conversación: hasta ~125/min por pestaña |
| Ventana en vivo | Cada 30 s, **también con la pestaña oculta** | Una por página |
| Tiempo real | Refresco **0,3 s** después de **cualquier** cambio en `cw.conversations_current_v2`/`conversation_label_events_v2`, **de cualquier negocio** (la suscripción no filtraba), y cada cambio reiniciaba el temporizador | Un refresco completo por ráfaga de webhooks |

Ese día se trabajó con varias pestañas abiertas, con «Entrar como administrador» y con recargas seguidas (despliegues de las fases A y B). Nada de eso es raro; el límite estaba en el código. El refresco no había cambiado desde 2026-09-24 (`4e4165a`): los despliegues de ese día no lo tocaron.

**La consulta exacta** que más pesaba: `refreshHybridData` → `hybridConversationRepository.refreshConversationDetailsById` →
`chatwootService.getConversationDetails(id)`, es decir, un `GET /conversations/{id}` a Chatwoot por `chatwoot-proxy`
**por cada conversación vieja** (las que ya no están en la ventana en vivo, que va de ayer a las 00:00 hasta ahora).
Está desde la primera versión del proyecto (mayo de 2026) y contradice la regla de diseño: **lo de antes de ayer se
lee de Supabase, no de Chatwoot**. Esas conversaciones ya están en `cw.conversations_current_v2`, que mantienen
`chatwoot-label-webhook` (con cada evento) y el cron `reconcile-chatwoot-inventory`.

**Lo que lo agravaba:** el cron `reconcile-chatwoot-inventory` (cada 5 min, `2-59/5`) **reescribe todas las filas de
todos los negocios aunque no haya cambios**. Comprobado el 2026-12-01: Test 3 y Prodeseg Test no tenían actividad en
Chatwoot desde el 25 y 26 de noviembre, y sus 79 y 86 filas se reescribieron en el mismo minuto. Cada fila reescrita
es un evento de tiempo real, y como la suscripción no filtraba por negocio, cada 5 minutos todas las pestañas abiertas
de todos los negocios se refrescaban, incluida la ventana en vivo de Chatwoot.

## Arreglo (2026-12-01)

En `src/context/DashboardDataContext.tsx`:

1. **Detalle de conversaciones viejas:** 50 por tanda (antes 250), cada 15 min (antes 2). Lo que muestra sale igual de la copia en Supabase, que mantienen los webhooks y `chatwoot-sync`.
2. **Pestaña oculta:** no refresca. Al volver a ella hace un solo refresco si quedó algo pendiente o si ya pasó el intervalo.
3. **Tiempo real:** solo escucha los cambios **de su negocio** (`filter: organization_id=eq.<id>`). Un cambio programa **un** refresco a 5 s como mínimo, y los cambios que llegan mientras tanto se suman a ese mismo en vez de posponerlo.
4. **Mínimo de 15 s entre refrescos de fondo**, sumando el intervalo de 30 s y el tiempo real.

`tests/features/dashboardRefreshBudget.test.mjs` falla si alguno de esos valores vuelve a bajar o si desaparece el control de pestaña oculta o el filtro por negocio. Se comprobó que falla con el código anterior (0/3) y pasa con el arreglo (3/3).

### Segunda etapa, el mismo día: el dashboard deja de preguntarle a Chatwoot

El primer arreglo frenaba el ritmo; este quita la causa:

1. **Todas las conversaciones salen de la base.** `refreshHybridData` lee `cw.conversations_current_v2` y nada más: ni
   la ventana en vivo ni el detalle de las conversaciones viejas se piden a Chatwoot. Al cargar se lee todo; en
   segundo plano, **solo lo que cambió** desde el último `updated_at` visto (con 60 s de margen); cada 15 min, todo otra
   vez para enterarse de lo borrado. Un refresco sin cambios no vuelve a pintar ni a guardar nada.
2. **El tráfico de mensajes de Operación sale de `cw.messages_v2`**, que el webhook llena con cada mensaje. Antes, la
   parte de hoy se pedía a Chatwoot con una llamada por conversación en cada refresco.
3. **La copia ya no se reescribe sin cambios.** Migración `20261201170000`: un disparador `zz_skip_noop_update` en
   `cw.conversations_current_v2` y `cw.contacts_current_v2` descarta el `UPDATE` cuando la fila solo cambiaría su
   `updated_at`. Sin escritura no hay evento de tiempo real, ni WAL, ni tupla muerta. Más el índice
   `(organization_id, updated_at)` para el incremental.

Chatwoot queda para lo que no está en la base:
- las acciones (responder, cambiar etiqueta, el checkbox `agente`);
- los mensajes de una conversación al abrirla (`cw.messages_v2` primero);
- las bandejas, las etiquetas y los atributos, una vez al cargar.

Resultado: la carga de una pestaña abierta pasa de decenas de llamadas por minuto a `chatwoot-proxy` (~5 consultas a
la base cada una) a **una consulta chica a la base cada 30 s, que casi siempre vuelve vacía**.

## Lo que no se hizo, y por qué

- **Reiniciar el proyecto desde la sesión del agente:** el sistema de permisos lo bloqueó como acción destructiva; lo hizo el dueño desde el panel. Ruta: Supabase → proyecto → Settings → General → **Restart project**.
- **Cachear la autenticación dentro de `chatwoot-proxy`:** bajaría las ~5 consultas por llamada. Queda como mejora posible; con el presupuesto nuevo el volumen vuelve a unas pocas llamadas por minuto por pestaña visible.

## Si vuelve a pasar

1. `GET https://api.supabase.com/v1/projects/imfgvtcqisknzuyzhsur/health?services=db&services=auth&services=rest` (token de administración).
2. En los logs, `function_edge_logs` agrupado por `request.pathname` y `request.headers.cf_connecting_ip` de la última hora: una función con cientos de llamadas desde pocas IPs es un ciclo o un refresco demasiado agresivo en el navegador.
3. Pedir que se cierren las pestañas de SimpliaLeads de más y reiniciar el proyecto.
