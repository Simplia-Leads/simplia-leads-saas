// What a visitor's message is, before deciding what to do with it (2026-11-05). Pure, in Spanish and
// with no model. docs/qualification/MAPA_DE_LA_CONVERSACION.md says what each kind does at each stage.
//
// "other" is the only kind that can count as a failed answer. A greeting, a thank-you, a name or a
// "no me interesa" are not wrong answers to a filter question: two of them used to hand the visitor
// to a person and email the team.
import { classifyGlobalConversationIntent, declinesPerson, extractPersonName, managesBooking } from "./qualification-intent.ts";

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
