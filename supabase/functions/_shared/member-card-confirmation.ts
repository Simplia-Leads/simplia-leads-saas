// Qué hacer cuando un miembro vuelve de pagar con tarjeta (Cajita de PayPhone) en /ajustes/facturacion.
//
// Es una función pura para que la regla se pruebe sin red. Principios:
//   - Solo se aprueba solo (sin revisión humana) lo que el SERVIDOR confirmó con PayPhone y por el monto exacto
//     que el servidor calculó. Lo que el navegador dice (`approved`) nunca alcanza por sí mismo para aprobar.
//   - Un monto distinto al esperado jamás se aprueba: queda marcado y Simplia lo revisa.
//   - Si el servidor no pudo preguntar (red o geo-bloqueo) y el navegador dice «aprobado», no se rechaza ni se
//     aprueba: queda «en verificación» hasta que Simplia compare con su panel de PayPhone.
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
    | { outcome: "verifying"; notify: boolean }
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
}): CardConfirmationOutcome => {
    const { intentStatus, server, client } = input;
    if (intentStatus === "approved") return { outcome: "already_approved" };

    const alreadyWaiting = intentStatus === "pending_review";
    if (input.knownAmountMismatch) return { outcome: "amount_mismatch", notify: false };

    if (server.reachable) {
        if (server.approved) {
            return amountsMatch(server.amountCents, input.expectedCents)
                ? { outcome: "approve" }
                : { outcome: "amount_mismatch", notify: !alreadyWaiting };
        }
        // PayPhone dice que no se cobró: se cancela y el negocio puede intentar de nuevo.
        if (["canceled", "expired", "rejected"].includes(intentStatus)) return { outcome: "closed" };
        return { outcome: "canceled", reason: "payphone_declined" };
    }

    // El servidor no pudo preguntar.
    if (["canceled", "expired", "rejected"].includes(intentStatus)) return { outcome: "closed" };
    if (alreadyWaiting) return { outcome: "verifying", notify: false };
    if (client === "approved") return { outcome: "verifying", notify: true };
    if (client === "declined") return { outcome: "canceled", reason: "client_declined" };
    return { outcome: "undetermined" };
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
