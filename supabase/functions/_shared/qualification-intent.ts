export type GlobalConversationIntent = "human_request" | "human_doubt" | "greeting" | "other";

const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Explicit requests take precedence over a pending question or lead field. */
export const classifyGlobalConversationIntent = (message: string): GlobalConversationIntent => {
    const value = fold(message);
    if (/\b(?:habl\w*|ahb\w*|ablar|convers\w*|contact\w*|pas\w*|comunic\w*|atend\w*)\b.{0,35}\b(?:asesor(?:a|es)?|persona|alguien|humano|agente|ejecutivo)\b/.test(value)
        || /\b(?:quiero|necesito|prefiero)\b.{0,25}\b(?:asesor(?:a|es)?|persona|alguien|humano|agente)\b/.test(value)
        || /\b(?:y mi asesor|donde esta mi asesor)\b/.test(value)) return "human_request";
    if (/\b(?:tengo dudas|no entiendo|no comprendo|necesito ayuda|estoy confundid\w*)\b/.test(value)) return "human_doubt";
    if (/^(?:h+o+l+a+|h+o+a+|o+l+a+|buenas?|buenos dias|buenas tardes|buenas noches|hey|saludos)(?:\s+(?:que tal|buen dia))?$/.test(value)) return "greeting";
    return "other";
};

/**
 * After a confirmed booking, only a NEW booking reopens qualification
 * ("quiero agendar otra reunión", "otra cita para mi esposa"). Cancelling,
 * rescheduling or asking about the booked one stays with the regular assistant.
 */
export const wantsAnotherBooking = (message: string): boolean => {
    const value = fold(message);
    if (/\b(?:cancel\w*|anul\w*|reagend\w*|reprogram\w*|cambi\w*|mover|posponer)\b/.test(value)) return false;
    return /\b(?:otra|otro|nueva|nuevo|segunda|segundo|adicional)\s+(?:cita|reunion|reserva|turno|cotizacion|consulta)\b/.test(value)
        || /\b(?:agendar|reservar|separar|sacar)\s+(?:otra|otro|una nueva|un nuevo)\b/.test(value)
        || (/\b(?:cita|reunion|cotizacion|reserva)\s+(?:para|de)\s+(?:mi|otra persona|alguien mas)\b/.test(value)
            && /\b(?:otra|tambien|ademas|adicional)\b/.test(value));
};

export const acceptsHumanHandoff = (message: string) =>
    /^(?:si|sip|sipi|claro|dale|por favor|de acuerdo|me parece|ok|vale)(?:\s+(?:gracias|por favor))?$/.test(fold(message));

/**
 * A concrete question about the business ("a cuanto esta el seguro vehicular",
 * "que es el seguro de hogar") even without a question mark. Only consulted
 * after option matching failed, so "quiero el vehicular" is never swallowed.
 */
export const looksLikeInformationRequest = (message: string): boolean => {
    if (/[?¿]/.test(message)) return true;
    const value = fold(message);
    return /^(?:que|cual|cuales|cuanto|cuanta|cuantos|cuantas|como|donde|cuando|por que|porque|para que|tienen|hay|ofrecen|venden|pueden|puedo|se puede|a cuanto|cuesta|incluye|cubre|explicame|expliqueme|me explica|me explicas|me dices|me dice|quisiera saber|quiero saber|info de|informacion de|informacion sobre)\b/.test(value)
        || /\b(?:precio|precios|cuesta|cuestan|costo|costos|valor|cuanto|cubre|cobertura|coberturas|requisito|requisitos|incluye|beneficio|beneficios|deducible|diferencia)\b/.test(value)
        || /\b(?:quiero|quisiera|necesito|deseo|me das|me da|me puede dar)\s+(?:mas\s+)?(?:info|informacion|ifnoracion|infomacion|detalles)\b/.test(value);
};

// Words that never belong to a person's name: they reveal that the visitor
// answered the name request with something else ("quiero ifnoracion").
// Articles such as "de"/"la" are deliberately allowed ("María de la Cruz").
const NON_NAME_WORDS = new Set([
    "quiero", "quisiera", "necesito", "deseo", "busco", "info", "informacion", "ifnoracion", "infomacion",
    "hola", "ola", "buenas", "buenos", "buen", "dia", "dias", "tardes", "noches", "seguro", "seguros",
    "precio", "precios", "cotizar", "cotizacion", "gracias", "si", "no", "ok", "vale", "ayuda", "asesor",
    "asesora", "asesoria", "que", "cual", "cuanto", "como", "donde", "tengo", "tiene", "tienen", "saber",
    "conocer", "vehicular", "vehiculo", "medico", "vida", "hogar", "plan", "planes", "producto", "productos",
    "servicio", "servicios", "por", "favor", "para", "con", "un", "una", "uno", "mi", "me", "es", "esta",
    "estoy", "hablar", "persona", "agendar", "cita", "reunion", "interesa", "interesado", "interesada",
    "nada", "prefiero", "omitir", "aplica", "otro", "otra", "ustedes", "empresa", "hacen", "venden",
]);

/**
 * Extracts a full name ("me llamo Ana Pérez" → "Ana Pérez"). Returns null when
 * the message is not a plausible first + last name. `singleName` tells the
 * caller that only one plausible word arrived, so it can ask for the surname.
 */
export const extractPersonName = (message: string): { name: string | null; singleName: boolean } => {
    const raw = message.trim()
        .replace(/^(?:hola[,!.\s]+)?(?:me llamo|mi nombre es|mi nombre|soy|nombre\s*:?)\s+/i, "")
        .replace(/[.!,;]+$/g, "").trim();
    if (!raw || /[?¿@\d]/.test(raw)) return { name: null, singleName: false };
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length > 5 || !words.every((word) => /^\p{L}[\p{L}'-]*$/u.test(word))) {
        return { name: null, singleName: false };
    }
    if (words.some((word) => NON_NAME_WORDS.has(fold(word)))) return { name: null, singleName: false };
    if (words.length === 1) return { name: null, singleName: words[0].length >= 2 };
    return { name: words.join(" "), singleName: false };
};
