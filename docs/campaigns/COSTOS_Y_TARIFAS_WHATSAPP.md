# Costos de WhatsApp en Campañas: tarifas por país y gasto por negocio

**Versión:** 1.0
**Fecha:** 2026-11-09
**Estado:** Desplegado en producción el 2026-11-09, con confirmación del dueño:
- Migración `20261109210000`: 227 países y 908 tarifas vigentes, verificado en vivo.
- `organization-integrations-api` v146 (`verify_jwt=false`).
- Frontend publicado (`npm run deploy:prod`).

No hubo ningún envío real; las instantáneas se verán en la QA del dueño con Prodeseg Test.

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-11-09 | Primera versión: tarifas por país en `/admin`, instantánea de costo por envío, estimación en el editor y pestaña «Costos» en `/campanas`. |

## 1. Qué resuelve

- **El negocio** ve en `/campanas`:
  - Cuánto costará una campaña antes de lanzarla.
  - Cuánto lleva gastado, con filtros de fechas, país, categoría, tipo y campaña.
  - Cuánto falta por salir.
- **Simplia** mantiene las tarifas en `/admin` → Finanzas → «Tarifas de WhatsApp», a mano o importando el archivo de Meta.
- **Un cambio de tarifa solo afecta lo que se envía desde ese momento.** Cada mensaje guarda el precio con que salió.

## 2. Cómo cobra Meta (documentación oficial, revisada el 2026-11-09)

Fuentes:
- [Pricing on the WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing).
- Hoja «List rates» en USD, vigente desde el 2026-10-01, guardada en [`evidencia_tarifas_meta_2026-11-09/`](evidencia_tarifas_meta_2026-11-09/meta_whatsapp_list_rates_usd_vigente_2026-10-01.xlsx). Meta la ofrece como CSV, pero en realidad es un `.xlsx`.

Reglas de cobro:
- **Por mensaje entregado.** Desde el 2025-07-01 ya no se cobra por conversación.
- **El precio depende de la categoría y del mercado.** El mercado es el código de país del número que **recibe** el mensaje, no el del negocio: un negocio ecuatoriano que escribe a un número mexicano paga la tarifa de México. Por eso el gasto se calcula por destinatario, y el país del negocio solo es el valor por defecto de la vista.
- **47 mercados:**
  - 39 países con tarifa propia.
  - 8 regiones: Norteamérica, Resto de África, Resto de Asia-Pacífico, Resto de Europa Central y Oriental, Resto de Europa Occidental, Resto de Latinoamérica, Resto de Medio Oriente y «Other».
  - Ecuador está en **Resto de Latinoamérica**.
- **Categorías:**
  - Marketing, Utilidad y Autenticación son plantillas.
  - **Servicio** es texto libre dentro de la ventana de 24 h.
  - Meta Business Agent tiene precio por tokens y no aplica aquí.
- **Desde el 2026-10-01:**
  - Los mensajes de **servicio se cobran**, con 1 000 gratis al mes por número.
  - Las plantillas de utilidad dentro de la ventana abierta también se cobran.
  - **Por eso las tandas «Ventana abierta» por WhatsApp ya no son gratis**, y la app ya no dice «sin costo de Meta».
- **No se modela, a propósito:**
  - **Niveles por volumen.** Solo bajan el precio de utilidad y autenticación, así que la tarifa de lista es un techo.
  - **Autenticación internacional.** Las campañas no envían códigos.
  - **Moneda local.** Todo se guarda en USD de lista.
  - **Los 1 000 mensajes de servicio gratis.** El bot y el seguimiento automático también los consumen y esta vista no los ve.
- **Se cuenta lo enviado, no lo entregado.** Los estados de entrega llegan por el webhook del número, que es de Chatwoot (pendiente en el manual de campañas, §11).

Todo esto se le explica al negocio en la tarjeta «Tarifas vigentes» y en el editor.

## 3. Datos (migración `20261109210000_whatsapp_message_pricing.sql`)

| Objeto | Qué es |
|---|---|
| `whatsapp_pricing_countries` | Una fila por país: `country_code` (ISO-2), `name_es`, `calling_prefixes text[]`, `meta_market` (nombre **exacto** de la columna «Market» del archivo de Meta). `ZZ` = «Otros países», el comodín sin prefijos. |
| `whatsapp_message_prices` | Una fila por país, categoría y vigencia: `price_usd numeric(10,6)`, `effective_from`, `superseded_at`, `source` (`seed`/`manual`/`meta_csv`), `reason`, `created_by`, `created_by_email`. Un índice único parcial impide dos tarifas vigentes para el mismo país y categoría. |
| `campaign_recipients.cost_*` | Instantánea al enviarse: `cost_category`, `cost_country_code`, `cost_usd`, `cost_price_id`. |

- **Semilla:** 227 países y 908 tarifas, todos los países ITU con su mercado de Meta. Cada país hereda la tarifa de su mercado.
- **El prefijo más largo gana:**
  - Puerto Rico (1787, 1939), Rep. Dominicana (1809, 1829, 1849) y Jamaica (1876, 1658) van a Resto de Latinoamérica.
  - Canadá tiene sus códigos de área; el resto del +1 es Estados Unidos (Norteamérica).
  - Kazajistán es 76/77 y Rusia 7.
  - Las islas del +1 que Meta no nombra van a «Other».
- **`tests/features/whatsappPricingSeed.test.mjs` vigila la semilla:**
  - Todo país apunta a un mercado con tarifa.
  - Ningún prefijo se repite.
  - Los mercados regionales que traduce la UI existen con ese nombre exacto.
- **Permisos:**
  - Ambas tablas son datos de referencia sin inquilino: `select` para `authenticated` con RLS `true`.
  - Solo `service_role` escribe.
  - No tienen `organization_id`, así que no entran en `purge_organization_data`.

### Funciones

| Función | Uso |
|---|---|
| `whatsapp_pricing_country_for_phone(phone)` | País por prefijo más largo; `ZZ` si no coincide. |
| `campaign_cost_category(kind, channel, template_category)` | `template` → la categoría que asignó Meta (si aún no la hay, `marketing`, para no subestimar). `window` por WhatsApp → `service`. Otros canales → `null` (sin costo de Meta). |
| `whatsapp_message_price(phone, category)` | Precio vigente e id de su fila; si el país no tiene esa categoría, usa `ZZ`. |
| `release_campaign_recipient(...)` | Al pasar a `sent` guarda la instantánea. El worker no cambió. |
| `campaign_cost_estimate(org, kind, template_id, campaign_id, filters)` | Estimación antes de lanzar. Con una campaña lanzada o con lista importada, sobre sus destinatarios pendientes; si no, sobre los candidatos de conversaciones con los filtros del editor. Devuelve total, mensajes y desglose por país. |
| `campaign_cost_summary(org, from, to, filters)` | Pestaña «Costos» y detalle de campaña. **Gastado:** destinatarios `sent` en el rango, con su instantánea. **Por gastar:** pendientes de campañas programadas, enviándose o pausadas, a la tarifa de hoy, sin depender del rango. Devuelve la serie mensual por categoría y desgloses por campaña, país y categoría. Filtros: `countryCodes`, `categories`, `kinds`, `campaignIds`. |
| `campaign_business_pricing_country(org)` | País por defecto de la vista: `organization_billing_profiles.tax_id_country`; si falta, el país del número de WhatsApp conectado; si tampoco, `null` («Todos»). |
| `admin_set_whatsapp_prices(changes, reason, source, actor, actor_email)` | Solo `service_role`. Por cada país (o todos los de un `market`) y categoría, si el precio cambió cierra la fila vigente e inserta otra. Devuelve cuántas filas nuevas creó. |

El precio **solo se calcula en SQL**. El navegador nunca calcula un precio, así que no hace falta espejo TS/Deno. `src/domain/campaigns/campaignCosts.ts` solo tiene vocabulario, formato, rangos de fecha y la lectura del archivo de Meta.

## 4. Admin: `/admin` → Finanzas → «Tarifas de WhatsApp»

`src/features/admin/ui/finance/WhatsappPricesPanel.tsx`.

- **Ver:** cualquiera que vea Finanzas. La tabla muestra país, prefijos, mercado, las 4 tarifas y la última modificación con quién la hizo. Tiene buscador por país, código o prefijo, y filtro por mercado.
- **Editar:**
  - Requiere `manage_finance`, motivo (mínimo 4 caracteres) y **step-up** (`actionType: update_whatsapp_prices`). Queda en `audit_events` como `whatsapp_prices.updated`.
  - **Sin doble aprobación**: es una tarifa de referencia y no cambia ningún cobro de Simplia.
  - Acción: `admin_update_whatsapp_prices` en `organization-integrations-api` (mapa de capacidades: `manage_finance`).
- **«Aplicar a todos los países del mercado»:** Meta cambia sus precios por mercado, así que una edición puede ir a los 15 países de Resto de Latinoamérica de una vez.
- **«Importar archivo de Meta»:**
  1. Se sube la hoja «Tarifas en USD» (List rates) de la página de precios. El navegador la lee con `xlsx`, sea CSV o XLSX.
  2. Se compara con lo vigente y se muestran solo las diferencias.
  3. Se guarda por mercado con `source = 'meta_csv'`.
  - Un mercado que el archivo trae y la tabla no conoce se ignora con aviso. Si Meta crea uno nuevo, hay que agregar sus países con una migración: así pasó el 2026-07-01 y el 2026-10-01, cuando países como Kuwait y Ucrania salieron de sus regiones.
- **Historial por país:** cada tarifa, desde cuándo, si está vigente o reemplazada, quién la cargó y por qué.

### Cómo actualizar cuando Meta cambie precios

Meta publica los cambios en su «Pricing calendar»; los recientes entraron el 1 de enero, 1 de abril, 1 de julio y 1 de octubre.

1. Bajar «Tarifas en USD» de la página de precios.
2. `/admin` → Finanzas → Tarifas de WhatsApp → «Importar archivo de Meta». Revisar el diff y escribir un motivo, por ejemplo «Tarifa de Meta vigente desde el 2027-01-01».
3. Si Meta **movió un país de mercado**, la importación no lo detecta: escribir una migración que cambie su `meta_market` (y sus prefijos si hace falta). Después importar.

## 5. Negocio: `/campanas?tab=costos`

`src/features/campaigns/ui/CampaignCostsTab.tsx`. Bloqueada en la prueba gratuita, como el resto de Campañas.

- **Filtros:**
  - Atajos: este mes (por defecto), mes anterior, últimos 90 días y este año.
  - Fechas de inicio y fin (`DateRangePicker`).
  - **País del número**, que arranca en el país del negocio con la opción «Todos».
  - Categoría, tipo de campaña y campaña, incluidas las eliminadas.
- **Indicadores:** gastado en el período, por gastar, mensajes cobrables y costo promedio por mensaje.
- **Gráfico:** barras por mes apiladas por categoría, con los meses vacíos del rango en cero.
- **Tablas:** por campaña (enlaza al detalle), por país y por categoría.
- **Tarjeta «Tarifas vigentes»:** las 4 tarifas del país elegido, con fecha de actualización y las salvedades de §2.

**Editor de campaña:** «Costo estimado de Meta ≈ $X (N mensajes · categoría)», con desglose por país. Con lista importada aparece después de guardar el borrador, porque los destinatarios viven en la campaña.

**Detalle de campaña:** mosaicos «Gastado (Meta)» y «Por gastar», y una columna «Costo» por destinatario (tarifa, categoría y país).

## 6. Verificación hecha (2026-11-09)

- Ensayo de la migración contra la base real, dentro de una transacción abortada a propósito:
  - 227 países, 908 tarifas y ningún país sin sus 4 categorías.
  - Prefijos: `+593…` → EC a 0,074 de marketing; `+1787` → PR; `1809` → DO; `+1212` → US; `+1416` → CA; `+7701` → KZ; `+7916` → RU; desconocido o vacío → ZZ.
  - Editar EC marketing deja 2 filas (historial) y no reinserta la utilidad que no cambió. Aplicar a «Rest of Latin America» toca 15 países.
  - Estimación sobre el negocio con más conversaciones: 27 destinatarios con plantilla de marketing ≈ $1,96, con desglose por 5 países (EC, AU, IT, SG, US). Ventana abierta: 1 mensaje de servicio ≈ $0,0113.
- Pruebas: `tests/domain/campaignCosts.test.mjs` y `tests/features/whatsappPricingSeed.test.mjs`.
- Sin prueba en vivo: ningún envío real. Las instantáneas reales se verán en la QA del dueño con Prodeseg Test.

## 7. Pendiente

- Descontar los 1 000 mensajes de servicio gratis del mes. Necesita contar también los mensajes del bot y del seguimiento, por número de WhatsApp.
- Costo real por mensaje desde los webhooks de estado de Meta (`pricing.billable`, `pricing.category`). Hoy ese webhook es de Chatwoot.
- Gasto del bot y del seguimiento automático, fuera de Campañas.
