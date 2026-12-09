# Auditoría WAF y protecciones equivalentes — SimpliaLeads

**Fecha de corte:** 2026-08-24  
**Modo:** auditoría de solo lectura; no se implementó, desplegó, eliminó, rotó ni habilitó nada  
**Alcance:** SPA de producción, Cloudflare Workers, Supabase Auth/PostgREST/Storage/Edge Functions, Worker BRE, Railway/Chatwoot, n8n y backup ingest/R2  
**Clasificación:** uso interno de gerencia y equipo técnico; este documento no contiene secretos

## 1. Resumen ejecutivo

### ¿Tenemos WAF hoy? **Parcial**

SimpliaLeads tiene protección perimetral parcial, pero no hay evidencia suficiente para afirmar que exista un WAF explícitamente configurado sobre todas las superficies de producción.

Hechos comprobados:

- La SPA pública y el Worker de backups responden desde `*.workers.dev` y atraviesan el edge de Cloudflare. Esto aporta la mitigación DDoS automática de Cloudflare y la protección inherente de la plataforma Workers.
- El repositorio no declara una zona/dominio propio, Managed Rules, reglas WAF, rate limiting, reglas por país/IP, Bot Fight Mode, Access, API Shield ni reglas de firewall. `wrangler.jsonc` sirve únicamente activos estáticos y `wrangler.backup.jsonc` mantiene el backup ingest en `workers_dev`.
- El token de consulta suministrado fue rechazado por la API de Cloudflare como **Invalid API Token** el 2026-08-24. Por tanto, no fue posible confirmar en vivo reglas creadas manualmente en el panel, dominios/rutas, modo bot o configuración WAF. No se presume que existan.
- La SPA usa directamente el proyecto `*.supabase.co` para Auth, PostgREST, Storage y Edge Functions (`src/lib/supabase.ts:8-9,63-77`). Un WAF aplicado solo al Worker frontal **no inspecciona ni bloquea** esas llamadas. Supabase aparece detrás de infraestructura de Cloudflare en la prueba HTTP, pero esa protección pertenece a Supabase, no es una zona ni un WAF controlable por Simplia.
- Railway/Chatwoot y n8n son superficies separadas. Tampoco quedan protegidas automáticamente por el Worker que sirve la SPA.
- Turnstile está implementado y valida server-side, pero la documentación del proyecto indica `turnstile_required=false`; mientras permanezca desactivado no es un control efectivo. No se pudo confirmar en vivo la configuración del widget.
- La arquitectura de aislamiento multiempresa es sustancialmente mejor que un simple filtro perimetral: RLS, `organization_id`, claves compuestas, resolución de webhook por integración y el `view-as` acotado reducen de forma real el riesgo cross-tenant. Un WAF no sustituye estos controles.

### Decisión recomendada

No comprar Cloudflare Pro/Business todavía como primera acción. Antes deben cerrarse los controles de aplicación que ningún WAF corrige:

1. Bloquear la aprobación PayPhone Cajita basada en resultado del navegador cuando no exista confirmación server-side.
2. Convertir `chatwoot-proxy` de passthrough genérico a una allowlist de rutas, métodos y roles.
3. Añadir ventana anti-replay y deduplicación fuerte al webhook Chatwoot.
4. Aplicar rate limits e idempotencia por acción en las Edge Functions públicas; activar Turnstile de forma gradual en registro/prueba y en Supabase Auth.
5. Llevar la SPA a un dominio propio administrado en una zona Cloudflare y activar primero los controles gratuitos/incluidos, con observación antes de bloquear.

Después de medir tráfico y falsos positivos, Cloudflare Pro puede justificarse por reglas administradas más amplias; hoy no hay evidencia que justifique Business o Enterprise.

Tampoco se recomienda interponer apresuradamente un reverse proxy propio delante de todo Supabase: Auth, refresh de sesiones, Storage, Realtime, CORS y los headers `view-as` forman contratos sensibles. Primero deben usarse los límites/controles soportados por Supabase y los controles de aplicación; cualquier gateway adicional requiere diseño y pruebas específicas.

## 2. Alcance, método y limitaciones

Se leyó de forma completa `AGENTS.md` y se revisaron, entre otros:

- `PROJECT_STATUS.md`.
- `docs/operations/PROPUESTA_CIERRE_PRODUCCION_COSTOS_Y_PRUEBAS_2026-08-20.md`.
- `docs/operations/ESTABILIZACION_CHATWOOT_BACKUP_RUNBOOK.md`.
- `docs/operations/SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md`.
- `wrangler.jsonc`, `wrangler.backup.jsonc` y `workers/offsite-backup-ingest/index.js`.
- Las Edge Functions y helpers compartidos relevantes.
- Las migraciones de RLS, aislamiento Chatwoot v2, Storage y hardening de RPC.
- `src/lib/supabase.ts`, `ProtectedRoute`, el contexto de autenticación y las rutas públicas/protegidas.

También se hicieron comprobaciones HTTP pasivas:

- `GET/HEAD` a la SPA y `/login`: Cloudflare confirmado; no se observaron CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP ni CORP.
- `GET` a `/health` del backup ingest: Cloudflare confirmado, `Cache-Control: no-store` y `X-Content-Type-Options: nosniff`; sin HSTS/CSP/anti-framing.
- Preflight `OPTIONS` a `payments-onboarding-api` con un origen externo: respuesta 200 con `Access-Control-Allow-Origin: *`.

Limitaciones que impiden certificar la configuración real completa:

- **Cloudflare:** el token entregado no fue válido; no se pudieron listar zonas, reglas WAF, Managed Rules, rate limiting, Bot Fight Mode, Access, API Shield, IP lists, Firewall Rules, Security Events ni dominios/rutas reales.
- **Supabase:** no se utilizó el PAT/service-role compartido porque las credenciales antiguas compartidas deben considerarse comprometidas. Esta auditoría no consultó configuración viva de Auth, `verify_jwt`, Security Advisor, secretos o migraciones efectivamente aplicadas.
- Las migraciones locales no demuestran por sí solas que producción tenga exactamente el mismo estado. En especial, archivos sin seguimiento de Git o posteriores a la última evidencia de despliegue deben tratarse como pendientes hasta reconciliar `local → remote`.
- No se realizaron pruebas activas de fuerza bruta, bypass, carga, escritura, replay ni cross-tenant en producción.

## 3. Mapa de cobertura real

| Superficie | Entrada real | Cloudflare controlado por Simplia | Control de aplicación/proveedor | Conclusión |
|---|---|---:|---|---|
| SPA, `/login`, `/registro`, `/checkout`, `/admin` | `simplia-leads-saas.…workers.dev` | Parcial: edge/DDoS; reglas explícitas no confirmadas | React Router y guards de UI | El Worker protege la entrega del HTML, no las APIs invocadas por el navegador. |
| Supabase Auth | `PROJECT.supabase.co/auth/v1/*` | No | Rate limits nativos de Supabase; estado concreto y CAPTCHA no confirmados | Credential stuffing debe cerrarse en Supabase Auth/Turnstile, no en el WAF del Worker frontal. |
| PostgREST/RPC | `PROJECT.supabase.co/rest/v1/*` | No | JWT, grants, RLS y funciones SQL | La barrera principal es RLS. |
| Edge Functions | `PROJECT.supabase.co/functions/v1/*` | No | JWT/secret/token según función; CORS; validaciones | Falta un control uniforme de abuso, tamaño, método e idempotencia. |
| Storage/uploads | `PROJECT.supabase.co/storage/v1/*` o función intermedia | No | Buckets privados, signed uploads, MIME/tamaño y autorización | Parcial; algunos registros confían en metadatos declarados por el cliente. |
| Chatwoot/Railway | Dominio del proveedor | No demostrado | Token por organización, webhook HMAC, controles de Chatwoot | Debe endurecerse en su propio ingress y configuración; no queda cubierto por la SPA. |
| n8n | Railway/webhooks propios | No demostrado | Secretos/contratos internos y reglas del workflow | WAF no reemplaza autenticación de webhook ni seguridad del workflow. |
| BRE Python worker | Railway/servicio interno | No demostrado | `x-bre-worker-secret`, autorización de proyecto y defensas SSRF | Buenas defensas parciales; quedan rutas de redirección/TOCTOU. |
| Backup ingest | `simplia-leads-backup-ingest.…workers.dev` | Parcial: edge/DDoS | Bearer, claves canónicas, 95 MB, R2 privado, cifrado previo | No hay rate limit demostrado; el mismo bearer permite ingesta y retención destructiva. |

Cloudflare recomienda una Route o Custom Domain para Workers de producción y describe `workers.dev` como orientado a uso personal/no crítico: [Workers routes and domains](https://developers.cloudflare.com/workers/configuration/routing/).

## 4. Cloudflare: disponible por defecto versus configurado explícitamente

### Disponible por defecto o por estar en Workers

- **Mitigación DDoS:** Cloudflare declara protección DDoS L3/L4/L7 ilimitada y sin medición para todos los planes y servicios, habilitada automáticamente: [Cloudflare DDoS Protection](https://developers.cloudflare.com/ddos-protection/about/). Esta cobertura aplica al tráfico que realmente llega por Cloudflare.
- **Aislamiento de ejecución Workers y TLS del endpoint `workers.dev`:** beneficio de plataforma, no una política WAF de negocio.
- **Free Managed Ruleset y una regla de rate limiting:** están disponibles para una **zona Cloudflare** Free. No se puede afirmar que protejan el `workers.dev` actual ni que estén activas sin una zona/dominio y evidencia del ruleset: [WAF overview](https://developers.cloudflare.com/waf/), [WAF get started](https://developers.cloudflare.com/waf/get-started/).

### Configuración explícita encontrada en el repositorio

- SPA: Worker de activos estáticos, sin `main`, rutas/dominios, cabeceras, observabilidad ni reglas de seguridad (`wrangler.jsonc:1-15`).
- Backup: `workers_dev=true`, R2 privado y observabilidad al 100 % (`wrangler.backup.jsonc:1-18`).
- Backup handler: bearer comparado con `timingSafeEqual`, longitud mínima, clave canónica, `Content-Length` obligatorio y máximo 95 MB, cuerpo en streaming y errores 500 genéricos (`workers/offsite-backup-ingest/index.js:1-92`).
- Turnstile: verificación server-side fail-closed si se exige (`supabase/functions/_shared/turnstile.ts:20-42`), pero el control está documentado como desactivado durante soak.

### No encontrado o no confirmable

- Zona/dominio propio en Cloudflare.
- Cloudflare Managed Rules u OWASP ruleset activos.
- Custom WAF/firewall rules.
- Rate limiting de zona.
- Bot Fight Mode/Super Bot Fight Mode.
- Restricciones por país, ASN o IP.
- Cloudflare Access para `/admin` o backup.
- API Shield, mTLS o validación OpenAPI.
- Reglas específicas para login, registro, checkout, webhooks, uploads o administración.
- Alertas/eventos de seguridad y retención de logs.

**Nota de operación:** no conviene activar Bot Fight Mode globalmente sobre un host que también recibe webhooks o APIs máquina-a-máquina. Cloudflare indica que Bot Fight Mode se habilita explícitamente y no admite excepciones por reglas WAF; debe separarse el tráfico humano del tráfico de integraciones o probarse primero: [Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/).

## 5. Evaluación de aplicación y APIs

### 5.0 Revisión de las funciones prioritarias

| Componente | Control principal observado | Resultado | Riesgo residual clave |
|---|---|---|---|
| `chatwoot-label-webhook` | HMAC por organización, token opaco de integración + account id, escrituras tenant-stamped | Parcial/positivo | Sin ventana de timestamp ni delivery único; existe fallback legacy sin token de ruta; sin rate limit/body limit temprano. |
| `chatwoot-sync` | `service_role` o usuario autenticado; usuario normal limitado a su organización; admin exige view-as; máximo 200 páginas | Parcial | Cualquier miembro puede pedir sync costoso de su organización, incluso mensajes `all`; helper `service_role` depende de `verify_jwt`; errores/resultados exponen detalle. |
| `chatwoot-proxy` | JWT, organización resuelta server-side y secreto desde Vault | Insuficiente | Passthrough de ruta/método sin RBAC granular; base URL Chatwoot no tiene defensa SSRF suficiente. |
| `payments-onboarding-api` | Matrices pública/miembro/admin/cron; guards; tokens opacos; archivos privados y validación | Parcial con P0 | Fallback PayPhone Cajita client-reported; CORS `*`; rate limits incompletos; body base64; errores internos. |
| `onboarding-bre-api` | JWT validado internamente o secreto de worker; proyecto/rol; límites y validación URL | Parcial/positivo | Secreto comparado con `===`; sin rate limit uniforme; signed upload confía en metadatos; SSRF residual en adaptadores. |
| `organization-integrations-api` | JWT, membresía/rol y guard único para `admin_*`; secretos en Vault | Parcial | Acepta `chatwootBaseUrl` HTTP(S) sin bloqueo de IP/puerto/DNS; CORS `*`; sin 405 explícito; errores internos. |
| `support-api` | JWT, membresía activa, filtros org/requester, guard admin y bucket privado | Parcial/positivo | Cron usa helper frágil; CORS `*`; signed upload requiere reconciliar objeto real; sin limitador de spam por usuario/org. |
| Backup ingest | Bearer, `timingSafeEqual`, key regex, 95 MB, stream, R2 privado y cifrado upstream | Parcial/positivo | Un secreto autoriza upload y retención; rate limit/WAF explícito no demostrado; `workers.dev` público. |

### 5.1 Controles sólidos ya presentes

- **Aislamiento Chatwoot v2:** claves `organization_id + source_id`, RLS por organización y acceso del `platform_admin` únicamente con `x-admin-view-organization` válido y exacto (`20260820130000_chatwoot_tenant_safe_v2.sql:28-46`).
- **Webhook tenant-safe:** resuelve por token opaco de integración más `chatwoot_account_id`, obtiene el secreto HMAC de esa organización y escribe siempre estampando el `organization_id` resuelto (`chatwoot-label-webhook/index.ts:446-517,565-582,723-755`). No se acepta un `organization_id` arbitrario del payload.
- **RBAC administrativo server-side:** las acciones `admin_*` de `organization-integrations-api` usan un guard común de `platform_admin` (`index.ts:1385-1390`); `payments-onboarding-api` llama `requirePlatformAdmin` antes del dispatch (`index.ts:3376-3396`); `support-api` separa acciones cliente y luego exige `platform_admin` (`index.ts:1238-1264`).
- **Auth real en Edge Functions:** los flujos de usuario relevantes validan el JWT mediante `auth.getUser`; los guards de React son usabilidad, no la única autorización.
- **PostgREST/view-as:** los headers se adjuntan solo a PostgREST y a una lista cerrada de Edge Functions; se preserva `Authorization` usando `new Headers`, no object spread (`src/lib/supabase.ts:15-59`).
- **Uploads de comprobantes:** bucket privado, allowlist PNG/JPEG/PDF, firma mágica, máximo efectivo del bucket/DB de 5 MB, máximo de cantidad/total en la función y nombre/path generados server-side (`payments-onboarding-api/index.ts:1207-1269`; `20260710120000_payments_onboarding_gate.sql:507-521`).
- **Uploads de soporte:** bucket privado, MIME permitido y 10 MB (`20260722120000_help_center_support.sql:253-264`); los flujos cliente cargan primero el ticket filtrado por organización/solicitante.
- **SSRF BRE:** solo HTTP(S), sin credenciales, puertos 80/443, bloqueo de host local/metadata y rangos IP no públicos, resolución DNS y validación manual de redirects en el crawler principal (`workers/onboarding-bre/app/security.py:15-117`; `social.py:113-177`).
- **SQL injection:** predominan Supabase query builder, RPCs parametrizadas y SQL estático. No se identificó concatenación de entrada de usuario en SQL ejecutable en las superficies revisadas.
- **XSS:** React escapa texto por defecto y no se encontró una superficie evidente de HTML no confiable en estos flujos. Esto reduce riesgo, aunque no reemplaza CSP ni sanitización específica.
- **CSRF clásico:** las sesiones usan bearer en almacenamiento del cliente, no cookies de sesión implícitas (`src/lib/supabase.ts:62-73`). El riesgo CSRF tradicional es menor; robo de token por XSS pasa a ser más relevante.

### 5.2 Controles parciales y hallazgos

#### P0 — PayPhone Cajita puede aprobar con datos reportados por el navegador

`confirmPayphoneCajita` intenta verificar server-side, pero si esa verificación falla usa `reportedApproved` del cliente y ejecuta `approveCheckoutPayment` (`payments-onboarding-api/index.ts:2084-2164`). La propia documentación operativa lo reconoce como concesión temporal por geo-bloqueo.

- Cobertura WAF: prácticamente ninguna. Un cliente legítimo puede formar una petición válida.
- Impacto: aprobación de pago, creación/desbloqueo de cuenta, facturación y correos sin confirmación confiable del proveedor.
- Recomendación: fail-closed; mantener transferencia/manual o PayPhone redirect con `Confirm` server-side/proxy ecuatoriano. No habilitar Cajita online en producción hasta cerrar esta condición.

#### P0 — `chatwoot-proxy` expone un passthrough demasiado amplio

La función permite a cualquier usuario autenticado de la organización elegir `GET|POST|PUT|DELETE` y cualquier `path` que empiece con `/`, usando el token completo de Chatwoot de la empresa (`chatwoot-proxy/index.ts:15-18,84-183`). Solo el envío de mensajes tiene un gate adicional de plan.

- No hay allowlist de endpoints ni autorización por rol/método.
- No se rechazan explícitamente `..`, doble slash, separadores codificados o rutas de administración de Chatwoot.
- No hay timeout ni límite de respuesta.
- Impacto: un `operator` podría invocar operaciones que la UI no ofrece, modificar/eliminar datos de su propia cuenta Chatwoot o aprovechar normalización de rutas. El aislamiento entre organizaciones se mantiene, pero el principio de mínimo privilegio dentro de la organización no.
- Recomendación: allowlist exacta de rutas/métodos por caso de uso y rol; rechazar rutas no canónicas; timeouts y límites; conservar los contratos frontend/n8n existentes.

#### P1 alto — `chatwootBaseUrl` permite una superficie SSRF persistente

`resolveOrganizationChatwootBaseUrl` acepta cualquier origen HTTP(S), sin restringir puertos, IPs privadas/link-local/metadata, DNS ni redirects (`_shared/chatwoot-instance.ts:10-25`). Un `company_admin` puede enviar esa base a `save_chatwoot_credentials`, que realiza requests server-side a `/api/v1/profile` y `/api/v1/accounts/{id}/webhooks` (`organization-integrations-api/index.ts:155-188,853-866`). Si logra superar la validación —incluido mediante un origen controlado y DNS rebinding— la base queda persistida y luego la consumen proxy, sync y provisioning.

- Impacto: sondeo/acceso desde la red de ejecución de Edge Functions, envío de requests con secretos a un origen no confiable y combinación peligrosa con el path genérico del proxy.
- Recomendación: reutilizar una política SSRF fuerte, exigir HTTPS salvo una excepción administrativa explícita, bloquear redes no públicas y puertos no aprobados, revalidar DNS/redirect en cada request y mantener una allowlist de instancias aprobadas. La corrección debe preservar soporte legítimo para Chatwoot self-hosted.

#### P0/P1 — credenciales compartidas y artefactos locales

La búsqueda de solo lectura encontró patrones de credenciales en archivos locales ignorados (`.env`, `.env.qa`, `workers/onboarding-bre/.env`, `.claude/settings*.json` y `scripts/.n8n_backups/*`) y en `scratch_tmp`. Los primeros están ignorados por Git; el archivo temporal comprobado en `scratch_tmp` estaba sin seguimiento, pero no cubierto por una regla de ignore. Los JWT rastreados por Git identificados fueron claves `anon` publicables, no `service_role`; aun así, las credenciales sensibles entregadas para esta auditoría o compartidas históricamente deben tratarse como comprometidas.

- No se imprimieron ni incorporaron valores en este informe.
- Recomendación posterior y aprobada por separado: revocar/rotar, limpiar artefactos locales y temporales, impedir que `scratch_tmp` entre a Git, ejecutar escaneo de secretos sobre historial y emitir tokens read-only de mínimo privilegio y corta vigencia.
- Un WAF no mitiga credenciales filtradas.

#### P1 — replay del webhook Chatwoot

La firma HMAC cubre `timestamp.body`, pero `verifyChatwootSignature` no verifica que el timestamp sea reciente (`chatwoot-label-webhook/index.ts:26-40`). Hay deduplicación para eventos derivados mediante `event_key`, pero `raw_ingest` se inserta en cada replay y no se usa `x-chatwoot-delivery` como clave única (`index.ts:565-572,627-658,731-744`).

- Riesgo: replay de una petición firmada capturada, consumo de recursos y repetición de algunos efectos/upserts.
- Recomendación: ventana de ±5 minutos, timestamp parseable, `delivery_id` único por organización y rechazo de duplicados; preservar idempotencia de negocio. Una vez reprovisionadas todas las integraciones, retirar el fallback legacy que acepta webhooks sin token opaco de ruta, porque un account id numérico no identifica globalmente una instalación Chatwoot.

#### P1 — rate limiting incompleto y confianza de IP

Existe un gate de prueba gratuita por IP/hora/día y correo, pero no un limitador uniforme para las demás acciones públicas de checkout, envío de enlaces, uploads, PayPhone, webhooks o BRE. `resolveClientIp` confía primero en `cf-connecting-ip` y luego en el primer `x-forwarded-for` (`_shared/client-ip.ts:11-21`). La función está en Supabase, no detrás de una zona Cloudflare de Simplia; la confianza de esos headers no está documentada/probada y un cliente podría intentar falsificarlos si el gateway no los sobrescribe.

- Recomendación: confirmar el header de origen que Supabase garantiza; no confiar en headers arbitrarios. Combinar IP con identidad/checkout/email hash/integration id, límites persistentes y costo por acción.
- Turnstile es parcial incluso al activarse: el helper actual solo rechaza un `action` diferente cuando la respuesta trae `action`; no exige que exista ni valida `hostname` (`_shared/turnstile.ts:35-38`). Exigir ambos valores esperados y registrar únicamente códigos de resultado, nunca el token.

#### P1 — autenticación de `service_role` dependiente del gateway

`isServiceRoleRequest` acepta el secreto exacto o cualquier JWT cuyo payload decodificado diga `role=service_role`, sin verificar firma en el helper (`_shared/service-role-auth.ts:1-27`). El comentario delega la firma al gateway.

- Es seguro únicamente si `verify_jwt=true` está activo y el gateway valida issuer/proyecto en cada despliegue que usa el helper.
- No existe `supabase/config.toml` versionando por función ese contrato; producción no fue consultada.
- Recomendación: verificar criptográficamente o comparar un secreto dedicado en tiempo constante, validar `iss/ref/role/aud/exp`, y registrar `verify_jwt` como configuración desplegable y testeable.
- **Seguimiento 2026-12-09: el riesgo era real.**
  - **Confirmado en producción:** seis funciones corrían con `verify_jwt = false` y autorizaban su camino de cron por claim, con este helper o con `hasExpectedServiceRoleClaims`.
  - **Cerrado en esas seis:** ahora usan `verifyServiceCaller`, que acepta la llave exacta en tiempo constante o una que Supabase Auth verifica criptográficamente.
  - **Pendiente:** las nueve funciones que siguen leyendo claims corren con `verify_jwt = true`, y su arreglo de raíz va con las llaves nuevas.
  - La lista de `verify_jwt` vigila `serviceCallerAuth.test.mjs`, fechada contra la consulta viva. Detalle en [`ENTORNO_DE_PRUEBAS.md`](../operacion/ENTORNO_DE_PRUEBAS.md) §9.

#### P1 — CORS permisivo

Las funciones revisadas publican `Access-Control-Allow-Origin: *`; el preflight de producción lo confirmó para `payments-onboarding-api`. Sin `Access-Control-Allow-Credentials`, esto no entrega una sesión automáticamente ni reemplaza autenticación, pero permite que cualquier sitio origine llamadas con tokens públicos/robados y amplía abuso de endpoints públicos.

- Recomendación: allowlist de orígenes para acciones de navegador; endpoints webhook/cron separados sin CORS de navegador; `Vary: Origin`; rechazar métodos no previstos con 405.

#### P1 — tamaño de request y uploads signed

- El comprobante valida el archivo decodificado, pero primero parsea un JSON/base64 completo. No hay límite temprano del cuerpo HTTP; se puede forzar consumo de memoria antes de aplicar el máximo.
- `create_catalog_upload` valida extensión/tamaño declarado y el bucket `bre-catalog` es privado, MIME limitado y 25 MB. Sin embargo, `register_catalog_document` confía en `fileName`, `contentType`, `sizeBytes` y checksum declarados y no consulta el objeto real (`onboarding-bre-api/index.ts:7082-7148`). Esto puede alterar cuotas/metadatos y mandar contenido inesperado al worker dentro de lo admitido por Storage.
- Los signed uploads de soporte también deben verificar al registrar el objeto real, no solo lo declarado al crear la URL.
- Recomendación: límites tempranos, upload binario directo, `HEAD/list` server-side al registrar, firma mágica/escaneo seguro y cuota calculada desde Storage.

#### P1 — SSRF residual en BRE

El crawler principal valida DNS y cada redirect, pero hay riesgo de DNS rebinding/TOCTOU porque se valida una resolución y el cliente HTTP puede resolver nuevamente. Además, TikTok usa `follow_redirects=True` después de validar solo la URL inicial (`workers/onboarding-bre/app/social.py:310-314`); `yt_dlp`, Instaloader y el fallback `r.jina.ai` abren superficies de terceros con controles distintos.

- Recomendación: redirect manual en todos los clientes, resolución/pinning o transporte conectado a IP validada preservando SNI/Host, egress allowlist/deny a redes privadas en infraestructura, límites de descarga y content type. Documentar el envío de URLs públicas al proxy externo.

#### P1/P2 — errores e información

Varias funciones devuelven `errorMessage(error)` directamente al cliente, incluidos mensajes de Postgres/proveedores (`chatwoot-label-webhook/index.ts:790-797`, `chatwoot-proxy/index.ts:184-186`, `payments-onboarding-api/index.ts:3442-3444`). Esto puede revelar nombres de tablas, restricciones o detalles internos.

- Recomendación: error externo genérico + código/correlation id; detalle solo en logs redaccionados.

#### P2 — cabeceras de seguridad de la SPA

La prueba pública no encontró CSP, HSTS, anti-framing, nosniff, Referrer-Policy ni Permissions-Policy. La SPA estática no tiene handler que las agregue.

- Recomendación: Worker/header rules con CSP primero en `Report-Only`, `frame-ancestors 'none'`, HSTS tras confirmar dominio/TLS, `nosniff`, política de referrer y permisos mínimos. Ajustar CSP a Supabase, Loom, Turnstile y proveedores realmente usados.

#### P2 — backup ingest

El diseño es razonable: R2 privado, backup cifrado antes de subir, bearer con comparación temporalmente segura, nombres canónicos, `Content-Length` obligatorio, máximo 95 MB y streaming. Riesgos residuales:

- Sin rate limit demostrado.
- El mismo `INGEST_TOKEN` autoriza `PUT /v1/backups/*` y `POST /v1/retention`; si se filtra, también habilita borrado por política.
- `workers.dev` queda público y `/health` permite fingerprinting mínimo.
- No se observaron límites de CPU en Wrangler; el costo/DoW debe vigilarse.

Recomendación: separar token/servicio de ingesta del privilegio de retención, hacer retención por cron/service binding no público, rate limit, rotación y alertas. WAF no reemplaza cifrado, inmutabilidad, copias, retención ni pruebas de restore.

## 6. Matriz de amenazas y evidencia

| Amenaza | Control existente | Evidencia | Cobertura real | Riesgo residual | Prioridad |
|---|---|---|---|---|---:|
| DDoS a SPA/backup | Edge de Cloudflare y mitigación automática | Respuestas `server: cloudflare`; docs oficiales DDoS | Buena para endpoints `workers.dev` | No cubre automáticamente Supabase, Railway/n8n ni hosts directos | P1 |
| OWASP/web exploits | React, validaciones, query builder; WAF Free disponible pero no probado | `wrangler*.jsonc`; WAF API no accesible | Parcial | No hay Managed Rules/ruleset activo demostrable ni dominio propio | P1 |
| Credential stuffing/login | Rate limits nativos Supabase Auth | [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) | Base del proveedor; config viva desconocida | Sin CAPTCHA/Turnstile confirmado en login/reset; WAF SPA no ve Auth | P1 |
| Bot/spam en registro | Gate IP/email y Turnstile implementado | `_shared/trial-registration-gate.ts`; `_shared/turnstile.ts` | Parcial; Turnstile documentado OFF | IP posiblemente falsificable; abuso distribuido | P1 |
| Abuso checkout/enlace de estado | Token opaco y estados | `payments-onboarding-api` acciones públicas | Parcial | Sin rate limit uniforme; spam de email y consumo | P1 |
| Fraude PayPhone | Confirm server-side en redirect/webhook | `reconcilePayphoneTransaction`, líneas 1884-1949 | Bueno en redirect si Confirm responde | Cajita cae a resultado del cliente | **P0** |
| Replay webhook Chatwoot | HMAC por organización + eventos idempotentes | `chatwoot-label-webhook:26-40,467-517,627-658` | Parcial | No valida frescura ni delivery único | P1 |
| Escritura webhook cross-tenant | Token de ruta + account id + secreto por org | `chatwoot-label-webhook:446-582`; migración v2 | Fuerte | Mantener test negativo; compatibilidad legacy sin token sigue existiendo | P1 |
| Acceso cross-tenant PostgREST | RLS `organization_id`, claves compuestas y view-as exacto | `20260820130000...:28-74` y políticas v2 | Fuerte en código local | Estado remoto y pruebas negativas completas pendientes | P1 |
| Abuso del view-as | Solo platform_admin, header in-memory y RLS acotada | `src/lib/supabase.ts:15-59`; migración v2 | Bueno | Header es control sensible; requiere pruebas de no persistencia/cross-tenant | P1 |
| Exceso de privilegio Chatwoot | Credencial resuelta por organización | `chatwoot-proxy:97-169` | Tenant-safe | Passthrough genérico con DELETE/PUT/POST para cualquier usuario | **P0** |
| SSRF/base Chatwoot | Validación de credenciales y URL parseable | `_shared/chatwoot-instance.ts:10-25`; integrations `:155-188` | Baja | Acepta HTTP(S), puertos/hosts privados y DNS no fijado; se persiste | P1 alto |
| Abuso de sync | JWT/org y máximo 200 páginas | `chatwoot-sync:32-74,1063-1177` | Parcial | Cualquier miembro puede disparar trabajo costoso; sin cuota/idempotencia | P1 |
| SQL injection | Query builder/RPC y SQL parametrizado | Edge Functions/migraciones revisadas | Buena | Reauditar cualquier SQL dinámico futuro | P2 |
| XSS/token theft | Escape de React, sin HTML crudo evidente | SPA revisada | Parcial | Sin CSP; sesión persistente aumenta impacto del XSS | P1/P2 |
| CSRF | Bearer explícito, no cookie implícita | `src/lib/supabase.ts:63-73` | Buena contra CSRF clásico | Endpoints públicos siguen abusables; XSS roba bearer | P2 |
| CORS | Headers CORS uniformes | `Access-Control-Allow-Origin:*`; preflight vivo | Funcional, no restrictivo | Cualquier origen puede llamar endpoints públicos | P1 |
| Payload grande | Límites por archivo y buckets | Payments 5 MB efectivo; soporte 10 MB; catálogo 25 MB | Parcial | JSON/base64 se parsea antes del límite; metadatos signed upload confiados | P1 |
| Archivo malicioso | MIME, magic bytes en comprobantes, buckets privados | Payments/Storage migrations | Parcial | Soporte/catálogo sin inspección real uniforme; PDF/Office pueden ser hostiles | P1 |
| SSRF onboarding | Esquema/puerto/DNS/IP/redirect guards | `security.py:15-117`; `social.py:113-177` | Buena en crawler principal | TOCTOU, TikTok redirects y librerías de terceros | P1 |
| Scraping/abuso APIs | Límites funcionales parciales | max pages/depth/concurrency BRE | Parcial | Sin límite global por organización/costo para todas las acciones | P1 |
| Admin no autorizado | JWT + role server-side + RLS | guards de las tres APIs admin | Fuerte | Sin Access/MFA confirmado; rutas UI no son perímetro | P1 |
| Secretos filtrados | Vault/per-org, secrets del runtime, `.gitignore` | arquitectura y escaneo path-only | Parcial | Credenciales compartidas/locales deben considerarse comprometidas | **P0/P1** |
| Backup tampering/deletion | Cifrado, R2 privado, bearer y paths | backup Worker | Parcial | Un bearer tiene también retención destructiva; sin inmutabilidad demostrada | P1 |
| Información en errores | Algunos 401/403 genéricos | varios handlers | Parcial | Excepciones internas se devuelven al cliente | P1/P2 |
| Restricción país/IP | Ninguna demostrada | sin reglas en repo; API CF no accesible | No | No bloquear países por defecto; usar solo para admin/backup si el modelo operativo lo permite | P2 |

## 7. Separación por estado

### Ya protegido

- DDoS base para la SPA y backup mientras entren por Cloudflare.
- TLS del endpoint `workers.dev`.
- RLS/tenancy Chatwoot v2 en el código local, claves compuestas y `view-as` acotado.
- Webhook Chatwoot firmado con secreto por organización y organización resuelta server-side.
- Acciones administrativas con JWT y guard `platform_admin` en backend.
- Buckets privados y URLs firmadas; límites MIME/tamaño de bucket.
- Comprobantes con firma mágica y nombre/path generado.
- Defensas SSRF fuertes en el crawler principal.
- Backup cifrado, R2 privado, upload en streaming y errores externos genéricos.
- Rate limits propios de Supabase Auth existen por producto, aunque su configuración viva debe verificarse.

### Parcialmente protegido

- WAF: existe edge/DDoS, no ruleset explícito comprobado y no cubre la API directa de Supabase.
- Fuerza bruta/bots: rate limits del proveedor y gate de prueba, pero Turnstile no está confirmado activo.
- Webhook replay: HMAC e idempotencia de algunos eventos, sin ventana temporal ni delivery único.
- CORS: autentica por bearer, pero permite cualquier origen.
- Uploads: límites efectivos, pero body temprano/metadatos/inspección no son uniformes.
- SSRF: crawler principal fuerte, adaptadores sociales y DNS rebinding pendientes.
- Backup: autenticado, pero un solo secreto tiene privilegio destructivo y no hay rate limit demostrado.
- Observabilidad: habilitada para backup; no declarada para SPA y sin evidencia de alertas WAF/API.

### Pendiente

- Confirmar reglas reales de Cloudflare con credencial read-only válida.
- Dominio propio/zone y configuración WAF versionada.
- Managed Rules, rate limiting y custom rules medidos y confirmados.
- Turnstile activo en Auth/registro sensible con validación estricta de action/hostname.
- Allowlist y RBAC en `chatwoot-proxy`.
- Eliminar fallback de aprobación PayPhone basado en cliente.
- Replay protection fuerte para webhooks.
- Rate limit e idempotencia por acción pública/costo.
- Cabeceras CSP/HSTS/anti-framing/nosniff/referrer/permissions.
- CORS por origen y método.
- Configuración `verify_jwt` por función versionada y testeada.
- Verificación de objeto real en signed uploads.
- Pruebas negativas RLS/cross-tenant completas contra un entorno QA representativo.
- Rotación/revocación y limpieza de credenciales comprometidas, únicamente con aprobación.

## 8. Responsabilidades por plataforma

| Capa | Sí debe resolver | No puede resolver por sí sola |
|---|---|---|
| Cloudflare | DDoS, WAF/rate limit/bots del tráfico que pasa por su zona, Access/mTLS, headers | RLS, roles de negocio, autenticidad de un pago, tenant mapping, secretos, integridad de backups |
| Supabase | Auth, límites de Auth, JWT, RLS/grants, Storage privado, Edge Functions, logs de proyecto | Proteger un Chatwoot/Railway directo, seguridad interna n8n, backup externo, fraude aceptado por lógica de app |
| Aplicación | RBAC, validación, idempotencia, CORS, errores, rutas permitidas, límites por tenant/costo | DDoS volumétrico global sin apoyo de edge/proveedor |
| Railway/Chatwoot | Parches, auth de administración, restricción de red, webhooks, backups de su servicio | RLS de Supabase o permisos de SimpliaLeads |
| n8n | Secretos por webhook, credenciales aisladas, permisos de workflows, validación/idempotencia | WAF del frontend; no se deben cambiar contratos ya operativos durante este cierre |
| Backup/R2 | Cifrado, secreto de ingesta, retención, inmutabilidad, restauración y evidencias | RLS de datos vivos; un WAF no prueba recuperabilidad |

## 9. Recomendaciones ordenadas por costo

### A. Sin costo adicional — configuración o código

1. **P0: PayPhone fail-closed.** Retirar el fallback `reportedApproved`; mantener método manual o confirmación server-side/proxy. Añadir prueba que simule fallo de Confirm + `statusCode=3` falso y espere rechazo/no cambio.
2. **P0: allowlist Chatwoot.** Definir por ruta/método/rol lo que la UI usa. Rechazar `..`, `%2e`, `//`, backslash, query embebida en path y métodos fuera de la matriz; timeout y respuesta máxima.
3. **P0/P1: plan de secretos.** Inventario por huella, revocación/rotación y limpieza de temporales/historial en una ventana aprobada. Nunca reutilizar valores compartidos en chats/docs.
4. **P1: webhook anti-replay.** Timestamp obligatorio con tolerancia acotada, `x-chatwoot-delivery` único por organización, tabla de dedupe con TTL y respuesta idempotente.
5. **P1: rate limits en aplicación.** Por acción + IP confiable + email/checkout/integration/org. Empezar en modo observación y devolver 429 con `Retry-After`.
6. **P1: endurecer service-to-service.** Secreto dedicado o JWT verificado con issuer/ref/exp/aud; comparación temporalmente segura; versionar `verify_jwt`.
7. **P1: CORS.** Allowlist exacta de orígenes de producción/QA para browser; separar webhook/cron; `Vary: Origin`; 405 a métodos inesperados.
8. **P1: límites tempranos y uploads.** Rechazar por `Content-Length` antes de `json()`, evitar base64 grande, comprobar objeto real al registrar, validar magic/type y cuota real.
9. **P1: SSRF.** Redirect manual universal, egress deny a RFC1918/link-local/metadata, límites de bytes/tiempo y pruebas DNS-rebinding.
10. **P1/P2: errores y logs.** Mensajes externos genéricos con correlation id; redacción de tokens, headers, URLs firmadas, PII y contenido de conversaciones.
11. **P2: cabeceras.** CSP Report-Only → enforcement, HSTS, nosniff, `frame-ancestors`, referrer y permissions policy.
12. **P2: backup.** Separar ingest/retention, hacer retención interna por cron/service binding, límites/alertas y pruebas de restore. Mantener contrato del productor de backup.
13. **P2: IaC.** Guardar reglas Cloudflare/Terraform o scripts declarativos revisables sin secretos; exportar evidencia de rulesets y configuración Supabase.

### B. Incluido en los servicios actuales o disponible gratis

1. **Dominio propio en zona Cloudflare Free.** Mover la SPA desde `workers.dev` a Custom Domain/Route. Es el prerrequisito para controlar el WAF del dominio. Costo Cloudflare: $0 si ya existe el dominio/zona; la compra/renovación del dominio es aparte.
2. **Free Managed Ruleset + custom rules.** Activar primero en log/simulación cuando sea posible, revisar falsos positivos y luego bloquear. Free incluye el ruleset reducido y una regla de rate limiting: [WAF availability](https://developers.cloudflare.com/waf/).
3. **Una regla de rate limiting Free.** Usarla en la superficie humana más costosa del dominio propio; la API directa de Supabase seguirá necesitando controles de aplicación. Free permite una regla, periodo de 10 s y conteo por IP: [Rate limiting rules](https://developers.cloudflare.com/waf/rate-limiting-rules/).
4. **Turnstile Free.** Activarlo gradualmente en alta/prueba y configurar la integración nativa de Supabase Auth en sign-in/sign-up/reset. La verificación server-side es obligatoria, el token es de un solo uso y vence a los cinco minutos: [Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha).
5. **Supabase Auth rate limits.** Consultar y ajustar sus valores vivos; Supabase ya limita endpoints Auth y permite configuración parcial: [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits).
6. **Cloudflare Access Free para administración**, si el equipo interno puede usar identidad corporativa y se separa `/admin` en un hostname/path compatible. Es una capa adicional, no reemplaza `platform_admin` ni RLS. El plan Zero Trust Free es $0 para hasta 50 usuarios: [Cloudflare Zero Trust pricing](https://www.cloudflare.com/plans/zero-trust-services/).
7. **Bot Fight Mode:** solo considerar en un hostname exclusivamente humano. No activarlo globalmente sobre webhooks/APIs porque no permite skips selectivos.

### C. Requiere contratar o subir de plan

Precios aproximados observados el 2026-08-24, en USD y antes de impuestos. Deben confirmarse al contratar.

| Compra posible | Precio aproximado actual | Motivo posible | Alternativa sin costo | Recomendación |
|---|---:|---|---|---|
| Cloudflare Pro para una zona | $20/mes anual o $25/mes mensual | Managed Rules más completos y 2 rate-limit rules; mejor operación que Free | Free Managed Ruleset + 1 rate rule + límites en código/Turnstile | **No comprar aún.** Revaluar después de dominio propio, cierre P0/P1 y 2–4 semanas de métricas. [Cloudflare pricing](https://www.cloudflare.com/plans/) |
| Cloudflare Business | $200/mes anual o $250/mes mensual | 5 rate-limit rules, campos/periodos más amplios y controles avanzados | Pro + rate limits por acción en aplicación | **No justificado** para el riesgo/volumen demostrado. |
| Cloudflare Enterprise/API Shield avanzado/Bot Management | Cotización | mTLS/esquemas/analytics/bots avanzados a escala | HMAC, idempotencia, Access/Turnstile, Free/Pro WAF, validación en código | **No contratar ahora.** Solo con requisitos regulatorios, volumen o abuso medido. |
| Workers Paid | mínimo $5/mes por cuenta + exceso | Mayor capacidad y previsibilidad de Workers; no es un WAF | Workers Free y límites de CPU/costo | Comprar solo por consumo/backup, **no** por seguridad WAF. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Supabase Pro | $25/mes | No es WAF; aporta proyecto no pausado, backups diarios 7 días y soporte | Free + backup lógico externo probado | La propuesta operativa ya lo recomienda por continuidad/backup; justificarlo por datos, no como WAF. [Supabase pricing](https://supabase.com/pricing) |
| Supabase PITR | $100/mes por 7 días | Recuperación a punto en el tiempo | Backups diarios Pro + backup offsite cifrado + restores probados | Diferir hasta que RPO/RTO o criticidad lo exijan; no protege ataques web. |

## 10. Plan mínimo de implementación seguro — no ejecutado

### Fase 0 — preservar evidencia y preparar rollback

1. Crear entorno QA representativo y dos organizaciones sintéticas, sin conversaciones/PII reales.
2. Exportar configuración read-only de Cloudflare y Supabase con tokens nuevos de alcance mínimo.
3. Registrar baseline de errores, 401/403/429, latencia y volumen por ruta/acción.
4. Congelar contratos n8n; cualquier control nuevo debe conservar payload, headers requeridos y semántica de respuesta.

### Fase 1 — cerrar riesgos que el WAF no resuelve

1. PayPhone fail-closed.
2. Allowlist/RBAC de Chatwoot proxy.
3. Anti-replay Chatwoot.
4. Autenticación service-to-service verificable.
5. Límites de body/upload, CORS y errores genéricos.
6. SSRF residual y segregación de privilegios del backup.

Desplegar uno por uno, con feature flags cuando aplique y rollback definido.

### Fase 2 — perímetro gratuito/incluido

1. Adjuntar un dominio propio a la SPA; conservar `workers.dev` solo durante transición y luego evaluar deshabilitarlo.
2. Añadir cabeceras con CSP Report-Only.
3. Activar Free Managed Ruleset en observación y revisar eventos.
4. Crear una regla de rate limit con umbral basado en baseline.
5. Activar Turnstile de prueba → registro → login/reset, comprobando `action` y hostname exactos.
6. No mezclar tráfico humano con webhooks al aplicar Bot Fight/Challenge.

### Fase 3 — validación y decisión económica

1. Ejecutar la batería de pruebas de la sección 11.
2. Observar 2–4 semanas: falsos positivos, ataques bloqueados, abuso, costo y soporte.
3. Comprar Pro solo si el Free Managed Ruleset/una regla resultan insuficientes y la evidencia identifica qué cobertura adicional se necesita.

## 11. Pruebas de seguridad posteriores

Ejecutarlas en QA; en producción, únicamente pruebas pasivas o casos expresamente aprobados con datos sintéticos.

### RLS negativa y cross-tenant

- Usuario A lee/escribe IDs de organización B en cada tabla pública y `cw.*`: esperar 0 filas/403 y cero cambios.
- Repetir con IDs Chatwoot numéricos iguales en dos organizaciones: nunca colisionar.
- `operator` intenta RPC/admin writes y gestión de miembros/facturación: 403.
- `platform_admin` sin view-as intenta leer `cw_v2`: denegado.
- View-as A intenta cambiar header/ID a B, mezclar `x-admin-view-account` de A con organization B y persistir tras logout/refresh: denegado/limpiado.
- Confirmar que las migraciones locales de hardening están realmente aplicadas y que Security Advisor no reporta definer views/RPC públicos inesperados.

### Webhooks

- Firma ausente, alterada, secreto de otra organización, account id distinto o token de ruta de otra integración: 401, cero escrituras.
- Timestamp viejo/futuro/fuera de ventana: rechazo.
- Mismo `delivery_id` y cuerpo reenviado: un solo efecto y respuesta idempotente.
- Body válido con `organization_id` malicioso: ignorado; organización siempre resuelta server-side.
- 100/1.000 replays sintéticos: 429/mitigación sin degradar la cola legítima.
- PayPhone: payload falso nunca aprueba sin Confirm server-side; repetir notificación no duplica factura/cuenta/email.

### Auth, fuerza bruta y acceso no autorizado

- Password spraying distribuido y por una IP sobre login/recover/signup: CAPTCHA/429 conforme a umbral; no enumerar usuarios.
- JWT ausente, expirado, de otro proyecto, `anon` y JWT con payload `role=service_role` pero firma inválida contra cron/actions internas: 401.
- Usuario autenticado no-admin llama cada `admin_*`: 403.
- Acceso directo a `/admin` puede cargar shell estático, pero ninguna API/dato administrativo debe responder; con Access, verificar doble barrera.

### CORS y CSRF

- Preflight desde origen permitido: solo métodos/headers necesarios.
- Preflight y POST desde `https://evil.invalid`: sin ACAO y petición de navegador bloqueada.
- Webhook/cron no debe emitir CORS de navegador.
- Confirmar que ninguna mutación depende de cookies implícitas o GET.

### Payload inválido y uploads

- JSON malformado, content type falso, base64 sobredimensionado, `Content-Length` ausente/falso, zip bomb, PDF/Office malicioso y magic bytes discordantes: 400/413 antes de procesamiento costoso.
- Signed upload registra tamaño/MIME/checksum distintos del objeto: rechazo y limpieza del huérfano.
- Path de otra organización/proyecto/ticket: rechazo indistinguible de inexistente.
- Cinco archivos/total/límite de bucket en bordes exactos; reconciliar el máximo 10 MB de función con el máximo efectivo 5 MB de payments Storage/DB.

### Rate limiting y disponibilidad

- Probar por IP, identidad, organización, checkout e integración; verificar 429 + `Retry-After`.
- NAT compartido: clientes legítimos no deben bloquearse mutuamente.
- IP header falsificado: no debe cambiar la clave efectiva del limitador.
- WAF Challenge no debe aplicarse a Chatwoot, PayPhone, cron, BRE worker, n8n ni backup.
- Verificar presupuesto/límites ante payloads y respuestas grandes en Chatwoot proxy/BRE.

### SSRF

- `localhost`, RFC1918, link-local, metadata cloud, IPv4 en IPv6, decimal/hex/octal IP, usuario@host, puertos no estándar y DNS que cambia de público a privado: rechazo.
- Redirect público → privado en todos los adaptadores, incluidos TikTok/Playwright/yt-dlp: rechazo.
- Respuesta infinita/grande/lenta y muchos redirects: límites de bytes, tiempo y saltos.

### Backup

- Bearer inválido, corto, de ingesta usado contra retención y viceversa: 401.
- Path traversal/codificación doble/key fuera de patrón: 400.
- Cuerpo >95 MB, sin longitud o incompleto: 413/400 y sin objeto parcial.
- Restore trimestral aislado, verificación SHA-256/GCM y medición RPO/RTO.

## 12. Criterio de aceptación final

SimpliaLeads podrá afirmar “tenemos WAF en producción” únicamente cuando exista evidencia fechada de:

1. Dominio/zona o ingress específico por el que realmente pase el tráfico protegido.
2. Ruleset administrado y reglas/rate limits habilitados, con export o captura identificable.
3. Matriz que demuestre cuáles hosts/rutas quedan dentro y cuáles fuera.
4. Pruebas de falsos positivos y bypass sobre login, registro, checkout, webhooks, uploads y administración.
5. Monitoreo y propietario operativo de alertas/cambios.

Hasta entonces, la formulación correcta es: **“Cloudflare aporta DDoS/edge a los Workers, mientras que RLS, JWT/HMAC, validación y Storage cubren parte del riesgo de aplicación; no se ha demostrado un WAF explícito y uniforme sobre todas las APIs de producción.”**

## 13. Referencias principales

### Evidencia del repositorio

- `AGENTS.md` y `PROJECT_STATUS.md`.
- `wrangler.jsonc` y `wrangler.backup.jsonc`.
- `workers/offsite-backup-ingest/index.js`.
- `src/lib/supabase.ts` y `src/components/ProtectedRoute.tsx`.
- `supabase/functions/chatwoot-label-webhook/index.ts`.
- `supabase/functions/chatwoot-sync/index.ts`.
- `supabase/functions/chatwoot-proxy/index.ts`.
- `supabase/functions/payments-onboarding-api/index.ts`.
- `supabase/functions/onboarding-bre-api/index.ts`.
- `supabase/functions/organization-integrations-api/index.ts`.
- `supabase/functions/support-api/index.ts`.
- `supabase/functions/_shared/turnstile.ts`, `client-ip.ts`, `service-role-auth.ts`.
- `workers/onboarding-bre/app/security.py`, `site_spider.py` y `social.py`.
- Migraciones `20260710120000`, `20260722120000`, `20260812120000`, `20260813120000`, `20260820130000`, `20260820132000` y `20260820133000`.

### Fuentes oficiales consultadas

- [Cloudflare WAF](https://developers.cloudflare.com/waf/)
- [Cloudflare Managed Rules — inicio](https://developers.cloudflare.com/waf/get-started/)
- [Cloudflare rate limiting](https://developers.cloudflare.com/waf/rate-limiting-rules/)
- [Cloudflare DDoS Protection](https://developers.cloudflare.com/ddos-protection/about/)
- [Cloudflare Workers routing](https://developers.cloudflare.com/workers/configuration/routing/)
- [Cloudflare Turnstile Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- [Cloudflare pricing](https://www.cloudflare.com/plans/)
- [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits)
- [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha)
- [Supabase pricing](https://supabase.com/pricing)
