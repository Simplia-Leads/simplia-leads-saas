/**
 * Restricciones del asistente: lo que nunca debe decir, prometer ni hacer.
 *
 * Se guardan como UN texto con una regla por línea (`context_fields.general_restrictions`); el compilador lo pega tal
 * cual en el prompt. Esta pantalla las edita como una lista de campos para que nadie tenga que acordarse del formato:
 * conversión de ida y vuelta, sin migrar datos.
 */

const BULLET = /^\s*(?:[-*•·▪‣●]|\d+[.)])\s*/u;

/** Texto guardado -> una restricción por elemento. Quita viñetas y líneas vacías. */
export const parseRestrictions = (stored: string | null | undefined): string[] =>
    String(stored ?? '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.replace(BULLET, '').trim())
        .filter((line) => line.length > 0);

/** Restricciones -> texto guardado: una por línea, sin vacías y sin saltos dentro de una regla. */
export const serializeRestrictions = (items: ReadonlyArray<string>): string =>
    items
        .map((item) => String(item ?? '').replace(/\s*\n+\s*/g, ' ').trim())
        .filter((item) => item.length > 0)
        .join('\n');

/** Mismo mínimo que ya exigía el servidor al guardar el texto completo. */
export const RESTRICTIONS_MIN_LENGTH = 3;

export const restrictionsAreValid = (items: ReadonlyArray<string>): boolean =>
    serializeRestrictions(items).length >= RESTRICTIONS_MIN_LENGTH;

/**
 * Texto de `PLANTILLA_NO_AYUDA` tal como lo compila `onboarding-bre-api` (con [nombre] y los saltos ya como texto
 * normal). Es la plantilla del prompt para «el negocio no puede ayudar directamente», la más cercana a un tema
 * restringido: no existe una plantilla propia para restricciones, el asistente las aplica con sus propias palabras.
 * `tests/features/restrictionsPreview.test.mjs` comprueba que sigue igual en el compilador.
 */
export const RESTRICTION_FALLBACK_TEMPLATE = [
    'Estimad@ [nombre], entendemos que está pasando una situación difícil.',
    'Lamentamos no poder ayudarle por el momento. Sin embargo, si necesita información adicional con gusto podemos ayudarle.',
    'Saludos.',
].join('\n');

export type RestrictionPreview = {
    /** Lo que escribiría un cliente que toca el tema vetado. */
    customerMessage: string;
    /** Ejemplo de respuesta, a partir de la plantilla real. */
    assistantMessage: string;
    /** Aviso fijo: es un ejemplo, no una frase garantizada. */
    note: string;
};

/**
 * Vista previa determinista (sin modelo) de qué pasa cuando un cliente toca una restricción. El asistente decide con
 * sus palabras; por eso se enseña la plantilla base y se dice que es un ejemplo.
 */
export const buildRestrictionPreview = (
    restriction: string,
    template: string = RESTRICTION_FALLBACK_TEMPLATE,
): RestrictionPreview | null => {
    const rule = String(restriction ?? '').replace(BULLET, '').trim();
    if (!rule) return null;
    const base = String(template || RESTRICTION_FALLBACK_TEMPLATE)
        .replace(/\\n/g, '\n')
        .replace(/\s*\[nombre\]/g, '')
        .replace(/\n{2,}/g, '\n')
        .trim();
    return {
        customerMessage: 'Hola, quiero saber algo sobre este tema.',
        assistantMessage: base,
        note: `Ejemplo: aplica tu regla «${rule}» y responde con la plantilla «No puedo ayudar». El asistente redacta con sus palabras; no es un texto fijo.`,
    };
};
