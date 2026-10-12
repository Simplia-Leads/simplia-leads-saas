// Meta tokens al Vault (SL-PMO-009 C07, Release 1). Todo va keyed por
// organization_id: cw.meta_ads_configs / cw.meta_capi_configs también, desde el
// incidente 2026-09-24 (antes iban por chatwoot account_id, que NO identifica a
// un negocio: dos Chatwoot self-hosted pueden compartir la cuenta 1). El
// negocio lo resuelve el llamador desde la sesión (_shared/request-organization.ts).
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { resolveMetaToken } from "./meta-token-resolution.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
export type MetaSecretKey = "meta_ads_access_token" | "meta_capi_access_token";

const cleanText = (value: unknown) => String(value ?? "").trim();

/**
 * La columna de cw.meta_*_configs es la fuente operativa durante Release 1.
 * Si Vault conserva una versión anterior, se usa la columna y se repara Vault.
 * Cuando la columna se vacíe en Release 2, Vault pasa a ser la fuente.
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
        const resolution = resolveMetaToken(legacyColumnValue, vaultValue);
        if (resolution.needsVaultSync) {
            try {
                await setMetaAccessToken(supabase, organizationId, secretKey, resolution.token);
            } catch (error) {
                console.error("No se pudo sincronizar el token de Meta con Vault:", error);
            }
        }
        return resolution.token;
    }

    return cleanText(legacyColumnValue);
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
