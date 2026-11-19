/**
 * «Ofrecer contacto con un asesor sin agendar» (2026-11-18), opción de cada negocio.
 *
 * Pedido de Jorge (PRODESEG, punto 4): «solo envíeme la cotización» insistía en la reunión. Con la
 * opción encendida, el asistente ofrece una vez por solicitud que un asesor contacte al cliente sin
 * agendar (al mostrar los horarios o al pedir los datos) y, mientras se piden los datos o se elige la
 * hora, estas palabras del cliente cuentan como pedir una persona (`human_request`).
 *
 * Una aceptación tiene que decir qué quiere: un «sí» suelto no cuenta, porque junto a los horarios
 * también responde a «¿le parece bien el martes?». Vive en `qualifying_tree_snapshot.config`
 * (bre.qualifying_config). Puro, sin red: tests/features/contactOffer.test.mjs.
 */

export const DEFAULT_CONTACT_OFFER_TEXT = "Si prefiere que un asesor le contacte sin agendar, dígamelo.";
export const CONTACT_OFFER_TEXT_MAX = 200;

export type ContactOfferMoment = "booking" | "data";
export type ContactOfferSettings = { enabled: boolean; text: string; moment: ContactOfferMoment };

export const contactOfferSettings = (config: unknown): ContactOfferSettings => {
    const raw = config && typeof config === "object" ? config as Record<string, unknown> : {};
    const text = typeof raw.offerContactText === "string" ? raw.offerContactText.replace(/\s+/g, " ").trim() : "";
    return {
        enabled: raw.offerContactEnabled === true,
        text: text || DEFAULT_CONTACT_OFFER_TEXT,
        moment: raw.offerContactMoment === "data" ? "data" : "booking",
    };
};

const fold = (value: string): string => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ").trim();

/** «Que me contacten», «llámenme», «que me escriban». «¿Cómo se llaman?» no: el verbo va con «me». */
const CONTACT_ME = /\b(?:(?:que|me|pueden|puede|podrian|podria)\s+(?:me\s+)?(?:llamen|llame|llamar|contacten|contacte|contactar|escriban|escriba|escribir)|llamenme|llameme|llamarme|contactenme|contacteme|contactarme|escribanme|escribame|escribirme)\b/;
/** «Solo la cotización», «envíeme la cotización», «mándenme la cotización por correo». */
const QUOTE_ONLY = /\b(?:solo|solamente|unicamente|nada mas|envie|envien|envia|enviame|envieme|envienme|enviar|enviarme|mande|manden|manda|mandame|mandeme|mandenme|pase|pasen|pasame|paseme|pasenme)\b(?:\s+\w+){0,4}?\s+cotizacion\b/;
/** «Sin agendar», «no quiero reunión». */
const NO_BOOKING = /\b(?:sin|no\s+(?:quiero|necesito|deseo|me interesa)(?:\s+(?:una|un))?)\s+(?:agendar|agenda|cita|reunion|videollamada|turno)\b/;
/**
 * «No quiero agendar todavía» es dejarlo para después y «no quiero cita el lunes, mejor el martes» es
 * cambiar el día: ninguno pide que lo contacten.
 */
const POSTPONES = /\b(?:todavia|aun|ahorita|despues|luego|mas tarde|otro dia|la proxima|hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|hora|horario|fecha|dia|tarde|noche)\b/;
/** «No me llamen», «no quiero que me contacten». */
const DECLINES_CONTACT = /\b(?:no|ni)\s+(?:quiero\s+|deseo\s+|necesito\s+)?(?:que\s+)?(?:me\s+)?(?:llam|contact|escrib)\w*/;

export const acceptsContactOffer = (message: string): boolean => {
    const folded = fold(message);
    if (!folded || DECLINES_CONTACT.test(folded)) return false;
    if (CONTACT_ME.test(folded) || QUOTE_ONLY.test(folded)) return true;
    return NO_BOOKING.test(folded) && !POSTPONES.test(folded);
};
