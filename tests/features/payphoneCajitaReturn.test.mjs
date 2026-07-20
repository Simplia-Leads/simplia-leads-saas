import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { resolveStoredCajita } = jiti("../../src/features/payments-onboarding/model/payphoneCajitaStorage.ts");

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

// resolveStoredCajita decide qué token de PayPhone + token de checkout usar al volver de la Cajita.
// La entrada por clientTransactionId (pp_cajita_tx_*) tiene prioridad porque PayPhone SIEMPRE la
// devuelve, incluso cuando redirige a su "Url de respuesta" estática sin el token de checkout.

test("usa la entrada por clientTransactionId cuando existe (trae ppToken + checkoutToken)", () => {
    const r = resolveStoredCajita({ ppToken: "PP1", checkoutToken: "CHK1" }, null, "path-token");
    assert.deepEqual(r, { ppToken: "PP1", checkoutToken: "CHK1" });
});

test("la entrada por clientTransactionId gana sobre la entrada por token de checkout (precedencia)", () => {
    const r = resolveStoredCajita({ ppToken: "PP_TX", checkoutToken: "CHK_TX" }, { token: "PP_TOKENKEY" }, "path-token");
    assert.deepEqual(r, { ppToken: "PP_TX", checkoutToken: "CHK_TX" });
});

test("si la entrada tx no trae checkoutToken, cae al token de la ruta", () => {
    const r = resolveStoredCajita({ ppToken: "PP1" }, null, "path-token");
    assert.deepEqual(r, { ppToken: "PP1", checkoutToken: "path-token" });
});

test("fallback: sin entrada tx, usa la entrada por token de checkout + el token de la ruta", () => {
    const r = resolveStoredCajita(null, { token: "PP_TOKENKEY" }, "path-token");
    assert.deepEqual(r, { ppToken: "PP_TOKENKEY", checkoutToken: "path-token" });
});

test("sin ninguna entrada: ppToken vacío y checkoutToken = token de la ruta", () => {
    const r = resolveStoredCajita(null, null, "path-token");
    assert.deepEqual(r, { ppToken: "", checkoutToken: "path-token" });
});

test("sin ninguna entrada y sin token de ruta: todo vacío (el confirm caerá al webhook)", () => {
    const r = resolveStoredCajita(null, null, "");
    assert.deepEqual(r, { ppToken: "", checkoutToken: "" });
});
