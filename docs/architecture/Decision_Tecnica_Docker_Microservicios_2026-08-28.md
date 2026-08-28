# Decisión técnica: ¿conviene dockerizar SimpliaLeads a microservicios?

**Fecha:** 2026-08-28
**Autor:** Análisis técnico solicitado por gerencia
**Pregunta que responde:** "¿Qué pasa si algo se cae, se cae toda la página? Necesito que sea más escalable — investiga qué es mejor que lo que tenemos hoy."

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-28 | Primera versión. Recomendación: **no migrar a microservicios ahora**; hay un punto único de falla real (n8n), y no es el que la pregunta original asumía. |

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

**Si esta instancia se cae, se caen las 4 al mismo tiempo** — incluido el workflow que debería avisar que algo se cayó. Esto no es hipotético: el despliegue single-instance de Railway **no soporta modo cola ni escalamiento horizontal por diseño** — es la opción más barata y sencilla, pensada para automatización personal o equipos pequeños, no para producción con clientes reales.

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
