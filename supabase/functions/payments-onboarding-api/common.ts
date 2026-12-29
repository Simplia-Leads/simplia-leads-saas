/**
 * Lo que comparten `index.ts` y sus módulos: tipos, texto, aleatorios y la lectura de `billing_settings` y de los
 * Términos vigentes. Vive aparte para que `index.ts` no crezca (tope de tamaño de `architectureBoundaries`).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";

export type SupabaseClient = ReturnType<typeof createClient<Database>>;
export type UnknownRecord = Record<string, unknown>;

export const cleanText = (value: unknown) => String(value ?? "").trim();
export const lowerText = (value: unknown) => cleanText(value).toLowerCase();
export const toJson = (value: unknown): Json => JSON.parse(JSON.stringify(value ?? null)) as Json;
export const asNumber = (value: unknown, fallback = 0) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
};

export const sha256Hex = async (value: string) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const randomToken = () => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const getSettings = async (supabase: SupabaseClient, keys: string[]) => {
    const { data, error } = await supabase.from("billing_settings").select("key,value").in("key", keys);
    if (error) throw new Error(error.message);
    return new Map((data ?? []).map((row: UnknownRecord) => [cleanText(row.key), row.value]));
};

export const getActiveTerms = async (supabase: SupabaseClient, code?: string) => {
    let query = supabase
        .from("terms_documents")
        .select("id, code, version, title, content_md, effective_at")
        .eq("status", "active");
    if (code) query = query.eq("code", code);
    const { data, error } = await query
        .order("effective_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("No existe un documento activo de Términos y Condiciones.");
    return data as UnknownRecord;
};
