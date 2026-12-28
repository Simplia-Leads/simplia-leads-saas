/**
 * Pantallas de la segunda cuota y del pago con tarjeta con sesión: textos y reglas puras, y que lo que /admin pide
 * en el step-up coincida exactamente con lo que el servidor exige (si no coincide, la acción falla en producción).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const notice = jiti("../../src/features/billing/model/memberPaymentNotice.ts");
const state = jiti("../../src/features/billing/model/oneTimeChargeState.ts");
const review = jiti("../../src/features/admin/model/cardPaymentReview.ts");
const second = jiti("../../src/features/admin/model/secondInstallment.ts");
const storage = jiti("../../src/features/payments-onboarding/model/payphoneCajitaStorage.ts");

test("un pago con tarjeta en revisión se explica como verificación, no como comprobante", () => {
    assert.equal(
        notice.memberPaymentNotice({ id: "1", status: "pending_review", provider: "payphone" }),
        "Recibimos tu pago con tarjeta. Lo estamos verificando y te avisamos por correo.",
    );
    assert.match(notice.memberPaymentNotice({ id: "1", status: "pending_review", provider: "manual_bank" }), /Comprobante en revisión/);
    assert.match(notice.memberPaymentNotice({ id: "1", status: "requires_information", provider: "manual_bank" }), /información adicional/);
    assert.equal(notice.memberPaymentNotice(null), null);
    assert.equal(notice.memberPaymentNotice({ id: "1", status: "awaiting_payment", provider: "payphone" }), null);
});

test("el mensaje al volver de la Cajita cubre cada resultado del servidor", () => {
    assert.equal(notice.memberCardReturnMessage("approved").kind, "success");
    assert.equal(notice.memberCardReturnMessage("verifying").text, notice.CARD_VERIFYING_MESSAGE);
    assert.equal(notice.memberCardReturnMessage("already_paid").kind, "info");
    assert.equal(notice.memberCardReturnMessage("canceled").kind, "error");
    assert.equal(notice.memberCardReturnMessage("undetermined").kind, "info");
});

test("estados del cobro: Pendiente, En revisión, Pagada, Vencida y Anulada", () => {
    assert.deepEqual(
        ["pending", "in_review", "paid", "overdue", "void"].map(state.chargeStateLabel),
        ["Pendiente", "En revisión", "Pagada", "Vencida", "Anulada"],
    );
    assert.equal(state.chargeStateTone("overdue"), "destructive");
    assert.equal(state.isChargePayable({ status: "pending" }), true);
    assert.equal(state.isChargePayable({ status: "paid" }), false);
    assert.equal(state.isChargePayable({ status: "void" }), false);
});

test("una tarjeta sin confirmar pide verificar en PayPhone y muestra el número de transacción", () => {
    const notes = review.cardPaymentReviewNotes({
        provider: "payphone",
        status: "pending_review",
        external_transaction_id: "98765",
        metadata: { verified_by: "browser" },
    });
    assert.equal(notes.unconfirmedCard, true);
    assert.equal(notes.transactionId, "98765");
    assert.ok(notes.warnings.includes("Verifica este pago en tu panel de PayPhone antes de aprobar."));
});

test("una tarjeta que el servidor confirmó no pide verificación; una transferencia nunca", () => {
    const confirmed = review.cardPaymentReviewNotes({ provider: "payphone", status: "pending_review", metadata: { verified_by: "server", transaction_id: "5" } });
    assert.equal(confirmed.unconfirmedCard, false);
    assert.equal(confirmed.transactionId, "5");
    assert.deepEqual(review.cardPaymentReviewNotes({ provider: "manual_bank", status: "pending_review", metadata: {} }).warnings, []);
});

test("avisos de monto distinto y de posible pago doble se ven al revisar", () => {
    const notes = review.cardPaymentReviewNotes({
        provider: "payphone",
        status: "pending_review",
        metadata: { verified_by: "none", amount_mismatch: true, confirmed_amount_cents: 1000, possible_double_payment: true },
    });
    assert.ok(notes.warnings.some((warning) => /no coincide/.test(warning) && /10\.00/.test(warning)));
    assert.ok(notes.warnings.some((warning) => /pago doble/i.test(warning)));
});

test("tras «Enviar a cobrar», un correo que falla no esconde que el cobro quedó creado", () => {
    assert.equal(second.secondInstallmentEmailNotice({ created: true, alreadyIssued: false, emailStatus: "sent", recipientEmail: "facturacion@ejemplo.test" }).ok, true);
    const failed = second.secondInstallmentEmailNotice({ created: true, alreadyIssued: false, emailStatus: "failed" });
    assert.equal(failed.ok, false);
    assert.match(failed.text, /Cobro creado/);
    assert.match(second.secondInstallmentEmailNotice({ created: true, alreadyIssued: false, emailStatus: "no_recipient" }).text, /no tiene correo/);
    assert.match(second.secondInstallmentEmailNotice({ created: false, alreadyIssued: true, emailStatus: null }).text, /ya estaba enviada/);
});

test("el retorno de la Cajita distingue un pago de miembro y vuelve a Facturación", () => {
    assert.equal(storage.isMemberCajitaEntry(storage.memberCajitaEntry("tok")), true);
    assert.equal(storage.isMemberCajitaEntry({ ppToken: "x", checkoutToken: "y" }), false);
    assert.equal(storage.isMemberCajitaEntry(null), false);
    assert.equal(storage.memberCajitaReturnPath("12", "ref-1"), "/ajustes/facturacion?id=12&clientTransactionId=ref-1");
});

test("lo que /admin firma en el step-up es exactamente lo que el servidor verifica", () => {
    const section = readFileSync(new URL("../../src/features/admin/ui/OnboardingSecondInstallmentSection.tsx", import.meta.url), "utf8");
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    for (const actionType of ["send_onboarding_second_installment", "void_one_time_charge"]) {
        assert.ok(section.includes(`actionType: "${actionType}"`), `la pantalla firma ${actionType}`);
        assert.ok(server.includes(`actionType: "${actionType}"`), `el servidor exige ${actionType}`);
    }
    assert.match(section, /resourceType: "organization"[\s\S]*payload: \{ organizationId: frozen\.organizationId \}/);
    assert.match(section, /resourceType: "one_time_charge"[\s\S]*payload: \{ reason: frozen\.reason \}/);
    assert.match(server, /resourceType: "organization",\s*resourceId: organizationId,\s*payload: \{ organizationId \}/);
    assert.match(server, /resourceType: "one_time_charge",\s*resourceId: chargeId,\s*payload: \{ reason \}/);
});

test("el navegador nunca manda el monto de lo que paga", () => {
    const client = readFileSync(new URL("../../src/features/payments-onboarding/infrastructure/PaymentsOnboardingClient.ts", import.meta.url), "utf8");
    const block = client.slice(client.indexOf("async prepareMemberPayphoneCajita"), client.indexOf("async adminPauseBillingDunning"));
    assert.ok(block.length > 100);
    assert.doesNotMatch(block, /amount|total|subtotal/i);
});
