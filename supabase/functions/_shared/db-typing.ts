// Puntos de conversión explícitos entre los datos dinámicos que manejan las
// Edge Functions y los tipos generados de la base (`database.types.ts`).
//
// Por qué existen: desde que el cliente de Supabase se crea con `<Database>`,
// los payloads de insert/update se comprueban contra las columnas reales — que
// es justo lo que queremos, porque atrapa nombres de columna mal escritos. Pero
// parte de los datos entra como `unknown`/`UnknownRecord` (webhooks de Chatwoot,
// respuestas de Meta, cuerpos JSON de la API) y el compilador no puede demostrar
// su forma aunque el código ya la valide en runtime.
//
// La alternativa era esparcir `as` por cada insert, que esconde dónde está el
// límite de confianza. Estas dos funciones lo dejan señalado y buscable.

import type { Database, Json } from "./database.types.ts";

/** Atajos legibles para los tipos generados, para no escribir la ruta completa en cada llamada. */
export type PublicInsert<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Insert"];
export type PublicUpdate<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Update"];
export type CwInsert<T extends keyof Database["cw"]["Tables"]> = Database["cw"]["Tables"][T]["Insert"];
export type BreInsert<T extends keyof Database["bre"]["Tables"]> = Database["bre"]["Tables"][T]["Insert"];

/**
 * Marca un valor como contenido de una columna `jsonb`.
 * Úsalo solo cuando el valor sea JSON serializable por construcción.
 */
export const toJson = (value: unknown) => value as Json;

/**
 * Límite de confianza para un payload de insert/update construido a partir de
 * datos externos ya validados en runtime (mappers, guards, `cleanText`...).
 *
 * NO es una comprobación: si te lo saltas y la forma no coincide, el fallo sale
 * en producción, no aquí. Antes de usarlo, comprueba que el dato pasó por su
 * validación; si puedes tipar el origen, tipa el origen y no uses esto.
 */
export const asInsert = <T>(value: unknown) => value as T;
