import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { parseChatwootConnectionUrl, resolveChatwootActivationInput, SELF_HOSTED_URL_EXAMPLE } = jiti(
    "../../src/features/admin/model/chatwootConnectionInput.ts",
);
const { isSelfHostedChatwootInstance, resolveChatwootProfileAccess, resolveOrganizationChatwootBaseUrl } = jiti(
    "../../supabase/functions/_shared/chatwoot-instance.ts",
);

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

test("parses a full Chatwoot settings URL into base + account id", () => {
    const result = parseChatwootConnectionUrl("https://chatwoot-production-65fe.up.railway.app/app/accounts/1/profile/settings");
    assert.deepEqual(result, { baseUrl: "https://chatwoot-production-65fe.up.railway.app", accountId: 1 });
});

test("extracts a multi-digit account id from anywhere in the path", () => {
    const result = parseChatwootConnectionUrl("https://cw.example.com/app/accounts/42/dashboard");
    assert.deepEqual(result, { baseUrl: "https://cw.example.com", accountId: 42 });
});

test("accepts a URL without protocol by assuming https", () => {
    const result = parseChatwootConnectionUrl("chatwoot-production-65fe.up.railway.app/app/accounts/7/profile/settings");
    assert.deepEqual(result, { baseUrl: "https://chatwoot-production-65fe.up.railway.app", accountId: 7 });
});

test("returns the origin with a null account id when there is no /accounts/ segment", () => {
    const result = parseChatwootConnectionUrl("https://cw.example.com");
    assert.deepEqual(result, { baseUrl: "https://cw.example.com", accountId: null });
});

test("preserves a non-default port", () => {
    const result = parseChatwootConnectionUrl("http://cw.example.com:3000/app/accounts/5/profile/settings");
    assert.deepEqual(result, { baseUrl: "http://cw.example.com:3000", accountId: 5 });
});

test("strips trailing whitespace before parsing", () => {
    const result = parseChatwootConnectionUrl("   https://cw.example.com/app/accounts/9/   ");
    assert.deepEqual(result, { baseUrl: "https://cw.example.com", accountId: 9 });
});

test("returns nulls for empty or whitespace-only input", () => {
    assert.deepEqual(parseChatwootConnectionUrl(""), { baseUrl: null, accountId: null });
    assert.deepEqual(parseChatwootConnectionUrl("   "), { baseUrl: null, accountId: null });
});

test("returns nulls for input that is not a hostname (bare number or word)", () => {
    assert.deepEqual(parseChatwootConnectionUrl("5"), { baseUrl: null, accountId: null });
    assert.deepEqual(parseChatwootConnectionUrl("randomword"), { baseUrl: null, accountId: null });
});

// --- resolveChatwootActivationInput -----------------------------------------

test("Cloud: empty URL + manual account id resolves to cloud mode with a null base url", () => {
    const result = resolveChatwootActivationInput("", "1");
    assert.deepEqual(result, { mode: "cloud", baseUrl: null, accountId: 1, error: null });
});

test("Cloud: empty URL + empty account id is incomplete but not an error yet", () => {
    const result = resolveChatwootActivationInput("", "");
    assert.deepEqual(result, { mode: "cloud", baseUrl: null, accountId: null, error: null });
});

test("Cloud: a non-numeric or non-positive account id is a blocking error", () => {
    for (const bad of ["abc", "0", "-3", "1.5"]) {
        const result = resolveChatwootActivationInput("", bad);
        assert.equal(result.mode, "cloud");
        assert.equal(result.accountId, null);
        assert.ok(result.error, `expected an error for account id ${bad}`);
    }
});

test("Self-hosted: a COMPLETE account URL resolves base url + account id from the URL", () => {
    const result = resolveChatwootActivationInput(
        "https://simplia-leads-saas-testings-production.up.railway.app/app/accounts/1/profile/settings",
        "",
    );
    assert.deepEqual(result, {
        mode: "self_hosted",
        baseUrl: "https://simplia-leads-saas-testings-production.up.railway.app",
        accountId: 1,
        error: null,
    });
});

test("Self-hosted: a bare instance URL (no /accounts/N) is a BLOCKING error with the example", () => {
    for (const bare of [
        "simplia-leads-saas-testings-production.up.railway.app",
        "simpliacollect-production.up.railway.app",
        "https://chatwoot-production-85da.up.railway.app",
    ]) {
        const result = resolveChatwootActivationInput(bare, "");
        assert.equal(result.mode, "self_hosted");
        assert.equal(result.accountId, null, `${bare} must not resolve an account id`);
        assert.ok(result.error, `${bare} must be a blocking error`);
        assert.ok(result.error.includes(SELF_HOSTED_URL_EXAMPLE), "the error must show the example URL");
    }
});

test("Self-hosted: a hand-typed account id CANNOT rescue a bare URL (id only comes from the URL)", () => {
    const result = resolveChatwootActivationInput("https://chatwoot-production-85da.up.railway.app", "1");
    assert.equal(result.accountId, null);
    assert.ok(result.error, "a bare self-hosted URL stays blocked even with a manual account id");
});

test("Self-hosted: garbage that is not a hostname is an invalid-URL error", () => {
    const result = resolveChatwootActivationInput("randomword", "");
    assert.equal(result.mode, "self_hosted");
    assert.equal(result.baseUrl, null);
    assert.ok(result.error);
});

test("runtime Chatwoot resolution prefers the organization's self-hosted origin", () => {
    assert.equal(
        resolveOrganizationChatwootBaseUrl(
            "https://simplia-leads-saas-testings-production.up.railway.app/app/accounts/2/settings/inboxes/1",
            "https://app.chatwoot.com",
        ),
        "https://simplia-leads-saas-testings-production.up.railway.app",
    );
});

test("runtime Chatwoot resolution falls back to the shared instance for legacy rows", () => {
    assert.equal(
        resolveOrganizationChatwootBaseUrl(null, "https://legacy-chatwoot.example.com/"),
        "https://legacy-chatwoot.example.com",
    );
});

test("Cloud remains shared when its URL is stored explicitly", () => {
    assert.equal(isSelfHostedChatwootInstance(null), false);
    assert.equal(isSelfHostedChatwootInstance("https://app.chatwoot.com/app/accounts/1"), false);
    assert.equal(isSelfHostedChatwootInstance("https://chatwoot-test3.simpliaconsulting.com/app/accounts/1"), true);
});

test("Chatwoot activation accepts an administrator of the requested account", () => {
    const access = resolveChatwootProfileAccess({
        account_id: 1,
        role: "agent",
        accounts: [
            { id: 2, permissions: ["administrator"] },
        ],
    }, 2);
    assert.deepEqual(access, { belongsToAccount: true, isAdministrator: true });
});

test("Chatwoot activation rejects a valid token without administrator permission", () => {
    const access = resolveChatwootProfileAccess({
        account_id: 2,
        role: "agent",
        accounts: [
            { id: 2, permissions: ["agent"] },
        ],
    }, 2);
    assert.deepEqual(access, { belongsToAccount: true, isAdministrator: false });
});

test("Chatwoot activation rejects a token from another account", () => {
    const access = resolveChatwootProfileAccess({
        account_id: 1,
        role: "administrator",
        accounts: [{ id: 1, permissions: ["administrator"] }],
    }, 2);
    assert.deepEqual(access, { belongsToAccount: false, isAdministrator: false });
});
