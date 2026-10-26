/**
 * Datos del lead en UN solo mensaje (2026-10-26, todos los negocios).
 *
 * Antes el motor pedía un dato por turno («¿me comparte su nombre?», luego el
 * correo, luego la ciudad…). Ahora pide todos los pendientes juntos, en una
 * lista, sin decir cuáles son opcionales. Al responder:
 * - correo y teléfono se reconocen sin modelo;
 * - lo demás (nombre, ciudad, datos propios) lo extrae `gpt-4.1-mini` con la
 *   clave del bot del negocio, en UNA llamada y solo si quedan datos de texto;
 * - un obligatorio que falta se vuelve a pedir (solo esos); un opcional que
 *   falta se omite y no se vuelve a pedir.
 *
 * Este archivo es puro (sin red ni base) para probarlo con node + jiti:
 * tests/features/leadFieldGrouping.test.mjs.
 */

export type GroupableLeadField = { key: string; label: string; valueType: string; required: boolean };

const EMAIL_PATTERN = /[^\s@,;:<>()]+@[^\s@,;:<>()]+\.[^\s@,;:<>()]{2,}/;
const PHONE_PATTERN = /\+?\d[\d\s().-]{6,}\d/;

export const LEAD_EXTRACTION_MODEL = "gpt-4.1-mini";

/** «Para continuar, compártame por favor:» + una viñeta por dato. Nunca dice «opcional». */
export const groupedLeadFieldsQuestion = (labels: string[], lead = "Para continuar, compártame por favor:"): string =>
    [lead, ...labels.map((label) => `• ${label}`)].join("\n");

/** Etiqueta que ve el cliente para cada dato de la lista. */
export const groupedLeadFieldLabel = (key: string, label: string): string => {
    if (key === "full_name") return "Nombre y apellido";
    if (key === "email") return "Correo electrónico";
    if (key === "phone") return "Número de contacto";
    if (key === "city") return "Ciudad";
    if (key === "national_id") return "Número de identificación";
    if (key === "age") return "Edad";
    const clean = label.trim();
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : key;
};

/** Correo y teléfono, sin modelo. El teléfono se busca fuera del correo. */
export const extractDeterministicLeadValues = (
    fields: Array<Pick<GroupableLeadField, "key">>,
    message: string,
): Record<string, string> => {
    const values: Record<string, string> = {};
    const keys = new Set(fields.map((field) => field.key));
    const email = message.match(EMAIL_PATTERN)?.[0] ?? "";
    if (keys.has("email") && email) values.email = email.replace(/[.]+$/, "");
    const withoutEmail = email ? message.replace(email, " ") : message;
    const phone = withoutEmail.match(PHONE_PATTERN)?.[0] ?? "";
    if (keys.has("phone") && phone) values.phone = phone.trim();
    return values;
};

export const LEAD_EXTRACTION_SYSTEM = [
    "Extraes datos de contacto que un cliente escribió en UN mensaje de chat.",
    "Recibes la lista de datos pedidos (key, etiqueta, tipo) y el mensaje.",
    "Devuelve SOLO un objeto JSON {\"<key>\": \"<valor>\" | null} con exactamente esas keys.",
    "Copia el valor tal como lo escribió el cliente, sin inventar, sin completar y sin corregir.",
    "Si un dato no aparece en el mensaje, usa null. Nunca uses el mismo texto para dos datos distintos.",
    "Un nombre de persona nunca es una ciudad ni al revés. Un número de teléfono nunca es una edad.",
    "Si el mensaje es una pregunta o no contiene ningún dato, devuelve null en todas las keys.",
].join("\n");

export const buildLeadExtractionUserContent = (fields: GroupableLeadField[], message: string): string =>
    JSON.stringify({
        fields: fields.map((field) => ({ key: field.key, label: field.label, type: field.valueType })),
        message,
    });

/** Lee la respuesta del modelo: solo keys pedidas, solo textos no vacíos, recortados. */
export const parseLeadExtraction = (raw: string, keys: string[]): Record<string, string> => {
    const cleaned = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    let parsed: unknown;
    try {
        parsed = JSON.parse(cleaned);
    } catch {
        return {};
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const values: Record<string, string> = {};
    for (const key of keys) {
        const value = (parsed as Record<string, unknown>)[key];
        if (typeof value === "string" || typeof value === "number") {
            const text = String(value).trim().slice(0, 200);
            if (text) values[key] = text;
        }
    }
    return values;
};

/** Clave de idempotencia por dato: el RPC solo admite un dato por id de mensaje. */
export const leadFieldTurnMessageId = (messageId: string, key: string): string => `${messageId}#${key}`;
