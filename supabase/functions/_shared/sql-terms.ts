// SL-LEGAL-002 («Términos y Condiciones de SQL calificado»): el documento vigente y desde cuándo rige para un negocio.
//
// La AUTORIDAD del cobro es `public.qualified_sql_terms_accepted_at`, que es la que lee `run_qualified_leads_metering`.
// Estas funciones hacen la misma pregunta desde una Edge Function, con las dos tablas que esa función consulta
// (`legal_acceptances` + `terms_documents`), porque `database.types.ts` solo conoce las RPC que ya están en producción
// y se regenera con `node scripts/gen-database-types.mjs` contra la base, no desde un archivo de migración.
//
// **Si cambia la regla de la frontera, cambia las dos**: aquí y en la migración 20261221140000. Las dos dicen lo
// mismo: la PRIMERA aceptación del `code`, sin importar la versión del documento (volver a aceptar una versión nueva
// no mueve la frontera hacia adelante, que cobraría dos veces el tramo del medio).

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
 * Desde cuándo rige la regla v3 para ese negocio: la primera aceptación de cualquier versión de SL-LEGAL-002.
 * Null = todavía cobra la regla anterior (la cita o reunión que agenda el asistente).
 */
export const sqlTermsAcceptedAt = async (client: Client, organizationId: string): Promise<string | null> => {
    if (!organizationId) return null;
    const { data: documents, error: documentsError } = await client.from("terms_documents")
        .select("id").eq("code", SQL_TERMS_DOCUMENT_CODE);
    if (documentsError) throw new Error(documentsError.message);
    const ids = (documents ?? []).map((row: { id: string }) => String(row.id));
    if (ids.length === 0) return null;
    const { data, error } = await client.from("legal_acceptances")
        .select("accepted_at")
        .eq("organization_id", organizationId)
        .in("terms_document_id", ids)
        .order("accepted_at", { ascending: true })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.accepted_at ? String(data.accepted_at) : null;
};
