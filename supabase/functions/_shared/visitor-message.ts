// What a visitor's message is, before deciding what to do with it (2026-11-05). Pure, in Spanish and
// with no model. docs/qualification/MAPA_DE_LA_CONVERSACION.md says what each kind does at each stage.
//
// "other" is the only kind that can count as a failed answer. A greeting, a thank-you, a name or a
// "no me interesa" are not wrong answers to a filter question: two of them used to hand the visitor
// to a person and email the team.
import {
    classifyGlobalConversationIntent, declinesPerson, extractPersonName, managesBooking, normalizePhone, titleCaseName,
} from "./qualification-intent.ts";

export type VisitorMessageKind =
    | "greeting" | "acknowledgement" | "declines_person" | "manage_booking" | "no_interest" | "postpone"
    | "objection" | "data_ahead" | "other";

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9@.+/:]+/g, " ").trim();
const plain = (value: string) => fold(value).replace(/[@.+/:]+/g, " ").replace(/\s+/g, " ").trim();

const GREETING_OPENERS = new Set(["hola", "buenas", "buenos", "buen", "saludos", "hey"]);
const GREETING_WORDS = new Set([...GREETING_OPENERS, "dia", "dias", "tarde", "tardes", "noche", "noches", "que", "tal", "como",
    "esta", "estas", "estan", "de", "nuevo", "gracias", "ok", "si"]);
const ACKNOWLEDGEMENT_WORDS = new Set(["ok", "okay", "okey", "oki", "okis", "vale", "listo", "lista", "perfecto", "perfecta",
    "bien", "bueno", "buena", "dale", "si", "sip", "sipi", "claro", "gracias", "excelente", "genial", "entendido", "entiendo",
    "entendi", "acuerdo", "ya", "aja", "ah", "mmm", "super", "chevere", "bacan", "amable", "agradezco"]);
// Only count next to one of the words above: «ok gracias por la información», but never «la información» alone.
const ACKNOWLEDGEMENT_FILLERS = new Set(["muchas", "muchisimas", "mil", "muy", "de", "por", "favor", "porfa", "la", "el", "lo",
    "su", "tu", "todo", "informacion", "info", "ayuda", "atencion", "esta", "te", "le", "veo"]);

const LEADING_FILLERS = /^(?:(?:la verdad|pues|mira|bueno|ok|okay|ya|ah|disculpa|disculpe|perdon|gracias|muchas gracias)\s+)+/;
const TRAILING_FILLERS = /(?:\s+(?:gracias|muchas gracias|por ahora|por el momento|de verdad|la verdad))+$/;

const NO_INTEREST = /^(?:(?:por ahora|por el momento|de momento|ahora|ya)\s+)?no\s+(?:gracias|me interesan?(?:\s+(?:nada|eso|esto))?|estoy interesad[oa]|quiero(?:\s+(?:nada(?:\s+(?:de eso|mas))?|seguir|continuar))?|deseo(?:\s+(?:nada|seguir|continuar))?|necesito nada|busco nada|es lo que busco|era lo que buscaba)(?:\s+solo (?:preguntaba|estaba preguntando|queria saber))?$|^(?:olvidalo|dejalo|dejalo asi|ya no)$|^solo (?:preguntaba|estaba preguntando|queria saber|queria preguntar|queria informacion|era una consulta)$|^era solo una consulta$/;
const POSTPONE = /^(?:mejor\s+)?(?:no|nop|nel|despues|luego|mas tarde|otro dia|mas adelante|ahorita no|ahora no|por ahora no|no por ahora|todavia no|aun no|en otro momento|ahora no puedo|ahorita no puedo|no puedo ahora|no puedo ahorita|estoy ocupad[oa]|lo voy a pensar|lo pienso|lo pensare|lo voy a analizar|lo voy a consultar|lo consulto|dejame pensarlo|dejame pensar|voy a pensarlo|(?:te|le) aviso|(?:te|le) (?:escribo|aviso|confirmo|contacto) (?:luego|despues|mas tarde|manana)|(?:luego|despues|manana) (?:te|le) (?:escribo|aviso|confirmo|contacto)|hablamos (?:luego|despues|mas tarde|manana)|luego hablamos|chao|chau|adios|bye|hasta luego|hasta pronto|hasta manana|nos vemos)$/;
const OBJECTION = /\b(?:muy car[oa]|esta car[oa]|es car[oa]|demasiado car[oa]|no me alcanza|no tengo (?:dinero|plata|presupuesto))\b/;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /^\+?[\d\s().-]{7,}$/;
const INTRODUCTION = /^(?:hola[,!.\s]+)?(?:me llamo|mi nombre es|soy)\s+\p{L}/iu;
const CAPITALIZED_NAME = /^\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){1,3}$/u;
const WHEN = /\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana|hoy)\b|\ba las \d{1,2}\b|\b\d{1,2}:\d{2}\b|\b\d{1,2} ?(?:am|pm)\b|\b\d{1,2}\/\d{1,2}\b|\b\d{1,2} de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/;

const isDataAhead = (message: string): boolean => {
    const raw = message.trim();
    if (EMAIL.test(raw) || PHONE.test(raw)) return true;
    if (WHEN.test(fold(raw))) return true;
    if (INTRODUCTION.test(raw)) return true;
    return CAPITALIZED_NAME.test(raw) && Boolean(extractPersonName(raw).name);
};

const isGreeting = (message: string, value: string): boolean => {
    if (classifyGlobalConversationIntent(message) === "greeting") return true;
    const tokens = value.replace(/\bh?o+l+a+s?\b/g, "hola").split(" ");
    return tokens.every((token) => GREETING_WORDS.has(token)) && tokens.some((token) => GREETING_OPENERS.has(token));
};

const isAcknowledgement = (value: string): boolean => {
    const tokens = value.split(" ");
    return tokens.length <= 7 && tokens.some((token) => ACKNOWLEDGEMENT_WORDS.has(token))
        && tokens.every((token) => ACKNOWLEDGEMENT_WORDS.has(token) || ACKNOWLEDGEMENT_FILLERS.has(token));
};

export const classifyVisitorMessage = (message: string): VisitorMessageKind => {
    const value = plain(message);
    if (!value) return "acknowledgement"; // only emojis or punctuation
    if (isGreeting(message, value)) return "greeting";
    if (declinesPerson(message)) return "declines_person";
    if (managesBooking(message)) return "manage_booking";
    const withoutOpening = value.replace(LEADING_FILLERS, "");
    const trimmed = withoutOpening.replace(TRAILING_FILLERS, "");
    if ([value, withoutOpening, trimmed].some((text) => NO_INTEREST.test(text))) return "no_interest";
    if ([value, withoutOpening, trimmed].some((text) => POSTPONE.test(text))) return "postpone";
    if (isAcknowledgement(value)) return "acknowledgement";
    if (OBJECTION.test(value)) return "objection";
    if (isDataAhead(message)) return "data_ahead";
    return "other";
};

export interface HeldValues {
    email?: string;
    phone?: string;
    /** An explicit first and last name. */
    fullName?: string;
    /** «Soy Ana»: kept so that only the surname is asked later. */
    firstName?: string;
}

const EMAIL_IN_TEXT = /[^\s@,;:()<>]+@[^\s@,;:()<>]+\.[^\s@,;:()<>]+/;
// Within one line: across lines it glued a phone to the id number below it (PRODESEG, conversation 19).
const PHONE_IN_TEXT = /\+?\d[\d \t().-]{5,}\d/;
const PHONE_WORDS = /\b(?:telefono|celular|cel|whatsapp|wsp|numero|movil|contacto)\b/;
const NAME_INTRO = /(?<!\p{L})(?<!no\s)(?:me llamo|mi nombre es|soy)\s+([^,.;:!?¿¡\n]+)/iu;
// Where the name ends, and words after «soy» that are never a name: «soy de Quito», «soy cliente».
const NOT_NAME = new Set(["y", "e", "quiero", "quisiera", "busco", "necesito", "para", "de", "del", "con", "tengo", "mi", "me", "estoy",
    "en", "a", "que", "le", "vivo", "muy", "nuevo", "nueva", "cliente", "el", "la", "los", "las", "un", "una", "dueno", "duena",
    "gerente", "propietario", "propietaria", "por", "porque", "pero", "y", "o"]);

const heldName = (message: string): Pick<HeldValues, "fullName" | "firstName"> => {
    const phrase = message.match(NAME_INTRO)?.[1]?.trim();
    if (!phrase) return {};
    const words: string[] = [];
    for (const word of phrase.split(/\s+/).slice(0, 4)) {
        if (NOT_NAME.has(plain(word))) break;
        words.push(word);
    }
    if (words.length >= 2) {
        const name = extractPersonName(words.join(" ")).name;
        return name ? { fullName: titleCaseName(name) } : {};
    }
    // A single lowercase word is too often not a name: «soy abogado».
    if (words.length === 1 && /^\p{Lu}/u.test(words[0]) && extractPersonName(words[0]).singleName) return { firstName: words[0] };
    return {};
};

/**
 * Contact details the visitor gave before being asked. Only what cannot be anything else: an email, a
 * phone number standing on its own or announced as one, and a name they introduced themselves with.
 * A capitalised pair of words is not enough: «Toyota Corolla» would become the lead's name.
 */
export const extractHeldValues = (message: string, country: string | null = null): HeldValues => {
    const held: HeldValues = { ...heldName(message) };
    const email = message.match(EMAIL_IN_TEXT)?.[0]?.replace(/[.]+$/, "");
    if (email) held.email = email;
    const withoutEmail = email ? message.replace(email, " ") : message;
    const alone = withoutEmail.split(/[,;\n]|\s+y\s+/).map((part) => part.trim()).find((part) => /^\+?[\d\s().-]{7,}$/.test(part));
    const announced = PHONE_WORDS.test(fold(withoutEmail)) ? withoutEmail.match(PHONE_IN_TEXT)?.[0] : undefined;
    const phone = normalizePhone(alone ?? announced ?? "", country);
    if (phone) held.phone = phone;
    return held;
};

const CONTACT_LABEL = /(?<!\p{L})(?:mi\s+)?(?:correo(?:\s+electr[oó]nico)?|e-?mail|mail|n[uú]mero|tel[eé]fono|celular|cel|whatsapp|wsp|m[oó]vil|contacto)(?:\s+es)?\s*(?=[,;.\n]|$|y\s)/giu;

/**
 * What the visitor said without their contact details, for reading what they want: a name, a phone and
 * an email took the room of «quiero cotizar» and nothing got chosen. Empty when the message was only data.
 */
export const withoutHeldValues = (message: string): string => {
    let rest = message;
    const email = rest.match(EMAIL_IN_TEXT)?.[0];
    if (email) rest = rest.replace(email, " ");
    const announced = PHONE_WORDS.test(fold(rest)) ? rest.match(PHONE_IN_TEXT)?.[0] : undefined;
    if (announced) rest = rest.replace(announced, " ");
    const intro = rest.match(NAME_INTRO);
    if (intro?.[1] && (heldName(rest).fullName || heldName(rest).firstName)) {
        const words = intro[1].trim().split(/\s+/);
        const stop = words.findIndex((word) => NOT_NAME.has(plain(word)));
        rest = rest.replace(intro[0], ` ${words.slice(stop === -1 ? Math.min(words.length, 4) : stop).join(" ")} `);
    }
    return rest.split(/([,;\n]|\s+y\s+)/)
        .map((part) => (/^\+?[\d\s().-]{7,}$/.test(part.trim()) ? "" : part)).join("")
        .replace(CONTACT_LABEL, " ")
        .replace(/\s+/g, " ").replace(/(?:\s*[,;]\s*)+(?:y\s+)?/g, ", ").replace(/^\s*(?:y\s+)?|^[\s,;.:!¡-]+|[\s,;.:-]+$/g, "")
        .replace(/^[,;.:!¡-]+\s*/, "").replace(/^y\s+/i, "").trim();
};
