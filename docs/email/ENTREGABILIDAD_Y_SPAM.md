# Entregabilidad: por qué un correo cae en "Correo no deseado" y qué lo arregla

**Creado:** 2026-10-20 · **Estado:** vivo · Complemento de `docs/email/MIGRACION_RESEND_A_SES.md`.

Caso real que originó este documento: el correo `AUTH-CONFIRMATION` ("Confirma tu correo para
activar la cuenta") enviado el 16-oct-2026 a una cuenta `@outlook.es` aterrizó en Correo no
deseado. Los encabezados completos se analizaron y están resumidos abajo.

## 1. Lo primero: NO era un problema de autenticación

Los encabezados reales del correo que cayó en spam:

```
spf=pass (sender IP is 23.251.226.12) smtp.mailfrom=bounce-ses.simpliaconsulting.com
dkim=pass header.d=simpliaconsulting.com ; dkim=pass header.d=amazonses.com
dmarc=pass action=none header.from=simpliaconsulting.com
compauth=pass reason=100
X-Microsoft-Antispam: BCL:0
X-MS-Exchange-Organization-SCL: 5     <-- aquí está el veredicto
X-Microsoft-Antispam-Mailbox-Delivery: ... dest:J ... RF:JunkEmail
```

**Todo lo criptográfico pasa**: SPF, las dos firmas DKIM, DMARC y `compauth`. `BCL:0` dice que
Microsoft ni siquiera lo considera correo masivo. Y aun así `SCL: 5`.

En la escala de Microsoft, `SCL` −1/0/1 = limpio y **5-6 = spam** (acción por defecto: mover a
Correo no deseado). Como la autenticación va perfecta, ese 5 sale de **heurísticas de contenido +
reputación del remitente**, no de DNS. Cualquier rato invertido en "revisar el SPF/DKIM" es rato
perdido: ya están bien.

## 2. Causas reales, ordenadas por impacto

### (A) La imagen del correo se servía desde `*.workers.dev` — CORREGIDO 2026-10-20

El correo traía:

```html
<img src="https://simplia-leads-saas.gerencia-49f.workers.dev/brand/simplia-email-wordmark.png">
```

`workers.dev` es un subdominio gratuito y compartido de Cloudflare, de los más abusados para
phishing; los filtros de Microsoft lo castigan fuerte. Encima Outlook bloqueó la imagen, así que
el cliente vio el correo roto, con el texto alternativo "Simplia" — lo cual **refuerza** la
sospecha de phishing para el humano y para el filtro.

**Era una deriva de despliegue, no una decisión.** El archivo del repo
(`supabase/templates/email/auth-email-templates.mjs`) ya decía
`ASSET_BASE_URL = "https://leads.simpliaconsulting.com"` desde la migración de dominio del
2026-09-01, pero **las 13 plantillas vivas en Supabase Auth nunca se volvieron a desplegar**, así
que GoTrue siguió mandando el HTML viejo durante ~7 semanas. Verificado contra la API de
configuración de Auth antes y después.

Arreglado el 2026-10-20 con `node scripts/deploy-auth-email-brand-v2.mjs apply` (snapshot previo
guardado en `tmp/email-brand-v2/`, reversible con `rollback <snapshot.json>`). Verificación
posterior contra la config viva: **0 plantillas con `workers.dev`, 13 con el dominio propio**.

**Lección para la próxima migración de dominio:** cambiar `ASSET_BASE_URL` en el repo NO cambia
nada en producción. Las plantillas de GoTrue viven en la configuración del proyecto Supabase y hay
que re-aplicarlas a mano con ese script. Lo mismo vale para `EMAIL_ASSET_BASE_URL` (secreto, lo
usa `_shared/ses-email.ts` para los correos propios).

### (B) El enlace de confirmación apuntaba a `http://localhost:8080`

```
.../auth/v1/verify?token=...&type=signup&redirect_to=http://localhost:8080/login
```

Un enlace que redirige a `localhost` **por HTTP sin cifrar** es exactamente el patrón que los
filtros marcan como redirección abierta / sospechosa.

**Origen:** `AuthContext.tsx` arma `emailRedirectTo: ${window.location.origin}/login`, o sea toma
el origen del navegador donde se registró la persona. Ese correo salió de un registro hecho desde
el servidor de desarrollo local, y Supabase lo aceptó porque `http://localhost:8080/**` está en el
`uri_allow_list` del proyecto **de producción**.

`SITE_URL` sí está correcto (`https://leads.simpliaconsulting.com`), así que **un registro real
desde producción no tiene este problema**. Pero cada registro de prueba hecho desde localhost
manda un correo con pinta de phishing desde el dominio real, y eso **sí erosiona la reputación del
dominio** aunque sea una prueba interna.

**Regla operativa:** las cuentas de prueba se registran en `https://leads.simpliaconsulting.com`,
nunca desde `npm run dev`, salvo que el dev apunte a un proyecto Supabase distinto.

### (C) Los correos de Auth no llevan parte de texto plano

El correo que cayó en spam es `Content-Type: text/html; charset=UTF-8` a secas — **una sola parte,
sin `multipart/alternative`**. Un HTML sin alternativa en texto es señal clásica de spam.

Esto **no es un bug nuestro y no se puede arreglar editando la plantilla**: GoTrue arma su propio
MIME y solo admite HTML. Los correos que manda la aplicación por su cuenta
(`_shared/ses-smtp.ts`) **sí** construyen `multipart/alternative` con su parte de texto, así que
los correos de facturación/soporte/reportes salen mejor puntuados que los de Auth por diseño.

**Arreglo de fondo (no implementado):** usar el *Send Email Hook* de Supabase Auth para que los
correos de Auth también pasen por `sendSimpliaEmail()` y hereden texto plano, remitente por rol y
el mismo renderizador. Es un proyecto aparte, no un parche.

### (D) Ningún enlace del correo vive en el dominio que firma

El `From` es `cuentas@simpliaconsulting.com`, pero el botón va a `imfgvtcqisknzuyzhsur.supabase.co`
y la imagen iba a `workers.dev`. Cero enlaces en `simpliaconsulting.com`. Microsoft penaliza esa
desalineación entre dominio remitente y dominios enlazados.

La imagen ya quedó alineada con (A). El enlace de verificación lo impone Supabase y solo se
resolvería con un dominio personalizado de Auth (`auth.simpliaconsulting.com`), que es una
configuración avanzada/de pago de Supabase — pendiente, no bloqueante.

### (E) Reputación nueva: SES lleva 13 días enviando este dominio

La migración Resend→SES fue el 2026-10-07. Para Microsoft, el remitente es **nuevo**: IP distinta
(pool compartido de SES, `23.251.226.12`), `MAIL FROM` distinto (`bounce-ses.simpliaconsulting.com`,
subdominio recién creado) y firma DKIM con selectores nuevos. Un remitente desconocido con volumen
bajo arranca con desconfianza por defecto.

**Esta parte sí mejora sola con el tiempo**, pero solo si el contenido deja de dar señales malas y
si hay interacción positiva real. Si los correos siguen cayendo en spam y nadie los rescata, la
reputación se consolida *mala* y deja de mejorar.

**Lo que acelera la mejora:** marcar "No es correo no deseado" en los que ya cayeron (el botón que
sale en el propio Outlook), y añadir `cuentas@simpliaconsulting.com` a contactos en las cuentas de
prueba. No es cosmético: Microsoft pondera mucho la señal del usuario.

### (F) DMARC está en `p=none` y sin reportes

```
_dmarc.simpliaconsulting.com  TXT  "v=DMARC1; p=none;"
```

Es el mínimo absoluto: no exige nada y **no pide reportes** (`rua=`), así que no hay ninguna
visibilidad de quién manda correo en nombre del dominio ni de cómo lo tratan los receptores.
Para los filtros, un dominio con `p=none` pelado es un dominio que su dueño no vigila.

**Siguiente paso recomendado, en este orden** (no saltarse el primero — el dominio también manda
el correo corporativo por Google Workspace y endurecer a ciegas puede cuarentenar correo legítimo):

1. Añadir reportes sin cambiar la política:
   `v=DMARC1; p=none; rua=mailto:dmarc@simpliaconsulting.com; fo=1;`
2. Observar 2-4 semanas que todo lo legítimo (Google Workspace + SES) alinea.
3. Recién ahí subir a `p=quarantine; pct=25` y escalar.

**No se puede aplicar desde aquí:** el token de Cloudflare disponible es de solo lectura de DNS
(`403` al escribir, ya documentado en `CLAUDE.md`). Hay que pegarlo a mano o generar un token con
`Zone.DNS:Edit`.

### (G) El destinatario es Outlook de consumidor

`@outlook.es` / `@hotmail` / `@live` usan el filtro de consumidor de Microsoft, el más agresivo de
la industria con remitentes nuevos — bastante más que Gmail o que Google Workspace. El mismo correo
puede entrar perfecto en Gmail y caer en Junk en Outlook el mismo día. **Probar entregabilidad solo
contra Outlook da una lectura pesimista**; hay que mirar los dos.

## 3. Entonces, ¿es aleatorio? ¿se arregla solo?

- **Aleatorio no es.** Cada factor de arriba es determinista y medible en los encabezados.
- **Solo se arregla a medias.** (E) mejora con el tiempo; (A)-(D) y (F) **no mejoran nunca solos** —
  son contenido y configuración. El (A), que era el peor, ya está corregido.
- **Lo que varía** es el umbral: con reputación nueva, cualquier señal menor basta para cruzar a
  `SCL 5`. Con reputación asentada, esa misma señal menor ya no alcanza. Por eso el mismo correo
  "a veces" llega bien: no es azar, es el margen.

## 4. Cómo verificar de verdad (sin adivinar)

1. Manda el correo a una cuenta real y abre **"Ver origen del mensaje"**.
2. Busca `X-MS-Exchange-Organization-SCL` (Microsoft) o `spf=`/`dkim=`/`dmarc=` (Gmail).
   - `SCL` ≤ 1 → bandeja principal. `SCL` ≥ 5 → Junk.
3. Si `spf`/`dkim`/`dmarc` dicen `pass` y aun así cae en spam, **no toques DNS**: es contenido o
   reputación, y la lista de arriba es por dónde empezar.
4. Herramienta externa útil y gratuita: enviar el correo a una dirección de `mail-tester.com` y
   leer el desglose numérico.

## 5. Consolidación en `simplialeads.com` (2026-10-20)

Decisión del usuario: **todo el producto pasa a `simplialeads.com`** — la app al dominio raíz y el
correo saliente a `@simplialeads.com`. Eso cierra de raíz la causa (D): remitente, enlaces e imagen
quedan en **el mismo dominio**, que es la alineación máxima que un filtro puede ver.

Lo que se hizo, en el orden en que se hizo (el orden importa):

1. **Turnstile primero.** Se añadieron `simplialeads.com` y `www.simplialeads.com` al widget
   "SimpliaLeads Free Trial" **antes** de publicar el dominio. Con `turnstile_required = true`, un
   hostname no registrado rompe el registro de negocios **sin ningún error visible**. La sitekey no
   cambió, así que no hizo falta reconstruir el frontend por esto.
2. **Dominio al Worker.** `simplialeads.com` (apex) enlazado a `simplia-leads-saas`. Cloudflare crea
   el registro solo. Verificado inmediatamente: app 200, wordmark 200, deep link 200, **los 3 MX de
   Zoho intactos** y `leads.simpliaconsulting.com` sigue sirviendo la app (hay correos ya enviados
   que enlazan ahí; apagarlo rompería accesos reales).
3. **Supabase Auth**: `site_url` → `https://simplialeads.com`, el host nuevo añadido al
   `uri_allow_list` conservando los anteriores, y `smtp_admin_email` → `cuentas@simplialeads.com`.
4. **Código**: `ROLE_DEFAULT_ADDRESS` completo a `@simplialeads.com` + rol nuevo `account`;
   `DEFAULT_ASSET_BASE_URL` y el `helo` de SMTP al dominio nuevo; los 5 pies de cobranza; el
   generador del catálogo (que además arrastraba un remitente inexistente,
   `facturacion@notificaciones.simpliaconsulting.com`); y el wordmark incrustado en los generadores
   de n8n.
5. **Fuga corregida de paso**: `support-api` imprimía `justin.gomezcoello@simpliaconsulting.com`
   —una dirección personal— **en el pie de los correos al cliente**. Ahora hay dos constantes
   separadas: `SUPPORT_PUBLIC_EMAIL` para la copia visible y `SUPPORT_EMAIL_FALLBACK` para el
   destinatario interno, que sigue siendo el buzón real.
6. **Send Email Hook de Auth** (ver §2.C): nueva Edge Function `auth-email-hook`.
7. **Verificación antes de desplegar**: sonda SMTP real contra SES (`MAIL FROM` sin `DATA`, no envía
   nada) — **6/6 remitentes nuevos autorizados**.
8. **Despliegue**: las 14 funciones que empaquetan el código de correo, leyendo el `verify_jwt` vivo
   de cada una para no voltear ninguna bandera; las 13 plantillas de Auth; y el frontend.
9. **DMARC con reportes** en `simplialeads.com`:
   `v=DMARC1; p=none; rua=mailto:dmarc@simplialeads.com; fo=1;`
10. **Marketing**: alta de `marketing@simplialeads.com` (verificado por la sonda), la única campaña
    que usaba el remitente viejo era un borrador de prueba y se reapuntó; el remitente viejo queda
    como no verificado — **no se borró**, para no romper el historial ni claves foráneas.

### El hook de Auth, probado antes de activarlo

Orden deliberado: desplegar → probar con cargas firmadas a mano → **recién entonces** activar. Si se
activa un hook roto, nadie puede registrarse.

- Firma inválida → **401**. Acción desconocida → **400**. Tres envíos reales (`signup`, `recovery`,
  `reauthentication`) → **200**.
- Y después, la prueba que de verdad cuenta: un `POST /auth/v1/recover` real, para que **GoTrue**
  llamara al hook con **su propia** firma. El log de la función lo confirma:
  `auth-email-hook: AUTH-RECOVERY enviado (recovery) id=010f01a15ace4347-…`.

## 6. Estado de los pendientes

| # | Acción | Estado |
|---|---|---|
| A | Plantillas de Auth sin `workers.dev` | **Hecho 2026-10-20** |
| B | No registrar cuentas de prueba desde `localhost` | Regla operativa vigente |
| C | Texto plano en los correos de Auth | **Hecho**: `auth-email-hook` activo |
| D | Remitente, enlaces e imagen en el mismo dominio | **Hecho**: todo en `simplialeads.com` |
| E | Reputación SES del dominio nuevo | Arranca sin historial; mejora con el tiempo |
| F | DMARC con `rua` en `simplialeads.com` | **Hecho 2026-10-20** |
| F2 | DMARC con `rua` en `simpliaconsulting.com` | **Pendiente a propósito**: esa zona lleva el correo corporativo y otros productos, fuera del alcance de este repo |
| G | Subir a `p=quarantine` | **Detenido por decisión del usuario (2026-10-20)**: no se invierte más en DMARC por ahora |
| H | Grafana Faro: añadir el origen nuevo | **Hecho 2026-10-20 por el usuario** |
| I | PayPhone: autorizar el dominio nuevo | **Lo hace el usuario en su panel** (ver abajo) |
| J | `www.simplialeads.com` | **Hecho 2026-10-20** |
| K | Turnstile probado en vivo desde el dominio nuevo | Pendiente: exige un correo genuinamente nuevo (ver §7) |
| M | Permisos explícitos para PostgREST (cambio del 30-oct) | **Hecho 2026-10-20**, migración `20261020120000` (ver §8) |
| L | Protección de contraseñas filtradas en Auth | **Descartado por ahora**: exige plan Pro (~$25/mes); `/admin` ya tiene MFA obligatorio (ver §9) |

### A dónde van de verdad los reportes DMARC

El primer intento apuntó `rua` a `dmarc@simplialeads.com`, **que no existe** — los buzones de ese
dominio no tienen a nadie detrás. Un `rua` a una dirección inexistente es decorativo: los informes
rebotan y nadie los lee.

Corregido el mismo día: los reportes van a `justin.gomezcoello@simpliaconsulting.com`, un buzón
real. Como está en **otro dominio**, la norma DMARC exige una autorización explícita en el dominio
que reporta, o los receptores descartan los informes en silencio:

```
simplialeads.com._report._dmarc.simpliaconsulting.com   TXT   "v=DMARC1"
```

Ese registro **ya está creado**. Si algún día cambia la dirección de `rua` a otro dominio, hay que
crear el registro equivalente o los reportes dejan de llegar sin ningún aviso.

**Decisión del 2026-10-20: aquí se para.** El usuario decidió no invertir más en DMARC por ahora. Los
registros que ya existen se quedan como están (`p=none` con `rua`, más la autorización cruzada), que
es la postura inofensiva: recogen información y no rechazan nada. **No se subirá a `p=quarantine`**
hasta que alguien lo pida explícitamente, y no queda como tarea pendiente de nadie.

### `www.simplialeads.com`

Enlazado al mismo Worker (sirve la app, no redirige) y añadido al `uri_allow_list` de Auth — sin eso
último, quien entrara por `www` no podría iniciar sesión. También está en el widget de Turnstile.

### PayPhone — lo único que exige el panel del comercio

**El código arma la URL de retorno de PayPhone con `APP_BASE_URL`**
(`${appBaseUrl}/checkout/status/${token}` en `payments-onboarding-api`), y ese secreto cambió a
`https://simplialeads.com` en esta migración. PayPhone valida que ese dominio esté autorizado en el
panel del comercio, así que **si no se actualiza ahí, los pagos con tarjeta fallan**. No se puede
hacer por API: es el panel de PayPhone.

En *Editar Aplicación* → "Simplia Leads Web (Producción)":
- **Dominio web**: añadir `https://simplialeads.com` conservando los existentes.
- **Url de respuesta**: `https://simplialeads.com/checkout/status`

Esto ya estaba señalado como crítico en `docs/operacion/MIGRACION_DOMINIO_SIMPLIALEADS.md` §3.1 para
la migración anterior, y **se repite con cada cambio de dominio**. Que `APP_BASE_URL` se pueda
cambiar con un comando mientras el panel del proveedor requiere un humano es justo la clase de
desfase que rompe cobros sin que nadie se entere hasta que un cliente no puede pagar.

### Grafana Faro

Resuelto el 2026-10-20: el usuario añadió `https://simplialeads.com` a *Allowed origins* de la app
`simplialeads-frontend`, junto con `leads.simpliaconsulting.com`, que **nunca se había añadido**
desde la migración de septiembre — es decir, la observabilidad de navegador llevaba rota desde
entonces sin que nada lo señalara.

### Nota sobre la reputación

`simplialeads.com` **no tenía historial de envío por SES**: sí manda correo humano por Zoho, pero
para los filtros la combinación dominio + SES es nueva. Al principio puede empeorar antes de
mejorar. El volumen es bajo, así que no hace falta warm-up escalonado — pero sí ayuda marcar "No es
correo no deseado" en los que caigan, porque Microsoft pondera mucho esa señal.

## 7. Evidencia de cierre (2026-10-20)

Lo que de verdad valida la migración no es que el código compile, sino un correo recibido. Verificado
por el usuario en su propia bandeja, el mismo día:

- **Remitente correcto**: el correo llegó de `cuentas@simplialeads.com` — es decir, el rol `account`
  nuevo y el hook de Auth funcionando en producción, no las plantillas de GoTrue.
- **Bandeja principal, no Correo no deseado** — el síntoma que abrió toda esta investigación.
- **El logo se renderiza**, servido ya desde `simplialeads.com` (el `workers.dev` que Outlook
  bloqueaba quedó atrás).
- **Recuperación de contraseña completa de punta a punta**: el enlace del correo verificó y dio
  acceso al dashboard. Ese es el segundo camino del hook, distinto del de registro.

Con eso quedan probados en vivo los cuatro puntos que el plan listaba como verificación crítica:
remitente, entregabilidad, assets del dominio nuevo y el hook en sus dos rutas.

### Lo único que sigue sin prueba empírica: Turnstile

La configuración está verificada por los dos lados — el hostname nuevo está en el widget (consultado
por API) y **no hay ninguna lista blanca de dominios en el código**: `_shared/turnstile.ts` solo
valida `success` y `action`, nada de hostname. Pero no se ha completado todavía un registro real
desde `simplialeads.com`, porque hace falta un correo genuinamente nuevo: el registro corta por
"correo ya existente" **antes** de llegar a la validación de Turnstile, así que un correo reutilizado
no prueba nada en absoluto.

### Avisos de Supabase revisados el mismo día

Dos correos de la plataforma llegaron durante esta migración y conviene dejar constancia de que se
revisaron, para que nadie los persiga de nuevo:

- **"New tables in `public` need grants from October 30"** — es un cambio hacia adelante: las tablas
  nuevas dejarán de recibir permisos automáticos para `anon`/`authenticated`. Comprobado contra la
  base: de todas las tablas con políticas RLS para `authenticated`, **solo una no tiene permisos**,
  `public.cron_job_heartbeats`, y su política es letra muerta — el único lector real es
  `internal-admin-api` con `service_role`. No hay nada roto hoy. **Consecuencia para el futuro**: una
  migración que cree una tabla destinada a lectura directa por PostgREST tendrá que incluir su
  `grant` explícito; la política RLS sola ya no basta.
- **Avisos de seguridad del linter** — los 112 `rls_enabled_no_policy` son por diseño (tablas de
  `bre`/`cw` a las que solo entra `service_role`), y los `security_definer` expuestos son los helpers
  que este repo documenta con su propio guardado interno. El único hallazgo accionable de verdad es
  **"Leaked password protection disabled"**: Supabase puede contrastar contraseñas contra
  HaveIBeenPwned y está apagado. Es un interruptor en la configuración de Auth, sin coste, y vale
  encenderlo — queda anotado como pendiente menor.

## 8. Los buzones de `@simplialeads.com` no existen (corrección, 2026-10-20)

Este documento y `CLAUDE.md` decían que el apex de `simplialeads.com` "lleva el correo humano de ese
dominio por Zoho". **Los registros existen, el correo no.** Verificado en el DNS real:

```
simplialeads.com   MX    10 mx.zoho.com / 20 mx2.zoho.com / 50 mx3.zoho.com
simplialeads.com   TXT   "v=spf1 include:zohomail.com ~all"
simplialeads.com   TXT   "zoho-verification=..."  (×2)
```

El dominio está **delegado** a Zoho, pero el usuario confirma que **no hay ninguna cuenta creada
ahí**: ni `cuentas@`, ni `soporte@`, ni ninguna otra. Así que un cliente que responda a cualquiera de
los 6 remitentes no "cae en un buzón que nadie revisa" — es que no hay buzón. Aceptado a propósito.

Dos consecuencias prácticas:

- **Los MX siguen sin poder borrarse.** Que no haya buzón no los vuelve prescindibles: si mañana se
  crea una cuenta en Zoho, el camino ya está puesto, y quitarlos no mejora nada.
- **`justin.gomezcoello@simpliaconsulting.com` no tiene NADA que ver con Zoho.** Es otro dominio, con
  su propio proveedor. Es el buzón real al que llegan los informes DMARC y las alertas internas, y
  es el único de los que aparecen en esta documentación con una persona detrás.

## 9. Permisos explícitos para PostgREST (cambio del 30 de octubre)

Supabase avisó de que, desde el **30-oct-2026**, una tabla nueva en `public` deja de recibir permisos
automáticos para `anon`/`authenticated`. Hasta ahora los heredaba de los DEFAULT PRIVILEGES del
proyecto, así que bastaba con crear la política RLS. Desde esa fecha, **una política sin su `grant` es
letra muerta**: PostgREST responde `permission denied for table ...` aunque la política sea correcta.

Auditada la base entera, **una sola tabla tenía el hueco**: `public.cron_job_heartbeats`. Su política
`cron_job_heartbeats_platform_admin_read` nunca llegó a usarse, porque el panel de `/admin` lee esa
tabla por `internal-admin-api` con `service_role`, que se salta la RLS. Corregido en la migración
`20261020120000_postgrest_explicit_grants.sql`: ahora la política significa lo que dice, sin abrir
nada (la RLS sigue restringiendo a `platform_admin`). Reauditado después: **cero tablas sin grant**.

**Regla desde ahora, para toda migración futura:** una tabla pensada para leerse o escribirse por
PostgREST necesita su `grant` explícito además de su política. La política dice QUÉ FILAS ve cada
quien; el grant dice si puede mirar la tabla siquiera — hacen falta las dos. Una tabla que solo toca
`service_role` (todo `bre`, buena parte de `cw`) **no necesita grant**, y su ausencia no es un
descuido: es lo correcto.

La consulta para reauditar, si hace falta comprobarlo otra vez:

```sql
with pol as (
  select distinct schemaname, tablename from pg_policies
  where schemaname in ('public','cw','bre')
    and ('authenticated' = any(roles) or 'public' = any(roles) or 'anon' = any(roles))
)
select p.schemaname, p.tablename
from pol p
left join information_schema.role_table_grants g
  on g.table_schema = p.schemaname and g.table_name = p.tablename and g.grantee = 'authenticated'
group by 1, 2
having coalesce(string_agg(distinct g.privilege_type, ','), '') = '';
```

**El otro aviso de seguridad de Supabase no requiere acción**: los 112 `rls_enabled_no_policy` son
por diseño (tablas a las que solo entra `service_role`) y los `security_definer` expuestos son los
helpers que este repo ya documenta con su propio guardado interno.

Queda **"Leaked password protection disabled"**, que conviene entender bien porque el aviso induce a
error. Es la opción que contrasta la contraseña elegida contra la base de *Pwned Passwords* de
HaveIBeenPwned y la rechaza si aparece en una filtración conocida — defensa contra *credential
stuffing*, no contra contraseñas "débiles": una clave larga y con símbolos puede estar igual de
quemada. Solo actúa al registrar o cambiar contraseña, y la clave nunca sale del servidor (esa API
funciona por k-anonimato: viajan los primeros caracteres del hash, nunca la contraseña).

**Corrección (2026-10-20): NO es un interruptor sin coste.** Una versión previa de este documento lo
decía, y es falso. La documentación de Supabase lo limita explícitamente — *"Leaked password
protection is available on the Pro Plan and above"* — y esta organización está en **plan Free**
(verificado en vivo: `plan: free`, `tier_free`). **Encenderlo exige subir a Pro (~$25/mes)**; el
linter lo reporta igual, sin decir que no aplica al plan actual.

**Decisión: se deja apagado.** La superficie crítica — `/admin`, con acceso a todos los negocios —
ya exige **MFA obligatorio**, que protege más que esto: con la contraseña robada pero sin el TOTP no
se entra. Para las cuentas de negocio es una mejora real pero no urgente. El momento natural para
retomarlo es cuando se suba a Pro por otro motivo; ese día se enciende de paso, sin coste incremental.

**Corrección (2026-10-21):** una versión previa de este párrafo daba por hecho que esa subida a Pro
era inminente «porque la base está contra el límite de 500 MB». **Ya no es cierto**: medido en vivo,
la base está al **20,6 %** (103 MB de 500 MB) — la barrida de retención de
`docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md` hizo su trabajo y liberó más de la mitad. No
hay ninguna presión para subir de plan, así que esto puede quedarse apagado indefinidamente.
