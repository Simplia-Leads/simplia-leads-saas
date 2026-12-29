import { paymentsOnboardingClient } from "./PaymentsOnboardingClient";
import type { CheckoutState } from "../model/types";
import {
    cajitaStorageKey,
    cajitaTxStorageKey,
    isMemberCajitaEntry,
    memberCajitaEntry,
    memberCajitaReturnPath,
    keepsCardReturnForRetry,
    pendingMemberCardReports,
    resolveStoredCajita,
    reusableMemberCardReport,
    unansweredCardReport,
    type MemberCajitaEntry,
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

// ===== Pago con tarjeta de un miembro con sesión (Facturación) =====

const readTxEntry = (clientTransactionId: string): unknown => {
    try {
        const raw = sessionStorage.getItem(cajitaTxStorageKey(clientTransactionId));
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

/** Al preparar la Cajita de un miembro: deja la clave del retorno para confirmar desde este navegador. */
export const rememberMemberCajita = (cajita: Record<string, unknown>) => {
    const clientTransactionId = String(cajita.clientTransactionId ?? "");
    const ppToken = String(cajita.token ?? "");
    if (!clientTransactionId || !ppToken) return;
    try {
        sessionStorage.setItem(cajitaTxStorageKey(clientTransactionId), JSON.stringify(memberCajitaEntry(ppToken)));
    } catch {
        /* sessionStorage no disponible: el servidor intentará verificar solo */
    }
};

/** ¿Este retorno de PayPhone es de un pago de miembro? (lo decide la entrada guardada al prepararlo) */
export const isStoredMemberCajita = (clientTransactionId: string) => isMemberCajitaEntry(readTxEntry(clientTransactionId));

export { memberCajitaReturnPath };

const confirmFromBrowser = async (ppToken: string, id: string, clientTransactionId: string) => {
    let statusCode = 0;
    let transactionStatus = "";
    let authorizationCode = "";
    if (!ppToken) return { statusCode, transactionStatus, authorizationCode };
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
        /* si falla, el servidor intentará verificar por su cuenta */
    }
    return { statusCode, transactionStatus, authorizationCode };
};

const writeTxEntry = (clientTransactionId: string, entry: MemberCajitaEntry) => {
    try {
        sessionStorage.setItem(cajitaTxStorageKey(clientTransactionId), JSON.stringify(entry));
    } catch {
        /* sessionStorage no disponible */
    }
};

/**
 * Retorno de la Cajita de un miembro: confirma contra PayPhone desde el navegador y avisa al servidor.
 *
 * Cuando PayPhone vuelve, el cobro a la tarjeta ya se hizo y solo este aviso lo registra (el webhook no registra pagos
 * de miembros). Por eso la respuesta de PayPhone se guarda antes de avisar y la entrada se borra solo cuando el
 * servidor respondió: si el aviso falla, recargar Facturación o «Reintentar» lo repite con la misma transacción. El
 * servidor decide igual ante la repetición (`decideMemberCardConfirmation`): no duplica avisos ni aprobaciones.
 */
export const runMemberCajitaConfirm = async (input: { id: string; clientTransactionId: string }) => {
    const entry = readTxEntry(input.clientTransactionId);
    const member = isMemberCajitaEntry(entry) ? entry : memberCajitaEntry("");
    let report = reusableMemberCardReport(entry, input.id);
    if (!report) {
        // El número de transacción se guarda antes de preguntarle a PayPhone: si la pestaña se recarga a mitad de la
        // consulta, Facturación encuentra el retorno y lo reintenta, en vez de perder un cobro que quizá ya se hizo.
        writeTxEntry(input.clientTransactionId, { ...member, report: unansweredCardReport(input.id) });
        report = { id: input.id, ...(await confirmFromBrowser(member.ppToken, input.id, input.clientTransactionId)) };
    }
    writeTxEntry(input.clientTransactionId, { ...member, report });
    const result = await paymentsOnboardingClient.confirmMemberPayphoneCajita({
        id: input.id,
        clientTransactionId: input.clientTransactionId,
        statusCode: report.statusCode,
        transactionStatus: report.transactionStatus,
        authorizationCode: report.authorizationCode,
    });
    // «undetermined»: ni el navegador ni el servidor supieron si PayPhone cobró. El retorno se conserva para
    // reintentar (y como el navegador no tuvo respuesta, el reintento vuelve a preguntarle a PayPhone).
    if (!keepsCardReturnForRetry(result.paymentStatus)) {
        try {
            sessionStorage.removeItem(cajitaTxStorageKey(input.clientTransactionId));
        } catch {
            /* ignore */
        }
    }
    return result;
};

/** Pagos con tarjeta que volvieron de PayPhone en esta pestaña y el servidor todavía no registró. */
export const pendingMemberCajitaReports = (): Array<{ id: string; clientTransactionId: string }> => {
    const entries: Array<[string, unknown]> = [];
    try {
        for (let index = 0; index < sessionStorage.length; index += 1) {
            const key = sessionStorage.key(index);
            if (!key || !key.startsWith(cajitaTxStorageKey(""))) continue;
            try {
                entries.push([key, JSON.parse(sessionStorage.getItem(key) ?? "null")]);
            } catch {
                /* entrada ilegible: se ignora */
            }
        }
    } catch {
        return [];
    }
    return pendingMemberCardReports(entries);
};
