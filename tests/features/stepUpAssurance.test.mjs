import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { decodeJwtAssurance, hasFreshStepUpAssurance, computePayloadHash } = jiti("../../supabase/functions/_shared/step-up.ts");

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

const asyncTest = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const base64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const fakeJwt = (payload) => `${base64url({ alg: "HS256" })}.${base64url(payload)}.signature`;

test("un JWT con aal2 y amr totp reciente da assurance fresca", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const jwt = fakeJwt({ aal: "aal2", amr: [{ method: "password", timestamp: nowSeconds - 3600 }, { method: "totp", timestamp: nowSeconds - 10 }] });
    assert.equal(hasFreshStepUpAssurance(jwt), true);
    const decoded = decodeJwtAssurance(jwt);
    assert.equal(decoded.aal, "aal2");
    assert.equal(decoded.latestAmrTimestamp, nowSeconds - 10);
});

test("aal1 nunca da assurance aunque el amr sea reciente", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const jwt = fakeJwt({ aal: "aal1", amr: [{ method: "password", timestamp: nowSeconds }] });
    assert.equal(hasFreshStepUpAssurance(jwt), false);
});

test("aal2 verificado hace más de 5 minutos ya no es fresco", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const jwt = fakeJwt({ aal: "aal2", amr: [{ method: "totp", timestamp: nowSeconds - 301 }] });
    assert.equal(hasFreshStepUpAssurance(jwt), false);
});

test("aal2 verificado hace 4:59 todavía es fresco", () => {
    // No se prueba el límite exacto de 300s: para cuando el assert corre, el
    // reloj real ya avanzó unos milisegundos desde que se armó el JWT, así
    // que "exactamente 300" es inherentemente inestable (300.00x > 300).
    const nowSeconds = Math.floor(Date.now() / 1000);
    const jwt = fakeJwt({ aal: "aal2", amr: [{ method: "totp", timestamp: nowSeconds - 299 }] });
    assert.equal(hasFreshStepUpAssurance(jwt), true);
});

test("un timestamp amr en el futuro (reloj desincronizado) no cuenta como fresco", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const jwt = fakeJwt({ aal: "aal2", amr: [{ method: "totp", timestamp: nowSeconds + 120 }] });
    assert.equal(hasFreshStepUpAssurance(jwt), false);
});

test("un JWT malformado no revienta, simplemente no da assurance", () => {
    assert.deepEqual(decodeJwtAssurance("no-es-un-jwt"), { aal: null, latestAmrTimestamp: null, issuedAt: null });
    assert.equal(hasFreshStepUpAssurance("no-es-un-jwt"), false);
    assert.equal(hasFreshStepUpAssurance(""), false);
});

test("decodeJwtAssurance extrae iat cuando está presente", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const jwt = fakeJwt({ aal: "aal1", iat: nowSeconds });
    assert.equal(decodeJwtAssurance(jwt).issuedAt, nowSeconds);
});

test("sin amr no hay assurance aunque diga aal2", () => {
    const jwt = fakeJwt({ aal: "aal2", amr: [] });
    assert.equal(hasFreshStepUpAssurance(jwt), false);
});

await asyncTest("computePayloadHash es determinista y ciego al orden de claves", async () => {
    const hashA = await computePayloadHash({ roleCode: "security_admin", userId: "abc" });
    const hashB = await computePayloadHash({ userId: "abc", roleCode: "security_admin" });
    assert.equal(hashA, hashB);
    assert.equal(hashA.length, 64);
});

await asyncTest("computePayloadHash cambia si el payload cambia", async () => {
    const hashA = await computePayloadHash({ roleCode: "security_admin", userId: "abc" });
    const hashB = await computePayloadHash({ roleCode: "finance_admin", userId: "abc" });
    assert.notEqual(hashA, hashB);
});

await asyncTest("computePayloadHash distingue arreglos anidados y sus valores", async () => {
    const hashA = await computePayloadHash({ items: [1, 2, 3] });
    const hashB = await computePayloadHash({ items: [3, 2, 1] });
    assert.notEqual(hashA, hashB);
});
