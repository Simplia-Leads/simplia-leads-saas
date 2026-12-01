/**
 * Lleva la salida de `supabase gen types` al formato que el repo tiene versionado.
 *
 * Por qué existe (2026-12-01): con `--linked`, la CLI no genera los tipos en local; se los pide a la API de
 * Supabase, que corre su propio postgres-meta. Ese día el formato cambió sin que nada en el repo se moviera
 * (con la CLI 3.4.0, pero fijar la versión de la CLI no lo evita: lo decide el servidor), y 12 Edge Functions
 * dejaron de pasar `deno check`. Las cuatro diferencias, todas de forma y no de esquema:
 *
 *   1. `NonNullable<Json>` en las columnas jsonb NOT NULL. Es la que rompe: `_shared/db-typing.ts → toJson()`
 *      devuelve `Json` (que incluye null), y un insert con `toJson(...)` no cabe en `NonNullable<Json>`.
 *   2. `ComputedFields: never` en cada tabla, y un `Omit<Row, ComputedFields>` en los argumentos de tipo fila.
 *   3. `Args: Record<PropertyKey, never>` en las funciones sin argumentos, donde el repo tiene `Args: never`.
 *   4. El reparto de líneas que eso cambia: prettier junta `{ Args: never; Returns: X }` en una sola si cabe en 80.
 *
 * 2, 3 y 4 se normalizan para que regenerar dé un diff que solo muestre cambios del esquema, no miles de líneas
 * de forma que esconderían el cambio real.
 *
 * Lo que sí es un cambio real del esquema (una columna nueva, una función nueva, una columna generada que pasa a
 * `never` en Insert/Update) se deja tal cual. Si mañana aparece otra construcción desconocida,
 * `findForeignFormat()` la reporta y `gen-database-types.mjs` aborta antes de escribir.
 *
 * Lo prueba `tests/features/databaseTypesFormat.test.mjs`.
 */

/** Construcciones que el formato versionado no tiene. Si alguna sobrevive a la normalización, se aborta. */
export const FOREIGN_FORMAT_MARKERS = [
    "NonNullable<",
    "ComputedFields",
    "Record<PropertyKey, never>",
];

/** Ancho de línea de prettier en el archivo versionado. */
const PRINT_WIDTH = 80;

/**
 * @param {string} source salida cruda de `supabase gen types`
 * @returns {{ text: string, counts: { nonNullableJson: number, computedFields: number, omitComputed: number, emptyArgs: number } }}
 */
export function normalizeGeneratedTypes(source) {
    let text = source.replace(/\r\n/g, "\n");
    const counts = { nonNullableJson: 0, computedFields: 0, omitComputed: 0, emptyArgs: 0 };

    // 2b. `Omit<Row, ComputedFields>` → `Row`. Va antes de borrar `ComputedFields`, que lo referencia.
    text = text.replace(
        /Omit<\n\s*(Database\[[^\n]+?\]\["Row"\]),\n\s*Database\[[^\n]+?\]\["ComputedFields"\]\n\s*>/g,
        (_match, row) => {
            counts.omitComputed += 1;
            return row;
        },
    );

    // 2a. `ComputedFields: never` en cada tabla y vista.
    text = text.replace(/\n[ \t]+ComputedFields: never(?=\n)/g, () => {
        counts.computedFields += 1;
        return "";
    });

    // 1. `NonNullable<Json>` → `Json`.
    text = text.replace(/NonNullable<Json>/g, () => {
        counts.nonNullableJson += 1;
        return "Json";
    });

    // 3. `Args: Record<PropertyKey, never>` → `Args: never`.
    text = text.replace(/Args: Record<PropertyKey, never>/g, () => {
        counts.emptyArgs += 1;
        return "Args: never";
    });

    // 4. Prettier: con `Args: never` el bloque de tres líneas vuelve a caber en una.
    text = text.replace(
        /\n([ \t]+)([A-Za-z0-9_]+): \{\n[ \t]+Args: never\n[ \t]+Returns: ([^\n{}]+)\n[ \t]+\}(?=\n)/g,
        (match, indent, name, returns) => {
            const oneLine = `${indent}${name}: { Args: never; Returns: ${returns.trim()} }`;
            return oneLine.length <= PRINT_WIDTH ? `\n${oneLine}` : match;
        },
    );

    return { text, counts };
}

/**
 * @param {string} text
 * @returns {string[]} las construcciones ajenas al formato versionado que todavía aparecen
 */
export function findForeignFormat(text) {
    return FOREIGN_FORMAT_MARKERS.filter((marker) => text.includes(marker));
}
