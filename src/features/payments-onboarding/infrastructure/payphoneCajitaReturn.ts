import { paymentsOnboardingClient } from "./PaymentsOnboardingClient";
import type { CheckoutState } from "../model/types";
import {
    cajitaStorageKey,
    cajitaTxStorageKey,
    resolveStoredCajita,
    type StoredCajita,
} from "../model/payphoneCajitaStorage";

// El Confirm de la Cajita se hace CLIENT-SIDE (IP del cliente en Ecuador) para esquivar el
// geo-bloqueo del servidor. Ver SL-PMO-003.
const CAJITA_CONFIRM_URL = "https://paymentbox.payphonetodoesposible.com/api/confirm";

// Re-export para el prepare (CheckoutPage guarda las claves con estos helpers).
export { cajitaStorageKey, cajitaTxStorageKey };

// Lee de sessionStorage y delega la decisión en resolveStoredCajita (la parte pura testeada en model/).
const readStored = (clientTransactionId: string, checkoutTokenFromPath: string): StoredCajita => {
    let txEntry: { ppToken?: string; checkoutToken?: string } | null = null;
    let tokenEntry: { token?: string } | null = null;
    try {
        const rawTx = sessionStorage.getItem(cajitaTxStorageKey(clientTransactionId));
        if (rawTx) txEntry = JSON.parse(rawTx) as { ppToken?: string; checkoutToken?: string };
    } catch {
        /* sessionStorage no disponible */
    }
    try {
        const raw = checkoutTokenFromPath ? sessionStorage.getItem(cajitaStorageKey(checkoutTokenFromPath)) : null;
        if (raw) tokenEntry = JSON.parse(raw) as { token?: string };
    } catch {
        /* sessionStorage no disponible */
    }
    return resolveStoredCajita(txEntry, tokenEntry, checkoutTokenFromPath);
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
