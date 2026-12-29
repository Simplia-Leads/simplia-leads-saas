// Qué hacer cuando un miembro vuelve de pagar con tarjeta (Cajita de PayPhone) en /ajustes/facturacion.
//
// Es una función pura para que la regla se pruebe sin red. Principios:
//   - Solo se aprueba solo (sin revisión humana) lo que el SERVIDOR confirmó con PayPhone y por el monto exacto
//     que el servidor calculó. Lo que el navegador dice (`approved`) nunca alcanza por sí mismo para aprobar.
//   - Un monto distinto al esperado jamás se aprueba: queda marcado y Simplia lo revisa.
//   - Si el servidor no pudo preguntar (red o geo-bloqueo) y el navegador dice «aprobado», no se rechaza ni se
//     aprueba: queda «en verificación» hasta que Simplia compare con su panel de PayPhone.
//   - Un cobro que Simplia anuló nunca se aprueba: si la tarjeta se cobró igual (el formulario seguía abierto), se
//     guarda la evidencia y se avisa una vez para devolverla.
//   - Repetir el retorno (doble clic, recargar) no repite avisos ni cambia nada.

export type ClientCardReport = "approved" | "declined" | "unknown";

export type ServerCardCheck =
    | { reachable: false }
    | { reachable: true; approved: boolean; amountCents: number };

export type CardIntentStatus =
    | "created"
    | "awaiting_payment"
    | "proof_uploaded"
    | "pending_review"
    | "approved"
    | "rejected"
    | "requires_information"
    | "canceled"
    | "expired";

export type CardConfirmationOutcome =
    | { outcome: "already_approved" }
    | { outcome: "approve" }
    | { outcome: "amount_mismatch"; notify: boolean }
    // `revive`: el intento estaba cerrado (canceled/expired/rejected) y vuelve a «en verificación».
    | { outcome: "verifying"; notify: boolean; revive: boolean }
    // El cobro ya estaba pagado por otra vía y PayPhone (o el navegador) dice que también se cobró la tarjeta.
    | { outcome: "possible_double_payment"; notify: boolean }
    // Simplia anuló el cobro y PayPhone (o el navegador) dice que la tarjeta se cobró igual: hay que devolverla.
    | { outcome: "voided_target"; notify: boolean }
    | { outcome: "canceled"; reason: "payphone_declined" | "client_declined" }
    | { outcome: "undetermined" }
    | { outcome: "closed" };

/** PayPhone redondea a centavos; se tolera 1 centavo, igual que el checkout inicial. */
export const CARD_AMOUNT_TOLERANCE_CENTS = 1;

export const amountsMatch = (confirmedCents: number, expectedCents: number) =>
    Number.isFinite(confirmedCents)
    && Number.isFinite(expectedCents)
    && Math.abs(confirmedCents - expectedCents) <= CARD_AMOUNT_TOLERANCE_CENTS;

export const decideMemberCardConfirmation = (input: {
    intentStatus: CardIntentStatus;
    expectedCents: number;
    server: ServerCardCheck;
    client: ClientCardReport;
    /** El intento ya quedó marcado `amount_mismatch` en una llamada anterior. */
    knownAmountMismatch?: boolean;
    /** El cobro o la mensualidad de este intento ya está pagado por otra vía (transferencia aprobada, otro intento). */
    targetAlreadyPaid?: boolean;
    /** El intento ya quedó marcado `possible_double_payment` en una llamada anterior. */
    knownDoublePayment?: boolean;
    /** Simplia anuló el cobro de este intento (`void_one_time_charge`): nada puede aprobarlo. */
    targetVoided?: boolean;
    /** El intento ya quedó marcado `voided_target_payment` en una llamada anterior. */
    knownVoidedCapture?: boolean;
}): CardConfirmationOutcome => {
    const { intentStatus, server, client } = input;
    if (intentStatus === "approved") return { outcome: "already_approved" };
    const capturedEvidence = server.reachable ? server.approved : client === "approved";

    // Anular no cierra un formulario de PayPhone ya abierto: el negocio puede pagar después. La aprobación rechaza un
    // cobro anulado y «Reabrir revisión» también, así que esa tarjeta no tiene adónde ir: se avisa una vez para
    // devolverla, en vez de reintentar para siempre (Codex, PR #167). Sin indicios de cobro sigue como cualquier retorno.
    if (input.targetVoided && capturedEvidence) return { outcome: "voided_target", notify: !input.knownVoidedCapture };

    const alreadyWaiting = intentStatus === "pending_review";
    if (input.knownAmountMismatch) return { outcome: "amount_mismatch", notify: false };

    // Lo cobrado en la tarjeta nunca se aprueba dos veces: si el cobro ya estaba pagado y hay indicios de que la
    // tarjeta también se cobró, se avisa a Simplia (una sola vez) para que la devuelva.
    if (input.targetAlreadyPaid && capturedEvidence) {
        return { outcome: "possible_double_payment", notify: !input.knownDoublePayment };
    }
    const closed = ["canceled", "expired", "rejected"].includes(intentStatus);

    if (server.reachable) {
        if (server.approved) {
            return amountsMatch(server.amountCents, input.expectedCents)
                ? { outcome: "approve" }
                : { outcome: "amount_mismatch", notify: !alreadyWaiting };
        }
        // PayPhone dice que no se cobró: se cancela y el negocio puede intentar de nuevo.
        if (closed) return { outcome: "closed" };
        return { outcome: "canceled", reason: "payphone_declined" };
    }

    // El servidor no pudo preguntar.
    // El negocio pudo abrir dos ventanas de pago y pagar en la primera: el intento ya cerrado no es motivo para
    // perder el dinero. Vuelve a «en verificación» y se avisa una vez, con el número de transacción. Si tampoco el
    // navegador tuvo respuesta, nadie sabe si PayPhone cobró: queda indeterminado (evidencia, aviso y reintento),
    // igual que con un intento abierto. Solo un rechazo de PayPhone al navegador lo deja cerrado (Codex, PR #167).
    if (closed) {
        if (client === "approved") return { outcome: "verifying", notify: true, revive: true };
        return client === "declined" ? { outcome: "closed" } : { outcome: "undetermined" };
    }
    if (alreadyWaiting) return { outcome: "verifying", notify: false, revive: false };
    if (client === "approved") return { outcome: "verifying", notify: true, revive: false };
    if (client === "declined") return { outcome: "canceled", reason: "client_declined" };
    return { outcome: "undetermined" };
};

/**
 * Lo que respondió PayPhone al servidor. La transacción debe ser la de ESTE intento: una anterior ya aprobada,
 * enviada con la referencia de un cobro nuevo, no puede pagarlo.
 */
export const serverCardCheckFrom = (
    confirm: { statusCode?: unknown; transactionStatus?: unknown; amount?: unknown; clientTransactionId?: unknown },
    expectedReference: string,
): ServerCardCheck => {
    const status = String(confirm.transactionStatus ?? "").trim().toLowerCase();
    const reference = String(confirm.clientTransactionId ?? "").trim();
    const approved = Number(confirm.statusCode) === 3 || status === "approved";
    return {
        reachable: true,
        approved: approved && (!reference || reference === expectedReference),
        amountCents: Number(confirm.amount) || 0,
    };
};

/** Lo que el navegador reporta a partir de los campos de la URL de retorno de la Cajita. */
export const clientCardReportFrom = (input: { statusCode?: unknown; transactionStatus?: unknown }): ClientCardReport => {
    const statusCode = Number(input.statusCode);
    const status = String(input.transactionStatus ?? "").trim().toLowerCase();
    if (statusCode === 3 || status === "approved") return "approved";
    if (statusCode === 2 || status === "canceled" || status === "cancelled" || status === "rejected" || status === "declined") {
        return "declined";
    }
    return "unknown";
};

/**
 * El negocio elige «Pagar por transferencia» con un pago ya abierto para ese cobro:
 *   - una transferencia abierta se reusa;
 *   - una ventana de tarjeta que nunca se cobró se cancela y la reemplaza la transferencia (si no, el comprobante
 *     quedaría colgado de un pago con tarjeta y se rechazaría; si la tarjeta se pagó igual, su retorno la rescata);
 *   - un pago con tarjeta en verificación bloquea la transferencia hasta que Simplia lo revise.
 */
export type TransferStartPlan = "create" | "reuse_transfer" | "replace_card" | "card_in_review";

export const UNPAID_CARD_INTENT_STATUSES: readonly CardIntentStatus[] = ["created", "awaiting_payment", "requires_information", "rejected"];

/**
 * Un pago ya en revisión (un comprobante o una tarjeta sin confirmar) impide empezar otro con tarjeta: lo decide Simplia.
 * Cualquier otro intento abierto (`UNPAID_CARD_INTENT_STATUSES`) lo cancela y lo reemplaza la tarjeta nueva; las dos
 * listas cubren todos los estados abiertos del índice único de un pago por cobro. La pantalla repite esta lista
 * (`blocksNewCardPayment`, src/features/billing/model/memberPaymentNotice.ts) para no esconder un botón que el servidor
 * acepta ni ofrecer uno que rechaza (Codex, PR #167).
 */
export const CARD_START_BLOCKING_STATUSES: readonly CardIntentStatus[] = ["proof_uploaded", "pending_review"];

export const transferStartPlan = (open: { provider?: unknown; status?: unknown } | null): TransferStartPlan => {
    if (!open) return "create";
    if (String(open.provider ?? "") === "manual_bank") return "reuse_transfer";
    return (UNPAID_CARD_INTENT_STATUSES as readonly string[]).includes(String(open.status ?? "")) ? "replace_card" : "card_in_review";
};

/**
 * Un pago con tarjeta que PayPhone pudo haber cobrado no pudo pasar a revisión porque otro intento ocupa ese cobro
 * (los índices únicos `payment_intents_*open*` permiten uno abierto por cobro). Pasa cuando el negocio abrió la tarjeta,
 * después empezó otro pago (otra ventana o una transferencia) y al final la primera tarjeta sí se cobró.
 *   - Los intentos sin nada pagado (los mismos que reemplaza una ventana de tarjeta nueva) se cancelan y la tarjeta
 *     cobrada pasa a revisión.
 *   - Un intento con un comprobante en revisión (`proof_uploaded`/`pending_review`) no se toca: lo decide Simplia.
 *     La tarjeta guarda su evidencia, el cobro queda en pausa y, si Simplia rechaza ese comprobante, reabre la
 *     tarjeta desde /admin («Reabrir revisión», `admin_reopen_payment_review_state`).
 */
export interface CompetingIntent {
    id: string;
    status: string;
}

export const cardReviewConflictPlan = (competitors: readonly CompetingIntent[]) => {
    const replaceable = UNPAID_CARD_INTENT_STATUSES as readonly string[];
    return {
        replace: competitors.filter((intent) => replaceable.includes(intent.status)).map((intent) => intent.id),
        blocking: competitors.find((intent) => !replaceable.includes(intent.status)) ?? null,
    };
};
