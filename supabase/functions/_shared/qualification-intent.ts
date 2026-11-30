export type GlobalConversationIntent = "human_request" | "human_doubt" | "greeting" | "other";

const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// «No quiero asesoría, quiero cotizar» is about the service, so «asesor» stops at the person.
// The gap never crosses a new wish: «no quiero reunión, quiero que un asesor me llame» asks for one (conversation 19).
const DECLINES_PERSON = /\b(?:no|ni|tampoco)\s+(?:me\s+)?(?:quiero|queria|queiro|quisiera|necesito|deseo|quise|pedi|busco|hace falta)\b(?:(?!\b(?:quiero|quisiera|prefiero|pero|sino|mejor|solo)\b).){0,30}\b(?:asesor(?:a|es)?|ayuda|persona|alguien|nadie|humano|agente|ejecutivo|que me (?:llamen|contacten|escriban))\b|^(?:prefiero\s+(?:seguir|continuar)|sigamos|continuemos)(?:\s+(?:aqui|aca|por aqui|por aca|contigo|con usted|asi))?$/;

/** «No quiero un asesor», «prefiero seguir por aquí». Read as asking for one until 2026-11-05. */
export const declinesPerson = (message: string): boolean => DECLINES_PERSON.test(fold(message));

const BARE_PERSON = /^(?:con\s+)?(?:una?\s+)?(?:persona|humano|agente|ejecutivo|asesor|asesora)$/;
// «Que me llame un asesor», «prefiero que me llamen», «que me contacten» (conversation 19 of PRODESEG).
const CONTACT_ME = /\b(?:que|me)\s+(?:me\s+)?(?:llamen|llame|contacten|contacte|escriban|escriba)\b/;
/** One word and nothing else: it asks for a person, unless the question on screen offers «Persona natural». */
export const isBarePersonRequest = (message: string): boolean => BARE_PERSON.test(fold(message));

// Whole-message only: «esto no sirve» is about us, «mi sistema no funciona» is what the visitor needs.
const COMPLAINT = /^(?:(?:pero|es que|ya|oye|oiga|bueno)\s+)*(?:(?:esto|eso|usted|ustedes|tu|(?:este|el|su|tu)\s+(?:chat|bot|asistente|servicio))\s+)?no\s+(?:sirve\w*|funciona\w*|me\s+(?:ayuda\w*|responde\w*|entiende\w*|sirve\w*|atiende\w*))(?:\s+(?:para nada|nada|de nada|bien|gracias))?$|^(?:(?:que|muy|esto es|es|son|un|una|el|su)\s+)*(?:pesim[oa]s?(?:\s+(?:servicio|atencion|bot|chat|asistente))?|mal servicio|mala atencion|estafa)$|^estoy\s+(?:molest[oa]|hart[oa]|enojad[oa])(?:\s+con\s+(?:esto|ustedes|usted|el servicio))?$|^que mal$/;
const STANDALONE_DOUBT = /^(?:(?:hola|bueno|pues|es que|la verdad|ok|ya|disculpe|disculpa)\s+)*(?:tengo\s+(?:(?:muchas|unas|algunas|una|varias)\s+)?dudas?|necesito\s+(?:una\s+)?ayuda|ayuda|estoy\s+confundid[oa])(?:\s+(?:por favor|porfa|gracias))?$/;

export const isComplaint = (message: string): boolean => COMPLAINT.test(fold(message));

/**
 * A doubt or complaint with nothing else in it. Only this offers a person in front of a question: in
 * «necesito ayuda con un seguro vehicular» the visitor is answering it.
 */
export const standsAloneAsDoubt = (message: string): boolean => {
    const value = fold(message);
    return STANDALONE_DOUBT.test(value) || COMPLAINT.test(value);
};

// «Cancelar» alone is about a booking; «cancelar mi seguro actual» is about something else.
const BOOKING_CHANGE = /\b(?:reagend\w*|reprogram\w*)\b|\b(?:cancel\w*|anul\w*|pospon\w*|cambi\w*|mover|modific\w*)\b.{0,25}\b(?:hora|fecha|dia|cita|reunion|reserva|turno)\b|^(?:(?:quiero|quisiera|necesito|deseo|me gustaria|voy a|puedo)\s+)?(?:cancel\w*|anul\w*)(?:\s+(?:eso|esto|todo|por favor|porfa|gracias))?$/;
const KEEPS_BOOKING = /\bno\s+(?:quiero|deseo|voy a)\s+(?:cancel|anul|reagend|reprogram|pospon|cambi|mover|modific)/;

/** Cancelling or moving a booking. Mentions a «cita», so it used to read as asking for one. */
export const managesBooking = (message: string): boolean => {
    const value = fold(message);
    return BOOKING_CHANGE.test(value) && !KEEPS_BOOKING.test(value);
};

/** Explicit requests take precedence over a pending question or lead field. */
export const classifyGlobalConversationIntent = (message: string): GlobalConversationIntent => {
    if (declinesPerson(message)) return "other";
    // «Para otra persona» says who it is for, not that they want to talk to someone.
    const value = fold(message).replace(/\bpara\s+(?:otra|una|esa|mi)\s+persona\b/g, " ").replace(/\s+/g, " ").trim();
    if (/\b(?:habl\w*|ahb\w*|ablar|convers\w*|contact\w*|pas\w*|comunic\w*|atend\w*|llam(?:e|en|ar\w*))\b.{0,35}\b(?:asesor(?:a|es)?|persona|alguien|humano|agente|ejecutivo)\b/.test(value)
        || /\b(?:quiero|necesito|prefiero)\b.{0,25}\b(?:asesor(?:a|es)?|persona|alguien|humano|agente)\b/.test(value)
        || /\b(?:y mi asesor|donde esta mi asesor)\b/.test(value)
        || CONTACT_ME.test(value)
        || BARE_PERSON.test(value)) return "human_request";
    if (/\b(?:tengo dudas|tengo una duda|no entiendo|no comprendo|necesito ayuda|estoy confundid\w*)\b/.test(value)
        || standsAloneAsDoubt(value)) return "human_doubt";
    if (/^(?:h+o+l+a+|h+o+a+|o+l+a+|buenas?|buenos dias|buenas tardes|buenas noches|hey|saludos)(?:\s+(?:que tal|buen dia))?$/.test(value)) return "greeting";
    return "other";
};

export type FirstMessageKind = "greeting" | "about" | "booking" | "intent";

/**
 * Telegram abre todo chat nuevo con «/start», y la espera de agrupación lo junta con lo que el
 * cliente escriba después. Solo «/start» es una apertura; lo que venga detrás es el mensaje
 * (2026-11-04, PRODESEG, conversación 8: «/start» + «estoy buscando un seguro» se trató como saludo).
 */
export const withoutChannelCommand = (message: string): string =>
    String(message || "").trim().replace(/^\/start\b\s*/i, "");

// Words that carry no topic: a first message made only of these is an opener.
const OPENER_WORDS = new Set([
    "hola", "ola", "holi", "buenas", "buenos", "buen", "dia", "dias", "tardes", "noches", "hey", "saludos",
    "que", "tal", "como", "esta", "estan", "estas", "info", "informacion", "infomacion", "ifnoracion",
    "informes", "mas", "quiero", "quisiera", "deseo", "necesito", "solicito", "me", "puede", "pueden",
    "podria", "podrian", "dar", "brindar", "gustaria", "tener", "una", "un", "consulta", "ayuda", "por",
    "favor", "porfa", "gracias", "ok", "okay", "si", "hello", "hi", "bueno", "alguien", "hay", "a", "y",
]);
const ABOUT_CORE = /^(?:que (?:hacen|ofrecen|venden|tienen|es esto|hacen ustedes|ofrecen ustedes|venden ustedes|me ofrecen|me pueden ofrecer|servicios (?:tienen|ofrecen|brindan|dan)|productos (?:tienen|ofrecen|venden))|a que se dedican|quienes son|quienes son ustedes|de que se trata|como funciona|en que (?:me )?(?:pueden|puede|puedes|podrian) ayudar|como me pueden ayudar)$/;
const BOOKING_VERB = /\b(?:agend\w*|reserv\w*|separ\w*|apart\w*|coordin\w*)\b/;
const BOOKING_WANT = /\b(?:quiero|quisiera|necesito|deseo|gustaria|puedo|podria|se puede|busco|solicito)\b.{0,25}\b(?:cita|reunion|turno|videollamada)\b/;

/**
 * Kind of the FIRST message of a conversation (2026-10-14). Only an opener with
 * no topic ("hola", "info", "una consulta") gets the business's welcome
 * template; "qué hacen" gets the welcome plus a short answer; a concrete
 * question is answered directly and a booking request goes straight into the
 * flow — neither gets the welcome. Mirrored in n8n (QUALIFICATION_RUNTIME_ADVANCE).
 */
export const classifyFirstMessage = (message: string): FirstMessageKind => {
    const value = fold(withoutChannelCommand(message)).replace(/\bh?o+l+a+s?\b/g, "hola").replace(/\s+/g, " ").trim();
    if (!value) return "greeting";
    if ((BOOKING_VERB.test(value) || BOOKING_WANT.test(value)) && !(BOOKING_CHANGE.test(value) && !KEEPS_BOOKING.test(value))) return "booking";
    const tokens = value.split(" ");
    if (tokens.length <= 12 && tokens.every((token) => OPENER_WORDS.has(token))) return "greeting";
    const core = value
        .replace(/^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|buen dia|saludos|hey|que tal)\s+)+/, "")
        .replace(/\s+(?:por favor|porfa|gracias)$/, "").trim();
    if (ABOUT_CORE.test(core)) return "about";
    return "intent";
};

/**
 * The visitor explicitly asks to book, typos included («ahendar», «agedame», «agendame»).
 * Used to undo a handoff when the visitor wants to book after all (2026-10-27).
 */
export const wantsToBook = (message: string): boolean => {
    const value = fold(message);
    if (managesBooking(message)) return false;
    // «No quiero reunión» refuses one (conversation 19). Read with punctuation: «no, quiero agendar» still wants it.
    const raw = message.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    if (/\b(?:no|tampoco)\s+(?:me\s+)?(?:quiero|quisiera|deseo|necesito|busco)\b[^,.;!?\n]{0,20}\b(?:cita|reunion|turno|videollamada|agend\w*)\b/.test(raw)) return false;
    return classifyFirstMessage(message) === "booking"
        || /\ba[gjh]e?n?d[aeo]\w*/.test(value)
        || /\b(?:quiero|quisiera|necesito|deseo|puedo|podria)\b.{0,20}\b(?:cita|reunion|turno)\b/.test(value);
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

// The reply has to START by accepting…
const HANDOFF_ACCEPT_HEAD =
    /^(?:si|sip|sipi|claro|dale|ok|okay|vale|de acuerdo|por favor|por supuesto|perfecto|listo|esta bien|me parece)\b/;
// …and every other word must be part of saying yes or of asking to be contacted. A closed list on
// purpose: «sí, el vehicular» answers something else, and a model would happily call it acceptance.
const HANDOFF_ACCEPT_WORDS = new Set([
    "si", "sip", "sipi", "claro", "dale", "ok", "okay", "vale", "de", "acuerdo", "por", "favor", "porfa",
    "porfavor", "supuesto", "perfecto", "listo", "esta", "bien", "me", "parece", "gracias", "que", "le",
    "nos", "lo", "hagalo", "adelante", "quiero", "avise", "avisen", "aviseme", "avisenme", "avisele",
    "avisenle", "contacte", "contacten", "contacteme", "contactenme", "llame", "llamen", "llameme",
    "llamenme", "escriba", "escriban", "escribame", "escribanme",
]);
// A «sí» that postpones or hedges is not accepting now.
const HANDOFF_ACCEPT_BLOCKERS = /\b(?:no|nada|luego|despues|mas tarde|todavia|aun|pero|manana)\b/;

/**
 * The visitor's answer to «¿desea que le avise a una persona del equipo?» (the offer after a doubt or a
 * complaint, qualification-runtime-api). It only counts for the message right after the offer.
 *
 * Until 2026-11-30 only a bare «sí» counted: «sí claro» or «sí, avísele» did not hand off, the visitor
 * believed someone had been told, and no notice went out.
 */
export const acceptsHumanHandoff = (message: string): boolean => {
    if (/[?¿]/.test(message)) return false;
    const value = fold(message);
    if (!value || HANDOFF_ACCEPT_BLOCKERS.test(value)) return false;
    const words = value.split(" ");
    if (words.length > 8 || !HANDOFF_ACCEPT_HEAD.test(value)) return false;
    return words.every((word) => HANDOFF_ACCEPT_WORDS.has(word));
};

/** A short confirmation after the assistant explicitly offered to advance. */
export const acceptsAdvanceOffer = (message: string): boolean =>
    /^(?:(?:a ver|bueno|pues|entonces)\s+)*(?:si|sip|sipi|claro|de acuerdo|adelante|ok|vale|va|dale|continuemos|por favor)$/.test(fold(message));

/**
 * Consent to start booking from a business WITHOUT filter questions («sí», «claro, quiero
 * agendar», «dale, con gusto»). A question mark or an information request is never consent
 * («sí, ¿y cuánto cuesta?»), so those keep being answered first (2026-10-28, Coriesgos).
 */
export const acceptsBookingConsent = (message: string): boolean => {
    if (/[?¿]/.test(message)) return false;
    const value = fold(message).replace(/[,.!;:]+/g, " ").replace(/\s+/g, " ").trim();
    if (!value || value.split(" ").length > 8) return false;
    return /^(?:(?:a ver|bueno|pues|entonces)\s+)*(?:si|sip|sipi|claro|dale|ok|okay|vale|va|de acuerdo|por supuesto|con gusto|adelante|perfecto|listo|por favor)\b/.test(value)
        && !/\b(?:no|nada|luego|despues|mas tarde|todavia)\b/.test(value);
};

/**
 * A concrete question about the business ("a cuanto esta el seguro vehicular",
 * "que es el seguro de hogar") even without a question mark. Only consulted
 * after option matching failed, so "quiero el vehicular" is never swallowed.
 */
// Fillers that open a question ("pero qué vende", "a ver, cuánto cuesta").
const LEADING_FILLERS = /^(?:(?:pero|y|a ver|oye|oiga|entonces|ok|okay|bueno|ya|disculpa|disculpe|perdon|una pregunta|pregunta|e|eh)\s+)+/;

export const looksLikeInformationRequest = (message: string): boolean => {
    if (/[?¿]/.test(message)) return true;
    const value = fold(message).replace(LEADING_FILLERS, "");
    return /^(?:que|cual|cuales|cuanto|cuanta|cuantos|cuantas|como|donde|cuando|por que|porque|para que|tienen|hay|ofrecen|venden|pueden|puedo|se puede|a cuanto|cuesta|incluye|cubre|explicame|expliqueme|me explica|me explicas|me dices|me dice|quisiera saber|quiero saber|me gustaria saber|quisiera conocer|quiero conocer|me gustaria conocer|cuentame|cuenteme|me cuenta\w*|hablame|hableme|info de|informacion de|informacion sobre)\b/.test(value)
        || /\b(?:precio|precios|cuesta|cuestan|costo|costos|valor|cuanto|cubre|cobertura|coberturas|requisito|requisitos|incluye|beneficio|beneficios|deducible|diferencia)\b/.test(value)
        || /\b(?:quiero|quisiera|necesito|deseo|busco|me das|me da|me puede dar)\s+(?:mas\s+)?(?:info|informacion|ifnoracion|infomacion|detalles)\b/.test(value);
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
    // Lo que se responde pensando en agendar: «el primer horario disponible» quedó guardado como nombre (QA por el chat,
    // 2026-11-05). Sin «domingo», «segundo», «julio» ni «abril», que sí son nombres.
    "horario", "horarios", "hora", "horas", "disponible", "disponibles", "primer", "primero", "primera", "ultimo", "ultima",
    "siguiente", "proximo", "proxima", "fecha", "fechas", "opcion", "opciones", "turno", "semana", "hoy", "ayer", "manana", "tarde",
    "temprano", "pronto", "ahora", "luego", "despues", "antes", "cuando", "puedan", "pueda", "tengan", "tenga", "cualquier", "cualquiera",
    "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "a", "al", "en", "lo",
]);

// «La Torre Ana» es un apellido; «el más barato» y «los dos» no. Un artículo al empezar solo vale seguido de una mayúscula.
const ARTICLES = new Set(["el", "la", "los", "las"]);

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
    if (ARTICLES.has(fold(words[0])) && !/^\p{Lu}/u.test(words[1] ?? "")) return { name: null, singleName: false };
    if (words.length === 1) return { name: null, singleName: words[0].length >= 2 };
    return { name: words.join(" "), singleName: false };
};

/**
 * The visitor did not understand the pending question ("¿qué es esto?",
 * "no entiendo", "¿para qué?"). Not the same as answering with something that
 * fits no option: a confusion is explained, never counted as a failed attempt
 * and never sent to "Otro" (live QA 2026-10-15, conversations 61 and 63).
 */
export const looksLikeConfusion = (message: string): boolean => {
    const value = fold(message).replace(LEADING_FILLERS, "");
    if (!value) return false;
    return /^(?:como|que|e|eh|ah|mmm|no entiendo|no entendi|no comprendo|no capto|ni idea|como asi)$/.test(value)
        || /\b(?:no (?:le |te )?(?:entiendo|entendi|comprendo|capto)|(?:que )?es esto|que es eso|para que (?:es|sirve|me pregunta\w*|me pide\w*|quieren saber)|a que (?:te|se) refiere\w*|que significa|explica\w*|no se (?:cual|que) (?:escoger|elegir|poner|responder|decir)|de que se trata|que tiene que ver|por que me pregunta\w*)\b/.test(value);
};

/** "jaime cevallos" → "Jaime Cevallos" (particles stay lowercase). */
export const titleCaseName = (value: string): string => value.trim().toLowerCase().split(/\s+/)
    .map((word, index) => (index > 0 && ["de", "del", "la", "las", "los", "y", "da", "dos"].includes(word)
        ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");

const NAME_WORD = "\\p{L}[\\p{L}'-]*";
const SURNAME_FIRST = new RegExp(`^(?:y\\s+)?(?:mi\\s+)?apellidos?(?:\\s+es|\\s+son|\\s*:)?\\s+(${NAME_WORD}(?:\\s+${NAME_WORD})?)$`, "iu");
const SURNAME_LAST = new RegExp(`^(${NAME_WORD}(?:\\s+${NAME_WORD})?)\\s+(?:es|son)\\s+mis?\\s+apellidos?$`, "iu");

/**
 * Name given in pieces (live QA 2026-10-15, conversation 62: "jaime" →
 * "cevalos" → "cevalos es mi apellido" looped forever). Returns the full name
 * when the message has one, otherwise the piece it contains so the caller can
 * keep it and combine it with the next one.
 */
export const parsePersonNameParts = (message: string): { full: string | null; first: string | null; last: string | null } => {
    const raw = message.trim().replace(/[.!,;]+$/g, "").trim();
    const surname = raw.match(SURNAME_FIRST)?.[1] || raw.match(SURNAME_LAST)?.[1];
    if (surname && !surname.split(/\s+/).some((word) => NON_NAME_WORDS.has(fold(word)))) {
        return { full: null, first: null, last: titleCaseName(surname) };
    }
    const parsed = extractPersonName(raw);
    if (parsed.name) return { full: titleCaseName(parsed.name), first: null, last: null };
    if (parsed.singleName) {
        const word = raw.replace(/^(?:hola[,!.\s]+)?(?:me llamo|mi nombre es|mi nombre|soy|nombre\s*:?)\s+/i, "").trim();
        return { full: null, first: titleCaseName(word), last: null };
    }
    return { full: null, first: null, last: null };
};

/** "no", "no tengo", "paso", "después": the visitor declines an optional field. */
export const wantsToDeclineField = (message: string): boolean => {
    const value = fold(message);
    if (/^(?:no|nop|nel|no gracias|no tengo|no quiero|no deseo|prefiero no(?: darlo| darla| compartirlo| decirlo)?|ahora no|mejor no|paso|despues|luego|mas tarde|omitir|saltar|no aplica|no lo tengo|no tengo (?:celular|telefono|numero|correo|email)|sin (?:telefono|celular|correo)|no quiero responder|prefiero no responder)(?: gracias| por ahora| por el momento)?$/
        .test(value)) return true;
    // A longer, explicit refusal that names the data ("prefiero no dar mi número de teléfono",
    // "ya te dije que no quiero dar mi correo"). Live QA 2026-10-28 (Coriesgos): it was read as a
    // question and the optional phone was asked again. Never a question, and the refusal verb
    // must open the sentence (after a short filler), so "¿por qué piden mi teléfono?" is not one.
    if (/[?¿]/.test(message)) return false;
    const stripped = value.replace(/[,.!;:]+/g, " ").replace(/\s+/g, " ").trim()
        .replace(/^(?:(?:ya )?(?:te|le) dije que|entiendo pero|gracias pero|es que|pues|bueno|mejor)\s+/, "");
    return /^(?:prefiero no|no quiero|no deseo|no voy a|no pienso|no puedo|no me gusta|no te doy|no le doy|no doy|no comparto|no brindo)\b/.test(stripped)
        && /\b(?:numero|telefono|celular|whatsapp|correo|email|mail|contacto|dato|datos)\b/.test(stripped);
};

/**
 * Phone number normalised for the business's country (ISO-3166 alpha-2, from its
 * own configuration) or null when it is not a real number. Ecuador: mobile
 * 09XXXXXXXX (9XXXXXXXX gets the 0), landline 0[2-7]XXXXXXX, +593 9XXXXXXXX.
 * Anywhere: international "+" with 8-15 digits. Never all-identical digits
 * (live QA 2026-10-15: "0000000000", 11 and 12 digits were accepted).
 */
export const normalizePhone = (value: string, country: string | null = null): string | null => {
    const raw = String(value || "").trim();
    if (!/^\+?[\d\s().-]+$/.test(raw)) return null;
    const digits = raw.replace(/\D/g, "");
    if (!digits || /^(\d)\1+$/.test(digits)) return null;
    if (raw.startsWith("+")) {
        if (digits.startsWith("593")) {
            const local = digits.slice(3);
            return /^9\d{8}$/.test(local) || /^[2-7]\d{7}$/.test(local) ? `+593${local}` : null;
        }
        return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
    }
    if (country === "EC") {
        if (/^09\d{8}$/.test(digits) || /^0[2-7]\d{7}$/.test(digits)) return digits;
        if (/^9\d{8}$/.test(digits)) return `0${digits}`;
        if (/^5939\d{8}$/.test(digits)) return `+${digits}`;
        return null;
    }
    return digits.length >= 7 && digits.length <= 15 ? digits : null;
};
