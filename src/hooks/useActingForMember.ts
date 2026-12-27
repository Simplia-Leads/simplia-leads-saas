import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import {
    getActingForMember,
    subscribeActingForMember,
    type ActingForMember,
} from '@/lib/adminViewContext';

/**
 * El administrador a cuyo nombre registra Simplia (`adminViewContext`, fase 2 del rediseño, 2026-12-01; solo
 * administradores y el Propietario ya elegido desde el 2026-12-27). `null` fuera de un negocio, o mientras se carga
 * la lista y todavía no se eligió.
 */
export const useActingForMember = (): ActingForMember | null =>
    useSyncExternalStore(subscribeActingForMember, getActingForMember, getActingForMember);

/** El texto del aviso cuando Simplia intenta tocar un lead sin haber elegido a nombre de quién. */
export const ACTING_FOR_REQUIRED_MESSAGE =
    'Elige arriba, en la banda de «Entrar como administrador», a nombre de qué administrador del negocio quedan tus cambios.';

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
