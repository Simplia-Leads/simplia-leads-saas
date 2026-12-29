export interface CardPaymentReviewNotes {
    /** Pago con tarjeta que el servidor no pudo confirmar con PayPhone: Simplia debe verlo en su panel. */
    unconfirmedCard: boolean;
    transactionId: string;
    warnings: string[];
}

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());

export const PAYPHONE_PANEL_WARNING = 'Verifica este pago en tu panel de PayPhone antes de aprobar.';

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
    if (unconfirmedCard) warnings.push(PAYPHONE_PANEL_WARNING);
    if (metadata.amount_mismatch === true) {
        const cents = Number(metadata.confirmed_amount_cents);
        const confirmed = Number.isFinite(cents) && cents > 0 ? ` (PayPhone confirmó ${(cents / 100).toFixed(2)} USD)` : '';
        warnings.push(`El monto cobrado no coincide con el del cobro${confirmed}.`);
    }
    if (metadata.possible_double_payment === true) {
        warnings.push('Posible pago doble: el cobro ya estaba pagado cuando llegó esta tarjeta. Revisa si hay que devolver el dinero.');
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
