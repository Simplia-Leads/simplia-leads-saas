import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    createGoogleOAuthState,
    verifyGoogleOAuthState,
    buildGoogleCalendarOAuthCallbackUrl,
} = jiti("../../supabase/functions/_shared/google-oauth-state.ts");
const {
    requiresSchedulingIntegration,
    isSchedulingIntegrationSatisfied,
} = jiti("../../supabase/functions/_shared/scheduling-integration.ts");

const test = (name, fn) => {
    fn().then(() => console.log(`ok - ${name}`)).catch((error) => {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    });
};

test("a valid state token round-trips the organizationId and appOrigin", async () => {
    const token = await createGoogleOAuthState("org-123", "https://app.example.com", "secret-a");
    const result = await verifyGoogleOAuthState(token, "secret-a");
    assert.deepEqual(result, { organizationId: "org-123", appOrigin: "https://app.example.com" });
});

test("a token signed with a different secret is rejected", async () => {
    const token = await createGoogleOAuthState("org-123", "https://app.example.com", "secret-a");
    const result = await verifyGoogleOAuthState(token, "secret-b");
    assert.equal(result, null);
});

test("a tampered payload is rejected even if the signature format looks valid", async () => {
    const token = await createGoogleOAuthState("org-123", "https://app.example.com", "secret-a");
    const [, signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ organizationId: "org-999", appOrigin: "https://evil.com", exp: Date.now() + 60000 })).toString("base64url");
    const result = await verifyGoogleOAuthState(`${forgedPayload}.${signature}`, "secret-a");
    assert.equal(result, null);
});

test("an expired token is rejected", async () => {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("secret-a"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const payload = JSON.stringify({ organizationId: "org-123", appOrigin: "https://app.example.com", exp: Date.now() - 1000 });
    const payloadB64 = Buffer.from(payload).toString("base64url");
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
    const signatureB64 = Buffer.from(new Uint8Array(signature)).toString("base64url");
    const result = await verifyGoogleOAuthState(`${payloadB64}.${signatureB64}`, "secret-a");
    assert.equal(result, null);
});

test("buildGoogleCalendarOAuthCallbackUrl derives the callback path from the Supabase URL", async () => {
    assert.equal(
        buildGoogleCalendarOAuthCallbackUrl("https://imfgvtcqisknzuyzhsur.supabase.co"),
        "https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/google-calendar-oauth-callback",
    );
    assert.equal(
        buildGoogleCalendarOAuthCallbackUrl("https://imfgvtcqisknzuyzhsur.supabase.co/"),
        "https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/google-calendar-oauth-callback",
    );
});

test("email/calendar integration is required for appointments and meetings", async () => {
    assert.equal(requiresSchedulingIntegration("appointments"), true);
    assert.equal(requiresSchedulingIntegration("meetings"), true);
    assert.equal(requiresSchedulingIntegration(null), false);
    assert.equal(requiresSchedulingIntegration("other"), false);
});

test("email/calendar satisfaction follows active providers", async () => {
    assert.equal(isSchedulingIntegrationSatisfied({
        googleCalendarConfigured: true,
        microsoftConfigured: false,
        emailProvider: "google",
        calendarProvider: "google",
    }, "meetings"), true);
    assert.equal(isSchedulingIntegrationSatisfied({
        googleCalendarConfigured: false,
        microsoftConfigured: true,
        emailProvider: "microsoft",
        calendarProvider: "microsoft",
    }, "meetings"), true);
    assert.equal(isSchedulingIntegrationSatisfied({
        googleCalendarConfigured: true,
        microsoftConfigured: false,
        emailProvider: "google",
        calendarProvider: "microsoft",
    }, "meetings"), false);
});
