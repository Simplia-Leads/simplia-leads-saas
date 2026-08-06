import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { normalizeAntiAbuseEmail, normalizeAntiAbuseEmailString } = jiti("../../src/domain/billing/emailIdentity.ts");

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

test("gmail: dots and +tag are stripped", () => {
    const result = normalizeAntiAbuseEmail("J.o.h.n.Doe+promo@gmail.com");
    assert.equal(result.normalized, "johndoe@gmail.com");
});

test("googlemail.com canonicalises to gmail.com — the load-bearing case", () => {
    const gmail = normalizeAntiAbuseEmail("john.doe@gmail.com");
    const googlemail = normalizeAntiAbuseEmail("j.o.h.n.d.o.e@googlemail.com");
    assert.equal(gmail.normalized, googlemail.normalized, "gmail.com and googlemail.com must collide");
    assert.equal(gmail.domain, "gmail.com");
    assert.equal(googlemail.domain, "gmail.com");
});

test("non-gmail domains: only +tag is stripped, dots are significant", () => {
    const result = normalizeAntiAbuseEmail("j.doe+work@empresa.com");
    assert.equal(result.normalized, "j.doe@empresa.com");
});

test("non-gmail dots are NOT collapsed (would create false collisions)", () => {
    const a = normalizeAntiAbuseEmail("jdoe@empresa.com");
    const b = normalizeAntiAbuseEmail("j.doe@empresa.com");
    assert.notEqual(a.normalized, b.normalized);
});

test("uppercase and surrounding whitespace are normalized", () => {
    assert.equal(normalizeAntiAbuseEmailString("  John.Doe@GMAIL.COM  "), "johndoe@gmail.com");
});

test("multiple @ splits on the LAST one", () => {
    const result = normalizeAntiAbuseEmail('"a@b"@empresa.com');
    assert.equal(result.domain, "empresa.com");
    assert.equal(result.localPart, '"a@b"');
});

test("missing @ is rejected", () => {
    assert.equal(normalizeAntiAbuseEmailString("not-an-email"), null);
});

test("empty local part or domain is rejected", () => {
    assert.equal(normalizeAntiAbuseEmailString("@gmail.com"), null);
    assert.equal(normalizeAntiAbuseEmailString("john@"), null);
});

test("gmail alias stripped down to empty local part is rejected, not silently accepted", () => {
    // "+only@gmail.com" -> local part becomes "" after stripping the +tag.
    assert.equal(normalizeAntiAbuseEmailString("+only@gmail.com"), null);
});

test("originalDomain preserves googlemail.com for the disposable-domain check", () => {
    const result = normalizeAntiAbuseEmail("a@googlemail.com");
    assert.equal(result.originalDomain, "googlemail.com");
    assert.equal(result.domain, "gmail.com");
});
