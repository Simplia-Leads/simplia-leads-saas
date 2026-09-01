# Decisión técnica: observabilidad del frontend y backend (Grafana / OpenTelemetry)

**Fecha:** 2026-08-28
**Pregunta que responde:** "Necesito observabilidad del módulo front y del módulo back con Grafana. Investiga la mejor opción, precios, y qué ayuda a qué."

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión. Recomendación: Grafana Cloud (plan gratuito permanente) como destino único; frontend con trazas reales hoy vía Cloudflare Workers → OTLP directo; backend con logging estructurado ya existente hasta que Supabase confirme soporte nativo de OpenTelemetry en Edge Functions (hoy no está listo para producción). |
| 1.1 | 2026-08-31 | **Opción A (Cloudflare-nativo) ejecutada, sin costo**: `wrangler.jsonc` habilita `observability.enabled: true` (Workers Logs) y se desplegó a producción (`simplia-leads-saas`, Version ID `78d35df4-cc7f-4cf0-83f5-8a955b10a266`). Esto es solo logs de request HTTP a nivel de Worker (rutas, status, latencia) — no captura errores de React en el navegador ni sustituye la Opción B (Grafana Cloud), que sigue pendiente de decisión del usuario por requerir una cuenta externa nueva. Útil como primer nivel de observabilidad y para investigar el 5xx intermitente de `docs/qa/WAR_ROOM_CASOS_DE_PRUEBA.md` §4. |
| 1.2 | 2026-08-31 | **Opción B (Grafana Cloud) EJECUTADA**: cuenta creada (`jollyreed1761.grafana.net`, instance ID `1813672`, región `prod-us-east-3`), destinos OTLP creados y Worker desplegado exportando trazas y logs (Version ID `dfa3e09b-4c19-4b28-945c-1b141860ce6b`). Ver §9 — incluye el shape real de la API de destinos, que no está documentado públicamente. |
| 1.3 | 2026-08-31 | **Hallazgo negativo (§10)**: un Worker de solo-assets no genera trazas — verificado contra Grafana que solo llegó el mensaje pre-flight, cero tráfico real. **Grafana Faro instalado en el frontend** (§12) como la vía real de observabilidad del navegador — código listo, gateado por `VITE_GRAFANA_FARO_URL`, falta que el usuario cree la app "Frontend Observability" en Grafana Cloud y pase el Collector URL. |
| 1.4 | 2026-08-31 | **Faro VERIFICADO en producción**: app "simplialeads-frontend" creada en Grafana Cloud, Collector URL recibida, build reconstruido con la variable horneada y redesplegado (Version ID `1d0884ff-3160-40cc-b8ac-2e7e8a10189e`). Confirmado con un navegador real (Chrome DevTools MCP, no `curl` — Faro corre en JS del cliente): `POST .../collect/... → 202`, y del lado de Grafana `service_name="simplialeads-frontend"` con 4 eventos reales (`faro.performance.navigation`, `session_start`, 2× `web-vitals`). Con esto se completa la Opción B al 100% — el frontend ya tiene observabilidad real de usuario. |
| 1.5 | 2026-09-01 | Manual de uso del día a día (no de configuración): **`docs/observabilidad/MANUAL_GRAFANA_SIMPLIALEADS_v1.0.md`** — para qué sirve Grafana, dónde entrar (con captura real de la pantalla de login), qué muestra cada pantalla y qué NO cubre. Este documento sigue siendo la referencia técnica de *cómo se construyó*; el manual es la referencia de *cómo se usa*. |

## 1. Resumen ejecutivo

**Recomendación: Grafana Cloud, plan gratuito (Free forever, no es prueba).** Cubre 10,000 series de métricas, 50 GB de logs, 50 GB de trazas, 14 días de retención y 3 usuarios — sin costo, indefinidamente, en la escala actual de SimpliaLeads.

**Hallazgo clave que cambia el plan original**: en la Fase 1 de este roadmap se había asumido que hacía falta levantar un OpenTelemetry Collector en un servidor nuevo (Railway/Fly.io) porque Cloudflare Workers no puede correr un proceso persistente. **Eso no es necesario** — Cloudflare Workers puede exportar trazas OTLP **directamente** a Grafana Cloud (u otros destinos OTLP) sin ningún collector intermedio, ya sea por configuración en el dashboard de Cloudflare o por código con la librería `otel-cf-workers`. Esto simplifica el plan y elimina un costo/servicio nuevo que se pensaba necesario.

**El backend es la parte que NO está lista todavía**: se verificó directamente en la fuente oficial (hilo de GitHub Discussions de Supabase) que el soporte de OpenTelemetry nativo en Supabase Edge Functions (runtime Deno) **no está confirmado como listo para producción** — el hilo donde la comunidad pregunta por esto sigue "sin responder" por parte de Supabase. La única vía que sí funciona hoy es una integración manual (construir el payload OTLP/HTTP a mano y enviarlo por `fetch()`), documentada como "experimental" incluso por quien la probó.

## 2. Las 3 opciones investigadas

| Opción | Costo | Esfuerzo | Veredicto |
|---|---|---|---|
| **A. Cloudflare-nativo** (Workers Logs + Analytics Engine, sin Grafana) | Incluido en el plan actual (gratis: ~6M eventos/mes, 3 días de retención) | Mínimo — ya está disponible, solo hay que activarlo | Bueno para "algo urgente ya", insuficiente para correlacionar frontend↔backend↔Postgres en una sola traza |
| **B. Grafana Cloud + OpenTelemetry** (recomendada) | **$0/mes** en el plan gratuito, a la escala actual | Medio — frontend ya soportado hoy; backend limitado (§4) | La opción que de verdad da observabilidad real (trazas correlacionadas, dashboards, alertas) sin gasto nuevo |
| **C. Self-hosted** (Grafana + Prometheus + Tempo en un servidor propio) | Cómputo 24/7 propio — dejaría de ser serverless | Alto — hay que operar, actualizar y asegurar la infraestructura | No se justifica: es exactamente el tipo de complejidad operativa que `docs/architecture/Decision_Tecnica_Docker_Microservicios_2026-08-28.md` ya recomendó evitar a esta escala |

## 3. Frontend (Cloudflare Worker) — listo para implementar hoy

Cloudflare Workers puede exportar trazas OTLP de dos formas, sin ningún servidor intermedio:

1. **Sin código**: configurar el destino OTLP directamente en el dashboard de Cloudflare (nombre + URL del endpoint de Grafana Cloud + headers con la API key) — Cloudflare envía las trazas automáticamente.
2. **Con código**: la librería `otel-cf-workers` (o el exportador oficial `@opentelemetry/exporter-trace-otlp-http`) para instrumentación fina — útil si se quiere marcar spans personalizados (ej. "tiempo de carga del Dashboard", "latencia de una acción de Seguimiento").

Fuentes: [Cloudflare Workers Observability docs](https://developers.cloudflare.com/workers/observability/), [otel-cf-workers (GitHub)](https://github.com/evanderkoogh/otel-cf-workers), [Grafana Cloud + Cloudflare Workers (SigNoz guide)](https://signoz.io/docs/instrumentation/opentelemetry-cloudflare/).

## 4. Backend (Supabase Edge Functions) — no está listo para instrumentación nativa

Verificado directamente en la fuente:

- El hilo oficial *"Open Telemetry support in edge-runtime 1.68+"* (`github.com/orgs/supabase/discussions/34996`) sigue **sin respuesta oficial de Supabase**, marcado como cerrado sin resolución.
- El SDK estándar de `@opentelemetry` (los paquetes npm que sí funcionan en Node/Deno normal) **falla al inicializarse correctamente dentro del runtime de Supabase Edge Functions** — hay reportes de que agota la cuota de CPU (~2 segundos) solo en el arranque, antes de procesar ninguna request real.
- La única vía que alguien reporta como funcional es construir el JSON del protocolo OTLP a mano y enviarlo por `fetch()` a un colector — evitando el SDK por completo. Documentado explícitamente como "no es todavía una configuración oficialmente soportada".

**Recomendación para el backend, hasta que esto cambie**: no forzar una instrumentación OTel que hoy es frágil. Usar lo que ya existe y ya funciona:
- **Logs de Supabase** (Dashboard → Logs, y la consulta programática ya usada en esta misma sesión vía `query_logs`) — cubre errores y latencia por función sin ningún trabajo nuevo.
- Si se necesita más adelante una señal más rica sin esperar a Supabase, la opción intermedia real es enviar logs estructurados (no trazas OTel completas) directamente a la API de Loki de Grafana Cloud por HTTP desde cada Edge Function — mucho más simple que el protocolo de trazas, y sí es viable hoy.
- Revisar el hilo de GitHub cada cierto tiempo — es un roadmap confirmado de Deno/Supabase, no algo descartado, solo no tiene fecha.

## 5. Qué mediría cada lado (para que quede claro qué resuelve qué)

| Necesidad | Dónde se resuelve |
|---|---|
| "¿Por qué el Dashboard tarda en cargar para un cliente?" | Frontend — trazas de Cloudflare Workers |
| "¿Qué Edge Function está fallando y con qué frecuencia?" | Backend — logs de Supabase (ya disponibles) |
| "¿Cuánto tarda una acción de principio a fin (click → Edge Function → Postgres)?" | Correlación frontend+backend — **esto es lo que hoy no se puede hacer completo**, porque el lado backend no tiene trazas OTel reales todavía. Con logs + trazas del frontend se cubre gran parte, pero no una traza única de extremo a extremo. |

## 6. Próximos pasos concretos

> **Actualización 2026-08-31**: los pasos 1 y 2 ya se ejecutaron — ver §8 y §9. El resto sigue pendiente.

1. ~~Crear la cuenta de Grafana Cloud (plan gratuito) para la organización de Simplia.~~ **Hecho** (§8).
2. ~~Configurar el destino OTLP en el dashboard de Cloudflare apuntando al Worker de producción (`simplia-leads-saas`).~~ **Hecho, pero por API, no por el dashboard** (§9).
3. Definir 3-5 dashboards iniciales en Grafana (errores de frontend, Core Web Vitals, latencia por página) — sin necesidad de tocar el backend todavía.
4. Backend: activar consultas periódicas a los logs de Supabase (ya posible hoy sin nada nuevo) como paso intermedio, y dejar la instrumentación OTel real del backend en el backlog hasta que Supabase confirme soporte.

## 7. Fuentes

- [Cloudflare Workers Logs pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Grafana Cloud pricing](https://grafana.com/pricing/)
- [Cloudflare Workers Observability](https://developers.cloudflare.com/workers/observability/)
- [otel-cf-workers](https://github.com/evanderkoogh/otel-cf-workers)
- [Supabase Edge Functions OTLP — Datadog experimental integration](https://medium.com/@ssilva_kelvin/overview-56824ab49940)
- [Supabase Discussions — OpenTelemetry en edge-runtime 1.68+ (sin respuesta oficial)](https://github.com/orgs/supabase/discussions/34996)

## 8. Ejecución de la Opción B (2026-08-31)

Cuenta Grafana Cloud creada en el plan gratuito: stack `jollyreed1761.grafana.net`, instance ID `1813672`, región `prod-us-east-3`. Endpoint OTLP base: `https://otlp-gateway-prod-us-east-3.grafana.net/otlp`.

Estado desplegado y verificado del lado de Cloudflare:

| Señal | Destino | Dataset | Endpoint |
|---|---|---|---|
| Trazas | `grafana-traces` | `opentelemetry-traces` | `.../otlp/v1/traces` |
| Logs | `grafana-logs` | `opentelemetry-logs` | `.../otlp/v1/logs` |

Config resultante en el Worker (`GET /workers/scripts/simplia-leads-saas/settings`), confirmada tras el deploy:

```json
"observability": {
  "enabled": true,
  "logs":   { "enabled": true, "destinations": ["grafana-logs"],   "persist": true },
  "traces": { "enabled": true, "destinations": ["grafana-traces"], "persist": true }
}
```

`persist: true` se dejó a propósito: mantiene además los Workers Logs del dashboard de Cloudflare (Opción A, §1.1) en vez de reemplazarlos. Con `persist: false` la data solo iría a Grafana y se perdería la consulta rápida desde el dashboard de Cloudflare.

## 9. El shape real de la API de destinos (no está en los docs públicos)

**Los destinos OTLP SÍ se pueden crear por API** — no hace falta el dashboard, contrario a lo que sugiere la documentación oficial (que solo describe el flujo de UI). Esto importa porque hace el setup reproducible y scriptable.

**Ruta correcta**: `POST /accounts/{account_id}/workers/observability/destinations`

Dos trampas que costaron varios intentos:

1. **La ruta NO lleva `telemetry/` en medio.** `workers/observability/telemetry/destinations` devuelve un `404 Not Found` en texto plano — y ese detalle es la pista: la API de Cloudflare responde `{"code":7000,"message":"No route for that URI"}` en JSON cuando la ruta realmente no existe, así que un 404 en texto plano significa que el prefijo sí está ruteado y solo falta acertar la hoja.
2. **Cloudflare implementa esto SOBRE Logpush**, así que el `configuration.type` es literalmente `"logpush"` — NO `"opentelemetry-traces"`. La señal OTel va en `configuration.logpushDataset`, y el endpoint es `configuration.url` (no `endpoint`).

Payload que funciona (HTTP 201):

```json
{
  "name": "grafana-traces",
  "enabled": true,
  "configuration": {
    "type": "logpush",
    "logpushDataset": "opentelemetry-traces",
    "url": "https://otlp-gateway-prod-us-east-3.grafana.net/otlp/v1/traces",
    "headers": { "Authorization": "Basic <base64(instanceID:token)>" }
  }
}
```

`logpushDataset` acepta `opentelemetry-traces`, `opentelemetry-logs` y `opentelemetry-metrics` — nótese que **`metrics` aparece en el enum de la API** aunque la documentación pública diga que exportar métricas "no está disponible todavía"; no se probó.

Cloudflare responde serializando los headers dentro de `destination_conf` como query params (`?header_Authorization=...`), que es la convención de Logpush — es normal, no es un error de configuración.

**Cómo descubrir el shape sin documentación**: la API valida con Zod y devuelve el error completo, incluyendo los valores válidos de cada enum y los campos faltantes. Mandar un payload deliberadamente incompleto y leer el `ZodError` es la vía más rápida para derivar el contrato exacto.

**Verificación**: el campo `scripts: []` que devuelve el listado de destinos **no se rellena** al ligar un Worker — sigue vacío aunque la ligadura sea correcta. No sirve para verificar. La fuente de verdad es `GET /accounts/{id}/workers/scripts/{name}/settings` → `observability.traces.destinations`.

**Token usado**: el token de Grafana es un Access Policy token con scopes de escritura (`metrics:write`, `logs:write`, `traces:write`, `profiles:write`) más `fleet-management:read` y `stacks:read`. No tiene `logs:read` ni `traces:read`, así que **no permite consultar los datos ya ingeridos por API** — la verificación de que la data llega se hace desde la UI de Grafana (Explore → Tempo para trazas, Loki para logs).

## 10. Hallazgo negativo: un Worker de solo-assets NO genera trazas (2026-08-31)

Tras dejar la exportación OTLP funcionando (§8, §9) se verificó por API contra Grafana qué llegó realmente. Resultado, tras enviar 14+ requests reales al Worker de producción:

| Backend | Contenido |
|---|---|
| Tempo (`/tempo/api/search`) | **1 traza**: `Hello from Cloudflare 👋 (grafana-traces)` |
| Loki (`/loki/api/v1/query_range`) | **1 línea**: la equivalente, con `pre_flight_check="true"`, `scope_name="pre-flight-check"` |
| Tráfico real de usuarios | **0 trazas, 0 líneas** |

Lo único que llegó fue el **mensaje de prueba (pre-flight) que Cloudflare envía al crear el destino**. Eso prueba que la autenticación, el endpoint y el formato son correctos — y a la vez prueba que **no se está trazando ninguna request real**.

**Causa**: `simplia-leads-saas` es un Worker de **solo assets** (`assets.directory: ./dist`, sin `main`, sin `fetch` handler). Las peticiones de archivos estáticos las resuelve la capa de assets del edge de Cloudflare **sin invocar código de Worker**, así que no existe una invocación que instrumentar. La documentación de Cloudflare no aborda este caso — se confirmó empíricamente.

**Consecuencia**: la exportación OTLP queda correctamente montada pero **permanecerá vacía** mientras el Worker siga siendo solo-assets. No es un error de configuración y no hay que "arreglarlo" volviendo a tocar los destinos.

**Qué SÍ resolvería la observabilidad del frontend**: instrumentación **en el navegador** con [Grafana Faro](https://grafana.com/oss/faro/) (incluido en el plan gratuito de Grafana Cloud). Es además lo que de verdad importa para un SPA de React y lo que ni Workers Logs ni las trazas del Worker pueden capturar (ya anotado en §1.1): errores de React en el cliente, Core Web Vitals, tiempos de carga por ruta y sesiones de usuario. Un Worker de solo-assets nunca va a ver nada de eso, porque todo ocurre después de servir el HTML.

**Alternativa descartada**: agregar un `fetch` handler mínimo al Worker solo para que genere trazas. Añade una ruta de código a un despliegue hoy trivial y a cambio solo da métricas de CDN (status, latencia de servir un archivo), que Workers Logs ya cubre. No se justifica.

## 11. Estado real de cada señal (2026-08-31)

| Señal | Estado | Dónde se ve |
|---|---|---|
| Logs de request del Worker | Funcionando | Dashboard de Cloudflare (Workers Logs) |
| Exportación OTLP → Grafana | Montada y autenticada, **sin datos reales** (§10) | Grafana → Explore → Tempo / Loki |
| Errores de React en el navegador | **Funcionando, verificado con tráfico real** (§12) | Grafana → Frontend Observability / Explore → Loki (`service_name="simplialeads-frontend"`) |
| Backend (Edge Functions) | **No cubierto** por OTel — ver §4 | Logs de Supabase |

## 12. Grafana Faro (browser SDK) — instalado y VERIFICADO en producción (2026-08-31)

Cierra el gap de §10: `@grafana/faro-web-sdk` + `@grafana/faro-web-tracing` (v2.11.0) instalados. `src/lib/faro.ts` inicializa con `getWebInstrumentations()` (errores no capturados, Core Web Vitals, sesión, navegación) + `TracingInstrumentation` (spans de `fetch`/XHR hacia Supabase); se llama desde `src/main.tsx` antes de renderizar, para capturar hasta errores del arranque.

**Gateado por `VITE_GRAFANA_FARO_URL`** (mismo patrón que `VITE_TURNSTILE_SITE_KEY`): sin esa variable, `initializeFaro()` retorna de inmediato. **Verificado que el gating realmente elimina el código, no solo lo desactiva**: con la variable vacía, Vite reemplaza `import.meta.env.VITE_GRAFANA_FARO_URL` por `undefined` en build time, el `if (!url) return;` se vuelve código muerto constante y esbuild elimina el SDK completo del bundle por tree-shaking (`grep` en `dist/` da 0 coincidencias de `faro`). Con la variable puesta, `getWebInstrumentations`/`TracingInstrumentation` sí aparecen — confirmado comparando ambos builds.

**Pendiente ejecutado**: la app "Frontend Observability" en Grafana Cloud se creó por UI (no había API disponible con el token actual — un Access Policy token no tiene alcance sobre `/api/*` de la instancia de Grafana, eso requiere un Service Account token separado). Nombre `simplialeads-frontend`, origen permitido `https://simplia-leads-saas.gerencia-49f.workers.dev`. Collector URL obtenida y usada para reconstruir: `VITE_GRAFANA_FARO_URL="https://faro-collector-prod-us-east-3.grafana.net/collect/<clave>" npm run build && wrangler deploy` — **la variable se hornea en build time, no es una env var de runtime del Worker**, no bastaba con configurarla en el dashboard de Cloudflare. Desplegado como Version ID `1d0884ff-3160-40cc-b8ac-2e7e8a10189e`.

**Verificado con un navegador real** (Chrome DevTools MCP — deliberadamente no `curl`, porque Faro es JS que corre en el cliente y `curl` nunca lo ejecutaría): al cargar `https://simplia-leads-saas.gerencia-49f.workers.dev/` se disparó `POST .../collect/<clave> → 202` hacia el colector, sin errores en consola. Confirmado del lado de Grafana consultando Loki directamente: `label/service_name/values` devuelve `simplialeads-frontend` (ya no solo `cloudflare-workers-observability`, el pre-flight de §10), con 4 eventos reales — `faro.performance.navigation`, `session_start`, y 2 mediciones `web-vitals`. Tempo (trazas) seguía vacío en el momento de la verificación porque `TracingInstrumentation` solo genera spans en llamadas `fetch`/XHR reales, y la carga probada fue solo la página estática de login — llegará con uso real de la app (login, acciones del dashboard).
