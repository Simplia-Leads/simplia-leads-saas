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

// Pago con tarjeta de un miembro con sesión (mensualidad o segunda cuota): guarda la misma clave
// `pp_cajita_tx_*`, marcada con `kind: "member"`, para que el retorno sepa a quién devolver el control.
export interface MemberCajitaEntry {
    ppToken: string;
    kind: "member";
    /**
     * Lo que PayPhone le respondió al navegador al volver. Se guarda ANTES de avisar al servidor y la entrada se borra
     * solo cuando el servidor lo registró: el cobro ya se hizo, y si el aviso falla (red, sesión vencida) hay que poder
     * repetirlo sin perder la transacción. El webhook de PayPhone no registra pagos de miembros (2026-12-28).
     */
    report?: MemberCardReport;
}

/** La respuesta del Confirm de PayPhone en el navegador, con la transacción a la que pertenece. */
export interface MemberCardReport {
    id: string;
    statusCode: number;
    transactionStatus: string;
    authorizationCode: string;
}

export const memberCajitaEntry = (ppToken: string): MemberCajitaEntry => ({ ppToken, kind: "member" });

const isMemberCardReport = (value: unknown): value is MemberCardReport => {
    if (typeof value !== "object" || value === null) return false;
    const report = value as Record<string, unknown>;
    return typeof report.id === "string" && report.id !== ""
        && typeof report.statusCode === "number"
        && typeof report.transactionStatus === "string"
        && typeof report.authorizationCode === "string";
};

/** Una respuesta definitiva de PayPhone: aprobada (3) o rechazada (2), igual que `clientCardReportFrom` del servidor. */
const isDefinitiveCardReport = (report: MemberCardReport): boolean => {
    const status = report.transactionStatus.trim().toLowerCase();
    return report.statusCode === 3 || report.statusCode === 2
        || ["approved", "canceled", "cancelled", "rejected", "declined"].includes(status);
};

/**
 * Lo que se guarda antes de preguntarle a PayPhone: el número de transacción, sin respuesta todavía. Basta para que
 * Facturación encuentre el retorno si la pestaña se recarga a mitad de la consulta (`pendingMemberCardReports`), y
 * como no es definitiva, el reintento vuelve a preguntarle a PayPhone (Codex, PR #167).
 */
export const unansweredCardReport = (id: string): MemberCardReport => ({ id, statusCode: 0, transactionStatus: "", authorizationCode: "" });

/**
 * ¿Se puede reusar lo que PayPhone ya respondió para esta transacción? Solo una respuesta definitiva: si el navegador
 * no logró preguntar o PayPhone todavía no decidía, al reintentar se le vuelve a preguntar.
 */
export const reusableMemberCardReport = (entry: unknown, transactionId: string): MemberCardReport | null => {
    if (!isMemberCajitaEntry(entry) || !isMemberCardReport(entry.report)) return null;
    return entry.report.id === transactionId && isDefinitiveCardReport(entry.report) ? entry.report : null;
};

/**
 * ¿El retorno queda guardado después de que el servidor respondió? Solo si el resultado es «undetermined»: ni el
 * navegador ni el servidor supieron si PayPhone cobró, así que hay que volver a preguntar.
 */
export const keepsCardReturnForRetry = (paymentStatus: string): boolean => paymentStatus === "undetermined";

/**
 * Pagos con tarjeta que volvieron de PayPhone y el servidor todavía no registró: las entradas de miembro que ya
 * tienen la respuesta guardada. Recibe los pares clave/valor de sessionStorage ya leídos.
 */
export const pendingMemberCardReports = (
    entries: Array<[string, unknown]>,
): Array<{ id: string; clientTransactionId: string }> => {
    const prefix = cajitaTxStorageKey("");
    return entries.flatMap(([key, value]) => {
        if (!key.startsWith(prefix) || !isMemberCajitaEntry(value) || !isMemberCardReport(value.report)) return [];
        return [{ id: value.report.id, clientTransactionId: key.slice(prefix.length) }];
    });
};

// Pago con tarjeta del primer pago (checkout, sin sesión): la misma clave `pp_cajita_tx_*`, con el token del checkout.
export interface CheckoutCajitaEntry {
    ppToken: string;
    checkoutToken: string;
    /**
     * Igual que en la tarjeta con sesión: lo que PayPhone respondió al navegador, guardado ANTES de avisar al servidor. La
     * entrada se borra solo cuando el servidor lo registró: si el aviso falla (red), recargar la página del pago o
     * «Reintentar» lo repite sin perder la transacción (C1, docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5). Antes se
     * borraba antes de avisar y un cobro hecho podía quedar sin registro.
     */
    report?: MemberCardReport;
}

export const checkoutCajitaEntry = (ppToken: string, checkoutToken: string): CheckoutCajitaEntry => ({ ppToken, checkoutToken });

export const isCheckoutCajitaEntry = (entry: unknown): entry is CheckoutCajitaEntry =>
    typeof entry === "object" && entry !== null && !isMemberCajitaEntry(entry)
    && typeof (entry as { checkoutToken?: unknown }).checkoutToken === "string";

/** Como `reusableMemberCardReport`, para el checkout: solo una respuesta definitiva de PayPhone para esa transacción. */
export const reusableCheckoutCardReport = (entry: unknown, transactionId: string): MemberCardReport | null => {
    if (!isCheckoutCajitaEntry(entry) || !isMemberCardReport(entry.report)) return null;
    return entry.report.id === transactionId && isDefinitiveCardReport(entry.report) ? entry.report : null;
};

/** Pagos con tarjeta de ESTE checkout que volvieron de PayPhone en esta pestaña y el servidor todavía no registró. */
export const pendingCheckoutCardReports = (
    entries: Array<[string, unknown]>,
    checkoutToken: string,
): Array<{ id: string; clientTransactionId: string }> => {
    if (!checkoutToken) return [];
    const prefix = cajitaTxStorageKey("");
    return entries.flatMap(([key, value]) => {
        if (!key.startsWith(prefix) || !isCheckoutCajitaEntry(value) || value.checkoutToken !== checkoutToken) return [];
        if (!isMemberCardReport(value.report)) return [];
        return [{ id: value.report.id, clientTransactionId: key.slice(prefix.length) }];
    });
};

export const isMemberCajitaEntry = (entry: unknown): entry is MemberCajitaEntry =>
    typeof entry === "object" && entry !== null && (entry as { kind?: unknown }).kind === "member";

/** Dónde aterriza el retorno de un pago de miembro: Facturación, conservando lo que PayPhone devolvió. */
export const memberCajitaReturnPath = (id: string, clientTransactionId: string) =>
    `/ajustes/facturacion?${new URLSearchParams({ id, clientTransactionId }).toString()}`;
