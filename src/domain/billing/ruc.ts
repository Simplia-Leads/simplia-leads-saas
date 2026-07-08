/**
 * Ecuadorian RUC (Registro Único de Contribuyentes) validation.
 *
 * Pure domain rules — no React, no Supabase, no browser APIs. The same
 * algorithm is mirrored in Postgres as `public.is_valid_ec_ruc(text)`
 * (migration 20260706122000): keep both implementations in sync.
 *
 * Structure (13 digits):
 * - Digits 1–2: province code, 01–24 or 30 (30 = ecuatorianos en el exterior).
 * - Digit 3 decides the kind:
 *   - 0–5 → natural person. First 10 digits are a cédula (mod-10 check on
 *     digit 10); digits 11–13 are the establishment suffix (≠ "000").
 *   - 6   → public institution. Mod-11 check on digit 9 with coefficients
 *     [3,2,7,6,5,4,3,2]; digits 10–13 are the suffix (≠ "0000").
 *   - 9   → juridical person / foreign. Mod-11 check on digit 10 with
 *     coefficients [4,3,2,7,6,5,4,3,2]; digits 11–13 are the suffix (≠ "000").
 *   - 7–8 → invalid.
 * - Mod-11 remainder 1 yields an impossible check digit → invalid RUC.
 */

export type RucKind = 'natural' | 'public' | 'juridical';

export interface RucValidation {
  valid: boolean;
  kind?: RucKind;
  /** Spanish, user-facing (product language). */
  error?: string;
}

const RUC_LENGTH = 13;

const isValidProvince = (code: number): boolean =>
  (code >= 1 && code <= 24) || code === 30;

/**
 * Mod-10 check digit for natural-person RUCs (cédula algorithm).
 * `first9` = the first 9 digits; returns the expected 10th digit.
 */
export function computeNaturalCheckDigit(first9: string): number {
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    let product = Number(first9[i]) * (i % 2 === 0 ? 2 : 1);
    if (product > 9) product -= 9;
    sum += product;
  }
  return (10 - (sum % 10)) % 10;
}

const MOD11_INVALID = -1;

function computeMod11CheckDigit(digits: string, coefficients: number[]): number {
  let sum = 0;
  for (let i = 0; i < coefficients.length; i += 1) {
    sum += Number(digits[i]) * coefficients[i];
  }
  const remainder = sum % 11;
  if (remainder === 0) return 0;
  if (remainder === 1) return MOD11_INVALID;
  return 11 - remainder;
}

/**
 * Mod-11 check digit for public-institution RUCs.
 * `first8` = the first 8 digits; returns the expected 9th digit, or -1 if
 * the remainder makes the RUC impossible.
 */
export function computePublicCheckDigit(first8: string): number {
  return computeMod11CheckDigit(first8, [3, 2, 7, 6, 5, 4, 3, 2]);
}

/**
 * Mod-11 check digit for juridical-person RUCs.
 * `first9` = the first 9 digits; returns the expected 10th digit, or -1 if
 * the remainder makes the RUC impossible.
 */
export function computeJuridicalCheckDigit(first9: string): number {
  return computeMod11CheckDigit(first9, [4, 3, 2, 7, 6, 5, 4, 3, 2]);
}

export function validateEcuadorianRuc(raw: string): RucValidation {
  const value = raw.trim();

  if (!/^\d+$/.test(value)) {
    return { valid: false, error: 'El RUC solo puede contener dígitos.' };
  }
  if (value.length !== RUC_LENGTH) {
    return { valid: false, error: 'El RUC debe tener exactamente 13 dígitos.' };
  }

  const province = Number(value.slice(0, 2));
  if (!isValidProvince(province)) {
    return { valid: false, error: 'Los dos primeros dígitos del RUC no corresponden a una provincia válida.' };
  }

  const thirdDigit = Number(value[2]);

  if (thirdDigit <= 5) {
    if (value.slice(10) === '000') {
      return { valid: false, error: 'El RUC de persona natural debe terminar en un establecimiento distinto de 000 (normalmente 001).' };
    }
    if (computeNaturalCheckDigit(value.slice(0, 9)) !== Number(value[9])) {
      return { valid: false, error: 'El dígito verificador del RUC no es válido.' };
    }
    return { valid: true, kind: 'natural' };
  }

  if (thirdDigit === 6) {
    if (value.slice(9) === '0000') {
      return { valid: false, error: 'El RUC de institución pública debe terminar en un establecimiento distinto de 0000 (normalmente 0001).' };
    }
    if (computePublicCheckDigit(value.slice(0, 8)) !== Number(value[8])) {
      return { valid: false, error: 'El dígito verificador del RUC no es válido.' };
    }
    return { valid: true, kind: 'public' };
  }

  if (thirdDigit === 9) {
    if (value.slice(10) === '000') {
      return { valid: false, error: 'El RUC de sociedad debe terminar en un establecimiento distinto de 000 (normalmente 001).' };
    }
    if (computeJuridicalCheckDigit(value.slice(0, 9)) !== Number(value[9])) {
      return { valid: false, error: 'El dígito verificador del RUC no es válido.' };
    }
    return { valid: true, kind: 'juridical' };
  }

  return { valid: false, error: 'El tercer dígito del RUC no es válido (debe ser 0-5, 6 o 9).' };
}
