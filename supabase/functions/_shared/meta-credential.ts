// La credencial de Meta del negocio: UN token y UNA version de la Graph API para sus dos
// integraciones (Meta Ads Insights y Conversions API).
//
// Por que (decision del dueno, 2026-12-14): la pantalla pedia el token dos veces, una por tarjeta,
// y es siempre el mismo token del mismo usuario de sistema. Pegarlo dos veces no aporta nada y
// garantiza que tarde o temprano queden desincronizados, con una integracion viva y la otra
// callada sin ningun error a la vista.
//
// Por que se sigue escribiendo en las DOS filas: n8n lee `mcc.access_token` y `mac.access_token`
// por Postgres directo (Release 2 del Vault sigue bloqueado por eso, SL-PMO-009 C07). Mientras eso
// exista, la columna de cada fila es la fuente operativa y el Vault el espejo.
//
// Por que NO hay tabla propia: `cw.meta_ads_configs.ad_account_id` y
// `cw.meta_capi_configs.dataset_id` son NOT NULL, asi que la credencial vive en la fila de CAPI
// (que si se puede crear con esos campos en blanco) y se copia a la de Ads cuando existe.

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { getMetaAccessToken, setMetaAccessToken } from "./meta-secrets.ts";
import { DEFAULT_META_GRAPH_VERSION, normalizeMetaGraphVersion } from "./meta-graph-version.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const clean = (value: unknown) => String(value ?? "").trim();

export const normalizeMetaAccessToken = (value: unknown) =>
    clean(value).replace(/^Bearer\s+/i, "").trim();

export const metaTokenLastFour = (value: string) => value.slice(-4);

export interface SharedMetaCredential {
    /** El token en claro. Vacio = el negocio todavia no conecto Meta. */
    accessToken: string;
    tokenLast4: string;
    graphVersion: string;
    /** De donde salio: util para entender un desfase entre las dos filas. */
    source: "capi" | "ads" | "none";
    /** true si alguna de las dos filas existe (aunque no tenga token). */
    hasAnyConfig: boolean;
}

const readRow = async (
    supabase: SupabaseClient,
    table: "meta_capi_configs" | "meta_ads_configs",
    organizationId: string,
) => {
    const { data, error } = await supabase
        .schema("cw")
        .from(table)
        .select("*")
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (error) throw error;
    return (data || null) as UnknownRecord | null;
};

/**
 * La credencial vigente del negocio. Prefiere la fila de CAPI, que es donde la escribe la tarjeta
 * de credencial; si solo existe la de Ads (negocio que conecto Meta Ads antes de este cambio), usa
 * esa. El token siempre pasa por `getMetaAccessToken`, que repara el Vault si quedo atras.
 */
export const readSharedMetaCredential = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<SharedMetaCredential> => {
    const empty: SharedMetaCredential = {
        accessToken: "",
        tokenLast4: "",
        graphVersion: DEFAULT_META_GRAPH_VERSION,
        source: "none",
        hasAnyConfig: false,
    };
    if (!clean(organizationId)) return empty;

    const [capi, ads] = await Promise.all([
        readRow(supabase, "meta_capi_configs", organizationId).catch(() => null),
        readRow(supabase, "meta_ads_configs", organizationId).catch(() => null),
    ]);
    const hasAnyConfig = Boolean(capi || ads);

    if (capi && normalizeMetaAccessToken(capi.access_token)) {
        const accessToken = await getMetaAccessToken(supabase, organizationId, "meta_capi_access_token", capi.access_token);
        return {
            accessToken,
            tokenLast4: clean(capi.token_last_four) || metaTokenLastFour(accessToken),
            graphVersion: normalizeMetaGraphVersion(capi.graph_version),
            source: "capi",
            hasAnyConfig,
        };
    }
    if (ads && normalizeMetaAccessToken(ads.access_token)) {
        const accessToken = await getMetaAccessToken(supabase, organizationId, "meta_ads_access_token", ads.access_token);
        return {
            accessToken,
            tokenLast4: clean(ads.token_last_four) || metaTokenLastFour(accessToken),
            graphVersion: normalizeMetaGraphVersion(ads.graph_api_version),
            source: "ads",
            hasAnyConfig,
        };
    }

    return {
        ...empty,
        graphVersion: normalizeMetaGraphVersion(capi?.graph_version || ads?.graph_api_version),
        hasAnyConfig,
    };
};

/**
 * Guarda la credencial compartida. NO comprueba el token con Meta: eso lo hace el llamador antes
 * (`readMetaTokenFacts` + `evaluateMetaToken`), para que un token que no sirve no deje nada a
 * medias.
 *
 * La fila de Ads solo se ACTUALIZA; nunca se crea, porque su `ad_account_id` es NOT NULL y el
 * negocio puede estar conectando Meta antes de decidir que cuenta publicitaria usar.
 */
export const saveSharedMetaCredential = async (
    supabase: SupabaseClient,
    params: {
        organizationId: string;
        accountId: number;
        userId: string;
        accessToken: string;
        graphVersion: unknown;
    },
): Promise<SharedMetaCredential> => {
    const accessToken = normalizeMetaAccessToken(params.accessToken);
    if (!accessToken) throw new Error("Ingresa el token de acceso de Meta.");
    if (accessToken.length < 20) throw new Error("El token de acceso de Meta parece incompleto.");
    const graphVersion = normalizeMetaGraphVersion(params.graphVersion);
    const tokenLastFour = metaTokenLastFour(accessToken);
    const now = new Date().toISOString();

    const existingCapi = await readRow(supabase, "meta_capi_configs", params.organizationId);
    const { error: capiError } = await supabase
        .schema("cw")
        .from("meta_capi_configs")
        .upsert({
            organization_id: params.organizationId,
            account_id: params.accountId,
            access_token: accessToken,
            token_last_four: tokenLastFour,
            graph_version: graphVersion,
            // NOT NULL en la tabla: una credencial sin configuracion de CAPI deja estos en blanco,
            // y `configured` sigue siendo false hasta que el negocio guarde su conjunto de datos.
            dataset_id: clean(existingCapi?.dataset_id),
            event_source_url: clean(existingCapi?.event_source_url),
            // Guardar la credencial nunca enciende el envio: lo enciende la tarjeta de CAPI.
            enabled: existingCapi ? existingCapi.enabled !== false : false,
            configured_by: params.userId,
            configured_at: clean(existingCapi?.configured_at) || now,
            updated_at: now,
        } as never, { onConflict: "organization_id" });
    if (capiError) throw capiError;

    const existingAds = await readRow(supabase, "meta_ads_configs", params.organizationId);
    if (existingAds) {
        const { error: adsError } = await supabase
            .schema("cw")
            .from("meta_ads_configs")
            .update({
                access_token: accessToken,
                token_last_four: tokenLastFour,
                graph_api_version: graphVersion,
                updated_at: now,
            } as never)
            .eq("organization_id", params.organizationId);
        if (adsError) throw adsError;
    }

    // Espejo al Vault en las dos claves: cual se lee depende de la integracion que pregunte.
    await Promise.all([
        setMetaAccessToken(supabase, params.organizationId, "meta_capi_access_token", accessToken)
            .catch((error) => console.error("No se pudo espejar el token de Meta CAPI al Vault:", error)),
        setMetaAccessToken(supabase, params.organizationId, "meta_ads_access_token", accessToken)
            .catch((error) => console.error("No se pudo espejar el token de Meta Ads al Vault:", error)),
    ]);

    return {
        accessToken,
        tokenLast4: tokenLastFour,
        graphVersion,
        source: "capi",
        hasAnyConfig: true,
    };
};
