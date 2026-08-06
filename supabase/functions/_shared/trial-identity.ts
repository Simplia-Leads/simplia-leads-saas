// Consolidated HMAC-SHA256 fingerprint helper for the free-trial anti-abuse
// registry (trial_identity_registry.email_fingerprint).
//
// Previously implemented twice with subtly different code: payments-
// onboarding-api used raw TextEncoder + a hardcoded `ruc:`/`email:` prefix,
// organization-integrations-api used encodeUtf8 + a parameterized `kind`
// prefix. Both hashed the SAME string shape (`email:<value>`), so this
// consolidation changes no existing fingerprint — only removes the
// duplication. Import this from both functions instead of reimplementing it.
import { encodeUtf8 } from "./encoding.ts";

/**
 * HMAC-SHA256(TRIAL_IDENTITY_PEPPER, "email:<normalizedEmail>"), hex-encoded.
 * `normalizedEmail` must already be anti-abuse-normalized (see
 * anti-abuse-email.ts) — this function does not normalize on its own.
 */
export async function trialEmailFingerprint(normalizedEmail: string): Promise<string> {
    const pepper = (Deno.env.get("TRIAL_IDENTITY_PEPPER") ?? "").trim();
    if (!pepper) {
        throw Object.assign(
            new Error("La protección de identidad de pruebas no está configurada."),
            { status: 503 },
        );
    }
    const key = await crypto.subtle.importKey(
        "raw",
        encodeUtf8(pepper),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const signature = await crypto.subtle.sign("HMAC", key, encodeUtf8(`email:${normalizedEmail}`));
    return Array.from(new Uint8Array(signature))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
}
