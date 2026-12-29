// Lo que ve quien vuelve de pagar el primer pago con tarjeta (checkout), según lo que respondió el servidor
// (`confirm_payphone_cajita` → `paymentStatus`). docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §3 y §5 (C1, C3, C6).

export type CheckoutCardReturnTone = "success" | "info" | "warning" | "error";

export interface CheckoutCardReturnNotice {
    tone: CheckoutCardReturnTone;
    title: string;
    description: string;
    /** Mostrar «Reintentar el registro del pago»: el retorno sigue guardado en esta pestaña. */
    retry: boolean;
    /** Mostrar cómo volver a pagar con tarjeta. */
    payAgain: boolean;
}

/** El servidor no respondió (red): la tarjeta pudo cobrarse, así que se pide no volver a pagar y reintentar (C1). */
export const CHECKOUT_CARD_REGISTER_FAILED: CheckoutCardReturnNotice = {
    tone: "error",
    title: "No pudimos registrar tu pago con tarjeta",
    description: "PayPhone pudo haber cobrado tu tarjeta, así que no vuelvas a pagar. Reintenta el registro del pago; si el problema sigue, escríbenos.",
    retry: true,
    payAgain: false,
};

export const checkoutCardReturnNotice = (paymentStatus: string): CheckoutCardReturnNotice => {
    switch (paymentStatus) {
        case "approved":
            return {
                tone: "success",
                title: "Pago con tarjeta confirmado",
                description: "PayPhone confirmó tu pago. Te enviamos un correo con los siguientes pasos.",
                retry: false,
                payAgain: false,
            };
        case "verifying":
            return {
                tone: "info",
                title: "Estamos verificando tu pago con tarjeta",
                description: "Recibimos tu pago, pero todavía no pudimos confirmarlo con PayPhone. Lo revisamos y te avisamos por correo. No vuelvas a pagar.",
                retry: false,
                payAgain: false,
            };
        case "undetermined":
            return {
                tone: "warning",
                title: "Todavía no sabemos si PayPhone cobró tu tarjeta",
                description: "No recibimos respuesta de PayPhone. No vuelvas a pagar: reintenta en unos minutos y, si PayPhone lo cobró, lo registramos.",
                retry: true,
                payAgain: false,
            };
        case "already_paid":
            return {
                tone: "warning",
                title: "Este pago ya estaba hecho",
                description: "Tu pago inicial ya estaba aprobado, así que este pago con tarjeta no se aplicó. Si PayPhone te lo cobró, Simplia te lo devuelve.",
                retry: false,
                payAgain: false,
            };
        default:
            // C6: antes decía «Registramos tu intento de pago», sin decir que la tarjeta no pasó.
            return {
                tone: "error",
                title: "Tu tarjeta fue rechazada o el pago no se completó",
                description: "Puedes intentarlo de nuevo o pagar por transferencia.",
                retry: false,
                payAgain: true,
            };
    }
};

/** El texto de la página de estado cuando el pago del checkout es una tarjeta (no hay comprobante que validar). */
export const checkoutCardStatusCopy = (input: { status: string; provider?: string | null; checkoutKind?: string }) => {
    if (input.provider !== "payphone") return null;
    if (input.status === "pending_review") {
        return {
            label: "En verificación",
            title: "Estamos verificando tu pago con tarjeta",
            description: input.checkoutKind === "trial_conversion"
                ? "Recibimos tu pago con tarjeta y lo estamos verificando con PayPhone. Tu información está protegida mientras tanto y te avisamos por correo. No vuelvas a pagar."
                : "Recibimos tu pago con tarjeta y lo estamos verificando con PayPhone. Te avisamos por correo. No vuelvas a pagar.",
        };
    }
    if (input.status === "rejected") {
        return {
            label: "No aprobado",
            title: "No pudimos aprobar tu pago con tarjeta",
            description: "Revisa el comentario de Simplia. Puedes volver a pagar con tarjeta o por transferencia aquí abajo.",
        };
    }
    return null;
};

/** Dónde se vuelve a pagar con tarjeta: el fin de una prueba, desde Ajustes; una suscripción nueva, desde /checkout. */
export const checkoutPayAgainPath = (checkoutKind?: string) => (checkoutKind === "trial_conversion" ? "/ajustes/elegir-plan" : "/checkout");
