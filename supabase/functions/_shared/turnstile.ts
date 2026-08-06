// Cloudflare Turnstile server-side verification (layer 3 of the free-trial
// anti-abuse gate, gated behind billing_settings.free_trial.turnstile_required
// — ships OFF for a 24h soak, see docs/business/SL-PMO-012...).
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface VerifyTurnstileInput {
    token: string;
    remoteIp?: string | null;
    /** Optional action name configured on the widget — cross-checked when present. */
    action?: string;
}

/**
 * Returns true only when Cloudflare confirms the token is valid. Any
 * misconfiguration (missing secret, network error, malformed response) fails
 * CLOSED (returns false) rather than silently letting the request through —
 * the caller's gate then rejects with `turnstile_failed`, which is the
 * correct behavior when turnstile is required and we cannot verify it.
 */
export async function verifyTurnstileToken(input: VerifyTurnstileInput): Promise<boolean> {
    const secret = (Deno.env.get("TURNSTILE_SECRET_KEY") ?? "").trim();
    if (!secret || !input.token) return false;

    try {
        const body = new URLSearchParams({ secret, response: input.token });
        if (input.remoteIp) body.set("remoteip", input.remoteIp);

        const response = await fetch(SITEVERIFY_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body,
        });
        if (!response.ok) return false;

        const result = (await response.json()) as { success?: boolean; action?: string };
        if (result.success !== true) return false;
        if (input.action && result.action && result.action !== input.action) return false;
        return true;
    } catch (error) {
        console.error("Turnstile siteverify falló:", error);
        return false;
    }
}
