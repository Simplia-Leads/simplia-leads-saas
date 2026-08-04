// Meta tokens al Vault (SL-PMO-009 C07, Release 1). cw.meta_ads_configs /
// cw.meta_capi_configs siguen keyed por chatwoot account_id (bigint), pero el
// Vault está keyed por organization_id — este módulo hace ese puente.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
export type MetaSecretKey = "meta_ads_access_token" | "meta_capi_access_token";

const cleanText = (value: unknown) => String(value ?? "").trim();

export const resolveOrganizationIdForAccount = async (
    supabase: SupabaseClient,
    accountId: number,
): Promise<string | null> => {
    const { data, error } = await supabase.rpc("organization_id_for_chatwoot_account", {
        p_chatwoot_account_id: accountId,
    });
    if (error) return null;
    const organizationId = cleanText(data);
    return organizationId || null;
};

/**
 * Lectura vault-first con fallback a la columna en texto plano de
 * cw.meta_*_configs (todavía viva mientras dure la Release 1). Si el valor
 * solo existe en la columna, se auto-cura escribiéndolo también al Vault —
 * así la migración a Release 2 (vaciar la columna) no depende de que cada
 * negocio vuelva a guardar su token manualmente.
 */
export const getMetaAccessToken = async (
    supabase: SupabaseClient,
    organizationId: string | null,
    secretKey: MetaSecretKey,
    legacyColumnValue: unknown,
): Promise<string> => {
    if (organizationId) {
        const { data } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: secretKey,
        });
        const vaultValue = cleanText(data);
        if (vaultValue) return vaultValue;
    }

    const legacyValue = cleanText(legacyColumnValue);
    if (legacyValue && organizationId) {
        // Auto-curación best-effort: un fallo aquí no debe romper la lectura
        // en curso, solo significa que la próxima vez se repite el fallback.
        // NUNCA encadenar .catch() directo sobre supabase.rpc(...): el
        // PostgrestBuilder que devuelve solo implementa PromiseLike.then(),
        // no .catch() (ver node_modules/@supabase/postgrest-js/src/
        // PostgrestBuilder.ts) — .catch() ahí lanza "X.catch is not a
        // function" de forma síncrona, antes de que el await llegue a
        // ejecutarse. Usar try/catch alrededor de un await normal en su lugar.
        try {
            await supabase.rpc("set_organization_secret", {
                p_organization_id: organizationId,
                p_secret_key: secretKey,
                p_secret_value: legacyValue,
            });
        } catch {
            // best-effort, ver comentario arriba
        }
    }
    return legacyValue;
};

export const setMetaAccessToken = async (
    supabase: SupabaseClient,
    organizationId: string,
    secretKey: MetaSecretKey,
    value: string,
): Promise<void> => {
    const { error } = await supabase.rpc("set_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: secretKey,
        p_secret_value: value,
    });
    if (error) throw error;
};

export const deleteMetaAccessToken = async (
    supabase: SupabaseClient,
    organizationId: string,
    secretKey: MetaSecretKey,
): Promise<void> => {
    const { error } = await supabase.rpc("delete_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: secretKey,
    });
    if (error) throw error;
};
