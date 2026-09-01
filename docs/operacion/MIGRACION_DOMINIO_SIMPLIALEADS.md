# Migración a dominio propio — simplialeads.com

**Fecha:** 2026-09-01
**Estado:** Decisión tomada, **pendiente de ejecución**. Inventario completo verificado contra las configuraciones vivas de cada plataforma (no solo contra el código).

Relacionado: `docs/operations/AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md` ya recomendaba (P1) llevar la SPA a un dominio propio — sin zona propia en Cloudflare no se pueden activar Managed Rules, rate limiting ni el resto del WAF. Ese documento explica el *por qué* de seguridad; este es el *cómo* de la ejecución.

## 1. Por qué

Hoy la app vive en `https://simplia-leads-saas.gerencia-49f.workers.dev` — el subdominio gratuito que Cloudflare Workers asigna por defecto. `simpliaconsulting.com` (el dominio ya existente, usado para correo y la landing corporativa) se reserva para la marca de la consultora — SimpliaLeads, como producto, necesita su propia identidad.

## 2. Decisión y costo

| | Valor |
|---|---|
| Dominio | **`simplialeads.com`** |
| Estructura | La app vive **en la raíz** (`simplialeads.com`, sin subdominio `app.`) |
| Registrador | **Cloudflare Registrar** — misma cuenta donde ya vive el Worker (`gerencia@simpliaconsulting.com`, cuenta `49f2a1da093b45e368fa986bd804cb8d`) |
| **Costo total** | **$10.46/año**, mismo precio de registro y renovación |

**Verificado en vivo contra la API real de Cloudflare Registrar (2026-09-01)**, no una estimación: `simplialeads.com` está disponible (`available: true`, `can_register: true`).

Comparativa de TLD (todos disponibles, precios reales de la misma API):

| TLD | Registro/año | Renovación/año | Veredicto |
|---|---|---|---|
| **`.com`** | **$10.46** | **$10.46** | **Recomendado** — el más barato Y el más confiable para un SaaS |
| `.app` | $14.20 | $14.20 | Válido, HTTPS obligatorio por diseño |
| `.co` | $30.00 | $30.00 | Sin ventaja que justifique 3× el precio |
| `.io` | $50.00 | $50.00 | Caro; además su futuro geopolítico es incierto |

**Por qué Cloudflare Registrar y no GoDaddy/Namecheap**: vende **al costo, sin margen** — por eso registro y renovación cuestan lo mismo. Los registradores comerciales enganchan barato el primer año y suben fuerte después. Además el dominio queda en la misma cuenta que ya administra el Worker: cero cuentas nuevas, DNS automático, y conectarlo al Worker es una función nativa.

**No hay otros costos.** Ni Grafana, ni healthchecks.io, ni Supabase, ni Turnstile cobran por cambiar de dominio; todos siguen en su plan gratuito actual.

---

## 3. LO MANUAL — 4 plataformas (lo tienes que hacer tú)

> Estas 4 no las puede hacer Claude: o requieren pago/propiedad, o el token disponible no tiene el alcance necesario (verificado, no asumido).

### 3.1 Cloudflare — comprar el dominio 🔴 *bloquea todo lo demás*

Es un compromiso de pago recurrente y de propiedad: le corresponde al dueño de la cuenta.

1. `dash.cloudflare.com` con `gerencia@simpliaconsulting.com`
2. **Domain Registration** → buscar `simplialeads.com` → pagar ($10.46)
3. Confirmar estado **Active** en **esa misma cuenta** (si se paga desde otra cuenta de Cloudflare, nada de lo automático aplica)

### 3.2 PayPhone — panel de comercio 🔴 *crítico: si no se hace, los pagos con tarjeta fallan*

PayPhone valida que el dominio que inicia el pago coincida con el registrado en su panel. Es el punto de mayor riesgo de toda la migración.

Cambiar **2 campos** en el panel de PayPhone (aplicación de producción):
- **Dominio web**: `simplialeads.com`
- **Url de respuesta**: `https://simplialeads.com/checkout/status`

*(Referencia: `docs/business/SL-PMO-004_Paso_a_Produccion_PayPhone_v1.0.md` §64-65 y `docs/payments-qa/PAYPHONE_GOLIVE_ESTADO.md`.)*

**Recomendación de secuencia**: hacerlo en una ventana de baja actividad, y probar un pago real de inmediato después. Mientras el dominio viejo siga activo, se puede revertir el campo en segundos si algo sale mal.

### 3.3 Grafana Faro — Allowed origins 🟡 *si se olvida, falla en silencio*

Verificado el 2026-09-01: el token que tenemos es un *Access Policy token* (ingesta/lectura de datos). La configuración de la app de Frontend Observability vive en la API **de la instancia** (`/api/plugins/...`), que exige un *Service Account token* distinto — devuelve `401 Invalid API key`.

1. `jollyreed1761.grafana.net` → **Observability → Frontend**
2. App `simplialeads-frontend` → configuración
3. **Allowed origins**: agregar `https://simplialeads.com` (conservar el de `workers.dev` mientras convivan)

**Consecuencia si se olvida**: el navegador bloquea los envíos por CORS y se pierde toda la observabilidad de frontend (errores de React, Core Web Vitals, sesiones) **sin ningún error visible en la app**. Por eso la verificación de §6 lo comprueba explícitamente.

*(Alternativa: crear un Service Account token en Grafana y pasarlo — con eso Claude lo haría por API. Solo vale la pena si se va a repetir; para un cambio único es más simple a mano.)*

### 3.4 Cloudflare Turnstile — dominios permitidos 🟡

Widget "SimpliaLeads Free Trial" (`sitekey 0x4AAAAAAEIbrb2cQVxj0WsZ`): agregar `simplialeads.com`.

Hoy tiene: `127.0.0.1`, `localhost`, `simplia-consulting-web.pages.dev`, `simplia-leads-saas.gerencia-49f.workers.dev`, `simpliaconsulting.com`, `www.simpliaconsulting.com`.

**Nota**: esta **sí** se puede hacer por API (`PUT /accounts/{id}/challenges/widgets/{sitekey}`) y Claude tiene el alcance — se listó aquí como manual solo por si prefieres hacerla junto con las otras del panel de Cloudflare. **Si quieres, la hago yo.**

**Consecuencia si se olvida**: el registro de free trial se bloquea (el widget no carga en el dominio nuevo).

---

## 4. LO AUTOMÁTICO — lo hace Claude por API

Cada acceso verificado leyendo el estado real antes de prometerlo.

| # | Plataforma | Qué cambia |
|---|---|---|
| 1 | **Cloudflare Workers** | Agregar `simplialeads.com` como Custom Domain del Worker `simplia-leads-saas` (DNS + SSL automáticos) |
| 2 | **Supabase Auth** | `site_url` → `https://simplialeads.com`; agregar `https://simplialeads.com/**` a `uri_allow_list` (conservando `http://localhost:8080/**`). Verificado vía `GET /v1/projects/{ref}/config/auth` — el token de deploy también tiene alcance de Management API |
| 3 | **Supabase secrets** | `APP_BASE_URL` → `https://simplialeads.com` (botones "abrir la app" en correos transaccionales, y la URL de retorno de PayPhone que se construye en runtime) |
| 4 | **Supabase secrets** | `EMAIL_ASSET_BASE_URL` → `https://simplialeads.com` (logo de los correos, ver hallazgo abajo) |
| 5 | **n8n (3 workflows activos)** | El logo de los correos del bot — ver hallazgo abajo |
| 6 | **Código** | `_shared/resend.ts`: actualizar `DEFAULT_ASSET_BASE_URL` (el respaldo hardcodeado) |
| 7 | **Documentación** | `CLAUDE.md`, `PROJECT_STATUS.md`, y los runbooks de PayPhone/provider-status que citan la URL vieja como "la de producción" |

### Hallazgos encontrados en la revisión exhaustiva (2026-09-01)

Estos NO estaban en la primera versión de este documento — salieron de buscar en las plataformas vivas, no solo en el código:

**A) n8n: 3 workflows activos tienen la URL vieja hardcodeada.** Todos por la misma razón: el logo (`/brand/simplia-email-wordmark.png`) embebido en el HTML de los correos que envía el bot.

| Workflow | ID | Nodos afectados |
|---|---|---|
| `Onborading Meeting scheduling` | `wPpki2jnvFZNInw3` | `Send a message Fields`, `Send a message1 Fields`, `Send a message2 Fields`, `Business Meeting Email` |
| `TESTS Onboarding Appointment scheduling / CITAS MULTITENANT` | `AxLLw9gXslVlv4Mn` | `Send a message Fields`, `Send a message1 Fields`, `Send a message2 Fields` |
| `Technical Support Simplia Leads` | `lwvhKbhFCKEPXJth` | `Notify by Email` |

Se actualizan con el patrón ya establecido (`scripts/n8n_email_brand_v2.mjs`), **nunca editando el workflow a mano** — regla existente del proyecto (ver `CLAUDE.md`, sección Brand V2).

**Impacto si se olvida**: bajo — el logo seguiría cargando desde el dominio viejo mientras siga activo. Pero queda una dependencia oculta al dominio antiguo, que es justo lo que esta migración busca eliminar.

**B) `_shared/resend.ts` tiene la URL vieja como respaldo hardcodeado** (`DEFAULT_ASSET_BASE_URL`, línea 10) para el mismo logo, en TODOS los correos transaccionales de la app. Se resuelve con el secreto `EMAIL_ASSET_BASE_URL` (#4) **y además** actualizando el respaldo en código (#6), para que no quede una referencia muerta.

---

## 5. Lo que NO cambia (verificado plataforma por plataforma)

Revisado explícitamente para no dejar cabos sueltos silenciosos:

| Plataforma | Por qué no cambia |
|---|---|
| **healthchecks.io** | El ping es **saliente** (Edge Function → `hc-ping.com`). No hay ninguna URL de la app configurada de su lado. |
| **Google OAuth (Calendar/Gmail)** | El redirect URI apunta a **Supabase** (`buildGoogleCalendarOAuthCallbackUrl(supabaseUrl)`), no a la app. Además cada negocio configura su propio OAuth — si dependiera del dominio, habría que avisar a todos los clientes. **No es el caso.** |
| **CORS de las 21 Edge Functions** | Todas usan `Access-Control-Allow-Origin: "*"` — verificado leyendo el valor real de cada archivo. Un origen nuevo no necesita permiso. |
| **Resend (dominio de envío)** | Sigue siendo `simpliaconsulting.com`/`notificaciones.simpliaconsulting.com` **a propósito**: mover el envío a un dominio recién comprado destruiría la reputación de entrega ya construida. Solo cambia de dónde se sirve la imagen del logo. |
| **Correo de la empresa** | `simpliaconsulting.com` tiene MX apuntando a Google Workspace. Comprar un dominio **nuevo y separado** no interactúa con esos registros. Cero riesgo para `gerencia@`/`justin.gomezcoello@`. |
| **Chatwoot** | Sus webhooks apuntan a Edge Functions de Supabase (`*.supabase.co`), no a la SPA. |
| **n8n (lógica)** | Habla con Supabase y Chatwoot. Lo único con la URL vieja es el logo de los correos (§4-A). |
| **Meta (Ads/CAPI)** | Configuración por negocio dentro de la app, sin dependencia del dominio del dashboard. |
| **Supabase Storage** | Las URLs firmadas se generan contra `*.supabase.co`. |

**El dominio viejo sigue funcionando.** Cloudflare no desactiva `.workers.dev` al agregar un dominio propio. No hay corte abrupto: los correos ya enviados con enlaces viejos siguen funcionando, y se puede revertir cualquier paso.

---

## 6. Verificación (después de ejecutar)

- [ ] `curl https://simplialeads.com` → 200, sirve el SPA
- [ ] Login real en el dominio nuevo → confirma el redirect de Supabase Auth
- [ ] Registro de prueba (free trial) → confirma que Turnstile carga (valida §3.4)
- [ ] **Pago real de prueba con PayPhone** → valida §3.2, el punto de mayor riesgo
- [ ] Correo transaccional real → el botón usa el dominio nuevo y **el logo carga**
- [ ] Cargar el dominio nuevo en un navegador real y confirmar en Grafana (Explore → Loki, `service_name="simplialeads-frontend"`) que **siguen llegando eventos de Faro** → valida §3.3, que de otro modo falla en silencio
- [ ] `npm run verify:n8n` → confirma que los 3 workflows quedaron consistentes

## 7. Orden recomendado

1. **Comprar el dominio** (§3.1) — bloquea todo lo demás
2. Claude ejecuta lo automático (§4, puntos 1-7)
3. **PayPhone** (§3.2) en ventana de baja actividad + probar pago inmediatamente
4. **Grafana Faro** (§3.3) y **Turnstile** (§3.4)
5. Correr la verificación completa (§6)
6. Dejar el dominio viejo activo unas semanas como red de seguridad antes de evaluar desactivarlo
