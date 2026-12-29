/**
 * Cobro mensual en pantalla (Fase 3 del plan de Metrovalores, 2026-12-28): la línea de tiempo de avisos con nombres
 * que se entienden, el plazo de cada mensualidad pendiente con lo que pasa si no se paga, y el aviso de arriba de la
 * app para quien paga. Las fechas salen de la política (billing_settings.recurring_dunning), nunca del código.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const notices = jiti("../../src/features/billing/model/monthlyPaymentNotices.ts");
const schedule = jiti("../../src/domain/billing/monthlyPaymentSchedule.ts");
const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

const POLICY = schedule.monthlyPaymentPolicyFrom({
    timezone: "America/Guayaquil",
    preventive_days_before: [7, 3, 1],
    past_due_after_days: 1,
    suspend_after_days: 8,
});
// Metrovalores: el mes terminó el 27 de diciembre a las 14:06 de Ecuador.
const PERIOD = { period_start: "2026-11-27T19:06:26Z", period_end: "2026-12-27T19:06:26Z", payment_status: "pending", dunning_policy_version: 2, activeHold: null };
const at = (iso) => new Date(iso);

test("la línea de tiempo usa nombres claros, nunca «D+1» ni el estado en inglés", () => {
    const rows = [
        { id: "5", event_code: "overdue_d3", template_code: "COB-06", status: "queued", scheduled_for: "2026-12-30T13:00:00Z", sent_at: null, delivered_at: null },
        { id: "1", event_code: "upcoming_d7", template_code: "COB-01", status: "delivered", scheduled_for: "2026-12-20T13:00:00Z", sent_at: "2026-12-20T13:00:05Z", delivered_at: "2026-12-20T13:00:09Z" },
        { id: "3", event_code: "upcoming_d1", template_code: "COB-03", status: "sent", scheduled_for: "2026-12-26T13:00:00Z", sent_at: "2026-12-26T13:00:04Z", delivered_at: null },
        { id: "4", event_code: "due_d0", template_code: "COB-04", status: "bounced", scheduled_for: "2026-12-28T13:00:00Z", sent_at: "2026-12-28T13:00:03Z", delivered_at: null },
        { id: "2", event_code: "upcoming_d3", template_code: "COB-02", status: "suppressed", scheduled_for: "2026-12-24T13:00:00Z", sent_at: null, delivered_at: null },
    ];
    const timeline = notices.billingNoticeTimeline(rows);
    assert.deepEqual(timeline.map((item) => item.id), ["1", "2", "3", "4", "5"], "del primero al último");
    assert.deepEqual(timeline.map((item) => item.label), [
        "Aviso: faltan 7 días (valor aproximado)",
        "Aviso: faltan 3 días (valor aproximado)",
        "Aviso: falta 1 día (valor aproximado)",
        "Tu mensualidad ya se puede pagar",
        "Recordatorio: 3 días de atraso",
    ]);
    assert.deepEqual(timeline.map((item) => item.statusText), ["Enviado", "No hizo falta enviarlo", "Enviado", "No se pudo enviar", "Programado"]);
    for (const item of timeline) assert.doesNotMatch(`${item.label} ${item.statusText}`, /D[+-]\d|delivered|queued|COB-/);
    assert.equal(notices.billingNoticeLabel({ event_code: "suspended_d8", template_code: "COB-08" }), "Servicio suspendido");
    assert.equal(notices.billingNoticeLabel({ event_code: "x", template_code: "COB-14" }), "Comprobante de cobro disponible");
});

test("el plazo de Metrovalores: hasta el 3 de enero, y el 4 se suspende con lo que eso significa", () => {
    const deadline = notices.periodDeadline(PERIOD, POLICY, at("2026-12-28T15:00:00Z"));
    assert.equal(deadline.tone, "info");
    assert.equal(deadline.title, "Tienes hasta el 3 de enero para pagar (quedan 6 días).");
    assert.match(deadline.detail, /^Si el 4 de enero el pago no está confirmado, se suspende el servicio/);
    assert.match(deadline.detail, /tu asistente deja de responder a tus clientes/);
    assert.match(deadline.detail, /tu equipo \(asesores, marketing…\) no puede entrar a la app/);
    assert.match(deadline.detail, /Facturación y Ayuda siguen abiertas/);

    assert.equal(notices.periodDeadline(PERIOD, POLICY, at("2027-01-02T15:00:00Z")).tone, "warning");
    assert.match(notices.periodDeadline(PERIOD, POLICY, at("2027-01-02T15:00:00Z")).title, /quedan 1 día|queda 1 día/);
    const lastDay = notices.periodDeadline(PERIOD, POLICY, at("2027-01-03T15:00:00Z"));
    assert.deepEqual([lastDay.tone, lastDay.title], ["danger", "Hoy es el último día para pagar."]);
    const overdue = notices.periodDeadline(PERIOD, POLICY, at("2027-01-04T15:00:00Z"), "past_due");
    assert.deepEqual([overdue.tone, overdue.title], ["danger", "El plazo para pagar terminó el 3 de enero."]);
    const suspended = notices.periodDeadline(PERIOD, POLICY, at("2027-01-04T15:00:00Z"), "suspended");
    assert.deepEqual([suspended.tone, suspended.title], ["danger", "El servicio está suspendido desde el 4 de enero."]);
});

test("«Suspendido» solo con el estado real de la suscripción, nunca por la fecha (Codex, PR #169)", () => {
    // El 4 de enero a las 00:10 de Ecuador la fecha ya llegó, pero el barrido de suspensión corre a las 00:25 (y no
    // toca al negocio si el período impago más antiguo tiene una pausa). Antes la pantalla ya decía «suspendido».
    const beforeSweep = at("2027-01-04T05:10:00Z");
    for (const status of ["past_due", "active", undefined]) {
        const deadline = notices.periodDeadline(PERIOD, POLICY, beforeSweep, status);
        assert.equal(deadline.title, "El plazo para pagar terminó el 3 de enero.", String(status));
        assert.match(deadline.detail, /^Paga cuanto antes: el servicio se puede suspender en cualquier momento/);
        assert.match(deadline.detail, /tu equipo \(asesores, marketing…\) no puede entrar a la app hasta que se confirme el pago/);
        const banner = notices.pendingPaymentBanner([PERIOD], POLICY, beforeSweep, status);
        assert.deepEqual(banner, {
            tone: "danger",
            text: "El plazo para pagar tu mensualidad terminó el 3 de enero. Paga cuanto antes: el servicio se puede suspender en cualquier momento.",
            action: "Pagar",
        }, String(status));
        assert.doesNotMatch(`${deadline.title} ${deadline.detail} ${banner.text}`, /está suspendido/, String(status));
    }
    // Una mensualidad más nueva vencida, con la más antigua en revisión: el barrido no suspende por ella.
    const older = { ...PERIOD, activeHold: { hold_type: "proof_pending" } };
    const newer = { ...PERIOD, period_start: PERIOD.period_end, period_end: "2027-01-27T19:06:26Z" };
    const late = at("2027-02-05T15:00:00Z");
    assert.equal(notices.periodDeadline(newer, POLICY, late, "active", { periods: [older, newer] }).title, "El plazo para pagar terminó el 3 de febrero.");
    // Con la suspensión hecha, sí lo dice, con la fecha.
    assert.equal(notices.periodDeadline(PERIOD, POLICY, at("2027-01-04T06:00:00Z"), "suspended").title, "El servicio está suspendido desde el 4 de enero.");
});

test("el plazo sigue la política: con 15 días para suspender, la fecha cambia sola", () => {
    const longer = { ...POLICY, suspendAfterDays: 15 };
    assert.equal(notices.periodDeadline(PERIOD, longer, at("2026-12-28T15:00:00Z")).title, "Tienes hasta el 10 de enero para pagar (quedan 13 días).");
});

test("sin plazo que mostrar: pagado o de la política anterior", () => {
    assert.equal(notices.periodDeadline({ ...PERIOD, payment_status: "paid" }, POLICY, at("2026-12-28T15:00:00Z")), null);
    assert.equal(notices.periodDeadline({ ...PERIOD, dunning_policy_version: 1 }, POLICY, at("2026-12-28T15:00:00Z")), null);
});

// Codex, PR #168 y #169: el aviso decía «Estamos revisando tu pago… el servicio sigue activo» para TODA pausa de
// cobranza. Una pausa por corrección le pide algo al negocio con un plazo, y una pausa no reactiva un servicio que ya
// estaba suspendido (`suspend_overdue_subscriptions` solo sube de estado).
const NOW = at("2026-12-29T15:00:00Z");
// Rechazo a las 14:06 de Ecuador del 29: 24 horas para corregir.
const REJECTED = { hold_type: "rejected_correction", expires_at: "2026-12-30T19:06:00Z", reason: "Ventana de corrección posterior al rechazo." };
const INFO = { hold_type: "requires_information", expires_at: "2026-12-31T19:06:00Z", reason: "Información adicional solicitada al cliente." };
const REVIEW = { hold_type: "proof_pending", expires_at: null, reason: "Comprobante cargado en Facturación y pendiente de revisión." };

test("una pausa por corrección pide la acción con su plazo exacto; no dice «estamos revisando»", () => {
    const rejected = notices.pendingPaymentBanner([{ ...PERIOD, activeHold: REJECTED }], POLICY, NOW, "past_due");
    assert.equal(rejected.action, "Corregir");
    assert.match(rejected.text, /^Mensualidad: Tu comprobante fue rechazado: corrígelo antes del 30 de diciembre a las 14:06\./);
    assert.doesNotMatch(rejected.text, /revisando/);
    const info = notices.pendingPaymentBanner([{ ...PERIOD, activeHold: INFO }], POLICY, NOW, "past_due");
    assert.equal(info.action, "Enviar");
    assert.match(info.text, /Necesitamos más información sobre tu pago: envíala antes del 31 de diciembre a las 14:06\./);
    for (const banner of [rejected, info]) {
        assert.equal(banner.tone, "warning");
        assert.match(banner.text, /Hasta entonces el servicio no se suspende\. Si no lo haces a tiempo, la cobranza sigue su curso/);
    }
    const review = notices.pendingPaymentBanner([{ ...PERIOD, activeHold: REVIEW }], POLICY, NOW, "past_due");
    assert.deepEqual([review.tone, review.action], ["info", "Ver el pago"]);
    assert.match(review.text, /^Mensualidad: Estamos revisando tu pago\. Mientras lo revisamos, el servicio sigue activo/);
});

test("un pago con tarjeta rechazado pide volver a pagar, no corregir un comprobante (Codex, PR #171)", () => {
    // Si PayPhone no cobró un pago con tarjeta «En verificación», Simplia lo rechaza para que la deuda vuelva a la
    // cobranza. La pausa de 24 horas de ese rechazo decía «Tu comprobante fue rechazado… carga el comprobante
    // correcto», con el botón «Corregir»: el negocio nunca envió un comprobante.
    const card = { ...REJECTED, cardPayment: true };
    const banner = notices.pendingPaymentBanner([{ ...PERIOD, activeHold: card }], POLICY, NOW, "past_due");
    assert.equal(banner.action, "Pagar");
    assert.match(banner.text, /^Mensualidad: No pudimos aprobar tu pago con tarjeta: vuelve a pagar antes del 30 de diciembre a las 14:06\./);
    assert.match(banner.text, /Puedes pagar de nuevo con tarjeta o por transferencia/);
    assert.doesNotMatch(banner.text, /comprobante/i);
    const info = notices.periodDeadline({ ...PERIOD, activeHold: { ...INFO, cardPayment: true } }, POLICY, NOW, "active");
    assert.equal(info.title, "Necesitamos más información sobre tu pago con tarjeta: envíala antes del 31 de diciembre a las 14:06.");
    assert.doesNotMatch(info.detail, /vuelve a cargar el comprobante/);
    // Con el servicio suspendido, tampoco promete que sigue activo.
    assert.match(notices.pendingPaymentBanner([{ ...PERIOD, activeHold: card }], POLICY, NOW, "suspended").text, /sigue suspendido/);
    // Una transferencia rechazada sigue pidiendo el comprobante correcto.
    assert.equal(notices.pendingPaymentBanner([{ ...PERIOD, activeHold: REJECTED }], POLICY, NOW, "past_due").action, "Corregir");
    // En la línea de tiempo, COB-11 no afirma que hubo un comprobante.
    assert.equal(notices.billingNoticeLabel({ event_code: "proof_rejected", template_code: "COB-11" }), "Pago no aprobado");

    // «Próxima acción» de Facturación, y el servidor: marca la pausa del rechazo y se la pasa a la pantalla sin la
    // metadata interna.
    assert.match(read("../../src/features/billing/ui/BillingPeriodsSection.tsx"), /activeHold\?\.cardPayment/);
    const api = read("../../supabase/functions/payments-onboarding-api/index.ts");
    assert.match(api, /card_payment: isCardPaymentIntent\(typedPayment\)/);
    assert.match(api, /activeHold: memberHoldView\(/);
    assert.match(api, /cardPayment: \(metadata as UnknownRecord \| null\)\?\.card_payment === true/);
});

test("con el servicio ya suspendido, ninguna pausa promete que sigue activo", () => {
    for (const hold of [REVIEW, REJECTED, INFO, { hold_type: "manual_admin", expires_at: null, reason: "" }]) {
        const banner = notices.pendingPaymentBanner([{ ...PERIOD, activeHold: hold }], POLICY, NOW, "suspended");
        assert.doesNotMatch(banner.text, /sigue activo|no se suspende/, hold.hold_type);
        assert.match(banner.text, /El servicio sigue suspendido hasta que se confirme el pago/, hold.hold_type);
        assert.notEqual(banner.tone, "info", hold.hold_type);
        const deadline = notices.periodDeadline({ ...PERIOD, activeHold: hold }, POLICY, NOW, "suspended");
        assert.match(deadline.detail, /sigue suspendido/, hold.hold_type);
    }
    // Una suscripción cancelada no se reactiva al pagar: no se promete nada del servicio.
    const canceled = notices.pendingPaymentBanner([{ ...PERIOD, activeHold: REVIEW }], POLICY, NOW, "canceled");
    assert.equal(canceled.text, "Mensualidad: Estamos revisando tu pago.");
});

test("Facturación dice lo mismo en el recuadro del período, con el motivo de una pausa de Simplia", () => {
    const rejected = notices.periodDeadline({ ...PERIOD, activeHold: REJECTED }, POLICY, NOW, "active");
    assert.equal(rejected.title, "Tu comprobante fue rechazado: corrígelo antes del 30 de diciembre a las 14:06.");
    assert.match(rejected.detail, /^Revisa el motivo en el correo que te enviamos y carga el comprobante correcto\./);
    const manual = notices.periodDeadline(
        { ...PERIOD, activeHold: { hold_type: "manual_admin", expires_at: "2027-01-05T05:00:00Z", reason: "Acuerdo de pago con Simplia." } },
        POLICY, NOW, "past_due",
    );
    assert.equal(manual.title, "La cobranza de esta mensualidad está pausada hasta el 5 de enero a las 00:00.");
    assert.equal(manual.detail, "Mientras dure la pausa, el servicio no se suspende. Motivo: Acuerdo de pago con Simplia.");
    // El motivo interno de las pausas automáticas no se muestra: lo reemplaza el texto claro.
    assert.doesNotMatch(rejected.detail, /Ventana de corrección/);
});

test("suspendido por otro cobro vencido: no se promete un plazo que ya no aplica", () => {
    // El período recién cerró (plazo hasta el 3 de enero), pero la suscripción ya está suspendida (p. ej., por la
    // segunda cuota del onboarding vencida).
    const banner = notices.pendingPaymentBanner([PERIOD], POLICY, at("2026-12-28T15:00:00Z"), "suspended");
    assert.deepEqual(banner, { tone: "danger", text: "El servicio está suspendido por un pago pendiente. Paga en Facturación para reactivarlo.", action: "Pagar" });
    const deadline = notices.periodDeadline(PERIOD, POLICY, at("2026-12-28T15:00:00Z"), "suspended");
    assert.equal(deadline.title, "El servicio está suspendido por un pago pendiente.");
    // Sin el estado (o activo), el plazo normal.
    assert.match(notices.periodDeadline(PERIOD, POLICY, at("2026-12-28T15:00:00Z")).title, /^Tienes hasta el 3 de enero/);
});

test("pagar una mensualidad solo promete reactivar si es lo único que falta (Codex, PR #168)", () => {
    // suspend_overdue_subscriptions reactiva solo si no queda NINGUNA mensualidad pendiente y ningún cobro único
    // (pendiente o en revisión) vencido. Al 5 de enero, la mensualidad de Metrovalores ya suspendió (desde el 4).
    const NOW_SUSPENDED = at("2027-01-05T15:00:00Z");
    const CHARGE = { id: "c1", status: "pending", due_at: "2026-12-30T05:00:00Z" };
    const alone = notices.periodDeadline(PERIOD, POLICY, NOW_SUSPENDED, "suspended", { periods: [PERIOD], charges: [] });
    assert.equal(alone.title, "El servicio está suspendido desde el 4 de enero.");
    assert.match(alone.detail, /^Paga esta mensualidad para reactivarlo: apenas se confirma el pago/);

    // Con la segunda cuota del onboarding vencida, pagar la mensualidad no basta.
    for (const charge of [CHARGE, { ...CHARGE, status: "in_review" }]) {
        const withCharge = notices.periodDeadline(PERIOD, POLICY, NOW_SUSPENDED, "suspended", { periods: [PERIOD], charges: [charge] });
        assert.doesNotMatch(withCharge.detail, /Paga esta mensualidad para reactivarlo/, charge.status);
        assert.equal(withCharge.detail, "Para reactivarlo hay que pagar esta mensualidad y también el cobro vencido de «Cobros por pagar». Apenas se confirme todo, tu asistente vuelve a responder y tu equipo vuelve a entrar.", charge.status);
        const banner = notices.pendingPaymentBanner([PERIOD], POLICY, NOW_SUSPENDED, "suspended", { charges: [charge] });
        assert.equal(banner.text, "El servicio está suspendido desde el 4 de enero. Para reactivarlo, paga en Facturación la mensualidad y también el cobro vencido de «Cobros por pagar».", charge.status);
    }
    // Un cobro que todavía no vence, pagado o anulado no impide reactivar (mismo umbral que el servidor: 1 día).
    for (const charge of [{ ...CHARGE, due_at: "2027-01-05T05:00:00Z" }, { ...CHARGE, status: "paid" }, { ...CHARGE, status: "void" }]) {
        const deadline = notices.periodDeadline(PERIOD, POLICY, NOW_SUSPENDED, "suspended", { periods: [PERIOD], charges: [charge] });
        assert.match(deadline.detail, /^Paga esta mensualidad para reactivarlo/, `${charge.status} ${charge.due_at}`);
    }

    // Con otra mensualidad pendiente (aunque todavía no venza), tampoco basta con una.
    const newer = { ...PERIOD, id: "p2", period_start: PERIOD.period_end, period_end: "2027-01-27T19:06:26Z" };
    const older = { ...PERIOD, id: "p1" };
    const late = at("2027-01-28T15:00:00Z");
    const both = { periods: [older, newer], charges: [CHARGE, { ...CHARGE, id: "c2" }] };
    assert.equal(
        notices.periodDeadline(older, POLICY, late, "suspended", both).detail,
        "Para reactivarlo hay que pagar esta mensualidad y también la otra mensualidad pendiente y los 2 cobros vencidos de «Cobros por pagar». Apenas se confirme todo, tu asistente vuelve a responder y tu equipo vuelve a entrar.",
    );
    // La mensualidad nueva todavía tiene plazo, pero el servicio ya está suspendido por la vieja.
    const newerDeadline = notices.periodDeadline(newer, POLICY, late, "suspended", { periods: [older, newer], charges: [] });
    assert.equal(newerDeadline.title, "El servicio está suspendido por un pago pendiente.");
    assert.match(newerDeadline.detail, /también la otra mensualidad pendiente\./);
    assert.match(
        notices.pendingPaymentBanner([newer, older], POLICY, late, "suspended").text,
        /^El servicio está suspendido desde el 4 de enero\. Para reactivarlo, paga en Facturación la mensualidad y también la otra mensualidad pendiente\.$/,
    );

    // Suspendido solo por el cobro (la mensualidad aún tiene plazo): el aviso nombra las dos cosas.
    const byCharge = notices.pendingPaymentBanner([PERIOD], POLICY, at("2026-12-28T15:00:00Z"), "suspended", { charges: [{ ...CHARGE, due_at: "2026-12-15T05:00:00Z" }] });
    assert.equal(byCharge.text, "El servicio está suspendido por un pago pendiente. Para reactivarlo, paga en Facturación la mensualidad y también el cobro vencido de «Cobros por pagar».");
});

test("el aviso de arriba para quien paga: la mensualidad pendiente más antigua y hasta cuándo", () => {
    const newer = { ...PERIOD, period_start: PERIOD.period_end, period_end: "2027-01-27T19:06:26Z" };
    assert.deepEqual(notices.pendingPaymentBanner([newer, PERIOD], POLICY, at("2026-12-28T15:00:00Z")), {
        tone: "info",
        text: "Tu mensualidad está pendiente: puedes pagarla hasta el 3 de enero, con tarjeta o por transferencia.",
        action: "Pagar",
    });
    assert.equal(notices.pendingPaymentBanner([PERIOD], POLICY, at("2027-01-03T15:00:00Z")).tone, "danger");
    assert.match(notices.pendingPaymentBanner([PERIOD], POLICY, at("2027-01-04T15:00:00Z"), "suspended").text, /suspendido desde el 4 de enero/);
    assert.match(notices.pendingPaymentBanner([PERIOD], POLICY, at("2027-01-04T15:00:00Z"), "past_due").text, /^El plazo para pagar tu mensualidad terminó el 3 de enero\./);
    assert.match(notices.pendingPaymentBanner([{ ...PERIOD, activeHold: { hold_type: "proof_pending" } }], POLICY, at("2026-12-28T15:00:00Z")).text, /revisando tu pago/);
    assert.equal(notices.pendingPaymentBanner([{ ...PERIOD, payment_status: "paid" }], POLICY, at("2026-12-28T15:00:00Z")), null);
});

test("cancelada: se puede pagar lo pendiente, pero nunca se promete que eso reactiva el servicio", () => {
    // Codex, PR #168: con el plazo vencido decía «El servicio está suspendido… Paga… para reactivarlo», y una cancelada
    // no se reactiva (suspend_overdue_subscriptions no la toca).
    for (const now of [at("2026-12-28T15:00:00Z"), at("2027-01-10T15:00:00Z")]) {
        const deadline = notices.periodDeadline(PERIOD, POLICY, now, "canceled");
        assert.equal(deadline.title, "Tu suscripción está cancelada.");
        assert.doesNotMatch(`${deadline.title} ${deadline.detail}`, /reactivarlo|se suspende el servicio|Tienes hasta/);
        assert.match(deadline.detail, /pagarla no reactiva el servicio/);
        const banner = notices.pendingPaymentBanner([PERIOD], POLICY, now, "canceled");
        assert.equal(banner.action, "Pagar");
        assert.match(banner.text, /cancelada.*Pagarla no reactiva el servicio/);
        assert.doesNotMatch(banner.text, /reactivarlo|puedes pagarla hasta/);
    }
});

test("«Próximo pago» solo si el mes se va a cerrar: nunca con la suscripción suspendida o cancelada", () => {
    const next = "2027-01-27T19:06:26Z";
    for (const status of ["active", "past_due", undefined]) {
        assert.ok(notices.upcomingPaymentNote(next, POLICY, at("2027-01-10T15:00:00Z"), status), String(status));
    }
    // close_due_billing_periods solo cierra suscripciones activas o con pago vencido.
    for (const status of ["suspended", "canceled"]) {
        assert.equal(notices.upcomingPaymentNote(next, POLICY, at("2027-01-10T15:00:00Z"), status), null, status);
    }
    const usage = read("../../src/features/billing/ui/PlanUsageSection.tsx");
    assert.match(usage, /upcomingPaymentNote\(estimate\.next_renewal_at, paymentPolicy, new Date\(\), subscription\?\.status\)/);
});

test("«Próximo pago»: desde cuándo se podrá pagar, y desde 7 días antes se resalta", () => {
    const next = "2027-01-27T19:06:26Z";
    assert.deepEqual(notices.upcomingPaymentNote(next, POLICY, at("2027-01-10T15:00:00Z")), {
        soon: false,
        text: "Se podrá pagar desde el 28 de enero, con tarjeta o por transferencia, y tendrás hasta el 3 de febrero.",
    });
    assert.equal(notices.upcomingPaymentNote(next, POLICY, at("2027-01-20T15:00:00Z")).soon, true, "desde el primer aviso (7 días antes)");
});

test("las pantallas usan estos textos y ya no prometen responder el correo con el comprobante", () => {
    const section = read("../../src/features/billing/ui/BillingPeriodsSection.tsx");
    assert.match(section, /billingNoticeTimeline\(/);
    assert.match(section, /periodDeadline\(/);
    assert.doesNotMatch(section, /NOTIFICATION_LABELS|Aviso D-7|Recordatorio D\+1|slice\(0, 4\)/);
    assert.doesNotMatch(section, /responde al correo/i);
    const page = read("../../src/pages/FacturacionPage.tsx");
    assert.match(page, /<MonthlyPaymentGuide\b/);
    const shell = read("../../src/components/CustomerAppShell.tsx");
    assert.match(shell, /<PendingPaymentBanner\s*\/>/);
    // El estado real de la suscripción y todas las deudas llegan a los dos textos, y la pausa ya no tiene un recuadro aparte.
    assert.match(section, /periodDeadline\(period, paymentPolicy, new Date\(\), subscriptionStatus, \{ periods, charges \}\)/);
    assert.doesNotMatch(section, /reactivaremos al confirmarlo/, "«Próxima acción» no promete reactivar: lo dice el recuadro");
    assert.match(page, /charges=\{charges\}/);
    assert.match(page, /periodDeadline\(oldestPending, paymentPolicy, new Date\(\), subscription\?\.status, \{ periods, charges \}\)/);
    assert.doesNotMatch(section, /Cobranza pausada:|dentro de (24|48) horas/);
    const memberNotice = read("../../src/features/billing/model/memberPaymentNotice.ts");
    assert.doesNotMatch(memberNotice, /suspensión están pausados|responder el correo/);
    const banner = read("../../src/components/PendingPaymentBanner.tsx");
    assert.match(banner, /canManageOrganization\(role\)/, "solo quien paga ve el aviso con «Pagar»");
    assert.match(banner, /pendingPaymentBanner\(query\.data\.periods, query\.data\.paymentPolicy, new Date\(\), query\.data\.subscription\?\.status, \{\s*charges: query\.data\.oneTimeCharges,\s*\}\)/);
    assert.match(banner, /\{banner\.action\}/);
    assert.match(banner, /queryKey: \['my-billing-periods'\]/, "comparte la consulta con Facturación");
    const usage = read("../../src/features/billing/ui/PlanUsageSection.tsx");
    assert.match(usage, /upcomingPaymentNote\(/);
});
