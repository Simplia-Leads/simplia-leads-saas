# Meta Ads Insights y Meta CAPI

> Manual del módulo. Decisión de producto: `docs/business/SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md`.
> Última actualización: 2026-10-06.

**No confundir con los canales de Meta.** Facebook e Instagram como canales de *conversación* se conectan en `/integraciones` → pestaña **Canales** y se documentan en `CANALES_DE_CHATWOOT.md`. Este documento trata la **publicidad**: el rendimiento de las campañas y los eventos de conversión.

---

## 1. Qué es cada uno

| | Meta Ads Insights | Meta Conversions API (CAPI) |
|---|---|---|
| **Dirección** | Meta → SimpliaLeads | SimpliaLeads → Meta |
| **Para qué** | Traer gasto, impresiones, clics, CTR y CPC de las campañas al dashboard | Avisar a Meta cuando un lead agenda una cita o cierra una venta, para que sus campañas optimicen |
| **Dónde se ve** | Dashboard → **Tendencias** → «Meta Ads: campañas e insights» | No tiene pantalla propia: se dispara solo, desde el dashboard y desde el cron (§8). Su rastro está en `cw.meta_capi_events` |
| **Qué pide** | ID de cuenta publicitaria + token de larga duración | ID del conjunto de datos (dataset) + token + sitio web del negocio. Opcional: la cuenta de WhatsApp Business, para atribuir al anuncio (§9) |
| **Tabla** | `cw.meta_ads_configs` (keyed por `account_id` de Chatwoot) | `cw.meta_capi_configs` (íd.) |
| **Token** | Vault: `meta_ads_access_token` | Vault: `meta_capi_access_token` |

**Los dos son opcionales y completamente independientes.** Un negocio que no anuncia en Meta puede dejar ambos sin configurar y su asistente funciona igual. Se puede tener solo uno de los dos.

## 2. Dónde se configura

**Un solo lugar: `/integraciones` → pestaña «Meta Ads y CAPI»** (`src/features/integrations/ui/MetaIntegrationsTab.tsx`). La pestaña es enlazable: `/integraciones?tab=meta`.

Quién puede: `company_owner` y `company_admin` (la ruta ya está limitada a esos roles), más `platform_admin` en modo *Entrar como administrador*.

Hay un **segundo punto de entrada, solo durante la configuración inicial**: las tarjetas «Meta Ads Insights» y «Meta CAPI» del paso «Activa tu dashboard», marcadas **Opcional**. Ahí la configuración se guarda en `public.organization_pending_meta_configs` (staging) porque la cuenta de Chatwoot aún no existe, y se copia a las tablas `cw.*` cuando Simplia activa Chatwoot. En ese paso, CAPI reutiliza el token que se guardó en Ads. La tarjeta de CAPI pide también, como dato opcional, la **cuenta de WhatsApp** (§9): viaja en la misma fila de staging y el conjunto de datos de mensajería se resuelve al activar.

Lo que **ya no existe**: el diálogo «Configurar campañas» de Tendencias (ahora es un enlace aquí) y el acordeón «Configurar API CAPI» de Seguimiento → «Configurar flujo humano».

## 3. Qué pasa si no se configura

| Superficie | Comportamiento |
|---|---|
| Configuración inicial | El contador es `3/3` y cuenta solo las obligatorias. `request_activation` no exige Meta. |
| Tendencias | La tabla se pinta con KPIs en cero y una alerta explicando que Meta Ads no está configurado, con enlace a `/integraciones?tab=meta`. |
| Bot de n8n (cita agendada) | El nodo **`META_CAPI_GATE`** corta antes de `payload Meta CAPI`. No se llama a Meta, no hay error y no salta ninguna alerta. Ver `N8N_WORKFLOW.md §20`. |
| Cita o venta marcada a mano | `meta-capi` responde `200 { sent:false, skipped:true }` y deja una fila `status='skipped'` en `cw.meta_capi_events`. La interfaz **no** muestra aviso: es un caso normal, no un fallo. |

## 4. Prueba gratuita

La pestaña se ve, con `PlanLockedOverlay` («Disponible en el plan completo»), igual que los canales de pago. **El control real es el backend**, no el candado (SL-PMO-011 §4):

| Acción | En prueba |
|---|---|
| `meta-campaign-insights` → `save_config` | **403** |
| `meta-capi` → `save_config`, `test_event` | **403** |
| `get_config` (ambas) | Permitido — la interfaz bloqueada necesita pintar su estado |
| `revoke_token` (ambas) | Permitido — retirar una credencial nunca debe impedirse |
| `meta-capi` → `send_event` | Permitido — el corte en prueba lo hacen `TRIAL_PERSIST_GATE` en n8n y el `if (planTier === "trial") return` del frontend. Bloquearlo aquí rompería a un negocio que pasa a pagado a mitad de conversación |

El tier sale de `public.organization_plan_tier(organization_id)` a través de `supabase/functions/_shared/plan-tier.ts`, el mismo helper que usa el gate de canales.

## 5. Contrato con n8n

`Resolve Business` resuelve estos campos con `LEFT JOIN` (intencionales: un negocio puede no tener Meta) y `Variables` los propaga:

| Campo | Origen |
|---|---|
| `meta_capi_dataset_id` | `cw.meta_capi_configs` |
| `meta_capi_access_token` | Vault `meta_capi_access_token` |
| `meta_event_source_url`, `meta_system_name` | `cw.meta_capi_configs` |
| `meta_ads_account_id`, `meta_ads_access_token` | `cw.meta_ads_configs` + Vault — **ningún nodo los consume**: Meta Ads Insights vive en el dashboard, no en n8n |

Cadena en ambos workflows:

```
create new appointment
      → META_CAPI_GATE   (IF: dataset_id y token no vacíos)
          ├─ true  → payload Meta CAPI → CAPI meta
          └─ false → (nada: fin limpio)
```

`npm run verify:n8n` comprueba que el gate sigue ahí y que el evento se construye desde `Variables` y no desde literales.

## 6. Rotar un token

1. Generar el token nuevo en Meta (no revocar el viejo todavía).
2. `/integraciones` → «Meta Ads y CAPI» → pegar el token nuevo en la tarjeta correspondiente → Guardar. Dejar el campo vacío **conserva** el token guardado; solo se escribe si se escribe algo.
3. Verificar: Ads → que Tendencias cargue campañas; CAPI → «Enviar prueba» con un `test_event_code` de Meta Events Manager.
4. Recién entonces revocar el viejo en Meta.

«Revocar token» borra el secreto del Vault y deja el canal `enabled = false`. No borra la configuración: basta con guardar un token nuevo para reactivarlo.

## 7. Archivos

| Qué | Dónde |
|---|---|
| Pestaña y tarjetas | `src/features/integrations/ui/MetaIntegrationsTab.tsx`, `MetaAdsConfigCard.tsx`, `MetaCapiConfigCard.tsx` |
| Pestañas de la página | `src/features/integrations/model/integrationsTabs.ts` (+ `tests/features/integrationsTabs.test.mjs`) |
| Tipos puros | `src/domain/meta/metaAdsConfig.ts`, `src/domain/meta/metaCapiConfig.ts` |
| Hooks compartidos | `src/hooks/useMetaAdsCampaignConfig.ts`, `src/hooks/useMetaCapiConfig.ts` |
| Clientes | `src/infrastructure/supabase/MetaAdsInsightsClient.ts`, `MetaCapiClient.ts` |
| Informe (solo lectura) | `src/features/meta-ads/components/MetaCampaignInsightsTable.tsx` |
| Ayuda del campo de WhatsApp | `src/components/meta/MetaWhatsAppAttributionInfo.tsx` (idéntico en los 4 repos del CRM) |
| Backend | `supabase/functions/meta-campaign-insights/`, `meta-capi/`, `meta-capi-sweeper/`, `_shared/meta-capi-payload.ts`, `_shared/meta-capi-transport.ts`, `_shared/plan-tier.ts`, `_shared/meta-secrets.ts` |
| Pruebas del armado del evento | `tests/features/metaCapiPayload.test.mjs` (21 casos, `npm run test:features`) |
| Gate de n8n | `scripts/n8n_add_meta_capi_gate.mjs`, reglas en `scripts/verify-n8n.mjs` |

---

## 8. Envío automático desde la base (`meta-capi-sweeper`)

Hasta octubre de 2026 el evento solo salía si una persona hacía clic en el dashboard. Las etiquetas de venta y cita las ponen también el bot, n8n, los agentes en Chatwoot y la sincronización nocturna, así que la mayoría de las conversiones nunca llegaba a Meta (medición del 5-oct-2026: Quski Oro, 0 eventos enviados contra 8.877 conversaciones).

Ahora el estado vive en la base. `cw.conversations_current_v2` lleva, por conversación y por tipo de conversión, `meta_capi_<sale|appt|lead>_status`, su `sent_at`, su `event_id`, más `meta_capi_attempts` y `meta_capi_last_error`. La Edge Function `meta-capi-sweeper` las barre en lotes de 50, ordenadas por fecha del negocio, con `try/catch` por fila.

| Estado | Significado |
|---|---|
| `sent` | Meta lo aceptó |
| `sent_browser` | ya se envió desde el dashboard; no se duplica |
| `error_meta` / `error_internal` | se reintenta hasta `meta_capi_attempts = 5` |
| `skipped_too_old` | más de 7 días (subcódigo 2804003 de Meta) |
| `skipped_no_match` | sin teléfono, correo ni nombre |
| `skipped_no_value` | venta de WhatsApp sin monto (`Purchase` exige `value`) |
| `skipped_legacy` | histórico anterior a la puesta en marcha |

Detalles del multi-tenant: el cron recorre las organizaciones con configuración `enabled`, resuelve el token de cada una con `getMetaAccessToken`, lee las etiquetas de venta y cita de `cw.dashboard_tag_settings.settings` (cada negocio usa sus propios nombres) y escribe `organization_id` en cada fila de `cw.meta_capi_events`. Autenticación con `_shared/service-role-auth.ts`: no puede reutilizar `meta-capi`, que exige sesión de usuario. Cron a los minutos `13,28,43,58`, escalonado para no chocar con los demás jobs del proyecto. Banderas por negocio: `sweeper_enabled` y `sweeper_lead_enabled` (el evento `Lead` viene apagado para no inundar Meta).

El armado del evento está en `supabase/functions/_shared/meta-capi-payload.ts`, compartido con el envío del dashboard, para que los dos produzcan **el mismo `event_id`** (`${tipo}_${conversación}_${día}`) y Meta deduplique. Ese módulo también fija el `event_time` real del negocio (no la hora de envío), el nombre estándar por tipo (cita → `Schedule`, venta → `Purchase`, calificado → `Lead`) y `value` + `currency` en la venta.

## 9. Atribución de anuncios de WhatsApp

Una conversión nacida en una conversación de WhatsApp solo se atribuye al anuncio de clic a WhatsApp si viaja a un **conjunto de datos creado sobre la cuenta de WhatsApp Business**. Ese conjunto no se puede crear desde Events Manager: solo existe como hijo de la cuenta (`POST /{waba-id}/dataset`). Sin él, Meta responde con el subcódigo 2804132.

Por eso el panel pide **un solo dato opcional, la cuenta de WhatsApp**, y el servidor hace el resto en `saveMetaCapiConfig`: `ensureMessagingDataset` (en `_shared/meta-capi-transport.ts`) pregunta si la cuenta ya tiene conjunto y solo lo crea si no existe. Si el token no tiene `whatsapp_business_management`, **el guardado no falla**: se guarda la configuración y la respuesta trae `messagingDatasetNotice` con el motivo en lenguaje de negocio.

| Columna de `cw.meta_capi_configs` | Para qué |
|---|---|
| `whatsapp_business_account_id` | la cuenta que escribe el negocio; viaja además dentro de `user_data` |
| `messaging_dataset_id` | el conjunto resuelto; vacío = todo sale al conjunto web, como antes |
| `page_id` | solo para Instagram y Messenger |

Reglas que impone Meta y que el código ya respeta:

- En mensajería los nombres de evento son otros: `Purchase`, `LeadSubmitted`, `QualifiedLead`, `ViewContent`. **`Schedule` se rechaza** (subcódigo 2804066), así que una cita de WhatsApp sale como `QualifiedLead`.
- `ctwa_clid` viaja **sin hashear** (es el identificador del clic, no un dato personal), junto con `whatsapp_business_account_id`.
- **Instagram y Messenger se quedan en el conjunto web**: ese conjunto cuelga de la cuenta de WhatsApp y no tiene página vinculada.
- Una venta de WhatsApp sin monto no puede ser `Purchase`; cae al conjunto web en lugar de perderse.

La ayuda del campo (el botón ⓘ) vive en `src/components/meta/MetaWhatsAppAttributionInfo.tsx` y es **el mismo texto en los cuatro despliegues del CRM**, para que Soporte explique una sola cosa: para qué sirve, con un ejemplo; de dónde se copia el número; y los tres pasos en Meta Business Suite si falta el permiso del token.

---

**Cualquier llamada nueva a estas funciones debe resolver `accountId` con `requireChatwootAccountId()`** (`src/lib/chatwootRuntimeConfig.ts`), nunca `getChatwootAccountId() ?? undefined`: ese patrón dejó pasar un `null` como `account_id = 0` y corrompió la configuración de un negocio real. Ver el gotcha en `CLAUDE.md`.
