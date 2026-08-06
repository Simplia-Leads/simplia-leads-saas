/**
 * Paridad entre las dos implementaciones de identidad anti-abuso del free
 * trial: src/domain/billing/emailIdentity.ts + disposableEmailDomains.ts
 * (frontend, decide qué mostrar en /register) y
 * supabase/functions/_shared/anti-abuse-email.ts (Deno, decide qué acepta
 * create_trial_registration). Si divergen, la UI podría dejar pasar un
 * registro que el backend rechaza (o viceversa) — el mismo tipo de bug que
 * ya ocurrió con is_valid_ec_ruc ↔ ruc.ts (ver CLAUDE.md).
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);

const frontend = jiti("../../src/domain/billing/emailIdentity.ts");
const frontendDisposable = jiti("../../src/domain/billing/disposableEmailDomains.ts");
const backend = jiti("../../supabase/functions/_shared/anti-abuse-email.ts");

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

const EMAIL_FIXTURES = [
    "john.doe@gmail.com",
    "John.Doe+promo@gmail.com",
    "j.o.h.n.d.o.e@googlemail.com",
    "jdoe@empresa.com",
    "j.doe@empresa.com",
    "j.doe+work@empresa.com",
    "  Spaced.Out@GMAIL.com  ",
    "not-an-email",
    "@gmail.com",
    "john@",
    "+only@gmail.com",
    '"a@b"@empresa.com',
    "ana.maria.perez@hotmail.com",
    "test123@outlook.com",
    "a@b.co",
];

for (const raw of EMAIL_FIXTURES) {
    test(`normalizeAntiAbuseEmail paridad: ${JSON.stringify(raw)}`, () => {
        const a = frontend.normalizeAntiAbuseEmail(raw);
        const b = backend.normalizeAntiAbuseEmail(raw);
        assert.deepEqual(a, b, `frontend=${JSON.stringify(a)} backend=${JSON.stringify(b)}`);
    });
}

const DOMAIN_FIXTURES = [
    "yopmail.com",
    "mail.yopmail.com",
    "notyopmail.com",
    "gmail.com",
    "hotmail.com",
    "outlook.com",
    "empresa.com",
    "mailinator.com",
    "",
];

for (const domain of DOMAIN_FIXTURES) {
    test(`isDisposableEmailDomain paridad: ${JSON.stringify(domain)}`, () => {
        const a = frontendDisposable.isDisposableEmailDomain(domain);
        const b = backend.isDisposableEmailDomain(domain);
        assert.equal(a, b, `frontend=${a} backend=${b}`);
    });
}

test("DISPOSABLE_DOMAIN_SEED es idéntico en ambos lados", () => {
    assert.deepEqual(
        [...frontendDisposable.DISPOSABLE_DOMAIN_SEED].sort(),
        [...backend.DISPOSABLE_DOMAIN_SEED].sort(),
    );
});

test("isDisposableEmailDomain con config (allowlist/blocklist) paridad", () => {
    const config = { blocked: ["custom-burner.test"], allowed: ["yopmail.com"], blockSubdomains: true };
    for (const domain of ["yopmail.com", "mail.yopmail.com", "custom-burner.test", "gmail.com"]) {
        assert.equal(
            frontendDisposable.isDisposableEmailDomain(domain, config),
            backend.isDisposableEmailDomain(domain, config),
            domain,
        );
    }
});
