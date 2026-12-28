/**
 * Lee TODAS las filas de una consulta de PostgREST, página por página.
 *
 * Por qué existe: PostgREST devuelve como máximo `max_rows` filas por petición (1000, el valor de Supabase, igual en
 * producción y en pruebas: el paso `api` de `scripts/pruebas/preparar-proyecto.mjs` lo copia) y NO avisa de que
 * recortó. Una lectura sin paginar de una tabla que crece pierde en silencio todo lo que pasa de la fila 1000.
 *
 * El orden es parte del contrato: `fetchPage` ordena por columnas que juntas son ÚNICAS (termina en la llave
 * primaria). Con un orden con empates —solo `created_at_chatwoot`, solo `created_at`— Postgres no promete el mismo
 * orden entre dos peticiones, y una fila empatada en el borde de dos páginas se lee dos veces o ninguna.
 *
 * Lo vigila `tests/features/postgrestReads.test.mjs`: orden total en todo `.range(`, ningún bucle de paginación
 * escrito a mano en `src/` y ninguna lectura sin límite de una tabla que crece. Sin imports a propósito: lo prueba
 * Node directamente y `supabase/functions/_shared/read-all-pages.ts` es su copia exacta.
 */

/** El tope de filas por petición de PostgREST en los dos entornos. */
export const POSTGREST_MAX_ROWS = 1000;

/** Más páginas que esto es un `fetchPage` que ignora el rango y pediría la misma página para siempre. */
const MAX_PAGES = 1000;

/** Lo que devuelve una consulta de supabase-js al esperarla. */
export interface PostgrestPage<Row> {
    data: Row[] | null;
    error: unknown;
}

export async function readAllPages<Row>(
    fetchPage: (from: number, to: number) => PromiseLike<PostgrestPage<Row>>,
    pageSize: number = POSTGREST_MAX_ROWS,
): Promise<Row[]> {
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > POSTGREST_MAX_ROWS) {
        // Una página más grande que el tope vuelve recortada, parece la última y la lectura termina sin el resto.
        throw new RangeError(`readAllPages: pageSize debe ser un entero entre 1 y ${POSTGREST_MAX_ROWS} (recibió ${pageSize}).`);
    }
    const rows: Row[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const from = page * pageSize;
        const { data, error } = await fetchPage(from, from + pageSize - 1);
        if (error) throw error;
        const batch = data ?? [];
        for (const row of batch) rows.push(row);
        if (batch.length < pageSize) return rows;
    }
    throw new Error(`readAllPages: más de ${MAX_PAGES} páginas; ¿fetchPage ignora el rango (from, to)?`);
}
