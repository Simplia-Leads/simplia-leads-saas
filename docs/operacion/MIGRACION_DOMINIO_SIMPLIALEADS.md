# Migración a dominio propio — simplialeads.com

**Fecha:** 2026-09-01
**Estado:** Decisión tomada, **pendiente de un solo paso manual** (compra del dominio). Todo lo demás se ejecuta por API una vez comprado.

Relacionado: `docs/operations/AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md` ya recomendaba (P1) llevar la SPA a un dominio propio — sin zona propia en Cloudflare no se pueden activar Managed Rules, rate limiting ni el resto del WAF. Ese documento explica el *por qué* de seguridad; este es el *cómo* de la ejecución.

## 1. Por qué

Hoy la app vive en `https://simplia-leads-saas.gerencia-49f.workers.dev` — el subdominio gratuito que Cloudflare Workers asigna por defecto. `simpliaconsulting.com` (el dominio ya existente, usado para correo y la landing corporativa) se reserva para la marca de la consultora — SimpliaLeads, como producto, necesita su propia identidad.

## 2. Decisión

| | Valor |
|---|---|
| Dominio | **`simplialeads.com`** |
| Estructura | La app vive **en la raíz** (`simplialeads.com`, sin subdominio `app.`) |
| Registrador | **Cloudflare Registrar** — misma cuenta donde ya vive el Worker (`gerencia@simpliaconsulting.com`, cuenta `49f2a1da093b45e368fa986bd804cb8d`) |
| Precio | **$10.46/año**, mismo precio de registro y renovación (Cloudflare vende al costo, sin margen — nunca hay sorpresa al renovar) |

**Verificado en vivo contra la API real de Cloudflare Registrar (2026-09-01)**, no una estimación: `simplialeads.com` está disponible (`available: true`, `can_register: true`). Se comparó contra 3 alternativas de TLD, todas disponibles pero más caras: `.app` ($14.20/año), `.co` ($30/año), `.io` ($50/año). `.com` es además el TLD más confiable para un SaaS real, no una razón solo de precio.

## 3. Lo único manual: comprar el dominio

**Este paso no lo puede hacer Claude** — es un compromiso de pago recurrente y de propiedad del dominio, una decisión que le corresponde al dueño de la cuenta, no a un agente.

1. Entrar a `dash.cloudflare.com` con `gerencia@simpliaconsulting.com`.
2. Menú lateral → **Domain Registration** (o "Registrar tu Dominio").
3. Buscar `simplialeads.com`, agregar al carrito, pagar (tarjeta ya asociada a la cuenta o una nueva).
4. Confirmar que queda en estado **Active** dentro de esa misma cuenta (no en una cuenta de Cloudflare distinta — si por error se paga desde otra sesión/cuenta, todo lo de abajo deja de aplicar).

## 4. Todo lo demás — lo hace Claude por API una vez que el dominio esté activo

Verificado el acceso a cada una de estas APIs el mismo día de esta decisión, antes de prometerlo:

| Plataforma | Qué cambia | Cómo se verificó que es posible |
|---|---|---|
| **Cloudflare Workers** | Agregar `simplialeads.com` como Custom Domain del Worker `simplia-leads-saas` (DNS + SSL automáticos) | Mismo patrón ya usado para crear los destinos OTLP de Grafana por API (`POST /accounts/{id}/workers/observability/destinations`) — la API de dominios de Workers es del mismo estilo. |
| **Cloudflare Turnstile** | Agregar `simplialeads.com` a los dominios permitidos del widget "SimpliaLeads Free Trial" (`sitekey 0x4AAAAAAEIbrb2cQVxj0WsZ`) — hoy solo tiene `simplia-leads-saas.gerencia-49f.workers.dev` y el `localhost` de desarrollo | Confirmado leyendo el widget real vía `GET /accounts/{id}/challenges/widgets` — devuelve la lista de dominios actual, así que el mismo endpoint en `PUT` la actualiza. |
| **Supabase Auth** | `site_url` → `https://simplialeads.com`; agregar `https://simplialeads.com/**` a `uri_allow_list` (se conserva `http://localhost:8080/**` para desarrollo local) | Confirmado leyendo la config real vía `GET /v1/projects/{ref}/config/auth` con el token de acceso ya en uso para `supabase db push`/`functions deploy` — el mismo token tiene alcance de Management API, no solo de deploy. |
| **Supabase secrets** | `APP_BASE_URL` → `https://simplialeads.com` (afecta los botones de "abrir la app" en correos transaccionales: activación, checkout, recordatorios) | Ya es el patrón documentado en `.env.example` — un `supabase secrets set` normal. |
| **`CLAUDE.md` / docs** | Todas las menciones a `simplia-leads-saas.gerencia-49f.workers.dev` como "la URL de producción" se actualizan a `simplialeads.com` | Trabajo de documentación normal. |

**No se toca**: el subdominio `.workers.dev` sigue funcionando después de agregar el dominio propio — Cloudflare no lo desactiva a menos que se pida explícitamente. No hay corte abrupto ni riesgo de romper un enlace viejo (por ejemplo un correo de activación ya enviado con la URL vieja).

**Tampoco se toca el correo**: `simpliaconsulting.com` ya está en la misma cuenta de Cloudflare y sus registros MX apuntan a Google Workspace — comprar `simplialeads.com` como dominio **nuevo y separado** no interactúa en absoluto con esos registros. Cero riesgo para `gerencia@`/`justin.gomezcoello@simpliaconsulting.com`.

## 5. Verificación planeada, una vez ejecutado

- `curl` real a `https://simplialeads.com` → confirma que resuelve al Worker (200, sirve el `index.html` del SPA).
- Login real contra `https://simplialeads.com` → confirma que el redirect de Supabase Auth funciona con el nuevo `site_url`.
- Un registro nuevo de prueba (free trial) → confirma que Turnstile carga sin error de "dominio no permitido".
- Un correo transaccional real (o el flujo de checkout de prueba) → confirma que el botón "Abrir la app" usa `simplialeads.com`, no la URL vieja.

## 6. Siguiente paso

Comprar el dominio (§3). En cuanto esté en estado *Active*, avisar — el resto (§4) se ejecuta en la misma sesión, con verificación real en cada paso, mismo estándar que el resto de este documento de operación.
