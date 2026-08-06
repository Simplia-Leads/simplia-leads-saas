// Deno mirror of src/domain/billing/taxId.ts's non-EC branch (shape-only
// helpers used server-side: normalization, max length, local names). The EC
// checksum itself is NOT reimplemented a third time — call the SQL RPC
// `is_valid_tax_id(text, text)` (or `is_valid_ec_ruc` directly) for real
// validation. Keep the non-EC generic pattern in sync with the frontend —
// enforced by tests/features/taxIdParity.test.mjs.

export type TaxIdCountry = "EC" | "CO" | "MX" | "PE" | "CL" | "AR" | "ES" | "US" | "OTHER";

const KNOWN_COUNTRIES: readonly TaxIdCountry[] = ["EC", "CO", "MX", "PE", "CL", "AR", "ES", "US"];

const LOCAL_NAME: Record<TaxIdCountry, string> = {
    EC: "RUC",
    CO: "NIT",
    MX: "RFC",
    PE: "RUC",
    CL: "RUT",
    AR: "CUIT",
    ES: "NIF/CIF",
    US: "EIN",
    OTHER: "identificación fiscal",
};

export function normalizeTaxIdCountry(raw: string | null | undefined): TaxIdCountry {
    const code = (raw ?? "").trim().toUpperCase();
    return (KNOWN_COUNTRIES as readonly string[]).includes(code) ? (code as TaxIdCountry) : "OTHER";
}

export function taxIdLocalName(country: string | null | undefined): string {
    return LOCAL_NAME[normalizeTaxIdCountry(country)] ?? LOCAL_NAME.OTHER;
}

/** EC: digits only, capped at 13. Non-EC: alphanumeric + hyphens, capped at 20. */
export function normalizeTaxId(raw: string, country: string | null | undefined): string {
    if (normalizeTaxIdCountry(country) === "EC") {
        return raw.replace(/\D/g, "").slice(0, 13);
    }
    return raw.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
}

const GENERIC_TAX_ID_PATTERN = /^[A-Z0-9][A-Z0-9-]{3,18}[A-Z0-9]$/;

/** Pure shape check (no country dispatch, no DB round trip) — mirrors src/domain/billing/taxId.ts's isValidTaxIdShape. */
export function isValidTaxIdShape(raw: string): boolean {
    const value = raw.trim();
    return /^\d{13}$/.test(value) || GENERIC_TAX_ID_PATTERN.test(value.toUpperCase());
}
