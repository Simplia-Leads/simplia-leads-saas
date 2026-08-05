# Cobro recurrente "super listo" — implementación + handoff

| Campo | Valor |
|---|---|
| Fecha | 2026-07-21 |
| Rama | `feat/recurring-billing-collection` (sin commitear aún) |
| Plan | `~/.claude/plans/lo-de-los-pagos-moonlit-rainbow.md` |
| Estado | **Parte A construida** (manual completo). **Parte B: proxy enabler listo + tokenización documentada** (`SL-PMO-006`, dormida hasta proxy+habilitación). |

Contexto: el CIERRE de períodos ya funcionaba (`close_due_billing_periods`, mensual+anual+leads+WhatsApp). Faltaba el **COBRO**. Esto lo completa: recordatorios, cobro en la app (comprobante), auto-suspensión por impago, y la vía tokenizada (dormida). Ver también `SL-PMO-004`/`SL-PMO-005`/`SL-PMO-006`.

---

## 1. Qué se construyó (Parte A — manual completo)

### Base de datos (migraciones aplicadas a prod — aditivas/idempotentes)
- `20260721120000_recurring_manual_collection.sql` — `payment_intents`: `checkout_intent_id` nullable + `billing_period_id` (XOR check + índice único "un cobro abierto por período"). Config `billing_settings.recurring_dunning` (`past_due:5d, suspend:15d, reminder_days:[0,3,7,12]`).
- `20260721120500_recurring_manual_collection_proofs.sql` — `payment_proofs.checkout_intent_id` nullable.
- `20260721130000_recurring_auto_suspend.sql` — **`suspend_overdue_subscriptions()` + cron `billing-suspend-overdue` (05:20 UTC)**. Solo escala (no pisa suspensión manual, marca `metadata.billing_dunning`), reactiva al pagar. **Probado e2e con orgs efímeras.**
- `20260721140000_recurring_reminders_dedup.sql` — `organization_billing_periods.reminders_sent int[]`.
- `20260721140500_recurring_reminders_cron.sql` — cron `billing-send-reminders` (13:00 UTC). **APLICAR DESPUÉS de desplegar la función de recordatorios.**

### Dominio puro (testeado)
- `src/domain/billing/recurringDunning.ts` (`resolveRecurringDunning`) + `tests/domain/recurringDunning.test.mjs` (11 tests). Espejo de la política de morosidad que siguen los crons SQL.

### Backend (edge functions — CÓDIGO listo, falta desplegar)
- `payments-onboarding-api`: acciones del negocio autenticado `list_my_billing_periods`, `start_recurring_payment`, `upload_recurring_proof`, `submit_recurring_for_review` (set `MEMBER_ACTIONS`, auth `requireOrganizationMember`). `reviewPayment` generalizado: aprobar/rechazar un pago con `billing_period_id` → marca período `paid` + `tax_document` + reactiva la suscripción. Modela cada período como un `payment_intents` para reusar toda la maquinaria del pago inicial (sin tocar el flujo de checkout).
- `send-billing-reminders` (NUEVA): recordatorios por correo (monto + datos de transferencia + aviso de suspensión), idempotente por `reminders_sent`.
- `organization-integrations-api`: `admin_update_billing_period_payment` ahora **reactiva la suscripción** al marcar pagado/condonado (reconciliador inmediato).

### Frontend (CÓDIGO listo — `npm run check` verde)
- `src/pages/FacturacionPage.tsx` + ruta protegida `/ajustes/facturacion` (`AppRouter.tsx`): el negocio ve sus períodos y paga por transferencia subiendo comprobante.
- `PaymentsOnboardingClient.ts`: métodos recurrentes (`listMyBillingPeriods`, `startRecurringPayment`, `uploadRecurringProof`, `submitRecurringForReview`).

## 2. Parte B — tarjeta tokenizada (proxy enabler + documentada)
- **Proxy enabler**: `payphoneFetch` enruta por `PAYPHONE_PROXY_URL` cuando está seteado (relay autenticado). Mini-servidor en `infra/payphone-proxy/server.ts` para el VPS de Ecuador. Sin la env: comportamiento idéntico.
- **Diseño completo de tokenización + checklist de activación**: `docs/business/SL-PMO-006`. Bloqueada por (1) habilitación de PayPhone (3–5 días, reserva 10%/6m) y (2) el proxy/VPS. Por eso el cron de cobro tokenizado NO se construyó dormido (untesteable + bloqueado); queda documentado para activarse cuando existan ambos.

---

## 3. HANDOFF DE DEPLOYS (requieren tu aprobación — el harness no despliega a prod en auto-mode)

Corre tú (o aprueba el prompt). En orden:

```
# 1) Función de recordatorios (nueva)
npx supabase functions deploy send-billing-reminders --project-ref imfgvtcqisknzuyzhsur

# 2) Edge functions modificadas (backend recurrente + reactivación admin)
npx supabase functions deploy payments-onboarding-api --project-ref imfgvtcqisknzuyzhsur
npx supabase functions deploy organization-integrations-api --project-ref imfgvtcqisknzuyzhsur

# 3) Aplicar el cron de recordatorios (después de #1)
#    (ya está el archivo 20260721140500_*.sql; aplícalo con db push o pégalo en el SQL editor)
npx supabase db push --linked --yes

# 4) Frontend (build + deploy a Cloudflare Workers, como se despliegue hoy el front)
npm run build   # luego el deploy que uses (wrangler / CI)
```

> Las MIGRACIONES SQL de la Parte A **ya están aplicadas** a prod (vía MCP). `db push` las verá idempotentes.

## 4. Verificación post-deploy (con orgs efímeras)
1. Forzar un período vencido impago en una org efímera (`metadata.ephemeral_test=true`).
2. Invocar `send-billing-reminders` → revisar correo + `reminders_sent`.
3. Como negocio: `/ajustes/facturacion` → subir comprobante → enviar a revisión.
4. Como admin: `/admin → Facturas` → aprobar → período `paid` + `tax_document` + suscripción reactivada.
5. Dejar otro impago 20d → correr `suspend_overdue_subscriptions()` → `suspended` → dashboard bloqueado → marcar pagado → reactiva.
6. Purgar las orgs efímeras (`purge_organization_data`); confirmar Test/Steve/Test 3 intactas. `npm run check` verde. Invariantes `whitebox_billing_invariants.sql` 0 filas.

## 5. Parámetros (parametrizable sin desplegar)
`billing_settings.recurring_dunning` = `{past_due_after_days, suspend_after_days, reminder_days[]}`. Kill-switch de recordatorios: desprogramar el cron `billing-send-reminders`.
