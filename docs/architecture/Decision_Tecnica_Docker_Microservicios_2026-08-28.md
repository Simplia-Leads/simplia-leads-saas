# Decisión técnica: ¿conviene dockerizar SimpliaLeads a microservicios?

**Fecha:** 2026-08-28
**Autor:** Análisis técnico solicitado por gerencia
**Pregunta que responde:** "¿Qué pasa si algo se cae, se cae toda la página? Necesito que sea más escalable — investiga qué es mejor que lo que tenemos hoy."

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión. Recomendación: **no migrar a microservicios ahora**; hay un punto único de falla real (n8n), y no es el que la pregunta original asumía. |
| 1.1 | 2026-08-31 | Corrección importante tras inspeccionar el proyecto real de Railway (`N8N Padre`, `08751966-2a81-4740-8076-b8f7cfef609e`) vía su API: el modo cola de n8n **ya está desplegado** (Primary + Worker + Redis + Postgres dedicado) — la Fase §4/§6 original asumía que faltaba todo el stack. Lo único que falta es **el número de réplicas** (hoy 1 en los 4 servicios). Ver §8. |
| 1.2 | 2026-09-01 | Corrige la frase de §4 que decía "el despliegue single-instance de Railway no soporta modo cola por diseño" — es incorrecta, el modo cola ya corre en producción (ver §8, confirmado por variables de entorno, no solo por la topología de servicios). Además: **`Primary` no puede tener 2 réplicas activas simultáneas** — multi-main es una función Enterprise de n8n, no disponible en este plan, así que el punto 2 de §8.3 solo aplica en la práctica a `Worker`. Análisis de capacidad completo (cuánto aguanta, costo real medido, comparación de dejar n8n o no) en `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md`. |

## 1. Resumen ejecutivo

**No se recomienda dockerizar SimpliaLeads a microservicios en este momento.** La preocupación de fondo ("si algo se cae, se cae toda la página") es legítima, pero al investigarla se encontró que:

1. **La parte que más preocupa (el frontend en Cloudflare Workers) es la que menos riesgo real tiene.** Es la arquitectura más resiliente de todo el sistema hoy.
2. **Sí existe un punto único de falla real y concreto: n8n**, el motor que corre el bot conversacional (las 4 automatizaciones: citas, reuniones, campañas, errores técnicos). Corre como **una sola instancia en Railway**, sin failover. Si esa instancia cae, el bot deja de responder a leads reales en las 5 empresas de prueba (y a cualquier cliente real futuro).
3. **La corrección del punto (2) no requiere dockerizar nada del SaaS.** n8n ya tiene una solución empaquetada para esto (modo cola + Postgres HA + Redis), documentada más abajo, con un costo mensual conocido.
4. **La guía de la industria en 2026 es explícita**: para el tamaño actual de SimpliaLeads (5 negocios de prueba, sin tráfico real todavía), migrar a microservicios sería sobre-ingeniería — el punto de quiebre donde microservicios empieza a pagarse es del orden de 1M+ requests/día o equipos de 50+ desarrolladores. Hay un caso documentado de 2026 de una startup que **revirtió** de microservicios a monolito y bajó su costo de AWS 87% mejorando la latencia 13x.

**Lo que sí se recomienda** (barato, dirigido, resuelve el riesgo real): ver §6.

## 2. Qué es realmente la arquitectura hoy

| Componente | Dónde corre | Naturaleza |
|---|---|---|
| Frontend (SPA React) | Cloudflare Worker, modo solo-assets | Serverless, distribuido globalmente por Cloudflare, sin servidor que "se caiga" |
| Backend de datos + lógica de negocio | Supabase (Postgres + Edge Functions Deno) | Gestionado, un solo proyecto/región (`us-east-2`) |
| Worker de scraping de onboarding | Python, contenedor Docker en **Google Cloud Run** | Ya serverless/contenedorizado, escala solo, sin cambios necesarios |
| Motor del bot conversacional (n8n) | **Railway, instancia única** | **Sin contenedores, sin failover — el único componente realmente monolítico y sin redundancia de todo el sistema** |
| Chatwoot (CRM conversacional) | Cloud o autohospedado por negocio (Railway en algunos casos) | Por negocio, no es un servicio compartido de Simplia |

No hay "un backend monolítico" que dockerizar — el backend ya está fragmentado en servicios gestionados independientes (Supabase, Cloud Run, Railway). La pregunta real no es "monolito vs. microservicios", es **"¿cuál de estas piezas ya independientes necesita redundancia, y cuál no?"**

## 3. La pieza que más preocupa (Cloudflare) es la que menos riesgo tiene

Cloudflare Workers en modo assets no ejecuta código de servidor por request — sirve archivos estáticos desde el edge global de Cloudflare (cientos de ubicaciones). No hay "un servidor" que caerse: no existe el escenario "el Worker se cayó y toda la app quedó abajo" de la forma en que sí existe para un servidor Node/Express tradicional en una sola VM.

**Evidencia verificada (agosto 2026):** hubo un cluster real de 13 incidentes de Cloudflare entre el 7 y el 14 de agosto de 2026 — pero afectaron **R2 (almacenamiento de objetos), Workers KV, Durable Objects, Magic Transit y seguridad de correo**, no el servicio base de Workers sirviendo assets estáticos. La única pieza de SimpliaLeads que sí depende de R2 es el respaldo externo nocturno (`workers/offsite-backup-ingest`), no la app misma.

**Límite real de Cloudflare**: el SLA formal de 99.99% solo aplica a planes Enterprise — en el plan actual (gratuito/Workers estándar) no hay SLA contractual, aunque el uptime medido real es consistentemente alto. Esto es un riesgo de **soporte/compensación económica en caso de falla**, no un riesgo de arquitectura — dockerizar el frontend no cambia esto en absoluto (el problema sería el mismo con cualquier proveedor sin plan Enterprise).

## 4. El punto único de falla real: n8n

n8n corre como **una sola instancia en Railway** (`primary-production-407f7.up.railway.app`), sirviendo el editor, la API y los webhooks juntos. Las 4 automatizaciones que dependen de esta única instancia:

- **Citas** (`AxLLw9gXslVlv4Mn`) — agenda citas para todos los negocios con ese objetivo.
- **Reuniones** (`wPpki2jnvFZNInw3`) — agenda reuniones.
- **Campañas** (`ATNXwyxqaiQCwUWG`) — seguimiento automático de leads inactivos.
- **Soporte técnico** (`lwvhKbhFCKEPXJth`) — el propio workflow de alerta de errores de los otros tres.

**Si esta instancia se cae, se caen las 4 al mismo tiempo** — incluido el workflow que debería avisar que algo se cayó.

> **Corrección 2026-09-01**: la frase original de este párrafo afirmaba que "el despliegue single-instance de Railway no soporta modo cola ni escalamiento horizontal por diseño". **Es incorrecta** — se infirió sin leer las variables de entorno reales. La inspección de §8 (2026-08-31) ya lo corrigió a nivel de topología (Primary + Worker + Redis + Postgres separados); confirmado también a nivel de configuración: `EXECUTIONS_MODE=queue` está activo en producción. El riesgo real no es "no soporta modo cola" — es que `Primary` (el receptor de webhooks) no puede tener más de una réplica activa en este plan, porque multi-main es una función Enterprise de n8n. Ver el análisis completo en `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md`.

## 5. Lo que dice la evidencia externa (2026)

- **Consenso actual de la industria**: empezar con un monolito modular bien estructurado; descomponer en servicios solo cuando métricas operativas reales lo justifiquen — del orden de 1M+ requests/día o equipos de 50+ desarrolladores. Fuente: [Microservices vs Monolith for Startups: 2026 Architecture Guide](https://technijian.com/software-development/microservices-vs-monolith-for-startups-the-honest-2026-decision-guide/), [Monolith vs Microservices in 2026 — Unico Connect](https://unicoconnect.com/blogs/monolith-vs-microservices).
- **Caso real de sobre-ingeniería revertida**: un caso documentado de enero de 2026 de una startup que consolidó microservicios de vuelta a un monolito y redujo su costo de AWS 87%, mejorando la latencia 13x. Mismo grupo de fuentes.
- **Serverless (lo que ya se usa) es la recomendación estándar** para exactamente el tipo de carga de SimpliaLeads: APIs con tráfico en ráfagas, webhooks, tareas programadas — no una arquitectura a reemplazar. Fuente: [AWS Well-Architected — Serverless SaaS](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/serverless-saas.html).
- **Supabase read replicas** (para multi-región/alta disponibilidad de lectura) requieren plan Pro o Enterprise — son una opción real si en el futuro se necesita reducir latencia por región, pero no resuelven redundancia del nodo primario de escritura (para eso se necesita el nivel Enterprise de Supabase, con soporte y costo a medida). Fuente: [Supabase Read Replicas](https://supabase.com/docs/guides/platform/read-replicas).

## 6. Recomendación concreta (por orden de prioridad y costo)

1. **Arreglar la redundancia de n8n** (el único SPOF real encontrado). Railway ya empaqueta la solución: **n8n Enterprise-Ready Stack** (n8n + Postgres HA + Redis, modo cola, failover automático, escalamiento horizontal), desplegable como un solo stack. Costo a confirmar directamente en Railway al momento de activarlo (no se tomó como definitivo ningún precio de terceros no verificado en la fuente oficial) — se recomienda cotizarlo como paso inmediato siguiente, no estimarlo aquí.
2. **No tocar el frontend ni el backend de Supabase/Edge Functions** — ya son la parte más resiliente del sistema; dockerizarlos no reduce ningún riesgo real identificado, y sí agrega el costo operativo de mantener contenedores, orquestación y despliegues que hoy no existen.
3. **Revisar en 6 meses**, no antes, si la escala real (negocios pagos activos, no solo pruebas) se acerca a los órdenes de magnitud donde la industria sí recomienda descomponer servicios (§5). Hoy no se cumple ese umbral.
4. Esta decisión es independiente de la ya tomada sobre backups (`docs/operations/SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md`, Supabase Pro recomendado) — ambas atacan riesgos reales distintos (recuperación de datos vs. disponibilidad del bot), no se solapan ni se contradicen.

## 7. Qué NO se investigó en este corte (fuera de alcance)

- Cotización formal del stack HA de n8n en Railway (requiere iniciar sesión en la cuenta de Railway de Simplia, no se hizo en este corte).
- Redundancia de Chatwoot por negocio (cada instalación autohospedada es responsabilidad separada, fuera del alcance de "el SaaS de Simplia").
- Nivel Enterprise de Supabase (failover real del nodo primario) — no se cotizó porque no se justifica al no requerirse hoy.

## 8. Actualización 2026-08-31 — inspección real del proyecto de Railway

Se inspeccionó el proyecto `N8N Padre` (`08751966-2a81-4740-8076-b8f7cfef609e`, entorno `production`) directamente vía la API GraphQL de Railway, con acceso otorgado por el usuario. **Corrige el supuesto de §4/§6: el modo cola de n8n ya está desplegado, no falta construirlo.**

### 8.1 Qué existe hoy (verificado en vivo, no en una captura)

| Servicio | Réplicas | Región | Política de reinicio | Healthcheck |
|---|---|---|---|---|
| `Primary` (n8n, recibe webhooks/UI — el que responde `primary-production-407f7.up.railway.app`) | **1** | por defecto | `ALWAYS`, máx. 10 reintentos | `/healthz` configurado |
| `Worker` (procesa ejecuciones desde la cola) | **1** | por defecto | `ALWAYS`, máx. 10 reintentos | **sin healthcheck configurado** |
| `Redis` (cola de ejecuciones — la pieza que el modo cola necesita) | **1** | por defecto | `ALWAYS` | — |
| `Postgres` (base propia de n8n, no SQLite) | **1** | por defecto | `ALWAYS` | — |

Historial de despliegues de `Primary`: solo 2 en total — el actual, corriendo estable desde el 2026-08-13 (18+ días sin reinicios forzados al momento de esta revisión), y uno anterior reemplazado el mismo día. **No hay evidencia de inestabilidad activa** — el riesgo documentado en §4 es real en términos de diseño (1 sola réplica = sin failover), pero no se ha materializado como incidente recientemente.

### 8.2 Qué significa esto para la recomendación de §6

- **Ya no falta "armar el stack"** — Postgres dedicado, Redis y un Worker separado del Primary ya están desplegados y `Online`. Eso es exactamente lo que separaba "instancia única" de "modo cola" en la investigación original.
- **Lo único que falta para redundancia real es subir `numReplicas` de `Primary` y de `Worker` a 2** (Redis/Postgres gestionados normalmente no necesitan el mismo tratamiento — Railway ya los reinicia solo, y duplicarlos añade complejidad de sincronización que no se justifica a esta escala).
- La política de reinicio `ALWAYS` ya da un nivel de resiliencia — Railway reinicia el servicio solo si se cae — pero **no es lo mismo que alta disponibilidad**: durante el reinicio (típicamente segundos, a veces más si hay dependencias) no se reciben webhooks nuevos si es `Primary`, o no se procesan ejecuciones en cola si es `Worker`.
- El `Worker` no tiene `healthcheckPath` configurado — sin esto, Railway no puede detectar por sí solo si el proceso quedó "vivo pero colgado" (a diferencia de un crash real, que sí dispara el reinicio). Es una corrección de bajo costo y alta señal, independiente de subir réplicas.

### 8.3 Recomendación revisada (reemplaza el punto 1 de §6)

1. **Configurar el `healthcheckPath` del `Worker`** — costo cero, mejora la detección de fallos silenciosos.
2. **Evaluar subir `Primary` y `Worker` a 2 réplicas** — el costo en Railway es por uso (CPU/RAM/red reales, no una tarifa fija por réplica), así que la segunda réplica de cada uno cuesta aproximadamente lo que ya cuesta hoy esa carga, no un múltiplo fijo conocido sin cotizar en la cuenta real. **No se cotizó en este corte** (el usuario pidió documentar, no ejecutar) — el siguiente paso, si se decide seguir, es habilitarlo desde Railway → servicio → Settings → Replicas y observar el costo real en la siguiente factura antes de decidir dejarlo así.
3. Dado que no hay evidencia de incidentes recientes (§8.1), esto pasa de "urgente" a "mejora de bajo riesgo, bajo costo relativo, para cuando se decida invertir en ello" — no bloquea nada del roadmap actual.
