export interface CardPaymentReviewNotes {
    /** Pago con tarjeta que el servidor no pudo confirmar con PayPhone: Simplia debe verlo en su panel. */
    unconfirmedCard: boolean;
    transactionId: string;
    warnings: string[];
}

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());

export const PAYPHONE_PANEL_WARNING = 'Verifica este pago en tu panel de PayPhone antes de aprobar.';

/**
 * Codex, PR #171: un pago en revisión deja la cobranza de su cobro en pausa (`holdTargetForReview`). Si PayPhone no lo
 * cobró, «no hacer nada» la dejaba congelada: hay que rechazarlo.
 */
export const PAYPHONE_NOT_CHARGED_HINT = 'Si PayPhone no lo cobró, recházalo: mientras siga en revisión, la cobranza de este cobro queda en pausa.';

/**
 * Codex, PR #169: una tarjeta no admite «Pedir info». No hay comprobante que corregir, y el negocio no tendría cómo
 * responder: Facturación solo sube comprobantes de transferencia, y subir uno cancelaba la tarjeta y abría una
 * transferencia. Se mira en el panel de PayPhone y se aprueba o se rechaza. Copia exacta del error de `reviewPayment`
 * (payments-onboarding-api), comparada en oneTimeChargeUi.test.mjs.
 */
export const CARD_NO_INFORMATION_REQUEST = 'Un pago con tarjeta no admite «Pedir info»: míralo en el panel de PayPhone y apruébalo si se cobró, o recházalo si no.';

/** «Pedir info» solo existe para un comprobante de transferencia. */
export const canRequestPaymentInformation = (payment: Record<string, unknown> | null | undefined): boolean =>
    Boolean(payment) && text(payment?.provider) !== 'payphone';

/**
 * Lo que Simplia debe ver al revisar un pago con tarjeta (PayPhone). Un pago aprobado en el navegador del cliente
 * pero que el servidor no pudo comprobar queda «En verificación»: se muestra su número de transacción y se pide
 * mirarlo en el panel de PayPhone antes de aprobar.
 */
export const cardPaymentReviewNotes = (payment: Record<string, unknown> | null | undefined): CardPaymentReviewNotes => {
    const none: CardPaymentReviewNotes = { unconfirmedCard: false, transactionId: '', warnings: [] };
    if (!payment || text(payment.provider) !== 'payphone') return none;
    const metadata = (payment.metadata && typeof payment.metadata === 'object' ? payment.metadata : {}) as Record<string, unknown>;
    const transactionId = text(payment.external_transaction_id) || text(metadata.transaction_id);
    const unconfirmedCard = text(payment.status) === 'pending_review' && text(metadata.verified_by) !== 'server';
    const warnings: string[] = [];
    if (unconfirmedCard) warnings.push(PAYPHONE_PANEL_WARNING, PAYPHONE_NOT_CHARGED_HINT);
    if (metadata.amount_mismatch === true) {
        const cents = Number(metadata.confirmed_amount_cents);
        const confirmed = Number.isFinite(cents) && cents > 0 ? ` (PayPhone confirmó ${(cents / 100).toFixed(2)} USD)` : '';
        warnings.push(`El monto cobrado no coincide con el del cobro${confirmed}. Lo más simple: devuélvelo en tu panel de PayPhone y recházalo, para que el negocio pague el monto correcto.`);
    }
    if (metadata.possible_double_payment === true) {
        warnings.push('Posible pago doble: el cobro ya estaba pagado cuando llegó esta tarjeta. Si PayPhone lo cobró, devuélvelo en su panel; si este pago sigue en revisión, recházalo para cerrarlo (no se puede aprobar).');
    }
    if (metadata.voided_target_payment === true) {
        warnings.push('Cobro anulado: el negocio pagó con tarjeta después de que se anuló este cobro. No se puede aprobar ni reabrir; devuelve el dinero en tu panel de PayPhone.');
    }
    if (metadata.undetermined_return === true) {
        warnings.push('Nadie recibió la respuesta de PayPhone: mira esta transacción en su panel. Si se cobró, reabre la revisión y apruébala; si no, PayPhone la reversa sola.');
    }
    // recordCardPaymentForReview: la tarjeta llegó cuando el cobro ya tenía un comprobante en revisión.
    const competingIntentId = text(metadata.competing_payment_intent_id);
    if (competingIntentId) {
        warnings.push(`Llegó cuando el cobro ya tenía otro pago en revisión (${competingIntentId}). Decide primero ese: si lo apruebas, devuelve esta tarjeta en PayPhone; si lo rechazas, reabre esta.`);
    }
    return { unconfirmedCard, transactionId, warnings };
};

/**
 * Estados en que una tarjeta con número de transacción quedó fuera de la revisión y «Reabrir revisión» la acepta
 * (`admin_reopen_payment_review_state`, migración 20261228141000): apartada porque el cobro ya tenía otro pago en
 * revisión, o sin respuesta de PayPhone (`undetermined`). Cambia los dos juntos.
 */
export const CARD_REOPENABLE_STATUSES = ['canceled', 'expired', 'created', 'awaiting_payment'] as const;

/**
 * Tarjeta que PayPhone pudo cobrar y no está en revisión: Simplia la mira en su panel y, si se cobró, la reabre. La de
 * un cobro anulado no: la base no la reabre, se devuelve (`voided_target_payment`).
 */
export const isCardOutsideReview = (payment: Record<string, unknown> | null | undefined): boolean => {
    const metadata = payment?.metadata && typeof payment.metadata === 'object' ? payment.metadata as Record<string, unknown> : {};
    return Boolean(payment)
        && text(payment?.provider) === 'payphone'
        && Boolean(text(payment?.external_transaction_id))
        && (CARD_REOPENABLE_STATUSES as readonly string[]).includes(text(payment?.status))
        && metadata.voided_target_payment !== true;
};

/** Pago del mismo cobro (mensualidad o segunda cuota) que acompaña al que se está revisando. */
export interface RelatedPaymentSummary {
    id: string;
    status: string;
    provider: string;
    provider_reference?: string | null;
    external_transaction_id?: string | null;
    total_amount_usd?: number | string | null;
    created_at?: string | null;
}

/**
 * Lo que Simplia debe saber de otro pago del mismo cobro antes de decidir este (Codex, PR #167): una tarjeta fuera
 * de la revisión puede estar cobrada, y otro pago en revisión significa que hay dos para el mismo cobro.
 */
export const relatedPaymentNote = (payment: RelatedPaymentSummary): string => {
    if (isCardOutsideReview(payment as unknown as Record<string, unknown>)) {
        return 'Tarjeta con número de transacción que no está en revisión: puede estar cobrada. Ábrela y mírala en el panel de PayPhone antes de aprobar otro pago de este cobro.';
    }
    if (['pending_review', 'proof_uploaded'].includes(text(payment.status))) {
        return 'También está en revisión: este cobro tiene dos pagos. Aprueba solo uno.';
    }
    return '';
};
