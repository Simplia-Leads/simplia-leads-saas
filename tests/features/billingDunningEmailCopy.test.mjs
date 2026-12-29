// Los correos de cobro dicen fechas, no «D+8», y ofrecen la tarjeta cuando está encendida (2026-12-28).
// Renderiza el correo real de supabase/functions/_shared/billing-emails.ts, no el catálogo de docs/email.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { paymentConfirmationTemplate, renderBillingDunningEmail, renderBillingTransactionalEmail } = jiti("../../supabase/functions/_shared/billing-emails.ts");
const { monthlyPaymentPolicyFrom } = jiti("../../supabase/functions/_shared/monthly-payment-schedule.ts");

let failures = 0;
const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        failures += 1;
        console.error(`not ok - ${name}`);
        console.error(error);
    }
};

// Un mes que termina el 27 de diciembre a las 14:06 de Ecuador, como el de Metrovalores.
const CYCLE_END = "2026-12-27T19:06:26Z";
const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const render = (templateCode, { payload = {}, ...rest } = {}) =>
    renderBillingDunningEmail({
        templateCode,
        organizationName: "Empresa Aurora",
        cycleDueAt: CYCLE_END,
        // COB-01..03 llevan el valor aproximado; desde el cierre, el saldo final.
        payload: { is_estimate: templateCode <= "COB-03", estimated_amount_usd: 126.65, outstanding_total_usd: 126.65, ...payload },
        bankAccount: { bank_name: "Banco QA", account_type: "Corriente", account_number: "0000000000", holder_name: "Simplia QA" },
        appBaseUrl: "https://example.invalid",
        cardEnabled: true,
        ...rest,
    });

test("ningún correo de cobro dice «D+8» ni pide responder el correo", () => {
    for (const code of ["COB-01", "COB-02", "COB-03", "COB-04", "COB-05", "COB-06", "COB-07", "COB-08"]) {
        const { subject, html } = render(code, { payload: { days_before: 3, overdue_days: 5 } });
        const text = `${subject} ${plain(html)}`;
        assert.doesNotMatch(text, /D[+-]\d/, `${code} todavía habla en D+N`);
        assert.doesNotMatch(text, /respond(er|e) (a )?este correo/i, `${code} pide responder un buzón que no se lee`);
    }
});

test("los correos de la revisión de un comprobante tampoco piden responder: se carga en Facturación", () => {
    // COB-10 decía «Tienes 48 horas para responder o cargar un nuevo archivo»: una respuesta se perdía y la pausa
    // vencía igual (2026-12-29).
    for (const code of ["COB-09", "COB-10", "COB-11", "COB-12", "COB-13"]) {
        const { subject, html } = renderBillingTransactionalEmail({ templateCode: code, organizationName: "Negocio QA", appBaseUrl: "https://example.invalid" });
        assert.doesNotMatch(`${subject} ${plain(html)}`, /\brespond(er|e)\b/i, `${code} pide responder un buzón que no se lee`);
    }
    for (const code of ["COB-10", "COB-11"]) {
        const { html } = renderBillingTransactionalEmail({ templateCode: code, appBaseUrl: "https://example.invalid" });
        assert.match(plain(html), /cargar en Facturación/, code);
    }
});

test("«ya puedes pagar» dice hasta qué día y que se paga con tarjeta o transferencia", () => {
    const text = plain(render("COB-04").html);
    assert.match(text, /hasta el\s+3 de enero/);
    assert.match(text, /con tarjeta o por transferencia/);
    assert.equal(render("COB-04").subject, "Tu mensualidad ya se puede pagar");
});

test("el último aviso dice el último día y el día de la suspensión, y qué pasa", () => {
    const text = plain(render("COB-07", { payload: { overdue_days: 5 } }).html);
    assert.match(text, /hasta el\s+3 de enero/);
    assert.match(text, /Si el 4 de enero el pago no está confirmado, se suspende el servicio/);
    assert.match(text, /tu equipo no puede entrar a la app/);
    assert.match(text, /5 días/);
});

test("la suspensión dice desde cuándo y que todo vuelve al pagar", () => {
    const text = plain(render("COB-08").html);
    assert.match(text, /suspendido desde el\s+4 de enero/);
    assert.match(text, /todo vuelve a funcionar/);
});

test("los avisos previos usan los días del aviso y dicen desde cuándo se puede pagar", () => {
    assert.equal(render("COB-01", { payload: { days_before: 7 } }).subject, "Faltan 7 días para el cierre de tu mes");
    assert.equal(render("COB-03", { payload: { days_before: 1 } }).subject, "Tu mes termina mañana: valor aproximado de tu mensualidad");
    // Si el negocio configura otros días (p. ej. 5), el asunto los dice.
    assert.equal(render("COB-02", { payload: { days_before: 5 } }).subject, "Faltan 5 días para el cierre de tu mes");
    const text = plain(render("COB-01", { payload: { days_before: 7 } }).html);
    assert.match(text, /Tu mes termina el\s+27 de diciembre/);
    assert.match(text, /Desde el 28 de diciembre podrás pagarlo con tarjeta o por transferencia, y tendrás hasta el 3 de enero/);
});

test("sin tarjeta encendida, el correo no la ofrece", () => {
    const text = plain(render("COB-04", { cardEnabled: false }).html);
    assert.doesNotMatch(text, /tarjeta/i);
    assert.match(text, /por transferencia hasta el/);
});

test("las fechas salen de la política del negocio, no del código", () => {
    const policy = monthlyPaymentPolicyFrom({ suspend_after_days: 10, past_due_after_days: 1, preventive_days_before: [7, 3, 1] });
    const text = plain(render("COB-07", { policy, payload: { overdue_days: 5 } }).html);
    assert.match(text, /hasta el\s+5 de enero/);
    assert.match(text, /Si el 6 de enero el pago no está confirmado/);
});

test("una fecha de cierre inválida no rompe el envío ni inventa un día", () => {
    const { html } = renderBillingDunningEmail({ templateCode: "COB-07", cycleDueAt: "no-es-fecha", payload: { outstanding_total_usd: 10 } });
    const text = plain(html);
    assert.match(text, /la fecha indicada en Facturación/);
    assert.doesNotMatch(text, /undefined|NaN|Invalid/);
});

test("«Tu servicio está activo nuevamente» solo si el pago de verdad lo reactivó (Codex, PR #168)", () => {
    // Con otra deuda (otra mensualidad pendiente o la cuota del onboarding vencida), suspend_overdue_subscriptions deja
    // la suscripción suspendida: COB-13 mentiría.
    assert.deepEqual(paymentConfirmationTemplate(true, "active"), { templateCode: "COB-13", eventCode: "payment_reactivated", stillSuspended: false });
    assert.deepEqual(paymentConfirmationTemplate(true, "suspended"), { templateCode: "COB-12", eventCode: "payment_confirmed", stillSuspended: true });
    // Estado desconocido: nunca se promete la reactivación, y tampoco se afirma que sigue suspendido.
    assert.deepEqual(paymentConfirmationTemplate(true, null), { templateCode: "COB-12", eventCode: "payment_confirmed", stillSuspended: false });
    for (const status of ["active", "past_due", "suspended", null]) {
        assert.deepEqual(paymentConfirmationTemplate(false, status), { templateCode: "COB-12", eventCode: "payment_confirmed", stillSuspended: false }, String(status));
    }
    const still = plain(renderBillingTransactionalEmail({ templateCode: "COB-12", organizationName: "Empresa Aurora", amountUsd: 126.65, stillSuspended: true }).html);
    assert.match(still, /Tu servicio sigue suspendido porque todavía tienes otro pago pendiente/);
    assert.doesNotMatch(still, /activo nuevamente|volvió a estar activo/);
    const normal = plain(renderBillingTransactionalEmail({ templateCode: "COB-12", organizationName: "Empresa Aurora", amountUsd: 126.65 }).html);
    assert.doesNotMatch(normal, /sigue suspendido/);

    // Los tres lugares que confirman un pago (mensualidad, cuota y conciliación desde /admin) deciden con esa regla.
    const sources = [
        "../../supabase/functions/payments-onboarding-api/index.ts",
        "../../supabase/functions/organization-integrations-api/index.ts",
    ].map((relative) => readFileSync(new URL(relative, import.meta.url), "utf8"));
    for (const source of sources) {
        assert.doesNotMatch(source, /wasDunningSuspended \? "COB-13"/);
        assert.doesNotMatch(source, /wasDunningSuspended \? "payment_reactivated"/);
    }
    assert.equal((sources[0].match(/paymentConfirmationTemplate\(/g) ?? []).length, 2, "aprobar mensualidad y aprobar cuota");
    assert.equal((sources[1].match(/paymentConfirmationTemplate\(/g) ?? []).length, 1, "conciliar desde /admin");
});

test("rechazar un pago con tarjeta en revisión avisa de la tarjeta, no de un comprobante (Codex, PR #171)", () => {
    // Un pago con tarjeta que el servidor no pudo confirmar queda «En verificación». Si PayPhone no lo cobró, Simplia
    // lo rechaza para que la deuda vuelva a la cobranza, y el negocio recibía «No pudimos validar tu comprobante…
    // cargar el comprobante correcto»: nunca envió un comprobante.
    const comment = "PayPhone no cobró tu tarjeta.";
    const rejected = renderBillingTransactionalEmail({ templateCode: "COB-11", cardPayment: true, organizationName: "Empresa Aurora", visibleComment: comment, appBaseUrl: "https://example.invalid" });
    const rejectedText = plain(rejected.html);
    assert.equal(rejected.subject, "No pudimos aprobar tu pago con tarjeta");
    assert.doesNotMatch(`${rejected.subject} ${rejectedText}`, /comprobante/i);
    assert.match(rejectedText, /revisamos tu pago con tarjeta y no pudimos aprobarlo/);
    assert.match(rejectedText, new RegExp(comment));
    assert.match(rejectedText, /puedes pagarlo en Facturación, con tarjeta o por transferencia/);
    assert.match(rejectedText, /24 horas/);

    assert.doesNotMatch(`${rejected.subject} ${rejectedText}`, /\brespond(er|e)\b/i, "pide responder un buzón que no se lee");

    // COB-10 no tiene versión de tarjeta (Codex, PR #169): pedía «carga en Facturación lo que te pedimos, por ejemplo
    // el comprobante que te dio PayPhone», y Facturación no tiene cómo adjuntarlo a la tarjeta. A una tarjeta ya no se
    // le pide información (`reviewPayment` lo rechaza), así que COB-10 siempre habla de un comprobante de transferencia.
    const information = renderBillingTransactionalEmail({ templateCode: "COB-10", cardPayment: true, organizationName: "Empresa Aurora", visibleComment: "Falta la fecha.", appBaseUrl: "https://example.invalid" });
    assert.equal(information.subject, "Necesitamos información de tu comprobante");
    assert.doesNotMatch(plain(information.html), /tarjeta|PayPhone|lo que te pedimos/);

    // Una transferencia rechazada sigue hablando de su comprobante.
    assert.equal(renderBillingTransactionalEmail({ templateCode: "COB-11" }).subject, "No pudimos validar tu comprobante");

    // Los cuatro lugares que avisan un rechazo le dicen al correo si el pago fue con tarjeta: los tres que mandan
    // COB-10/COB-11 (rechazar una mensualidad, rechazar una cuota y reenviar el aviso desde /admin) y el rechazo del
    // primer pago (PAY-INITIAL-REJECTED, `checkoutReviewEmailCopy`).
    const api = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    assert.equal((api.match(/cardPayment: isCardPaymentIntent\(/g) ?? []).length, 4, "mensualidad, cuota, reenvío y primer pago");
    assert.match(api, /cardPayment: params\.cardPayment/);
});

if (failures) {
    console.error(`${failures} prueba(s) fallaron`);
    process.exit(1);
}
