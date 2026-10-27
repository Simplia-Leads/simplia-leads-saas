# Métricas Financieras — `/admin` → Finanzas → Métricas

**Versión:** 1.0
**Fecha:** 2026-09-03
**Estado:** Desplegado en producción y verificado end-to-end (backend probado directo contra la Edge Function real vía sesión minteada por Auth Admin API; frontend verificado en navegador real con una cuenta `platform_owner` desechable — TOTP calculado con `node:crypto`/RFC 6238, sin dispositivo — sobre los 2 negocios de prueba reales del proyecto).

## Control de documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-09-03 | Primera versión: reemplaza el placeholder "Próximamente" por un panel real de 6 secciones (Resumen, Ingresos, Cobranza, Suscripciones, Uso y descuentos, Documentos fiscales), 7 acciones nuevas de solo lectura, migración `status_changed_at`, exportación Excel. |

## 1. Por qué existe

Antes de esta versión, "Métricas" dentro de Finanzas era un componente de 22 líneas que solo mostraba una tarjeta "Próximamente" — no consultaba ningún dato. No existía en todo el proyecto ninguna función SQL ni acción de backend que calculara MRR, ARR, churn, cartera vencida o cualquier otro indicador financiero agregado del SaaS. El equipo de Finanzas de Simplia no tenía forma de ver el estado financiero de la plataforma sin consultar la base de datos directamente.

Todos los datos necesarios ya existían en tablas construidas para otros propósitos (`organization_subscriptions`, `organization_billing_periods`, `organization_trials`, `billing_qualified_leads`, `billing_discounts`, `tax_documents`) — el trabajo fue construir las agregaciones y la UI, no un modelo de datos nuevo.

## 2. Fórmulas exactas

- **MRR** = suma, sobre organizaciones con `organization_subscriptions.status = 'active'`, del precio recurrente normalizado a mensual (`monthlyEquivalentUsd`): si `billing_cycle = 'monthly'` usa `subscription_plans.monthly_price_usd`; si es `'annual'`, usa `annual_price_usd` si existe, o cae al fallback `monthly*12*(1-annual_discount_percent/100)/12` — **misma fórmula que `close_due_billing_periods()`** (`20260710120000_payments_onboarding_gate.sql`), reimplementada en TypeScript sin paridad automática (si cambia allá, hay que actualizar `_shared/finance-metrics.ts` a mano). **MRR excluye deliberadamente los extras de uso** (leads/WhatsApp) — es el piso recurrente garantizado, convención estándar SaaS. **Desde el 2026-10-26 el MRR es NETO**: a cada suscripción se le resta su descuento recurrente vigente (`discount_snapshot`, misma regla que `close_due_billing_periods()`, espejada en `_shared/recurring-discount.ts`). Al lado se muestran `listMrrUsd` (MRR a precio de lista) y `recurringDiscountsUsd` (la diferencia), para que cuadre. Con SIMPLIA100/PRODESEG4 aplicados, el MRR neto de hoy es $0 y el de lista conserva el valor real.
- **ARR** = MRR × 12.
- **Ingresos totales facturados** (métrica separada, en la pestaña Ingresos) = `organization_billing_periods.total_amount_usd`, que SÍ incluye extras — es "todo lo que se facturó ese ciclo", distinto de MRR.
- **ARPA** (ingreso promedio por cuenta) = MRR / organizaciones activas; 0 si no hay ninguna activa.
- **Tasa de conversión de prueba gratuita** = `converted / (converted + expired)` de `organization_trials`, todo el histórico (sin bucketing temporal por el bajo volumen actual). `null` (mostrado como "Sin datos") si el denominador es 0 — nunca se muestra "0%" cuando en realidad no hay datos.
- **Aging de cartera** (Cobranza) = períodos con `payment_status = 'pending'`, clasificados por días desde `period_end` hasta hoy en 5 buckets: 0-7, 8-15, 16-30, 31-60, 61+ días.
- **Utilización de uso** (leads/WhatsApp) = usado / incluido × 100, agregado sobre todos los períodos cerrados en el rango seleccionado; 0% si lo incluido es 0 (nunca división por cero).

## 3. Bucketing temporal de la tendencia de ingresos

La tendencia de ingresos (pestaña Ingresos) agrupa por **semana ISO 8601 (lunes, UTC) de la fecha real de cierre (`period_end`) de cada `organization_billing_period`** — nunca por mes calendario. Cada negocio cierra su ciclo en su propio aniversario (un día del mes arbitrario); forzar "enero/febrero/marzo" mezclaría cierres de fechas reales distintas bajo una etiqueta que no representa ningún evento real de facturación. La semana ISO es la unidad más fina que sigue siendo una serie de tiempo legible (13 puntos en un trimestre, 52 en un año) sin inventar un mes que no ocurrió.

## 4. Fuentes de datos por bloque

| Bloque (sub-pestaña) | Acción backend | Tablas leídas |
|---|---|---|
| Resumen | (compone 4 de las acciones de abajo) | — |
| Ingresos | `admin_finance_get_mrr_snapshot`, `admin_finance_get_revenue_trend` | `organization_subscriptions` + `subscription_plans`, `organization_billing_periods` |
| Cobranza | `admin_finance_get_receivables_aging` | `organization_billing_periods` (filtrado `payment_status = 'pending'`) |
| Suscripciones | `admin_finance_get_subscription_distribution`, `admin_finance_get_trial_funnel` | `organization_subscriptions` + `subscription_plans` + `organizations`, `organization_trials` |
| Uso y descuentos | `admin_finance_get_usage_and_discounts` | `organization_billing_periods`, `organization_subscriptions.discount_snapshot`, `billing_discounts` |
| Documentos fiscales | `admin_finance_get_tax_documents_status` | `tax_documents` |

Todas las lecturas usan el cliente `service_role` de la Edge Function (mismo patrón que `admin_list_subscriptions`/`admin_list_billing_periods`) — RLS no es la barrera aquí, el control de acceso es 100% el mapa de capacidades (§6).

## 5. Limitaciones conocidas

- **Churn histórico anterior al 2026-09-03 no es reconstruible.** `organization_subscriptions.updated_at` se pisa con cualquier `UPDATE` de la fila (incluido el avance rutinario de `next_renewal_at` en cada cierre de ciclo), así que no servía para saber cuándo cambió realmente el `status`. La migración `20260903120000_organization_subscriptions_status_changed_at.sql` añadió una columna dedicada + un trigger que solo dispara en cambio real de `status` — arrancó en `now()` para las filas existentes, así que el churn calculado con fecha real solo es confiable desde esa fecha en adelante.
- **"Descontado en checkouts iniciales" solo cubre el descuento del pago inicial/checkout** (`organization_subscriptions.discount_snapshot`, congelado una sola vez al crear la suscripción) — desde el 2026-10-26 sí existen descuentos recurrentes por periodo (`billing_discounts.recurring_plan_discount_percent` + `recurring_discount_scope` + `recurring_ends_at`). Cada periodo guarda bruto (`list_total_usd`), descuento (`discount_amount_usd`, `discount_code`) y neto (`total_amount_usd`), y un neto 0 por descuento nace `waived`, así que no cuenta como cartera vencida. Ver `docs/admin/CODIGOS_DESCUENTO_INTERNOS.md`.
- **Cobro recurrente es 100% manual.** `organization_billing_periods.payment_status` es un marcador humano (vía "Marcar pago", que pasa por el motor de aprobación maker/checker existente) — no hay ninguna pasarela de pago automática detrás. "Total cobrado" en Ingresos refleja exactamente eso: lo que un humano marcó como pagado, no una confirmación de un proveedor de pago.
- **`billing_collection_cases`/`billing_charge_attempts`/`billing_dunning_holds` no se exponen en este módulo.** No existe ningún panel admin para gestionar casos de cobranza individuales hoy — construirlo es un proyecto aparte, deliberadamente fuera de este alcance.
- **Documentos fiscales se muestran solo agregados por estado.** El detalle documento-a-documento (número, RUC del cliente, etc.) ya vive en Facturas; no se duplicó aquí.
- **Sin paginación en acciones que traen todo el histórico** (`admin_finance_get_trial_funnel`, `admin_finance_get_usage_and_discounts` sin rango de fechas) — aceptable con el volumen actual (2 organizaciones), a revisar si el volumen de `organization_billing_periods`/`organization_trials` crece significativamente.
- **El botón "Exportar reporte financiero" exporta un snapshot completo sin filtro de fecha**, independiente de cualquier rango que el usuario tenga seleccionado en Ingresos o Uso y descuentos — vive fuera de las sub-pestañas a propósito, así que siempre exporta el histórico completo.

## 6. RBAC

Las 7 acciones nuevas (`admin_finance_get_mrr_snapshot`, `admin_finance_get_revenue_trend`, `admin_finance_get_receivables_aging`, `admin_finance_get_subscription_distribution`, `admin_finance_get_trial_funnel`, `admin_finance_get_usage_and_discounts`, `admin_finance_get_tax_documents_status`) están gateadas con `FINANCE_READ` (`manage_finance | manage_plans | manage_discounts | view_analytics`) en `organization-integrations-api/index.ts` — ninguna pasa por el motor de aprobación maker/checker, todas son de solo lectura. La única escritura involucrada ("Marcar pago" desde la tabla de cartera en Cobranza) reutiliza `admin_update_billing_period_payment`, ya existente y ya gateada con `FINANCE_WRITE` + aprobación de otra persona — no se duplicó esa lógica. Ver `docs/admin/RBAC_INTERNO_SIMPLIALEADS.md` para el detalle completo del motor de capacidades.

## 7. Mapa de archivos

- `supabase/migrations/20260903120000_organization_subscriptions_status_changed_at.sql` — columna + trigger de `status_changed_at`.
- `supabase/functions/_shared/finance-metrics.ts` — lógica de cálculo pura (8 funciones), testeada en `tests/features/financeMetrics.test.mjs`.
- `supabase/functions/organization-integrations-api/index.ts` — 7 acciones nuevas + entradas en el mapa de capacidades.
- `src/infrastructure/supabase/AdminPortalClient.ts` — 7 métodos cliente (`getFinance*`).
- `src/features/admin/model/types.ts` — contrato de forma de las 7 respuestas (sin lógica duplicada).
- `src/features/admin/model/statusLabels.ts` — `TRIAL_STATUS_LABELS`, `TAX_DOCUMENT_STATUS_LABELS`.
- `src/features/admin/ui/finance/` — 6 paneles (`FinanceOverviewPanel`, `FinanceRevenuePanel`, `FinanceCollectionsPanel`, `FinanceSubscriptionsPanel`, `FinanceUsageDiscountsPanel`, `FinanceTaxDocumentsPanel`) + `FinanceReportExportButton`.
- `src/features/admin/ui/MetricsTab.tsx` — contenedor de las 6 sub-pestañas.
- `src/features/admin/ui/AdminPortalPage.tsx` — pasa `onNavigateToOrg` a `MetricsTab`.
- `src/features/reporting/model/financeReportWorkbookBuilder.ts` — workbook Excel de 6 hojas.
- `tests/features/financeMetrics.test.mjs` — 30 casos cubriendo cada función pura y sus bordes.

## 8. Verificación realizada

- `npm run check` completo (typecheck de frontend, `deno check` de los 23 Edge Functions, 1189 tests unitarios, build de producción) — todo en verde.
- Migración aplicada vía `supabase db push` (nunca vía MCP `apply_migration`, para no generar drift en el ledger) y verificada en vivo contra los 2 negocios reales: un `UPDATE` a una columna distinta de `status` NO toca `status_changed_at`; un `UPDATE` de `status` al mismo valor tampoco; un cambio real de `status` sí lo actualiza.
- Smoke test directo de las 7 acciones contra la Edge Function ya desplegada (sesión real minteada vía Auth Admin API), confirmando cifras coherentes con el estado real de la base (MRR $1.498, 2 organizaciones activas, distribución Scale/Growth correcta, 2 documentos fiscales pendientes por $2.665,75).
- Recorrido completo en navegador real (Chrome vía DevTools Protocol) de las 6 sub-pestañas con una cuenta `platform_owner` desechable (creada vía el mecanismo de bootstrap token ya documentado, MFA inscrito y verificado con TOTP calculado en el propio script — sin tocar el 2FA de ninguna cuenta real del equipo), incluyendo el salto cruzado "Ver negocio" hacia Empresas → Suscripciones/Facturas y el botón de exportación. Cero errores de consola atribuibles al módulo (los únicos errores presentes son fallos de CORS de Grafana Faro hacia `localhost`, ya documentados como una limitación conocida del entorno de desarrollo). Cuenta de QA eliminada al finalizar, sin filas huérfanas.
