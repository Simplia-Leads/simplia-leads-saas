# Decisión técnica: observabilidad del frontend y backend (Grafana / OpenTelemetry)

**Fecha:** 2026-08-28
**Pregunta que responde:** "Necesito observabilidad del módulo front y del módulo back con Grafana. Investiga la mejor opción, precios, y qué ayuda a qué."

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión. Recomendación: Grafana Cloud (plan gratuito permanente) como destino único; frontend con trazas reales hoy vía Cloudflare Workers → OTLP directo; backend con logging estructurado ya existente hasta que Supabase confirme soporte nativo de OpenTelemetry en Edge Functions (hoy no está listo para producción). |
| 1.1 | 2026-08-31 | **Opción A (Cloudflare-nativo) ejecutada, sin costo**: `wrangler.jsonc` habilita `observability.enabled: true` (Workers Logs) y se desplegó a producción (`simplia-leads-saas`, Version ID `78d35df4-cc7f-4cf0-83f5-8a955b10a266`). Esto es solo logs de request HTTP a nivel de Worker (rutas, status, latencia) — no captura errores de React en el navegador ni sustituye la Opción B (Grafana Cloud), que sigue pendiente de decisión del usuario por requerir una cuenta externa nueva. Útil como primer nivel de observabilidad y para investigar el 5xx intermitente de `docs/qa/WAR_ROOM_CASOS_DE_PRUEBA.md` §4. |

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

## 6. Próximos pasos concretos (no implementados en este corte — es la fase de decisión, no de ejecución)

1. Crear la cuenta de Grafana Cloud (plan gratuito) para la organización de Simplia.
2. Configurar el destino OTLP en el dashboard de Cloudflare apuntando al Worker de producción (`simplia-leads-saas`).
3. Definir 3-5 dashboards iniciales en Grafana (errores de frontend, Core Web Vitals, latencia por página) — sin necesidad de tocar el backend todavía.
4. Backend: activar consultas periódicas a los logs de Supabase (ya posible hoy sin nada nuevo) como paso intermedio, y dejar la instrumentación OTel real del backend en el backlog hasta que Supabase confirme soporte.

## 7. Fuentes

- [Cloudflare Workers Logs pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Grafana Cloud pricing](https://grafana.com/pricing/)
- [Cloudflare Workers Observability](https://developers.cloudflare.com/workers/observability/)
- [otel-cf-workers](https://github.com/evanderkoogh/otel-cf-workers)
- [Supabase Edge Functions OTLP — Datadog experimental integration](https://medium.com/@ssilva_kelvin/overview-56824ab49940)
- [Supabase Discussions — OpenTelemetry en edge-runtime 1.68+ (sin respuesta oficial)](https://github.com/orgs/supabase/discussions/34996)
