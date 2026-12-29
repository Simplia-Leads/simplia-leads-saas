// Acceso de servicio a Supabase y al Chatwoot de cada negocio, para los scripts de operación que recorren
// todos los negocios (chatwoot_catalog_backfill.mjs, migrate_single_label_2026-12-08.mjs).
// El entorno sale de scripts/lib/environment.mjs (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): escribir exige
// --env=pruebas|produccion (y producción, --confirmar-produccion) y la rama del entorno; un ensayo sin --env
// lee producción y lo dice. La llave de servicio es la de ese entorno (.env.qa o .env.pruebas.local).
// Nunca imprime un token: los errores llevan la ruta sin query y el código HTTP.
import { readFileSync } from "node:fs";
import path from "node:path";
import createJiti from "jiti";
import { parseEnvFile } from "./build-environment.mjs";
import { REPO_ROOT, resolveScriptEnvironment, supabaseKeyHeaders } from "./environment.mjs";

const jiti = createJiti(import.meta.url);
const { resolveOrganizationChatwootBaseUrl } = jiti("../../supabase/functions/_shared/chatwoot-instance.ts");

let context = null;

/**
 * Resuelve el entorno de la corrida. `writes`: true si esta corrida escribe (normalmente, con --apply).
 * Sale con código 2 si falta algo, sin tocar nada.
 */
export const requireServiceContext = ({ writes }) => {
    try {
        const environment = resolveScriptEnvironment({ writes });
        // VITE_CHATWOOT_BASE_URL: el valor por defecto de Cloud, el mismo en los dos archivos versionados.
        const publicFile = environment.isProduction ? ".env.production" : ".env.staging";
        const publicEnv = parseEnvFile(readFileSync(path.join(REPO_ROOT, publicFile), "utf8"));
        context = {
            environment,
            supabaseUrl: environment.requireSupabaseUrl().replace(/\/$/, ""),
            keyHeaders: supabaseKeyHeaders(environment.serviceRoleKey()),
            cloudFallback: publicEnv.VITE_CHATWOOT_BASE_URL,
        };
        return environment;
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exit(2);
    }
};

const requireContext = () => {
    if (!context) throw new Error("Llama antes a requireServiceContext({ writes }).");
    return context;
};

const pathOnly = (path) => path.split("?")[0];

/** PostgREST con service_role. `schema` elige el esquema expuesto (public, cw, bre). */
export const rest = async (path, { schema = "public", ...init } = {}) => {
    const { supabaseUrl, keyHeaders } = requireContext();
    const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
        ...init,
        headers: {
            ...keyHeaders,
            "Content-Type": "application/json",
            "Accept-Profile": schema,
            "Content-Profile": schema,
            ...(init.headers || {}),
        },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${pathOnly(path)}: HTTP ${response.status}`);
    return text ? JSON.parse(text) : null;
};

/** Cada negocio con Chatwoot conectado, con su base y su cuenta (sin token todavía). */
export const organizationsWithChatwoot = async (onlyOrg) => {
    const mappings = await rest(`organization_chatwoot_accounts?select=organization_id,chatwoot_account_id,chatwoot_base_url${onlyOrg ? `&organization_id=eq.${onlyOrg}` : ""}`);
    if (!mappings.length) return [];
    const organizations = await rest(`organizations?select=id,name&id=in.(${mappings.map((row) => row.organization_id).join(",")})`);
    const nameOf = new Map(organizations.map((row) => [row.id, row.name]));
    return mappings.map((mapping) => ({
        organizationId: mapping.organization_id,
        name: nameOf.get(mapping.organization_id) || mapping.organization_id,
        accountId: Number(mapping.chatwoot_account_id),
        baseUrl: resolveOrganizationChatwootBaseUrl(mapping.chatwoot_base_url, requireContext().cloudFallback),
    }));
};

/** Agrega el token de Vault. Lanza si el negocio no tiene token o cuenta. */
export const withChatwootToken = async (organization) => {
    const apiToken = await rest("rpc/get_organization_secret", {
        method: "POST",
        body: JSON.stringify({ p_organization_id: organization.organizationId, p_secret_key: "chatwoot_api_token" }),
    });
    if (!apiToken || !organization.accountId) throw new Error("sin token o sin cuenta de Chatwoot");
    return { ...organization, apiToken: String(apiToken) };
};

/** Llamada a la API de cuenta de Chatwoot (`path` relativo a /api/v1/accounts/{id}/). */
export const chatwoot = async (access, path, init = {}) => {
    const response = await fetch(`${access.baseUrl}/api/v1/accounts/${access.accountId}/${path}`, {
        ...init,
        headers: { api_access_token: access.apiToken, "Content-Type": "application/json", ...(init.headers || {}) },
        signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`${pathOnly(path)}: HTTP ${response.status}`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
};
