# Canales de Chatwoot en `/integraciones`

| Campo | Valor |
|-------|-------|
| Estado | Implementado y desplegado en producción |
| Versión | 3.1 |
| Fecha | 12 de octubre de 2026 |
| Responsable | Simplia — Producto y Tecnología |
| Audiencia | Producto, Soporte/Operaciones, Desarrollo |
| Decisión de producto | `docs/business/SL-PMO-013_Conexion_Asistida_Canales_Meta_v1.0.md` (el modelo de ticket que describía quedó superado — ver §0) |
| No confundir con | `docs/integraciones/META_ADS_Y_CAPI.md` — la **otra** pestaña de `/integraciones`. Aquí «Meta» es Facebook/Instagram como canal de *conversación*; allí es *publicidad* y *eventos de conversión*. |
| Diferenciación por plan | `docs/business/SL-PMO-011_Diferenciacion_Free_Trial_vs_Pagado_v1.0.md` |
| Versión simple para el cliente | `docs/onboarding-cliente/guias-simples-integraciones/GUIA_WHATSAPP.html`, `GUIA_FACEBOOK.html`, `GUIA_INSTAGRAM.html`, `GUIA_TIKTOK.html` — actualizadas en esta versión: ya no describen un ticket de soporte. |

Módulo cliente en `/integraciones` (sidebar, solo `company_owner` / `company_admin`). Deja al negocio **conectar y desconectar él mismo** los seis canales — WhatsApp, Telegram, Sitio web, Facebook, Instagram y TikTok — sin pedir ayuda a Simplia ni abrir un ticket.

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-04 | Versión inicial: Telegram y Sitio web. |
| 2.0 | 2026-08-12 | Catálogo de 6 canales, descubrimiento de inboxes desconocidos, WhatsApp autoservicio, conexión asistida de Facebook/Instagram/TikTok (vía ticket de soporte + Simplia), salud por canal y reconexión. |
| 2.1 | 2026-08-12 | Runbook operativo de la conexión asistida, requisitos por canal, guía de diagnóstico, receta para añadir un canal nuevo y contrato de la API. |
| **3.0** | **2026-10-07** | **Se retira el modelo de ticket.** Facebook, Instagram y TikTok (y WhatsApp como alternativa a su formulario manual) pasan a un mecanismo de **enlace directo a Chatwoot**: el negocio hace el OAuth él mismo en la pantalla real de Chatwoot, sin que Simplia intervenga. Nuevo prerequisito documentado para self-hosted (Meta App/TikTok App por instancia) y los dos flags que lo controlan. |
| **3.1** | **2026-10-12** | **Se invierte la prioridad de WhatsApp.** El botón principal "Conectar" ahora abre el enlace a Chatwoot (Embedded Signup, misma pantalla real) primero — igual que Facebook/Instagram/TikTok — y el formulario manual con IDs de Meta Cloud API queda como alternativa con su propio enlace. Antes era al revés. Si el enlace no está listo (self-hosted sin la Meta App registrada), el botón principal cae automáticamente al formulario manual. |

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

### 2.2 Mecanismo y su mitigación de seguridad

Crear una bandeja en Chatwoot es una acción de **Configuración**, que Chatwoot restringe al rol `administrator` — un agente normal (`agent`) no puede. El negocio no tiene ningún usuario de Chatwoot propio (nunca lo tuvo). El mecanismo:

1. **`prepare_channel_oauth_handoff({channelType})`**: busca un agente de Chatwoot con el correo del usuario que llama; si no existe, lo crea con rol `administrator` (Chatwoot le manda su propio correo de invitación para fijar contraseña — primera vez únicamente); si existe con un rol menor, lo eleva a `administrator`. Devuelve la URL real de la pantalla de Chatwoot donde se agrega una bandeja.
2. El negocio abre esa pantalla en una pestaña nueva, inicia sesión (la primera vez, acepta la invitación de Chatwoot) y hace el OAuth del canal él mismo.
3. **`claim_channel_oauth_handoff({channelType})`**: relee los inboxes de esa cuenta, encuentra los del tipo pedido que todavía no tienen fila de procedencia en `organization_channels`, los reclama (misma tabla que usan WhatsApp/Telegram/Sitio web) — y **siempre**, haya o no canal nuevo, degrada ese agente de vuelta a `agent`.

La ventana en la que ese usuario tiene privilegios de administrador en Chatwoot dura solo los minutos entre `prepare` y `claim` — nunca queda abierta. Una vez reclamado, el canal es indistinguible de uno autoservicio por API: tiene fila de procedencia, así que el botón de eliminar ya funciona sin tocar esa lógica (§7).

> **Nunca se construyó, ni se necesitó, ningún mecanismo de SSO/Platform API de Chatwoot** para esto — ese camino existe en Chatwoot (`GET /platform/api/v1/users/{id}/login`) pero solo en self-hosted con acceso Super Admin, y solo sobre cuentas/usuarios creados por esa misma Platform API — no sirve para una cuenta ya existente creada por la vía normal. El mecanismo de arriba (crear/elevar un agente con la API normal de cuenta) funciona igual en Cloud y en self-hosted, sin ese requisito.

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
| `prepare_channel_oauth_handoff` | Eleva/crea el agente del negocio a `administrator`, devuelve la URL de "Agregar bandeja" |
| `claim_channel_oauth_handoff` | Relee inboxes, reclama los nuevos del tipo pedido, degrada el agente de vuelta a `agent` |
| `reconnect_channel` | `PATCH /inboxes/{id}` — solo Telegram y WhatsApp manual, solo con procedencia propia |
| `delete_channel` | `DELETE /inboxes/{id}` — cualquier canal con procedencia propia, sin importar si se creó por API o por enlace a Chatwoot |
| `admin_update_chatwoot_oauth_apps_status` *(solo `/admin`)* | Marca que Simplia ya registró la Meta App/TikTok App de una instancia self-hosted |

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
    "lastInboundAt": "2026-10-07T…"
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

`public.organization_channels` sigue respondiendo solo **«¿este inbox tiene procedencia desde SimpliaLeads?»** — nunca guarda nombre, URL ni credenciales. La diferencia con la v2.1: ahora un canal conectado por enlace a Chatwoot **también** obtiene su fila de procedencia (al reclamarlo), así que el botón de eliminar funciona para los seis canales por igual, sin ninguna excepción por cómo se conectaron.

`public.organization_chatwoot_accounts.meta_oauth_app_ready` / `.tiktok_oauth_app_ready` (migración `20261007120000`) son los únicos datos nuevos — dos flags, sin secretos.

---

## 9. Verificación

```sh
npm run check
```

Tests propios: `tests/domain/channelCatalog.test.mjs`, `tests/domain/channelHealth.test.mjs`, `tests/features/channelCatalogParity.test.mjs`, `tests/features/integrationsModel.test.mjs`, `tests/domain/planTier.test.mjs`.

**Verificación en vivo bloqueada el 2026-10-07**: antes de construir esto se intentó confirmar contra Test 3/Test 4 (self-hosted) que elevar un agente a `administrator` por API realmente habilita crear una bandeja (y que `agent` no puede), y la URL real de la pantalla de "Agregar bandeja" en la versión de Chatwoot que corren esas instancias. **Ambas instancias estaban caídas** (503 "no available server" hasta en la raíz del dominio — problema de infraestructura ajeno a este cambio) y el token de Railway disponible tampoco autenticó contra su API para reiniciarlas. Lo construido se apoya en la documentación oficial de Chatwoot (confirmada por dos fuentes independientes: la referencia de API y los artículos de ayuda — "Administrator: acceso completo a configuración" vs "Agent: solo gestiona conversaciones"), y la URL del wizard apunta a la pantalla general de Configuración → Bandejas (no a un sub-path con el canal preseleccionado, precisamente para no depender de adivinar una ruta exacta). **Pendiente**: la primera verificación real en navegador contra una instancia viva, y reiniciar Test 3/Test 4.

## 10. Pendiente

- **Verificación en vivo del mecanismo completo** (§9) — bloqueada por la caída de Test 3/Test 4, no por el diseño.
- **El prerequisito self-hosted (§3) no se ha ejecutado para ningún negocio todavía** — ningún self-hosted tiene hoy `meta_oauth_app_ready`/`tiktok_oauth_app_ready` en `true`. Es un trámite externo (Meta/TikTok App Review) que no se resuelve con código.
- **Reconexión de un canal conectado por enlace a Chatwoot** (§5.1) no tiene botón propio — la vía hoy es desconectar y volver a conectar.
- **Decisión operativa sin resolver**: Meta App compartida entre instancias self-hosted vs. una por negocio (§3).
- **Prueba de extremo a extremo con credenciales reales de Meta Cloud API** para WhatsApp manual: sigue sin ejecutarse (requiere una cuenta de WhatsApp Business real).
- **Contenido de ayuda al cliente**: no hay FAQ publicada en `/ayuda` explicando el enlace a Chatwoot. Tarea de contenido, no de código.
