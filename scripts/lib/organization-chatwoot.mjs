// Acceso de servicio a Supabase y al Chatwoot de cada negocio, para los scripts de operación que recorren
// todos los negocios (chatwoot_catalog_backfill.mjs, migrate_single_label_2026-12-08.mjs).
// Credenciales: SUPABASE_SERVICE_ROLE (env o .env.qa) y VITE_SUPABASE_URL (.env.production).
// Nunca imprime un token: los errores llevan la ruta sin query y el código HTTP.
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { resolveOrganizationChatwootBaseUrl } = jiti("../../supabase/functions/_shared/chatwoot-instance.ts");

const readEnv = (file) => {
    try {
        return Object.fromEntries(readFileSync(file, "utf8").split(/\r?\n/)
            .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean)
            .map(([, key, value]) => [key, value.trim().replace(/^["']|["']$/g, "")]));
    } catch {
        return {};
    }
};

const qa = readEnv(".env.qa");
const production = readEnv(".env.production");
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || qa.SUPABASE_SERVICE_ROLE;
const SUPABASE_URL = (process.env.SUPABASE_URL || production.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const CLOUD_FALLBACK = process.env.CHATWOOT_BASE_URL || production.VITE_CHATWOOT_BASE_URL;

export const requireServiceContext = () => {
    if (!SERVICE_ROLE || !SUPABASE_URL) {
        console.error("Falta SUPABASE_SERVICE_ROLE (.env.qa) o VITE_SUPABASE_URL (.env.production).");
        process.exit(2);
    }
};

const pathOnly = (path) => path.split("?")[0];

/** PostgREST con service_role. `schema` elige el esquema expuesto (public, cw, bre). */
export const rest = async (path, { schema = "public", ...init } = {}) => {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        ...init,
        headers: {
            apikey: SERVICE_ROLE,
            Authorization: `Bearer ${SERVICE_ROLE}`,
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
        baseUrl: resolveOrganizationChatwootBaseUrl(mapping.chatwoot_base_url, CLOUD_FALLBACK),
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
