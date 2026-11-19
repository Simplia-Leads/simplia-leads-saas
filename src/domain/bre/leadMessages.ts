/**
 * «Pedir los datos en dos mensajes» del lado del navegador (2026-11-18).
 *
 * Copia de las constantes y de la regla por defecto de
 * `supabase/functions/_shared/lead-field-grouping.ts`, que es lo que aplica el runtime. Prueba de
 * paridad: `tests/features/leadMessagesParity.test.mjs`. Cambia los dos juntos.
 */
import { hasLeadFieldCondition, type LeadFieldCondition } from './leadFieldConditions';

export const DEFAULT_SECOND_MESSAGE_LEAD = 'Para cotizar su {producto}, compártame:';
export const SECOND_MESSAGE_LEAD_MAX = 200;

export type LeadMessageGroup = 1 | 2;

/** La clave con la que el runtime identifica un dato: la propia en un dato personalizado. */
export const leadMessageFieldKey = (field: { fieldKey: string; customKey?: string | null }): string =>
    (field.fieldKey === 'custom' ? field.customKey : field.fieldKey) || '';

/** Sin elección del negocio, un dato de una ruta va en el segundo mensaje y el resto en el primero. */
export const defaultLeadMessageGroup = (field: LeadFieldCondition): LeadMessageGroup =>
    hasLeadFieldCondition(field) ? 2 : 1;

/**
 * Lo que se guarda: solo los datos que el negocio movió de su grupo por defecto. Así un dato que
 * después pasa a ser de una ruta toma el grupo que le toca sin que nadie lo edite.
 */
export const leadMessageGroupOverrides = <T extends LeadFieldCondition & { fieldKey: string; customKey?: string | null }>(
    fields: T[],
    chosen: Record<string, LeadMessageGroup>,
): Record<string, LeadMessageGroup> => {
    const overrides: Record<string, LeadMessageGroup> = {};
    for (const field of fields) {
        const key = leadMessageFieldKey(field);
        const group = chosen[key];
        if (key && group && group !== defaultLeadMessageGroup(field)) overrides[key] = group;
    }
    return overrides;
};
