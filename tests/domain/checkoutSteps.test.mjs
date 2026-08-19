import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    CHECKOUT_STEP_ORDER,
    firstIncompleteCheckoutStep,
    isCheckoutStepComplete,
    missingCheckoutRequirements,
    nextCheckoutStep,
} = jiti("../../src/domain/billing/checkoutSteps.ts");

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

const completeState = () => ({
    planCode: "growth",
    onboardingFeeCode: "single",
    businessName: "Muebles Quito",
    taxIdValid: true,
    razonSocial: "Muebles Quito S.A.",
    telefono: "0999999999",
    direccion: "Av. Amazonas N12-34",
    adminEmail: "admin@mueblesquito.com",
    acceptedTerms: true,
    paymentMethod: "manual_bank",
    proofFileCount: 1,
});

test("a fully filled manual_bank checkout has no missing requirements", () => {
    assert.deepEqual(missingCheckoutRequirements(completeState()), []);
    assert.equal(firstIncompleteCheckoutStep(completeState()), null);
    for (const step of CHECKOUT_STEP_ORDER) {
        assert.equal(isCheckoutStepComplete(step, completeState()), true, step);
    }
});

test("payphone does not require a proof file", () => {
    const state = { ...completeState(), paymentMethod: "payphone", proofFileCount: 0 };
    assert.deepEqual(missingCheckoutRequirements(state), []);
});

test("terms are their own step, separate from payment", () => {
    const state = { ...completeState(), acceptedTerms: false };
    assert.deepEqual(missingCheckoutRequirements(state), [
        { step: "terms", label: "Aceptar los Términos y Condiciones" },
    ]);
    assert.equal(isCheckoutStepComplete("terms", state), false);
    assert.equal(isCheckoutStepComplete("payment", state), true);
    assert.equal(firstIncompleteCheckoutStep(state), "terms");
});

test("billing gaps are reported per field and block that step only", () => {
    const state = { ...completeState(), razonSocial: "   ", taxIdValid: false };
    const missing = missingCheckoutRequirements(state);
    assert.deepEqual(missing.map((item) => item.step), ["billing", "billing"]);
    assert.equal(isCheckoutStepComplete("plan", state), true);
    assert.equal(isCheckoutStepComplete("billing", state), false);
    assert.equal(firstIncompleteCheckoutStep(state), "billing");
});

test("admin email must look like an email", () => {
    for (const value of ["", "admin", "admin@", "@simplia.com", "admin@simplia", "a b@simplia.com", "a@b@c.com"]) {
        const state = { ...completeState(), adminEmail: value };
        assert.equal(isCheckoutStepComplete("billing", state), false, `expected invalid: "${value}"`);
    }
    assert.equal(isCheckoutStepComplete("billing", { ...completeState(), adminEmail: " admin@simplia.com " }), true);
});

test("more than 3 proofs is reported on the payment step", () => {
    const state = { ...completeState(), proofFileCount: 4 };
    assert.deepEqual(missingCheckoutRequirements(state), [
        { step: "payment", label: "Sube máximo 3 comprobantes" },
    ]);
});

test("nextCheckoutStep walks the accordion and stops at the last step", () => {
    assert.equal(nextCheckoutStep("plan"), "billing");
    assert.equal(nextCheckoutStep("billing"), "terms");
    assert.equal(nextCheckoutStep("terms"), "payment");
    assert.equal(nextCheckoutStep("payment"), null);
});
