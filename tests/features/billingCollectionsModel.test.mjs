import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20260725160000_recurring_dunning_v2.sql");
const dispatcher = read("supabase/functions/send-billing-reminders/index.ts");
const webhook = read("supabase/functions/billing-email-webhook/index.ts");
const paymentsApi = read("supabase/functions/payments-onboarding-api/index.ts");
const auditedBillingEmail = read("supabase/functions/_shared/audited-billing-email.ts");
const transactionalMigration = read("supabase/migrations/20261023150000_billing_transactional_email_and_review_reopen.sql");
const activationMigration = read("supabase/migrations/20261023180000_enable_billing_collections_automation.sql");
const reports = read("supabase/functions/send-scheduled-reports/index.ts");
const protectedRoute = read("src/components/ProtectedRoute.tsx");
const paymentReviewDialog = read("src/features/admin/ui/PaymentReviewDialog.tsx");
const paymentsClient = read("src/features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts");
const invoicesTab = read("src/features/admin/ui/InvoicesTab.tsx");

test("la migración fija la política v2 y nace con todos los switches de riesgo apagados", () => {
    for (const fragment of [
        "'preventive_days_before', jsonb_build_array(7, 3, 1)",
        "'collection_days_after', jsonb_build_array(1, 3, 5)",
        "'past_due_after_days', 1",
        "'suspend_after_days', 8",
        "'escalate_after_days', 15",
        "'cancellation_review_after_days', 30",
        "'notifications_enabled', false",
        "'suspension_v2_enabled', false",
        "'inbound_proof_enabled', false",
        "'payphone_single_charge_enabled', false",
        "'payphone_tokenized_enabled', false",
        "'dry_run', true",
    ]) {
        assert.match(migration, new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }
});

test("el outbox y la auditoría financiera tienen las tablas y barreras idempotentes", () => {
    for (const table of [
        "billing_notification_deliveries",
        "billing_inbound_messages",
        "billing_dunning_holds",
        "billing_collection_cases",
        "billing_collection_case_notes",
        "billing_charge_attempts",
    ]) {
        assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
    }
    assert.match(migration, /for update skip locked/i);
    assert.match(migration, /billing_notification_event_recipient_uidx/);
    assert.match(migration, /payment_reviews_one_approval_uidx/);
    assert.match(migration, /tax_documents_billing_period_uidx/);
});

test("el dispatcher revalida pago y hold antes de enviar por Amazon SES", () => {
    assert.match(dispatcher, /billing_has_active_hold/);
    assert.match(dispatcher, /period_settled/);
    assert.match(dispatcher, /claim_billing_notification_deliveries/);
    assert.match(dispatcher, /sendSimpliaEmail/);
    assert.match(dispatcher, /pago\+\$\{replyToken\}@\$\{replyDomain\}/);
});

// Migrado de Resend a SES (2026-10): la recepción de comprobantes por
// respuesta de correo (handleInbound, verificación Svix) se eliminó por
// completo — notificaciones.simpliaconsulting.com nunca tuvo MX, así que
// nunca recibió nada en producción. El webhook ahora solo procesa eventos
// de entrega de SES vía SNS. Ver docs/email/MIGRACION_RESEND_A_SES.md.
test("el webhook de SES verifica la firma SNS, confirma suscripciones y mapea eventos de entrega", () => {
    assert.match(webhook, /verifySnsEnvelope\(rawBody\)/);
    assert.match(webhook, /SubscriptionConfirmation/);
    assert.match(webhook, /envelope\.SubscribeURL/);
    assert.match(webhook, /parseSesEventMessage/);
    for (const sesEventType of ["Send", "Delivery", "Bounce", "Complaint", "Reject", "DeliveryDelay"]) {
        assert.match(webhook, new RegExp(`event\\.eventType === "${sesEventType}"`));
    }
    assert.match(webhook, /provider_event_id/);
});

test("PayPhone recurrente está preparado pero exige flag y confirmación server-side", () => {
    assert.match(paymentsApi, /prepare_recurring_payphone_payment/);
    assert.match(paymentsApi, /confirm_recurring_payphone_payment/);
    assert.match(paymentsApi, /payphone_single_charge_enabled/);
    assert.match(paymentsApi, /PAYPHONE_PROXY_URL/);
    assert.match(paymentsApi, /verified_by:\s*"server"/);
    assert.match(paymentsApi, /event:\s*"payment_confirmed"/);
    assert.match(paymentsApi, /source:\s*"payphone_recurring_single"/);
    assert.doesNotMatch(
        migration.slice(
            migration.indexOf("create table if not exists public.billing_charge_attempts"),
            migration.indexOf("-- ============================================================\n-- 3."),
        ),
        /\b(pan|cvv|ctoken|card_token)\b/i,
    );
});

test("la suspensión detiene reportes pero conserva Facturación y Ayuda", () => {
    assert.match(reports, /subscription_suspended/);
    assert.match(reports, /\["suspended", "canceled"\]/);
    assert.match(protectedRoute, /pathname\.startsWith\('\/ajustes\/facturacion'\)/);
    assert.match(protectedRoute, /pathname\.startsWith\('\/ayuda'\)/);
});

test("las alertas internas cubren comprobantes, pagos confirmados y casos D+15/D+30", () => {
    assert.match(paymentsApi, /const resolveAdminNotificationEmails/);
    assert.match(paymentsApi, /Array\.isArray\(setting\.emails\)/);
    assert.match(paymentsApi, /PAY-INITIAL-INTERNAL-REVIEW/);
    assert.match(paymentsApi, /PAY-RECURRING-INTERNAL-REVIEW/);
    assert.match(paymentsApi, /PAY-INTERNAL-PAYMENT-CONFIRMED/);
    assert.match(paymentsApi, /event:\s*"proof_received"/);
    assert.match(paymentsApi, /event:\s*"payment_confirmed"/);
    assert.match(dispatcher, /sendInternalCollectionCaseAlerts/);
    assert.match(dispatcher, /BILLING-INTERNAL-ESCALATION/);
    assert.match(dispatcher, /BILLING-INTERNAL-CANCELLATION-REVIEW/);
    assert.match(dispatcher, /internal_alert_sent_at/);
});

test("la aprobación conserva el comentario visible al cruzar el reto MFA y la llamada backend", () => {
    assert.match(
        paymentReviewDialog,
        /adminApprovePayment\(\s*payment\.id,\s*visibleComment\.trim\(\),\s*internalComment\.trim\(\)/,
    );
    assert.match(
        paymentsClient,
        /adminApprovePayment\(\s*paymentIntentId: string,\s*visibleComment: string,\s*internalComment: string \| undefined/,
    );
    assert.match(
        paymentsClient,
        /action: "admin_approve_payment",\s*paymentIntentId,\s*visibleComment,\s*internalComment:/,
    );
});

test("los correos transaccionales no quedan silenciados por el dry-run de la cobranza automática", () => {
    assert.match(transactionalMigration, /transactional_notifications_enabled', true/);
    assert.match(auditedBillingEmail, /features\.transactional_notifications_enabled === true/);
    assert.match(auditedBillingEmail, /\["processing", "sent", "delivered"\]/);
    assert.doesNotMatch(auditedBillingEmail, /\["processing", "sent", "delivered", "suppressed"\]/);
});

test("la cobranza automática activa recordatorios, mora y suspensión sin habilitar cobro bancario", () => {
    for (const fragment of [
        "'notifications_enabled', true",
        "'transactional_notifications_enabled', true",
        "'suspension_v2_enabled', true",
        "'dry_run', false",
        "'inbound_proof_enabled', false",
        "'payphone_single_charge_enabled', false",
        "'payphone_tokenized_enabled', false",
    ]) {
        assert.match(activationMigration, new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }
    assert.match(activationMigration, /can_run_organization_automation/);
});

test("una solicitud de información se puede reabrir sin aprobar el pago", () => {
    assert.match(paymentsApi, /admin_reopen_payment_review/);
    assert.match(paymentsApi, /action: "payment\.review_reopened"/);
    assert.match(transactionalMigration, /admin_reopen_payment_review_state/);
    assert.match(transactionalMigration, /set status = 'pending_review', rejected_at = null/);
    assert.match(transactionalMigration, /set status = 'under_review'/);
    assert.match(paymentReviewDialog, /Reabrir revisión/);
    assert.match(paymentReviewDialog, /adminReopenPaymentReview/);
    assert.match(paymentsClient, /action: "admin_reopen_payment_review"/);
});

test("el administrador puede reintentar un correo de corrección previamente suprimido", () => {
    assert.match(paymentsApi, /admin_resend_payment_notification/);
    assert.match(paymentsApi, /action: "payment\.notification_resent"/);
    assert.match(paymentReviewDialog, /Reenviar correo/);
    assert.match(paymentsClient, /action: "admin_resend_payment_notification"/);
});

test("Facturas explica que el registro manual no cobra ni emite en el SRI", () => {
    assert.match(invoicesTab, /esta pantalla no realiza cargos bancarios ni emite/);
    assert.match(invoicesTab, /Registrar pago manual/);
});
