# Canales de Chatwoot en `/integraciones`

| Campo | Valor |
|-------|-------|
| Estado | Implementado y desplegado en producción |
| Versión | 4.7 |
| Fecha | 15 de diciembre de 2026 |
| Responsable | Simplia — Producto y Tecnología |
| Audiencia | Producto, Soporte/Operaciones, Desarrollo |
| Decisión de producto | `docs/business/SL-PMO-013_Conexion_Asistida_Canales_Meta_v1.0.md` (hoy es autoservicio, sin ticket: ver §0) |
| No confundir con | `docs/integraciones/META_ADS_Y_CAPI.md` — la **otra** pestaña de `/integraciones`. Aquí «Meta» es Facebook/Instagram como canal de *conversación*; allí es *publicidad* y *eventos de conversión*. |
| Diferenciación por plan | `docs/business/SL-PMO-011_Diferenciacion_Free_Trial_vs_Pagado_v1.0.md` |
| Versión simple para el cliente | `docs/onboarding-cliente/guias-simples-integraciones/GUIA_WHATSAPP.html`, `GUIA_FACEBOOK.html`, `GUIA_INSTAGRAM.html`, `GUIA_TIKTOK.html` — actualizadas en esta versión: ya no describen un ticket de soporte. |

Módulo cliente en `/integraciones` (sidebar, solo `company_owner` / `company_admin`). Deja al negocio **conectar y desconectar él mismo** los seis canales — Sitio web, Telegram, TikTok, Instagram, Facebook y WhatsApp — sin pedir ayuda a Simplia ni abrir un ticket.

**Ese es además el orden en que se listan** (`src/domain/channels/channelCatalog.ts` y su espejo `supabase/functions/_shared/channel-catalog.ts`, que `channelCatalogParity.test.mjs` compara con un `deepEqual` sobre arrays: también fija el orden). Va de lo más simple a lo que depende de más cosas — decisión del dueño el 2026-12-14, «primero van las cosas más simples»: Sitio web y Telegram se conectan con un formulario; TikTok, Instagram y Facebook necesitan el portafolio comercial y el handoff OAuth; **WhatsApp va al final** porque es el que más pasos previos tiene. La tarjeta «Otros canales» sigue cerrando la lista.

**Auditoría del 13 oct 2026:** el código de los seis canales y su interfaz siguen publicados. Una URL explícita `https://app.chatwoot.com` ahora se clasifica correctamente como Chatwoot Cloud; antes se confundía con una instancia propia y bloqueaba el enlace de Meta/TikTok si los flags de self-hosted eran falsos. La disponibilidad del código no implica que el alta OAuth esté lista en cada negocio: las cuatro conexiones revisadas aún no tienen `chatwoot_admin_email`. Prodeseg Test tiene los flags de Meta y TikTok activos, pero carece de `chatwoot_platform_api_key` para su SSO self-hosted; Prodeseg Cloud no necesita esa clave. Esos datos deben completarse en la activación administrativa antes de probar la conexión de una red nueva. Las conexiones existentes no se borraron ni modificaron durante esta auditoría.

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-04 | Versión inicial: Telegram y Sitio web. |
| 2.0 | 2026-08-12 | Catálogo de 6 canales, descubrimiento de inboxes desconocidos, WhatsApp autoservicio, conexión asistida de Facebook/Instagram/TikTok (vía ticket de soporte + Simplia), salud por canal y reconexión. |
| 2.1 | 2026-08-12 | Runbook operativo de la conexión asistida, requisitos por canal, guía de diagnóstico, receta para añadir un canal nuevo y contrato de la API. |
| **3.0** | **2026-10-07** | **Se retira el modelo de ticket.** Facebook, Instagram y TikTok (y WhatsApp como alternativa a su formulario manual) pasan a un mecanismo de **enlace directo a Chatwoot**: el negocio hace el OAuth él mismo en la pantalla real de Chatwoot, sin que Simplia intervenga. Nuevo prerequisito documentado para self-hosted (Meta App/TikTok App por instancia) y los dos flags que lo controlan. |
| 3.1 | 2026-10-12 | Se invierte la prioridad de WhatsApp. El botón principal "Conectar" ahora abre el enlace a Chatwoot (Embedded Signup, misma pantalla real) primero — igual que Facebook/Instagram/TikTok — y el formulario manual con IDs de Meta Cloud API queda como alternativa con su propio enlace. Antes era al revés. Si el enlace no está listo (self-hosted sin la Meta App registrada), el botón principal cae automáticamente al formulario manual. |
| 4.0 | 2026-10-13 | Se retira la creación/elevación de agentes. El negocio pidió explícitamente no crear ningún agente nuevo (ni ligado a quien conecta, ni "de servicio") al pulsar "Conectar" — en su lugar, se reutiliza la cuenta administradora que Simplia YA tiene en cada Chatwoot del negocio (la misma con la que se aprovisionaron etiquetas/atributos/webhooks al activar). **Self-hosted**: SSO sin password vía Platform API de Chatwoot (`GET /platform/api/v1/users/{id}/login`) — documentado por Chatwoot como exclusivo de self-hosted; solo necesita el correo del admin, nunca el password. **Cloud**: no hay Platform API, así que se reutiliza/eleva esa misma cuenta como agente (nunca se crea una nueva por conexión, nunca se degrada). Esto también cierra el bug real "Account limit exceeded" (Chatwoot rechazando crear un agente nuevo por límite de licencias) — nunca se consume un cupo nuevo. Nuevos campos: `organization_chatwoot_accounts.chatwoot_admin_email` + vault `chatwoot_admin_password`/`chatwoot_platform_api_key`, capturados desde `/admin` → Suscripciones → Conexión de Chatwoot. |
| 4.1 | 2026-10-13 | Los mismos campos (correo + password/clave de Platform API) ahora también se piden en la primera activación (`/admin` → Empresas → Activaciones → "Chatwoot y OpenAI", opcional, no bloquea activar), no solo al reconectar un negocio ya activo — con la explicación completa de qué es la clave de Platform API y dónde conseguirla en ambos lugares. |
| 4.2 | 2026-10-13 | Dos bugs reales encontrados probando en vivo contra Test 3 (self-hosted → Cloud), corregidos el mismo día. (1) Cambiar de conexión dejaba vivos el correo y el secreto (password/clave de Platform API) de la conexión ANTERIOR, apuntando a una cuenta que puede ya no existir — `saveChatwootCredentialsForOrg` los limpia ahora siempre que detecta `connectionChanged`. (2) `chatwoot_base_url` puede guardar literalmente `"https://app.chatwoot.com"` para una conexión Cloud (no `NULL`) — ningún código debe derivar self-hosted-ness de `Boolean(chatwoot_base_url)`; `getStatusForOrg` expone ahora un campo `isSelfHosted` correcto (vía `isSelfHostedChatwootInstance()`) que el frontend consume en vez de re-derivarlo, cerrando una mala clasificación real que mostraba los controles de self-hosted para un negocio ya en Cloud. **Decisión explícita de producto, probada en vivo el mismo día**: el correo/password de Cloud SÍ se muestran al negocio (campos para copiar/pegar en el diálogo) cuando Chatwoot reta el login en un navegador nuevo — ver §2.2. |
| **4.3** | **2026-10-13** | **`delete_channel` deja de exigir fila de procedencia.** Decisión explícita del negocio: se puede eliminar desde `/integraciones` CUALQUIER bandeja que aparezca listada, sin excepción — incluido el WhatsApp que Simplia provisiona a mano en Chatwoot (antes protegido a propósito contra borrado accidental). `reconnect_channel` sigue exigiendo procedencia (solo renueva credenciales de canales que SimpliaLeads sabe recrear); eso no cambió. |
| 4.4 | 2026-11-16 | §4.4 documenta el **paso cero del negocio**: su portafolio comercial de Meta (Business Manager) tiene que existir antes de conectar cualquier canal de Meta, con la guía en video que se le entrega (tramos 1:26–5:00 y 8:08–9:30) y el detalle de qué roles hacen falta. Se deja escrito, además, que con el portafolio listo el Embedded Signup **crea la app de Meta for Developers por sí solo** y el cliente únicamente agrega el número: nada de tokens ni IDs a mano, que es solo la vía manual de §4.1. Es lo que afirman ahora los dos entregables de arranque (SL-ONB-003 y SL-ONB-004). |
| **4.5** | **2026-12-02** | **Asistente de Ventas por canal (§5.3).** Cada canal listado tiene su interruptor «Asistente de Ventas». Apagado, los mensajes de ese canal no llegan al asistente y Campañas → Seguimiento automático no escribe ahí; lo atiende el equipo. Tabla `public.organization_channel_bot_settings` (sin fila = encendido), acción `set_channel_bot_enabled`, `botEnabled` en `list_channels`. Pedido del dueño: «puede estar activo WhatsApp e Instagram pero Facebook desactivado». |
| **4.6** | **2026-12-15** | **Tres interruptores por canal (§5.3 bis).** Además del asistente, cada canal tiene el aviso «estamos fuera de horario» (asistente encendido) y el aviso «te responderemos lo antes posible» (asistente apagado). Un canal que el negocio conecta desde Integraciones entra con los tres apagados. Migración `20261215120000`, acción `set_channel_notice_enabled`. Pedido del dueño tras revisar Metrovalores y Prodeseg. |
| **4.7** | **2026-12-15** | **Invitación a WhatsApp del canal Sitio web (§5.3 ter).** El negocio escribe un mensaje y pega su enlace de WhatsApp (`wa.me`); el primer mensaje de cada conversación nueva del chat del sitio web lo recibe una sola vez. Lo manda `chatwoot-label-webhook` por la API de Chatwoot, sin modelo y sin tocar n8n. Migración `20261215140000` (pendiente de aplicar), acción `set_website_whatsapp_invite`. |

---

## 0. Qué cambió y por qué (relevante si vienes de la v2.1)

La v2.1 resolvía Facebook/Instagram/TikTok con un ticket de soporte: el negocio pedía la conexión, un agente de Simplia entraba a su Chatwoot y hacía el OAuth por él. Funcionaba, pero significaba que el negocio **nunca podía conectar ni desconectar esos tres canales por sí mismo** — exactamente lo que se pidió eliminar.

La limitación técnica de fondo **no cambió y sigue verificada hoy contra la documentación oficial de Chatwoot** (`developers.chatwoot.com/api-reference/inboxes/create-an-inbox`): `POST /inboxes` solo acepta `web_widget, api, email, line, telegram, whatsapp, sms`. Facebook, Instagram y TikTok solo se dan de alta con el OAuth que ejecuta la propia interfaz de Chatwoot — no existe, ni en Cloud ni en self-hosted, una llamada de API alternativa.

Lo que sí es nuevo es **cómo se resuelve sin ticket**: en vez de que un agente de Simplia haga el OAuth por el negocio dentro de Chatwoot, ahora es **el propio negocio** quien lo hace, en la pantalla real de Chatwoot, con nuestro dashboard solo de intermediario (ver §2). Esto significa relajar, solo para esa pantalla puntual, el principio de que "el negocio nunca ve Chatwoot" — una decisión consciente, con una mitigación de seguridad real (§2.2), no un descuido.

---

## 1. Los dos modos de conexión (ambos autoservicio, ninguno con ticket)

### Por API directa — el formulario de siempre

El negocio pega credenciales en un formulario y el canal queda listo en segundos. Chatwoot valida contra el proveedor **antes** de crear nada, así que un dato mal copiado da un error claro y no deja un canal a medias.

Canales: **WhatsApp** (Phone Number ID + Business Account ID + token permanente), **Telegram** (token de BotFather), **Sitio web** (solo la URL).

### Por enlace a Chatwoot — Facebook, Instagram, TikTok, y WhatsApp Embedded Signup

El negocio pulsa **«Conectar»**. Nuestro backend prepara el acceso (ver §2.2) y abre una pestaña nueva directo en la pantalla real de Chatwoot — el negocio hace login con su propia cuenta de Facebook/Instagram/TikTok y completa el OAuth ahí mismo, sin salir de su propia sesión. Al volver y pulsar «Ya conecté, verificar», reclamamos el canal nuevo y queda disponible exactamente igual que cualquier otro — con su estado de salud, su botón de eliminar, todo.

Canales: **Facebook, Instagram, TikTok**. **WhatsApp** también usa este camino como opción principal desde 2026-10-12 (Embedded Signup: inicias sesión con Facebook y Meta te deja elegir el número, sin copiar IDs a mano) — el formulario manual con Phone Number ID/Business Account ID/token sigue existiendo como alternativa, con su propio enlace, para quien ya tiene esos datos a mano. Si el enlace a Chatwoot no está listo (self-hosted sin la Meta App registrada, §3), el botón principal cae automáticamente al formulario manual, que no depende de eso.

> **Lo que NO cambia respecto al canal una vez conectado**: funciona exactamente igual sin importar cómo se conectó — el bot responde, las conversaciones entran al dashboard y el estado se monitorea igual. Lo único distinto es el mecanismo de alta.

---

## 2. Por qué Facebook/Instagram/TikTok necesitan este mecanismo

**Hallazgo verificado contra el código fuente de Chatwoot** (`Api::V1::Accounts::InboxesController` + `config/routes.rb`) y reconfirmado el 2026-10-07 contra la documentación oficial (`developers.chatwoot.com`):

> `POST /api/v1/accounts/{id}/inboxes` acepta únicamente los tipos
> `web_widget`, `api`, `email`, `line`, `telegram`, `whatsapp` y `sms`.

Facebook, Instagram y TikTok **no aparecen**. Se dan de alta con un handshake OAuth que ejecuta el propio Chatwoot:

| Canal | Ruta real en Chatwoot | Qué hace falta para usarla |
|---|---|---|
| Facebook | `POST /api/v1/accounts/:id/callbacks/register_facebook_page`, previo login con el Facebook JS SDK usando el App ID de Meta **de esa instancia de Chatwoot** | Una Meta App registrada en esa instancia — Chatwoot Cloud ya trae la suya; self-hosted no (§3). |
| Instagram | `POST /api/v1/accounts/:id/instagram/authorization` → Meta → `GET /instagram/callback` | Igual que Facebook — misma Meta App. |
| TikTok | `POST /api/v1/accounts/:id/tiktok/authorization` → `GET /tiktok/callback` | Una TikTok Developer App registrada en esa instancia. |

**WhatsApp Embedded Signup usa la MISMA Meta App que Facebook/Instagram** (el flujo vive dentro de la misma pantalla de Chatwoot) — por eso comparte el mismo flag de disponibilidad (`metaOauthAppReady`, §3).

### 2.1 Por qué ya no es un ticket de Simplia

La v2.1 descartó construir esto porque "el negocio nunca ve Chatwoot" era un principio del producto. Se mantiene la razón de fondo (no se construye una Meta App propia de Simplia — ver la tabla de abajo), pero se decidió relajar ese principio **solo para esta pantalla puntual**, con una mitigación real:

| Alternativa | Por qué no |
|---|---|
| **Meta App propia de Simplia, con botones nativos en nuestro dashboard** | Exige App Review de Meta (`pages_messaging`/`instagram_manage_messages`) y verificación de negocio — semanas de dependencia externa que no se resuelven escribiendo código. `SL-PMO-008` ya documenta el riesgo: una sola app de Meta para todos los clientes es un punto único de falla regulatorio. |
| **Seguir con el ticket de Simplia** | Es exactamente lo que se pidió eliminar: el negocio no podía conectar ni desconectar por sí mismo. |
| **Enlazar al negocio a la pantalla real de Chatwoot (lo que se construyó)** | Reutiliza el OAuth YA aprobado de Chatwoot (Cloud) sin esperar ninguna revisión externa. El costo es mostrar una pantalla de Chatwoot al negocio — mitigado en §2.2. |

### 2.2 Mecanismo (v4.0): reutilizar la cuenta administradora que Simplia ya tiene — nunca crear un agente nuevo

Crear una bandeja en Chatwoot es una acción de **Configuración**, que Chatwoot restringe al rol `administrator`. La versión 3.x resolvía esto creando/elevando un agente ligado al correo de quien pulsaba "Conectar" — el negocio pidió explícitamente eliminar eso: ni un agente ligado al usuario del negocio, ni un agente "de servicio" desechable. En su lugar se reutiliza la **cuenta administradora que Simplia YA tiene** en ese Chatwoot — la misma con la que se aprovisionaron etiquetas/atributos/webhooks al activar — guardada ahora en `organization_chatwoot_accounts.chatwoot_admin_email`.

El mecanismo real se bifurca por tipo de instancia, verificado contra el código fuente oficial de Chatwoot (no contra supuestos):

**Self-hosted — SSO sin password, 100% invisible.** Chatwoot documenta textualmente (`developers.chatwoot.com/contributing-guide/chatwoot-platform-apis.md`): *"These APIs are available only on self-hosted Chatwoot installations."* No es que a Cloud le falte una función — Chatwoot Inc. es el Super Admin de su propia infraestructura compartida, y un cliente de Cloud nunca recibe ese nivel de acceso sobre la instancia de otro cliente (igual que un cliente de RDS no tiene SSH root al servidor). Confirmado en el código real (`platform/api/v1/users_controller.rb`): `POST /platform/api/v1/users` con un correo que **ya existe** no crea un agente duplicado ni manda invitación — lo busca por correo (`User.from_email`) y lo **adopta** a la Platform App de Simplia (creada una vez por instancia, vía `/super_admin/platform_apps`). `GET /platform/api/v1/users/{id}/login` devuelve entonces una URL de un solo uso (`generate_sso_link`) que autentica el navegador sin pasar nunca por la pantalla de login. Solo se necesita el **correo** del admin — nunca su password.

1. `prepare_channel_oauth_handoff({channelType})`: `ensurePlatformUser()` adopta el correo administrador a la Platform App (sin duplicar, sin invitar) → `getPlatformSsoLoginUrl()` devuelve el enlace de un solo uso.
2. El negocio abre esa pestaña, queda autenticado automáticamente, y navega a Configuración → Bandejas → Agregar bandeja (la misma pantalla de siempre) para hacer el OAuth del canal él mismo.
3. `claim_channel_oauth_handoff({channelType})`: igual que antes — relee inboxes, reclama los nuevos. **Ya no degrada ningún rol**, porque nunca se creó ni se elevó ningún agente.

**Cloud — se reutiliza/eleva la misma cuenta, nunca se crea una nueva por conexión.** Chatwoot Cloud no expone Platform API a sus clientes. Se busca el correo administrador como agente de esa cuenta (`findChatwootAgentByEmail`); si de verdad no es agente todavía de ese sub-account en particular, se añade UNA VEZ con rol `administrator` (evento de alta normal de un agente humano, no una creación recurrente); si ya existe con un rol menor, se eleva. A partir de ahí **se queda como administrador para siempre** — nunca se degrada, porque es la cuenta real de Simplia, no una prestada.

> **Decisión explícita del negocio (2026-10-13): el correo y el password SÍ se muestran al negocio.** Cloud no tiene SSO sin password — la primera vez que el navegador de QUIEN conecta (que es el propio negocio, no solo Simplia) no tiene todavía una sesión de Chatwoot guardada, la pestaña nueva cae en la pantalla de login real de Chatwoot. `prepare_channel_oauth_handoff` devuelve `agentEmail` + `adminPasswordForDisplay` (solo en Cloud — self-hosted nunca lo necesita), y `ChannelOAuthHandoffDialog.tsx` los muestra en campos listos para copiar/pegar en ese caso. Se evaluaron las dos alternativas (mostrarlo al negocio vs. mantenerlo visible solo para Simplia, con un paso asistido la primera vez por navegador) y se eligió mostrarlo: esa cuenta de Chatwoot solo contiene los datos de ESE negocio, que ya controla todo lo que representa desde su propio dashboard — no es un secreto compartido entre varios clientes.

> **Hallazgo real que esto cierra de raíz**: la v3.x, al crear un agente nuevo en CADA conexión, chocó en vivo con el límite de licencias de Chatwoot Cloud ("Account limit exceeded. Please purchase more licenses."). Como ahora nunca se crea un agente nuevo por conexión (solo se reutiliza/eleva una vez la misma cuenta administradora ya existente), ese bug desaparece estructuralmente, no se parchea.

> **Verificación de device-verification de Chatwoot Cloud**: Chatwoot Cloud reta con un código de un solo uso enviado por correo cualquier login desde un navegador nunca visto (`spec/enterprise/controllers/enterprise/devise_overrides/device_verification_spec.rb`, activado de fábrica vía `DEVICE_VERIFICATION_ENABLED`). El código llega al correo de Simplia, no al del negocio. Una vez redimido, Chatwoot deja una cookie de dispositivo confiable (`cw_dv_<user_id>`) en ESE navegador que no vuelve a pedirlo — es un roce de **una sola vez por navegador**: con el correo/password ya visibles en el diálogo (ver arriba), el propio negocio puede completarlo sin depender de Simplia; después de eso, toda conexión futura desde esa misma máquina es 100% autoservicio sin ningún login de por medio. Self-hosted (Platform API) nunca dispara este reto.

> **Credenciales obsoletas al cambiar de conexión (hallazgo real 2026-10-13, probado en vivo contra Test 3 self-hosted → Cloud)**: cambiar la instancia/cuenta de Chatwoot conectada (self-hosted ↔ Cloud, o a una instancia/cuenta distinta) dejaba vivos `chatwoot_admin_email` y el secreto correspondiente (`chatwoot_admin_password`/`chatwoot_platform_api_key`) de la conexión ANTERIOR — apuntando a una cuenta que puede ni siquiera existir ya. `saveChatwootCredentialsForOrg` ahora limpia los tres (`chatwoot_admin_email` a `null`, y ambos secretos vía `delete_organization_secret`) cada vez que detecta `connectionChanged`, obligando a cargarlos de nuevo en vez de dejar algo que parece configurado pero no aplica. El mismo cambio detectó y corrigió un bug relacionado: `chatwoot_base_url` puede guardar literalmente `"https://app.chatwoot.com"` para una conexión Cloud (el fallback de `resolveOrganizationChatwootBaseUrl` lo escribe así en vez de dejarlo `NULL`), así que NINGÚN código — backend ni frontend — debe derivar self-hosted-ness de `Boolean(chatwoot_base_url)`; usar siempre `isSelfHostedChatwootInstance()` server-side y el campo `isSelfHosted` que `getStatusForOrg` ahora expone.

---

## 3. El prerequisito self-hosted: Meta App / TikTok App por instancia

**Esto es independiente de todo lo anterior y no se resuelve con código.** Un Chatwoot self-hosted no trae la Meta App ni la TikTok App que Chatwoot Cloud sí tiene — hay que registrarlas a mano, una vez por instancia, **antes** de que Facebook/Instagram/TikTok/WhatsApp Embedded Signup existan como opción en "Agregar bandeja" (verificado el 2026-10-07 contra `developers.chatwoot.com/self-hosted/configuration/features/integrations/facebook-channel-setup` e `instagram-channel-setup`):

- **Facebook + Instagram** (misma Meta App): crear una app en el Meta Developer Portal (tipo Business), agregar el producto Messenger (+ Instagram Graph API para Instagram), y registrar `FB_APP_ID` / `FB_APP_SECRET` / `IG_VERIFY_TOKEN` en el `/super_admin` de esa instancia (Chatwoot ≥1.22.1 — en versiones viejas, variables de entorno + reinicio del servidor).
- **TikTok**: su propia TikTok Developer App + acceso a la Business Messaging API (requiere aprobación de TikTok), configurada vía consola Rails de esa instancia (`Tiktok::AuthClient.update_webhook_callback`).

Ambos trámites son externos y pueden tardar — no son algo que este repositorio pueda completar por código. **Decisión operativa pendiente, sin resolver aquí**: si Simplia usa una Meta App compartida entre todas sus instancias self-hosted, o una por negocio — el mismo riesgo de punto único de falla que documenta `SL-PMO-008`, pero acotado al conjunto de self-hosted en vez de a todos los clientes.

### 3.1 Los dos flags que controlan esto

`public.organization_chatwoot_accounts.meta_oauth_app_ready` / `.tiktok_oauth_app_ready` (migración `20261007120000_chatwoot_oauth_apps_ready.sql`, ambos `default false`). Para Cloud compartido (`chatwoot_base_url` NULL) se ignoran — siempre se tratan como listos. Para self-hosted, el negocio ve el botón "Conectar" de esos canales deshabilitado con el aviso *"Este canal todavía no está habilitado para tu cuenta"* hasta que `/admin` → Empresas → Suscripciones → **Conexión de Chatwoot** marque el flag correspondiente (acción `admin_update_chatwoot_oauth_apps_status`), después de confirmar que la app ya está registrada en esa instancia.

### 3.2 WhatsApp y Telegram en self-hosted: sin este prerequisito

El formulario manual de WhatsApp y el autoservicio de Telegram/Sitio web **no dependen de ninguna Meta App ni de estos flags** — son API directa contra credenciales que el propio negocio trae (WhatsApp) o contra Telegram/el widget (que no usan Meta en absoluto). Un negocio self-hosted sin la Meta App registrada todavía puede conectar WhatsApp (formulario manual), Telegram y Sitio web sin ninguna limitación.

---

## 4. Qué necesita el negocio para cada canal

### 4.1 WhatsApp — formulario manual

1. Una **cuenta de WhatsApp Business (WABA)** en Meta Business Manager.
2. Un **número de teléfono** dado de alta en Cloud API (no puede estar registrado en la app de WhatsApp ni en WhatsApp Business sin darlo de baja ahí primero).
3. Un **token permanente de usuario de sistema** con `whatsapp_business_messaging` y `whatsapp_business_management`. Un token temporal del explorador de Graph caduca a las 24 horas.

Datos del formulario: número (formato internacional con `+`), Phone Number ID, Business Account ID (WABA) y el token permanente.

**Qué pasa por detrás**: Chatwoot valida contra la Graph API de Meta antes de crear el inbox; genera un `webhook_verify_token` y registra el webhook por sí solo. La URL de callback la construye Chatwoot como `{FRONTEND_URL}/webhooks/whatsapp/{número}` — si `FRONTEND_URL` de esa instancia self-hosted está mal, el alta parece exitosa y los mensajes nunca llegan. Ante un WhatsApp que conecta pero no recibe, revisar esa variable primero.

### 4.2 Telegram — autoservicio

Solo el token de BotFather (`123456:ABC-…`). Chatwoot llama a `getMe` antes de crear, así que un token inválido falla en el momento.

### 4.3 Sitio web — autoservicio

Solo la URL. Al terminar, la app muestra el `<script>` que se pega antes de `</body>`, con la URL real de la instancia del negocio (nunca `app.chatwoot.com` fijo).

### 4.4 Facebook / Instagram / TikTok / WhatsApp Embedded Signup — enlace a Chatwoot

Nada que preparar del lado de datos — el negocio solo necesita iniciar sesión con la cuenta correcta cuando llegue a la pantalla de Chatwoot:

- **Facebook**: página de empresa (no perfil personal), con rol de administrador sobre ella.
- **Instagram**: cuenta profesional (empresa o creador), vinculada a una página de Facebook.
- **TikTok**: cuenta de empresa con mensajería habilitada. Canal en **Beta** en Chatwoot.
- **WhatsApp Embedded Signup**: WABA existente o flujo para crearlo durante el propio Embedded Signup.

**Paso cero del negocio: su portafolio comercial de Meta** (el antiguo Business Manager, `business.facebook.com`). No es un requisito del código ni de Chatwoot, pero sin él los canales de Meta no se pueden conectar, y es donde más se traban los negocios en el arranque. Hace falta: el portafolio creado con el cliente como **administrador** (ser admin de la página no alcanza), la página de Facebook **dentro** del portafolio, el Instagram vinculado a esa página y en modo profesional, y la verificación del negocio iniciada (Meta la exige para levantar los límites de envío de WhatsApp y tarda días). Guía que se le entrega cuando no lo tiene creado: <https://www.youtube.com/watch?v=CcdGYXw-k6w> — tramos **1:26–5:00** (crear el portafolio) y **8:08–9:30** (agregar la página de Facebook). Está enlazada así en SL-ONB-003 y SL-ONB-004.

**Con el portafolio listo, el negocio no arma nada en Meta for Developers.** El Embedded Signup crea la aplicación de Meta por sí solo: el cliente inicia sesión con su Facebook, elige su portafolio y agrega el número. Ni app, ni token permanente, ni Phone Number ID a mano — eso es solo la vía manual de §4.1, para quien ya traía su propia app. Es el mensaje que se le da al cliente antes del arranque.

---

## 5. Salud por canal y diagnóstico

Sin cambios respecto a la v2.1 — tres señales reales, sin infraestructura nueva (ni tabla, ni cron, ni correos). El clasificador es puro (`src/domain/channels/channelHealth.ts`), existe una sola vez, y la Edge Function solo devuelve las señales en crudo.

| # | Señal | De dónde sale |
|---|---|---|
| 1 | Estado del proveedor | `provider_status_components` (sincroniza cada 5 min) |
| 2 | Estado del inbox | Existe en Chatwoot + `reauthorization_required` |
| 3 | Actividad real | Último mensaje entrante por inbox, de `cw.messages_v2` |

Precedencia: `no_conectado` › `requiere_reconexion` › `incidencia_proveedor` › `sin_actividad` › `operativo` › `sin_verificar`. La regla de frescura de 15 minutos solo descarta la señal del proveedor; con un mensaje reciente, el canal se dice que funciona aunque el proveedor esté desactualizado.

### 5.1 Reconexión

`reconnect_channel` (PATCH, no borra el inbox) sigue disponible solo para **Telegram y WhatsApp conectado por formulario manual** — los que tienen credenciales que renovar, y solo sobre canales con fila de procedencia. Sitio web no tiene credenciales que renovar.

**Un canal conectado por enlace a Chatwoot (Facebook/Instagram/TikTok/WhatsApp Embedded Signup) no tiene un botón de "reconectar" propio todavía.** Si Chatwoot marca `reauthorizationRequired`, la vía es desconectarlo (§7) y volver a conectarlo con "Conectar" — rehace el mismo enlace a Chatwoot. Limitación conocida, aceptada por ahora (§10).

### 5.2 Emparejamiento con los componentes del proveedor

Sin cambios — `Website` de Core Platform NO es el canal de Sitio web (el componente real es `Live-Chat Widget`); TikTok no tiene componente propio (`null` → "Sin verificar", correcto, no un error).

### 5.3 Asistente de Ventas por canal (2026-12-02)

Cada canal listado (también los de «Otros canales» y los que conectó Simplia) tiene un interruptor **«Asistente de Ventas»**. Ejemplo del pedido: WhatsApp e Instagram encendidos y Facebook apagado → el asistente responde solo en WhatsApp e Instagram.

| Encendido (por defecto) | Apagado |
|---|---|
| El asistente responde, etiqueta, puntúa y avisa fuera de horario | El mensaje **no llega al asistente**: no responde, no etiqueta, no puntúa, no avisa fuera de horario |
| Campañas → Seguimiento automático puede mandar sus recordatorios | Seguimiento automático **no** escribe en ese canal |
| — | Lo atiende el equipo desde Conversaciones o Chatwoot. La conversación sigue sincronizándose en la app como siempre |

- **Cómo funciona:** `chatwoot-label-webhook` mira `public.organization_channel_bot_settings` antes de encolar en `bot_event_deliveries`; con el canal apagado no encola. Es la única entrada al asistente (todos los negocios usan `bot_delivery_mode = 'durable'` y n8n descarta lo que no trae `x-simplia-delivery-id`), así que **n8n no cambió**. `claim_due_followups` excluye las conversaciones de ese inbox (migración `20261202100000`). Código: `_shared/channel-bot.ts`; interfaz: `src/features/integrations/ui/ChannelBotSwitch.tsx`.
- **Sin fila = encendido.** Solo se guarda lo que el negocio cambió. Si leer el ajuste falla, el asistente responde: un cliente sin respuesta en un canal encendido es peor que una respuesta de más en uno apagado.
- **Quién:** los mismos que ven la pestaña (`company_owner`, `company_admin`, Simplia). Queda en Ajustes → Actividad como «Encendió o apagó el asistente en un canal». No tiene candado de prueba.
- **Interruptor general:** Ajustes → Asistente de Ventas → Disponibilidad (`bre.projects.bot_enabled`) sigue mandando. Apagado allí, el asistente no responde en ningún canal aunque el canal diga «encendido».
- **«Asistente activo» no garantiza que responda en todos los canales.** Desde el 2026-12-08, Disponibilidad avisa en ámbar qué canales tienen el asistente apagado, con un enlace a Integraciones → Canales (`ChannelsAssistantOffNotice`, regla `describeChannelsWithAssistantOff` en `src/features/sales-assistant/domain/botSettings.ts`). Lee `list_channels` una vez al abrir la pestaña. **Por qué:** el 2026-12-02 a las 17:44 UTC un `platform_admin` apagó el asistente en tres canales de Metrovalores mientras se probaba este interruptor en producción, y quedaron así. Seis días después el dueño escribía por «Simplialeads» y no recibía respuesta, mientras Disponibilidad decía «Asistente activo»: los mensajes llegaban a `cw.messages_v2` y nunca a `bot_event_deliveries`. Se encendió de nuevo ese canal (migración `20261208190000`). **Si el asistente «no responde», revisa primero este interruptor** (`organization_channel_bot_settings` y `set_channel_bot_enabled` en `organization_action_log`) antes que n8n. **Al probar el interruptor en un negocio real, déjalo como estaba.**
- **Mensajes en cola:** apagar no retira lo que ya estaba encolado. Un mensaje que entró segundos antes de apagar todavía puede recibir respuesta.
- **Consecuencia a tener en cuenta:** las conversaciones de un canal apagado **no entran a «Leads por atender»**, porque esa bandeja se arma con lo que hace el asistente (derivaciones, avisos de fuera de horario, datos pendientes). El administrador las ve en «Listado de conversaciones» y puede mandarlas a un asesor con «Enviar a un asesor».

### 5.3 bis. Los dos avisos de cada canal (2026-12-15)

Cada canal tiene **tres interruptores**; el segundo cambia según el primero:

| Asistente | Segundo interruptor | Si está activado | Si está desactivado |
|---|---|---|---|
| Encendido | **Avisar cuando estemos fuera de horario** (`off_hours_notice_enabled`) | El cliente que escribe fuera del horario recibe UN aviso con la hora en que atienden (el texto del nodo `OUT_OF_HOURS_NOTICE` de n8n) | El asistente no dice nada; el mensaje queda en Conversaciones con la etiqueta `fuera_de_horario` |
| Apagado | **Avisar que le responderemos pronto** (`bot_off_notice_enabled`) | El cliente recibe «Gracias por tu mensaje. Te responderemos lo antes posible.» | Silencio total: lo atiende el equipo |

- **Son solo información.** No se guarda el mensaje del cliente para responderlo cuando abra el negocio ni cuando alguien vea la conversación: la respuesta la escribe una persona. Un aviso por conversación cada 12 horas (`claim_channel_off_notice` para el de asistente apagado; `assistant_incidents` para el de horario, como antes).
- **Valores:** sin fila = como antes (asistente encendido, aviso de horario **encendido**, aviso de asistente apagado **apagado**). Un canal que el negocio conecta desde Integraciones (Telegram, sitio web, WhatsApp manual y el reclamo por OAuth de Facebook, Instagram, TikTok y WhatsApp) **entra con los tres apagados** (`seedNewChannelNoticeSettings`, con `ignoreDuplicates`: reconectar no los reinicia). **Los canales que crea la activación (onboarding) no se siembran:** la prueba y el primer asistente necesitan responder ahí. Los canales que ya existían no cambian.
- **Quién manda el aviso de asistente apagado:** `chatwoot-label-webhook`, que es la única entrada al asistente. Reserva con `claim_channel_off_notice` antes de enviar, manda por la API de Chatwoot y marca `sent`/`failed` en `public.channel_off_notices` (se purga a los 30 días). No sale si el contacto tiene marcado `agente` (una persona ya lo atiende), nunca lanza (un fallo no hace reintentar el webhook de sincronización) y no usa el modelo ni se cobra.
- **Quién gobierna el aviso de fuera de horario:** `record_assistant_incident` (`kind = 'out_of_hours'`) busca el canal de la conversación en `cw.conversations_current_v2` y responde `notify: false` si el interruptor está apagado. La etiqueta `fuera_de_horario` se aplica igual. **n8n no cambió.** Si el canal no se encuentra o falla la lectura, avisa como siempre.
- **Pantalla:** `ChannelBotSwitch` + `ChannelNoticeSwitch`. El icono de información de cada aviso abre la explicación y una simulación de conversación con el aviso activado y desactivado (`src/domain/channels/channelNoticeExamples.ts`). Dominio ↔ funciones: `channelServiceNotices.ts` ↔ `_shared/channel-service-notices.ts` (copia exacta, guarda en `tests/features/channelServiceNotices.test.mjs`).
- **Probado en vivo (2026-12-15, Prodeseg Test, canal «Sitio web»):** los cuatro escenarios funcionan. Asistente encendido + aviso de horario encendido → el cliente recibe el aviso; asistente encendido + aviso apagado → no recibe nada y el mensaje entra bien; asistente apagado + aviso apagado → silencio; asistente apagado + aviso encendido → recibe «Gracias por tu mensaje. Te responderemos lo antes posible.». Confirma que el nodo `OUT_OF_HOURS_NOTICE` respeta `notify:false` sin cambiar n8n. **En producción desde el 2026-12-15** (migración `20261215120000`, funciones `chatwoot-label-webhook`, `qualification-runtime-api`, `organization-integrations-api`).
- **Al subir a producción:** `public.channel_off_notices` es una tabla con `organization_id`; cuando exista en producción y se refresque la foto `tests/features/cloneCatalog.*.json`, hay que decidirla en `TABLE_PLAN` (`scripts/pruebas/clone-plan.mjs`): se omite (registro de avisos ya mandados a clientes reales). Hoy no puede estar ahí porque `cloneOrganizationsPlan` exige que toda entrada exista en la foto de producción.
- **Consecuencia:** un canal nuevo que el negocio conecta no responde hasta que encienda el asistente en esa fila. Si «no responde» en un canal recién conectado, es esto.

- **Al eliminar el canal** se borra también su ajuste.

### 5.3 ter. Invitación a WhatsApp en el chat del sitio web (2026-12-15)

Pedido del dueño: «cuando se conecta el chat de la web, el asistente siempre debe enviar en el primer mensaje una invitación a su WhatsApp con el link, para que pasen a WhatsApp». En la tarjeta del canal **Sitio web** (Integraciones → Canales) hay un bloque «Invitar a WhatsApp»: interruptor, **mensaje editable** (con un texto sugerido), **enlace de WhatsApp** y una vista previa de lo que ve el visitante.

- **Cuándo sale:** en el **primer mensaje entrante** de una conversación nueva de ese chat, **una sola vez** y nunca más. Sale antes de que el asistente responda, y el asistente sigue igual que en los demás canales. **No sale** si el asistente está apagado en ese canal (un canal nuevo entra con el asistente apagado: la invitación espera a que lo enciendan), si el contacto tiene marcado `agente` (una persona ya lo atiende) o si la conversación ya tenía mensajes del visitante antes de encender la función (no se invita a conversaciones que ya existían).
- **Qué se manda:** el mensaje del negocio y, en otra línea, el enlace. El enlace **no** va dentro del mensaje: se concatena al enviar (`buildWebsiteInviteMessage`), así nunca queda partido ni duplicado.
- **Validación** (`src/domain/channels/websiteWhatsAppInvite.ts` ↔ `_shared/website-whatsapp-invite.ts`, copia exacta, guarda `websiteWhatsAppInvite.test.mjs`): el enlace es solo `https://wa.me/<dígitos>` o `https://api.whatsapp.com/send?phone=<dígitos>` (7 a 15 dígitos, sin `+`, sin parámetros); el mensaje es texto plano de hasta 300 caracteres, sin `<`, `>` ni caracteres de control, y se pinta siempre como texto (nunca HTML). La valida la pantalla, `organization-integrations-api` y la base (`CHECK` en las columnas).
- **Datos:** tres columnas en `public.organization_channel_bot_settings` (`website_whatsapp_invite_enabled` default `false`, `_message`, `_url`): sin fila o apagado no se manda nada, así que **aplicar la migración no cambia ningún canal**. La acción `set_website_whatsapp_invite` (administrador del negocio, auditada en Ajustes → Actividad como «Cambió la invitación a WhatsApp del chat del sitio web») solo acepta el inbox de tipo Sitio web y no toca los otros interruptores. `list_channels` devuelve `websiteWhatsAppInvite` solo para ese canal.
- **Una sola vez:** `public.claim_website_whatsapp_invite` (solo `service_role`) reserva antes de enviar. Su llave única `(organization_id, chatwoot_conversation_id)` en `public.website_whatsapp_invites` garantiza una invitación aunque Chatwoot reintente la entrega o lleguen dos mensajes a la vez; si hay un mensaje entrante anterior en `cw.messages_v2` deja una fila `skipped` y no invita. **Esa tabla nunca se purga por antigüedad** (clase E de `RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`): borrar una fila reinvitaría a una conversación vieja. `sendWebsiteWhatsAppInvite` (`_shared/channel-bot.ts`) nunca lanza: un fallo no hace reintentar el webhook de sincronización; queda `failed` con el motivo.
- **Por qué en el webhook y no en n8n (decisión):** `chatwoot-label-webhook` es la única entrada al asistente y ya envía el aviso de «asistente apagado» por la API de Chatwoot con el mismo patrón. Hacerlo en n8n habría exigido tocar los dos flujos de producción (`citas` y `reuniones`, ~195 nodos cada uno) y repetir la lógica de «una sola vez»; en el webhook no usa modelo, no se cobra y n8n no cambió (`N8N_WORKFLOW.md` sin cambios). Limitación conocida: el mensaje sale como mensaje saliente de Chatwoot, no como un turno del asistente, así que el historial de memoria del asistente (`n8n_chat_histories`) no lo ve.
- **Al subir a producción:** (1) `npx supabase db push --remote --yes` con `20261215140000`; (2) redesplegar `chatwoot-label-webhook` y `organization-integrations-api` (ambas importan `_shared/channel-bot.ts`; respetar su `verify_jwt` vivo); (3) regenerar `supabase/functions/_shared/database.types.ts` con `node scripts/gen-database-types.mjs` (necesita acceso a la base: hasta entonces las funciones tratan las columnas nuevas sin tipos, como con `channel_off_notices`); (4) `public.website_whatsapp_invites` es una tabla con `organization_id`: cuando exista en producción y se refresque la foto `tests/features/cloneCatalog.*.json`, decidirla en `TABLE_PLAN` (`scripts/pruebas/clone-plan.mjs`): se omite (registro de invitaciones ya mandadas a visitantes reales). Hoy no puede estar ahí porque `cloneOrganizationsPlan` exige que toda entrada exista en la foto de producción. (5) QA en vivo pendiente, solo en un negocio de prueba (el visitante escribe por el widget): invitación en el primer mensaje, ninguna en el segundo, ninguna con el asistente apagado.

---

## 6. Añadir un canal nuevo al catálogo

1. Añadir la entrada en los **dos** ficheros del catálogo (`src/domain/channels/channelCatalog.ts` y `supabase/functions/_shared/channel-catalog.ts`): `slug`, `label`, `description`, `chatwootChannelTypes`, `connection` (`self_service` | `assisted`), `trial`, `providerComponentMatchers`.
2. **Comprobar si Chatwoot lo crea por API** (§2). Si sí: añadir el helper en `_shared/chatwoot-channels.ts`, la acción `create_<canal>_channel`, el método cliente y los campos en `ChannelConnectDialog.tsx`. Si no: añadirlo a `OAUTH_HANDOFF_SLUGS` en `organization-integrations-api/index.ts` y a `isOauthHandoffChannel()` en `integrationsModel.ts` — el mecanismo de enlace a Chatwoot ya sirve sin más cambios.
3. Ampliar el CHECK de `public.organization_channels.channel_type` con una migración.
4. Icono en `CHANNEL_ICONS` (`ChannelCard.tsx`).
5. Tests: los de catálogo y paridad fallarán solos si algo no cuadra.

---

## 7. Contrato de la API

Todas las acciones viven en `organization-integrations-api` (reutiliza `requireOrgAdmin`, funciona bajo «Entrar como administrador»). Helper compartido: `supabase/functions/_shared/chatwoot-channels.ts`.

| Acción | Qué hace |
|---|---|
| `list_channels` | Todos los inboxes + salud + tier + `metaOauthAppReady`/`tiktokOauthAppReady` |
| `create_telegram_channel` / `create_website_channel` / `create_whatsapp_channel` | API directa (`POST /inboxes`) |
| `prepare_channel_oauth_handoff` | Self-hosted: SSO de Platform API con la cuenta admin (sin password). Cloud: reutiliza/eleva esa misma cuenta como agente (nunca crea una nueva por conexión). Devuelve la URL de acceso. |
| `claim_channel_oauth_handoff` | Relee inboxes, reclama los nuevos del tipo pedido — ya no degrada ningún rol |
| `reconnect_channel` | `PATCH /inboxes/{id}` — solo Telegram y WhatsApp manual, solo con procedencia propia |
| `delete_channel` | `DELETE /inboxes/{id}` — CUALQUIER canal listado, con o sin procedencia propia (decisión explícita 2026-10-13: incluye el WhatsApp provisionado a mano por Simplia). Borra también su fila de `organization_channel_bot_settings` |
| `set_channel_bot_enabled` | `{inboxId, enabled, channelName?}` → enciende o apaga el Asistente de Ventas en ese canal (§5.3). Solo toca nuestra tabla, nunca Chatwoot. Vale para cualquier canal listado. Auditado |
| `set_channel_notice_enabled` | `{inboxId, notice: "off_hours"|"bot_off", enabled, channelName?}` → enciende o apaga uno de los dos avisos del canal (§5.3 bis). No toca el interruptor del asistente. Auditado |
| `admin_update_chatwoot_oauth_apps_status` *(solo `/admin`)* | Marca que Simplia ya registró la Meta App/TikTok App de una instancia self-hosted |
| `admin_save_chatwoot_admin_login` *(solo `/admin`)* | Guarda el correo (siempre) y el password de Cloud o la clave de Platform API de self-hosted (según corresponda) de la cuenta administradora que Simplia ya tiene en ese Chatwoot |

Respuesta de `list_channels` (forma actual — ya sin `requests`):

```jsonc
{
  "ok": true,
  "chatwootConfigured": true,
  "planTier": "paid",
  "channels": [{
    "id": 1, "name": "Telegram …",
    "channelType": "telegram",
    "chatwootChannelType": "Channel::Telegram",
    "unknownChannelLabel": null,
    "websiteUrl": null, "phoneNumber": null, "provider": null,
    "reauthorizationRequired": false,
    "createdBySimpliaLeads": true,
    "lastInboundAt": "2026-10-07T…",
    "botEnabled": true
  }],
  "providerStatusBySlug": { "whatsapp": "operational", "tiktok": null },
  "providerLastSuccessAt": "2026-10-07T01:30:04Z",
  "metaOauthAppReady": true,
  "tiktokOauthAppReady": true
}
```

### 7.1 Gate de plan

Sin cambios — `enforceChannelPlanGate()` cuenta filas de `public.organization_channels`, no inboxes de Chatwoot, así que un canal reclamado por enlace a Chatwoot cuenta igual que uno creado por formulario.

### 7.2 Errores de Chatwoot: motivo, no texto crudo

Sin cambios — `ChatwootChannelsError` clasifica el fallo en `credentials_rejected` (401/403), `unreachable` o `provider_error`; `list_channels` lo devuelve como estado de la página (HTTP 200 con `failure`), nunca como una excepción sin registrar.

---

## 8. Datos

`public.organization_channels` sigue respondiendo solo **«¿este inbox tiene procedencia desde SimpliaLeads?»** — nunca guarda nombre, URL ni credenciales. Un canal conectado por enlace a Chatwoot también obtiene su fila de procedencia (al reclamarlo). Esa procedencia sigue importando para el gate de plan (`enforceChannelPlanGate()`, §7.1) y para `reconnect_channel` (solo renueva credenciales de canales que SimpliaLeads sabe cómo recrear) — pero **ya no para `delete_channel`** (2026-10-13): eliminar funciona para cualquier canal listado, tenga o no fila de procedencia.

`public.organization_channel_bot_settings` (migración `20261202100000`) — `(organization_id, chatwoot_account_id, chatwoot_inbox_id)` → `bot_enabled`, `updated_at`, `updated_by`. Sin fila = asistente encendido (§5.3). RLS encendida y sin grants para `anon`/`authenticated`: solo la tocan `service_role` y `claim_due_followups`. Se borra en cascada con el negocio.

`public.organization_chatwoot_accounts.meta_oauth_app_ready` / `.tiktok_oauth_app_ready` (migración `20261007120000`) — dos flags, sin secretos.

`public.organization_chatwoot_accounts.chatwoot_admin_email` (migración `20261013120000`) — el correo de la cuenta administradora que Simplia ya tiene en ese Chatwoot, no es secreto. Vault `chatwoot_admin_password` (Cloud, respaldo poco frecuente) / `chatwoot_platform_api_key` (self-hosted, el `access_token` de la Platform App) — misma mecánica que `chatwoot_api_token`, acción `admin_save_chatwoot_admin_login`. **Se puede cargar en dos lugares** (mismos campos, misma acción): en la **primera activación** (`/admin` → Empresas → Activaciones → "Chatwoot y OpenAI", opcional — no bloquea activar el dashboard si todavía no se tiene a mano) y después, para cambiarla, en `/admin` → Empresas → Suscripciones → Conexión de Chatwoot.

---

## 9. Verificación

```sh
npm run check
```

Tests propios: `tests/domain/channelCatalog.test.mjs`, `tests/domain/channelHealth.test.mjs`, `tests/features/channelCatalogParity.test.mjs`, `tests/features/integrationsModel.test.mjs`, `tests/domain/planTier.test.mjs`, `tests/features/channelBotToggle.test.mjs` (asistente por canal: lectura del inbox del evento, filtro antes de la cola, falla abierta, `claim_due_followups`, permisos y pantalla).

**Verificación en vivo bloqueada el 2026-10-07 y todavía pendiente el 2026-10-13**: Test 3/Test 4 (self-hosted) estaban caídas (503 "no available server") cuando se construyó la v3.x, y el mecanismo v4.0 (Platform API/SSO self-hosted, agente reutilizado en Cloud) tampoco se ha probado contra una instancia real todavía. Lo construido se apoya en el código fuente oficial de Chatwoot, leído directamente (no en su documentación pública, que no detalla el header de autenticación de la Platform API ni el comportamiento exacto de adopción-por-correo): `platform_controller.rb`, `access_token_auth_helper.rb`, `platform/api/v1/users_controller.rb` y `sso_authenticatable.rb` del repositorio `chatwoot/chatwoot`. **Pendiente**: la primera verificación real en navegador contra una instancia self-hosted viva (crear la Platform App en `/super_admin/platform_apps`, guardar su `access_token` desde `/admin` → Conexión de Chatwoot, y confirmar que el enlace de SSO deja el navegador autenticado) y contra una cuenta Cloud real (confirmar que reutilizar/elevar el agente existente resuelve el error de licencias sin crear uno nuevo).

## 10. Pendiente

- **Asistente por canal (§5.3): prueba en el navegador.** Apagar un canal en un negocio de prueba, escribir por ese canal y comprobar que el asistente no contesta y que otro canal encendido sí. Escribir a un canal encendido llama al modelo: exige la aprobación de costo de `docs/qa/BATERIA_CONVERSACIONAL.md`. Solo la mitad «apagado» se puede comprobar sin costo.
- **Asistente por canal: ¿las conversaciones de un canal apagado deberían repartirse solas a un asesor?** Hoy no entran a «Leads por atender» (§5.3). Decisión de producto pendiente.
- **Verificación en vivo del mecanismo completo** (§9) — bloqueada por la caída de Test 3/Test 4, no por el diseño.
- **El prerequisito self-hosted (§3) no se ha ejecutado para ningún negocio todavía** — ningún self-hosted tiene hoy `meta_oauth_app_ready`/`tiktok_oauth_app_ready` en `true`. Es un trámite externo (Meta/TikTok App Review) que no se resuelve con código.
- **Reconexión de un canal conectado por enlace a Chatwoot** (§5.1) no tiene botón propio — la vía hoy es desconectar y volver a conectar.
- **Decisión operativa sin resolver**: Meta App compartida entre instancias self-hosted vs. una por negocio (§3).
- **Prueba de extremo a extremo con credenciales reales de Meta Cloud API** para WhatsApp manual: sigue sin ejecutarse (requiere una cuenta de WhatsApp Business real).
- **Contenido de ayuda al cliente**: no hay FAQ publicada en `/ayuda` explicando el enlace a Chatwoot. Tarea de contenido, no de código.
