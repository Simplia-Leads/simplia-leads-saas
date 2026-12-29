/**
 * Cómo se parte una carga grande en solicitudes (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, fase 7). Puro y sin red:
 * lo usan las dos cargas masivas (venta manual e importar leads).
 *
 * Solo las hace un administrador (y Simplia como el administrador que elige), que guarda al momento: tandas pequeñas,
 * para que cada llamada responda rápido y la barra de progreso avance. El camino de aprobación de un asesor se quitó
 * el 2026-12-27 (desde el 2026-12-26 un asesor recibe 403).
 */
export const DIRECT_BULK_CHUNK_SIZE = 25;

export const chunkBulkRows = <T>(rows: readonly T[], size: number): T[][] => {
    const step = Math.max(1, Math.trunc(size) || 1);
    const chunks: T[][] = [];
    for (let index = 0; index < rows.length; index += step) chunks.push(rows.slice(index, index + step));
    return chunks;
};
