import { paymentsOnboardingClient } from "./PaymentsOnboardingClient";
import type { CheckoutState } from "../model/types";

// El Confirm de la Cajita se hace CLIENT-SIDE (IP del cliente en Ecuador) para esquivar el
// geo-bloqueo del servidor. Ver SL-PMO-003.
const CAJITA_CONFIRM_URL = "https://paymentbox.payphonetodoesposible.com/api/confirm";

export const cajitaStorageKey = (checkoutToken: string) => `pp_cajita_${checkoutToken}`;
export const cajitaTxStorageKey = (clientTransactionId: string) => `pp_cajita_tx_${clientTransactionId}`;

interface StoredCajita {
    ppToken: string;
    checkoutToken: string;
}

// Recuperamos el token de PayPhone y el token de checkout desde sessionStorage. Preferimos la clave
// por clientTransactionId porque PayPhone SIEMPRE la devuelve en el retorno, incluso cuando usa la
// "Url de respuesta" estática de su panel (sin el token de checkout en la ruta).
const readStored = (clientTransactionId: string, checkoutTokenFromPath: string): StoredCajita => {
    try {
        const rawTx = sessionStorage.getItem(cajitaTxStorageKey(clientTransactionId));
        if (rawTx) {
            const parsed = JSON.parse(rawTx) as { ppToken?: string; checkoutToken?: string };
            return {
                ppToken: String(parsed.ppToken ?? ""),
                checkoutToken: String(parsed.checkoutToken ?? checkoutTokenFromPath),
            };
        }
    } catch {
        /* sessionStorage no disponible */
    }
    try {
        const raw = checkoutTokenFromPath ? sessionStorage.getItem(cajitaStorageKey(checkoutTokenFromPath)) : null;
        if (raw) {
            const parsed = JSON.parse(raw) as { token?: string };
            return { ppToken: String(parsed.token ?? ""), checkoutToken: checkoutTokenFromPath };
        }
    } catch {
        /* sessionStorage no disponible */
    }
    return { ppToken: "", checkoutToken: checkoutTokenFromPath };
};

const clearStored = (clientTransactionId: string, checkoutToken: string) => {
    const keys = [cajitaTxStorageKey(clientTransactionId), checkoutToken ? cajitaStorageKey(checkoutToken) : ""];
    for (const key of keys) {
        if (!key) continue;
        try {
            sessionStorage.removeItem(key);
        } catch {
            /* ignore */
        }
    }
};

export interface PayphoneCajitaReturnResult {
    paymentStatus: string;
    checkout: CheckoutState;
    checkoutToken: string;
}

// Orquesta el retorno de la Cajita: confirma contra PayPhone desde el navegador y reporta el
// resultado al backend (que lo registra y lo re-verifica best-effort). Se usa tanto en
// /checkout/status/:token como en la ruta base /checkout/status (cuando PayPhone no incluye el token).
export const runPayphoneCajitaConfirm = async (input: {
    id: string;
    clientTransactionId: string;
    checkoutTokenFromPath?: string;
}): Promise<PayphoneCajitaReturnResult> => {
    const { id, clientTransactionId } = input;
    const { ppToken, checkoutToken } = readStored(clientTransactionId, input.checkoutTokenFromPath ?? "");

    let statusCode = 0;
    let transactionStatus = "";
    let authorizationCode = "";
    if (ppToken) {
        try {
            const res = await fetch(CAJITA_CONFIRM_URL, {
                method: "POST",
                headers: { Authorization: `Bearer ${ppToken}`, "Content-Type": "application/json" },
                body: JSON.stringify({ id: Number(id), clientTxId: clientTransactionId }),
            });
            const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
            statusCode = Number(data.statusCode ?? 0);
            transactionStatus = String(data.transactionStatus ?? "");
            authorizationCode = String(data.authorizationCode ?? "");
        } catch {
            /* si falla, el backend intentará verificar server-side / por webhook */
        }
    }
    clearStored(clientTransactionId, checkoutToken);

    const { paymentStatus, checkout } = await paymentsOnboardingClient.confirmPayphoneCajita({
        token: checkoutToken,
        id,
        clientTransactionId,
        statusCode,
        transactionStatus,
        authorizationCode,
    });
    return { paymentStatus, checkout, checkoutToken: checkout?.token || checkoutToken };
};
