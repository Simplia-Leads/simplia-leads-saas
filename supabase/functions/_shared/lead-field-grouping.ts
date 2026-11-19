/**
 * Datos del lead en UN solo mensaje (2026-10-26, todos los negocios).
 *
 * Antes el motor pedía un dato por turno («¿me comparte su nombre?», luego el
 * correo, luego la ciudad…). Ahora pide todos los pendientes juntos, en una
 * lista, sin decir cuáles son opcionales. Al responder:
 * - correo y teléfono se reconocen sin modelo;
 * - lo demás (nombre, ciudad, datos propios) lo extrae el modelo del bot con la
 *   clave del bot del negocio, en UNA llamada y solo si quedan datos de texto;
 * - un obligatorio que falta se vuelve a pedir (solo esos); un opcional que
 *   falta se omite y no se vuelve a pedir.
 *
 * Este archivo es puro (sin red ni base) para probarlo con node + jiti:
 * tests/features/leadFieldGrouping.test.mjs.
 */

export type GroupableLeadField = { key: string; label: string; valueType: string; required: boolean };

const EMAIL_PATTERN = /[^\s@,;:<>()]+@[^\s@,;:<>()]+\.[^\s@,;:<>()]{2,}/;
// Dentro de una línea: con `\s` la regla cruzaba saltos de línea y pegaba el celular a la cédula de la
// línea siguiente en un solo «número» de 20 dígitos (PRODESEG, conversación 19, 2026-11-18).
const PHONE_PATTERN = /\+?\d[\d \t().-]{6,}\d/g;

/** Tope del nombre de un dato: el de un negocio medía 104 y el mensaje salía cortado (antes 100). */
export const LEAD_FIELD_LABEL_MAX = 300;
/** Tope de lo que responde el cliente: la lista de una familia pasaba de 200. */
export const LEAD_FIELD_VALUE_MAX = 1000;

/**
 * Teléfonos posibles del mensaje, por segmento (línea, coma o punto y coma). Un candidato con
 * espacios que no valida entero se prueba también por partes: «0995657852 1723223995».
 */
export const phoneCandidates = (message: string): string[] => {
    const candidates: string[] = [];
    for (const segment of message.split(/[\n\r,;]+/)) {
        for (const match of segment.match(PHONE_PATTERN) ?? []) {
            const candidate = match.trim();
            candidates.push(candidate);
            const parts = candidate.split(/\s+/).filter((part) => /\d{7,}/.test(part));
            if (parts.length > 1) candidates.push(...parts);
        }
    }
    return candidates;
};


/** «Para continuar, compártame por favor:» + una viñeta por dato. Nunca dice «opcional». */
export const groupedLeadFieldsQuestion = (labels: string[], lead = "Para continuar, compártame por favor:"): string =>
    [lead, ...labels.map((label) => `• ${label}`)].join("\n");

/** Encabezado tras guardar parte de los datos. */
export const AFTER_CAPTURE_LEAD = "Gracias. Para continuar, aún necesito:";

/*
 * «Pedir los datos en dos mensajes» (2026-11-18), opción de cada negocio. Con ella el asistente pide
 * primero el grupo 1 (contacto) y, cuando está completo, el grupo 2 (lo del producto), con un
 * encabezado propio. Lo que el cliente adelante del grupo 2 se lee igual. Vive en
 * `qualifying_tree_snapshot.config` (bre.qualifying_config); sin esas claves se pide todo junto.
 */
export const DEFAULT_SECOND_MESSAGE_LEAD = "Para cotizar su {producto}, compártame:";
export const SECOND_MESSAGE_LEAD_MAX = 200;

export type LeadMessageGroup = 1 | 2;
export type LeadMessageSettings = { split: boolean; secondLead: string; groups: Record<string, LeadMessageGroup> };

export const leadMessageSettings = (config: unknown): LeadMessageSettings => {
    const raw = config && typeof config === "object" ? config as Record<string, unknown> : {};
    const groups: Record<string, LeadMessageGroup> = {};
    const rawGroups = raw.leadMessageGroups;
    if (rawGroups && typeof rawGroups === "object" && !Array.isArray(rawGroups)) {
        for (const [key, value] of Object.entries(rawGroups as Record<string, unknown>)) {
            if (value === 1 || value === 2) groups[key] = value;
        }
    }
    const lead = typeof raw.secondMessageLead === "string" ? raw.secondMessageLead.trim() : "";
    return { split: raw.splitLeadRequest === true, secondLead: lead || DEFAULT_SECOND_MESSAGE_LEAD, groups };
};

/** El grupo que eligió el negocio o, si no eligió, el de siempre: un dato de una ruta va en el segundo. */
export const leadMessageGroupOf = (settings: LeadMessageSettings, key: string, routeBound: boolean): LeadMessageGroup =>
    settings.groups[key] ?? (routeBound ? 2 : 1);

/** Los pendientes que se piden ahora: los del primer grupo que todavía tenga alguno. */
export const currentLeadMessage = <T>(
    pending: T[],
    groupOf: (item: T) => LeadMessageGroup,
): { group: LeadMessageGroup; fields: T[] } => {
    const group: LeadMessageGroup = pending.some((item) => groupOf(item) === 1) ? 1 : 2;
    return { group, fields: pending.filter((item) => groupOf(item) === group) };
};

/** Encabezado del segundo mensaje. Con {producto} y sin producto elegido, null: va el de siempre. */
export const secondMessageLeadText = (template: string, product: string | null | undefined): string | null => {
    const name = String(product ?? "").trim();
    if (template.includes("{producto}") && !name) return null;
    return template.split("{producto}").join(name);
};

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

/**
 * Correo y teléfono, sin modelo. El teléfono se busca fuera del correo. Con `acceptPhone`, solo se
 * da por resuelto un candidato que valide (la cédula no es un celular): si ninguno valida, el
 * teléfono queda para el modelo en vez de quedar «dado pero inválido».
 */
export const extractDeterministicLeadValues = (
    fields: Array<Pick<GroupableLeadField, "key">>,
    message: string,
    acceptPhone?: (candidate: string) => boolean,
): Record<string, string> => {
    const values: Record<string, string> = {};
    const keys = new Set(fields.map((field) => field.key));
    const email = message.match(EMAIL_PATTERN)?.[0] ?? "";
    if (keys.has("email") && email) values.email = email.replace(/[.]+$/, "");
    const withoutEmail = email ? message.replace(email, "\n") : message;
    const candidates = phoneCandidates(withoutEmail);
    const phone = acceptPhone ? candidates.find((candidate) => acceptPhone(candidate)) : candidates[0];
    if (keys.has("phone") && phone) values.phone = phone;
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
            const text = String(value).trim().slice(0, LEAD_FIELD_VALUE_MAX);
            if (text) values[key] = text;
        }
    }
    return values;
};

/** Clave de idempotencia por dato: el RPC solo admite un dato por id de mensaje. */
export const leadFieldTurnMessageId = (messageId: string, key: string): string => `${messageId}#${key}`;
