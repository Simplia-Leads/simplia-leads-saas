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

export const acceptsHumanHandoff = (message: string) =>
    /^(?:si|sip|sipi|claro|dale|por favor|de acuerdo|me parece|ok|vale)(?:\s+(?:gracias|por favor))?$/.test(fold(message));
