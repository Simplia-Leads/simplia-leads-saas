/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Lo que comparten `index.ts` y sus módulos. Vive aparte para que `index.ts` no crezca (tope de tamaño de
 * `architectureBoundaries`).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";

export type SupabaseClient = ReturnType<typeof createClient<Database>>;

export type UnknownRecord = Record<string, any>;

export const cleanText = (value: unknown) => String(value ?? "").trim();
