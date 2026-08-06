import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    validateTaxId,
    normalizeTaxId,
    isValidTaxIdShape,
    taxIdMaxLength,
    taxIdLocalName,
    taxIdHelperText,
    normalizeTaxIdCountry,
    TAX_ID_FIELD_LABEL,
} = jiti("../../src/domain/billing/taxId.ts");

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

// --- EC delegation: reuses the exact fixtures from rucValidation.test.mjs ---

test("EC: well-known valid RUC delegates to the checksum validator", () => {
    const result = validateTaxId("1790010937001", "EC");
    assert.equal(result.valid, true);
    assert.equal(result.kind, "juridical");
    assert.equal(result.normalized, "1790010937001");
});

test("EC: invalid RUC is rejected with the same Spanish error as validateEcuadorianRuc", () => {
    const result = validateTaxId("1234567890123", "EC");
    assert.equal(result.valid, false);
    assert.ok(result.error.length > 0);
});

test("EC: wrong length is rejected", () => {
    const result = validateTaxId("123", "EC");
    assert.equal(result.valid, false);
    assert.match(result.error, /13 dígitos/);
});

// --- Non-EC generic validation ---

test("CO: alphanumeric with hyphen is accepted", () => {
    const result = validateTaxId("900123456-7", "CO");
    assert.equal(result.valid, true);
    assert.equal(result.kind, "generic");
    assert.equal(result.normalized, "900123456-7");
});

test("MX: RFC-shaped value is accepted", () => {
    const result = validateTaxId("ABC010101AB1", "MX");
    assert.equal(result.valid, true);
});

test("non-EC: too short is rejected", () => {
    const result = validateTaxId("AB", "CO");
    assert.equal(result.valid, false);
    assert.match(result.error, /NIT inválido/);
});

test("non-EC: leading hyphen is rejected", () => {
    assert.equal(validateTaxId("-900123456", "CO").valid, false);
});

test("non-EC: trailing hyphen is rejected", () => {
    assert.equal(validateTaxId("900123456-", "CO").valid, false);
});

test("non-EC: lowercase is normalized to uppercase before validating", () => {
    const result = validateTaxId("abc010101ab1", "MX");
    assert.equal(result.valid, true);
    assert.equal(result.normalized, "ABC010101AB1");
});

test("unrecognized country falls back to generic validation, not EC", () => {
    const result = validateTaxId("900123456-7", "ZZ");
    assert.equal(result.valid, true);
    assert.equal(result.kind, "generic");
});

// --- normalizeTaxId ---

test("normalizeTaxId strips non-digits for EC and caps at 13", () => {
    assert.equal(normalizeTaxId("179-0010937-001x", "EC"), "1790010937001");
});

test("normalizeTaxId preserves hyphens for non-EC and caps at 20", () => {
    assert.equal(normalizeTaxId("900.123.456-7!!", "CO"), "900123456-7");
});

// --- Helpers ---

test("taxIdMaxLength: 13 for EC, 20 otherwise", () => {
    assert.equal(taxIdMaxLength("EC"), 13);
    assert.equal(taxIdMaxLength("CO"), 20);
    assert.equal(taxIdMaxLength(null), 20);
});

test("taxIdLocalName maps each supported country to its local term", () => {
    assert.equal(taxIdLocalName("EC"), "RUC");
    assert.equal(taxIdLocalName("CO"), "NIT");
    assert.equal(taxIdLocalName("MX"), "RFC");
    assert.equal(taxIdLocalName("CL"), "RUT");
    assert.equal(taxIdLocalName("AR"), "CUIT");
    assert.equal(taxIdLocalName("OTHER"), "identificación fiscal");
});

test("normalizeTaxIdCountry defaults unknown codes to OTHER", () => {
    assert.equal(normalizeTaxIdCountry("zz"), "OTHER");
    assert.equal(normalizeTaxIdCountry(""), "OTHER");
    assert.equal(normalizeTaxIdCountry(null), "OTHER");
    assert.equal(normalizeTaxIdCountry("ec"), "EC");
});

test("taxIdHelperText mentions the local term for non-EC countries", () => {
    assert.match(taxIdHelperText("CO"), /NIT/);
    assert.match(taxIdHelperText("EC"), /RUC/);
});

test("TAX_ID_FIELD_LABEL is the generic, country-agnostic label", () => {
    assert.equal(TAX_ID_FIELD_LABEL, "Número de identificación de tu negocio");
});

// --- isValidTaxIdShape: the enumeration-resistant generic check used server-side ---

test("isValidTaxIdShape accepts a 13-digit EC-shaped value", () => {
    assert.equal(isValidTaxIdShape("1790010937001"), true);
});

test("isValidTaxIdShape accepts a generic alphanumeric id", () => {
    assert.equal(isValidTaxIdShape("900123456-7"), true);
});

test("isValidTaxIdShape rejects an empty or too-short value", () => {
    assert.equal(isValidTaxIdShape(""), false);
    assert.equal(isValidTaxIdShape("AB"), false);
});
