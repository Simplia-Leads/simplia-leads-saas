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
