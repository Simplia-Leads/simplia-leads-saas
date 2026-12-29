/**
 * Primer pago con tarjeta (checkout): la misma protección que la tarjeta con sesión.
 * docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5 (C2 a C5) y §3.
 *
 * Qué protege:
 *   - C2: lo que dice el navegador nunca aprueba un pago; si el servidor no pudo comprobarlo con PayPhone, queda «en
 *     verificación» y Simplia recibe un aviso (antes se aprobaba con `payphone_cajita_client`).
 *   - C3: si nadie supo qué pasó, se guarda la evidencia, se avisa una vez y el navegador reintenta (antes se cancelaba).
 *   - C4: un monto distinto queda en verificación con aviso (antes se cancelaba sin decir nada).
 *   - C5: un checkout ya pagado no se aprueba dos veces; las escrituras exigen el estado que se leyó; un «no aprobado»
 *     tardío de PayPhone avisa sin tocar la aprobación; tarjeta y transferencia no conviven en revisión.
 *   - La reconciliación con PayPhone (aviso automático y /admin) usa la misma regla.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const rule = jiti("../../supabase/functions/_shared/checkout-card-confirmation.ts");
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
// La función vive en index.ts y lo de las tarjetas en checkout-card.ts (para que index.ts no crezca).
const server = `${read("supabase/functions/payments-onboarding-api/index.ts")}\n${read("supabase/functions/payments-onboarding-api/checkout-card.ts")}`;

/** El cuerpo de una declaración de nivel superior (`[export] const name = ...` hasta su `};` en la columna 0). */
const section = (name) => {
    const start = server.search(new RegExp(`\\n(?:export )?const ${name}\\b[^=]*= `));
    assert.ok(start >= 0, `falta ${name}`);
    const end = server.indexOf("\n};\n", start);
    assert.ok(end > start, `no encontré el final de ${name}`);
    return server.slice(start, end + 3);
};

const base = {
    intentStatus: "awaiting_payment",
    expectedCents: 9200,
    server: { reachable: true, approved: true, amountCents: 9200 },
    client: "approved",
    checkoutStatus: "awaiting_payment",
    otherPaymentApproved: false,
};
const decide = (patch) => rule.decideCheckoutCardConfirmation({ ...base, ...patch });

test("C2: si el servidor no pudo comprobarlo, lo que dice el navegador no aprueba: queda en verificación con aviso", () => {
    assert.deepEqual(decide({ server: { reachable: false } }), { outcome: "verifying", notify: true, revive: false });
    // Un reintento del mismo retorno no repite el aviso.
    assert.deepEqual(decide({ server: { reachable: false }, intentStatus: "pending_review" }), { outcome: "verifying", notify: false, revive: false });
});

test("C3: si ni el navegador ni el servidor supieron qué pasó, queda indeterminado (evidencia y reintento)", () => {
    assert.deepEqual(decide({ server: { reachable: false }, client: "unknown" }), { outcome: "undetermined" });
});

test("C4: un monto distinto nunca se aprueba: queda en verificación con aviso", () => {
    assert.deepEqual(decide({ server: { reachable: true, approved: true, amountCents: 100 } }), { outcome: "amount_mismatch", notify: true });
    assert.deepEqual(decide({ knownAmountMismatch: true }), { outcome: "amount_mismatch", notify: false });
});

test("C5: un checkout que ya tiene otro pago aprobado no se aprueba dos veces: se marca y se avisa una vez", () => {
    assert.deepEqual(decide({ otherPaymentApproved: true }), { outcome: "possible_double_payment", notify: true });
    assert.deepEqual(decide({ otherPaymentApproved: true, knownDoublePayment: true }), { outcome: "possible_double_payment", notify: false });
    // La prueba ya se convirtió con otro pago (quizá desde otro checkout).
    assert.deepEqual(decide({ trialAlreadyConverted: true }), { outcome: "possible_double_payment", notify: true });
    // El checkout ya está pagado (por ejemplo, con un código de $0) y esta tarjeta no es la que lo pagó.
    assert.deepEqual(decide({ checkoutStatus: "approved" }), { outcome: "possible_double_payment", notify: true });
    // Sin indicios de cobro, no hay nada que devolver: se cierra como cualquier ventana sin pagar.
    assert.deepEqual(decide({ otherPaymentApproved: true, server: { reachable: true, approved: false, amountCents: 0 }, client: "declined" }), { outcome: "canceled", reason: "payphone_declined" });
});

test("solo se aprueba sola la tarjeta que el servidor confirmó por el monto exacto, también la que estaba en verificación", () => {
    assert.deepEqual(decide({}), { outcome: "approve" });
    assert.deepEqual(decide({ intentStatus: "pending_review" }), { outcome: "approve" });
    assert.deepEqual(decide({ intentStatus: "approved" }), { outcome: "already_approved" });
});

test("un checkout cancelado o vencido no se aprueba solo aunque PayPhone confirme: lo decide Simplia", () => {
    assert.deepEqual(decide({ checkoutStatus: "expired" }), { outcome: "closed_checkout", notify: true });
    assert.deepEqual(decide({ checkoutStatus: "canceled", intentStatus: "pending_review" }), { outcome: "closed_checkout", notify: false });
    // Un reintento no la aprueba sola: el checkout ya quedó «en revisión», pero la marca dice que estaba cerrado (Codex, PR #179).
    assert.deepEqual(decide({ checkoutStatus: "pending_review", intentStatus: "pending_review", knownClosedCheckoutCapture: true }), { outcome: "closed_checkout", notify: false });
    // Si el servidor no pudo comprobarlo, es una verificación como cualquier otra.
    assert.deepEqual(decide({ checkoutStatus: "expired", server: { reachable: false } }), { outcome: "verifying", notify: true, revive: false });
});

test("una tarjeta rechazada por PayPhone se cancela; si estaba en verificación, se avisa a Simplia para que la rechace", () => {
    assert.deepEqual(decide({ server: { reachable: true, approved: false, amountCents: 0 }, client: "declined" }), { outcome: "canceled", reason: "payphone_declined" });
    assert.deepEqual(decide({ server: { reachable: false }, client: "declined" }), { outcome: "canceled", reason: "client_declined" });
    assert.deepEqual(decide({ intentStatus: "pending_review", server: { reachable: true, approved: false, amountCents: 0 } }), { outcome: "declined_in_review", notify: true });
    assert.deepEqual(decide({ intentStatus: "pending_review", server: { reachable: true, approved: false, amountCents: 0 }, knownDeclinedInReview: true }), { outcome: "declined_in_review", notify: false });
});

test("una tarjeta que Simplia rechazó no vuelve sola a revisión por lo que diga el navegador", () => {
    assert.deepEqual(decide({ intentStatus: "rejected", server: { reachable: false } }), { outcome: "closed" });
    assert.deepEqual(decide({ intentStatus: "rejected", knownAmountMismatch: true }), { outcome: "closed" });
    // Una ventana cancelada que sí se cobró (dos ventanas abiertas) vuelve a verificación, como en la tarjeta con sesión.
    assert.deepEqual(decide({ intentStatus: "canceled", server: { reachable: false } }), { outcome: "verifying", notify: true, revive: true });
});

test("C5: un «no aprobado» tardío de PayPhone sobre un pago aprobado se avisa una sola vez", () => {
    const declined = { statusCode: 2, transactionStatus: "Canceled" };
    assert.equal(rule.shouldReportLateDecline({ intentStatus: "approved", reported: declined, alreadyReported: false }), true);
    assert.equal(rule.shouldReportLateDecline({ intentStatus: "approved", reported: declined, alreadyReported: true }), false);
    assert.equal(rule.shouldReportLateDecline({ intentStatus: "approved", reported: { statusCode: 3, transactionStatus: "Approved" }, alreadyReported: false }), false);
    assert.equal(rule.shouldReportLateDecline({ intentStatus: "approved", reported: null, alreadyReported: false }), false);
    assert.equal(rule.shouldReportLateDecline({ intentStatus: "pending_review", reported: declined, alreadyReported: false }), false);
});

test("el estado que ve quien pagó sale de la decisión", () => {
    assert.equal(rule.checkoutCardPaymentStatus("approve"), "approved");
    assert.equal(rule.checkoutCardPaymentStatus("amount_mismatch"), "verifying");
    assert.equal(rule.checkoutCardPaymentStatus("declined_in_review"), "verifying");
    assert.equal(rule.checkoutCardPaymentStatus("closed_checkout"), "verifying");
    assert.equal(rule.checkoutCardPaymentStatus("possible_double_payment"), "already_paid");
    assert.equal(rule.checkoutCardPaymentStatus("undetermined"), "undetermined");
    assert.equal(rule.checkoutCardPaymentStatus("closed"), "canceled");
});

test("C2: el retorno de la Cajita ya no aprueba con lo que dice el navegador", () => {
    const confirm = section("confirmPayphoneCajita");
    assert.doesNotMatch(server, /["'`]payphone_cajita_client["'`]/, "ya no existe la aprobación «confirmada solo por el navegador»");
    assert.doesNotMatch(confirm, /reportedApproved/);
    assert.match(confirm, /settleCheckoutCardPayment\(/);
    // Sin el token (la «Url de respuesta» del panel cae en /checkout/status) el pago se registra igual.
    assert.doesNotMatch(confirm, /token es obligatorio/);
});

test("el registro del pago con tarjeta del checkout usa la regla y escribe solo si el pago sigue como se leyó", () => {
    const settle = section("settleCheckoutCardPayment");
    assert.match(settle, /decideCheckoutCardConfirmation\(/);
    assert.match(settle, /knownClosedCheckoutCapture: metadata\.closed_checkout_capture === true/);
    assert.match(settle, /\.eq\("status", readStatus\)/, "C5: cada escritura exige el estado que se leyó");
    for (const outcome of ["already_approved", "approve", "amount_mismatch", "verifying", "closed_checkout", "possible_double_payment", "declined_in_review", "canceled", "closed", "undetermined"]) {
        assert.match(settle, new RegExp(`case "${outcome}"`), `falta el caso ${outcome}`);
    }
    // Una suscripción nueva reclama el «aprobado» antes de crear la cuenta: dos retornos no la aprueban dos veces.
    assert.match(settle, /status: "approved"[\s\S]*?approveCheckoutPayment\(/);
    // El fin de una prueba que ya se convirtió con otro pago es un pago doble, no un error para el cliente.
    assert.match(settle, /ya fue convertida con otro pago/);
    // En verificación, la prueba queda protegida (no se borra ni le vuelve a pedir que pague).
    assert.match(server, /submit_trial_payment_for_review/);
    assert.match(section("holdCheckoutForCardReview"), /submit_trial_payment_for_review/);
    assert.match(settle, /origin: "checkout"/);
});

test("un reintento repara un paso a revisión que quedó a medias: el aviso sale primero y la marca solo cuando el checkout quedó en revisión (Codex, PR #179)", () => {
    const settle = section("settleCheckoutCardPayment");
    const review = settle.slice(settle.indexOf('case "amount_mismatch":'), settle.indexOf('case "possible_double_payment":'));
    const alerted = review.indexOf("if (decision.notify) await alert(");
    const held = review.indexOf("await holdCheckoutForCardReview(");
    const marked = review.indexOf("card_review_held: true");
    assert.ok(alerted > 0 && held > alerted, "el aviso a Simplia sale antes de dejar el checkout en revisión");
    assert.ok(marked > held, "la marca se escribe solo después de dejar el checkout en revisión");
    assert.match(review, /if \(metadata\.card_review_held !== true\) \{/, "un reintento vuelve a dejar el checkout en revisión si quedó a medias");
    assert.doesNotMatch(review, /if \(readStatus !== "pending_review"\) await holdCheckoutForCardReview/);
});

test("la reconciliación con PayPhone (aviso automático y /admin) usa la misma regla y avisa un «no aprobado» tardío", () => {
    const reconcile = section("reconcilePayphoneTransaction");
    assert.match(reconcile, /settleCheckoutCardPayment\(/);
    assert.match(reconcile, /reportLateCheckoutDecline\(/);
    const late = section("reportLateCheckoutDecline");
    assert.match(late, /shouldReportLateDecline\(/);
    assert.match(late, /kind: "late_decline"/);
    assert.match(late, /\.eq\("status", "approved"\)/, "solo marca un pago que sigue aprobado");
    assert.doesNotMatch(reconcile, /update\(\{ status: "canceled", rejected_at[^}]*\}\)\s*\.eq\("id", cleanText\(typed\.id\)\);/, "ya no cancela sin mirar el estado");
});

test("C5: tarjeta y transferencia no conviven en revisión ni se aprueban las dos", () => {
    // No se abre una tarjeta con un comprobante (u otra tarjeta) en revisión, ni con la Cajita ni con el Botón de Pago.
    assert.match(section("assertNoCheckoutPaymentInReview"), /CARD_START_BLOCKING_STATUSES/);
    assert.match(section("preparePayphoneCajita"), /assertNoCheckoutPaymentInReview\(/);
    assert.match(section("preparePayphonePayment"), /assertNoCheckoutPaymentInReview\(/);
    assert.match(section("createManualBankPayment"), /releaseCardForTransfer\(supabase, cleanText\(checkout\.id\), current\)/, "la transferencia no reusa un pago con tarjeta");
    const release = section("releaseCardForTransfer");
    assert.match(release, /provider\) !== "payphone"/);
    assert.match(release, /en verificación/);
    // Cualquier tarjeta del checkout en verificación la bloquea, no solo la última (Codex, PR #179).
    assert.match(release, /\.eq\("checkout_intent_id", checkoutId\)\s*\.eq\("provider", "payphone"\)\s*\.in\("status", \[\.\.\.CARD_START_BLOCKING_STATUSES\]\)/);
    const upload = section("uploadPaymentProof");
    assert.match(upload, /provider\) === "payphone"/, "un comprobante nunca cuelga de un pago con tarjeta");
    const review = section("reviewPayment");
    assert.match(review, /otherApprovedCheckoutPayment\(/);
    assert.match(review, /otro pago aprobado/, "Simplia no aprueba un segundo pago del mismo checkout");
    assert.match(section("settleCheckoutCardPayment"), /otherApprovedCheckoutPayment\(/);
});

test("Simplia recibe del checkout los mismos avisos de tarjeta, con el texto del primer pago", () => {
    const alert = section("cardAlert");
    assert.match(alert, /params: CardAlertParams/);
    assert.match(server, /export interface CardAlertParams \{[\s\S]*?origin\?: "member" \| "checkout"/);
    assert.match(alert, /CHECKOUT_CARD_ALERT_COPY/);
    assert.match(alert, /PAY-INITIAL-INTERNAL-REVIEW/);
    const copy = section("CHECKOUT_CARD_ALERT_COPY");
    for (const kind of ["verifying", "amount_mismatch", "double_payment", "closed_checkout", "undetermined", "declined_in_review", "late_decline"]) {
        assert.match(copy, new RegExp(`\\b${kind}: \\{`), `falta el texto de ${kind}`);
    }
    // Quien paga el checkout todavía no tiene cuenta: el aviso no habla de cobranza ni de Facturación.
    assert.doesNotMatch(copy, /cobranza|Facturación/);
});

test("el rechazo de una tarjeta del checkout no habla de comprobante", () => {
    assert.match(section("reviewPayment"), /\.\.\.checkoutReviewEmailCopy\(\{ status, cardPayment: isCardPaymentIntent\(typedPayment\)/);
    const copy = section("checkoutReviewEmailCopy");
    assert.match(copy, /if \(input\.cardPayment\) \{[\s\S]*?subject: "No pudimos aprobar tu pago con tarjeta"/);
    assert.match(copy, /subject: "No pudimos validar tu comprobante"/, "una transferencia sigue igual");
});

test("cerrar un pago repetido no baja un checkout ya pagado, ni toca la prueba, ni avisa al cliente (Codex, PR #179)", () => {
    const review = section("reviewPayment");
    assert.match(review, /const checkoutPaid = await checkoutPaidByAnotherPayment\(supabase, checkout, paymentIntentId\);/);
    assert.match(review, /checkoutPaid \? Promise\.resolve\(\{ error: null \}\) : supabase\.from\("checkout_intents"\)\.update\(\{ status \}\)/);
    assert.match(review, /!checkoutPaid &&\s*cleanText\(checkout\.checkout_kind\) === "trial_conversion"/);
    assert.match(review, /if \(checkoutPaid\) return \{[^}]*\};\s*const link = await sendCheckoutAccessEmail/);
    const paid = section("checkoutPaidByAnotherPayment");
    assert.match(paid, /PAID_CHECKOUT_STATUSES\.includes/);
    assert.match(paid, /otherApprovedCheckoutPayment\(/);
    assert.match(paid, /organization_trials[\s\S]*?=== "converted"/, "la prueba ya convertida con otro checkout también cuenta");
});

test("una conversión de prueba que ya estaba hecha no repite los correos", () => {
    const approve = section("approveCheckoutPayment");
    assert.match(approve, /idempotent/);
});
