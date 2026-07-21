import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { payphoneAmounts, toCents, amountsAreConsistent } = jiti("../../src/domain/billing/payphoneAmounts.ts");
const { isPayphoneApproved } = jiti("../../src/domain/billing/payphoneResult.ts");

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

// ---- toCents / payphoneAmounts (montos en centavos) ----

test("toCents convierte USD a centavos enteros", () => {
    assert.equal(toCents(149), 14900);
    assert.equal(toCents(1069), 106900);
    assert.equal(toCents(1469), 146900);
    assert.equal(toCents(0), 0);
});

test("toCents redondea y acepta strings numéricos", () => {
    assert.equal(toCents("1069"), 106900);
    assert.equal(toCents(10.999), 1100); // Math.round(1099.9)
    assert.equal(toCents(1069.5), 106950);
});

test("toCents cae a 0 con entradas inválidas", () => {
    assert.equal(toCents(undefined), 0);
    assert.equal(toCents(null), 0);
    assert.equal(toCents("abc"), 0);
    assert.equal(toCents(NaN), 0);
});

test("payphoneAmounts manda el total como 'sin impuesto' (el desglose fiscal vive en tax_documents)", () => {
    const a = payphoneAmounts(1469);
    assert.deepEqual(a, { amount: 146900, amountWithoutTax: 146900, amountWithTax: 0, tax: 0 });
});

test("payphoneAmounts SIEMPRE cumple el invariante amount = withoutTax + withTax + tax (lo exige PayPhone)", () => {
    for (const total of [149, 549, 1069, 1469, 5969.2, 0, 999.99]) {
        assert.ok(amountsAreConsistent(payphoneAmounts(total)), `falla para ${total}`);
    }
});

// ---- isPayphoneApproved (criterio de aprobación) ----

test("isPayphoneApproved: StatusCode 3 aprueba", () => {
    assert.equal(isPayphoneApproved(3, "Approved"), true);
    assert.equal(isPayphoneApproved(3, ""), true);
    assert.equal(isPayphoneApproved("3", undefined), true); // string numérico
});

test("isPayphoneApproved: TransactionStatus 'approved' aprueba (case-insensitive), aunque StatusCode no sea 3", () => {
    assert.equal(isPayphoneApproved(2, "Approved"), true);
    assert.equal(isPayphoneApproved(0, "approved"), true);
    assert.equal(isPayphoneApproved(0, "  APPROVED  "), true);
});

test("isPayphoneApproved: rechaza cancelado / vacío / inválido", () => {
    assert.equal(isPayphoneApproved(2, "Canceled"), false);
    assert.equal(isPayphoneApproved(0, ""), false);
    assert.equal(isPayphoneApproved(undefined, undefined), false);
    assert.equal(isPayphoneApproved("nope", "rejected"), false);
});

test("payphoneAmounts con montos decimales redondea a centavos y mantiene el invariante", () => {
    assert.deepEqual(payphoneAmounts(5969.2), { amount: 596920, amountWithoutTax: 596920, amountWithTax: 0, tax: 0 });
    assert.deepEqual(payphoneAmounts(0.1), { amount: 10, amountWithoutTax: 10, amountWithTax: 0, tax: 0 });
    assert.ok(amountsAreConsistent(payphoneAmounts(5969.2)));
});

test("amountsAreConsistent detecta un desglose incoherente (defensa del invariante)", () => {
    assert.equal(amountsAreConsistent({ amount: 100, amountWithoutTax: 90, amountWithTax: 0, tax: 0 }), false);
    assert.equal(amountsAreConsistent({ amount: 100, amountWithoutTax: 80, amountWithTax: 15, tax: 5 }), true);
});
