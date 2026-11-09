// Copia exacta de src/domain/phone/phoneNormalization.ts (paridad: tests/features/campaignsParity.test.mjs).
/**
 * Normalización de teléfonos a E.164 para campañas (importación de Excel y
 * cruce de respuestas por celular).
 *
 * Copia exacta en `supabase/functions/_shared/phone.ts` (prueba de paridad
 * `tests/features/campaignsParity.test.mjs`): el navegador normaliza
 * para mostrar la vista previa y el servidor vuelve a normalizar, porque nunca
 * confía en lo que manda el cliente.
 *
 * Sin reglas de país escritas a mano: un número local se completa con el
 * código de país por defecto que se le pasa (en campañas, el del número de
 * WhatsApp del negocio, `inferCallingCode`). La estructura de prefijos de la
 * UIT (zonas 1 y 7 de un dígito, una lista cerrada de dos dígitos, el resto de
 * tres) no es una regla de país: es cómo se leen todos los prefijos.
 */

export type PhoneNormalizationFailure = "empty" | "missing_country_code" | "invalid_length" | "invalid_characters";

export type PhoneNormalizationResult =
    | { ok: true; e164: string; digits: string }
    | { ok: false; reason: PhoneNormalizationFailure };

const MIN_E164_DIGITS = 8;
const MAX_E164_DIGITS = 15;

/** Prefijos de dos dígitos de la UIT. Los de un dígito son 1 y 7; el resto, tres. */
const TWO_DIGIT_CALLING_CODES = new Set([
    "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41", "43", "44", "45", "46", "47", "48", "49",
    "51", "52", "53", "54", "55", "56", "57", "58", "60", "61", "62", "63", "64", "65", "66",
    "81", "82", "84", "86", "90", "91", "92", "93", "94", "95", "98",
]);

export const digitsOnly = (value: unknown): string => String(value ?? "").replace(/\D/g, "");

/** Código de país de un número ya internacional (con o sin «+»). Vacío si no se puede leer. */
export const inferCallingCode = (internationalNumber: unknown): string => {
    const digits = digitsOnly(internationalNumber);
    if (digits.length < MIN_E164_DIGITS) return "";
    if (digits.startsWith("1") || digits.startsWith("7")) return digits.slice(0, 1);
    const two = digits.slice(0, 2);
    if (TWO_DIGIT_CALLING_CODES.has(two)) return two;
    return digits.slice(0, 3);
};

/**
 * Lleva un teléfono escrito a mano a E.164.
 * - Con «+» o «00» delante: ya es internacional.
 * - Si empieza por el código por defecto y le sobran al menos 7 dígitos: también.
 * - Si no: es local; se quita el prefijo troncal «0» y se antepone el código por defecto.
 */
export const normalizePhoneE164 = (raw: unknown, defaultCallingCode?: string | null): PhoneNormalizationResult => {
    const text = String(raw ?? "").trim();
    if (!text) return { ok: false, reason: "empty" };
    if (/[a-zA-Z]/.test(text)) return { ok: false, reason: "invalid_characters" };

    const compact = text.replace(/[\s().\-/]/g, "");
    const callingCode = digitsOnly(defaultCallingCode);
    let digits: string;

    if (compact.startsWith("+")) {
        digits = digitsOnly(compact);
    } else if (compact.startsWith("00")) {
        digits = digitsOnly(compact).slice(2);
    } else {
        const local = digitsOnly(compact);
        if (callingCode && local.startsWith(callingCode) && local.length - callingCode.length >= 7) {
            digits = local;
        } else {
            if (!callingCode) return { ok: false, reason: "missing_country_code" };
            digits = callingCode + local.replace(/^0+/, "");
        }
    }

    if (digits.length < MIN_E164_DIGITS || digits.length > MAX_E164_DIGITS) {
        return { ok: false, reason: "invalid_length" };
    }
    if (/^(\d)\1+$/.test(digits)) return { ok: false, reason: "invalid_length" };
    return { ok: true, e164: `+${digits}`, digits };
};

export const PHONE_NORMALIZATION_REASON_LABELS: Record<PhoneNormalizationFailure, string> = {
    empty: "Celular vacío",
    missing_country_code: "Falta el código de país",
    invalid_length: "El número no tiene una longitud válida",
    invalid_characters: "El celular tiene letras",
};
