import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import {
    getActingForMember,
    subscribeActingForMember,
    type ActingForMember,
} from '@/lib/adminViewContext';

/**
 * El miembro a cuyo nombre registra Simplia los cambios sobre leads en «Entrar como administrador»
 * (`adminViewContext`, fase 2 del rediseño, 2026-12-01). `null` fuera de esa vista o si todavía no eligió.
 */
export const useActingForMember = (): ActingForMember | null =>
    useSyncExternalStore(subscribeActingForMember, getActingForMember, getActingForMember);

/** El texto del aviso cuando Simplia intenta tocar un lead sin haber elegido a nombre de quién. */
export const ACTING_FOR_REQUIRED_MESSAGE =
    'Elige arriba, en la banda de «Entrar como administrador», a nombre de qué miembro del negocio registras los cambios sobre leads.';

export class ActingForRequiredError extends Error {
    constructor() {
        super(ACTING_FOR_REQUIRED_MESSAGE);
        this.name = 'ActingForRequiredError';
    }
}

/**
 * Antes de cualquier escritura sobre un lead (responder, cambiar la etapa, cita, venta, datos, estado de una cita,
 * venta manual): si Simplia mira el negocio y no eligió miembro, avisa con el motivo exacto y corta. El servidor
 * hace la misma comprobación (409); esto solo evita el viaje y un mensaje de error genérico.
 */
export const ensureActingForMember = (isAdminViewingAs: boolean): void => {
    if (!isAdminViewingAs || getActingForMember()) return;
    toast.error(ACTING_FOR_REQUIRED_MESSAGE);
    throw new ActingForRequiredError();
};
