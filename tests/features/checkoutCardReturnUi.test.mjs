/**
 * Primer pago con tarjeta (checkout), lado del navegador. docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5.
 *
 * Qué protege:
 *   - C1: lo que respondió PayPhone se guarda ANTES de avisar al servidor y la entrada se borra solo cuando el servidor
 *     respondió (antes se borraba antes de avisar: si el aviso fallaba, el cobro quedaba sin registro). Volver a la
 *     página del pago reintenta solo, y la página dice «no vuelvas a pagar».
 *   - C3: «undetermined» conserva el retorno para reintentar.
 *   - C6: una tarjeta rechazada lo dice (antes: «Registramos tu intento de pago»).
 *   - La página del pago explica una tarjeta en verificación o rechazada sin hablar de comprobante.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const storage = jiti("../../src/features/payments-onboarding/model/payphoneCajitaStorage.ts");
const notices = jiti("../../src/features/payments-onboarding/model/checkoutCardReturn.ts");
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

const answered = (id, statusCode, transactionStatus) => ({ id, statusCode, transactionStatus, authorizationCode: "A1" });

test("la entrada del checkout guarda la respuesta de PayPhone y solo reusa una definitiva de la misma transacción", () => {
    const entry = storage.checkoutCajitaEntry("PP", "CHK");
    assert.deepEqual(entry, { ppToken: "PP", checkoutToken: "CHK" });
    assert.equal(storage.isCheckoutCajitaEntry(entry), true);
    assert.equal(storage.isCheckoutCajitaEntry(storage.memberCajitaEntry("PP")), false, "una entrada de miembro no es del checkout");

    assert.deepEqual(storage.reusableCheckoutCardReport({ ...entry, report: answered("9", 3, "Approved") }, "9"), answered("9", 3, "Approved"));
    assert.equal(storage.reusableCheckoutCardReport({ ...entry, report: answered("9", 3, "Approved") }, "10"), null, "otra transacción");
    // Sin respuesta definitiva (el navegador no logró preguntar), el reintento vuelve a preguntarle a PayPhone.
    assert.equal(storage.reusableCheckoutCardReport({ ...entry, report: storage.unansweredCardReport("9") }, "9"), null);
    assert.equal(storage.reusableCheckoutCardReport({ ppToken: "PP", kind: "member", report: answered("9", 3, "Approved") }, "9"), null);
});

test("C1: los retornos pendientes de un checkout se encuentran al volver a su página", () => {
    const entries = [
        [storage.cajitaTxStorageKey("REF-1"), { ...storage.checkoutCajitaEntry("PP", "CHK"), report: answered("9", 0, "") }],
        [storage.cajitaTxStorageKey("REF-2"), { ...storage.checkoutCajitaEntry("PP", "OTRO"), report: answered("10", 3, "Approved") }],
        [storage.cajitaTxStorageKey("REF-3"), storage.checkoutCajitaEntry("PP", "CHK")],
        [storage.cajitaTxStorageKey("REF-4"), { ppToken: "PP", kind: "member", report: answered("11", 3, "Approved") }],
        ["otra-clave", { checkoutToken: "CHK", report: answered("12", 3, "Approved") }],
    ];
    assert.deepEqual(storage.pendingCheckoutCardReports(entries, "CHK"), [{ id: "9", clientTransactionId: "REF-1" }]);
    assert.deepEqual(storage.pendingCheckoutCardReports(entries, ""), []);
    assert.equal(storage.keepsCardReturnForRetry("undetermined"), true);
    assert.equal(storage.keepsCardReturnForRetry("verifying"), false);
});

test("C1: el retorno guarda la respuesta antes de avisar al servidor y la borra solo después de su respuesta", () => {
    const source = read("src/features/payments-onboarding/infrastructure/payphoneCajitaReturn.ts");
    const start = source.indexOf("export const runPayphoneCajitaConfirm");
    const block = source.slice(start, source.indexOf("export const pendingCheckoutCajitaReports"));
    assert.ok(start >= 0 && block.length > 0);
    const saved = block.indexOf("writeTxEntry(clientTransactionId, { ...base, report });");
    const notified = block.indexOf("paymentsOnboardingClient.confirmPayphoneCajita(");
    const cleared = block.indexOf("clearStored(");
    assert.ok(saved > 0 && notified > saved, "la respuesta de PayPhone se guarda antes de avisar");
    assert.ok(cleared > notified, "la entrada se borra solo después de que el servidor respondió");
    assert.match(block, /if \(!keepsCardReturnForRetry\(paymentStatus\)\) clearStored\(/, "«undetermined» conserva el retorno (C3)");
    assert.match(block, /unansweredCardReport\(id\)[\s\S]*confirmFromBrowser\(/, "el número de transacción se guarda antes de preguntarle a PayPhone");
});

test("C6 y los demás resultados: lo que ve quien pagó con tarjeta", () => {
    const declined = notices.checkoutCardReturnNotice("canceled");
    assert.equal(declined.title, "Tu tarjeta fue rechazada o el pago no se completó");
    assert.equal(declined.description, "Puedes intentarlo de nuevo o pagar por transferencia.");
    assert.equal(declined.payAgain, true);

    assert.match(notices.checkoutCardReturnNotice("verifying").description, /No vuelvas a pagar/);
    const undetermined = notices.checkoutCardReturnNotice("undetermined");
    assert.equal(undetermined.retry, true);
    assert.match(undetermined.description, /No vuelvas a pagar/);
    assert.match(notices.checkoutCardReturnNotice("already_paid").description, /Simplia te lo devuelve/);
    assert.equal(notices.checkoutCardReturnNotice("approved").tone, "success");

    assert.equal(notices.CHECKOUT_CARD_REGISTER_FAILED.retry, true);
    assert.match(notices.CHECKOUT_CARD_REGISTER_FAILED.description, /no vuelvas a pagar/);
});

test("la página del pago explica una tarjeta en verificación o rechazada sin hablar de comprobante", () => {
    const verifying = notices.checkoutCardStatusCopy({ status: "pending_review", provider: "payphone" });
    assert.match(verifying.title, /verificando tu pago con tarjeta/);
    assert.doesNotMatch(verifying.description, /comprobante/);
    assert.match(notices.checkoutCardStatusCopy({ status: "pending_review", provider: "payphone", checkoutKind: "trial_conversion" }).description, /protegida/);
    assert.match(notices.checkoutCardStatusCopy({ status: "rejected", provider: "payphone" }).title, /No pudimos aprobar tu pago con tarjeta/);
    assert.equal(notices.checkoutCardStatusCopy({ status: "pending_review", provider: "manual_bank" }), null, "una transferencia no cambia");
    assert.equal(notices.checkoutPayAgainPath("trial_conversion"), "/ajustes/elegir-plan");
    assert.equal(notices.checkoutPayAgainPath(undefined), "/checkout");
});

test("la página de estado muestra el resultado, reintenta los retornos pendientes y ofrece reintentar", () => {
    const page = read("src/pages/CheckoutStatusPage.tsx");
    assert.doesNotMatch(page, /Registramos tu intento de pago/, "C6");
    assert.match(page, /checkoutCardReturnNotice\(result\.paymentStatus\)/);
    assert.match(page, /onError: \(\) => setCardNotice\(CHECKOUT_CARD_REGISTER_FAILED\)/);
    assert.match(page, /pendingCheckoutCajitaReports\(token\)/, "al volver a la página reintenta solo (C1)");
    assert.match(page, /Reintentar el registro del pago/);
    assert.match(page, /checkoutCardStatusCopy\(/);
});

test("sin el token en la dirección, el retorno vuelve a la página del pago o se registra igual", () => {
    const lookup = read("src/pages/CheckoutLookupPage.tsx");
    assert.match(lookup, /storedCheckoutToken\(/);
    assert.match(lookup, /navigate\(`\/checkout\/status\/\$\{knownToken\}\?\$\{params\.toString\(\)\}`/);
    assert.match(lookup, /setReturnNotice\(CHECKOUT_CARD_REGISTER_FAILED\)/);
    // El checkout guarda la entrada con el mismo ayudante que la lee, no con claves escritas a mano.
    const checkout = read("src/pages/CheckoutPage.tsx");
    assert.match(checkout, /checkoutCajitaEntry\(/);
    assert.doesNotMatch(checkout, /`pp_cajita_tx_/);
});
