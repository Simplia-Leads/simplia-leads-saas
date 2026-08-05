# Canales self-service de Chatwoot: Telegram y Sitio web

Runbook técnico y operativo del módulo **Integraciones** (`/integraciones`, sidebar solo para
`company_owner`/`company_admin`). Decisión de producto: `docs/business/SL-PMO-011_...md`.

## 1. Qué hace

Un negocio ya activado (Simplia conectó su cuenta de Chatwoot) puede conectar sus propios canales sin
intervención de Simplia:

- **Telegram**: pega el token de un bot creado en [@BotFather](https://t.me/BotFather).
- **Sitio web**: ingresa la URL de su página y recibe un snippet `<script>` para pegar antes de
  `</body>`.

Ambos crean un **inbox real en la cuenta de Chatwoot del negocio** (`POST /api/v1/accounts/{id}/inboxes`),
exactamente como si un admin de Chatwoot lo hubiera creado a mano en la UI — el bot de n8n responde ahí
igual que en WhatsApp, sin ningún cambio adicional (el webhook `message_created` de "SimpliaLeads Bot" ya
apunta a la cuenta completa, no a un inbox específico).

## 2. Límites por tier (SL-PMO-011)

| | Free trial | Plan pagado |
| --- | --- | --- |
| Telegram | 1 canal máximo | Sin tope |
| Sitio web | No disponible (candado + CTA a `/ajustes/elegir-plan`) | Sin tope |

El gate real vive en el **backend** (`organization-integrations-api`, acciones `create_telegram_channel`/
`create_website_channel`) — el candado de la UI (`PlanLockedOverlay`) es solo la vista bloqueada, nunca la
única defensa. Tier resuelto por `public.organization_plan_tier(organization_id)`, la misma función que usa
todo el resto del producto.

## 3. Backend

Nuevas acciones en `organization-integrations-api` (no una Edge Function separada — reutiliza el guard de
`requireOrgAdmin` y ya está en `ADMIN_VIEW_EDGE_FUNCTIONS`, así que funciona bajo "Entrar como
administrador" sin trabajo extra):

| Acción | Qué hace |
| --- | --- |
| `list_channels` | `GET /inboxes` en Chatwoot, filtra a `Channel::Telegram`/`Channel::WebWidget`, cruza con `organization_channels` para marcar cuáles creó el negocio desde aquí |
| `create_telegram_channel` | Valida cupo de trial, `POST /inboxes` con `channel: {type: "telegram", bot_token}` |
| `create_website_channel` | 403 si `plan_tier = 'trial'`; si no, `POST /inboxes` con `channel: {type: "web_widget", ...}`, devuelve `website_token` para el snippet |
| `delete_channel` | Solo si el inbox está en `organization_channels` (nunca el de WhatsApp que provisiona Simplia); `DELETE /inboxes/{id}` |

Helper compartido: `supabase/functions/_shared/chatwoot-channels.ts` (mismo estilo que
`chatwoot-provisioning.ts`: `timedFetch` con timeout de 15s, errores en español).

### 3.1 Contra la API real de Chatwoot (verificado contra el código fuente, no solo los docs)

`developers.chatwoot.com` documenta `create`/`update`/`list`/`get` de inboxes pero **no** `DELETE`. Se
confirmó leyendo `config/routes.rb` y `Api::V1::Accounts::InboxesController` del repo de Chatwoot: el
endpoint **sí existe** (`DELETE /api/v1/accounts/{account_id}/inboxes/{id}`), simplemente no está en la
referencia pública. Encola `DeleteObjectJob` — el borrado es **asíncrono**, Chatwoot responde 2xx de
inmediato y el inbox desaparece poco después, no instantáneamente.

Telegram valida el token llamando a `getMe` de la API de Telegram **antes** de crear nada — un token
inválido o revocado falla en la creación, nunca deja un inbox a medias.

### 3.2 Tabla de procedencia

```sql
create table public.organization_channels (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_inbox_id bigint not null,
    channel_type text not null check (channel_type in ('telegram','web_widget')),
    created_by uuid references auth.users(id),
    created_at timestamptz not null default now(),
    unique (chatwoot_account_id, chatwoot_inbox_id)
);
```

Deliberadamente **no** guarda nombre, URL ni token del widget — Chatwoot es la fuente de verdad y
`list_channels` lo lee en vivo cada vez. Solo responde "¿esto lo creó el negocio desde SimpliaLeads?", que es
lo que permite borrar con seguridad y contar contra el cupo de trial. Sin acceso directo de
`anon`/`authenticated` (mismo patrón que `organization_pending_meta_configs`): todo pasa por
`organization-integrations-api` con `service_role`.

## 4. Frontend

`src/features/integrations/`:

- `model/integrationsModel.ts` — lógica pura: filtrar canales por tipo, cupo de Telegram
  (`isTelegramQuotaReached`, reusa `isChannelQuotaExceededForTrial` de `domain/billing/planTier.ts`),
  bloqueo de Sitio web (`isWebsiteChannelLocked`), y el snippet de instalación
  (`buildWebsiteWidgetSnippet` — usa el `baseUrl` REAL de la instancia del negocio, nunca
  `app.chatwoot.com` hardcodeado, para que funcione también con Chatwoot self-hosted).
- `ui/IntegrationsPage.tsx`, `TelegramChannelCard.tsx`, `WebsiteChannelCard.tsx`,
  `WidgetSnippetDialog.tsx`.

Cliente en `src/infrastructure/supabase/OrganizationIntegrationsClient.ts` (mismo archivo que ya envuelve
`organization-integrations-api` para el resto de acciones de onboarding).

Ruta `/integraciones`, `allowedRoles={['company_owner', 'company_admin']}` (igual que Asistente de Ventas y
Campañas). Sidebar: `CustomerAppShell.tsx`, visible con `canManage` — a diferencia de
Facturación/Equipo, **también visible en trial** (conectar Telegram es justamente lo que un trial puede
hacer). El placeholder "Conecta WhatsApp, Instagram, TikTok, Facebook, Telegram y tu página web —
Próximamente" se retiró de `comingSoonItems`; "Campañas" (Outbound) sigue como estaba.

## 5. Cómo probar Telegram end-to-end

1. En BotFather: `/newbot`, elegir nombre y username, copiar el token (`123456:ABC-...`).
2. `/integraciones` → tarjeta Telegram → "Conectar" → pegar el token.
3. Verificar en Chatwoot (Settings → Inboxes) que apareció el inbox nuevo.
4. Escribirle al bot de Telegram → el mensaje debe llegar a Chatwoot y el bot de n8n debe responder.
5. En el dashboard (Conversaciones), la conversación debe mostrar canal **"Telegram"** —
   `src/domain/lead/channel.ts` ya reconoce `telegram` como alias, cero trabajo adicional de mapeo.

## 6. Cómo probar Sitio web end-to-end (solo plan pagado)

1. `/integraciones` → tarjeta Sitio web → "Conectar" → ingresar la URL.
2. Copiar el snippet del diálogo, pegarlo antes de `</body>` en una página de prueba.
3. Abrir esa página → debe aparecer el widget de chat de Chatwoot.
4. Enviar un mensaje → debe llegar a Chatwoot con canal **"Sitio web"** en el dashboard.

## 7. Pendiente

- No hay límite configurable en `billing_settings` para el cupo de Telegram en trial — está hardcodeado a 1
  en `domain/billing/planTier.ts` (`MAX_TELEGRAM_CHANNELS_TRIAL`). Si el número debe ajustarse por negocio o
  cambiar sin deploy, habría que moverlo a config.
- Verificación end-to-end real (pasos 5 y 6 de arriba) con el token de Telegram y el dominio de prueba
  entregados para esta implementación — no ejecutada en la sesión que construyó el módulo, requiere acceso
  interactivo al navegador/Telegram.
