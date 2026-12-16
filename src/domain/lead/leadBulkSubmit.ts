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
 * ¿Esta persona pide aprobación? Un administrador del negocio (y Simplia mirando el negocio) guarda al momento; un
 * asesor manda la solicitud y un administrador la decide (decisión del dueño, 2026-12-15). Es la misma regla que
 * aplica `lead-workflow-api` con `caller.isLeadAdmin`: el servidor es quien decide de verdad, esto solo adelanta el
 * mensaje y el tamaño de las tandas.
 */
export const bulkGoesToApproval = (role: string | null | undefined, isAdminViewingAs: boolean): boolean =>
    !(isAdminViewingAs || isLeadAdminRole(role));
