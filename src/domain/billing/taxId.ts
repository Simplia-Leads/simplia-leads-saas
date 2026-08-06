/**
 * Country-agnostic tax id ("Número de identificación de tu negocio") — pure
 * domain, no React/Supabase.
 *
 * Replaces the old Ecuador-only "RUC" field. Ecuador keeps its strict,
 * checksum-validated algorithm untouched (`validateEcuadorianRuc` in
 * ./ruc.ts, still mirrored in Postgres as `is_valid_ec_ruc` and still covered
 * by tests/domain/rucValidation.test.mjs). Every other country uses a
 * generic shape check — implementing each country's real algorithm (NIT/RFC/
 * RUT/CUIT/NIF check digits) is out of scope until there are real non-EC
 * customers to justify it.
 *
 * Mirrored in Deno at supabase/functions/_shared/tax-id.ts — the EC branch
 * there calls the SQL RPC `is_valid_ec_ruc` instead of reimplementing the
 * checksum a third time; keep the non-EC branch in sync (enforced by
 * tests/features/taxIdParity.test.mjs).
 */

import { validateEcuadorianRuc, type RucKind } from "./ruc";

export type TaxIdCountry =
  | "EC"
  | "CO"
  | "MX"
  | "PE"
  | "CL"
  | "AR"
  | "ES"
  | "US"
  | "OTHER";

export const TAX_ID_COUNTRIES: ReadonlyArray<{ code: TaxIdCountry; label: string }> = [
  { code: "EC", label: "Ecuador" },
  { code: "CO", label: "Colombia" },
  { code: "MX", label: "México" },
  { code: "PE", label: "Perú" },
  { code: "CL", label: "Chile" },
  { code: "AR", label: "Argentina" },
  { code: "ES", label: "España" },
  { code: "US", label: "Estados Unidos" },
  { code: "OTHER", label: "Otro país" },
];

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

export const TAX_ID_FIELD_LABEL = "Número de identificación de tu negocio";

/** ISO-3166 alpha-2 stored in the DB as `tax_id_country`; falls back to 'OTHER' for anything unrecognized. */
export function normalizeTaxIdCountry(raw: string | null | undefined): TaxIdCountry {
  const code = (raw ?? "").trim().toUpperCase();
  return (TAX_ID_COUNTRIES.find((c) => c.code === code)?.code as TaxIdCountry | undefined) ?? "OTHER";
}

export function taxIdLocalName(country: TaxIdCountry | string | null | undefined): string {
  return LOCAL_NAME[normalizeTaxIdCountry(country as string)] ?? LOCAL_NAME.OTHER;
}

export function taxIdHelperText(country: TaxIdCountry | string | null | undefined): string {
  const normalized = normalizeTaxIdCountry(country as string);
  if (normalized === "EC") return "RUC de 13 dígitos.";
  return `${taxIdLocalName(normalized)} de tu negocio en su país de operación.`;
}

export function taxIdMaxLength(country: TaxIdCountry | string | null | undefined): number {
  return normalizeTaxIdCountry(country as string) === "EC" ? 13 : 20;
}

export interface TaxIdValidation {
  valid: boolean;
  kind?: RucKind | "generic";
  normalized?: string;
  /** Spanish, user-facing. */
  error?: string;
}

/** EC: digits only. Non-EC: alphanumeric + hyphens, 5-20 chars, not starting/ending in a hyphen. */
const GENERIC_TAX_ID_PATTERN = /^[A-Z0-9][A-Z0-9-]{3,18}[A-Z0-9]$/;

export function normalizeTaxId(raw: string, country: TaxIdCountry | string | null | undefined): string {
  const normalizedCountry = normalizeTaxIdCountry(country as string);
  if (normalizedCountry === "EC") {
    return raw.replace(/\D/g, "").slice(0, 13);
  }
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 20);
}

export function validateTaxId(raw: string, country: TaxIdCountry | string | null | undefined): TaxIdValidation {
  const normalizedCountry = normalizeTaxIdCountry(country as string);
  const value = raw.trim();

  if (normalizedCountry === "EC") {
    const result = validateEcuadorianRuc(value);
    return result.valid
      ? { valid: true, kind: result.kind, normalized: value }
      : { valid: false, error: result.error };
  }

  const upper = value.toUpperCase();
  if (!GENERIC_TAX_ID_PATTERN.test(upper)) {
    return {
      valid: false,
      error: `${taxIdLocalName(normalizedCountry)} inválido. Usa entre 5 y 20 caracteres alfanuméricos, sin espacios.`,
    };
  }
  return { valid: true, kind: "generic", normalized: upper };
}

/** Pure shape check (no country dispatch) — used server-side where enumeration resistance matters more than precision. */
export function isValidTaxIdShape(raw: string): boolean {
  const value = raw.trim();
  return /^\d{13}$/.test(value) || GENERIC_TAX_ID_PATTERN.test(value.toUpperCase());
}
