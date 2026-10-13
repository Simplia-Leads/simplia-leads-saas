const DEFAULT_CHATWOOT_BASE_URL = "https://app.chatwoot.com";

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null =>
    typeof value === "object" && value !== null ? value as UnknownRecord : null;

const cleanText = (value: unknown) => String(value ?? "").trim();

export const resolveOrganizationChatwootBaseUrl = (
    storedBaseUrl: unknown,
    fallbackBaseUrl: unknown = DEFAULT_CHATWOOT_BASE_URL,
): string => {
    for (const candidate of [storedBaseUrl, fallbackBaseUrl, DEFAULT_CHATWOOT_BASE_URL]) {
        const raw = cleanText(candidate);
        if (!raw) continue;
        try {
            const parsed = new URL(raw);
            if (!["http:", "https:"].includes(parsed.protocol)) continue;
            return parsed.origin;
        } catch {
            // Try the next candidate.
        }
    }
    return DEFAULT_CHATWOOT_BASE_URL;
};

/** La URL de Cloud puede estar guardada explícitamente en conexiones nuevas. */
export const isSelfHostedChatwootInstance = (storedBaseUrl: unknown): boolean => {
    const raw = cleanText(storedBaseUrl);
    return Boolean(raw) && resolveOrganizationChatwootBaseUrl(raw) !== DEFAULT_CHATWOOT_BASE_URL;
};

export const resolveChatwootProfileAccess = (
    profileValue: unknown,
    accountId: number,
): { belongsToAccount: boolean; isAdministrator: boolean } => {
    const profile = asRecord(profileValue);
    if (!profile || !Number.isFinite(accountId) || accountId <= 0) {
        return { belongsToAccount: false, isAdministrator: false };
    }

    const memberships = Array.isArray(profile.accounts)
        ? profile.accounts.map(asRecord).filter((row): row is UnknownRecord => Boolean(row))
        : [];
    const membership = memberships.find((row) => Number(row.id) === accountId) ?? null;
    const belongsToAccount = Number(profile.account_id) === accountId || Boolean(membership);

    const permissions = Array.isArray(membership?.permissions)
        ? membership.permissions.map((value) => cleanText(value).toLowerCase())
        : [];
    const roleCandidates = [
        profile.role,
        membership?.role,
        membership?.user_role,
    ].map((value) => cleanText(value).toLowerCase());
    const isAdministrator = belongsToAccount && (
        roleCandidates.includes("administrator")
        || permissions.includes("administrator")
    );

    return { belongsToAccount, isAdministrator };
};
