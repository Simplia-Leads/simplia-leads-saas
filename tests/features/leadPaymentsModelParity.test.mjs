/**
 * Paridad entre src/domain/payments/leadPayments.ts (consumido por la app) y
 * supabase/functions/_shared/lead-payments-model.ts (consumido por la función
 * de borde de Cobros, Fase 3). Las dos implementaciones deben producir
 * EXACTAMENTE el mismo resultado a partir de la misma entrada — si divergen,
 * la app y el bot podrían disentir sobre en qué estado está un cobro real.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/payments/leadPayments.ts");
const backend = jiti("../../supabase/functions/_shared/lead-payments-model.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const ALL_STATUSES = [
    "draft", "awaiting_method", "awaiting_payment", "proof_submitted",
    "under_review", "paid", "partially_paid", "rejected", "expired",
    "canceled", "refunded",
];

test("canTransitionLeadPayment: misma respuesta en las dos implementaciones para cada par de estados", () => {
    for (const from of ALL_STATUSES) {
        for (const to of ALL_STATUSES) {
            assert.equal(
                frontend.canTransitionLeadPayment(from, to),
                backend.canTransitionLeadPayment(from, to),
                `divergencia en ${from} -> ${to}`,
            );
        }
    }
});

test("canTransitionLeadPayment: la máquina de estados nunca permite volver a 'paid' salvo por reembolso", () => {
    for (const status of ALL_STATUSES) {
        if (status === "paid") continue;
        const expected = status === "under_review" || status === "awaiting_payment" || status === "partially_paid";
        assert.equal(frontend.canTransitionLeadPayment(status, "paid"), expected);
        assert.equal(backend.canTransitionLeadPayment(status, "paid"), expected);
    }
});

test("computeExpectedAmountCents: modo fijo, porcentaje y catálogo coinciden", () => {
    const cases = [
        { amountMode: "fixed", fixedAmountCents: 5000, percentageBps: null, catalogPriceUnits: null },
        { amountMode: "fixed", fixedAmountCents: null, percentageBps: null, catalogPriceUnits: null },
        { amountMode: "percentage", fixedAmountCents: null, percentageBps: 3000, catalogPriceUnits: null },
        { amountMode: "catalog_price", fixedAmountCents: null, percentageBps: null, catalogPriceUnits: 45.5 },
        { amountMode: "catalog_price", fixedAmountCents: null, percentageBps: null, catalogPriceUnits: null },
    ];
    const fullPrices = [null, 0, 10000, 20000];
    for (const settings of cases) {
        for (const fullPrice of fullPrices) {
            assert.equal(
                frontend.computeExpectedAmountCents(settings, fullPrice),
                backend.computeExpectedAmountCents(settings, fullPrice),
                `divergencia con ${JSON.stringify(settings)} / fullPrice=${fullPrice}`,
            );
        }
    }
});

test("computeExpectedAmountCents: 30% de $200.00 (20000 centavos) es $60.00 (6000 centavos)", () => {
    const settings = { amountMode: "percentage", fixedAmountCents: null, percentageBps: 3000, catalogPriceUnits: null };
    assert.equal(frontend.computeExpectedAmountCents(settings, 20000), 6000);
    assert.equal(backend.computeExpectedAmountCents(settings, 20000), 6000);
});

test("classifyProofCheck: nunca existe un veredicto de auto-aprobación (RN-02)", () => {
    const possibleValues = [true, false, null];
    for (const amountMatches of possibleValues) {
        for (const accountIsOurs of possibleValues) {
            for (const documentNumberUnused of possibleValues) {
                for (const currencyMatches of possibleValues) {
                    const checks = { amountMatches, accountIsOurs, documentNumberUnused, currencyMatches };
                    const frontVerdict = frontend.classifyProofCheck(checks);
                    const backVerdict = backend.classifyProofCheck(checks);
                    assert.equal(frontVerdict, backVerdict, `divergencia con ${JSON.stringify(checks)}`);
                    assert.notEqual(frontVerdict, "auto_approve");
                }
            }
        }
    }
});

test("classifyProofCheck: cuenta ajena siempre auto-rechaza, incluso si el monto coincide", () => {
    const checks = { amountMatches: true, accountIsOurs: false, documentNumberUnused: true, currencyMatches: true };
    assert.equal(frontend.classifyProofCheck(checks), "auto_reject_wrong_account");
    assert.equal(backend.classifyProofCheck(checks), "auto_reject_wrong_account");
});

test("classifyProofCheck: monto parcial (ambiguo) siempre va a revisión humana, nunca se auto-rechaza", () => {
    const checks = { amountMatches: false, accountIsOurs: true, documentNumberUnused: true, currencyMatches: true };
    assert.equal(frontend.classifyProofCheck(checks), "needs_human_review");
    assert.equal(backend.classifyProofCheck(checks), "needs_human_review");
});

test("isPaymentWindowExpired: coincide en el borde exacto de la ventana", () => {
    const createdAt = new Date("2026-09-09T00:00:00Z");
    const exactlyAtEdge = new Date("2026-09-10T00:00:00Z"); // +24h
    const beforeEdge = new Date("2026-09-09T23:59:59Z");
    assert.equal(frontend.isPaymentWindowExpired(createdAt, 24, exactlyAtEdge), true);
    assert.equal(backend.isPaymentWindowExpired(createdAt, 24, exactlyAtEdge), true);
    assert.equal(frontend.isPaymentWindowExpired(createdAt, 24, beforeEdge), false);
    assert.equal(backend.isPaymentWindowExpired(createdAt, 24, beforeEdge), false);
});

test("nextDueReminderStepIndex: 1h y 6h desde la creación, coincide en ambos lados", () => {
    const createdAt = new Date("2026-09-09T00:00:00Z");
    const offsets = [60, 360];
    const scenarios = [
        { now: new Date("2026-09-09T00:30:00Z"), remindersSent: 0, expected: null },
        { now: new Date("2026-09-09T01:00:00Z"), remindersSent: 0, expected: 1 },
        { now: new Date("2026-09-09T02:00:00Z"), remindersSent: 1, expected: null },
        { now: new Date("2026-09-09T06:00:00Z"), remindersSent: 1, expected: 2 },
        { now: new Date("2026-09-09T07:00:00Z"), remindersSent: 2, expected: null },
    ];
    for (const s of scenarios) {
        assert.equal(frontend.nextDueReminderStepIndex(createdAt, s.remindersSent, offsets, s.now), s.expected);
        assert.equal(backend.nextDueReminderStepIndex(createdAt, s.remindersSent, offsets, s.now), s.expected);
    }
});

test("generateShortReference: <=15 caracteres incluso en el borde de bigint, con prefijo P, y determinística", () => {
    const cases = [1, 42, 1_000_000, Number.MAX_SAFE_INTEGER, 9_223_372_036_854_775_807n];
    for (const seq of cases) {
        const frontRef = frontend.generateShortReference(seq);
        const backRef = backend.generateShortReference(seq);
        assert.equal(frontRef, backRef, `divergencia con seq=${seq}`);
        assert.ok(frontRef.length <= 15, `referencia demasiado larga: ${frontRef} (seq=${seq})`);
        assert.ok(frontRef.startsWith("P"));
        assert.equal(frontend.generateShortReference(seq), frontRef, "debe ser determinística");
    }
});

test("generateShortReference: dos valores de secuencia distintos nunca colisionan (a diferencia de un recorte de UUID)", () => {
    const refs = new Set();
    for (let seq = 1; seq <= 5000; seq++) {
        refs.add(frontend.generateShortReference(seq));
    }
    assert.equal(refs.size, 5000, "una secuencia monótona nunca debe repetir su codificación base36");
});

test("isLeadPaymentEligibleForSettings: no-retroactividad — un cobro anterior a enabled_at queda excluido", () => {
    const enabledAt = new Date("2026-09-09T12:00:00Z");
    const before = new Date("2026-09-09T11:59:59Z");
    const after = new Date("2026-09-09T12:00:01Z");
    assert.equal(frontend.isLeadPaymentEligibleForSettings(before, enabledAt), false);
    assert.equal(backend.isLeadPaymentEligibleForSettings(before, enabledAt), false);
    assert.equal(frontend.isLeadPaymentEligibleForSettings(after, enabledAt), true);
    assert.equal(backend.isLeadPaymentEligibleForSettings(after, enabledAt), true);
    assert.equal(frontend.isLeadPaymentEligibleForSettings(before, null), true, "sin enabled_at, todo es elegible");
    assert.equal(backend.isLeadPaymentEligibleForSettings(before, null), true);
});
