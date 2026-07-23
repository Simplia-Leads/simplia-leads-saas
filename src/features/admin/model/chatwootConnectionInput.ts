// Parses whatever a Simplia admin pastes into the "URL de Chatwoot" field when
// connecting a (possibly self-hosted) Chatwoot account. The admin typically
// pastes the settings URL they already have open, e.g.
//   https://chatwoot-production-65fe.up.railway.app/app/accounts/1/profile/settings
// from which we derive both the instance base URL and the account id, so the
// activation can hit the business's own instance instead of the shared default.

export interface ChatwootConnectionInput {
    baseUrl: string | null;
    accountId: number | null;
}

const EMPTY: ChatwootConnectionInput = { baseUrl: null, accountId: null };

export const parseChatwootConnectionUrl = (input: string): ChatwootConnectionInput => {
    const trimmed = (input ?? "").trim();
    if (!trimmed) return EMPTY;

    let url: URL | null = null;
    try {
        url = new URL(trimmed);
    } catch {
        // Tolerate a pasted host without protocol (e.g. "cw.example.com/...").
        try {
            url = new URL(`https://${trimmed}`);
        } catch {
            url = null;
        }
    }
    if (!url) return EMPTY;

    // Reject inputs that aren't really a hostname (bare number/word) — a real
    // Chatwoot instance always has a dotted domain with letters. (A bare number
    // like "5" is coerced by the URL parser to the IPv4 host "0.0.0.5", so a
    // dot check alone isn't enough — also require a letter.)
    if (!url.hostname.includes(".") || !/[a-z]/i.test(url.hostname)) return EMPTY;

    const baseUrl = `${url.protocol}//${url.host}`;
    const match = url.pathname.match(/\/accounts\/(\d+)/);
    const accountId = match ? Number(match[1]) : null;
    return { baseUrl, accountId };
};

// ----------------------------------------------------------------------------
// Activation input resolution
// ----------------------------------------------------------------------------
// The activation form accepts two mutually exclusive shapes:
//   - Chatwoot Cloud: URL field left empty, the admin types just the numeric
//     Account ID by hand (the shared app.chatwoot.com default base URL is used).
//   - Chatwoot self-hosted: the admin pastes the COMPLETE account URL from their
//     browser (e.g. https://tu-instancia.up.railway.app/app/accounts/1/…). Both
//     the base URL AND the account id must come from that URL — we deliberately
//     do NOT auto-fill or let them hand-type the account id in this mode, so a
//     bare instance URL without /app/accounts/N is a BLOCKING error that tells
//     them to re-copy the full URL.

export type ChatwootActivationMode = "cloud" | "self_hosted";

export interface ChatwootActivationResolution {
    mode: ChatwootActivationMode;
    /** null for Cloud (shared default) or when the self-hosted URL is invalid. */
    baseUrl: string | null;
    /** Resolved account id, or null when the input is not yet valid/complete. */
    accountId: number | null;
    /** User-facing (Spanish) blocking error, or null when the input is valid. */
    error: string | null;
}

/** Example shown in the UI so admins know exactly what a complete URL looks like. */
export const SELF_HOSTED_URL_EXAMPLE = "https://tu-instancia.up.railway.app/app/accounts/1/dashboard";

export const resolveChatwootActivationInput = (
    urlText: string,
    manualAccountId: string,
): ChatwootActivationResolution => {
    const trimmedUrl = (urlText ?? "").trim();

    // Cloud: no URL, the Account ID is typed by hand.
    if (!trimmedUrl) {
        const manual = (manualAccountId ?? "").trim();
        if (!manual) {
            return { mode: "cloud", baseUrl: null, accountId: null, error: null };
        }
        const numeric = Number(manual);
        if (!Number.isInteger(numeric) || numeric <= 0) {
            return {
                mode: "cloud",
                baseUrl: null,
                accountId: null,
                error: "El Account ID debe ser un número entero válido (por ejemplo, 1).",
            };
        }
        return { mode: "cloud", baseUrl: null, accountId: numeric, error: null };
    }

    // Self-hosted: the URL must arrive COMPLETE, with /app/accounts/N. The manual
    // field is intentionally ignored here — the account id only comes from the URL.
    const parsed = parseChatwootConnectionUrl(trimmedUrl);
    if (parsed.baseUrl === null) {
        return {
            mode: "self_hosted",
            baseUrl: null,
            accountId: null,
            error: `URL inválida. Pega la URL completa de la cuenta de Chatwoot, tal cual la ves en tu navegador. Ejemplo: ${SELF_HOSTED_URL_EXAMPLE}`,
        };
    }
    if (parsed.accountId === null) {
        return {
            mode: "self_hosted",
            baseUrl: parsed.baseUrl,
            accountId: null,
            error: `Falta el Account ID en la URL. Copia la URL COMPLETA desde tu navegador, incluyendo la parte /app/accounts/N. Ejemplo: ${SELF_HOSTED_URL_EXAMPLE}`,
        };
    }
    return { mode: "self_hosted", baseUrl: parsed.baseUrl, accountId: parsed.accountId, error: null };
};
