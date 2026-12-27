import { isLeadAdminRole } from "../auth/permissions";
import { LEAD_BULK_MAX_ROWS_PER_REQUEST } from "./leadBulkRules";

/**
 * Cómo se parte una carga grande en solicitudes (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, fase 7). Puro y sin red:
 * lo usan las dos cargas masivas (venta manual e importar leads).
 *
 * - Un administrador guarda al momento: tandas pequeñas, para que cada llamada responda rápido y la barra de
 *   progreso avance.
 * - Un asesor pide aprobación: cada solicitud es UNA aprobación, así que las tandas son lo más grandes que el
 *   servidor acepta, para no llenarle al administrador la pestaña de Aprobaciones de solicitudes de 5 filas.
 */
export const DIRECT_BULK_CHUNK_SIZE = 25;

export const bulkChunkSize = (goesToApproval: boolean): number =>
    goesToApproval ? LEAD_BULK_MAX_ROWS_PER_REQUEST : DIRECT_BULK_CHUNK_SIZE;

export const chunkBulkRows = <T>(rows: readonly T[], size: number): T[][] => {
    const step = Math.max(1, Math.trunc(size) || 1);
    const chunks: T[][] = [];
    for (let index = 0; index < rows.length; index += step) chunks.push(rows.slice(index, index + step));
    return chunks;
};

/**
 * ¿Esta persona pide aprobación? Un administrador del negocio (y Simplia mirando el negocio) guarda al momento.
 * Desde el 2026-12-26 (decisión del dueño) importar y la venta manual son solo de administradores: los diálogos solo
 * los abre quien pasa `canRegisterLeadWork`, así que esto da `false` en la práctica, y `lead-workflow-api` responde
 * 403 a un asesor en vez de crear la solicitud. Pendiente: quitar el camino de aprobación de los dos diálogos
 * (PROJECT_STATUS.md §«Pendiente y planeado»).
 */
export const bulkGoesToApproval = (role: string | null | undefined, isAdminViewingAs: boolean): boolean =>
    !(isAdminViewingAs || isLeadAdminRole(role));
