// SL-LEGAL-002 («Términos y Condiciones de SQL calificado»): el documento vigente y desde cuándo rige la regla v3.
//
// La AUTORIDAD del cobro es `public.qualified_sql_v3_effective_at()`, que es la que lee `run_qualified_leads_metering`.
// Aquí se hace la misma pregunta desde una Edge Function leyendo la misma fila (`billing_settings` con
// `key = 'sql_rule'`), porque `database.types.ts` solo conoce las RPC que ya están en producción y se regenera con
// `node scripts/gen-database-types.mjs` contra la base, no desde un archivo de migración.
//
// **Si cambia la regla de la frontera, cambia las dos**: aquí y en la migración 20261221140000. Las dos dicen lo
// mismo: una sola fecha global, igual para todos los negocios. No hay aceptación negocio por negocio (decisión del
// dueño, 2026-12-22): estar dentro de la app ya cuenta como haber aceptado los términos.

import { SQL_TERMS_DOCUMENT_CODE } from "./terms-acceptance.ts";

/** Cliente mínimo que necesitan estas funciones: cualquiera de `supabase-js` con `service_role`. */
// deno-lint-ignore no-explicit-any
type Client = any;

export interface SqlTermsDocument {
    id: string;
    code: string;
    version: string;
    title: string;
    contentMd: string;
    effectiveAt: string | null;
}

/** La versión vigente del documento, o null si todavía no se publicó ninguna. */
export const activeSqlTermsDocument = async (client: Client): Promise<SqlTermsDocument | null> => {
    const { data, error } = await client.from("terms_documents")
        .select("id,code,version,title,content_md,effective_at")
        .eq("code", SQL_TERMS_DOCUMENT_CODE)
        .eq("status", "active")
        .order("effective_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
        id: String(data.id),
        code: String(data.code),
        version: String(data.version),
        title: String(data.title),
        contentMd: String(data.content_md ?? ""),
        effectiveAt: data.effective_at ? String(data.effective_at) : null,
    };
};

/**
 * Desde cuándo se cuentan los SQLs con la regla v3: `billing_settings.sql_rule.v3.effective_at`, **la misma fecha para
 * todos los negocios**. Null = la v3 todavía no rige en este proyecto y cobra la regla anterior (la cita o reunión que
 * agenda el asistente).
 */
export const sqlV3EffectiveAt = async (client: Client): Promise<string | null> => {
    const { data, error } = await client.from("billing_settings")
        .select("value").eq("key", "sql_rule").maybeSingle();
    if (error) throw new Error(error.message);
    const value = (data?.value ?? null) as { v3?: { effective_at?: unknown } } | null;
    const effectiveAt = value?.v3?.effective_at;
    return typeof effectiveAt === "string" && effectiveAt ? effectiveAt : null;
};
