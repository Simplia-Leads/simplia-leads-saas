# Plan de pruebas — Facturación y Pagos (caja negra + caja blanca)

> Alcance: el flujo comercial completo de SimpliaLeads, desde el checkout público hasta la
> facturación recurrente. Cubre el módulo "Opción B" (planes/suscripciones), el payment-gate
> (checkout → pago → registro) y la facturación SRI manual (MVP).
>
> **Dónde se prueba (2026-12-10): en el entorno de pruebas, no en producción**
> (`https://pruebas.simplialeads.com`, con su propio proyecto de Supabase;
> `docs/operacion/ENTORNO_DE_PRUEBAS.md`). `scripts/pruebas/preparar-proyecto.mjs` (§16 de ese
> documento) lo deja así:
> - **PayPhone** es una app de Developer en modo «Prueba» (`PAYPHONE_TOKEN`/`PAYPHONE_STORE_ID` de
>   `.env.pruebas.local`), y se paga con las tarjetas de prueba del portal («Probadores»): ningún
>   cobro es real.
> - **Transferencia manual:** la única cuenta activa es ficticia («Banco de pruebas (FICTICIO)»,
>   cuenta `0000000000`); las reales quedan inactivas. Cualquier imagen sirve de comprobante.
> - **Factura:** el emisor es ficticio («sin validez tributaria»).
> - **Cobranza:** corre en ensayo (`billing_collection_features.dry_run = true`).
> - **Correos:** solo salen a `EMAIL_ALLOWED_RECIPIENTS`, con «[PRUEBAS]» en el asunto.
> - **testpayhone**, el negocio de prueba de pagos, se muda a pruebas.
>
> **Mientras el proyecto de pruebas no exista** (Fase 2 de ese documento), en producción solo se
> corren las invariantes de solo lectura. Las pruebas con efectos (organizaciones efímeras, aprobar,
> cerrar períodos, pagar) esperan a pruebas.
>
> Ejecución de julio de 2026 (evidencia de §8): se hizo en producción, que entonces era el único
> proyecto, con los negocios `Test` (legacy, **backfilleado**, ver §7) y `Steve` (nativo del flujo
> moderno) y organizaciones efímeras purgadas.
>
> - Tests automatizados de dominio: `tests/domain/checkoutPricing.test.mjs`, `tests/domain/billingRules.test.mjs`, `tests/domain/rucValidation.test.mjs`, `tests/domain/payphone.test.mjs` (montos + criterio de aprobación PayPhone), `tests/features/payphoneCajitaReturn.test.mjs` (resolución del retorno de la Cajita).
> - Invariantes SQL read-only: `supabase/scripts/whitebox_billing_invariants.sql` (INV-1..11, incluye INV-9/10/11 de PayPhone).

---

## 1. Modelo de datos (linaje)

```
subscription_plans ──┐
                     ▼
checkout_intents ──► payment_intents ──► payment_reviews
   │  (public_token)      │ (provider_reference)
   │                      ▼
   │                 tax_documents ◄── (billing_period_id, futuro)
   │
   └─(convert @ signup: handle_new_user)─► organizations
                                             ├─► organization_subscriptions (source_checkout_intent_id)
                                             ├─► organization_billing_profiles (RUC)
                                             └─► organization_billing_periods ◄── close_due_billing_periods()
                                                                                    ▲
                                        billing_qualified_leads ◄── run_qualified_leads_metering()
```

- **Checkout/pago** (`payments-onboarding-api`): todo service-role, sin políticas RLS (correctitud depende del Edge Function).
- **Provisión** al registrarse: `handle_new_user` (`supabase/migrations/20260713170000_*`) crea org + suscripción + billing profile y back-linkea el linaje.
- **Aprobación**: helper `approveCheckoutPayment` (idempotente) crea el `tax_document` `pending_issue` y manda el email de registro.
- **Recurrente**: `close_due_billing_periods()` (cron diario 05:10 UTC) cierra periodos en `organization_billing_periods`; `run_qualified_leads_metering()` (cron */15 min) llena `billing_qualified_leads`.

---

## 2. Máquinas de estado (tablas de transición)

### 2.1 `checkout_intents.status`
| De | A | Disparador |
|---|---|---|
| — | `checkout_created` | `create_checkout_intent` |
| `checkout_created` | `terms_accepted` | `accept_terms` |
| `terms_accepted` | `awaiting_payment` | `create_manual_bank_payment` / `prepare_payphone_payment` |
| `awaiting_payment` | `proof_uploaded` | `upload_payment_proof` (manual) |
| `proof_uploaded` | `pending_review` | `submit_payment_for_review` |
| `pending_review`/`awaiting_payment` | `approved` | `admin_approve_payment` / PayPhone confirm → `approveCheckoutPayment` |
| `approved` | `converted` | `handle_new_user` al registrarse |
| cualquiera | `rejected` | `admin_reject_payment` |
| cualquiera | `requires_information` | `admin_request_information` |
| — | `canceled` / `expired` | cancelación / `expires_at` (+30d) |

### 2.2 `payment_intents.status`
`created → awaiting_payment → proof_uploaded → pending_review → approved` · ramas `rejected`, `requires_information`, `canceled`, `expired`. **`approved` es terminal** (guard anti-doble-aprobación en `reviewPayment`).

### 2.3 `payment_proofs.status`
`uploaded → under_review → approved | rejected`.

### 2.4 `tax_documents.status`
`pending_issue → issued` (`sent` / `failed` / `voided` reservados). Hoy sólo `pending_issue → issued` vía `admin_mark_tax_document_issued`.

---

## 3. Caja negra (black-box) — escenarios end-to-end

Formato: **precondición → pasos → resultado esperado** (estados de todas las tablas del linaje). ✅ = cubierto por invariante/test; 🖐 = verificación manual; 🔒 = requiere staging (efectos destructivos).

### 3.1 Checkout público — manual_bank (camino feliz)
1. `get_checkout_catalog` → planes activos + fee + cuenta bancaria. 🖐
2. `create_checkout_intent` (RUC válido) → `checkout_intents` `checkout_created`, montos = `computeCheckoutCharges` ✅ (test).
3. `accept_terms` → `terms_accepted` + fila en `terms_acceptances`. 🖐
4. `create_manual_bank_payment` → `payment_intents` `awaiting_payment` (provider `manual_bank`, `due_at` +7d), checkout `awaiting_payment`. 🖐
5. `upload_payment_proof` ×1..3 → `payment_proofs` (máx 3), estados `proof_uploaded`. 🖐
6. `submit_payment_for_review` → `pending_review`, email a admin + cliente. 🖐

### 3.2 Checkout público — PayPhone (tarjeta, Cajita client-side)

**Hoy el pago con tarjeta funciona por la Cajita client-side** (puente ante el geo-bloqueo del Confirm server-side; el pago se cobra y confirma DESDE EL NAVEGADOR del cliente, IP de Ecuador). Detalle completo del estado, la bandera y el checklist de producción: **PROJECT_STATUS §13.8**.

- `prepare_payphone_cajita`: cancela intents PayPhone abiertos previos, crea intent `awaiting_payment` (`due_at` +1h), devuelve la config de la Cajita (token de PayPhone, `clientTransactionId` = `provider_reference`, montos en centavos, `responseUrl`). Montos ✅ (`payphoneAmounts` — `amount = amountWithoutTax + amountWithTax + tax`). 🖐
- La Cajita (`PPaymentButtonBox`) renderiza en el navegador; el **Confirm client-side** (`paymentbox.../api/confirm`, CORS abierto) → `confirm_payphone_cajita`:
  - aprobado (`statusCode=3` o `transactionStatus="approved"`, criterio ✅ `isPayphoneApproved`) → `approveCheckoutPayment` (idempotente) + `metadata.verified_by` (`server` si re-verificó, `client` si geo-bloqueo). ✅ (INV-9/10) 🖐
  - no aprobado → intent `canceled`. 🖐
- **Retorno robusto (fix #14):** si PayPhone vuelve a su "Url de respuesta" estática (sin el token de checkout en la ruta → `CheckoutLookupPage`), se recupera el checkout por `clientTransactionId` (sessionStorage `pp_cajita_tx_*`; precedencia de claves ✅ `resolveStoredCajita`) → confirma → navega a `/checkout/status/:token`. 🖐
- **Webhook `NotificacionPago`** (Notificación Externa, aprobada): se graba en `provider_webhook_events` como **auditoría, NO auto-aprueba**. Evidencia: PayPhone envía "Approved" al AUTORIZAR aunque la tx se reverse (tx `89253927`). `reconcilePayphoneTransaction` **siempre** exige Confirm server-side; si el geo-bloqueo lo impide, marca el evento `ignored` (no `error`). 🖐
- **Intent huérfano** (pestaña cerrada / prepare abandonado): PayPhone reversa a ~5 min; `expire_stale_payphone_intents()` (cron 15 min + lazy al listar) lo marca `canceled`. **Falla seguro**: sin cobro ni cuenta. ✅ (INV-11) 🖐
- Idempotencia: webhook duplicado / confirm tras `approved` → no duplica tax_document ni email. ✅ (INV-1/9) 🖐

**Concesión (sólo válida en prueba, no dinero real):** el backend no puede re-verificar (geo-bloqueo) → confía en el resultado confirmado por el cliente, que es *spoofable*. Producción-real requiere proxy + Confirm server-side (SL-PMO-003, decisión de Dirección) — checklist de go-live en PROJECT_STATUS §13.8.

**Fuera de alcance:** redirect "Botón" server-side (`prepare/confirm_payphone_payment`, geo-bloqueado) y cobro recurrente tokenizado (el flujo no devuelve `cardToken` — SL-PMO-002 §30.3).

### 3.3 Validaciones de entrada (deben rechazar)
- RUC inválido (`is_valid_ec_ruc` = false). ✅ (test RUC + INV-5/6)
- `business_name` < 2 o > 160; `razon_social` < 2 o > 200 (CHECK). 🖐
- > 3 comprobantes. 🖐
- descuento inexistente/inactivo/fuera de ventana `starts_at`/`ends_at`. 🖐
- descuento agotado: `redeemed_count` nunca supera `max_redemptions` (CHECK + RPC guard). ✅ (INV-8)
- checkout expirado (`expires_at`). 🖐
- `request_checkout_status_link` responde genérico siempre (anti-enumeración). 🖐

### 3.4 Revisión admin (`/admin` → Activaciones → Revisión de pago)
- **Aprobar** → `approveCheckoutPayment`: `payment_intents` `approved`, checkout `approved`, `payment_reviews` `approved`, `payment_proofs` `approved`, **1** `tax_documents` `pending_issue`, email de registro. Re-aprobar **bloqueado**. ✅ (INV-1) 🖐
- **Rechazar** → `rejected`; el cliente reintenta creando un **nuevo** `payment_intent`. 🖐
- **Pedir info** → `requires_information`; el correo transaccional sale aunque la cadencia automática permanezca en `dry_run`. 🖐
- **Reenviar correo** → vuelve a procesar una entrega legacy `suppressed`; `processing`/`sent`/`delivered` siguen siendo idempotentes. 🖐
- **Reabrir revisión** → desde `requires_information`/`rejected`, restaura atómicamente el intent a `pending_review`, el comprobante a `under_review` y la pausa `proof_pending`; **no aprueba** el pago. ✅ 🖐
- **Marcar factura emitida** (`admin_mark_tax_document_issued`): sólo `document_number` + `issue_date` (SRI access key/authorization **deshabilitados** en el scope manual); `pending_issue → issued`. 🖐
- **Gating de rol**: acciones `admin_*` sólo `platform_admin` (403 para operator/company_admin). 🖐

### 3.5 Registro y provisión (`handle_new_user`)
- Signup con token de checkout **approved** + email == `admin_email` → org + `user_profiles`(company_admin) + `organization_members`(company_owner) + `organization_subscriptions`(active, `source_checkout_intent_id`) + `organization_billing_profiles`; back-link de checkout(`converted`)/payment/tax/terms. ✅ (INV-2) 🔒
- Signup **sin** token / token no-approved / expirado → **rollback** del signup. 🔒
- Bootstrap `platform_admin` e invitación → ramas que **no** tocan billing. 🔒
- ⚠️ `handle_new_user` NO crea `organization_chatwoot_accounts` ni `bre.projects` (se provisionan aparte, en `/admin` y en la app).

### 3.6 Suscripción y facturación recurrente
- `close_due_billing_periods()`: snapshot en `organization_billing_periods` con `plan_snapshot`, extras de leads, avance de `current_period_start`/`next_renewal_at`. Idempotente por `(organization_id, period_start)`. 🔒
- Marcar pago recurrente (`admin_update_billing_period_payment`): `pending`/`paid`/`waived` + nota. 🖐
- Suscripción `suspended`/`canceled` bloquea el dashboard (`ProtectedRoute`). 🖐
- `admin_delete_organization` (`purge_organization_data`): borra el negocio; multi-org/platform-admin sobreviven. 🔒
- View-as `/admin` "Ver dashboard": aislamiento por `is_member_of_chatwoot_account()` + headers `x-admin-view-*`. 🖐

### 3.7 Caso legacy (motivo del backfill) — antes/después
- **Antes**: negocio sin `checkout_intents`/`payment_intents`/`tax_documents` y `source_checkout_intent_id = null` → `/admin` (Facturas, Revisión de pago, detalle) incompleto. (Estado previo de `Test`.)
- **Después** (backfill `supabase/scripts/legacy_backfill_test_org.sql`): 1/1/1 + back-link → idéntico a un negocio nativo. ✅ (INV-1/2/4) 🖐

---

## 4. Caja blanca (white-box) — lógica interna

### 4.1 Dominio puro (automatizado, `npm run test:domain`)
| Función | Archivo | Cobertura |
|---|---|---|
| `computeCheckoutCharges` | `src/domain/billing/checkoutPricing.ts` | subtotal/IVA/total, ciclo anual, fee c/s IVA, descuentos percent/fixed por `applies_to`, **asimetría de clamp** — `tests/domain/checkoutPricing.test.mjs` (9). |
| `computePeriodCharges` | `src/domain/billing/pricing.ts` | base + overage leads/WhatsApp, redondeo, clamping — `tests/domain/billingRules.test.mjs` (8). |
| `validateEcuadorianRuc` | `src/domain/billing/ruc.ts` | natural/jurídico/público, provincia, sufijo, dígito verificador — `tests/domain/rucValidation.test.mjs` (12). |
| `payphoneAmounts` / `toCents` / `amountsAreConsistent` | `src/domain/billing/payphoneAmounts.ts` | USD→centavos, redondeo, entradas inválidas, invariante `amount = withoutTax + withTax + tax` — `tests/domain/payphone.test.mjs`. |
| `isPayphoneApproved` | `src/domain/billing/payphoneResult.ts` | `StatusCode=3` o `transactionStatus="approved"` (case-insensitive) — `tests/domain/payphone.test.mjs`. |
| `resolveStoredCajita` | `src/features/payments-onboarding/model/payphoneCajitaStorage.ts` | precedencia clave `pp_cajita_tx_*` sobre `pp_cajita_*` + fallbacks — `tests/features/payphoneCajitaReturn.test.mjs`. |

**Nota de paridad**: `checkoutPricing.ts` es espejo de `createCheckoutIntent`; `pricing.ts` es espejo de `close_due_billing_periods()`; `ruc.ts` es espejo de `is_valid_ec_ruc()`; `payphoneAmounts.ts`/`payphoneResult.ts` son espejo de `payphoneAmounts`/el criterio de aprobación del Edge Function (el backend Deno no puede importarlos — por eso el patrón de espejo). Si cambia el Edge Function/SQL, actualizar el espejo y su test.

### 4.2 Invariantes SQL read-only (seguros en prod)
`supabase/scripts/whitebox_billing_invariants.sql` — resultado esperado **0 filas**. Corridos 2026-07-19 (INV-1..8) y 2026-07-20 (INV-9..16, incl. re-corrida completa post-e2e) → **0 violaciones**. Cubre INV-1..INV-8 (tax_document único por pago, back-link suscripción↔checkout, 1 suscripción/org, identidad fiscal, RUC válido, paridad `is_valid_ec_ruc`, consistencia de pagos aprobados, tope de descuentos), **INV-9/10/11 de PayPhone** (1 tax_document por pago PayPhone; `metadata.verified_by` presente; sin intents huérfanos vencidos), y **INV-12..16** (pago aprobado con ≥1 `payment_review`; checkout `converted` con `converted_organization_id`; factura `issued` con nº+fecha; suscripción `active` con billing profile; sin `payment_proofs` huérfanos).

### 4.3 Funciones con efectos (ejecutadas 2026-07-19 con orgs efímeras + purga)
Probadas directamente contra prod usando 2 organizaciones efímeras (`metadata.ephemeral_test=true`, purgadas al terminar; Test/Steve no vencían, quedaron intactos):
- `close_due_billing_periods()` — ✅ **mensual** (Starter, 35 SQLs → 5 extra × $4.50 = $22.50, base $149, total $171.50, renovación +1 mes) y **anual** (Growth, cuota 150×12=1800, 1810 SQLs → 10 extra × $4.00 = $40, base = precio anual $5929.20, total $5969.20, renovación +1 año). Snapshot correcto e idempotencia por `(organization_id, period_start)`. Confirma que **no** hay bug de avance anual.
- `run_qualified_leads_metering()` — ✅ monotónico/idempotente: 2 corridas seguidas insertaron 0 filas nuevas.
- `count_whatsapp_messages()` — ✅ path service_role devuelve entero ≥ 0. El path cross-tenant "no-miembro → 0" sólo se ejercita desde contexto autenticado no-miembro (nivel app / RLS), no desde service_role; regresión del bug 2026-07-09 documentada, verificación app pendiente.
- `has_approved_initial_payment()` + gate de `handle_new_user` — 🔒 requieren un signup real de auth; verificar en flujo e2e (INV-2 cubre el resultado).

### 4.4 Constraints nuevas (migración `20260719120000_billing_hardening.sql`)
- `tax_documents_payment_intent_uidx` / `_billing_period_uidx` — unicidad de comprobante por pago/periodo.
- `tax_documents_total_identity_check` — `total = subtotal + IVA` (sólo en el doc fiscal; ver §5 asimetría).
- `organization_billing_periods_nonneg_check` / `_span_check` — no-negatividad + `period_end > period_start`.
- `billing_discounts_within_cap_check` + RPC `increment_discount_redemption` con guard de tope.
- `subscription_plans_whatsapp_nonneg_check`.

---

## 5. Límites conocidos aceptados (NO son bugs)
| Límite | Referencia | Nota |
|---|---|---|
| Sin cobranza recurrente automática | PROJECT_STATUS §13.5 | Los periodos se cierran solos pero nadie cobra; "Marcar pago" es marcador manual. |
| Sin emisión SRI automática | SL-PMO-002 §16 | `tax_documents` es registro manual; no emite XML/clave/autorización. |
| PayPhone tokenizado recurrente NO construido | SL-PMO-002 §30.3 | El redirect no devuelve `cardToken`. |
| Confirm PayPhone geo-bloqueado → concesión client-side | SL-PMO-003 / PROJECT_STATUS §13.8 | En prueba el backend confía en el resultado confirmado por el cliente (spoofable); el webhook es auditoría, no aprueba. Producción-real requiere proxy + Confirm server-side. |
| Descuento se aplica una sola vez | PROJECT_STATUS §13.7 | `discount_snapshot` no se re-aplica en renovaciones. |
| Sólo modo `subscription_anniversary` | migración billing | Otros modos hacen `raise notice` y saltan. |
| Asimetría de clamp de descuento | `checkoutPricing.ts` / §4.1 | Un descuento grande puede romper `total = subtotal + tax` en `checkout_intents`/`payment_intents`; por eso el CHECK de identidad vive sólo en `tax_documents`. |

> Nota: se descartó un supuesto bug de "avance `+1 month` en ciclo anual". La función **viva** `close_due_billing_periods()` (definición de la migración `20260710120000`) ya es correcta: usa `interval '1 year'`, cuota `× 12` y `annual_price_usd` como base. El `+1 month` hardcoded existía sólo en la versión original superseded (`20260706124000`). Confirmado por el test §4.3.

---

## 6. Mapa de cobertura
| Área | Automatizado | Manual | Staging |
|---|---|---|---|
| Math checkout/onboarding/descuento | ✅ 9 tests | — | — |
| Math recurrente (mensual + anual) | ✅ 8 tests + ✅ close() e2e | — | — |
| RUC | ✅ 12 tests | — | — |
| Invariantes de linaje (prod) | ✅ 16 INV | — | — |
| Máquina de estados checkout/pago | — | 🖐 | 🔒 e2e |
| `handle_new_user` / provisión | ✅ INV-2 (resultado) | — | 🔒 signup real |
| Funciones cron (metering/close) | ✅ ejecutadas §4.3 | — | — |
| Gating de rol admin | — | 🖐 | — |
| PayPhone Cajita (montos / aprobación / retorno / huérfanos) | ✅ tests + INV-9/10/11 | 🖐 e2e tarjeta prueba | 🔒 credenciales prod + proxy |
| Recurrente / SRI / PayPhone recurrente | — | 🖐 | (fuera de alcance MVP) |

---

## 7. Backfill del negocio legacy "Test" (ejecutado 2026-07-19)
Script idempotente: `supabase/scripts/legacy_backfill_test_org.sql`. Sintetizó `checkout_intents`(converted) + `payment_intents`(approved, manual_bank) + `payment_reviews` + `tax_documents`(pending_issue) + back-link `source_checkout_intent_id`, con la math de Starter (subtotal 949 / IVA 120 / total 1069). Resultado: `Test` == `Steve` (1/1/1). Verificado con INV-1/2/4 (0 violaciones) e idempotencia (guard por `converted_organization_id`).

---

## 8. Matriz de ejecución de pruebas (con resultados)

> **Resumen ejecutivo (última ejecución 2026-07-20):** de **31 escenarios**, **24 ✅ EJECUTADOS y en verde** (automatizados, invariantes SQL, e2e con orgs efímeras purgadas, y el e2e real de PayPhone) y **7 ⏳ pendientes-manual** (requieren navegador/sesión real; pasos listados). **Ningún ❌.**
>
> **Cómo correr lo automatizado:** `npm run check` (typecheck + 188 tests + build). **Invariantes:** pegar `supabase/scripts/whitebox_billing_invariants.sql` en el SQL editor / `execute_sql` (esperado **0 filas**). Las funciones con efectos y el e2e se corren **en el entorno de pruebas**, con orgs efímeras (`metadata.ephemeral_test=true`) que se purgan con `public.purge_organization_data(org_id)`; antes y después, verificar que los negocios copiados (testpayhone y los demás) sigan intactos.
>
> **Leyenda:** ✅ ejecutado en verde · ⏳ pendiente-manual (navegador) · Tipo: **Auto** (unit) / **SQL** (invariante) / **E2E** (flujo real ejecutado) / **Manual** (UI).

### 8.1 Automatizado (dominio puro) — `npm run check` → **188 tests, 0 fallos** (2026-07-20)
| ID | Escenario | Tipo | Esperado | Estado |
|---|---|---|---|---|
| A1 | Math del checkout (subtotal/IVA/total, anual, fees, descuentos percent/fixed por `applies_to`, clamp) | Auto | 14 tests verdes | ✅ |
| A2 | Math recurrente `computePeriodCharges` (base + excedentes leads/WhatsApp, cuota exacta, uso 0, clamp) | Auto | 12 tests verdes | ✅ |
| A3 | RUC EC (natural/jurídico/**público**/exterior, provincia, sufijo, dígito verificador) | Auto | 18 tests verdes | ✅ |
| A4 | PayPhone montos (USD→centavos, invariante) + criterio de aprobación | Auto | 10 tests verdes | ✅ |
| A5 | Resolución del retorno de la Cajita (`resolveStoredCajita`) | Auto | 6 tests verdes | ✅ |

### 8.2 Caja blanca — invariantes SQL (`whitebox_billing_invariants.sql`) → **INV-1..16 = 0 violaciones** (2026-07-20)
| ID | Escenario | Tipo | Esperado | Estado |
|---|---|---|---|---|
| B1 | Linaje de pago/factura (INV-1/4/7/9) — 1 tax_document por pago aprobado, identidad fiscal | SQL | 0 filas | ✅ |
| B2 | Suscripción↔checkout↔org (INV-2/3/13/15) — back-link, 1 sub/org, converted con org, activa con RUC | SQL | 0 filas | ✅ |
| B3 | RUC y descuentos (INV-5/6/8) — validador, paridad TS↔SQL, tope de redenciones | SQL | 0 filas | ✅ |
| B4 | PayPhone (INV-10/11) — `verified_by` presente, sin intents huérfanos vencidos | SQL | 0 filas | ✅ |
| B5 | Auditoría/factura (INV-12/14/16) — pago aprobado con review, factura issued con nº+fecha, sin comprobantes huérfanos | SQL | 0 filas | ✅ |

### 8.3 Checkout manual (transferencia)
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| C1 | `create_checkout_intent` → `checkout_created`, montos = math | E2E | estado + total 1069 | ✅ | Edge Function, 2026-07-20 (org efímera, checkout borrado) |
| C2 | `accept_terms` → `terms_accepted` | E2E | transición ok | ✅ | Edge Function, 2026-07-20 |
| C3 | `create_manual_bank_payment` → `awaiting_payment` | E2E | transición ok | ✅ | Edge Function, 2026-07-20 |
| C4 | Subir comprobante (`upload_payment_proof`, máx 3) + `submit_payment_for_review` → `pending_review` + correo | Manual | archivo en bucket + estado + email | ⏳ | requiere UI/archivo real |
| C5 | Validaciones que deben rechazar (RUC inválido, nombres fuera de rango, >3 comprobantes, descuento inválido/agotado, checkout expirado) | Manual | rechazo con mensaje | ⏳ | parcial cubierto por A3/B3; resto UI |

### 8.4 Checkout PayPhone (Cajita)
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| D1 | Pago con tarjeta feliz → aprobado → cuenta + suscripción | E2E | check verde, sin reversión, provisión | ✅ | `Test 3`, 2026-07-20 (INV-2/9/10) |
| D2 | Retorno robusto sin token en la URL → recupera por `clientTransactionId` | E2E | confirma y navega a estado | ✅ | fix #14, verificado 2026-07-20 |
| D3 | Intent huérfano (pestaña cerrada) expira | SQL/E2E | intent `canceled`, INV-11=0 | ✅ | `expire_stale_payphone_intents()`, 2026-07-20 |
| D4 | Webhook `NotificacionPago` = auditoría, NO auto-aprueba | E2E | evento `ignored` en geo-bloqueo | ✅ | `provider_webhook_events`, 2026-07-20 |
| D5 | Reversión a 5 min si no se confirma | Manual | tx reversada en panel PayPhone | ⏳ | observado en panel (tx 89253927) |

### 8.5 Revisión admin + facturación
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| E1 | Aprobar pago → `approved` + `tax_document` + correo; re-aprobar bloqueado | E2E/SQL | INV-1/9/12 + Test 3 | ✅ | `approveCheckoutPayment`, 2026-07-20 |
| E2 | Rechazar / Pedir información → reintento | Manual | estado + reintento | ⏳ | UI `/admin` |
| E3 | Registrar factura SRI (`admin_mark_tax_document_issued`) nº+fecha → `issued` | Manual | INV-14 (si issued) | ⏳ | UI `/admin` (INV-14 valida el resultado) |
| E4 | Gating de rol: `admin_*` sólo `platform_admin` (403 para otros) | Manual | 403 | ⏳ | requiere sesión operator/company_admin |

### 8.6 Registro / provisión (`handle_new_user`)
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| F1 | Signup con checkout approved → org + perfil + suscripción + billing profile + back-links | E2E/SQL | INV-2/13/15 | ✅ | `Test 3` provisionada 2026-07-20 |
| F2 | Signup sin token / token no-approved / expirado → rollback | Manual | signup revertido | ⏳ | requiere signup real |

### 8.7 Recurrente
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| G1 | `close_due_billing_periods()` **mensual** → snapshot base 149 + avance renovación | E2E | período correcto | ✅ | org efímera, 2026-07-20 (purgada) |
| G2 | `close_due_billing_periods()` **anual** → base 5929.20 (=549×12×0.9) + avance +1 año | E2E | período correcto | ✅ | org efímera, 2026-07-20 (purgada) |
| G3 | Idempotencia de close (2ª corrida = 0) + `run_qualified_leads_metering()` idempotente | E2E | sin duplicar | ✅ | 2026-07-20 (2 períodos, no 4; metering=0) |
| G4 | Marcar pago recurrente (`admin_update_billing_period_payment`: pending/paid/waived) | Manual | estado + nota | ⏳ | UI `/admin` → Facturas |
| G5 | Suscripción `suspended`/`canceled` bloquea el dashboard | Manual | `ProtectedRoute` bloquea | ⏳ | requiere navegador |

### 8.8 Seguridad
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| H1 | Aislamiento multi-tenant (view-as por `is_member_of_chatwoot_account()`) | E2E | solo el negocio objetivo | ✅ | verificado 2026-07-09 (PROJECT_STATUS §14.2) |
| H2 | `count_whatsapp_messages` con guard de autorización (no cross-tenant) | SQL/E2E | 0 para no-miembro | ✅ | fix + verificación 2026-07-09 (§15) |
| H3 | Anti-enumeración de `request_checkout_status_link` (respuesta genérica) | Manual | mensaje genérico siempre | ⏳ | UI/HTTP |

### 8.9 Purga y limpieza (post-ejecución)
| ID | Escenario | Tipo | Esperado | Estado | Evidencia |
|---|---|---|---|---|---|
| I1 | `purge_organization_data` limpia org + sub + billing profile/periods/leads (cascada) | E2E | conteos en 0 | ✅ | 2026-07-20 (2 orgs efímeras purgadas) |
| I2 | Orgs reales intactas tras el e2e (`Test`/`Steve`/`Test 3`) | E2E | 3 orgs, invariantes 0 | ✅ | 2026-07-20 |

> **Conclusión:** el núcleo de la lógica de pagos y facturación (math, linaje, cierre recurrente mensual/anual, PayPhone e2e, seguridad multi-tenant) está **ejecutado y en verde**. Lo que queda ⏳ son flujos que exigen un navegador/sesión real (aprobar en `/admin`, subir comprobante, registro por formulario, suspensión, gating de rol) — se ejecutan siguiendo los pasos de las §3.x correspondientes antes de habilitar cobros reales de producción (ver `SL-PMO-004`).
