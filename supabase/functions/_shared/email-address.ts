// Copia exacta de src/domain/email/emailAddress.ts (paridad: tests/features/campaignsParity.test.mjs).
/**
 * Direcciones de correo de las Campañas por correo (Excel importado, «Responder
 * a», lista de «No contactar»).
 *
 * Copia exacta en `supabase/functions/_shared/email-address.ts` (paridad:
 * `tests/features/campaignsParity.test.mjs`): el navegador muestra la vista
 * previa del Excel y el servidor vuelve a validar cada fila.
 *
 * No es la normalización antiabuso de la prueba gratuita
 * (`src/domain/billing/emailIdentity.ts`): aquí NO se quitan puntos ni sufijos
 * `+algo`, porque el correo se usa para escribirle a esa persona tal cual.
 * Se pasa a minúsculas: en la práctica ningún proveedor distingue mayúsculas.
 * Sin reglas por país.
 */

export type EmailAddressRejection = "empty" | "too_long" | "invalid_format";

export type NormalizedEmailAddress =
    | { ok: true; email: string }
    | { ok: false; reason: EmailAddressRejection };

export const EMAIL_ADDRESS_REJECTION_LABELS: Record<EmailAddressRejection, string> = {
    empty: "Sin correo",
    too_long: "Correo demasiado largo",
    invalid_format: "No parece un correo válido",
};

const LOCAL_PART = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TOP_LEVEL = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

const invalid = (): NormalizedEmailAddress => ({ ok: false, reason: "invalid_format" });

export const normalizeEmailAddress = (raw: unknown): NormalizedEmailAddress => {
    let value = String(raw ?? "").trim();
    // «María Pérez <maria@ejemplo.com>» y «mailto:maria@ejemplo.com» también llegan en los Excel.
    const angle = value.match(/<([^<>]+)>\s*$/);
    if (angle) value = angle[1].trim();
    value = value.replace(/^mailto:/i, "").trim();
    if (!value) return { ok: false, reason: "empty" };
    if (value.length > 254) return { ok: false, reason: "too_long" };

    const at = value.indexOf("@");
    if (at <= 0 || at !== value.lastIndexOf("@") || at === value.length - 1) return invalid();
    const local = value.slice(0, at);
    const domain = value.slice(at + 1).toLowerCase();
    if (local.length > 64 || !LOCAL_PART.test(local)) return invalid();
    if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return invalid();

    const labels = domain.split(".");
    if (labels.length < 2 || labels.some((label) => !DOMAIN_LABEL.test(label))) return invalid();
    if (!TOP_LEVEL.test(labels[labels.length - 1])) return invalid();
    return { ok: true, email: `${local.toLowerCase()}@${domain}` };
};

export const isValidEmailAddress = (raw: unknown): boolean => normalizeEmailAddress(raw).ok;

/**
 * Errores de escritura frecuentes en el dominio. Solo se avisa: nunca se corrige
 * solo, porque «gmial.com» podría ser de verdad el dominio de alguien.
 */
const COMMON_DOMAIN_TYPOS: Record<string, string> = {
    "gmial.com": "gmail.com",
    "gmal.com": "gmail.com",
    "gamil.com": "gmail.com",
    "gnail.com": "gmail.com",
    "gmaill.com": "gmail.com",
    "gmail.co": "gmail.com",
    "gmail.con": "gmail.com",
    "gmail.cm": "gmail.com",
    "gmail.om": "gmail.com",
    "hotmial.com": "hotmail.com",
    "hotmai.com": "hotmail.com",
    "hotmal.com": "hotmail.com",
    "hotamil.com": "hotmail.com",
    "hotmail.co": "hotmail.com",
    "hotmail.con": "hotmail.com",
    "outlok.com": "outlook.com",
    "outllok.com": "outlook.com",
    "outlook.co": "outlook.com",
    "outlook.con": "outlook.com",
    "yaho.com": "yahoo.com",
    "yhaoo.com": "yahoo.com",
    "yahoo.co": "yahoo.com",
    "yahoo.con": "yahoo.com",
    "iclud.com": "icloud.com",
    "icloud.co": "icloud.com",
};

/** «maria@gmial.com» → «maria@gmail.com»; null si no hay sugerencia. */
export const suggestEmailTypo = (email: string): string | null => {
    const value = String(email ?? "").trim().toLowerCase();
    const at = value.lastIndexOf("@");
    if (at <= 0) return null;
    const fix = COMMON_DOMAIN_TYPOS[value.slice(at + 1)];
    return fix ? `${value.slice(0, at)}@${fix}` : null;
};

/** «maria@ejemplo.com» → «ma***@ejemplo.com», para mostrarlo en la página pública de baja. */
export const maskEmailAddress = (email: string): string => {
    const value = String(email ?? "").trim();
    const at = value.lastIndexOf("@");
    if (at <= 0) return "";
    const local = value.slice(0, at);
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}${"*".repeat(Math.max(1, Math.min(6, local.length - visible.length)))}${value.slice(at)}`;
};
