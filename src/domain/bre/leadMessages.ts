/**
 * «Pedir los datos en varios mensajes» del lado del navegador (2026-11-19): lo usan las vistas previas.
 *
 * Copia exacta del reparto de `supabase/functions/_shared/lead-field-grouping.ts`, que es lo que hace el
 * runtime; la prueba `tests/features/leadMessagesParity.test.mjs` exige que den lo mismo. Cambia los dos juntos.
 * El negocio solo enciende o apaga la opción: con más de LEAD_MESSAGE_MAX_FIELDS datos pendientes, primero los
 * generales y después los de la ruta, cada grupo en tandas parejas de ese tope como máximo.
 */
export const LEAD_MESSAGE_MAX_FIELDS = 5;
export const AFTER_CAPTURE_LEAD = 'Gracias. Para continuar, aún necesito:';
export const DEFAULT_LEAD_FIELDS_LEAD = 'Para continuar, compártame por favor:';

const balancedChunks = <T>(items: T[], max: number): T[][] => {
    if (!items.length) return [];
    const count = Math.ceil(items.length / max);
    const base = Math.floor(items.length / count);
    const extra = items.length % count;
    const chunks: T[][] = [];
    let at = 0;
    for (let index = 0; index < count; index += 1) {
        const size = base + (index < extra ? 1 : 0);
        chunks.push(items.slice(at, at + size));
        at += size;
    }
    return chunks;
};

export const leadMessageChunks = <T>(
    pending: T[],
    split: boolean,
    isRouteBound: (item: T) => boolean,
    max = LEAD_MESSAGE_MAX_FIELDS,
): T[][] => {
    if (!pending.length) return [];
    if (!split || pending.length <= max) return [pending];
    return [...balancedChunks(pending.filter((item) => !isRouteBound(item)), max),
        ...balancedChunks(pending.filter(isRouteBound), max)];
};

export const leadChunkHeading = ({ afterCapture, overlapsPrevious, routeOnly, product }: {
    afterCapture: boolean; overlapsPrevious: boolean; routeOnly: boolean; product?: string | null;
}): string | undefined => {
    const name = String(product ?? '').trim();
    const single = name && !name.includes(',') ? name : '';
    if (afterCapture && overlapsPrevious) return AFTER_CAPTURE_LEAD;
    if (afterCapture) return routeOnly && single ? `Gracias. Ahora, para su ${single}, compártame:` : 'Gracias. Ahora, compártame por favor:';
    return routeOnly && single ? `Para su ${single}, compártame:` : undefined;
};

/** «Para continuar, compártame por favor:» + una viñeta por dato. Nunca dice «opcional». */
export const groupedLeadFieldsQuestion = (labels: string[], lead = DEFAULT_LEAD_FIELDS_LEAD): string =>
    [lead, ...labels.map((label) => `• ${label}`)].join('\n');

/** Etiqueta que ve el cliente para cada dato de la lista. */
export const groupedLeadFieldLabel = (key: string, label: string): string => {
    if (key === 'full_name') return 'Nombre y apellido';
    if (key === 'email') return 'Correo electrónico';
    if (key === 'phone') return 'Número de contacto';
    if (key === 'city') return 'Ciudad';
    if (key === 'national_id') return 'Número de identificación';
    if (key === 'age') return 'Edad';
    const clean = label.trim();
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : key;
};
