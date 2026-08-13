# Meta Ads Insights y Meta CAPI

> Manual del módulo. Decisión de producto: `docs/business/SL-PMO-014_Meta_Ads_y_CAPI_Opcionales_v1.0.md`.
> Última actualización: 2026-08-13.

**No confundir con los canales de Meta.** Facebook e Instagram como canales de *conversación* se conectan en `/integraciones` → pestaña **Canales** y se documentan en `CANALES_DE_CHATWOOT.md`. Este documento trata la **publicidad**: el rendimiento de las campañas y los eventos de conversión.

---

## 1. Qué es cada uno

| | Meta Ads Insights | Meta Conversions API (CAPI) |
|---|---|---|
| **Dirección** | Meta → SimpliaLeads | SimpliaLeads → Meta |
| **Para qué** | Traer gasto, impresiones, clics, CTR y CPC de las campañas al dashboard | Avisar a Meta cuando un lead agenda una cita o cierra una venta, para que sus campañas optimicen |
| **Dónde se ve** | Dashboard → **Tendencias** → «Meta Ads: campañas e insights» | No tiene pantalla propia: se dispara solo. Su rastro está en `cw.meta_capi_events` |
| **Qué pide** | ID de cuenta publicitaria + token de larga duración | ID del conjunto de datos (dataset) + token + sitio web del negocio |
| **Tabla** | `cw.meta_ads_configs` (keyed por `account_id` de Chatwoot) | `cw.meta_capi_configs` (íd.) |
| **Token** | Vault: `meta_ads_access_token` | Vault: `meta_capi_access_token` |

**Los dos son opcionales y completamente independientes.** Un negocio que no anuncia en Meta puede dejar ambos sin configurar y su asistente funciona igual. Se puede tener solo uno de los dos.

## 2. Dónde se configura

**Un solo lugar: `/integraciones` → pestaña «Meta Ads y CAPI»** (`src/features/integrations/ui/MetaIntegrationsTab.tsx`). La pestaña es enlazable: `/integraciones?tab=meta`.

Quién puede: `company_owner` y `company_admin` (la ruta ya está limitada a esos roles), más `platform_admin` en modo *Entrar como administrador*.

Hay un **segundo punto de entrada, solo durante la configuración inicial**: las tarjetas «Meta Ads Insights» y «Meta CAPI» del paso «Activa tu dashboard», marcadas **Opcional**. Ahí la configuración se guarda en `public.organization_pending_meta_configs` (staging) porque la cuenta de Chatwoot aún no existe, y se copia a las tablas `cw.*` cuando Simplia activa Chatwoot. En ese paso, CAPI reutiliza el token que se guardó en Ads.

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
| Backend | `supabase/functions/meta-campaign-insights/`, `meta-capi/`, `_shared/plan-tier.ts`, `_shared/meta-secrets.ts` |
| Gate de n8n | `scripts/n8n_add_meta_capi_gate.mjs`, reglas en `scripts/verify-n8n.mjs` |

**Cualquier llamada nueva a estas funciones debe resolver `accountId` con `requireChatwootAccountId()`** (`src/lib/chatwootRuntimeConfig.ts`), nunca `getChatwootAccountId() ?? undefined`: ese patrón dejó pasar un `null` como `account_id = 0` y corrompió la configuración de un negocio real. Ver el gotcha en `CLAUDE.md`.
