// Verifies a bearer token presented by a pg_cron job is a genuine service_role
// JWT issued by THIS Supabase project — not merely "some JWT", and not a
// user's own token. The gateway already validates the JWT's signature
// (functions deploy with verify_jwt=true); this is the additional
// authorization check on top, same pattern as provider-status-api's
// `sync` cron action (see supabase/functions/provider-status-api/
// providerStatusModel.ts's `hasExpectedServiceRoleClaims`, extracted here so
// a second Edge Function needing the same cron-auth pattern — generate_pending_
// invoices in payments-onboarding-api — doesn't reimplement it a third time).
const decodeBase64Url = (value: string): string => {
    const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return atob(padded);
};

export function hasExpectedServiceRoleClaims(
    jwt: string,
    expectedIssuer: string,
    expectedProjectRef: string,
): boolean {
    try {
        const parts = jwt.split(".");
        if (parts.length !== 3) return false;
        const payload = JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>;
        if (String(payload.role ?? "") !== "service_role") return false;
        const issuer = String(payload.iss ?? "").replace(/\/+$/, "");
        const modernIssuerMatches = issuer === expectedIssuer.replace(/\/+$/, "");
        const legacyIssuerMatches = issuer === "supabase" && String(payload.ref ?? "") === expectedProjectRef;
        return modernIssuerMatches || legacyIssuerMatches;
    } catch {
        return false;
    }
}
