import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { isDisposableEmailDomain, DISPOSABLE_DOMAIN_SEED } = jiti("../../src/domain/billing/disposableEmailDomains.ts");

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

test("seed domains are blocked", () => {
    assert.equal(isDisposableEmailDomain("yopmail.com"), true);
    assert.equal(isDisposableEmailDomain("mailinator.com"), true);
});

test("subdomain of a blocked domain is blocked when blockSubdomains is on (default)", () => {
    assert.equal(isDisposableEmailDomain("mail.yopmail.com"), true);
});

test("a domain that merely ends similarly is NOT a false-positive subdomain match", () => {
    assert.equal(isDisposableEmailDomain("notyopmail.com"), false);
});

test("blockSubdomains:false disables the subdomain match", () => {
    assert.equal(isDisposableEmailDomain("mail.yopmail.com", { blockSubdomains: false }), false);
});

test("allowlist wins over blocklist", () => {
    assert.equal(
        isDisposableEmailDomain("yopmail.com", { allowed: ["yopmail.com"] }),
        false,
    );
});

test("extra blocked domains from config are merged with the seed", () => {
    assert.equal(isDisposableEmailDomain("custom-burner.test", { blocked: ["custom-burner.test"] }), true);
});

test("gmail, hotmail, outlook, yahoo, icloud are NEVER blocked", () => {
    for (const domain of ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com"]) {
        assert.equal(isDisposableEmailDomain(domain), false, `${domain} must not be disposable`);
    }
});

test("case-insensitive and whitespace-tolerant", () => {
    assert.equal(isDisposableEmailDomain("  YOPMAIL.COM  "), true);
});

test("empty domain is not disposable", () => {
    assert.equal(isDisposableEmailDomain(""), false);
});

test("seed has no accidental duplicates", () => {
    assert.equal(new Set(DISPOSABLE_DOMAIN_SEED).size, DISPOSABLE_DOMAIN_SEED.length);
});
