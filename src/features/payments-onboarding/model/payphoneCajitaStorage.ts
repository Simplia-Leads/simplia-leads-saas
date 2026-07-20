// Lógica PURA (sin infra ni browser APIs) del almacenamiento de la Cajita de PayPhone en el
// retorno del pago. Vive en model/ para ser testeable sin arrastrar el cliente Supabase.
//
// Guardamos DOS claves en sessionStorage al preparar la Cajita:
//  - pp_cajita_${checkoutToken}        → cuando PayPhone respeta nuestro responseUrl (token en la ruta)
//  - pp_cajita_tx_${clientTransactionId} → clave robusta: PayPhone SIEMPRE devuelve el
//    clientTransactionId en el retorno, aunque use su "Url de respuesta" estática sin el token.

export const cajitaStorageKey = (checkoutToken: string) => `pp_cajita_${checkoutToken}`;
export const cajitaTxStorageKey = (clientTransactionId: string) => `pp_cajita_tx_${clientTransactionId}`;

export interface StoredCajita {
    ppToken: string;
    checkoutToken: string;
}

// Decide qué token de PayPhone (ppToken) y token de checkout usar, dadas las entradas ya
// parseadas de sessionStorage. Prioriza la entrada por clientTransactionId (siempre presente en
// el retorno) sobre la entrada por token de checkout.
export const resolveStoredCajita = (
    txEntry: { ppToken?: string; checkoutToken?: string } | null,
    tokenEntry: { token?: string } | null,
    checkoutTokenFromPath: string,
): StoredCajita => {
    if (txEntry) {
        return {
            ppToken: String(txEntry.ppToken ?? ""),
            checkoutToken: String(txEntry.checkoutToken ?? checkoutTokenFromPath),
        };
    }
    if (tokenEntry) {
        return { ppToken: String(tokenEntry.token ?? ""), checkoutToken: checkoutTokenFromPath };
    }
    return { ppToken: "", checkoutToken: checkoutTokenFromPath };
};
