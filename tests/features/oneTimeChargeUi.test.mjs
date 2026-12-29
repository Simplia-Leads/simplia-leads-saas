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
    // Codex, PR #171: si PayPhone no lo cobró, no basta con «no hacer nada»: mientras siga en revisión, la cobranza de
    // ese cobro queda en pausa. Lo dicen la ventana de revisión y el aviso a Simplia.
    assert.ok(notes.warnings.some((warning) => /Si PayPhone no lo cobró, recházalo/.test(warning) && /queda en pausa/.test(warning)));
    // Los textos de los avisos de tarjeta viven en checkout-card.ts (index.ts no puede crecer: architectureBoundaries).
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8") + "\n" + readFileSync(new URL("../../supabase/functions/payments-onboarding-api/checkout-card.ts", import.meta.url), "utf8");
    const verifyingAlert = /verifying: \{[\s\S]*?lead: "([^"]*)"/.exec(server)?.[1] ?? "";
    assert.match(verifyingAlert, /si no se cobró, recházalo/);
    const mismatchAlert = /amount_mismatch: \{[\s\S]*?lead: "([^"]*)"/.exec(server)?.[1] ?? "";
    assert.match(mismatchAlert, /recházalo/);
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
    // Qué hacer con cada uno: el de otro monto se devuelve y se rechaza; el pago doble en revisión no se puede aprobar.
    assert.ok(notes.warnings.some((warning) => /no coincide/.test(warning) && /recházalo/.test(warning)));
    assert.ok(notes.warnings.some((warning) => /pago doble/i.test(warning) && /recházalo para cerrarlo/.test(warning)));
});

test("una tarjeta apartada por otro pago en revisión dice qué decidir y se puede reabrir desde /admin", () => {
    const notes = review.cardPaymentReviewNotes({
        provider: "payphone",
        status: "canceled",
        external_transaction_id: "4321",
        metadata: { verified_by: "browser", unverified_card_payment: true, competing_payment_intent_id: "intento-transferencia" },
    });
    assert.equal(notes.transactionId, "4321");
    assert.ok(notes.warnings.some((warning) => /otro pago en revisión \(intento-transferencia\)/.test(warning) && /devuelve esta tarjeta/.test(warning)));

    const dialog = readFileSync(new URL("../../src/features/admin/ui/PaymentReviewDialog.tsx", import.meta.url), "utf8");
    assert.match(dialog, /const isSetAsideCard = isCardOutsideReview\(detail\?\.payment\);/);
    // Codex, PR #167: una tarjeta sin respuesta de PayPhone también dice qué hacer.
    const undetermined = review.cardPaymentReviewNotes({ provider: "payphone", status: "awaiting_payment", external_transaction_id: "55", metadata: { undetermined_return: true } });
    assert.ok(undetermined.warnings.some((warning) => /Nadie recibió la respuesta de PayPhone/.test(warning) && /reabre la revisión/.test(warning)));
    assert.match(dialog, /\|\| isSetAsideCard;/);

    // Los dos caminos que dejan una tarjeta «en revisión» pasan por el mismo ayudante: ninguno ignora el choque con
    // otro intento abierto (el de monto distinto lo ignoraba en silencio).
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    assert.match(server, /case "amount_mismatch":\s*case "verifying": \{[\s\S]*?recordCardPaymentForReview\(/);
    // La tarjeta con sesión nunca escribe «en revisión» directo: pasa por recordCardPaymentForReview, que resuelve el choque
    // con otro intento abierto del cobro. El primer pago (settleCheckoutCardPayment) no tiene ese índice y escribe directo.
    const memberConfirm = server.slice(server.indexOf("const confirmMemberPayphoneCajita = async ("), server.indexOf("const listMyOneTimeCharges = async ("));
    assert.ok(memberConfirm.length > 1000, "no encontré confirmMemberPayphoneCajita");
    assert.doesNotMatch(memberConfirm, /writeIntent\(\{\s*status: "pending_review"/);
    assert.match(server, /kind: "competing_review"/);
});

test("una aprobación que ganó otro pago se trata como pago doble, nunca como «aprobado» (Codex, PR #167)", () => {
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    // Los dos aprobadores preguntan antes de mandar «pago confirmado» al negocio o a Simplia.
    for (const helper of ["approveRecurringPayment", "approveOneTimeChargePayment"]) {
        const body = server.slice(server.indexOf(`const ${helper} = async (`));
        const settled = body.indexOf("wasSettledByAnotherPayment(");
        assert.ok(settled > 0 && settled < body.indexOf("sendBillingBestEffort("), helper);
    }
    assert.match(server, /requireApprovedHere\(await approveOneTimeChargePayment\(/, "/admin no responde «aprobado» si no lo aprobó");
    assert.match(server, /requireApprovedHere\(await approveRecurringPayment\(/);
    assert.match(server, /if \(approval\?\.paidByAnotherPayment\) return await recordUnappliedCapture\("double_payment", /, "tarjeta del miembro");
    assert.match(server, /if \(approval\.paidByAnotherPayment\) \{[\s\S]*?kind: "double_payment"[\s\S]*?paymentStatus: "already_paid"/, "Botón de Pago de mensualidades");
    // La regla en la que se apoya: la mensualidad solo se aprueba mientras está sin pagar (la segunda cuota, en la prueba SQL).
    const recurring = readFileSync(new URL("../../supabase/migrations/20260808120000_tax_id_contract.sql", import.meta.url), "utf8");
    assert.match(recurring, /already_approved := payment_row\.status = 'approved' or period_row\.payment_status = 'paid';\s*if not already_approved then/);

    // El negocio nunca recibe «intenta de nuevo» cuando el cobro ya estaba pagado.
    const section = readFileSync(new URL("../../src/features/billing/ui/BillingPeriodsSection.tsx", import.meta.url), "utf8");
    assert.match(section, /else if \(paymentStatus === 'already_paid'\) toast\.info\(ALREADY_PAID_CARD_MESSAGE\);/);
    assert.match(notice.memberCardReturnMessage("already_paid").text, /no se aplicó/);
});

test("el respaldo de un correo rebotado conserva la segunda cuota (Codex, PR #167)", () => {
    // Sin el cobro, send-billing-reminders lo trataba como aviso de renovación y lo suprimía (`renewal_changed`).
    const webhook = readFileSync(new URL("../../supabase/functions/billing-email-webhook/index.ts", import.meta.url), "utf8");
    assert.match(webhook, /one_time_charge_id: cleanText\(\(typed as UnknownRecord\)\.one_time_charge_id\) \|\| null,/);
    const reminders = readFileSync(new URL("../../supabase/functions/send-billing-reminders/index.ts", import.meta.url), "utf8");
    assert.match(reminders, /const chargeId = cleanText\(delivery\.one_time_charge_id\);\s*if \(!periodId && chargeId\)/);
});

test("una tarjeta cobrada de una cuota anulada se devuelve, nunca queda reintentando (Codex, PR #167)", () => {
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n") + "\n" + readFileSync(new URL("../../supabase/functions/payments-onboarding-api/checkout-card.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    assert.match(server, /const targetVoided = !period && cleanText\(charge\?\.status\) === "void";/);
    assert.match(server, /targetVoided,\s*knownVoidedCapture: metadata\.voided_target_payment === true,/);
    assert.match(server, /case "voided_target":\s*return await recordUnappliedCapture\("voided_charge", decision\.notify, /);
    assert.match(server, /voided_charge: \{ flag: "voided_target_payment", paymentStatus: "charge_voided" \}/);
    assert.match(server, /voided_charge: \{\s*subject: "Pago con tarjeta de un cobro anulado",/);
    // Por qué no puede ir a revisión: la base no aprueba ni reabre un cobro anulado.
    const approve = readFileSync(new URL("../../supabase/migrations/20261228140000_cobro_unico_aprobar_solo_servicio.sql", import.meta.url), "utf8");
    assert.match(approve, /if charge_row\.status = 'void' then/);
    const reopen = readFileSync(new URL("../../supabase/migrations/20261228141000_reabrir_pago_con_tarjeta_apartado.sql", import.meta.url), "utf8");
    assert.match(reopen, /if charge_row\.status in \('paid', 'void'\) then/);
    // El navegador lo da por terminado: no guarda el retorno ni lo reintenta.
    assert.equal(storage.keepsCardReturnForRetry("charge_voided"), false);
    assert.match(notice.memberCardReturnMessage("charge_voided").text, /fue anulado[\s\S]*Simplia te lo devuelve/);
    // /admin lo explica y no ofrece «Reabrir revisión».
    const voidedCard = { provider: "payphone", status: "canceled", external_transaction_id: "tx-1", metadata: { voided_target_payment: true } };
    assert.equal(review.isCardOutsideReview(voidedCard), false);
    assert.equal(review.isCardOutsideReview({ ...voidedCard, metadata: {} }), true);
    assert.ok(review.cardPaymentReviewNotes(voidedCard).warnings.some((warning) => /Cobro anulado[\s\S]*devuelve el dinero/.test(warning)));
});

test("el retorno de un pago por redirección se confirma aunque ya esté encendida la Cajita (Codex, PR #167)", () => {
    const section = readFileSync(new URL("../../src/features/billing/ui/BillingPeriodsSection.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const start = section.indexOf("const redirectReturnHandled = useRef(false);");
    assert.ok(start > 0, "el retorno se maneja con una referencia de una sola vez");
    const effect = section.slice(start, section.indexOf("}, []);", start) + "}, []);".length);
    assert.ok(effect.includes("payphone_return"), "es el efecto del retorno");
    assert.doesNotMatch(effect, /redirectCardEnabled/, "no depende de si se ofrecen pagos nuevos por redirección");
    assert.match(effect, /if \(redirectReturnHandled\.current\) return;[\s\S]*redirectReturnHandled\.current = true;\s*confirmPayphoneMutation\.mutate\(/);
    // El botón para pagar de nuevo por redirección sí queda detrás del interruptor.
    assert.match(section, /\{redirectCardEnabled && !blocksNewCardPayment\(period\.payment\) && \(/);
    // Los dos retornos no se confunden: solo la redirección vuelve con `payphone_return=1`.
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    assert.match(server, /\/ajustes\/facturacion\?payphone_return=1&billingPeriodId=/);
    assert.match(server, /responseUrl: appBaseUrl \? `\$\{appBaseUrl\}\/ajustes\/facturacion` : "",/);
});

test("un intento sin terminar no esconde «Pagar con tarjeta»: solo un pago en revisión lo bloquea (Codex, PR #167)", () => {
    // Con la Cajita apagada, una ventana de PayPhone cerrada sin pagar (o una transferencia sin enviar) dejaba el
    // período sin ningún botón de tarjeta, aunque el servidor reemplaza ese intento.
    assert.equal(notice.blocksNewCardPayment(null), false);
    for (const status of ["created", "awaiting_payment", "requires_information", "rejected"]) {
        assert.equal(notice.blocksNewCardPayment({ id: "1", status, provider: "payphone" }), false, status);
    }
    for (const status of ["proof_uploaded", "pending_review"]) {
        assert.equal(notice.blocksNewCardPayment({ id: "1", status, provider: "manual_bank" }), true, status);
    }
    // Es la misma regla del servidor.
    const shared = jiti("../../supabase/functions/_shared/member-card-confirmation.ts");
    assert.deepEqual([...notice.CARD_START_BLOCKING_STATUSES], [...shared.CARD_START_BLOCKING_STATUSES]);

    // Los dos botones de tarjeta la usan; ninguno se esconde por cualquier pago abierto.
    const section = readFileSync(new URL("../../src/features/billing/ui/BillingPeriodsSection.tsx", import.meta.url), "utf8");
    assert.match(section, /\{redirectCardEnabled && !blocksNewCardPayment\(period\.payment\) && \(/);
    assert.doesNotMatch(section, /!period\.payment &&/);
    const block = readFileSync(new URL("../../src/features/billing/ui/MemberPaymentBlock.tsx", import.meta.url), "utf8");
    assert.match(block, /const cardAvailable = paymentMethods\.payphoneBox && !blocksNewCardPayment\(payment\);/);

    // El servidor reemplaza lo que esa regla deja pasar, igual que la Cajita.
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const start = server.indexOf("const prepareRecurringPayphonePayment = async (");
    assert.ok(start > 0);
    const fn = server.slice(start, server.indexOf("\nconst ", start + 10));
    // Busca todos los abiertos del índice único: antes no veía `requires_information` ni `rejected` y el alta chocaba.
    assert.match(fn, /const openPayment = await openRecurringIntentFor\(supabase, billingPeriodId\);/);
    assert.match(fn, /\(CARD_START_BLOCKING_STATUSES as readonly string\[\]\)\.includes\(cleanText\(openPayment\.status\)\)/);
    // Cancela solo lo que sigue sin pagar: si el intento anterior se aprobó entretanto, no lo pisa.
    assert.match(fn, /\.update\(\{ status: "canceled" \}\)\s*\.eq\("billing_period_id", billingPeriodId\)\s*\.in\("status", \[\.\.\.UNPAID_CARD_INTENT_STATUSES\]\);/);
    assert.doesNotMatch(fn, /\.eq\("id", cleanText\(\(openPayment as UnknownRecord\)\.id\)\)/, "nunca cancela por id sin mirar el estado");
    assert.match(fn, /if \(isUniqueViolation\(error\)\) throw new Error\(/);
    // La Cajita usa la misma lista.
    const cajitaStart = server.indexOf("const prepareMemberPayphoneCajita = async (");
    const cajita = server.slice(cajitaStart, server.indexOf("\nconst ", cajitaStart + 10));
    assert.match(cajita, /\(CARD_START_BLOCKING_STATUSES as readonly string\[\]\)\.includes\(cleanText\(open\.status\)\)/);
});

test("apagar la tarjeta frena los pagos nuevos, nunca el registro de uno ya hecho (Codex, PR #167)", () => {
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const body = (name) => {
        const start = server.indexOf(`const ${name} = async (`);
        assert.ok(start > 0, name);
        return server.slice(start, server.indexOf("\nconst ", start + 10));
    };
    // Cada interruptor está al empezar su pago.
    assert.match(body("prepareMemberPayphoneCajita"), /await requireCollectionFeature\(supabase, "payphone_box_member_enabled"\);/);
    assert.match(body("prepareRecurringPayphonePayment"), /await requireCollectionFeature\(supabase, "payphone_single_charge_enabled"\);/);
    // Ninguna confirmación lo mira. Con la Cajita, el navegador ya confirmó con PayPhone y la tarjeta está cobrada (el
    // webhook no registra pagos de miembros); con la redirección, rechazarla haría que PayPhone reverse un pago hecho.
    const confirms = [...server.matchAll(/^const (confirm\w*Payphone\w*) = async \(/gm)].map((match) => match[1]);
    for (const name of ["confirmMemberPayphoneCajita", "confirmRecurringPayphonePayment"]) assert.ok(confirms.includes(name), name);
    for (const name of confirms) assert.doesNotMatch(body(name), /requireCollectionFeature\(/, name);
    // El navegador tampoco deja de avisar con la Cajita apagada.
    const page = readFileSync(new URL("../../src/pages/FacturacionPage.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const start = page.indexOf("if (returnStartedRef.current) return;");
    assert.ok(start > 0, "efecto del retorno de la Cajita");
    assert.doesNotMatch(page.slice(start, page.indexOf("}, []);", start)), /paymentMethods|payphoneBox/);
});

test("dos retornos de la misma tarjeta a la vez: ninguno pisa una aprobación (Codex, PR #167)", () => {
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const section = (name) => {
        const start = server.indexOf(`const ${name} = async (`);
        assert.ok(start > 0, name);
        return server.slice(start, server.indexOf("\nconst ", start + 10));
    };
    // Tarjeta del miembro: cada escritura exige el estado leído; si otro retorno lo cambió, no escribe nada.
    const confirm = section("confirmMemberPayphoneCajita");
    assert.match(confirm, /const writeIntent = async \(patch: UnknownRecord\) => \{[\s\S]*?\.eq\("id", paymentIntentId\)\.eq\("status", readStatus\)\.select\("id"\);/);
    const writes = confirm.match(/await writeIntent\(/g) ?? [];
    const settled = confirm.match(/return await afterConcurrentChange\(\);/g) ?? [];
    assert.equal(writes.length, 4, "las cuatro escrituras del intento");
    assert.equal(settled.length, writes.length + 1, "cada escritura y el paso a revisión resuelven el cambio concurrente");
    assert.doesNotMatch(confirm, /\{ error: \w+ \} = await writeIntent\(/, "nadie ignora si escribió");
    // Si el otro retorno aprobó, se respeta la aprobación; si no, el navegador reintenta (conserva el retorno).
    assert.match(confirm, /=== "approved"\) return \{ ok: true, paymentStatus: "approved", \.\.\.targetRef \};\s*throw Object\.assign\(new Error\([^)]*\), \{ status: 409 \}\);/);
    assert.match(confirm, /expectedStatus: readStatus,\s*\}\);\s*if \("concurrent" in review\) return await afterConcurrentChange\(\);/);
    const review = section("recordCardPaymentForReview");
    assert.match(review, /\.eq\("id", params\.paymentIntentId\)\s*\.eq\("status", params\.expectedStatus\)\s*\.select\("id"\);/);
    assert.match(review, /if \(!changed\) return \{ recorded: false, concurrent: true \};\s*await hold\(\);/);
    assert.match(review, /if \(!evidence\.changed\) return \{ recorded: false, concurrent: true \};\s*await hold\(\);/);
    // Botón de Pago de mensualidades: un «no aprobado» tardío nunca rechaza una aprobación ni anota un intento fallido.
    const legacy = section("confirmRecurringPayphonePayment");
    const reject = legacy.indexOf('.neq("status", "approved").select("id");');
    assert.ok(reject > 0 && reject < legacy.indexOf('result: "declined"'), "rechaza solo lo no aprobado, y antes de anotar el intento");
    assert.match(legacy, /if \(!\(rejectedRows \?\? \[\]\)\.length\) return \{ ok: true, paymentStatus: "approved"/);
    // Y una segunda aprobación del mismo pago no repite el aviso a Simplia.
    assert.match(section("approveRecurringPayment"), /if \(result\.alreadyApproved !== true\) await sendInternalPaymentAlert\(/);
});

test("«Reabrir revisión» acepta la misma tarjeta en la ventana y en la base", () => {
    for (const status of ["canceled", "expired", "created", "awaiting_payment"]) {
        assert.equal(review.isCardOutsideReview({ provider: "payphone", status, external_transaction_id: "77" }), true, status);
    }
    assert.equal(review.isCardOutsideReview({ provider: "payphone", status: "canceled", external_transaction_id: "  " }), false, "sin transacción no hay comprobante");
    assert.equal(review.isCardOutsideReview({ provider: "bank_transfer", status: "canceled", external_transaction_id: "77" }), false, "una transferencia no");
    for (const status of ["pending_review", "approved", "proof_uploaded"]) {
        assert.equal(review.isCardOutsideReview({ provider: "payphone", status, external_transaction_id: "77" }), false, status);
    }
    // Paridad con admin_reopen_payment_review_state: si cambia uno, cambia el otro.
    const migration = readFileSync(new URL("../../supabase/migrations/20261228141000_reabrir_pago_con_tarjeta_apartado.sql", import.meta.url), "utf8");
    const sqlStatuses = /previous_status in \(([^)]*)\) and card_evidence/.exec(migration)?.[1].split(",").map((value) => value.trim().replace(/'/g, ""));
    assert.deepEqual(sqlStatuses, [...review.CARD_REOPENABLE_STATUSES]);
});

test("Simplia abre los dos pagos de un mismo cobro, también en una mensualidad (Codex, PR #167)", () => {
    // Antes, «Pagos» no listaba mensualidades y Facturas mostraba un intento por período: con una tarjeta apartada
    // por un comprobante en revisión, uno de los dos quedaba fuera de alcance.
    const tab = readFileSync(new URL("../../src/features/admin/ui/PaymentsReviewTab.tsx", import.meta.url), "utf8");
    assert.match(tab, /\["initial", "one_time_charge", "recurring"\]/);
    const invoices = readFileSync(new URL("../../src/features/admin/ui/InvoicesTab.tsx", import.meta.url), "utf8");
    for (const [name, source, state] of [["Pagos", tab, "selected"], ["Facturas", invoices, "selectedPayment"]]) {
        assert.match(source, new RegExp(`key=\\{${state}\\.id\\}`), `${name}: la ventana se rearma al cambiar de pago`);
        assert.match(source, /onOpenPayment=\{\(paymentIntentId\) => set\w+\(\(current\) => current \? \{ \.\.\.current, id: paymentIntentId \} : current\)\}/, `${name}: abre el otro pago`);
    }
    const dialog = readFileSync(new URL("../../src/features/admin/ui/PaymentReviewDialog.tsx", import.meta.url), "utf8");
    assert.match(dialog, /Otros pagos de este cobro/);
    assert.match(dialog, /onClick=\{\(\) => onOpenPayment\(related\.id\)\}/);
    const server = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    assert.match(server, /\.eq\("billing_period_id", detailPeriodId\)\.neq\("id", paymentIntentId\)/);
    assert.match(server, /\.eq\("one_time_charge_id" as never, detailChargeId\)\.neq\("id", paymentIntentId\)/);
    assert.match(server, /relatedPayments: relatedPayments \?\? \[\],/);

    const card = review.relatedPaymentNote({ id: "a", provider: "payphone", status: "canceled", external_transaction_id: "991" });
    assert.match(card, /puede estar cobrada/);
    assert.match(review.relatedPaymentNote({ id: "b", provider: "bank_transfer", status: "pending_review" }), /dos pagos/);
    assert.equal(review.relatedPaymentNote({ id: "c", provider: "bank_transfer", status: "canceled" }), "");
    assert.equal(review.relatedPaymentNote({ id: "d", provider: "payphone", status: "approved", external_transaction_id: "992" }), "");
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

test("la respuesta de PayPhone se conserva hasta que el servidor registra el pago con tarjeta", () => {
    const report = { id: "777", statusCode: 3, transactionStatus: "Approved", authorizationCode: "A1" };
    const entry = { ...storage.memberCajitaEntry("tok"), report };
    // Se reusa la respuesta de esa misma transacción, sin volver a preguntar a PayPhone.
    assert.deepEqual(storage.reusableMemberCardReport(entry, "777"), report);
    assert.equal(storage.reusableMemberCardReport(entry, "778"), null, "otra transacción no reusa la respuesta");
    // Si el navegador no logró preguntar (código 0) o PayPhone todavía no decidía, al reintentar se vuelve a preguntar.
    assert.equal(storage.reusableMemberCardReport({ ...entry, report: { ...report, statusCode: 0, transactionStatus: "" } }, "777"), null);
    assert.equal(storage.reusableMemberCardReport({ ...entry, report: { ...report, statusCode: 1, transactionStatus: "Pending" } }, "777"), null);
    const declined = { ...report, statusCode: 2, transactionStatus: "Canceled" };
    assert.deepEqual(storage.reusableMemberCardReport({ ...entry, report: declined }, "777"), declined);
    // Codex, PR #167: un resultado «undetermined» (nadie supo si PayPhone cobró) deja el retorno guardado para reintentar.
    assert.equal(storage.keepsCardReturnForRetry("undetermined"), true);
    for (const status of ["approved", "verifying", "already_paid", "canceled"]) assert.equal(storage.keepsCardReturnForRetry(status), false, status);
    assert.equal(storage.reusableMemberCardReport(storage.memberCajitaEntry("tok"), "777"), null);
    assert.equal(storage.isMemberCajitaEntry(entry), true);

    // Al volver a Facturación sin datos en la dirección, se reintenta lo que quedó pendiente en la pestaña.
    assert.deepEqual(
        storage.pendingMemberCardReports([
            [storage.cajitaTxStorageKey("ref-1"), entry],
            [storage.cajitaTxStorageKey("ref-2"), storage.memberCajitaEntry("tok2")],
            [storage.cajitaTxStorageKey("ref-3"), { ppToken: "x", checkoutToken: "y" }],
            ["otra-clave", entry],
        ]),
        [{ id: "777", clientTransactionId: "ref-1" }],
    );

    // Codex, PR #167: antes de preguntarle a PayPhone se guarda el número de transacción sin respuesta. Si la pestaña
    // se recarga a mitad de la consulta, el retorno aparece como pendiente y el reintento vuelve a preguntar.
    const unanswered = { ...storage.memberCajitaEntry("tok"), report: storage.unansweredCardReport("901") };
    assert.deepEqual(storage.pendingMemberCardReports([[storage.cajitaTxStorageKey("ref-9"), unanswered]]), [{ id: "901", clientTransactionId: "ref-9" }]);
    assert.equal(storage.reusableMemberCardReport(unanswered, "901"), null, "una respuesta sin contestar nunca se reusa");
});

test("la entrada del pago con tarjeta se borra solo después de que el servidor responde", () => {
    const source = readFileSync(new URL("../../src/features/payments-onboarding/infrastructure/payphoneCajitaReturn.ts", import.meta.url), "utf8");
    const block = source.slice(source.indexOf("export const runMemberCajitaConfirm"), source.indexOf("export const pendingMemberCajitaReports"));
    assert.ok(block.length > 100);
    const saved = block.indexOf("writeTxEntry(");
    const askedPayPhone = block.indexOf("await confirmFromBrowser(");
    const confirmed = block.indexOf("confirmMemberPayphoneCajita(");
    assert.ok(saved >= 0 && askedPayPhone > saved, "el número de transacción se guarda antes de preguntarle a PayPhone");
    assert.match(block.slice(saved, askedPayPhone), /unansweredCardReport\(input\.id\)/);
    const removed = block.indexOf("removeItem(");
    assert.ok(saved >= 0 && confirmed > saved, "la respuesta se guarda antes de avisar al servidor");
    assert.ok(removed > confirmed, "la entrada se borra después de que el servidor respondió");
    assert.match(block, /if \(!keepsCardReturnForRetry\(result\.paymentStatus\)\)/, "y no se borra si el resultado quedó indeterminado");

    const page = readFileSync(new URL("../../src/pages/FacturacionPage.tsx", import.meta.url), "utf8");
    assert.match(page, /pendingMemberCajitaReports\(\)/, "Facturación reintenta un registro pendiente");
    assert.match(page, /Reintentar el registro del pago/);
    assert.match(page, /no vuelvas a pagar/);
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

test("a una tarjeta no se le pide información: el negocio no tendría cómo responder (Codex, PR #169)", () => {
    // «Pedir info» sobre una tarjeta mandaba «carga en Facturación lo que te pedimos, por ejemplo el comprobante que te
    // dio PayPhone». Facturación solo sube comprobantes de transferencia (`startRecurringPayment`, que cancela la
    // tarjeta en revisión y abre una transferencia), y `uploadRecurringProof` no acepta subirlo a la tarjeta: seguir el
    // correo cancelaba el pago que se estaba aclarando. Una tarjeta se mira en el panel de PayPhone y se aprueba o se
    // rechaza.
    const api = readFileSync(new URL("../../supabase/functions/payments-onboarding-api/index.ts", import.meta.url), "utf8");
    const reviewPayment = api.slice(api.indexOf("const reviewPayment = async ("));
    const guard = reviewPayment.indexOf('if (status === "requires_information" && isCardPaymentIntent(typedPayment)) throw new Error(');
    assert.ok(guard > 0, "reviewPayment rechaza «Pedir info» sobre una tarjeta");
    // Antes de escribir nada y de las tres ramas: cuota, mensualidad y checkout.
    for (const marker of [".update(", "rejectOneTimeChargePayment(", "approveRecurringPayment(", "typedPayment.checkout_intents"]) {
        assert.ok(reviewPayment.indexOf(marker) > guard, marker);
    }
    // /admin lo explica con el mismo texto del servidor y no ofrece el botón.
    assert.ok(api.includes(`throw new Error("${review.CARD_NO_INFORMATION_REQUEST}")`));
    assert.equal(review.canRequestPaymentInformation({ provider: "payphone", status: "pending_review" }), false);
    assert.equal(review.canRequestPaymentInformation({ provider: "manual_bank", status: "pending_review" }), true);
    assert.equal(review.canRequestPaymentInformation(null), false);
    const dialog = readFileSync(new URL("../../src/features/admin/ui/PaymentReviewDialog.tsx", import.meta.url), "utf8");
    assert.match(dialog, /disabled=\{!detail \|\| !isReviewable \|\| !canRequestInfo \|\|/);
    assert.match(dialog, /isReviewable && !canRequestInfo && \(\s*<p[^>]*>\{CARD_NO_INFORMATION_REQUEST\}<\/p>/);
});
