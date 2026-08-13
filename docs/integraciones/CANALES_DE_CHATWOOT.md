# Canales de Chatwoot en `/integraciones`

| Campo | Valor |
|-------|-------|
| Estado | Implementado y desplegado en producción |
| Versión | 2.0 |
| Fecha | 12 de agosto de 2026 |
| Responsable | Simplia — Producto y Tecnología |
| Decisión de producto | `docs/business/SL-PMO-013_Conexion_Asistida_Canales_Meta_v1.0.md` |
| Diferenciación por plan | `docs/business/SL-PMO-011_Diferenciacion_Free_Trial_vs_Pagado_v1.0.md` |

Módulo cliente en `/integraciones` (sidebar, solo `company_owner` / `company_admin`). Deja al negocio ver y gestionar los canales por los que le escriben sus clientes, sin abrir nunca Chatwoot.

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-04 | Versión inicial: Telegram y Sitio web. |
| 2.0 | 2026-08-12 | Catálogo de 6 canales, descubrimiento de inboxes desconocidos, WhatsApp autoservicio, conexión asistida de Facebook/Instagram/TikTok, salud por canal y reconexión. |

---

## 1. Qué se puede conectar y cómo

| Canal | Cómo se conecta | Plan |
|---|---|---|
| **WhatsApp** | Autoservicio: el negocio pega sus credenciales de Meta Cloud API | Solo pago |
| **Telegram** | Autoservicio: token de BotFather | Prueba (tope 1) y pago |
| **Sitio web** | Autoservicio: URL → fragmento `<script>` | Solo pago |
| **Facebook** | **Asistida**: el negocio la solicita, Simplia la conecta | Solo pago |
| **Instagram** | **Asistida** | Solo pago |
| **TikTok** | **Asistida** | Solo pago |

### 1.1 Por qué Facebook, Instagram y TikTok no son autoservicio

**Hallazgo negativo, verificado contra el código fuente de Chatwoot** (`Api::V1::Accounts::InboxesController` + `config/routes.rb`), no contra su documentación pública:

> `POST /api/v1/accounts/{id}/inboxes` solo acepta los tipos `web_widget`, `api`, `email`, `line`, `telegram`, `whatsapp` y `sms`.

Facebook, Instagram y TikTok **no tienen alta por API**. Se dan de alta con un handshake OAuth propio de Chatwoot:

- Facebook → `POST /api/v1/accounts/:id/callbacks/register_facebook_page`, previo login con el **Facebook JS SDK usando el App ID de Meta de Chatwoot**. Meta restringe ese login a los dominios declarados en esa app, así que **no se puede ejecutar desde el dominio de SimpliaLeads**.
- Instagram → `POST /api/v1/accounts/:id/instagram/authorization` → redirección a Meta → `GET /instagram/callback` (de Chatwoot).
- TikTok → `POST /api/v1/accounts/:id/tiktok/authorization` → `GET /tiktok/callback`.

### 1.2 Alternativas descartadas (y por qué)

1. **Meta App propia de Simplia.** Habría permitido hacer el OAuth nosotros y pasar `page_id` + `page_access_token` a Chatwoot. Se descartó por dos motivos: (a) exige App Review de Meta para `pages_messaging` / `instagram_manage_messages` más verificación de negocio — semanas de dependencia externa; (b) `SL-PMO-008` ya documenta el riesgo estructural: **una sola app de Meta para todos los clientes es un punto único de falla regulatorio** — si Meta la suspende por el comportamiento de un cliente, caen los canales de todos. En Chatwoot Cloud, además, la página debe estar suscrita al webhook de la app **de Chatwoot**, no a la nuestra, así que el token que emitiera nuestra app no serviría.
2. **Enlazar al negocio a la UI de Chatwoot.** Descartado: el negocio nunca ve Chatwoot; es un principio del producto, no una preferencia estética.
3. **Dejarlos como «Próximamente».** Descartado: no aporta nada sobre el estado real de un canal que quizá ya está conectado.

---

## 2. Catálogo y descubrimiento

El catálogo es declarativo y vive **duplicado a propósito** en dos ficheros que deben cambiar juntos:

- `src/domain/channels/channelCatalog.ts` (frontend)
- `supabase/functions/_shared/channel-catalog.ts` (Deno; una Edge Function no puede importar de `src/`)

`tests/features/channelCatalogParity.test.mjs` compara el **comportamiento** de ambos (166 aserciones). No es cosmético: el gate de plan real vive en el backend, así que una divergencia es un agujero de facturación.

**`list_channels` devuelve TODOS los inboxes de la cuenta**, no una lista blanca de tipos. Esto arregla dos cosas de la versión 1.0:

- El **inbox de WhatsApp que Simplia provisiona a mano era invisible** para el negocio, aunque fuera su canal principal.
- Un canal nuevo de Chatwoot ya no requiere un despliegue nuestro para aparecer: un `Channel::X` desconocido se degrada a la entrada genérica `otro` y se muestra en la sección **«Otros canales»** con su nombre legible (`Channel::Line` → «Line»). Darle tarjeta propia después es añadir una entrada al catálogo.

---

## 3. Salud por canal

Tres señales reales, **sin infraestructura nueva** (ni tabla, ni cron, ni correos). Clasificador puro en `src/domain/channels/channelHealth.ts`; el backend solo devuelve las señales en crudo, así que la lógica existe una sola vez.

| # | Señal | De dónde sale |
|---|---|---|
| 1 | Estado del proveedor | `provider_status_components` (ya se sincroniza cada 5 min desde Better Stack) |
| 2 | Estado del inbox | Existe en Chatwoot + `reauthorization_required` |
| 3 | Actividad real | Último mensaje **entrante** por inbox, de `cw.messages` |

Precedencia: `no_conectado` › `requiere_reconexion` › `incidencia_proveedor` › `sin_actividad` › `operativo` › `sin_verificar`.

**La regla de frescura de 15 minutos solo descarta la señal del proveedor**, igual que en el monitoreo de proveedores. Si ese dato está viejo pero acaba de entrar un mensaje, el canal funciona y se dice que funciona: **la evidencia propia manda sobre una página de estado desactualizada**. Cuando no hay evidencia de ninguna clase, el estado es «Sin verificar» — nunca «Operativo» por defecto.

### 3.1 Emparejamiento con los componentes del proveedor

Nombres reales publicados por Chatwoot (leídos de producción el 2026-08-12): sección **Channels** → `Live-Chat Widget`, `WhatsApp`, `Facebook Messenger`, `Instagram`, `Email`, `SMS (Twilio)`, `Telegram`, `LINE`; sección **Core Platform** → `Application (Dashboard & API)`, `Website`, `Mobile Apps`, `Message Delivery & Automations`, `Captain (AI)`.

Dos trampas, ambas encontradas verificando en vivo y ahora cubiertas por tests con los nombres reales:

- **`Website` NO es el canal de Sitio web.** Es la web corporativa de Chatwoot, en Core Platform. El componente del canal es `Live-Chat Widget`. Emparejar por `"website"` habría mostrado una incidencia en la web de Chatwoot como una caída del chat del negocio. Además el backend filtra a la sección cuyo nombre contiene «channel».
- **TikTok no tiene componente propio.** Su estado de proveedor es `null` → «Sin verificar», que es lo correcto; no se inventa un «Operativo».

### 3.2 Límite conocido

Chatwoot solo expone `reauthorization_required` para algunos canales (WhatsApp *embedded signup*). Para el resto, la salud se apoya en el proveedor y la actividad. **No se simula esa señal cuando no existe.**

---

## 4. Acciones del backend

Todas en `organization-integrations-api` (no una función nueva: reutiliza `requireOrgAdmin` y ya está en `ADMIN_VIEW_EDGE_FUNCTIONS`, así que funciona bajo «Entrar como administrador»). Helper compartido: `supabase/functions/_shared/chatwoot-channels.ts`.

| Acción | Endpoint de Chatwoot | Notas |
|---|---|---|
| `list_channels` | `GET /inboxes` | Todos los inboxes + salud + tier + solicitudes abiertas |
| `create_telegram_channel` | `POST /inboxes` `{type:"telegram", bot_token}` | Chatwoot valida con `getMe` antes de crear |
| `create_website_channel` | `POST /inboxes` `{type:"web_widget", ...}` | Devuelve `website_token` para el snippet |
| `create_whatsapp_channel` | `POST /inboxes` `{type:"whatsapp", provider:"whatsapp_cloud", provider_config}` | Chatwoot valida contra Meta antes de crear |
| `reconnect_channel` | `PATCH /inboxes/{id}` | Renueva credenciales **sin borrar el inbox**: no se pierde historial |
| `delete_channel` | `DELETE /inboxes/{id}` | Undocumentado pero existe; encola `DeleteObjectJob` (asíncrono) |

### 4.1 Gate de plan

`enforceChannelPlanGate()` es el control **real** (SL-PMO-011 §4: *el candado de la UI nunca es el control*). Cuenta filas de `public.organization_channels` — canales que el negocio creó desde aquí — y **no** inboxes de Chatwoot, para que un inbox provisionado a mano por Simplia no consuma el cupo de la prueba.

Verificado en producción el 2026-08-12 con una organización puesta en prueba temporalmente:

```
[200] list_channels                     -> planTier=trial
[403] create_whatsapp_channel           -> El canal de WhatsApp se habilita en el plan completo.
[403] create_website_channel            -> El canal de Sitio web se habilita en el plan completo.
[403] create_telegram_channel           -> La prueba gratuita permite 1 canal de Telegram.
```

### 4.2 Errores de Chatwoot: motivo, no texto crudo

`ChatwootChannelsError` clasifica el fallo en `credentials_rejected` (401/403), `unreachable` (red/timeout) o `provider_error`. `list_channels` lo devuelve como **estado de la página** (HTTP 200 con `failure`), no como una excepción, y **lo registra en los logs**.

Esto nace de un incidente real: el 2026-08-12 la página mostró `No se pudieron listar los canales de Chatwoot (HTTP 403)`. Hubo **nueve fallos HTTP 500 sin una sola línea de log**, porque el `catch` exterior devolvía el error sin registrarlo. La causa era una organización cuyas credenciales Chatwoot rechazaba; esa organización se eliminó al recrear el entorno de pruebas. Ahora el negocio ve *«Chatwoot rechazó las credenciales de tu cuenta…»* con un botón de reintento, y Simplia lo ve en los logs.

---

## 5. Conexión asistida

El botón «Solicitar conexión» **no introduce ningún mecanismo nuevo**: llama al `submit_support_request` de siempre (`support-api`) con `module = "integraciones:<slug>"` y `category = "configuration"`. El negocio obtiene número SUP, SLA, correo a Simplia y seguimiento en *Ayuda → Mis solicitudes*.

`list_channels` relee los tickets abiertos con ese prefijo, así que tras recargar la tarjeta sigue mostrando «Solicitud SUP-000123 en curso» y el botón queda deshabilitado (no se puede pedir dos veces).

---

## 6. Datos

`public.organization_channels` solo responde **«¿este inbox lo creó el negocio desde SimpliaLeads?»**. No guarda nombre, URL ni credenciales: Chatwoot es la fuente de verdad y `list_channels` lo lee en vivo. Sin acceso de `anon`/`authenticated`; todo pasa por la Edge Function con `service_role`.

Esa procedencia es lo que impide que `delete_channel` o `reconnect_channel` toquen el inbox de WhatsApp que Simplia provisionó a mano.

Migración `20260812160000_channel_types_expand.sql` amplía el CHECK de `channel_type` a los seis slugs.

---

## 7. Verificación

```sh
npm run check      # 775 aserciones, incluye los tests de canales
npm run lint
```

Tests propios: `tests/domain/channelCatalog.test.mjs`, `tests/domain/channelHealth.test.mjs`, `tests/features/channelCatalogParity.test.mjs`, `tests/features/integrationsModel.test.mjs`.

Verificado en producción el 2026-08-12: descubrimiento de inboxes en dos instancias self-hosted distintas, estado de proveedor por canal, gate de plan (arriba), y guardas de las acciones nuevas (formato de teléfono, canal asistido no reconectable, inbox ajeno → 403).

## 8. Pendiente

- **Prueba de extremo a extremo con credenciales reales de Meta Cloud API**: no se ejecutó porque exige una cuenta de WhatsApp Business real. La ruta está verificada hasta el punto en que Chatwoot valida contra Meta.
- **Conectar un Telegram real y confirmar que el mensaje llega al dashboard** sigue sin ejecutarse (venía ya de la versión 1.0).
- El cupo de Telegram en prueba (1) sigue en el catálogo, no en `billing_settings`. Si hiciera falta ajustarlo por negocio, habría que moverlo a configuración.
