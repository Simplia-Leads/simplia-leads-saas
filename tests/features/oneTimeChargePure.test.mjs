/**
 * Reglas puras de la segunda cuota del onboarding y de la confirmación del pago con tarjeta de un miembro.
 *
 *   - la cuota sale de la foto del checkout (nunca de lo que mande el navegador), con IVA solo si la opción lo lleva;
 *   - solo se aprueba solo lo que el servidor confirmó con PayPhone por el monto exacto; un monto distinto nunca se
 *     aprueba; sin respuesta del servidor y con el navegador diciendo «aprobado» queda «en verificación»;
 *   - repetir el retorno no cambia nada ni repite avisos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const installment = jiti("../../supabase/functions/_shared/onboarding-installment.ts");
const card = jiti("../../supabase/functions/_shared/member-card-confirmation.ts");

const snapshot = (overrides = {}) => ({ code: "two_payments", payments: 2, amount_usd: 150, plus_iva: true, label: "2 pagos", ...overrides });

test("la segunda cuota sale de la foto del checkout con IVA", () => {
    const quote = installment.resolveSecondInstallment({ checkoutStatus: "approved", onboardingFeeSnapshot: snapshot(), ivaRate: 0.15 });
    assert.equal(quote.applies, true);
    assert.deepEqual([quote.subtotalUsd, quote.taxUsd, quote.totalUsd, quote.installmentNumber], [150, 22.5, 172.5, 2]);
    const list = installment.resolveSecondInstallment({ checkoutStatus: "converted", onboardingFeeSnapshot: snapshot({ amount_usd: 450 }), ivaRate: 0.15 });
    assert.deepEqual([list.subtotalUsd, list.taxUsd, list.totalUsd], [450, 67.5, 517.5]);
});

test("sin IVA en la opción no se suma impuesto; sin tasa válida se usa 15 %", () => {
    const noTax = installment.resolveSecondInstallment({ checkoutStatus: "approved", onboardingFeeSnapshot: snapshot({ plus_iva: false }), ivaRate: 0.15 });
    assert.deepEqual([noTax.taxUsd, noTax.totalUsd], [0, 150]);
    const fallback = installment.resolveSecondInstallment({ checkoutStatus: "approved", onboardingFeeSnapshot: snapshot(), ivaRate: "no es un número" });
    assert.equal(fallback.totalUsd, 172.5);
});

test("no aplica sin pago inicial aprobado, con otra modalidad o con monto cero", () => {
    const reason = (input) => installment.resolveSecondInstallment(input).reason;
    assert.equal(reason({ checkoutStatus: "approved", onboardingFeeSnapshot: null }), "no_checkout");
    assert.equal(reason({ checkoutStatus: "awaiting_payment", onboardingFeeSnapshot: snapshot() }), "checkout_not_paid");
    assert.equal(reason({ checkoutStatus: "approved", onboardingFeeSnapshot: snapshot({ code: "single", payments: 1 }) }), "not_two_payments");
    assert.equal(reason({ checkoutStatus: "approved", onboardingFeeSnapshot: snapshot({ code: "installments_12", payments: 12 }) }), "not_two_payments");
    assert.equal(reason({ checkoutStatus: "approved", onboardingFeeSnapshot: snapshot({ amount_usd: 0 }) }), "no_amount");
    for (const value of ["no_checkout", "checkout_not_paid", "not_two_payments", "no_amount"]) {
        assert.ok(installment.secondInstallmentSkipMessage(value).length > 10);
    }
});

test("el estado visible distingue vencida sin guardarla", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const state = (status, due) => installment.oneTimeChargeDisplayState({ status, due_at: due }, now);
    assert.equal(state("pending", "2026-12-25T00:00:00Z"), "pending");
    assert.equal(state("pending", "2026-12-19T00:00:00Z"), "overdue");
    assert.equal(state("in_review", "2026-12-19T00:00:00Z"), "in_review");
    assert.equal(state("paid", "2026-12-19T00:00:00Z"), "paid");
    assert.equal(state("void", "2026-12-19T00:00:00Z"), "void");
});

test("un pago de miembro apunta a una mensualidad o a un cobro, nunca a los dos", () => {
    assert.deepEqual(installment.resolveMemberPaymentTarget({ chargeId: " c1 " }), { kind: "one_time_charge", id: "c1" });
    assert.deepEqual(installment.resolveMemberPaymentTarget({ billingPeriodId: "p1" }), { kind: "billing_period", id: "p1" });
    assert.throws(() => installment.resolveMemberPaymentTarget({ chargeId: "c1", billingPeriodId: "p1" }), /un solo cobro/);
    assert.throws(() => installment.resolveMemberPaymentTarget({}), /obligatorio/);
});

const decide = (overrides) =>
    card.decideMemberCardConfirmation({
        intentStatus: "awaiting_payment",
        expectedCents: 17250,
        server: { reachable: true, approved: true, amountCents: 17250 },
        client: "approved",
        ...overrides,
    });

test("el servidor aprueba por el monto exacto (con 1 centavo de tolerancia)", () => {
    assert.deepEqual(decide({}), { outcome: "approve" });
    assert.deepEqual(decide({ server: { reachable: true, approved: true, amountCents: 17251 } }), { outcome: "approve" });
    assert.deepEqual(decide({ client: "unknown" }), { outcome: "approve" }, "no depende de lo que diga el navegador");
});

test("un monto distinto nunca se aprueba y avisa una sola vez", () => {
    const first = decide({ server: { reachable: true, approved: true, amountCents: 100 } });
    assert.deepEqual(first, { outcome: "amount_mismatch", notify: true });
    const again = decide({ intentStatus: "pending_review", server: { reachable: true, approved: true, amountCents: 100 } });
    assert.deepEqual(again, { outcome: "amount_mismatch", notify: false });
    const flagged = decide({ intentStatus: "pending_review", knownAmountMismatch: true });
    assert.deepEqual(flagged, { outcome: "amount_mismatch", notify: false }, "marcado una vez, no se aprueba aunque ahora coincida");
});

test("si el servidor no pudo preguntar y el navegador dice aprobado queda en verificación", () => {
    const down = { reachable: false };
    assert.deepEqual(decide({ server: down }), { outcome: "verifying", notify: true, revive: false });
    assert.deepEqual(decide({ server: down, intentStatus: "pending_review" }), { outcome: "verifying", notify: false, revive: false }, "no repite avisos");
    assert.deepEqual(decide({ server: down, client: "declined" }), { outcome: "canceled", reason: "client_declined" });
    assert.deepEqual(decide({ server: down, client: "unknown" }), { outcome: "undetermined" });
});

test("si PayPhone dice que no se cobró se cancela y el negocio puede reintentar", () => {
    assert.deepEqual(decide({ server: { reachable: true, approved: false, amountCents: 0 } }), { outcome: "canceled", reason: "payphone_declined" });
    assert.deepEqual(decide({ server: { reachable: true, approved: false, amountCents: 0 }, intentStatus: "canceled" }), { outcome: "closed" });
});

test("repetir el retorno no cambia nada", () => {
    assert.deepEqual(decide({ intentStatus: "approved" }), { outcome: "already_approved" });
    assert.deepEqual(decide({ intentStatus: "approved", server: { reachable: false }, client: "declined" }), { outcome: "already_approved" });
    assert.deepEqual(decide({ intentStatus: "canceled", server: { reachable: false }, client: "declined" }), { outcome: "closed" });
});

test("un cobro que PayPhone sí capturó se aprueba aunque el intento haya expirado", () => {
    assert.deepEqual(decide({ intentStatus: "expired" }), { outcome: "approve" });
    assert.deepEqual(decide({ intentStatus: "canceled", server: { reachable: true, approved: true, amountCents: 1 } }), { outcome: "amount_mismatch", notify: true });
});

test("pagó en una ventana cuyo intento ya estaba cerrado: no se pierde el dinero, se avisa una vez", () => {
    const down = { reachable: false };
    for (const intentStatus of ["canceled", "expired", "rejected"]) {
        assert.deepEqual(decide({ intentStatus, server: down }), { outcome: "verifying", notify: true, revive: true }, intentStatus);
    }
    // Revivido queda en pending_review: el siguiente retorno ya no avisa.
    assert.deepEqual(decide({ intentStatus: "pending_review", server: down }), { outcome: "verifying", notify: false, revive: false });
    // Si PayPhone le dijo al navegador que no se cobró, no hay nada que rescatar.
    assert.deepEqual(decide({ intentStatus: "canceled", server: down, client: "declined" }), { outcome: "closed" });
    // Codex, PR #167: si nadie tuvo respuesta, PayPhone pudo cobrar igual. Antes quedaba «cerrado», sin evidencia, y el
    // navegador borraba el retorno; ahora queda indeterminado (evidencia, aviso a Simplia y reintento).
    for (const intentStatus of ["canceled", "expired", "rejected"]) {
        assert.deepEqual(decide({ intentStatus, server: down, client: "unknown" }), { outcome: "undetermined" }, intentStatus);
    }
});

test("si el cobro ya estaba pagado, la tarjeta cobrada no se aprueba dos veces: posible pago doble", () => {
    const paid = { targetAlreadyPaid: true };
    assert.deepEqual(decide({ ...paid }), { outcome: "possible_double_payment", notify: true }, "el servidor confirma aprobado");
    assert.deepEqual(decide({ ...paid, intentStatus: "pending_review" }), { outcome: "possible_double_payment", notify: true });
    assert.deepEqual(decide({ ...paid, knownDoublePayment: true }), { outcome: "possible_double_payment", notify: false }, "una sola vez");
    assert.deepEqual(decide({ ...paid, intentStatus: "canceled", server: { reachable: false } }), { outcome: "possible_double_payment", notify: true });
    assert.deepEqual(decide({ ...paid, server: { reachable: false }, client: "declined" }), { outcome: "canceled", reason: "client_declined" }, "sin indicios de cobro no hay alarma");
    assert.deepEqual(decide({ ...paid, server: { reachable: true, approved: false, amountCents: 0 } }), { outcome: "canceled", reason: "payphone_declined" });
    assert.deepEqual(decide({ ...paid, intentStatus: "approved" }), { outcome: "already_approved" });
});

test("una cuota anulada nunca aprueba la tarjeta: si se cobró igual, se avisa una vez para devolverla (Codex, PR #167)", () => {
    const voided = { targetVoided: true, intentStatus: "canceled" };
    assert.deepEqual(decide({ ...voided }), { outcome: "voided_target", notify: true }, "el servidor confirma el cobro");
    assert.deepEqual(decide({ ...voided, knownVoidedCapture: true }), { outcome: "voided_target", notify: false }, "una sola vez");
    assert.deepEqual(decide({ ...voided, server: { reachable: true, approved: true, amountCents: 100 } }), { outcome: "voided_target", notify: true }, "aunque el monto no coincida");
    assert.deepEqual(decide({ ...voided, knownAmountMismatch: true }), { outcome: "voided_target", notify: true });
    assert.deepEqual(decide({ ...voided, server: { reachable: false } }), { outcome: "voided_target", notify: true }, "solo el navegador dice aprobado");
    assert.deepEqual(decide({ ...voided, server: { reachable: false }, client: "unknown" }), { outcome: "undetermined" }, "nadie sabe: evidencia y reintento");
    assert.deepEqual(decide({ ...voided, server: { reachable: true, approved: false, amountCents: 0 } }), { outcome: "closed" }, "PayPhone no cobró");
    assert.deepEqual(decide({ ...voided, server: { reachable: false }, client: "declined" }), { outcome: "closed" });
    assert.deepEqual(
        decide({ targetVoided: true, server: { reachable: true, approved: false, amountCents: 0 } }),
        { outcome: "canceled", reason: "payphone_declined" },
    );
    assert.deepEqual(decide({ ...voided, intentStatus: "approved" }), { outcome: "already_approved" });
    assert.deepEqual(decide({ intentStatus: "canceled" }), { outcome: "approve" }, "sin anular, lo de siempre");
});

test("lo que reporta el navegador se interpreta con el código de PayPhone", () => {
    assert.equal(card.clientCardReportFrom({ statusCode: 3 }), "approved");
    assert.equal(card.clientCardReportFrom({ transactionStatus: "Approved" }), "approved");
    assert.equal(card.clientCardReportFrom({ statusCode: "2" }), "declined");
    assert.equal(card.clientCardReportFrom({ transactionStatus: "Canceled" }), "declined");
    assert.equal(card.clientCardReportFrom({}), "unknown");
});

test("una transacción aprobada de otro pago no puede pagar este", () => {
    const ok = { statusCode: 3, transactionStatus: "Approved", amount: 17250, clientTransactionId: "SL-ESTE" };
    assert.deepEqual(card.serverCardCheckFrom(ok, "SL-ESTE"), { reachable: true, approved: true, amountCents: 17250 });
    const otro = card.serverCardCheckFrom({ ...ok, clientTransactionId: "SL-VIEJO" }, "SL-ESTE");
    assert.equal(otro.approved, false, "la referencia confirmada es de otro intento");
    assert.deepEqual(decide({ server: otro }), { outcome: "canceled", reason: "payphone_declined" });
    // PayPhone puede no devolver la referencia: entonces decide el estado y el monto, como en el checkout.
    assert.equal(card.serverCardCheckFrom({ statusCode: 3, amount: 100 }, "SL-ESTE").approved, true);
});

test("pasar de tarjeta a transferencia: una ventana de tarjeta sin cobrar se reemplaza; una en verificación bloquea", () => {
    assert.equal(card.transferStartPlan(null), "create");
    assert.equal(card.transferStartPlan({ provider: "manual_bank", status: "awaiting_payment" }), "reuse_transfer");
    assert.equal(card.transferStartPlan({ provider: "manual_bank", status: "rejected" }), "reuse_transfer");
    // Codex, PR #167: el negocio cerró la Cajita sin pagar y eligió transferencia; antes se reusaba el intento de
    // tarjeta y el comprobante se rechazaba («Este pago es con tarjeta; no admite comprobantes»).
    for (const status of ["created", "awaiting_payment", "requires_information", "rejected"]) {
        assert.equal(card.transferStartPlan({ provider: "payphone", status }), "replace_card", status);
    }
    for (const status of ["proof_uploaded", "pending_review"]) {
        assert.equal(card.transferStartPlan({ provider: "payphone", status }), "card_in_review", status);
    }
});

test("cada estado abierto de un pago tiene su regla al pagar con tarjeta: se reemplaza o bloquea (Codex, PR #167)", () => {
    // Abiertos son los del índice único que deja un solo pago abierto por período.
    const migration = readFileSync(new URL("../../supabase/migrations/20260725160000_recurring_dunning_v2.sql", import.meta.url), "utf8");
    const index = migration.match(/payment_intents_one_open_recurring_uidx[\s\S]*?status in \(([\s\S]*?)\);/);
    assert.ok(index, "índice de un pago abierto por período");
    const open = [...index[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]).sort();
    const replace = [...card.UNPAID_CARD_INTENT_STATUSES];
    const block = [...card.CARD_START_BLOCKING_STATUSES];
    assert.deepEqual([...replace, ...block].sort(), open, "cada estado abierto se reemplaza o bloquea");
    assert.equal(replace.filter((status) => block.includes(status)).length, 0, "ninguno está en las dos listas");
});

test("una tarjeta cobrada que choca con otro pago abierto: lo sin pagar se reemplaza, un comprobante en revisión no", () => {
    // Codex, PR #167: el negocio abrió la tarjeta A, empezó otro pago B y al final A sí se cobró. Antes A quedaba
    // cancelada, sin pausa de la cobranza, y Simplia no tenía cómo aprobarla.
    assert.deepEqual(card.cardReviewConflictPlan([]), { replace: [], blocking: null });
    assert.deepEqual(
        card.cardReviewConflictPlan([
            { id: "otra-ventana", status: "awaiting_payment" },
            { id: "transferencia-sin-comprobante", status: "created" },
            { id: "rechazado", status: "rejected" },
            { id: "pidieron-info", status: "requires_information" },
        ]),
        { replace: ["otra-ventana", "transferencia-sin-comprobante", "rechazado", "pidieron-info"], blocking: null },
    );
    for (const status of ["proof_uploaded", "pending_review"]) {
        const plan = card.cardReviewConflictPlan([{ id: "sin-pagar", status: "awaiting_payment" }, { id: "comprobante", status }]);
        assert.deepEqual(plan.replace, ["sin-pagar"], status);
        assert.deepEqual(plan.blocking, { id: "comprobante", status }, status);
    }
});

test("el emisor de una factura es el congelado al crearla, en camelCase o snake_case", () => {
    const seller = jiti("../../supabase/functions/_shared/invoice-seller.ts");
    const today = { legalName: "Emisor de Hoy", taxId: "1111111111001", taxIdCountry: "EC", address: "Dirección de hoy", email: "hoy@example.test", phone: null };
    // Pago inicial y segunda cuota: camelCase.
    assert.deepEqual(
        seller.sellerFromSnapshot({ legalName: "Emisor de Entonces", taxId: "0999999999001", taxIdCountry: "EC", address: null, email: null, phone: null }, today),
        { legalName: "Emisor de Entonces", taxId: "0999999999001", taxIdCountry: "EC", address: "Dirección de hoy", email: "hoy@example.test", phone: null },
    );
    // Mensualidades: la fila de billing_settings copiada tal cual (snake_case). Antes se ignoraba y salía el de hoy.
    assert.deepEqual(
        seller.sellerFromSnapshot({ legal_name: "Emisor de Entonces", tax_id: "0999999999001", tax_id_country: "EC", address: "Dirección de entonces" }, today),
        { legalName: "Emisor de Entonces", taxId: "0999999999001", taxIdCountry: "EC", address: "Dirección de entonces", email: "hoy@example.test", phone: null },
    );
    assert.deepEqual(seller.sellerFromSnapshot({}, today), today, "sin congelado, el de hoy");
    assert.deepEqual(seller.sellerFromSnapshot(null, today), today);
});
