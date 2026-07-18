import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { parseChatwootConnectionUrl } = jiti("../../src/features/admin/model/chatwootConnectionInput.ts");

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
