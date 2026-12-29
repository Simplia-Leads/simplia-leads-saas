export const CARD_VERIFYING_MESSAGE = 'Recibimos tu pago con tarjeta. Lo estamos verificando y te avisamos por correo.';

export interface MemberPaymentState {
    id: string;
    status: string;
    provider: string;
}

/**
 * Estados de un pago abierto que impiden empezar otro con tarjeta: está en revisión y lo decide Simplia. Copia exacta de
 * `CARD_START_BLOCKING_STATUSES` (supabase/functions/_shared/member-card-confirmation.ts), comparada en
 * oneTimeChargeUi.test.mjs. Un intento sin terminar (una ventana de PayPhone cerrada, una transferencia sin enviar) no
 * bloquea: el servidor lo reemplaza.
 */
export const CARD_START_BLOCKING_STATUSES: readonly string[] = ['proof_uploaded', 'pending_review'];

export const blocksNewCardPayment = (payment: MemberPaymentState | null): boolean =>
    payment !== null && CARD_START_BLOCKING_STATUSES.includes(payment.status);

/** Qué mensaje corresponde a un pago ya iniciado, o `null` si todavía se puede pagar. */
export const memberPaymentNotice = (payment: MemberPaymentState | null): string | null => {
    if (!payment) return null;
    if (payment.status === 'pending_review') {
        return payment.provider === 'payphone'
            ? CARD_VERIFYING_MESSAGE
            // Sin prometer nada del servicio: una revisión no reactiva una suscripción ya suspendida (Codex, PR #168).
            : 'Comprobante en revisión por Simplia. Te avisamos por correo cuando lo confirmemos.';
    }
    if (payment.status === 'requires_information') {
        return 'Simplia te pidió información adicional por correo: vuelve a cargar el comprobante con lo que falta.';
    }
    return null;
};

/** El cobro ya estaba pagado cuando llegó la tarjeta: no se aplica dos veces y Simplia devuelve lo cobrado. */
export const ALREADY_PAID_CARD_MESSAGE = 'Este cobro ya estaba pagado, así que este pago con tarjeta no se aplicó. Si PayPhone te lo cobró, Simplia te lo devuelve.';

/** Simplia anuló el cobro mientras el formulario de PayPhone seguía abierto: no se aplica y Simplia devuelve lo cobrado. */
export const VOIDED_CHARGE_CARD_MESSAGE = 'Este cobro fue anulado, así que este pago con tarjeta no se aplicó. Si PayPhone te lo cobró, Simplia te lo devuelve.';

/** Mensaje al volver de la Cajita, según lo que el servidor pudo comprobar. */
export const memberCardReturnMessage = (paymentStatus: string): { kind: 'success' | 'info' | 'error'; text: string } => {
    switch (paymentStatus) {
        case 'approved':
            return { kind: 'success', text: 'Pago con tarjeta confirmado. Gracias.' };
        case 'verifying':
            return { kind: 'info', text: CARD_VERIFYING_MESSAGE };
        case 'already_paid':
            return { kind: 'info', text: ALREADY_PAID_CARD_MESSAGE };
        case 'charge_voided':
            return { kind: 'info', text: VOIDED_CHARGE_CARD_MESSAGE };
        case 'canceled':
            return { kind: 'error', text: 'El pago con tarjeta no se completó. Puedes intentarlo de nuevo o pagar por transferencia.' };
        default:
            return { kind: 'info', text: 'Aún no podemos confirmar tu pago con tarjeta. Si te cobraron, lo verificaremos y te avisamos por correo.' };
    }
};
