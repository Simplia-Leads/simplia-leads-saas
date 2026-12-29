// Qué hacer con un pago con tarjeta (Cajita de PayPhone) del primer pago: el /checkout de quien se suscribe o termina
// su prueba. Lo deciden dos caminos con la misma regla: el retorno del navegador (`confirm_payphone_cajita`) y la
// reconciliación con PayPhone (su aviso automático o Simplia desde /admin).
//
// Es la regla de la tarjeta con sesión (`decideMemberCardConfirmation`), con lo propio del checkout
// (docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5, C2 a C5):
//   - Solo se aprueba sola la tarjeta que el SERVIDOR confirmó con PayPhone, por el monto exacto. Lo que dice el
//     navegador nunca alcanza: queda «en verificación» y Simplia lo decide (C2). Un monto distinto tampoco (C4).
//   - Un checkout que ya tiene otro pago aprobado (otra tarjeta, una transferencia, o la prueba ya convertida) no se
//     aprueba dos veces: se marca y se avisa una vez para devolver la tarjeta (C5).
//   - Un checkout cancelado o vencido ya no acepta pagos nuevos: si una ventana que seguía abierta se cobró, no se
//     aprueba sola; queda en verificación para que Simplia decida.
//   - Una tarjeta que Simplia rechazó no vuelve sola a revisión: su decisión manda. Solo la aprueba una confirmación del
//     servidor con PayPhone por el monto exacto, igual que en la tarjeta con sesión: ese dinero sí entró.
//   - Si la tarjeta estaba en verificación y PayPhone responde después que no se cobró, no se cancela sola: el
//     checkout (y la prueba) quedaron en revisión, así que se avisa a Simplia para que la rechace.

import {
    decideMemberCardConfirmation,
    clientCardReportFrom,
    type CardConfirmationOutcome,
    type CardIntentStatus,
    type ClientCardReport,
    type ServerCardCheck,
} from "./member-card-confirmation.ts";

export type CheckoutCardOutcome =
    | CardConfirmationOutcome
    // La tarjeta estaba en verificación y PayPhone confirmó que no se cobró: Simplia la rechaza.
    | { outcome: "declined_in_review"; notify: boolean }
    // PayPhone confirmó el cobro, pero el checkout ya estaba cancelado o vencido: Simplia decide si lo aprueba.
    | { outcome: "closed_checkout"; notify: boolean };

/** Un checkout que ya no acepta pagos nuevos (`prepare_payphone_cajita` y la transferencia los rechazan). */
export const CLOSED_CHECKOUT_STATUSES: readonly string[] = ["canceled", "expired"];

/** Un checkout ya pagado: `approveCheckoutPayment` lo deja `approved` y crear la cuenta, `converted`. */
export const PAID_CHECKOUT_STATUSES: readonly string[] = ["approved", "converted"];

export const decideCheckoutCardConfirmation = (input: {
    intentStatus: CardIntentStatus;
    expectedCents: number;
    server: ServerCardCheck;
    client: ClientCardReport;
    checkoutStatus: string;
    /** Otro pago de este checkout ya está aprobado (otra tarjeta o una transferencia). */
    otherPaymentApproved: boolean;
    /** Es el fin de una prueba y la prueba ya se convirtió con otro pago (quizá desde otro checkout). */
    trialAlreadyConverted?: boolean;
    /** El intento ya quedó marcado `amount_mismatch` en una llamada anterior. */
    knownAmountMismatch?: boolean;
    /** El intento ya quedó marcado `possible_double_payment` en una llamada anterior. */
    knownDoublePayment?: boolean;
    /** Ya se avisó que PayPhone dice que esta tarjeta en verificación no se cobró. */
    knownDeclinedInReview?: boolean;
    /**
     * El intento ya quedó marcado `closed_checkout_capture`: PayPhone lo cobró con el checkout cerrado. Al pasarlo a
     * revisión el checkout quedó «en revisión», así que un reintento ya no lo ve cerrado; la marca lo sostiene hasta que
     * Simplia decida (Codex, PR #179).
     */
    knownClosedCheckoutCapture?: boolean;
}): CheckoutCardOutcome => {
    const { intentStatus } = input;
    const paidElsewhere = input.otherPaymentApproved
        || input.trialAlreadyConverted === true
        || (PAID_CHECKOUT_STATUSES.includes(input.checkoutStatus) && intentStatus !== "approved");
    const decision = decideMemberCardConfirmation({
        intentStatus,
        expectedCents: input.expectedCents,
        server: input.server,
        client: input.client,
        knownAmountMismatch: input.knownAmountMismatch,
        targetAlreadyPaid: paidElsewhere,
        knownDoublePayment: input.knownDoublePayment,
    });

    // Simplia ya decidió esta tarjeta (la rechazó en /admin): un retorno o un aviso tardío no la reabre por lo que diga
    // el navegador. Si se cobró y el servidor no lo puede comprobar, Simplia la reabre a mano («Reabrir revisión»).
    if (intentStatus === "rejected" && (decision.outcome === "verifying" || decision.outcome === "amount_mismatch")) {
        return { outcome: "closed" };
    }
    if (decision.outcome === "approve" && (CLOSED_CHECKOUT_STATUSES.includes(input.checkoutStatus) || input.knownClosedCheckoutCapture)) {
        return { outcome: "closed_checkout", notify: intentStatus !== "pending_review" && !input.knownClosedCheckoutCapture };
    }
    if (decision.outcome === "canceled" && intentStatus === "pending_review") {
        return { outcome: "declined_in_review", notify: !input.knownDeclinedInReview };
    }
    return decision;
};

/**
 * PayPhone manda su aviso automático al AUTORIZAR, aunque después reverse el pago (tx 89253927, julio): por eso nunca se
 * aprueba con él. Al revés, si avisa que NO se aprobó un pago que nuestro servidor ya aprobó (lo confirmó con PayPhone),
 * no se toca la aprobación: se avisa a Simplia una sola vez para que lo mire en su panel (C5, §3.11).
 */
export const shouldReportLateDecline = (input: {
    intentStatus: string;
    reported: { statusCode?: unknown; transactionStatus?: unknown } | null | undefined;
    alreadyReported: boolean;
}): boolean =>
    input.intentStatus === "approved"
    && !input.alreadyReported
    && Boolean(input.reported)
    && clientCardReportFrom(input.reported ?? {}) === "declined";

/** Lo que ve quien pagó, según cómo terminó su pago con tarjeta (el `paymentStatus` de la respuesta). */
export const checkoutCardPaymentStatus = (outcome: CheckoutCardOutcome["outcome"]): string => {
    switch (outcome) {
        case "already_approved":
        case "approve":
            return "approved";
        case "amount_mismatch":
        case "verifying":
        case "declined_in_review":
        case "closed_checkout":
            return "verifying";
        case "possible_double_payment":
            return "already_paid";
        case "undetermined":
            return "undetermined";
        case "voided_target":
        case "canceled":
        case "closed":
            return "canceled";
    }
};
