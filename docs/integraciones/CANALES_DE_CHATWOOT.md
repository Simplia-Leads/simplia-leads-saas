# Canales de Chatwoot en `/integraciones`

| Campo | Valor |
|-------|-------|
| Estado | Implementado y desplegado en producción |
| Versión | 2.1 |
| Fecha | 12 de agosto de 2026 |
| Responsable | Simplia — Producto y Tecnología |
| Audiencia | Producto, Soporte/Operaciones, Desarrollo |
| Decisión de producto | `docs/business/SL-PMO-013_Conexion_Asistida_Canales_Meta_v1.0.md` |
| No confundir con | `docs/integraciones/META_ADS_Y_CAPI.md` — la **otra** pestaña de `/integraciones`. Aquí «Meta» es Facebook/Instagram como canal de *conversación*; allí es *publicidad* (rendimiento de campañas) y *eventos de conversión*. Son productos distintos y viven en pestañas separadas justamente para no mezclarlos. |
| Diferenciación por plan | `docs/business/SL-PMO-011_Diferenciacion_Free_Trial_vs_Pagado_v1.0.md` |

Módulo cliente en `/integraciones` (sidebar, solo `company_owner` / `company_admin`). Deja al negocio ver y gestionar los canales por los que le escriben sus clientes, **sin abrir nunca Chatwoot**.

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-04 | Versión inicial: Telegram y Sitio web. |
| 2.0 | 2026-08-12 | Catálogo de 6 canales, descubrimiento de inboxes desconocidos, WhatsApp autoservicio, conexión asistida de Facebook/Instagram/TikTok, salud por canal y reconexión. |
| 2.1 | 2026-08-12 | Runbook operativo de la conexión asistida, requisitos por canal, guía de diagnóstico, receta para añadir un canal nuevo y contrato de la API. |

---

## 1. Los dos modos de conexión

Todo el módulo gira alrededor de una distinción. No es una preferencia de producto: es una **limitación real de la API de Chatwoot** (§2).

### Autoservicio — el negocio lo conecta solo

El negocio pega unas credenciales en un formulario y el canal queda listo en segundos, sin que Simplia intervenga. Chatwoot valida las credenciales contra el proveedor **antes** de crear nada, así que un dato mal copiado da un error claro y no deja un canal a medias.

Canales: **WhatsApp, Telegram, Sitio web**.

### Asistida — lo conecta Simplia a petición

El negocio pulsa **«Solicitar conexión»**, escribe qué cuenta quiere conectar y eso genera un **ticket de soporte normal** (número `SUP-…`, prioridad, SLA, aviso por correo al equipo, seguimiento en *Ayuda → Mis solicitudes*). Un agente de Simplia entra a la cuenta de Chatwoot de ese negocio, completa el OAuth con Meta/TikTok y responde el ticket.

Canales: **Facebook, Instagram, TikTok**.

Mientras el ticket está abierto, la tarjeta muestra «Solicitud SUP-000123 en curso» y el botón queda deshabilitado, así que no se puede pedir dos veces. Cuando el canal existe, la tarjeta lo muestra como cualquier otro —con su estado de salud— pero con la etiqueta **«Lo conectó Simplia»** y sin botón de eliminar: los canales asistidos los gestiona Simplia de principio a fin.

> **Lo que NO significa «asistida»:** no es una versión degradada ni un «próximamente». El canal, una vez conectado, funciona exactamente igual que los demás — el bot responde en él, las conversaciones entran al dashboard y el estado se monitorea igual. Lo único distinto es **quién ejecuta el alta**.

---

## 2. Por qué tres canales no pueden ser autoservicio

**Hallazgo verificado contra el código fuente de Chatwoot** (`Api::V1::Accounts::InboxesController` + `config/routes.rb`), no contra su documentación pública:

> `POST /api/v1/accounts/{id}/inboxes` acepta únicamente los tipos
> `web_widget`, `api`, `email`, `line`, `telegram`, `whatsapp` y `sms`.

Facebook, Instagram y TikTok **no aparecen**. Se dan de alta con un handshake OAuth que ejecuta el propio Chatwoot:

| Canal | Ruta real en Chatwoot | Por qué no podemos ejecutarla |
|---|---|---|
| Facebook | `POST /api/v1/accounts/:id/callbacks/register_facebook_page`, previo login con el **Facebook JS SDK usando el App ID de Meta de Chatwoot** | Meta restringe ese login a los dominios declarados en **esa** app. Desde el dominio de SimpliaLeads, Meta lo rechaza. |
| Instagram | `POST /api/v1/accounts/:id/instagram/authorization` → Meta → `GET /instagram/callback` | El callback pertenece a Chatwoot y usa su app; el flujo termina fuera de nuestro control. |
| TikTok | `POST /api/v1/accounts/:id/tiktok/authorization` → `GET /tiktok/callback` | Igual que Instagram. |

**WhatsApp sí es creable por API** — es el único canal de Meta que lo es — porque no usa la app de Chatwoot: usa las credenciales de Meta Cloud API **del propio negocio**.

### 2.1 Alternativas descartadas (y por qué)

| Alternativa | Por qué no |
|---|---|
| **Meta App propia de Simplia** | (a) Exige App Review de Meta para `pages_messaging` / `instagram_manage_messages` más verificación de negocio: semanas de dependencia externa. (b) `SL-PMO-008` ya documenta el riesgo estructural: **una sola app de Meta para todos los clientes es un punto único de falla regulatorio** — si Meta la suspende por el comportamiento de un cliente, caen los canales de todos. (c) En Chatwoot Cloud la página debe estar suscrita al webhook de la app **de Chatwoot**; un token emitido por nuestra app no serviría. |
| **Enlazar al negocio a la interfaz de Chatwoot** | El negocio nunca ve Chatwoot. Es un principio del producto, no una preferencia estética. |
| **Dejarlos como «Próximamente»** | No dice nada útil sobre un canal que quizá ya está conectado y funcionando. |

> Si algún día se decide asumir el coste y el riesgo de una Meta App propia, **la decisión es reversible sin tocar la interfaz**: basta cambiar esos canales de `assisted` a `self_service` en el catálogo (§6).

---

## 3. Qué necesita el negocio para cada canal

### 3.1 WhatsApp (autoservicio)

Requisitos previos, **todos del lado de Meta**:

1. Una **cuenta de WhatsApp Business (WABA)** en Meta Business Manager.
2. Un **número de teléfono** dado de alta en Cloud API. **No puede estar registrado en la app de WhatsApp ni en WhatsApp Business**; si lo está, hay que darlo de baja allí primero.
3. Un **token permanente de usuario de sistema** con los permisos **`whatsapp_business_messaging`** y **`whatsapp_business_management`**. Un token temporal del explorador de Graph **no sirve: caduca a las 24 horas** y el canal dejará de funcionar sin avisar.

Datos que se pegan en el formulario: número (formato internacional con `+`), **Phone Number ID**, **Business Account ID (WABA)** y el token permanente.

**Qué pasa por detrás** (relevante para diagnosticar):

- Chatwoot valida las credenciales contra la Graph API de Meta antes de crear el inbox (`GET {WABA}/message_templates` y `GET {WABA}/phone_numbers`). Credenciales malas ⇒ error claro y **ningún inbox creado**.
- Chatwoot genera un `webhook_verify_token` y **registra el webhook por sí solo** (`Whatsapp::WebhookSetupService`), suscribiendo los campos `messages` y `smb_message_echoes`. Por eso el token necesita **también** `whatsapp_business_management`: sin ese permiso, el alta falla.
- La URL de callback la construye Chatwoot como `{FRONTEND_URL}/webhooks/whatsapp/{número}`, donde `FRONTEND_URL` es una variable de entorno **de la instancia de Chatwoot**.

> ⚠️ **Gotcha de self-hosted.** Cada negocio tiene su propia instancia de Chatwoot (Railway). Si `FRONTEND_URL` de esa instancia está mal, el webhook se registra apuntando al host equivocado: el alta parece exitosa y **los mensajes no llegan nunca**. Ante un WhatsApp que se conecta pero no recibe, revisar esa variable **antes** que cualquier otra cosa.

### 3.2 Telegram (autoservicio)

Solo hace falta el **token de BotFather** (formato `123456:ABC-…`). Chatwoot llama a `getMe` de Telegram antes de crear, así que un token inválido o revocado falla en el momento y nunca deja un inbox a medias.

### 3.3 Sitio web (autoservicio)

Solo la **dirección de la página**. Al terminar, la aplicación muestra un fragmento `<script>` que el negocio pega antes de `</body>`. El fragmento usa la **URL real de la instancia de ese negocio**, nunca `app.chatwoot.com` fijo, para que funcione también en self-hosted.

### 3.4 Facebook / Instagram / TikTok (asistida)

Lo que aporta el negocio al solicitar: la página o el usuario que quiere conectar. Lo demás lo hace Simplia (§4).

Requisitos del lado del negocio, que conviene confirmar antes de agendar el trabajo:

- **Facebook**: página de empresa (no perfil personal) y que quien autorice tenga rol de administrador sobre ella.
- **Instagram**: cuenta **profesional** (empresa o creador) **vinculada a una página de Facebook**, con los mensajes accesibles a herramientas externas.
- **TikTok**: cuenta de empresa con la mensajería habilitada. El canal está en **Beta** en Chatwoot.

---

## 4. Runbook operativo: atender una conexión asistida

**Audiencia: soporte/operaciones de Simplia.** Disparador: entra un ticket cuyo `module` empieza por `integraciones:`.

1. **Identificar el canal y el negocio.** El campo `module` del ticket trae el canal (`integraciones:facebook`, `integraciones:instagram`, `integraciones:tiktok`). La descripción trae lo que aportó el negocio (página o usuario).
2. **Confirmar que el plan lo cubre.** Los tres canales son **solo de pago**. Una organización en prueba gratuita ni siquiera puede abrir el diálogo, pero conviene verificarlo si el ticket llegó por otra vía.
3. **Verificar los requisitos previos** del canal (§3.4) con el negocio. Es el paso que más tiempo ahorra: una cuenta de Instagram no profesional o una página sin administrador bloquean el alta a mitad del proceso.
4. **Entrar a la cuenta de Chatwoot de ese negocio.** La URL está en `public.organization_chatwoot_accounts.chatwoot_base_url` (cada negocio tiene su instancia). Desde `/admin` se puede localizar el negocio y su activación.
5. **Crear el inbox**: *Settings → Inboxes → Add Inbox* → el canal correspondiente → completar el OAuth con la cuenta del negocio (el negocio debe autorizar con sus credenciales de Meta/TikTok; se coordina con él, normalmente en una llamada corta).
6. **Asignar agentes** al inbox recién creado, igual que en cualquier alta.
7. **No hace falta tocar nada más.** Las 10 etiquetas y los 18 atributos de contacto se provisionan **a nivel de cuenta**, y el webhook `message_created` del «SimpliaLeads Bot» apunta **a la cuenta completa, no a un inbox concreto**: el bot responde en el canal nuevo sin configuración adicional.
8. **Comprobar en `/integraciones`** (con «Entrar como administrador» sobre ese negocio) que la tarjeta del canal ya lo muestra. Aparecerá con la etiqueta **«Lo conectó Simplia»** y sin botón de eliminar — es lo esperado.
9. **Responder y resolver el ticket.** Al resolverlo, el negocio recibe correo y el botón «Solicitar conexión» vuelve a habilitarse (por si quiere conectar otra página).

### 4.1 Por qué el canal asistido no queda «gestionable» por el negocio

`public.organization_channels` solo registra los inboxes creados **desde SimpliaLeads**. Un inbox que crea un agente directamente en Chatwoot no genera esa fila, y sin ella el módulo no permite eliminarlo ni reconectarlo. Es deliberado: evita que un negocio borre por error un canal cuya alta costó una coordinación con Meta. Si en el futuro se quisiera cederle el control, bastaría insertar la fila de procedencia correspondiente.

---

## 5. Salud por canal y diagnóstico

Tres señales reales, **sin infraestructura nueva** (ni tabla, ni cron, ni correos). El clasificador es puro (`src/domain/channels/channelHealth.ts`) y existe **una sola vez**: la Edge Function devuelve las señales en crudo y el frontend las clasifica.

| # | Señal | De dónde sale |
|---|---|---|
| 1 | Estado del proveedor | `provider_status_components` (ya se sincroniza cada 5 min desde Better Stack) |
| 2 | Estado del inbox | Existe en Chatwoot + `reauthorization_required` |
| 3 | Actividad real | Último mensaje **entrante** por inbox, de `cw.messages` |

Precedencia: `no_conectado` › `requiere_reconexion` › `incidencia_proveedor` › `sin_actividad` › `operativo` › `sin_verificar`.

**La regla de frescura de 15 minutos solo descarta la señal del proveedor.** Si ese dato está viejo pero acaba de entrar un mensaje, el canal funciona y se dice que funciona: **la evidencia propia manda sobre una página de estado desactualizada**. Cuando no hay evidencia de ninguna clase, el estado es «Sin verificar» — nunca «Operativo» por defecto.

### 5.1 Qué hacer ante cada estado

| Estado | Qué significa | Acción |
|---|---|---|
| **Operativo** | Conectado y con mensajes entrantes recientes | Nada. |
| **Requiere reconexión** | Chatwoot dice que las credenciales caducaron o se revocaron | Autoservicio: el negocio usa el botón de reconectar (§5.2). Asistido: lo rehace Simplia. Causa más común en WhatsApp: se usó un token temporal. |
| **Incidencia del proveedor** | Chatwoot reporta caída/degradación **en ese canal** | No es del negocio. Comprobar en el panel de Operación de `/admin`; si afecta a varios clientes, valorar un aviso con `customer_service_notice`. |
| **Sin actividad** | Conectado, proveedor bien, sin mensajes entrantes en 7 días | Normal en canales de poco volumen o recién conectados. Solo investigar si el negocio afirma que sí le escriben: ahí sí revisar el webhook (§3.1). |
| **Sin conectar** | No hay ningún inbox de ese canal | Conectarlo o solicitarlo. |
| **Sin verificar** | No hay evidencia suficiente para afirmar nada | Estado honesto, no un error. Ocurre si el monitoreo de proveedores lleva >15 min sin sincronizar y el canal tampoco tiene actividad reciente. |

### 5.2 Reconexión

`reconnect_channel` renueva las credenciales con `PATCH /inboxes/{id}`: **no borra el inbox**, así que no se pierde ninguna conversación ni el historial. Disponible para **Telegram y WhatsApp** (los que tienen credenciales), y solo sobre canales con fila de procedencia. En WhatsApp **el número no se puede cambiar** al reconectar: Chatwoot lo usa como clave única del inbox.

El **Sitio web** no tiene credenciales que renovar; si dejó de funcionar, lo que hay que revisar es que el fragmento siga instalado en la página.

### 5.3 Emparejamiento con los componentes del proveedor

Nombres reales publicados por Chatwoot (leídos de producción el 2026-08-12):

- Sección **Channels**: `Live-Chat Widget`, `WhatsApp`, `Facebook Messenger`, `Instagram`, `Email`, `SMS (Twilio)`, `Telegram`, `LINE`.
- Sección **Core Platform**: `Application (Dashboard & API)`, `Website`, `Mobile Apps`, `Message Delivery & Automations`, `Captain (AI)`.

Dos trampas, ambas encontradas verificando en vivo y hoy cubiertas por tests con los nombres reales:

- **`Website` NO es el canal de Sitio web.** Es la web corporativa de Chatwoot, en Core Platform. El componente del canal es `Live-Chat Widget`. Emparejar por `"website"` habría mostrado una incidencia en la web de Chatwoot como una caída del chat del negocio. El backend además filtra a la sección cuyo nombre contiene «channel».
- **TikTok no tiene componente propio.** Su estado de proveedor es `null` → «Sin verificar», que es lo correcto; no se inventa un «Operativo».

### 5.4 Límite conocido

Chatwoot solo expone `reauthorization_required` para algunos canales (WhatsApp *embedded signup*). Para el resto, la salud se apoya en el proveedor y la actividad. **No se simula esa señal cuando no existe.**

---

## 6. Añadir un canal nuevo al catálogo

El módulo está pensado para que esto sea barato. **Un canal que Chatwoot añada mañana ya aparece solo** en la sección «Otros canales», con su nombre legible y su salud, sin tocar código. Darle tarjeta propia es lo siguiente:

1. **Añadir la entrada en los DOS ficheros del catálogo** (deben cambiar juntos):
   - `src/domain/channels/channelCatalog.ts`
   - `supabase/functions/_shared/channel-catalog.ts`
   Con: `slug`, `label`, `description`, `chatwootChannelTypes`, `connection` (`self_service` | `assisted`), `trial` y `providerComponentMatchers`.
2. **Comprobar que Chatwoot lo crea por API.** Si su tipo no está en la lista de `InboxesController` (§2), es `assisted` y no hay más que hacer en el backend.
3. **Si es autoservicio**: añadir el helper de creación en `_shared/chatwoot-channels.ts`, la acción `create_<canal>_channel` en `organization-integrations-api` (copiando el patrón: `requireOrgAdmin` → `enforceChannelPlanGate` → crear → fila de procedencia → asignar agentes), el método en `OrganizationIntegrationsClient.ts` y los campos en `ChannelConnectDialog.tsx`.
4. **Ampliar el CHECK** de `public.organization_channels.channel_type` con una migración.
5. **Icono** en `CHANNEL_ICONS` (`ChannelCard.tsx`).
6. **Tests**: los de catálogo y paridad fallarán solos si algo no cuadra; añadir el caso del nuevo `Channel::X`.

> **La paridad de los dos catálogos no es cosmética.** El gate de plan real vive en el backend: si los ficheros divergen, o se bloquea algo que debería estar abierto, o se abre un canal de pago a una prueba gratuita. `tests/features/channelCatalogParity.test.mjs` compara el **comportamiento** de ambos (166 aserciones).

---

## 7. Contrato de la API

Todas las acciones viven en `organization-integrations-api` (no una función nueva: reutiliza `requireOrgAdmin` y ya está en `ADMIN_VIEW_EDGE_FUNCTIONS`, así que funciona bajo «Entrar como administrador»). Helper compartido: `supabase/functions/_shared/chatwoot-channels.ts`.

| Acción | Endpoint de Chatwoot | Notas |
|---|---|---|
| `list_channels` | `GET /inboxes` | Todos los inboxes + salud + tier + solicitudes abiertas |
| `create_telegram_channel` | `POST /inboxes` `{type:"telegram", bot_token}` | Chatwoot valida con `getMe` antes de crear |
| `create_website_channel` | `POST /inboxes` `{type:"web_widget", …}` | Devuelve `website_token` para el snippet |
| `create_whatsapp_channel` | `POST /inboxes` `{type:"whatsapp", provider:"whatsapp_cloud", provider_config}` | Chatwoot valida contra Meta y registra el webhook |
| `reconnect_channel` | `PATCH /inboxes/{id}` | Renueva credenciales **sin borrar el inbox** |
| `delete_channel` | `DELETE /inboxes/{id}` | Undocumentado pero existe; encola `DeleteObjectJob` (asíncrono) |

Respuesta de `list_channels`:

```jsonc
{
  "ok": true,
  "chatwootConfigured": true,
  "planTier": "paid",
  "channels": [{
    "id": 1, "name": "Telegram …",
    "channelType": "telegram",              // slug del catálogo
    "chatwootChannelType": "Channel::Telegram",
    "unknownChannelLabel": null,            // "Line" si el tipo no está en el catálogo
    "websiteUrl": null, "phoneNumber": null, "provider": null,
    "reauthorizationRequired": false,
    "createdBySimpliaLeads": true,          // false ⇒ lo conectó Simplia, no se borra desde aquí
    "lastInboundAt": "2026-08-12T…"
  }],
  "providerStatusBySlug": { "whatsapp": "operational", "tiktok": null },
  "providerLastSuccessAt": "2026-08-13T01:30:04Z",
  "requests": [{ "slug": "facebook", "ticketNumber": "SUP-000123", "status": "new" }]
}
```

### 7.1 Gate de plan

`enforceChannelPlanGate()` es el control **real** (SL-PMO-011 §4: *el candado de la interfaz nunca es el control*). Cuenta filas de `public.organization_channels` — canales que el negocio creó desde aquí — y **no** inboxes de Chatwoot, para que un inbox provisionado a mano por Simplia no consuma el cupo de la prueba.

Verificado en producción el 2026-08-12 con una organización puesta en prueba temporalmente:

```
[200] list_channels                     -> planTier=trial
[403] create_whatsapp_channel           -> El canal de WhatsApp se habilita en el plan completo.
[403] create_website_channel            -> El canal de Sitio web se habilita en el plan completo.
[403] create_telegram_channel           -> La prueba gratuita permite 1 canal de Telegram.
```

### 7.2 Errores de Chatwoot: motivo, no texto crudo

`ChatwootChannelsError` clasifica el fallo en `credentials_rejected` (401/403), `unreachable` (red/timeout) o `provider_error`. `list_channels` lo devuelve como **estado de la página** (HTTP 200 con `failure`), no como una excepción, y **lo registra en los logs**.

Esto nace de un incidente real: el 2026-08-12 la página mostró `No se pudieron listar los canales de Chatwoot (HTTP 403)`. Hubo **nueve fallos HTTP 500 sin una sola línea de log**, porque el `catch` exterior devolvía el error sin registrarlo. La causa era una organización cuyas credenciales Chatwoot rechazaba; esa organización se eliminó al recrear el entorno de pruebas. Ahora el negocio ve *«Chatwoot rechazó las credenciales de tu cuenta…»* con un botón de reintento, y Simplia lo ve en los logs.

---

## 8. Datos

`public.organization_channels` solo responde **«¿este inbox lo creó el negocio desde SimpliaLeads?»**. No guarda nombre, URL ni credenciales: Chatwoot es la fuente de verdad y `list_channels` lo lee en vivo. Sin acceso de `anon`/`authenticated`; todo pasa por la Edge Function con `service_role`.

Esa procedencia es lo que impide que `delete_channel` o `reconnect_channel` toquen el inbox de WhatsApp que Simplia provisionó a mano.

Migración `20260812160000_channel_types_expand.sql` amplía el CHECK de `channel_type` a los seis slugs.

---

## 9. Verificación

```sh
npm run check      # 775 aserciones, incluye los tests de canales
npm run lint
```

Tests propios: `tests/domain/channelCatalog.test.mjs`, `tests/domain/channelHealth.test.mjs`, `tests/features/channelCatalogParity.test.mjs`, `tests/features/integrationsModel.test.mjs`.

Verificado en producción el 2026-08-12: descubrimiento de inboxes en dos instancias self-hosted distintas, estado de proveedor por canal, gate de plan (§7.1) y guardas de las acciones nuevas (formato de teléfono, canal asistido no reconectable, inbox ajeno → 403).

## 10. Pendiente

- **Prueba de extremo a extremo con credenciales reales de Meta Cloud API**: no se ejecutó porque exige una cuenta de WhatsApp Business real. La ruta está verificada hasta el punto en que Chatwoot valida contra Meta.
- **Primera conexión asistida real** (Facebook o Instagram) siguiendo el runbook de §4: sin ejecutar todavía. Al hacerla, anotar aquí el tiempo real y los tropiezos.
- **Conectar un Telegram real y confirmar que el mensaje llega al dashboard** sigue sin ejecutarse (venía ya de la versión 1.0).
- El cupo de Telegram en prueba (1) sigue en el catálogo, no en `billing_settings`. Si hiciera falta ajustarlo por negocio, habría que moverlo a configuración.
- **Contenido de ayuda al cliente**: no hay FAQ publicada en `/ayuda` que explique la diferencia entre autoservicio y asistida. Las FAQs viven en base de datos (`help_center` ), así que añadirlas es una tarea de contenido, no de código.
