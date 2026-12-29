# Migración a subdominio propio — leads.simpliaconsulting.com

**Fecha:** 2026-09-01
**Estado:** ✅ **COMPLETADA el 2026-09-01** — la app responde en `https://leads.simpliaconsulting.com`. Los 8 pasos automáticos, PayPhone y Grafana Faro están aplicados y verificados (ver §8, bitácora). **Único pendiente: Turnstile** (§3.3), bloqueado porque el token de Cloudflare provisto no incluye ese alcance.

Relacionado: `docs/operations/AUDITORIA_WAF_Y_PROTECCIONES_2026-08-24.md` ya recomendaba (P1) llevar la SPA a un dominio propio — sin zona propia en Cloudflare no se pueden activar Managed Rules, rate limiting ni el resto del WAF. Ese documento explica el *por qué* de seguridad; este es el *cómo* de la ejecución.

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-09-01 | Primera versión: comprar `simplialeads.com` como dominio nuevo, $10.46/año. |
| 2.0 | 2026-09-01 | **Corrección del enfoque, pedida por el usuario**: en vez de comprar un dominio nuevo, usar un subdominio de `simpliaconsulting.com` (dominio ya conectado a la misma cuenta de Cloudflare). Costo pasa de $10.46/año a **$0**, y el paso manual más bloqueante del plan anterior (comprar el dominio) desaparece por completo. Subdominio elegido: **`leads.simpliaconsulting.com`**. |
| 2.1 | 2026-09-01 | Intento de ejecución. **Resultado: bloqueado en el paso 1** — inventario de credenciales del entorno (§2.2) confirma que no hay acceso a Cloudflare ni a la Management API de Supabase. Se añade el **hallazgo C** (2 enlaces "Iniciar sesión" en el repo `simpliaconsultingcom`, que la v1.0/v2.0 no contemplaban) y la **dependencia de orden** explícita: adelantar cualquier paso antes del Custom Domain rompe producción en vez de migrarla. |
| 3.1 | 2026-09-01 | **COMPLETADA.** PayPhone configurado por el usuario con **ambos dominios autorizados** (nuevo + viejo, como se recomendó) y con el esquema `https://` que el panel exige. Grafana Faro resuelto vía UI — y al verificarlo se descubrió que **Faro llevaba todo el día muerto en producción** por 8 despliegues sin la variable de entorno; arreglado de raíz y verificado con datos reales (§8). Solo queda Turnstile, por falta de alcance en el token. |
| 3.2 | 2026-12-09 | §7: el host de la app de pruebas (`pruebas.simplialeads.com`, Worker propio) y qué valida su hostname. `deploy:prod` comprueba `simplialeads.com`. |
| 3.3 | 2026-12-22 | §8: «Not secure» en el navegador. El certificado estaba bien; la zona respondia tambien por `http://` sin redirigir, en produccion y en pruebas. Arreglo en dos capas: «Always Use HTTPS» de la zona (lo hace el dueno) y HSTS desde `public/_headers`. |
| 3.0 | 2026-09-01 | **EJECUTADO.** El usuario proveyó los tokens de Cloudflare y Supabase. §2.1 cerrado: la zona `simpliaconsulting.com` (`9659e0a1f9d1485bb75437f4bbe163c3`) pertenece a la **misma cuenta** que el Worker (`49f2a1da093b45e368fa986bd804cb8d`). Custom Domain creado y verificado (200, sirviendo el SPA). Aplicados los 8 pasos automáticos. Bitácora completa en §8. |

## 1. Por qué (y por qué cambió el enfoque)

Hoy la app vive en `https://simplia-leads-saas.gerencia-49f.workers.dev` — el subdominio gratuito que Cloudflare Workers asigna por defecto. `simpliaconsulting.com` es el dominio de la consultora (correo, landing corporativa) — la primera versión de este plan reservaba ese dominio para la marca de la consultora y proponía comprar `simplialeads.com` aparte, como identidad separada para el producto.

**Corrección**: no hace falta comprar un dominio nuevo para tener esa identidad separada — un **subdominio** (`leads.simpliaconsulting.com`) ya la da (URL propia, distinta de la landing corporativa en la raíz) sin el costo ni el trámite de registrar un dominio adicional. Es exactamente el mismo patrón que usan la mayoría de SaaS que operan bajo la marca de su propia empresa (`app.`, `dashboard.`, o el nombre del producto como subdominio).

## 2. Decisión y costo

| | Valor |
|---|---|
| Dominio base | `simpliaconsulting.com` — **ya conectado a Cloudflare** (confirmado por DNS público: nameservers `michelle.ns.cloudflare.com` / `miles.ns.cloudflare.com`) |
| Subdominio de la app | **`leads.simpliaconsulting.com`** |
| Disponibilidad | Confirmado por DNS público (2026-09-01): `leads.simpliaconsulting.com` **no existe todavía** — libre para usar, sin conflicto con ningún registro actual |
| **Costo total** | **$0** — no hay nada que comprar. Un subdominio no es un registro nuevo, es una entrada de DNS dentro de una zona que ya está pagada/activa |

**Lo que esto elimina del plan anterior**: la compra de `simplialeads.com` ($10.46/año) y, más importante, **el paso manual que bloqueaba todo lo demás** (§3.1 de la v1.0) desaparece — no hay que esperar a que alguien compre un dominio antes de poder avanzar.

### 2.1 Verificación de cuenta — ✅ CERRADA (2026-09-01)

**¿La zona de `simpliaconsulting.com` en Cloudflare vive en la misma cuenta que el Worker (`gerencia@simpliaconsulting.com`, cuenta `49f2a1da093b45e368fa986bd804cb8d`)?** Es altamente probable — el email de la cuenta es literalmente `gerencia@simpliaconsulting.com`, y el widget de Turnstile que ya usa el proyecto ya tiene `simpliaconsulting.com`/`www.simpliaconsulting.com` en su lista de orígenes permitidos, lo que sugiere que ambos dominios ya conviven en el mismo panel — pero **no está confirmado con una consulta real a la API de Cloudflare todavía**, solo por DNS público (que no revela la cuenta).

**Por qué importa**: si es la misma cuenta, agregar el subdominio como Custom Domain del Worker es una función nativa de un clic/una llamada API — cero fricción. Si fuera una cuenta distinta, haría falta un paso adicional (verificación de dominio entre cuentas, o mover la zona), más lento pero igual de posible.

**Resultado**: ✅ **confirmado, la hipótesis era correcta.** La zona `simpliaconsulting.com` (`zone_id 9659e0a1f9d1485bb75437f4bbe163c3`, `status: active`) pertenece a la cuenta `49f2a1da093b45e368fa986bd804cb8d` — la misma del Worker. El Custom Domain se pudo crear directamente, sin verificación entre cuentas.

### 2.2 Inventario de credenciales — histórico del bloqueo (ya resuelto)

> **Resuelto el 2026-09-01**: el usuario proveyó un token de Cloudflare y un `SUPABASE_ACCESS_TOKEN`, con lo que se completaron los 4 pasos que estaban bloqueados. Se conserva esta tabla como registro de qué credencial habilita qué — es útil la próxima vez que haya que repetir algo de este plan.

Estado del entorno **antes** de recibir los tokens:

| Credencial | Estado | Habilita |
|---|---|---|
| Cloudflare (API token o `wrangler login`) | ❌ **ausente** — `wrangler whoami` → "You are not authenticated" | Paso 1 (Custom Domain) **y** la verificación de §2.1 |
| Supabase Management API (`SUPABASE_ACCESS_TOKEN` o `supabase login`) | ❌ **ausente** — `supabase projects list` → `LegacyPlatformAuthRequiredError` | Pasos 2, 3, 4 (Auth + secretos) |
| `N8N_API_KEY` (en `.env.qa`) | ✅ presente | Paso 5 (workflows) |
| `SUPABASE_SERVICE_ROLE` (en `.env.qa`) | ✅ presente | Solo datos — **no** sirve para cambiar config de Auth ni secretos |
| Acceso al repo `simpliaconsultingcom` | ✅ clonado localmente | Paso 8 (2 enlaces) |

**Lección para la próxima vez**: el `SUPABASE_SERVICE_ROLE` (que sí estaba en `.env.qa`) **no sirve** para cambiar configuración de Auth ni secretos — eso requiere un `SUPABASE_ACCESS_TOKEN` (`sbp_...`) de la Management API, que es una credencial distinta. Confundirlas cuesta tiempo.

**Nota de seguridad**: los tokens usados en esta ejecución se compartieron por chat. **Conviene rotarlos** (Cloudflare → My Profile → API Tokens → Roll; Supabase → Account → Access Tokens → revocar).

---

## 3. LO MANUAL — lo que queda pendiente para el usuario

> **Estado 2026-09-01**: de los 3 pasos manuales, **quedan 2 pendientes** (§3.1 PayPhone y §3.2 Grafana Faro). El §3.3 (Turnstile) se puede hacer por API con el token ya provisto — pendiente de decisión.

### 3.1 PayPhone — panel de comercio 🔴 *crítico: si no se hace, los pagos con tarjeta fallan*

PayPhone valida que el dominio que inicia el pago coincida con el registrado en su panel. Sigue siendo el punto de mayor riesgo de toda la migración — esto no cambia por usar un subdominio en vez de un dominio nuevo.

Cambiar **2 campos** en el panel de PayPhone (aplicación de producción):
- **Dominio web**: `https://leads.simpliaconsulting.com` — **con `https://`**. ⚠️ El panel valida este campo como URL completa: con el dominio pelado devuelve *"Ingrese una url válida Ej. https://midominio.com"* (verificado en vivo 2026-09-01; la primera versión de esta guía lo indicaba sin esquema y por eso falló).
- **Url de respuesta**: `https://leads.simpliaconsulting.com/checkout/status`

**Recomendado durante la convivencia**: el campo acepta **varios dominios autorizados**. Dejar también `https://simplia-leads-saas.gerencia-49f.workers.dev` mientras el dominio viejo siga activo — si alguien entra al checkout por un enlace antiguo (un correo ya enviado, un marcador), PayPhone rechazaría el pago desde un dominio no autorizado.

*(Referencia: `docs/business/SL-PMO-004_Paso_a_Produccion_PayPhone_v1.0.md` §64-65 y `docs/payments-qa/PAYPHONE_GOLIVE_ESTADO.md`.)*

**Recomendación de secuencia**: hacerlo en una ventana de baja actividad, y probar un pago real de inmediato después. Mientras el dominio viejo (`.workers.dev`) siga activo, se puede revertir el campo en segundos si algo sale mal.

### 3.2 Grafana Faro — Allowed origins 🟡 *si se olvida, falla en silencio*

Verificado el 2026-09-01: el token disponible es un *Access Policy token* (ingesta/lectura de datos). La configuración de la app de Frontend Observability vive en la API **de la instancia** (`/api/plugins/...`), que exige un *Service Account token* distinto — devuelve `401 Invalid API key`.

1. `jollyreed1761.grafana.net` → **Observability → Frontend** → app `simplialeads-frontend` → configuración
2. **Allowed origins**: agregar `https://leads.simpliaconsulting.com` (conservar el de `workers.dev` mientras convivan)

**Consecuencia si se olvida**: el navegador bloquea los envíos por CORS y se pierde toda la observabilidad de frontend (errores de React, Core Web Vitals, sesiones) **sin ningún error visible en la app**. Verificable después con el mismo método usado en `docs/observabilidad/MANUAL_GRAFANA_SIMPLIALEADS_v1.0.md` (Explore → Loki, `service_name="simplialeads-frontend"`).

### 3.3 Cloudflare Turnstile — dominios permitidos 🟡

Widget "SimpliaLeads Free Trial" (`sitekey 0x4AAAAAAEIbrb2cQVxj0WsZ`): agregar `leads.simpliaconsulting.com`.

Hoy tiene: `127.0.0.1`, `localhost`, `simplia-consulting-web.pages.dev`, `simplia-leads-saas.gerencia-49f.workers.dev`, `simpliaconsulting.com`, `www.simpliaconsulting.com`.

**Nota**: esta **sí** se puede hacer por API (`PUT /accounts/{id}/challenges/widgets/{sitekey}`) y Claude tiene el alcance para hacerla — se lista aquí como manual solo por si se prefiere hacerla junto con las otras del panel de Cloudflare en la misma sesión. **Si se prefiere, Claude la hace.**

**Consecuencia si se olvida**: el registro de free trial se bloquea (el widget no carga en el subdominio nuevo).

---

## 4. LO AUTOMÁTICO — lo hace Claude por API

Cada acceso verificado leyendo el estado real antes de prometerlo. **Ya no incluye "comprar el dominio"** — ese paso desapareció con el nuevo enfoque.

| # | Plataforma | Qué cambia |
|---|---|---|
| 1 | **Cloudflare Workers** | Agregar `leads.simpliaconsulting.com` como Custom Domain del Worker `simplia-leads-saas` (DNS + SSL automáticos) — condicionado a confirmar §2.1 |
| 2 | **Supabase Auth** | `site_url` → `https://leads.simpliaconsulting.com`; agregar `https://leads.simpliaconsulting.com/**` a `uri_allow_list` (conservando `http://localhost:8080/**`) |
| 3 | **Supabase secrets** | `APP_BASE_URL` → `https://leads.simpliaconsulting.com` (botones "abrir la app" en correos transaccionales, y la URL de retorno de PayPhone que se construye en runtime) |
| 4 | **Supabase secrets** | `EMAIL_ASSET_BASE_URL` → `https://leads.simpliaconsulting.com` (logo de los correos, ver hallazgo abajo) |
| 5 | **n8n (3 workflows activos)** | El logo de los correos del bot — ver hallazgo abajo |
| 6 | **Código** | `_shared/resend.ts`: actualizar `DEFAULT_ASSET_BASE_URL` (el respaldo hardcodeado) |
| 7 | **Documentación** | `CLAUDE.md`, `PROJECT_STATUS.md`, y los runbooks de PayPhone/provider-status que citan la URL vieja como "la de producción" |
| 8 | **Repo `simpliaconsultingcom`** | 2 botones "Iniciar sesión" en `public/simplialeads.html` — ver hallazgo C |

### ⚠️ Dependencia de orden — NO se puede ejecutar nada de esto antes del punto 1

**Los puntos 3, 4, 5, 6 y 8 apuntan cosas *hacia* el subdominio nuevo. Si se aplican antes de que ese subdominio exista y sirva la app, rompen producción en vez de migrarla:**

| Si se adelanta | Qué se rompe |
|---|---|
| #5 (n8n) o #4/#6 (logo de correos) | El logo sale **roto** en todos los correos del bot y transaccionales — la URL no resolvería |
| #8 (sitio de la consultora) | El botón "Iniciar sesión" del landing lleva a una **página muerta** — es el peor de todos, porque bloquea el acceso de clientes reales |
| #3 (`APP_BASE_URL`) | Los botones "abrir la app" de los correos y la URL de retorno de PayPhone apuntarían a un destino inexistente |

**Regla**: el Custom Domain (#1) debe estar activo y sirviendo la app **antes** de tocar cualquiera de los demás. Verificar con `curl https://leads.simpliaconsulting.com` → 200 antes de continuar.

### Hallazgos de la revisión exhaustiva (heredados de la v1.0, siguen aplicando igual)

**A) n8n: 3 workflows activos tienen la URL vieja hardcodeada.** Todos por la misma razón: el logo (`/brand/simplia-email-wordmark.png`) embebido en el HTML de los correos que envía el bot.

| Workflow | ID | Nodos afectados |
|---|---|---|
| `Onborading Meeting scheduling` | `wPpki2jnvFZNInw3` | `Send a message Fields`, `Send a message1 Fields`, `Send a message2 Fields`, `Business Meeting Email` |

### Hallazgos de la revisión exhaustiva (heredados de la v1.0, siguen aplicando igual)

**A) n8n: 3 workflows activos tienen la URL vieja hardcodeada.** Todos por la misma razón: el logo (`/brand/simplia-email-wordmark.png`) embebido en el HTML de los correos que envía el bot.

| Workflow | ID | Nodos afectados |
|---|---|---|
| `Onborading Meeting scheduling` | `wPpki2jnvFZNInw3` | `Send a message Fields`, `Send a message1 Fields`, `Send a message2 Fields`, `Business Meeting Email` |
| `TESTS Onboarding Appointment scheduling / CITAS MULTITENANT` | `AxLLw9gXslVlv4Mn` | `Send a message Fields`, `Send a message1 Fields`, `Send a message2 Fields` |
| `Technical Support Simplia Leads` | `lwvhKbhFCKEPXJth` | `Notify by Email` |

Se actualizan con el patrón ya establecido (`scripts/n8n_email_brand_v2.mjs`), **nunca editando el workflow a mano** — regla existente del proyecto (ver `CLAUDE.md`, sección Brand V2).

**C) El sitio de la consultora tiene 2 enlaces "Iniciar sesión" a la URL vieja** — hallazgo NUEVO de 2026-09-01, no estaba en la v1.0 (la v1.0 ni siquiera mencionaba ese repo). Verificado con `grep` sobre el repo real, excluyendo `dist/` y `node_modules/`:

| Repo | Archivo | Líneas | Qué es |
|---|---|---|---|
| `Simplia-Consulting/simpliaconsultingcom` | `public/simplialeads.html` | 534, 551 | Los 2 botones **"Iniciar sesión"** del landing de SimpliaLeads (uno en el header, otro en el menú móvil) |

Son **exactamente 2 ocurrencias en todo el repo** (fuera de `dist/`, que es build generado y se regenera al desplegar). El resto de referencias a "simplialeads" en ese sitio son rutas internas del propio landing (`/simplialeads`), que **no cambian**: el landing sigue viviendo en `simpliaconsulting.com/simplialeads` y la app pasa a `leads.simpliaconsulting.com` — son cosas distintas y no hay conflicto entre una ruta de la raíz y un subdominio.

**Impacto si se olvida**: alto y visible — el botón principal de acceso del landing seguiría llevando al dominio viejo. Mientras ese dominio siga activo no se rompe, pero es la referencia más pública de todas.

**Requiere desplegar ese repo aparte** (es otro proyecto, con su propio pipeline).

**B) `_shared/resend.ts` tiene la URL vieja como respaldo hardcodeado** (`DEFAULT_ASSET_BASE_URL`, línea 10) para el mismo logo, en TODOS los correos transaccionales de la app. Se resuelve con el secreto `EMAIL_ASSET_BASE_URL` (#4) **y además** actualizando el respaldo en código (#6), para que no quede una referencia muerta.

---

## 5. Lo que NO cambia (verificado plataforma por plataforma)

Idéntico al plan anterior — usar un subdominio en vez de un dominio nuevo no cambia ninguna de estas conclusiones:

| Plataforma | Por qué no cambia |
|---|---|
| **healthchecks.io** | El ping es **saliente** (Edge Function → `hc-ping.com`). No hay ninguna URL de la app configurada de su lado. |
| **Google OAuth (Calendar/Gmail)** | El redirect URI apunta a **Supabase** (`buildGoogleCalendarOAuthCallbackUrl(supabaseUrl)`), no a la app. Cada negocio configura su propio OAuth. |
| **CORS de las 21 Edge Functions** | Todas usan `Access-Control-Allow-Origin: "*"` — un origen nuevo no necesita permiso. |
| **Resend (dominio de envío)** | Sigue siendo `simpliaconsulting.com`/`notificaciones.simpliaconsulting.com` **a propósito**: mover el envío destruiría la reputación de entrega ya construida. Solo cambia de dónde se sirve la imagen del logo. |
| **Correo de la empresa (MX)** | Confirmado por DNS público (§2): `simpliaconsulting.com` sigue apuntando a Google Workspace (`aspmx.l.google.com` y alternos). Agregar un registro para el subdominio `leads.` **no toca** los registros MX de la raíz — cero riesgo para `gerencia@`/`justin.gomezcoello@`. |
| **La landing corporativa de simpliaconsulting.com** | Vive en la raíz del dominio (Cloudflare Pages, `simplia-consulting-web.pages.dev`); un subdominio nuevo (`leads.`) es un registro DNS independiente, no reemplaza ni interfiere con la raíz. |
| **Chatwoot** | Sus webhooks apuntan a Edge Functions de Supabase (`*.supabase.co`), no a la SPA. |
| **n8n (lógica)** | Habla con Supabase y Chatwoot. Lo único con la URL vieja es el logo de los correos (§4-A). |
| **Meta (Ads/CAPI)** | Configuración por negocio dentro de la app, sin dependencia del dominio del dashboard. |
| **Supabase Storage** | Las URLs firmadas se generan contra `*.supabase.co`. |

**El dominio viejo sigue funcionando.** Cloudflare no desactiva `.workers.dev` al agregar un Custom Domain. No hay corte abrupto: los correos ya enviados con enlaces viejos siguen funcionando, y se puede revertir cualquier paso.

---

## 6. Verificación (después de ejecutar)

- [ ] Confirmado por API de Cloudflare que la zona de `simpliaconsulting.com` vive en la cuenta `49f2a1da093b45e368fa986bd804cb8d` (cierra §2.1)
- [ ] `curl https://leads.simpliaconsulting.com` → 200, sirve el SPA
- [ ] Login real en el subdominio nuevo → confirma el redirect de Supabase Auth
- [ ] Registro de prueba (free trial) → confirma que Turnstile carga (valida §3.3)
- [ ] **Pago real de prueba con PayPhone** → valida §3.1, el punto de mayor riesgo
- [ ] Correo transaccional real → el botón usa el subdominio nuevo y **el logo carga**
- [ ] Cargar el subdominio nuevo en un navegador real y confirmar en Grafana (Explore → Loki, `service_name="simplialeads-frontend"`) que **siguen llegando eventos de Faro** → valida §3.2, que de otro modo falla en silencio
- [ ] `curl https://simpliaconsulting.com` y `curl https://www.simpliaconsulting.com` siguen sirviendo la landing corporativa sin cambios → confirma que la raíz no se tocó
- [ ] `npm run verify:n8n` → confirma que los 3 workflows quedaron consistentes

## 7. Orden recomendado

1. **Verificar §2.1** (misma cuenta de Cloudflare) — desbloquea todo lo demás, y ya no depende de ningún pago
2. Claude ejecuta lo automático (§4, puntos 1-7)
3. **PayPhone** (§3.1) en ventana de baja actividad + probar pago inmediatamente
4. **Grafana Faro** (§3.2) y **Turnstile** (§3.3)
5. Correr la verificación completa (§6)
6. Dejar el dominio viejo (`.workers.dev`) activo unas semanas como red de seguridad antes de evaluar desactivarlo

---

## 8. Bitácora de ejecución (2026-09-01)

Cada paso verificado leyendo el estado real después de aplicarlo, no asumido.

### Paso 1 — Custom Domain de Cloudflare ✅

- **§2.1 cerrado**: la zona `simpliaconsulting.com` (`zone_id 9659e0a1f9d1485bb75437f4bbe163c3`, status `active`) pertenece a la cuenta `49f2a1da093b45e368fa986bd804cb8d` — **la misma del Worker**. La hipótesis del plan era correcta.
- **Estado previo verificado antes de tocar nada**: la zona tenía 3 registros de tráfico (`simpliaconsulting.com` → CNAME a `simplia-consulting-web.pages.dev`, `www` → A proxied, `_domainconnect` → Squarespace); `leads.simpliaconsulting.com` **no existía**; y el Worker `simplia-leads-saas` **no tenía ningún Custom Domain**.
- **Aplicado**: `PUT /accounts/{acc}/workers/domains` → id `132b69681f2ece42ea9b05a38b0448e8ed3ec4b7`.
- **Verificado**: `https://leads.simpliaconsulting.com/` → **200**, sirviendo el SPA (`<title>SimpliaLeads</title>`). Landing raíz → 200 (intacta), `www` → 301 (sin cambio), dominio viejo → 200 (sigue vivo).

### Pasos 2, 3, 4 — Supabase ✅

- **Auth**: `site_url` de `https://simplia-leads-saas.gerencia-49f.workers.dev` → `https://leads.simpliaconsulting.com`. `uri_allow_list` pasó a `https://leads.simpliaconsulting.com/**,https://simplia-leads-saas.gerencia-49f.workers.dev/**,http://localhost:8080/**` — **el dominio viejo y `localhost` se conservaron a propósito** para que nada se rompa durante la convivencia. Re-leído después de aplicar para confirmar persistencia.
- **Secretos**: `APP_BASE_URL` actualizado (ya existía) y `EMAIL_ASSET_BASE_URL` **creado** (no existía; hasta hoy el logo se resolvía por el respaldo del código). Confirmado: el proyecto pasó de 33 a 34 secretos.

### Paso 5 — n8n (3 workflows) ✅

**Verificación previa obligatoria**: antes de tocar los workflows se comprobó que el logo carga en el subdominio nuevo — `https://leads.simpliaconsulting.com/brand/simplia-email-wordmark.png` → **200, `image/png`, 66 544 bytes**, byte por byte igual al del dominio viejo. Sin eso, el cambio habría dejado el logo roto en todos los correos.

| Workflow | Método | Resultado |
|---|---|---|
| `citas` (`AxLLw9gXslVlv4Mn`) | `scripts/n8n_email_brand_v2.mjs apply` | 158 nodos, `active=true`, `binaryMode=separate` |
| `reuniones` (`wPpki2jnvFZNInw3`) | mismo script | 169 nodos, `active=true`, `binaryMode=separate` |
| `Technical Support` (`lwvhKbhFCKEPXJth`) | `scripts/n8n_technical_support_workflow.mjs --apply` | 8 nodos, `active=true`, solo cambió `Notify by Email` |

Los tres con **snapshot previo automático** en `scripts/.n8n_backups/`. Verificado en vivo contra la API: **0 ocurrencias** de la URL vieja en los tres, y los conteos de nodos coinciden exactamente con los documentados en `CLAUDE.md`. `npm run verify:n8n` **en verde** (las 50 reglas, incluidas las de campañas).

### Paso 6 — Código ✅

7 archivos actualizados. **Deliberadamente NO se tocaron dos categorías**:

- `scripts/.n8n_backups/*.json` (252 archivos, ~1 750 ocurrencias) — son **snapshots históricos** de cómo estaba cada workflow en un momento dado. Reescribirlos falsearía el registro.
- `supabase/migrations/20260820120100_trial_terms_v1_2.sql` — migración **ya aplicada**; el texto de los términos de prueba que insertó vive en la base de datos, no en el archivo. Reescribir la migración no cambiaría el dato y sí rompería la paridad de `tests/features/termsDocumentParity.test.mjs`. Una versión futura de ese documento legal usará la URL nueva.

Archivos sí actualizados: `_shared/resend.ts` (el respaldo `DEFAULT_ASSET_BASE_URL`), `supabase/templates/email/auth-email-templates.mjs`, `scripts/n8n_email_brand_v2.mjs`, `scripts/n8n_technical_support_workflow.mjs`, `scripts/docs_generation/render_email_evidence.mjs`, `scripts/qa/ui-smoke-catalogo.mjs`, `scripts/qa/ui-smoke-full.mjs`. `npm run check` **en verde** (typecheck + typecheck:functions + tests + build).

### Paso 8 — Repo `simpliaconsultingcom` ✅

Los 2 botones "Iniciar sesión" de `public/simplialeads.html` (líneas 534 y 551) apuntan ahora a `https://leads.simpliaconsulting.com/login`. Commit **aislado** (`224252f`), tocando solo ese archivo — ese repo tenía trabajo en curso de otra persona sin commitear (`README.md`, `package.json`, `src/integrations/supabase/types.ts`, una migración nueva y `workers/`), que **quedó intacto**.

**Pendiente en ese repo**: hacer push y desplegarlo (pipeline propio, distinto de este proyecto).

### Paso 8b — Despliegue del sitio de la consultora ✅

Push a `Simplia-Consulting/simpliaconsultingcom` (`11308a8..224252f`). Ese repo **no tiene CI en `.github/workflows`** — despliega por la integración Git de Cloudflare Pages, que **corrió automáticamente**. Verificado en las dos superficies: `simplia-consulting-web.pages.dev/simplialeads` (el origen real) y `simpliaconsulting.com/simplialeads` (el dominio público) → **2 enlaces al subdominio nuevo, 0 al viejo**.

### Pasos 3.2 y 3.3 — Grafana Faro ✅ (y un incidente que apareció al verificarlo)

**Allowed origins**: agregado `https://leads.simpliaconsulting.com` conservando el de `workers.dev`, vía la UI de Grafana (la API de la instancia rechaza el token de ingesta `glc_` con `401 Invalid API key` — confirmado otra vez, ver §3.2). Verificado recargando: ambos orígenes persisten.

**Pero al probar que Faro enviara datos apareció algo más grave, no causado por esta migración:**

> **Faro llevaba muerto en producción todo el día.** El bundle desplegado tenía **0 ocurrencias** de "faro" — en ambos dominios, porque es el mismo Worker. La causa: **8 despliegues ese mismo día** (todos de `justin.gomezcoello@`, según el historial de versiones del Worker) hechos con `npm run build` sin `VITE_GRAFANA_FARO_URL` en el entorno. Vite reemplaza la variable por `undefined`, el `if (!url) return;` se vuelve código muerto, y esbuild elimina el SDK entero. **No hay ningún error visible** — ni en el build, ni en la consola del navegador. La app simplemente deja de reportar.

**Arreglado de raíz, no solo esta vez**: la variable se agregó a `.env` (gitignored, para que todo build local la incluya) y a `.env.example` **con el valor real** — el Collector URL no es un secreto (endpoint de solo-ingesta, ya público en el bundle servido). Dejarlo vacío en el ejemplo era precisamente lo que hacía que cada build nuevo matara la observabilidad.

**Verificado end-to-end tras reconstruir y desplegar** (Version ID `36269178-e7f5-4f71-b92f-89a57b003d2a`): bundle con 65 ocurrencias de "faro", 3 llamadas reales al colector desde el navegador sin errores de CORS, y del lado de Grafana **Page Loads = 1, TTFB 168 ms (Good), FCP 0.94 s (Good)**.

### Paso 3.3 — Turnstile ✅ (y dos trampas de verificación)

Agregado `leads.simpliaconsulting.com` al widget "SimpliaLeads Free Trial" por API (`PUT /accounts/{id}/challenges/widgets/{sitekey}`), **enviando la lista completa de dominios** — ese endpoint reemplaza el array entero, así que mandar solo el nuevo habría borrado los otros 6. Resultado verificado: los 7 dominios presentes.

**Requirió un segundo token de Cloudflare**: el primero (Workers/Zone/DNS) devuelve `Authentication error` en Turnstile — es un alcance aparte (`Account → Turnstile → Edit`).

**Trampa 1 — la ruta no es `/registro`, es `/register`.** Verificar en la ruta equivocada da un 404 que parece "el widget no carga".

**Trampa 2 — caché del edge después de desplegar.** Justo tras el deploy, el chunk nuevo (`Register-*.js`) devolvía `index.html` de 1.5 KB: el fallback SPA de `not_found_handling`. Parecía que el deploy no había subido nada (wrangler decía *"No updated asset files to upload"*, lo que reforzaba la sospecha). **Era caché del edge** — con un cache-buster el archivo real aparecía correctamente, con `Content-Type: text/javascript` y la sitekey dentro. **Lección: no concluir "el deploy falló" por una verificación inmediata; comprobar con `Cache-Control: no-cache` y un parámetro de query antes de rehacer nada.** También conviene usar `curl --compressed`: sin ese flag, `grep` no encuentra nada dentro de una respuesta gzipeada y da un falso negativo.

**Verificación final en el navegador**: chunk correcto servido, `window.turnstile` presente, script de desafío inyectado, input `cf-turnstile-response` en el DOM y **sin error de dominio** (`110200` sería el síntoma si no estuviera autorizado). No emite token en el navegador automatizado — comportamiento correcto y esperado de Turnstile.

### ✅ Validación de Turnstile ENCENDIDA (2026-09-01)

Agregar el dominio **no** activa la protección. `billing_settings.free_trial.turnstile_required` sigue en **`false`** desde el 2026-08-06 (26 días), pese a que la documentación describía ese `false` como "una ventana de observación de 24h". El propio panel de Cloudflare lo denuncia: *"Siteverify isn't being called — the forms these widgets protect remain open to bots"*.

**Encendido a pedido del usuario, tras estas comprobaciones previas** (ninguna asumida):

1. **El código falla CERRADO**: `verifyTurnstileToken` devuelve `false` ante cualquier error (secreto ausente, red caída, respuesta malformada) — correcto, pero implica que **si el secreto fuera inválido, TODOS los registros se rechazarían**. Por eso se verificó antes.
2. **`TURNSTILE_SECRET_KEY` existe** en los secretos del proyecto (34 en total).
3. **El nombre de acción coincide en ambos lados**: el frontend envía `action="trial_signup"` y el backend lo contrasta con ese mismo valor. Si divergieran, todo token válido sería rechazado.
4. **El widget renderiza en el dominio nuevo** (verificado en navegador real, §3.3).

`UPDATE` aplicado conservando las 14 claves de `free_trial` intactas (se envió el objeto completo, no un `jsonb_set` parcial, y se verificó que ninguna clave se perdiera).

**Lo que NO se pudo verificar, y hay que decirlo**: que un token **válido** sea aceptado. Requiere que un humano resuelva el desafío — Turnstile deliberadamente no emite token a un navegador automatizado. Los intentos de prueba con token inválido tampoco llegaron a la compuerta de Turnstile: los frenó antes el chequeo de términos y luego el **límite de IP** (3/hora), lo que sí confirma que esa capa funciona.

> **Recomendación**: hacer **un registro real** desde un navegador normal para cerrar el círculo. Si fallara, el rollback es inmediato y sin redeploy:
> ```sql
> update billing_settings
> set value = jsonb_set(value, '{turnstile_required}', 'false')
> where key = 'free_trial';
> ```

**Nota de auditoría**: las 6 filas de prueba que quedaron en `trial_registration_attempts` (2026-09-02 03:18-03:19, con datos evidentemente falsos) **no se borraron a propósito** — es un registro de auditoría antiabuso y borrar filas de ahí, aunque sean propias, sentaría un mal precedente. Salen solas de la ventana del límite por IP en una hora.

### Vulnerabilidades de dependencias — cerradas (2026-09-01)

`npm audit` reportaba 2 (`browserslist` **high**, `postcss-selector-parser` **low**). Ambas **transitivas y exclusivas del toolchain de build** (no viajan al navegador del cliente ni corren en producción), así que el riesgo real era bajo: explotarlas exige controlar las entradas del build, es decir, ya tener acceso al repositorio.

Aun así se corrigieron por higiene, con `npm audit fix` **sin `--force`** (solo actualizaciones no-breaking): `browserslist` 4.25.1 → 4.28.8 y `postcss-selector-parser` 6.1.2 → 6.1.4. Solo cambió `package-lock.json`; `package.json` quedó intacto. **`npm run check` en verde** (typecheck + typecheck:functions + tests + build) y desplegado. Auditoría npm final: **0 vulnerabilidades**.

#### El hallazgo que npm audit NO veía — y era el importante

`npm audit` daba 0, pero GitHub seguía reportando alertas. La discrepancia tenía una explicación: **Dependabot también escanea `workers/onboarding-bre/requirements.txt`**, las dependencias Python del worker de onboarding, que `npm audit` no mira.

`pip-audit` sobre ese worker encontró **40 avisos, todos del mismo paquete**: `pypdf 5.9.0`. Y el propio `requirements.txt` **impedía el arreglo**: el pin era `pypdf>=5.1,<6` y todas las correcciones están en la rama 6.x.

**Este riesgo sí es real, a diferencia del de npm**: el worker parsea PDFs descargados de **sitios web públicos de los negocios** (`extract_pdf` en `app/catalog.py`), es decir, procesa entrada **no confiable**. Las vulnerabilidades de un parser de PDF sobre entrada no confiable no son teóricas.

Corregido a `pypdf>=6.16.1,<7` (6.16.1 es la versión mínima que cubre los avisos más recientes, `CVE-2026-84310/84311`). **Verificado que el salto de major no rompe nada**:
- El uso es mínimo y de API estable: `PdfReader(io.BytesIO(data))`, `.pages`, `.extract_text()` — nada de las áreas que cambiaron en 6.x.
- **30/30 tests del worker en verde** con pypdf 6.16.2 instalado.
- Prueba funcional directa de `extract_pdf`: lee un PDF válido y rechaza el caso sin texto seleccionable con el mensaje claro que los tests documentan.
- `pip-audit` final: **"No known vulnerabilities found"**.

### Lo que deliberadamente NO se hizo

- **No se desplegaron las Edge Functions**, y aquí hay una razón de peso además de la obvia. La obvia: el cambio de `resend.ts` es solo el *respaldo* del logo, y el secreto `EMAIL_ASSET_BASE_URL` (que tiene precedencia) ya está aplicado — el logo nuevo ya se usa sin redesplegar; incluso si ese secreto desapareciera, el respaldo viejo sigue devolviendo 200. **Ganancia funcional: cero.**

  **⚠️ La razón de peso — trampa verificada, no hipotética:** de las 10 funciones que importan `_shared/resend.ts`, **dos tienen `verify_jwt = False`**: `payments-onboarding-api` (v79) y `cleanup-expired-trials` (v40). Redesplegarlas **sin** el flag `--no-verify-jwt` les activaría la verificación de JWT y las rompería. `payments-onboarding-api` es la que atiende el **checkout público sin autenticar y el webhook de PayPhone** — romperla deja los pagos caídos.

  Sumado a que el usuario tiene pendiente justo el cambio de dominio en PayPhone (§3.1), tocar esa función ahora sería añadir riesgo a la superficie más crítica del sistema a cambio de nada. **Decisión: no desplegar.**

  **Para cuando sí haya que desplegarlas** (por otro cambio real), la lista completa de funciones con `verify_jwt=False` en producción es: `billing-email-webhook`, `chatwoot-label-webhook`, `cleanup-expired-trials`, `google-calendar-oauth-callback`, `marketing-api`, `onboarding-bre-api`, `payments-onboarding-api`. Todas ellas **exigen `--no-verify-jwt` al redesplegar**. `CLAUDE.md` solo documentaba dos de las siete.
- **No se redesplegó el frontend.** No se tocó `src/`; la app ya responde correctamente en el subdominio nuevo.
- **No se tocó Turnstile todavía** — se puede hacer por API con el mismo token; queda a decisión del usuario (§3.3).


---

## 5. Segunda migración: a `simplialeads.com` (2026-10-20)

El subdominio `leads.simpliaconsulting.com` que documenta el resto de este archivo **dejó de ser el
dominio de producción el 2026-10-20**. La app vive ahora en **`https://simplialeads.com`**, el
dominio raíz, y todo el correo del producto sale de `@simplialeads.com`.

**Por qué:** consolidar la marca y, sobre todo, cerrar la última señal de spam que quedaba abierta —
con la app en un dominio y el remitente en otro, los filtros veían remitente, enlaces e imagen en
tres dominios distintos. El diagnóstico completo (con los encabezados reales de un correo que cayó
en Correo no deseado de Outlook con `SCL: 5` pese a SPF/DKIM/DMARC en `pass`) está en
`docs/email/ENTREGABILIDAD_Y_SPAM.md`, que es la referencia viva del tema.

**`leads.simpliaconsulting.com` NO se apagó** y no debe apagarse: sigue enlazado al mismo Worker,
igual que el `.workers.dev`. Hay correos ya entregados cuyos botones apuntan ahí.

**Lo que este archivo daba por pendiente y ya cambió:**
- §3.3 Turnstile: resuelto para el dominio nuevo (`simplialeads.com` y `www.` añadidos al widget).
- §3.2 Grafana Faro: **sigue pendiente, y ahora con dos orígenes faltantes** —
  `leads.simpliaconsulting.com` nunca se añadió en septiembre, y ahora falta también
  `https://simplialeads.com`. La observabilidad de navegador lleva rota desde el 2026-09-01.

**Regla que se aplicó al DNS y conviene repetir:** el apex de `simplialeads.com` lleva los 3 MX de
Zoho, el SPF/DKIM de Zoho y el DKIM + `bounce.` de SES. Al enlazar el Worker **no se tocó ningún MX
ni TXT**; se verificó después que los 3 MX seguían resolviendo. Borrar uno por descuido deja al
dominio sin correo.

## 6. Auditoría de cierre y residuos (2026-10-21)

Con la migración a `simplialeads.com` ya desplegada, se auditó el repo entero buscando lo que
hubiera quedado apuntando al dominio anterior. **El resultado importa tanto por lo que se corrigió
como por lo que NO debe tocarse**, porque "limpiar dominios viejos" a ciegas rompe cosas vivas.

### 6.1 Estado verificado en vivo

| Qué | Cómo se comprobó | Resultado |
|---|---|---|
| `site_url` de Auth | Management API | `https://simplialeads.com` |
| `uri_allow_list` | Management API | nuevo + `www` + `leads.simpliaconsulting.com` + `.workers.dev` + `localhost` |
| Hook de correo de Auth | Management API | activo, apuntando a `auth-email-hook` |
| `smtp_admin_email` | Management API | `cuentas@simplialeads.com` |
| App servida | HTTP real | 200 en raíz, `www` y el host anterior |
| Logo de los correos | HTTP real | 200 en `simplialeads.com/brand/…` |
| Correo real recibido | Bandeja del usuario | de `cuentas@simplialeads.com`, bandeja principal, logo visible |

### 6.2 Lo que SÍ era residuo y se corrigió

1. **Las 8 guías de integración enlazaban al dominio anterior** (`leads.simpliaconsulting.com/integraciones`).
   Son texto que lee el cliente dentro del producto. Corregido en el **HTML fuente**
   (`docs/onboarding-cliente/guias-simples-integraciones/GUIA_*.html`) y regenerado con
   `scripts/guides/extract-guide-content.mjs` — nunca a mano sobre `src/shared/integration-guides/data/*.ts`.
2. **`SubscriptionSuspended.tsx` mostraba `soporte@simpliaconsulting.com`** al cliente como contacto.
   Pasa a `soporte@simplialeads.com`, igual que el resto del producto.

**Trampa que ese primer cambio esconde, y que habría fallado en silencio:** `GuideRichText.tsx`
decide si un enlace es *interno* comparando contra `APP_HOST`, y esa constante solo contenía
`leads.simpliaconsulting.com`. Un enlace interno se renderiza como texto resaltado (el lector ya está
dentro de la app); uno externo, como enlace que abre pestaña nueva. Si se cambiaban las guías al
dominio nuevo **sin** tocar esa constante, los enlaces a la propia app habrían empezado a sacar al
usuario a una pestaña nueva, sin ningún error. `APP_HOST` cubre ahora los **tres** hosts por los que
se sirve la app, no solo el vigente — y queda comentado ahí mismo para la próxima vez.

### 6.3 Lo que NO se toca (y por qué borrarlo sería un error)

| Referencia | Por qué se queda |
|---|---|
| `leads.simpliaconsulting.com` | **Hay correos ya enviados cuyos enlaces apuntan ahí.** Apagarlo rompe accesos reales de clientes. Es una red de seguridad, no basura. |
| `simplia-leads-saas…workers.dev` | Mismo motivo, más respaldo si fallara el dominio propio. |
| `videos.simpliaconsulting.com` | Sirve los 26 videos del Centro de Ayuda desde R2. Decisión explícita de no moverlos. |
| `n8n-padre.simpliaconsulting.com` | Es la instancia de n8n: el bot entero de todos los negocios. |
| `simpliaconsulting.com/partnernetwork` y `/api/partner-logo` | Sitio corporativo, otro producto. Fuera del alcance de este repo. |
| `justin.gomezcoello@…` y `soporte@simpliaconsulting.com` como **destinatarios** | Son buzones con persona detrás. Cambiarlos deja a Simplia sin recibir sus propias alertas. |
| Marcadores de posición `@simpliaconsulting.com` en `/admin` | Son ejemplos de correos del **staff de Simplia**, que efectivamente usa ese dominio. |

**Regla general que deja esta auditoría:** un dominio viejo no se apaga porque "ya migramos" — se
apaga cuando nada ni nadie puede seguir llegando por ahí. Mientras existan correos enviados que lo
referencien, el alias vale más vivo que limpio.

### 6.4 El dominio anterior ya redirige (hecho 2026-10-21)

`leads.simpliaconsulting.com` dejó de servir una segunda copia viva de la app: ahora devuelve un
**301 hacia `simplialeads.com`**, conservando ruta y query. Los enlaces de los correos ya enviados
siguen funcionando y aterrizan en el dominio actual, que es exactamente lo que se buscaba — no se
rompe nada y deja de haber dos copias del producto.

**Cómo, y por qué así** (`infra/legacy-redirect/`, Worker `simplia-leads-legacy-redirect`):

- **No se usó una Redirect Rule ni una Page Rule de Cloudflare**, que habría sido lo natural:
  ninguno de los tres tokens disponibles puede gestionarlas en esa zona (`Authentication error` /
  `request is not authorized` con los tres, comprobado contra la API). Si algún día se genera un
  token con permiso de *Dynamic Redirect*, la regla es más simple que un Worker y se puede migrar.
- **No se añadió el código al Worker de la app.** `simplia-leads-saas` es de **solo assets** (sin
  `main`), así que hoy no ejecuta código en ninguna petición. Meterle un `main` haría que **todas**
  las peticiones de **todos** los negocios pasaran por código nuevo: riesgo desproporcionado para
  redirigir un host heredado. Por eso es un Worker **separado**, y el de la app queda intacto.
- El dominio se reapuntó con `override_existing_origin: true` sobre
  `PUT /accounts/{acc}/workers/domains` — sin esa bandera la API responde `100116`, porque el
  hostname ya estaba tomado por el Worker de la app.

**Verificado en vivo tras el cambio**: `leads.simpliaconsulting.com/integraciones?tab=correo` → 301 a
`simplialeads.com/integraciones?tab=correo`, y los tres hosts de la app (`simplialeads.com`, `www` y
el `.workers.dev`) siguen respondiendo 200.

**Dos cosas que conviene tener presentes:**

- **Un 301 se cachea en el navegador de forma persistente.** Si alguna vez hubiera que volver a
  servir la app en ese host, revertir el Worker **no bastaría** para los navegadores que ya guardaron
  la redirección. Se asume a propósito: la mudanza es definitiva.
- **`https://leads.simpliaconsulting.com/**` se deja en el `uri_allow_list` de Supabase Auth.** Ya no
  debería recibir ningún retorno de OAuth, pero quitarlo no aporta nada y sí podría romper un flujo
  en vuelo. Es configuración inerte, no basura.

### 6.5 Verificación end-to-end con un registro real (2026-10-21)

Cerrado el último punto que quedaba sin prueba empírica. Un registro **real y completo** desde
`simplialeads.com/register`, con un correo que nunca había tenido cuenta:

| Paso | Evidencia |
|---|---|
| Registro aceptado | `trial_registration_attempts` → `outcome: accepted`, 06:44:33 UTC |
| **Turnstile funcionando en el dominio nuevo** | `turnstile_required = true` + `accepted`: si el token no se hubiera validado, el resultado habría sido `turnstile_failed` |
| Correo de confirmación | Recibido en **bandeja principal**, remitente `SimpliaLeads`, asunto «Confirma tu correo para activar la cuenta» |
| Correo confirmado | `auth.users.email_confirmed_at` 40 s después del registro |
| Negocio creado | `organizations` → «test brad»; `organization_trials.status = onboarding` |
| Plazo de onboarding | `onboarding_due_at = 2026-10-28`, coincide con el aviso que muestra la app |
| Reloj de la prueba | `trial_started_at = null` \u2014 correcto: arranca al activar Chatwoot, no al registrarse |
| Wizard operativo | `simplialeads.com/configuracion-inicial` → «Nombra tu proyecto» |

**Esto valida de una sola pasada** el dominio nuevo, Turnstile, el hook de correo de Auth, el
remitente `cuentas@simplialeads.com`, la entregabilidad a bandeja principal, el enlace de
verificación y el arranque del onboarding.

Salud general comprobada el mismo momento: **0 cron sin latido o con fallos**, **0 errores de n8n en
24 h**, **0 pagos por revisar**, y la base de datos al **20,6 %** de su límite (103 MB de 500 MB) —
muy lejos del 47 % de finales de septiembre, gracias a la barrida de retención.

## 7. El host de pruebas: `pruebas.simplialeads.com` (2026-12-09)

La app de pruebas vive en `https://pruebas.simplialeads.com` y la sirve **otro Worker**,
`simplia-leads-saas-pruebas` (`wrangler.staging.jsonc`), en la misma cuenta y la misma zona. No
cambia nada de producción. Cómo se compila y se publica: `docs/operacion/ENTORNO_DE_PRUEBAS.md` §13.

- **DNS:** lo crea wrangler la primera vez que publica (`custom_domain: true`), como un registro
  más de la zona. No toca el apex, sus MX ni sus TXT.
- **Lo que valida el hostname, como en las dos migraciones**, lo hace el dueño (lista de la Fase 2):
  - Turnstile: agregar `pruebas.simplialeads.com` al widget;
  - Grafana Faro: agregar `https://pruebas.simplialeads.com` a los orígenes permitidos;
  - PayPhone: una app aparte, en modo «Prueba», con este dominio.

  Sin ellos, cada uno falla en silencio, como pasó aquí dos veces.
- **Supabase Auth:** el `site_url` y el `uri_allow_list` del **proyecto de pruebas**. Los de
  producción no cambian.
- **Sin `.workers.dev`:** a diferencia de producción, que lo conserva como alias para los correos
  ya enviados, pruebas no tiene correos viejos que lo necesiten.
- **`npm run deploy:prod` comprueba `https://simplialeads.com`.** Antes pedía
  `leads.simpliaconsulting.com`, que solo redirige, y pasaba siguiendo el 301.

## 8. «Not secure» en el navegador: la zona no fuerza HTTPS (2026-12-22)

**Síntoma:** Chrome marca «Not secure» en `pruebas.simplialeads.com/login`.

**No es el certificado.** Los dos hosts presentan un certificado válido (`curl --max-time 25` contra
`https://simplialeads.com/login` y `https://pruebas.simplialeads.com/login`: `200` con
`ssl_verify_result = 0`). Lo que falla es lo contrario de lo que parece: **la zona también responde
por `http://`, con `200` y sin redirigir**, así que el navegador que entra sin escribir `https://`
se queda en texto plano y lo dice. Comprobado el 2026-12-22 en los dos, y en los dos devolvía la
página de inicio de sesión completa.

Es grave en producción, no solo en pruebas: la pantalla donde el cliente escribe su contraseña se
estaba sirviendo por HTTP a quien llegara así.

**El arreglo son dos capas, y hacen falta las dos:**

1. **«Always Use HTTPS» en la zona `simplialeads.com`** (lo hace el dueño, Cloudflare → la zona →
   SSL/TLS → Edge Certificates → *Always Use HTTPS* = On). Un solo interruptor cubre el apex, `www`
   y `pruebas`, porque las tres están en la misma zona. Es lo único que protege la **primera**
   visita. **El token de `wrangler` no sirve**: es OAuth con alcance `user`, `offline_access` y
   `k2.*`, sin permisos de zona, así que desde la sesión no se puede aplicar.
2. **HSTS, en el repo:** `public/_headers`, que Vite copia a `dist/` y a `dist-staging/` y que
   Cloudflare Workers Static Assets aplica a toda respuesta de los dos Workers
   (`Strict-Transport-Security: max-age=31536000; includeSubDomains`, más `X-Content-Type-Options` y
   `Referrer-Policy`). A partir de la primera visita por HTTPS, el navegador ya nunca intenta HTTP.

**Sin `preload`, a propósito:** la lista precargada de los navegadores es, en la práctica,
irreversible, y dejaría sin salida a cualquier subdominio de `simplialeads.com` que algún día
tuviera que servirse por HTTP.

**Cómo se comprueba que quedó:** `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n'
http://simplialeads.com/login` debe devolver `301` hacia `https://…`, y la respuesta por HTTPS debe
traer la cabecera `strict-transport-security`.

### 8.1 Cerrado y verificado (2026-12-22)

El dueño encendió «Always Use HTTPS» el mismo día. Comprobado en vivo sobre los **tres** hosts de la
zona, con la ruta de inicio de sesión, que era la expuesta:

| Host | `http://…/login` |
|---|---|
| `simplialeads.com` | `301` → `https://simplialeads.com/login` |
| `www.simplialeads.com` | `301` → `https://www.simplialeads.com/login` |
| `pruebas.simplialeads.com` | `301` → `https://pruebas.simplialeads.com/login` |

Las dos capas están puestas: el `301` del borde cubre la primera visita y el HSTS de `public/_headers`
las siguientes. **Ya no queda ningún host de la zona sirviendo la pantalla de contraseña por HTTP.**
