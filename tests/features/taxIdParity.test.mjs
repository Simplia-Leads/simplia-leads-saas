/**
 * Paridad entre src/domain/billing/taxId.ts (frontend) y
 * supabase/functions/_shared/tax-id.ts (Deno) para las partes que NO
 * dependen de una llamada a la base de datos: normalización, país por
 * defecto, nombre local y el shape-check genérico. La validación real del
 * dígito verificador ecuatoriano sigue viviendo en un solo lugar
 * (public.is_valid_ec_ruc / src/domain/billing/ruc.ts) — este archivo no la
 * duplica, solo confirma que el resto del contrato coincide.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/billing/taxId.ts");
const backend = jiti("../../supabase/functions/_shared/tax-id.ts");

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

const COUNTRY_FIXTURES = ["EC", "ec", "CO", "MX", "ZZ", "", null, undefined];

for (const country of COUNTRY_FIXTURES) {
    test(`normalizeTaxIdCountry paridad: ${JSON.stringify(country)}`, () => {
        assert.equal(frontend.normalizeTaxIdCountry(country), backend.normalizeTaxIdCountry(country));
    });

    test(`taxIdLocalName paridad: ${JSON.stringify(country)}`, () => {
        assert.equal(frontend.taxIdLocalName(country), backend.taxIdLocalName(country));
    });
}

const NORMALIZE_FIXTURES = [
    ["179-0010937-001x", "EC"],
    ["900.123.456-7!!", "CO"],
    ["abc010101ab1", "MX"],
    ["", "EC"],
    ["   ", "CO"],
];

for (const [raw, country] of NORMALIZE_FIXTURES) {
    test(`normalizeTaxId paridad: ${JSON.stringify(raw)} / ${country}`, () => {
        assert.equal(frontend.normalizeTaxId(raw, country), backend.normalizeTaxId(raw, country));
    });
}

const SHAPE_FIXTURES = ["1790010937001", "900123456-7", "AB", "", "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"];

for (const raw of SHAPE_FIXTURES) {
    test(`isValidTaxIdShape paridad: ${JSON.stringify(raw)}`, () => {
        assert.equal(frontend.isValidTaxIdShape(raw), backend.isValidTaxIdShape(raw));
    });
}
