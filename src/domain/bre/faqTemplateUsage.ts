/**
 * «Cuándo la usa el asistente» de la plantilla de una FAQ, derivado de la pregunta guardada: la plantilla se usa
 * justamente cuando el cliente hace esa pregunta, así que la frase sale de ella.
 */

const MAX_QUESTION_LENGTH = 110;

const lowerFirst = (text: string): string => (text ? text.charAt(0).toLowerCase() + text.slice(1) : text);

/** «¿QUÉ SEGUROS OFRECEN?» se lee mejor en minúsculas; «¿Qué ofrece Prodeseg?» conserva sus mayúsculas. */
const isShouting = (text: string): boolean => {
    const letters = text.replace(/[^\p{L}]/gu, '');
    return letters.length > 3 && letters === letters.toUpperCase();
};

const shorten = (text: string): string => {
    if (text.length <= MAX_QUESTION_LENGTH) return text;
    const cut = text.slice(0, MAX_QUESTION_LENGTH + 1);
    const lastSpace = cut.lastIndexOf(' ');
    return `${cut.slice(0, lastSpace > 40 ? lastSpace : MAX_QUESTION_LENGTH).replace(/[\s,;:]+$/, '')}…`;
};

/** Pregunta guardada -> «Cuando el cliente pregunta sobre qué tipo de seguros ofrece Prodeseg.» */
export const describeFaqTemplateUsage = (question: string | null | undefined): string => {
    const cleaned = String(question ?? '')
        .replace(/[¿¡]/g, '')
        .replace(/[?!.…]+\s*$/u, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) return 'Cuando el cliente hace esta pregunta frecuente.';
    const text = shorten(isShouting(cleaned) ? cleaned.toLowerCase() : cleaned);
    // Sin «sobre ¿Qué…»: la pregunta ya no lleva signos y se une con «sobre» en minúscula.
    const joined = lowerFirst(text).replace(/…$/, '');
    return `Cuando el cliente pregunta sobre ${joined}${text.endsWith('…') ? '…' : '.'}`;
};
