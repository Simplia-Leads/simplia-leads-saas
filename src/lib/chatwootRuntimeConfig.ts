// The Chatwoot account id is per-organization and can't be baked into the
// build (one build serves every business in the SaaS). AuthContext resolves
// it once after login (it's non-secret and readable via RLS) and stores it
// here so synchronous, non-component modules (leadDisplay, ManualSaleRepository,
// importPersistence) can keep reading it the way they used to read
// import.meta.env.VITE_CHATWOOT_ACCOUNT_ID. AdminOrgDashboardView also writes
// here directly for the platform_admin "Ver dashboard" view-as flow, since a
// platform_admin owns no organization of its own.
let currentChatwootAccountId: number | null = null;
let currentChatwootBaseUrl: string | null = null;
const listeners = new Set<(accountId: number | null) => void>();

export const setChatwootAccountId = (accountId: number | null) => {
    currentChatwootAccountId = accountId;
    listeners.forEach((listener) => listener(accountId));
};

export const getChatwootAccountId = (): number | null => currentChatwootAccountId;

export const setChatwootBaseUrl = (baseUrl: string | null) => {
    currentChatwootBaseUrl = baseUrl?.trim().replace(/\/$/, "") || null;
};

export const getChatwootBaseUrl = (): string | null => currentChatwootBaseUrl;

// React hooks that gate a query on the account id being resolved (e.g. Meta
// Ads config/insights, which 400 as "not configured" if fired with account 0)
// must subscribe here instead of reading getChatwootAccountId() once at
// render time — that value can still be null on first mount right after
// login, before AuthContext's async resolution finishes, and a plain read
// inside a queryFn/enabled check has no way to know when it later changes.
export const subscribeChatwootAccountId = (listener: (accountId: number | null) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

// Use this instead of `getChatwootAccountId() ?? undefined` for any request
// that WRITES data (save/test/send). A silent `?? undefined` lets the backend
// default to account 0 when this is momentarily null (auth refresh race),
// which doesn't fail loudly — it writes/reads a real, wrong account_id=0 row.
// That happened in production for Meta Ads/CAPI config saves. Throwing here
// instead surfaces a normal, visible error instead of corrupting data.
export const requireChatwootAccountId = (): number => {
    if (currentChatwootAccountId === null) {
        throw new Error('No se pudo resolver la cuenta de Chatwoot todavia. Espera un momento y vuelve a intentar.');
    }
    return currentChatwootAccountId;
};
