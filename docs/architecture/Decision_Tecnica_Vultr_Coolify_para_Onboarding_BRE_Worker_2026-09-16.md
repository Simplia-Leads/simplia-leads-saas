# Decisión técnica: ¿mover `onboarding-bre-worker` a Vultr + Coolify?

**Fecha:** 2026-09-16
**Estado:** **DIFERIDO** — documentado como opción futura, no implementado. No mover el worker todavía.
**Fuente del plan Vultr/Coolify:** `Migracion_Railway_a_Vultr_Coolify.docx` (Google Docs, compartido por el usuario 2026-09-16) — ese documento cubre la migración de Railway → Vultr/Coolify para la plataforma general; este documento evalúa específicamente si el worker de onboarding (`workers/onboarding-bre/`) debería vivir ahí también.

## 1. Por qué surge esto

El worker de onboarding corre hoy como Cloud Run Job (`BRE_RUN_MODE=once`), que escala a cero entre onboardings — sin servidor prendido pagando cuando nadie hace onboarding, pero con arranque en frío de ~3-4 minutos por ejecución (medido en vivo el mismo día, ver `CLAUDE.md` bullet "onboarding BRE worker"). Se probó reducir el tamaño de la imagen Docker para acelerar ese arranque — **empeoró el tiempo real** (ver el mismo bullet, hallazgo negativo, revertido).

`main.py` ya soporta un segundo modo, `BRE_RUN_MODE=loop`, que sondea la cola para siempre — es como corre hoy en desarrollo local (`docker run`). Si el worker corriera en modo `loop` sobre un servidor que YA está prendido 24/7 (como el VPS de Vultr que ya se paga), el arranque en frío deja de existir por completo: el problema no se resuelve, se vuelve irrelevante.

## 2. Estado actual del VPS Vultr (2026-09-16)

| Campo | Valor |
|---|---|
| Proveedor / plan | Vultr Cloud Compute (Regular Performance), `vc2-2c-4gb` |
| Specs | 2 vCPU / 4096 MB RAM / 80 GB NVMe SSD |
| Costo | $20.00 USD/mes fijo |
| Región | Miami, US |
| Ya corriendo ahí | Coolify (control plane: `coolify`, `coolify-db`, `coolify-redis`, `coolify-realtime` — consumen ~0.5-1 GB de overhead según el propio documento de migración) + las apps migradas de Railway (no detalladas en el documento fuente) |
| IP / panel | `149.28.111.219` / `https://coolify.simpliaconsulting.com` |

## 3. La carga que se planea agregar ahí

Según lo indicado por el usuario: **~4 instancias de n8n y 2 de Chatwoot, todas self-hosted**, sobre este mismo VPS.

### 3.1 Cuánta RAM necesita eso realmente (datos oficiales, no estimados a ojo)

- **Chatwoot self-hosted**: la documentación oficial de Chatwoot indica **4 GB de RAM como mínimo REQUERIDO por instancia** (soporta hasta 10.000 conversaciones/día a ese mínimo), y **8 GB como mínimo RECOMENDADO para producción** (para que Sidekiq no compita por memoria con la app Rails). Con **2 instancias**, eso es **8 GB mínimo absoluto** o **16 GB en el escenario recomendado** — antes de sumar cualquier otra cosa. Fuente: [developers.chatwoot.com/self-hosted/deployment/requirements](https://developers.chatwoot.com/self-hosted/deployment/requirements).
- **n8n self-hosted**: la guía de referencia consistente en varias fuentes 2026 marca **4 GB como el punto de partida práctico para producción** por instancia (idle consume 300-500 MB, pero picos de ejecución de workflows complejos llegan a 1-2 GB, más 512 MB-1 GB de PostgreSQL si cada instancia trae su propia base). Con **4 instancias**, en el escenario conservador (instancias más livianas, tenant-scoped, no el caso general "muy cargado" que asume esa cifra) esto es realistamente **2-6 GB**, no necesariamente 16 GB — pero sí un rango amplio que depende del volumen real de conversaciones que procese cada bot.
- **Coolify + Docker + Traefik**: ~0.5-1 GB (ya medido en el propio documento de migración).
- **`onboarding-bre-worker`** (si se suma aquí): en reposo (solo sondeando la cola) es prácticamente gratis (<100 MB); durante un scraping activo, Playwright/Chromium + hasta 3-5 fuentes en paralelo (`BRE_MAX_PARALLEL_SOURCE_SCRAPES`) pueden picos de 1-2 GB — pero es tráfico intermitente y de bajo volumen (onboardings son eventos poco frecuentes, no un flujo de alto tráfico constante).

### 3.2 Conclusión de capacidad

**El plan actual (4 GB total) no alcanza ni para el mínimo absoluto de 2 Chatwoot (8 GB) solos**, y eso es antes de contar Coolify, los 4 n8n, o este worker. No es un ajuste fino — es un déficit de al menos el doble de la RAM disponible hoy, solo con lo que ya se planea agregar (sin este worker todavía).

**Esto no es una razón para descartar la idea — es una razón para redimensionar el VPS antes de agregar cualquiera de estos servicios**, Chatwoot/n8n incluidos, no solo este worker. Vultr permite resize en caliente sin recrear el servidor (ya confirmado en el propio documento de migración, sección 2.2/7.2), así que no es una migración traumática.

## 4. Costo: ¿sale rentable?

Precios reales de Vultr (Cloud Compute, Regular Performance — verificado vía búsqueda web 2026-09-16, no inventado):

| Plan | Specs | Costo/mes |
|---|---|---|
| `vc2-2c-4gb` (actual) | 2 vCPU / 4 GB / 80 GB | $20 |
| `vc2-4c-8gb` | 4 vCPU / 8 GB / 160 GB | **$40** (confirmado) |
| `vc2-6c-16gb` (estimado, no confirmado en la búsqueda — Vultr sigue un patrón de ~2x specs ≈ ~2x precio en esta línea) | 6 vCPU / 16 GB | **~$80** (estimado — verificar el número exacto en el panel de Vultr antes de contratar) |

Dado que ni siquiera 8 GB cubre el mínimo absoluto de 2 Chatwoot, **el escenario realista para que 2 Chatwoot + 4 n8n + Coolify + este worker convivan con margen (no al límite) es más cercano a 16 GB** (~$80/mes estimado) que a 8 GB.

**Comparado contra lo que ya se pagaba en Railway** (mismo documento de migración, sección 1.2): mes normal ~$30-32, mes de testing ~$115-120 — y eso era **sin** los 4 n8n ni los 2 Chatwoot todavía, que en Railway habrían sumado costo por uso adicional. Aun en el escenario de ~$80/mes, sigue siendo comparable o más barato que un mes normal de Railway solo, y dramáticamente más barato que un mes de testing — con mucho más corriendo ahí. **Sí sale rentable**, siempre que se dimensione con margen real y no se intente forzar todo en el plan de 4 GB actual.

**Comparado contra alternativas gestionadas**: 2 instancias de Chatwoot Cloud (planes pagos desde ~$19-39/agente/mes cada una) + 4 suscripciones de n8n Cloud (~$20-50+/mes cada una) sumarían fácilmente $200-400+/mes en SaaS — el self-hosting en Vultr, incluso redimensionado a $80/mes, sigue siendo la opción más barata por un margen amplio.

## 5. Recomendación (para cuando se retome)

1. **No mover `onboarding-bre-worker` todavía** — depende de que primero se resuelva el dimensionamiento para Chatwoot/n8n, que es la carga dominante.
2. Cuando se implementen los 4 n8n + 2 Chatwoot, **redimensionar el VPS primero** (empezar por `vc2-4c-8gb`, monitorear uso real de RAM con los servicios ya corriendo, y subir a 16 GB si hace falta — Vultr permite resize sin recrear el servidor, así que "empezar más chico y subir según uso real" es más seguro que sobre-aprovisionar a ciegas).
3. Con headroom real confirmado (no solo teórico), migrar `onboarding-bre-worker` a un contenedor en modo `loop` dentro de Coolify — mismo Dockerfile de siempre (`workers/onboarding-bre/Dockerfile`), solo cambia `BRE_RUN_MODE=once` → `BRE_RUN_MODE=loop` y el objetivo de despliegue.
4. Al migrar, decidir si se apaga el disparador de Cloud Run (`GCP_SERVICE_ACCOUNT_KEY_JSON`/`GCP_CLOUD_RUN_REGION`/`GCP_CLOUD_RUN_JOB_NAME` en Supabase secrets) o se deja como respaldo redundante — técnicamente es seguro tener ambos corriendo a la vez sin duplicar trabajo, porque la cola (`pgmq`) ya soporta múltiples consumidores reclamando trabajo de forma segura (mismo patrón que `claim_due_followups` y otros jobs de este repo).

## 6. Lo que NO se hizo (a propósito)

No se movió ningún servicio, no se tocó el VPS de Vultr, no se cambió `BRE_RUN_MODE` en ningún despliegue. Esto es puramente un análisis documentado para cuando el usuario decida retomarlo.
