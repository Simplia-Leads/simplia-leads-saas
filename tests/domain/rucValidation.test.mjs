import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    validateEcuadorianRuc,
    computeNaturalCheckDigit,
    computePublicCheckDigit,
    computeJuridicalCheckDigit,
} = jiti("../../src/domain/billing/ruc.ts");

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

// Build fixtures with the exported check-digit helpers so they are valid by
// construction (and exercise the same math the validator uses).
const buildNaturalRuc = (first9) => `${first9}${computeNaturalCheckDigit(first9)}001`;
const buildPublicRuc = (first8) => `${first8}${computePublicCheckDigit(first8)}0001`;
const buildJuridicalRuc = (first9) => `${first9}${computeJuridicalCheckDigit(first9)}001`;

test("well-known juridical RUC validates (Banco Pichincha)", () => {
    const result = validateEcuadorianRuc("1790010937001");
    assert.equal(result.valid, true);
    assert.equal(result.kind, "juridical");
});

test("constructed natural-person RUC validates", () => {
    const ruc = buildNaturalRuc("171003406"); // Pichincha, third digit 0
    const result = validateEcuadorianRuc(ruc);
    assert.equal(result.valid, true);
    assert.equal(result.kind, "natural");
});

test("constructed public-institution RUC validates", () => {
    const ruc = buildPublicRuc("17600015"); // Pichincha, third digit 6
    const result = validateEcuadorianRuc(ruc);
    assert.equal(result.valid, true);
    assert.equal(result.kind, "public");
});

test("constructed juridical RUC validates", () => {
    const ruc = buildJuridicalRuc("099000155"); // Guayas, third digit 9
    const result = validateEcuadorianRuc(ruc);
    assert.equal(result.valid, true);
    assert.equal(result.kind, "juridical");
});

test("province 30 (exterior) is accepted", () => {
    const ruc = buildNaturalRuc("300100140");
    assert.equal(validateEcuadorianRuc(ruc).valid, true);
});

test("invalid province is rejected", () => {
    assert.equal(validateEcuadorianRuc(buildNaturalRuc("251003406")).valid, false);
    assert.equal(validateEcuadorianRuc(buildNaturalRuc("001003406")).valid, false);
});

test("third digit 7 and 8 are rejected", () => {
    assert.equal(validateEcuadorianRuc("1770016919001").valid, false);
    assert.equal(validateEcuadorianRuc("1780016919001").valid, false);
});

test("wrong check digit is rejected", () => {
    const valid = buildJuridicalRuc("179001093");
    const tamperedDigit = (Number(valid[9]) + 1) % 10;
    const tampered = `${valid.slice(0, 9)}${tamperedDigit}${valid.slice(10)}`;
    assert.equal(validateEcuadorianRuc(tampered).valid, false);
});

test("suffix 000 is rejected for natural and juridical", () => {
    const natural = buildNaturalRuc("171003406").slice(0, 10) + "000";
    assert.equal(validateEcuadorianRuc(natural).valid, false);
    const juridical = buildJuridicalRuc("179001093").slice(0, 10) + "000";
    assert.equal(validateEcuadorianRuc(juridical).valid, false);
});

test("suffix 0000 is rejected for public institutions", () => {
    const publicRuc = buildPublicRuc("17600015").slice(0, 9) + "0000";
    assert.equal(validateEcuadorianRuc(publicRuc).valid, false);
});

test("wrong length and non-digits are rejected with Spanish errors", () => {
    const short = validateEcuadorianRuc("179001691900");
    assert.equal(short.valid, false);
    assert.match(short.error, /13 dígitos/);

    const letters = validateEcuadorianRuc("17900A6919001");
    assert.equal(letters.valid, false);
    assert.match(letters.error, /dígitos/);
});

test("whitespace is trimmed before validating", () => {
    assert.equal(validateEcuadorianRuc("  1790010937001  ").valid, true);
});
