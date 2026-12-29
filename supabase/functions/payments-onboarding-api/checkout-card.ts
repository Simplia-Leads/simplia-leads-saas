// Pagos con tarjeta (Cajita de PayPhone): los avisos a Simplia y el registro de una tarjeta del primer pago (checkout).
// Vive aparte de index.ts para que no siga creciendo (architectureBoundaries). Lo que usa de index.ts llega en
// `CheckoutCardDeps`. docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5 y §6.

import { cleanText, toJson } from "./common.ts";
import type { SupabaseClient, UnknownRecord } from "./common.ts";
import {
    CARD_START_BLOCKING_STATUSES,
    type CardIntentStatus,
    type ClientCardReport,
    type ServerCardCheck,
} from "../_shared/member-card-confirmation.ts";
import {
    PAID_CHECKOUT_STATUSES,
    checkoutCardPaymentStatus,
    decideCheckoutCardConfirmation,
    shouldReportLateDecline,
} from "../_shared/checkout-card-confirmation.ts";

export type CardAlertKind =
    | "verifying"
    | "amount_mismatch"
    | "double_payment"
    | "voided_charge"
    | "undetermined"
    | "competing_review"
    | "closed_checkout"
    | "declined_in_review"
    | "late_decline";

export interface CardAlertCopy {
    subject: string;
    title: string;
    lead: string;
}

/** Avisos de una tarjeta con sesión (mensualidad o segunda cuota del onboarding). */
export const MEMBER_CARD_ALERT_COPY: Partial<Record<CardAlertKind, CardAlertCopy>> = {
    // Codex, PR #171: un pago en revisión deja la cobranza de su cobro en pausa hasta decidirlo. Si PayPhone no lo
    // cobró, hay que rechazarlo; «no hacer nada» la dejaba congelada.
    verifying: {
        subject: "Pago con tarjeta en verificación",
        title: "Verifica este pago en tu panel de PayPhone",
        lead: "El negocio pagó con tarjeta, pero el servidor no pudo confirmarlo con PayPhone. El pago NO está aprobado y la cobranza de ese cobro está en pausa. Búscalo en tu panel de PayPhone: si se cobró, apruébalo en /admin → Pagos; si no se cobró, recházalo ahí, con un comentario para el negocio, o la cobranza seguirá en pausa.",
    },
    amount_mismatch: {
        subject: "Pago con tarjeta con monto distinto",
        title: "El monto que cobró PayPhone no coincide",
        lead: "PayPhone confirmó un pago por un monto distinto al calculado. No se aprobó automáticamente y la cobranza de ese cobro está en pausa. Lo más simple: devuélvelo en tu panel de PayPhone y recházalo en /admin → Pagos, para que el negocio pague el monto correcto.",
    },
    double_payment: {
        subject: "Posible pago doble",
        title: "Posible pago doble: devuelve la tarjeta",
        lead: "El negocio pagó con tarjeta algo que ya estaba pagado. No se aprobó una segunda vez. Si PayPhone lo cobró, devuélvelo en su panel; si en /admin → Pagos sigue «En revisión», recházalo para cerrarlo.",
    },
    voided_charge: {
        subject: "Pago con tarjeta de un cobro anulado",
        title: "Cobro anulado: devuelve la tarjeta",
        lead: "El negocio pagó con tarjeta un cobro que Simplia ya había anulado (tenía abierto el formulario de PayPhone). No se aprobó: devuélvelo en tu panel de PayPhone.",
    },
    competing_review: {
        subject: "Pago con tarjeta y comprobante a la vez",
        title: "Este cobro tiene dos pagos: revisa primero el comprobante",
        lead: "El negocio pagó con tarjeta un cobro que ya tenía un comprobante de transferencia en revisión. El pago con tarjeta NO está aprobado y la cobranza de ese cobro está en pausa. Revisa primero el comprobante: si lo apruebas, devuelve este pago con tarjeta en PayPhone; si lo rechazas, abre este pago desde «Otros pagos de este cobro» en la ventana del comprobante (o en /admin → Pagos, estado «Cancelado») y usa «Reabrir revisión» para revisarlo y aprobarlo.",
    },
    undetermined: {
        subject: "Pago con tarjeta sin respuesta de PayPhone",
        title: "Revisa esta transacción en tu panel de PayPhone",
        lead: "Ni el navegador del negocio ni el servidor recibieron respuesta de PayPhone: no sabemos si se cobró. El pago NO está aprobado. La app reintenta cuando el negocio vuelve a Facturación. Si PayPhone la cobró, búscala en /admin → Pagos (filtra por su estado) y usa «Reabrir revisión» para aprobarla.",
    },
};

/**
 * Avisos de una tarjeta del primer pago (checkout). Quien pagó todavía no tiene cuenta, así que el texto no habla de
 * cobranza ni de la pantalla del negocio: lo que espera la decisión de Simplia es la cuenta nueva o la activación del plan.
 */
export const CHECKOUT_CARD_ALERT_COPY: Partial<Record<CardAlertKind, CardAlertCopy>> = {
    verifying: {
        subject: "Pago con tarjeta en verificación",
        title: "Verifica este pago en tu panel de PayPhone",
        lead: "Pagó con tarjeta el primer pago, pero el servidor no pudo confirmarlo con PayPhone. El pago NO está aprobado: la cuenta no se crea (o el plan no se activa) hasta que lo decidas. Búscalo en tu panel de PayPhone: si se cobró, apruébalo en /admin → Pagos; si no se cobró, recházalo ahí, con un comentario, para que pueda volver a pagar. Si es el fin de una prueba, la prueba queda en revisión y no se borra mientras lo decides.",
    },
    amount_mismatch: {
        subject: "Pago con tarjeta con monto distinto",
        title: "El monto que cobró PayPhone no coincide",
        lead: "PayPhone confirmó un pago del primer pago por un monto distinto al calculado. No se aprobó automáticamente. Lo más simple: devuélvelo en tu panel de PayPhone y recházalo en /admin → Pagos, para que pague el monto correcto.",
    },
    double_payment: {
        subject: "Posible pago doble",
        title: "Posible pago doble: devuelve la tarjeta",
        lead: "Pagó con tarjeta un primer pago que ya estaba pagado (con otra tarjeta, una transferencia o la prueba ya activada). No se aprobó una segunda vez. Si PayPhone lo cobró, devuélvelo en su panel; si en /admin → Pagos sigue «En revisión», recházalo para cerrarlo.",
    },
    closed_checkout: {
        subject: "Pago con tarjeta de un checkout cerrado",
        title: "PayPhone cobró un checkout cancelado o vencido",
        lead: "PayPhone confirmó un pago con tarjeta de un checkout que ya estaba cancelado o vencido (la ventana de pago seguía abierta). No se aprobó solo. Decide en /admin → Pagos: apruébalo si corresponde (crea la cuenta o activa el plan), o recházalo y devuélvelo en tu panel de PayPhone.",
    },
    undetermined: {
        subject: "Pago con tarjeta sin respuesta de PayPhone",
        title: "Revisa esta transacción en tu panel de PayPhone",
        lead: "Ni el navegador de quien pagó ni el servidor recibieron respuesta de PayPhone: no sabemos si se cobró. El pago NO está aprobado. La app reintenta cuando vuelve a la página de su pago. Si PayPhone la cobró, búscala en /admin → Pagos (filtra por su estado) y usa «Reabrir revisión» para aprobarla.",
    },
    declined_in_review: {
        subject: "Pago con tarjeta en verificación que PayPhone no cobró",
        title: "PayPhone dice que este pago no se cobró: recházalo",
        lead: "Este pago con tarjeta estaba en verificación y PayPhone acaba de confirmar que NO se cobró. Recházalo en /admin → Pagos, con un comentario, para que pueda volver a pagar: mientras siga en revisión, el checkout espera tu decisión.",
    },
    late_decline: {
        subject: "Aviso tardío de PayPhone sobre un pago aprobado",
        title: "PayPhone avisa que no se aprobó un pago que ya estaba aprobado",
        lead: "Llegó un aviso de PayPhone que dice que este pago no se aprobó, pero nuestro servidor ya lo había confirmado con PayPhone y está aprobado. No se cambió nada. Míralo en tu panel de PayPhone: si de verdad no se cobró, habla con el negocio antes de tocar su cuenta.",
    },
};

export interface CardAlertParams {
    supabase: SupabaseClient;
    /** «member» (por omisión): tarjeta con sesión, mensualidad o segunda cuota. «checkout»: el primer pago. */
    origin?: "member" | "checkout";
    kind: CardAlertKind;
    businessName: string;
    label: string;
    amountUsd: unknown;
    paymentIntentId: string;
    providerReference: string;
    transactionId: string;
    expectedUsd: unknown;
    confirmedUsd?: unknown;
    /** El otro intento que tiene el cobro en revisión (solo `competing_review`). */
    competingIntentId?: string;
}

/** Lo que el registro de una tarjeta del checkout usa de index.ts. */
export interface CheckoutCardDeps {
    approveCheckoutPayment: (
        supabase: SupabaseClient,
        req: Request,
        payment: UnknownRecord,
        checkout: UnknownRecord,
        opts: { source: string; reviewerUserId?: string | null; internalComment?: string; providerPatch?: UnknownRecord },
    ) => Promise<unknown>;
    cardAlert: (params: CardAlertParams) => Promise<void>;
    toCents: (value: unknown) => number;
    errorMessage: (error: unknown) => string;
    findCheckoutByToken: (supabase: SupabaseClient, token: string) => Promise<UnknownRecord>;
    buildCheckoutDto: (supabase: SupabaseClient, checkout: UnknownRecord, token: string) => Promise<unknown>;
}

/**
 * Cómo se aprobó un pago, en palabras. El aviso «Pago confirmado» decía solo «Fuente: payphone_cajita_client», sin
 * explicar que esa tarjeta no la había comprobado nadie (C2, docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5). Ahora
 * una tarjeta solo se aprueba sola si el servidor la confirmó con PayPhone, y el aviso lo dice.
 */
export const paymentSourceLabel = (source: string) => {
    if (source === "admin_approved") return "Lo aprobó Simplia en /admin.";
    if (source === "zero_total_discount") return "Total $0 por un código de descuento: no hubo cobro.";
    if (source.startsWith("payphone_")) return "PayPhone confirmó el cobro a nuestro servidor: no hace falta revisarlo en su panel.";
    return "";
};

/**
 * C5: con un comprobante de transferencia o una tarjeta en revisión, no se abre otro pago con tarjeta: lo decide Simplia
 * primero. Antes se podía pagar dos veces el mismo checkout (el fin de una prueba retoma el mismo checkout en revisión).
 */
export const assertNoCheckoutPaymentInReview = async (supabase: SupabaseClient, checkoutId: string) => {
    const { data, error } = await supabase.from("payment_intents").select("id")
        .eq("checkout_intent_id", checkoutId)
        .in("status", [...CARD_START_BLOCKING_STATUSES])
        .limit(1);
    if (error) throw new Error(error.message);
    if ((data ?? []).length) throw new Error("Ya hay un pago en revisión para este checkout. Espera a que lo revisemos: te avisamos por correo.");
};

/** Qué pago es, para el aviso a Simplia. */
export const checkoutCardLabel = (checkout: UnknownRecord) =>
    cleanText(checkout.checkout_kind) === "trial_conversion" ? "fin de la prueba gratuita (primer pago)" : "primer pago (suscripción nueva)";

/**
 * Mientras Simplia verifica una tarjeta, el checkout queda «En revisión». Si es el fin de una prueba, la prueba también
 * (`submit_trial_payment_for_review`, que acepta la tarjeta desde la migración 20261229120000): así no se borra mientras se
 * decide, el negocio sigue entrando y la app no le vuelve a pedir que pague (C2).
 */
export const holdCheckoutForCardReview = async (supabase: SupabaseClient, checkout: UnknownRecord, paymentIntentId: string) => {
    if (cleanText(checkout.checkout_kind) === "trial_conversion") {
        const { error } = await supabase.rpc("submit_trial_payment_for_review", {
            p_checkout_id: cleanText(checkout.id),
            p_payment_intent_id: paymentIntentId,
        });
        // La tarjeta ya quedó en revisión y Simplia recibe el aviso: si la prueba no se pudo marcar, solo se registra.
        if (error) console.error(`No se pudo dejar en revisión la prueba del checkout ${cleanText(checkout.id)}:`, error.message);
        return;
    }
    const { error } = await supabase.from("checkout_intents")
        .update({ status: "pending_review" })
        .eq("id", cleanText(checkout.id))
        .not("status", "in", "(approved,converted)");
    if (error) throw new Error(error.message);
};

/**
 * Registra un pago con tarjeta del checkout con la regla `decideCheckoutCardConfirmation`
 * (docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5, C2 a C5). Lo usan el retorno de la Cajita (`confirmPayphoneCajita`)
 * y la reconciliación con PayPhone (`reconcilePayphoneTransaction`). Devuelve lo que ve quien pagó: `approved`,
 * `verifying`, `already_paid`, `canceled` o `undetermined` (con este último, el navegador conserva el retorno y reintenta).
 *
 * Toda escritura exige que el pago siga en el estado que se leyó: dos retornos de la misma tarjeta pueden correr a la vez
 * (recargar la página), y el que llega tarde no pisa lo que el otro acaba de decidir. Si fue una aprobación, la respeta.
 */
export const settleCheckoutCardPayment = async (
    deps: CheckoutCardDeps,
    supabase: SupabaseClient,
    req: Request,
    params: {
        payment: UnknownRecord;
        checkout: UnknownRecord;
        transactionId: string;
        server: ServerCardCheck;
        client: ClientCardReport;
        evidence: UnknownRecord;
        source: string;
    },
): Promise<string> => {
    const { payment, checkout, server } = params;
    const paymentIntentId = cleanText(payment.id);
    const checkoutId = cleanText(checkout.id);
    const organizationId = cleanText(checkout.organization_id);
    const trialConversion = cleanText(checkout.checkout_kind) === "trial_conversion";
    const readStatus = cleanText(payment.status);
    const metadata = (payment.metadata as UnknownRecord | undefined) ?? {};
    const transactionId = cleanText(params.transactionId) || cleanText(payment.external_transaction_id);

    let trialAlreadyConverted = false;
    if (trialConversion && organizationId && readStatus !== "approved") {
        const { data: trial, error: trialError } = await supabase.from("organization_trials").select("status")
            .eq("organization_id", organizationId)
            .maybeSingle();
        if (trialError) throw new Error(trialError.message);
        trialAlreadyConverted = cleanText((trial as UnknownRecord | null)?.status) === "converted";
    }
    const decision = decideCheckoutCardConfirmation({
        intentStatus: readStatus as CardIntentStatus,
        expectedCents: deps.toCents(payment.total_amount_usd),
        server,
        client: params.client,
        checkoutStatus: cleanText(checkout.status),
        otherPaymentApproved: await otherApprovedCheckoutPayment(supabase, checkoutId, paymentIntentId),
        trialAlreadyConverted,
        knownAmountMismatch: metadata.amount_mismatch === true,
        knownDoublePayment: metadata.possible_double_payment === true,
        knownDeclinedInReview: metadata.payphone_declined_in_review === true,
        knownClosedCheckoutCapture: metadata.closed_checkout_capture === true,
    });

    const evidence = { ...params.evidence, transaction_id: transactionId, confirmed_at: new Date().toISOString() };
    const confirmedUsd = server.reachable ? server.amountCents / 100 : undefined;
    const writeIntent = async (patch: UnknownRecord) => {
        const { data, error: writeError } = await supabase.from("payment_intents").update({
            ...(transactionId ? { external_transaction_id: transactionId } : {}),
            ...patch,
        } as never).eq("id", paymentIntentId).eq("status", readStatus).select("id");
        if (writeError) throw new Error(writeError.message);
        return (data ?? []).length > 0;
    };
    /** Otro retorno de esta tarjeta cambió el pago: si lo aprobó, se respeta; si no, el navegador reintenta con lo nuevo. */
    const afterConcurrentChange = async () => {
        const { data, error: readError } = await supabase.from("payment_intents").select("status").eq("id", paymentIntentId).maybeSingle();
        if (readError) throw new Error(readError.message);
        if (cleanText((data as UnknownRecord | null)?.status) === "approved") return "approved";
        throw Object.assign(new Error("Este pago con tarjeta se está registrando en otra pestaña. Reintenta en unos segundos."), { status: 409 });
    };
    const alert = (kind: CardAlertKind, alertConfirmedUsd?: number) => deps.cardAlert({
        supabase,
        origin: "checkout",
        kind,
        businessName: cleanText(checkout.business_name),
        label: checkoutCardLabel(checkout),
        amountUsd: payment.total_amount_usd,
        paymentIntentId,
        providerReference: cleanText(payment.provider_reference),
        transactionId,
        expectedUsd: payment.total_amount_usd,
        confirmedUsd: alertConfirmedUsd,
    });
    // La tarjeta se cobró, pero el checkout ya estaba pagado: no se aprueba. Queda con su evidencia y la marca, y Simplia
    // la devuelve (avisada una sola vez).
    const recordDoublePayment = async (notify: boolean, baseMetadata: UnknownRecord) => {
        const written = await writeIntent({
            ...(["created", "awaiting_payment"].includes(readStatus) ? { status: "canceled" } : {}),
            metadata: toJson({ ...baseMetadata, possible_double_payment: true }),
        });
        if (!written) return await afterConcurrentChange();
        if (notify) await alert("double_payment", confirmedUsd);
        return checkoutCardPaymentStatus("possible_double_payment");
    };

    switch (decision.outcome) {
        case "already_approved":
            return "approved";
        case "approve": {
            const approveMetadata = toJson({ ...metadata, ...evidence, verified_by: "server" });
            const approvedAt = new Date().toISOString();
            if (trialConversion) {
                // La conversión bloquea la prueba y decide sola si ya se convirtió (approve_trial_conversion_payment).
                if (!(await writeIntent({ metadata: approveMetadata }))) return await afterConcurrentChange();
            } else if (!(await writeIntent({ status: "approved", approved_at: approvedAt, rejected_at: null, metadata: approveMetadata }))) {
                // El «aprobado» se reclama antes de crear la cuenta: dos retornos de la misma tarjeta no la aprueban dos veces.
                return await afterConcurrentChange();
            }
            try {
                await deps.approveCheckoutPayment(supabase, req, {
                    ...payment,
                    ...(trialConversion ? {} : { status: "approved", approved_at: approvedAt }),
                    external_transaction_id: transactionId,
                    metadata: approveMetadata,
                }, checkout, {
                    source: params.source,
                    reviewerUserId: null,
                    internalComment: `Pago con tarjeta verificado por el servidor con PayPhone. Tx ${transactionId}.`,
                    providerPatch: { external_transaction_id: transactionId, metadata: approveMetadata },
                });
            } catch (approveError) {
                // Otro pago convirtió la prueba mientras se le preguntaba a PayPhone: es un pago doble, no un error para el
                // cliente (la conversión responde «La prueba ya fue convertida con otro pago»).
                if (!trialConversion || !deps.errorMessage(approveError).includes("ya fue convertida con otro pago")) throw approveError;
                return await recordDoublePayment(metadata.possible_double_payment !== true, { ...metadata, ...evidence });
            }
            return "approved";
        }
        case "amount_mismatch":
        case "verifying":
        case "closed_checkout": {
            const mismatch = decision.outcome === "amount_mismatch";
            const closedCheckout = decision.outcome === "closed_checkout";
            const reviewMetadata = mismatch
                ? { ...metadata, ...evidence, verified_by: "none", amount_mismatch: true, confirmed_amount_cents: server.reachable ? server.amountCents : null }
                : closedCheckout
                    ? { ...metadata, ...evidence, verified_by: "server", closed_checkout_capture: true }
                    : { ...metadata, ...evidence, verified_by: "browser", ...(decision.outcome === "verifying" && decision.revive ? { revived_from: readStatus } : {}) };
            const written = await writeIntent({
                status: "pending_review",
                rejected_at: null,
                metadata: toJson(reviewMetadata),
                ...(trialConversion && organizationId ? { organization_id: organizationId } : {}),
            });
            if (!written) return await afterConcurrentChange();
            // El aviso a Simplia sale antes de dejar el checkout en revisión, y la marca `card_review_held` se escribe solo
            // cuando quedó hecho: si eso falla, Simplia ya sabe del pago y el reintento repara el checkout. Antes el
            // reintento lo saltaba porque el pago ya estaba «en revisión» (Codex, PR #179).
            if (decision.notify) await alert(decision.outcome, mismatch || closedCheckout ? confirmedUsd : undefined);
            if (metadata.card_review_held !== true) {
                await holdCheckoutForCardReview(supabase, checkout, paymentIntentId);
                const { error: heldError } = await supabase.from("payment_intents")
                    .update({ metadata: toJson({ ...reviewMetadata, card_review_held: true }) } as never)
                    .eq("id", paymentIntentId)
                    .eq("status", "pending_review");
                if (heldError) throw new Error(heldError.message);
            }
            return "verifying";
        }
        case "possible_double_payment":
            return await recordDoublePayment(decision.notify, { ...metadata, ...evidence });
        case "declined_in_review": {
            if (!(await writeIntent({ metadata: toJson({ ...metadata, ...evidence, payphone_declined_in_review: true }) }))) {
                return await afterConcurrentChange();
            }
            if (decision.notify) await alert("declined_in_review");
            return "verifying";
        }
        case "canceled": {
            const written = await writeIntent({
                status: "canceled",
                rejected_at: new Date().toISOString(),
                metadata: toJson({ ...metadata, ...evidence, verified_by: server.reachable ? "server" : "browser" }),
            });
            if (!written) return await afterConcurrentChange();
            return "canceled";
        }
        // Un checkout no se anula como un cobro único: la regla no devuelve `voided_target` aquí.
        case "voided_target":
        case "closed":
            return "canceled";
        case "undetermined": {
            // Nadie supo qué pasó. Si el Confirm del navegador llegó y solo se perdió la respuesta, la tarjeta ya se cobró:
            // se guarda la evidencia (número de transacción, que deja usar «Reabrir revisión») y se avisa a Simplia una
            // sola vez. El navegador conserva el retorno y reintenta (C3).
            const firstTime = metadata.undetermined_return !== true;
            if (!(await writeIntent({ metadata: toJson({ ...metadata, ...evidence, undetermined_return: true }) }))) {
                return await afterConcurrentChange();
            }
            if (firstTime) await alert("undetermined");
            return "undetermined";
        }
    }
};

/**
 * C5: ¿este checkout ya tiene otro pago aprobado? Un checkout se paga una sola vez: con otra tarjeta o una transferencia
 * aprobada, este pago no se aprueba (lo usan el registro de la tarjeta y la revisión en /admin).
 */
export const otherApprovedCheckoutPayment = async (supabase: SupabaseClient, checkoutId: string, paymentIntentId: string) => {
    const { data, error } = await supabase.from("payment_intents").select("id")
        .eq("checkout_intent_id", checkoutId)
        .eq("status", "approved")
        .neq("id", paymentIntentId)
        .limit(1);
    if (error) throw new Error(error.message);
    return (data ?? []).length > 0;
};

/**
 * Pagar por transferencia con un pago con tarjeta abierto (C5). Una tarjeta en verificación la decide Simplia primero:
 * pagar también por transferencia sería pagar dos veces. Cuenta cualquier tarjeta del checkout, no solo la última: una
 * ventana vieja que sí se cobró vuelve a revisión aunque después se haya abierto otra (Codex, PR #179). Una ventana de
 * tarjeta que nunca se cobró le cede el lugar a la transferencia: antes la transferencia la reusaba y el comprobante
 * quedaba colgado de un pago con tarjeta (si la tarjeta se cobró igual, su retorno la rescata). Devuelve si el pago
 * abierto, el más nuevo, era una tarjeta.
 */
export const releaseCardForTransfer = async (supabase: SupabaseClient, checkoutId: string, current: UnknownRecord | null) => {
    const { data: inReview, error: reviewError } = await supabase.from("payment_intents").select("id")
        .eq("checkout_intent_id", checkoutId)
        .eq("provider", "payphone")
        .in("status", [...CARD_START_BLOCKING_STATUSES])
        .limit(1);
    if (reviewError) throw new Error(reviewError.message);
    if ((inReview ?? []).length) {
        throw new Error("Tu pago con tarjeta está en verificación. Espera a que lo revisemos antes de pagar por transferencia: te avisamos por correo.");
    }
    if (!current || cleanText(current.provider) !== "payphone") return false;
    const currentStatus = cleanText(current.status);
    if (["created", "awaiting_payment"].includes(currentStatus)) {
        const { error } = await supabase.from("payment_intents")
            .update({ status: "canceled" })
            .eq("id", cleanText(current.id))
            .in("status", ["created", "awaiting_payment"]);
        if (error) throw new Error(error.message);
    }
    return true;
};

/**
 * C5 (§3.11): un «no aprobado» tardío de PayPhone no toca una aprobación que nuestro servidor confirmó con PayPhone. Se
 * avisa a Simplia una sola vez para que lo mire en su panel.
 */
export const reportLateCheckoutDecline = async (
    deps: CheckoutCardDeps,
    supabase: SupabaseClient,
    params: { payment: UnknownRecord; checkout: UnknownRecord; reported?: { statusCode?: unknown; transactionStatus?: unknown }; transactionId: string },
) => {
    const { payment, checkout } = params;
    const metadata = (payment.metadata as UnknownRecord | undefined) ?? {};
    if (!shouldReportLateDecline({ intentStatus: cleanText(payment.status), reported: params.reported, alreadyReported: metadata.late_decline_reported === true })) return;
    const paymentIntentId = cleanText(payment.id);
    const { error } = await supabase.from("payment_intents")
        .update({ metadata: toJson({ ...metadata, late_decline_reported: true, late_decline_report: params.reported ?? {} }) } as never)
        .eq("id", paymentIntentId)
        .eq("status", "approved");
    if (error) throw new Error(error.message);
    await deps.cardAlert({
        supabase,
        origin: "checkout",
        kind: "late_decline",
        businessName: cleanText(checkout.business_name),
        label: checkoutCardLabel(checkout),
        amountUsd: payment.total_amount_usd,
        paymentIntentId,
        providerReference: cleanText(payment.provider_reference),
        transactionId: cleanText(payment.external_transaction_id) || params.transactionId,
        expectedUsd: payment.total_amount_usd,
    });
};

/** El estado del checkout para la página de quien pagó, si el retorno trae su token y el token es de ESE checkout. */
export const checkoutDtoForReturn = async (deps: CheckoutCardDeps, supabase: SupabaseClient, token: string, checkoutId: string) => {
    if (!token) return null;
    try {
        const fresh = await deps.findCheckoutByToken(supabase, token);
        return cleanText(fresh.id) === checkoutId ? await deps.buildCheckoutDto(supabase, fresh, token) : null;
    } catch (dtoError) {
        // El pago ya quedó registrado: un enlace vencido no debe hacer creer al navegador que falló (reintentaría sin fin).
        console.error("confirm_payphone_cajita: no se pudo armar el estado del checkout:", deps.errorMessage(dtoError));
        return null;
    }
};

/**
 * ¿El checkout ya está pagado con OTRO pago? Cerrar un pago repetido (una tarjeta que llegó cuando ya había otro pago
 * aprobado, o con la prueba ya activada) no debe bajar el checkout: «rechazado» bloquearía crear la cuenta de quien sí
 * pagó (Codex, PR #179). Lo usa el rechazo en /admin; «Reabrir revisión» lo cuida en su función SQL (20261229121000).
 */
export const checkoutPaidByAnotherPayment = async (supabase: SupabaseClient, checkout: UnknownRecord, paymentIntentId: string) => {
    if (PAID_CHECKOUT_STATUSES.includes(cleanText(checkout.status))) return true;
    if (await otherApprovedCheckoutPayment(supabase, cleanText(checkout.id), paymentIntentId)) return true;
    if (cleanText(checkout.checkout_kind) !== "trial_conversion" || !cleanText(checkout.organization_id)) return false;
    const { data, error } = await supabase.from("organization_trials").select("status")
        .eq("organization_id", cleanText(checkout.organization_id))
        .maybeSingle();
    if (error) throw new Error(error.message);
    return cleanText((data as UnknownRecord | null)?.status) === "converted";
};

/**
 * El correo a quien pagó cuando Simplia rechaza su pago o le pide información. Una tarjeta rechazada no tiene comprobante
 * que corregir: se vuelve a pagar, con tarjeta o por transferencia (a una tarjeta no se le pide información).
 */
export const checkoutReviewEmailCopy = (input: {
    status: "rejected" | "requires_information";
    cardPayment: boolean;
    businessName: string;
    visibleComment: string;
}) => {
    if (input.status === "requires_information") {
        return {
            subject: "Necesitamos información para validar tu pago",
            title: "Necesitamos información adicional",
            paragraphsHtml: [
                `Revisamos el comprobante de <strong>${input.businessName}</strong>.`,
                input.visibleComment || "Por favor revisa la observación y vuelve a subir la información solicitada.",
            ],
        };
    }
    if (input.cardPayment) {
        return {
            subject: "No pudimos aprobar tu pago con tarjeta",
            title: "No pudimos aprobar tu pago con tarjeta",
            paragraphsHtml: [
                `Revisamos el pago con tarjeta de <strong>${input.businessName}</strong> y no pudimos aprobarlo.`,
                input.visibleComment || "PayPhone no confirmó el cobro de tu tarjeta.",
                "Puedes volver a pagar con tarjeta o por transferencia desde el enlace de este correo.",
            ],
        };
    }
    return {
        subject: "No pudimos validar tu comprobante",
        title: "No pudimos validar tu comprobante",
        paragraphsHtml: [
            `Revisamos el comprobante de <strong>${input.businessName}</strong>.`,
            input.visibleComment || "Por favor revisa la observación y vuelve a subir la información solicitada.",
        ],
    };
};
