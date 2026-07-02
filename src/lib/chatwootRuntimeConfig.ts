// The Chatwoot account id is per-organization and can't be baked into the
// build (one build serves every business in the SaaS). AuthContext resolves
// it once after login (it's non-secret and readable via RLS) and stores it
// here so synchronous, non-component modules (leadDisplay, ManualSaleRepository,
// importPersistence) can keep reading it the way they used to read
// import.meta.env.VITE_CHATWOOT_ACCOUNT_ID.
let currentChatwootAccountId: number | null = null;

export const setChatwootAccountId = (accountId: number | null) => {
    currentChatwootAccountId = accountId;
};

export const getChatwootAccountId = (): number | null => currentChatwootAccountId;
