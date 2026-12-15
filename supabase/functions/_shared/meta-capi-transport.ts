// Envio a la Graph API de Meta y registro del intento en `cw.meta_capi_events`.
// Compartido por `meta-capi` (clic en el dashboard) y `meta-capi-sweeper` (cron), para que
// los dos caminos registren lo mismo y clasifiquen los errores igual.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { AD_ATTRIBUTION_CHANNELS, cleanText } from "./meta-capi-payload.ts";
import { describeMetaCapiErrorDetail, MetaCapiError } from "./meta-capi-errors.ts";
import { normalizeMetaGraphVersion } from "./meta-graph-version.ts";
import { resolveStagingMetaTestEventCode } from "./environment.ts";

type UnknownRecord = Record<string, any>;

// Resolver unico (`_shared/meta-graph-version.ts`). Hasta el 2026-12-14 esta funcion era una de
// tres copias que caian en `v20.0`, una version que Meta retiro el 24/09/2026.
export const normalizeVersion = (value: unknown) => normalizeMetaGraphVersion(value);

export const normalizeAccessToken = (value: unknown) =>
    cleanText(value).replace(/^Bearer\s+/i, "").trim();

export const resolveMetaDatasetId = (configuredId: unknown, messagingOverride: unknown) =>
    cleanText(messagingOverride) || cleanText(configuredId);

// Meta rechaza con este subcodigo los eventos de mas de 7 dias. No es un fallo del envio:
// la fila no debe reintentarse.
export const META_TOO_OLD_SUBCODE = 2804003;

// Acepta el error con detalle (lo normal desde 2026-12-14) y tambien un texto suelto, porque el
// barrido guarda el mensaje en la fila y lo vuelve a leer en el reintento.
export const isTooOldMetaError = (value: unknown) => {
    if (value instanceof MetaCapiError) return value.detail.subcode === META_TOO_OLD_SUBCODE;
    const text = cleanText(typeof value === "string" ? value : JSON.stringify(value ?? ""));
    return text.includes(String(META_TOO_OLD_SUBCODE)) || /demasiado antigua|too old/i.test(text);
};

// En el entorno de pruebas todo evento sale con codigo de prueba: los negocios copiados
// traen pixeles reales, y un evento sin codigo contaria como conversion real del negocio.
// Uno que ya trae su codigo (el boton «Probar test») lo conserva. En produccion, igual que siempre.
export const withStagingTestEventCode = (payload: UnknownRecord, stagingCode: string | null): UnknownRecord =>
    stagingCode && !cleanText(payload.test_event_code) ? { ...payload, test_event_code: stagingCode } : payload;

// `datasetOverride` existe porque los eventos de mensajeria van al dataset vinculado a la
// cuenta de WhatsApp Business, que no es el mismo que el dataset web de la configuracion.
export const sendPayloadToMeta = async (
    config: UnknownRecord,
    payload: UnknownRecord,
    datasetOverride?: unknown,
) => {
    const version = normalizeVersion(config.graph_version);
    const datasetId = resolveMetaDatasetId(config.dataset_id, datasetOverride);
    if (!datasetId) throw new Error("Falta el ID del conjunto de datos de Meta CAPI.");
    const token = normalizeAccessToken(config.access_token);
    const url = new URL(`https://graph.facebook.com/${version}/${datasetId}/events`);
    url.searchParams.set("access_token", token);
    const outgoing = withStagingTestEventCode(payload, resolveStagingMetaTestEventCode());

    const response = await fetch(url.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(outgoing),
    });

    const text = await response.text();
    if (!response.ok) {
        // Lo que Meta contesta es el unico diagnostico fiable: viaja entero (saneado) dentro del
        // error para guardarlo en la fila y mostrarlo. Antes se descartaba y solo quedaba un
        // «Meta rechazó un campo del evento (subcódigo NNNN)» que no servia para nada.
        const detail = describeMetaCapiErrorDetail(response.status, text);
        console.error("Meta rechazó el evento:", JSON.stringify({
            dataset_id: datasetId,
            graph_version: version,
            status: detail.status,
            code: detail.code,
            subcode: detail.subcode,
            fbtrace_id: detail.fbtraceId,
            error_user_title: detail.metaTitle,
            error_user_msg: detail.metaMessage,
            message: detail.rawMessage,
        }));
        throw new MetaCapiError(detail);
    }
    let body: UnknownRecord = {};
    try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: cleanText(text).slice(0, 500) }; }
    if (!(Number(body?.events_received) > 0)) {
        throw new Error("Meta respondió sin registrar el evento. Comprueba el conjunto de datos y repite la prueba.");
    }
    return body;
};

// Compatibilidad: el caso de WhatsApp sigue teniendo su propio nombre porque es el que usan
// hoy el panel y el barrido. Por dentro es `ensureChannelDataset` con el canal fijo.
export const ensureMessagingDataset = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    whatsappBusinessAccountId: unknown;
}) => ensureChannelDataset({
    graphVersion: params.graphVersion,
    accessToken: params.accessToken,
    channel: "whatsapp",
    assetId: params.whatsappBusinessAccountId,
});

// Los mensajes los lee el dueno del negocio en el panel, no un tecnico: dicen que paso y que
// hacer. Los unicos terminos en ingles son los que va a tener que buscar dentro de Meta.
const describeDatasetError = (text: string, channel: MessagingChannel = "whatsapp") => {
    const raw = cleanText(text).slice(0, 500);
    const asset = ASSET_LABEL[channel];
    const permission = REQUIRED_PERMISSION[channel];
    if (new RegExp(permission, "i").test(raw) || /whatsapp_business_management/i.test(raw)) {
        return `No se pudo activar: al token de Meta le falta el permiso ${permission}. `
            + "Genera un token nuevo con ese permiso (mira la ayuda del campo) y pegalo aqui arriba. "
            + "Mientras tanto, tus citas y ventas se siguen avisando a Meta como hasta ahora.";
    }
    if (/does not exist|cannot be loaded|#803/i.test(raw)) {
        return `Meta no encontro ${asset}. Revisa el identificador: se copia desde Meta Business Suite, `
            + "en Configuracion del negocio.";
    }
    if (/permission|#200|#10\b/i.test(raw)) {
        return `El token de Meta no tiene permiso sobre ${asset}. Asignale ese activo al usuario del `
            + "sistema con control total y genera el token otra vez.";
    }
    return `Meta no pudo activarlo: ${raw}`;
};

// ---------------------------------------------------------------------------------------
// Datasets de mensajeria por canal
// ---------------------------------------------------------------------------------------
// Documentacion oficial de Conversions API for Business Messaging: cada canal tiene su propio
// conjunto de datos, colgado de un activo distinto, y ninguno se puede crear desde Events
// Manager. La llamada es siempre `POST /<activo>/dataset`, y si ya existe uno Meta devuelve
// el mismo id en vez de crear otro. Solo se puede vincular un dataset por pagina.
export type MessagingChannel = "whatsapp" | "messenger" | "instagram";

const REQUIRED_PERMISSION: Record<MessagingChannel, string> = {
    whatsapp: "whatsapp_business_manage_events",
    messenger: "page_events",
    instagram: "instagram_manage_events",
};

const ASSET_LABEL: Record<MessagingChannel, string> = {
    whatsapp: "esa cuenta de WhatsApp Business",
    messenger: "esa pagina de Facebook",
    instagram: "esa cuenta de Instagram",
};

export const messagingPermissionFor = (channel: MessagingChannel) => REQUIRED_PERMISSION[channel];

// Version generalizada de `ensureMessagingDataset`: sirve para la cuenta de WhatsApp, la
// pagina de Facebook y la cuenta de Instagram. Nunca lanza: devuelve el motivo en texto para
// que guardar la configuracion siga funcionando aunque al token le falte un permiso.
export const ensureChannelDataset = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    channel: MessagingChannel;
    assetId: unknown;
}): Promise<{ datasetId: string; created: boolean; error: string }> => {
    const assetId = cleanText(params.assetId);
    const token = normalizeAccessToken(params.accessToken);
    // Un canal fuera de alcance no crea conjunto de datos ni llama a Meta (ver
    // AD_ATTRIBUTION_CHANNELS): sus conversaciones se avisan como chat al principal.
    if (!AD_ATTRIBUTION_CHANNELS.has(params.channel)) return { datasetId: "", created: false, error: "" };
    if (!assetId) return { datasetId: "", created: false, error: "" };
    if (!token) {
        return { datasetId: "", created: false, error: "Falta el token de acceso de Meta." };
    }

    const version = normalizeVersion(params.graphVersion);
    const base = `https://graph.facebook.com/${version}/${encodeURIComponent(assetId)}/dataset`;
    const permission = REQUIRED_PERMISSION[params.channel];

    const call = async (method: "GET" | "POST") => {
        const url = new URL(base);
        url.searchParams.set("access_token", token);
        const response = await fetch(url.toString(), { method, headers: { Accept: "application/json" } });
        const text = await response.text();
        let body: UnknownRecord = {};
        try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
        return { ok: response.ok, body, text };
    };

    try {
        const existing = await call("GET");
        if (existing.ok) {
            const rows = Array.isArray(existing.body?.data) ? existing.body.data : [];
            const found = cleanText(rows[0]?.id);
            if (found) return { datasetId: found, created: false, error: "" };
        } else if (new RegExp(`${permission}|whatsapp_business_management|permission|#200|#10\\b`, "i").test(existing.text)) {
            // Sin permiso sobre ese activo no tiene sentido intentar crear.
            return { datasetId: "", created: false, error: describeDatasetError(existing.text, params.channel) };
        }

        const created = await call("POST");
        const createdId = cleanText(created.body?.id);
        if (created.ok && createdId) return { datasetId: createdId, created: true, error: "" };

        return { datasetId: "", created: false, error: describeDatasetError(created.text, params.channel) };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { datasetId: "", created: false, error: message.slice(0, 300) };
    }
};

// A que portafolio de Meta pertenece un conjunto de datos, y como se llama. Meta exige el
// portafolio (`business`) para leer y para cambiar `shared_accounts`, y el campo `owner_business`
// del conjunto NO siempre viene (un conjunto creado a mano en Events Manager suele devolverlo vacio
// con un token de usuario del sistema). Por eso se prueba en este orden, y se queda con el primero
// que conteste:
//   1. `owner_business` del propio conjunto;
//   2. el portafolio de la cuenta publicitaria conectada en Meta Ads Insights (`act_X?fields=business`):
//      lo normal es que el conjunto viva en el mismo portafolio que la cuenta;
//   3. `me/businesses`, solo si el token ve UN unico portafolio (con varios no se adivina).
// Solo lee. Nunca lanza. `reason` es lo ultimo que dijo Meta, para poder explicarlo.
export type DatasetOwner = {
    datasetName: string;
    businessId: string;
    businessName: string;
    source: "dataset" | "ad_account" | "me_businesses" | "";
    reason: string;
};

const graphGet = async (url: URL) => {
    const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
    const text = await response.text();
    let body: UnknownRecord = {};
    try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
    const reason = response.ok ? "" : cleanText(asRecord(body.error).message) || cleanText(text).slice(0, 200);
    return { ok: response.ok, body, reason };
};

export const resolveDatasetOwner = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    datasetId: unknown;
    adAccountId?: unknown;
}): Promise<DatasetOwner> => {
    const datasetId = cleanText(params.datasetId);
    const adAccountId = cleanText(params.adAccountId).replace(/^act_/, "");
    const token = normalizeAccessToken(params.accessToken);
    const none: DatasetOwner = { datasetName: "", businessId: "", businessName: "", source: "", reason: "" };
    if (!datasetId || !token) return none;
    const version = normalizeVersion(params.graphVersion);
    const node = (path: string, fields: string, extra: Record<string, string> = {}) => {
        const url = new URL(`https://graph.facebook.com/${version}/${path}`);
        url.searchParams.set("access_token", token);
        url.searchParams.set("fields", fields);
        for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
        return url;
    };
    const owner: DatasetOwner = { ...none };
    try {
        // 1. El propio conjunto. Si el campo anidado falla, se reintenta solo con el nombre.
        let dataset = await graphGet(node(encodeURIComponent(datasetId), "id,name,owner_business{id,name}"));
        if (!dataset.ok) {
            owner.reason = dataset.reason;
            dataset = await graphGet(node(encodeURIComponent(datasetId), "id,name"));
        }
        if (dataset.ok) {
            owner.datasetName = cleanText(dataset.body.name);
            const business = asRecord(dataset.body.owner_business);
            if (cleanText(business.id)) {
                return { ...owner, businessId: cleanText(business.id), businessName: cleanText(business.name), source: "dataset", reason: "" };
            }
        }

        // 2. El portafolio de la cuenta publicitaria.
        if (adAccountId) {
            const account = await graphGet(node(`act_${encodeURIComponent(adAccountId)}`, "business{id,name}"));
            const business = asRecord(account.body.business);
            if (account.ok && cleanText(business.id)) {
                return { ...owner, businessId: cleanText(business.id), businessName: cleanText(business.name), source: "ad_account", reason: "" };
            }
            if (!account.ok && !owner.reason) owner.reason = account.reason;
        }

        // 3. Un unico portafolio visible para el token.
        const mine = await graphGet(node("me/businesses", "id,name", { limit: "25" }));
        const rows = mine.ok && Array.isArray(mine.body.data) ? mine.body.data : [];
        if (rows.length === 1 && cleanText(asRecord(rows[0]).id)) {
            const only = asRecord(rows[0]);
            return { ...owner, businessId: cleanText(only.id), businessName: cleanText(only.name), source: "me_businesses", reason: "" };
        }
        if (!mine.ok && !owner.reason) owner.reason = mine.reason;
        return owner;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ...owner, reason: owner.reason || message.slice(0, 200) };
    }
};

// Los permisos que Meta REALMENTE le concedio al token (`debug_token`), con los activos a los que
// cada uno esta atado. Sirve para no culpar al token por adivinanza: hasta el 2026-12-15 cualquier
// rechazo que dijera «permission» se explicaba como «falta ads_management», aunque el token si lo
// tuviera y el problema fuera otro (un activo sin asignar al usuario del sistema). Solo lee.
export type TokenGrants = { known: boolean; scopes: string[]; targets: Record<string, string[]> };

export const readTokenGrants = async (params: { graphVersion?: unknown; accessToken: unknown }): Promise<TokenGrants> => {
    const none: TokenGrants = { known: false, scopes: [], targets: {} };
    const token = normalizeAccessToken(params.accessToken);
    if (!token) return none;
    try {
        const url = new URL(`https://graph.facebook.com/${normalizeVersion(params.graphVersion)}/debug_token`);
        url.searchParams.set("input_token", token);
        const response = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
        const body = asRecord(JSON.parse(await response.text() || "{}"));
        const data = asRecord(body.data);
        if (!response.ok || !Array.isArray(data.scopes)) return none;
        const targets: Record<string, string[]> = {};
        for (const entry of Array.isArray(data.granular_scopes) ? data.granular_scopes : []) {
            const record = asRecord(entry);
            const scope = cleanText(record.scope);
            if (scope) targets[scope] = Array.isArray(record.target_ids) ? record.target_ids.map(String) : [];
        }
        return { known: true, scopes: data.scopes.map(String), targets };
    } catch {
        return none;
    }
};

const ASSIGN_SCOPES = ["ads_management", "business_management"] as const;

// El texto que ve el negocio cuando Meta rechaza asociar un conjunto a su cuenta publicitaria.
// Orden: lo que dijo Meta (literal), lo que sabemos del token, y que revisar. Pura: se prueba sin Meta.
export const explainAssignmentFailure = (params: {
    metaText: string;
    status: number;
    grants: TokenGrants;
    datasetId: string;
    datasetName?: string;
    adAccountId: string;
    businessId: string;
    businessName?: string;
    businessSource?: string;
}): string => {
    const detail = describeMetaCapiErrorDetail(params.status, params.metaText);
    const lines: string[] = ["Meta no dejó asociar el conjunto a tu cuenta publicitaria."];
    const metaSays = detail.metaTitle && detail.metaMessage
        ? `${detail.metaTitle}: ${detail.metaMessage}`
        : detail.metaTitle || detail.metaMessage || detail.rawMessage;
    lines.push(metaSays ? `Meta respondió: ${metaSays}` : `Meta respondió con el estado HTTP ${params.status}.`);

    const missing = ASSIGN_SCOPES.filter((scope) => !params.grants.scopes.includes(scope));
    const accountId = params.adAccountId.replace(/^act_/, "");
    if (params.grants.known && missing.length) {
        lines.push(`A tu token le falta: ${missing.join(", ")}. Genera uno nuevo con esos permisos y guárdalo en «Tu conexión con Meta».`);
    } else if (params.grants.known) {
        lines.push("Tu token sí tiene ads_management y business_management, así que el problema no es el token.");
        const limited = ASSIGN_SCOPES.filter((scope) => {
            const ids = params.grants.targets[scope] ?? [];
            const allowed = scope === "ads_management" ? [accountId, `act_${accountId}`] : [params.businessId];
            return ids.length > 0 && !ids.some((id) => allowed.includes(id));
        });
        if (limited.length) {
            lines.push(`Ojo: en ese token ${limited.join(" y ")} está limitado a otros activos y no incluye `
                + `${limited.includes("ads_management") ? `tu cuenta publicitaria (act_${accountId})` : "este portafolio"}.`);
        }
    }

    const where = params.businessName ? `«${params.businessName}» (${params.businessId})` : params.businessId;
    lines.push(`Usamos la cuenta act_${accountId}, el conjunto ${params.datasetName ? `«${params.datasetName}» ` : ""}`
        + `${params.datasetId} y el portafolio ${where}${params.businessSource === "ad_account" ? ", que es el de tu cuenta publicitaria" : ""}.`);
    if (!params.grants.known || !missing.length) {
        lines.push("Revisa en Meta Business Suite → Usuarios del sistema → tu usuario → Asignar activos: el conjunto de datos "
            + "con acceso total (Administrar conjunto de datos) y la cuenta publicitaria con control total, y que el "
            + "conjunto sea del mismo portafolio que la cuenta. Si el conjunto es de otro portafolio, asócialo a mano "
            + "con la guía.");
    }
    const reference = [
        detail.subcode > 0 ? `subcódigo ${detail.subcode}` : detail.code > 0 ? `código ${detail.code}` : "",
        detail.fbtraceId ? `referencia ${detail.fbtraceId}` : "",
    ].filter(Boolean).join(", ");
    if (reference) lines.push(`(${reference})`);
    return lines.join("\n");
};

// Crear el dataset define de donde salen los eventos; ASIGNARLO define quien los puede usar.
// Un dataset que vive en el portafolio pero no esta asignado a la cuenta publicitaria recibe
// los eventos, pero no sirve para optimizar campanas, ni para las columnas de Ads Manager, ni
// para publicos. Por eso se asigna solo, en el mismo momento en que se crea.
//
// Nunca lanza: si el token no tiene `ads_management`, el dataset ya quedo creado y lo unico
// que falta es un paso manual, que se informa en el panel.
export const assignDatasetToAdAccount = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    datasetId: unknown;
    // Opcional: si no se pasa, se descubre el portafolio dueno del dataset. Meta exige el
    // parametro `business` en esta llamada.
    businessId?: unknown;
    adAccountId: unknown;
}): Promise<{ assigned: boolean; already: boolean; error: string }> => {
    const datasetId = cleanText(params.datasetId);
    let businessId = cleanText(params.businessId);
    const adAccountId = cleanText(params.adAccountId).replace(/^act_/, "");
    const token = normalizeAccessToken(params.accessToken);
    if (!datasetId || !adAccountId) return { assigned: false, already: false, error: "" };
    if (!token) return { assigned: false, already: false, error: "Falta el token de acceso de Meta." };

    const version = normalizeVersion(params.graphVersion);
    const base = `https://graph.facebook.com/${version}/${encodeURIComponent(datasetId)}/shared_accounts`;

    try {
        let owner: DatasetOwner | null = null;
        if (!businessId) {
            owner = await resolveDatasetOwner({
                graphVersion: version,
                accessToken: token,
                datasetId,
                adAccountId,
            });
            businessId = owner.businessId;
            if (!businessId) {
                return {
                    assigned: false,
                    already: false,
                    error: "No se pudo saber a que portafolio de Meta pertenece este conjunto de datos"
                        + (owner.reason ? ` (Meta dijo: ${owner.reason})` : "")
                        + ". Revisa que el token tenga el permiso business_management y que el usuario del "
                        + "sistema tenga asignado el conjunto con acceso total. Mientras tanto, asignalo a mano "
                        + "en Meta Business Suite, en Configuracion del negocio -> Origenes de datos -> "
                        + "Conjuntos de datos.",
                };
            }
        }

        // Si ya esta asignada, no se vuelve a pedir: Meta responde con un error de duplicado.
        const list = new URL(base);
        list.searchParams.set("access_token", token);
        list.searchParams.set("business", businessId);
        const listed = await fetch(list.toString(), { headers: { Accept: "application/json" } });
        const listedText = await listed.text();
        if (listed.ok && listedText.includes(`"act_${adAccountId}"`)) {
            return { assigned: true, already: true, error: "" };
        }

        const url = new URL(base);
        url.searchParams.set("access_token", token);
        url.searchParams.set("business", businessId);
        url.searchParams.set("account_id", adAccountId);
        const response = await fetch(url.toString(), { method: "POST", headers: { Accept: "application/json" } });
        const text = await response.text();
        if (response.ok) return { assigned: true, already: false, error: "" };
        if (/already|duplicate|#2650/i.test(text)) return { assigned: true, already: true, error: "" };

        // El texto de Meta manda: se muestra tal cual, junto con lo que el token realmente tiene.
        const grants = await readTokenGrants({ graphVersion: version, accessToken: token });
        // Rastro en los logs de la funcion (el cuerpo ya viene sin token): antes este rechazo no dejaba nada.
        console.error("Meta rechazo asociar el conjunto a la cuenta publicitaria", JSON.stringify({
            status: response.status,
            datasetId,
            adAccountId,
            businessId,
            grantedScopes: grants.known ? grants.scopes : "desconocido",
            meta: describeMetaCapiErrorDetail(response.status, text).body,
        }));
        return {
            assigned: false,
            already: false,
            error: explainAssignmentFailure({
                metaText: text,
                status: response.status,
                grants,
                datasetId,
                datasetName: owner?.datasetName,
                adAccountId,
                businessId,
                businessName: owner?.businessName,
                businessSource: owner?.source,
            }),
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { assigned: false, already: false, error: message.slice(0, 300) };
    }
};

// Lee de Meta si un conjunto de datos esta REALMENTE asignado a la cuenta publicitaria, en vez de
// creer en el cache `dataset_assignment` de nuestra fila. Hace falta porque una asignacion se
// puede deshacer desde Meta Business Suite sin que nadie nos avise, y entonces los eventos siguen
// llegando pero dejan de servir para optimizar campanas: un fallo que no da ningun error.
// Solo lee. Nunca lanza.
export const verifyDatasetAssignment = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    datasetId: unknown;
    adAccountId: unknown;
}): Promise<DatasetAssignmentCheck> => {
    const datasetId = cleanText(params.datasetId);
    const adAccountId = cleanText(params.adAccountId).replace(/^act_/, "");
    const token = normalizeAccessToken(params.accessToken);
    const empty: DatasetAssignmentCheck = {
        checked: false, assigned: false, adAccountId, error: "", datasetName: "", businessId: "", businessName: "",
    };
    if (!datasetId || !adAccountId) return empty;
    if (!token) return { ...empty, error: "Falta el token de acceso de Meta." };

    const version = normalizeVersion(params.graphVersion);
    try {
        const owner = await resolveDatasetOwner({ graphVersion: version, accessToken: token, datasetId, adAccountId });
        const named = { ...empty, datasetName: owner.datasetName, businessId: owner.businessId, businessName: owner.businessName };
        if (!owner.businessId) {
            return {
                ...named,
                error: "No se pudo comprobar la asignación: el token no ve a qué portafolio de Meta "
                    + "pertenece este conjunto de datos"
                    + (owner.reason ? ` (Meta dijo: ${owner.reason})` : "") + ".",
            };
        }

        const list = new URL(`https://graph.facebook.com/${version}/${encodeURIComponent(datasetId)}/shared_accounts`);
        list.searchParams.set("access_token", token);
        list.searchParams.set("business", owner.businessId);
        const listed = await fetch(list.toString(), { headers: { Accept: "application/json" } });
        const listedText = await listed.text();
        if (!listed.ok) {
            return { ...named, error: `No se pudo comprobar la asignación: ${cleanText(listedText).slice(0, 200)}` };
        }
        return {
            ...named,
            checked: true,
            assigned: listedText.includes(`"act_${adAccountId}"`) || listedText.includes(`"${adAccountId}"`),
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ...empty, error: message.slice(0, 200) };
    }
};

// Los conjuntos de datos que Meta tiene ASOCIADOS a la cuenta publicitaria (`act_X/adspixels`),
// con el nombre que ve el negocio en Events Manager. Sirve para que la pantalla le muestre lo que
// hay realmente dentro de su cuenta y lo compare con los dos conjuntos de Simplia Leads: el que
// el negocio crea a mano y el de WhatsApp, que Meta nombra «... Event Data». Solo lee. Nunca lanza.
export const listAdAccountDatasets = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    adAccountId: unknown;
}): Promise<AdAccountDatasetsList> => {
    const adAccountId = cleanText(params.adAccountId).replace(/^act_/, "");
    const token = normalizeAccessToken(params.accessToken);
    const empty: AdAccountDatasetsList = { checked: false, datasets: [], error: "" };
    if (!adAccountId) return empty;
    if (!token) return { ...empty, error: "Falta el token de acceso de Meta." };

    const version = normalizeVersion(params.graphVersion);
    try {
        const read = async (fields: string) => {
            const url = new URL(`https://graph.facebook.com/${version}/act_${encodeURIComponent(adAccountId)}/adspixels`);
            url.searchParams.set("access_token", token);
            url.searchParams.set("fields", fields);
            url.searchParams.set("limit", "200");
            return graphGet(url);
        };
        // Con el portafolio dueño de cada conjunto; si Meta no deja pedir ese campo, solo id y nombre.
        let result = await read("id,name,owner_business{id,name}");
        if (!result.ok) result = await read("id,name");
        if (!result.ok) {
            return { ...empty, error: `No se pudo leer los conjuntos de tu cuenta publicitaria: ${result.reason}` };
        }
        const rows = Array.isArray(result.body.data) ? result.body.data : [];
        const datasets = rows
            .map((row: unknown) => {
                const record = asRecord(row);
                const business = asRecord(record.owner_business);
                return {
                    id: cleanText(record.id),
                    name: cleanText(record.name),
                    businessId: cleanText(business.id),
                    businessName: cleanText(business.name),
                };
            })
            .filter((row: { id: string }) => row.id);
        return { checked: true, datasets, error: "" };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ...empty, error: message.slice(0, 200) };
    }
};

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? (value as UnknownRecord) : {};

export type DatasetAssignmentTarget = { key: string; datasetId: string };
export type AdAccountDataset = { id: string; name: string; businessId: string; businessName: string };
export type AdAccountDatasetsList = { checked: boolean; datasets: AdAccountDataset[]; error: string };
export type DatasetAssignmentCheck = {
    checked: boolean;
    assigned: boolean;
    adAccountId: string;
    error: string;
    /** Nombre del conjunto y portafolio dueño, tal como los devuelve Meta; vacíos si no se pudieron leer. */
    datasetName: string;
    businessId: string;
    businessName: string;
};

export type DatasetAssignmentRow = {
    key: string;
    datasetId: string;
    /** El nombre que Meta le da al conjunto dentro de la cuenta publicitaria; vacío si no aparece. */
    datasetName: string;
    /** Portafolio de Meta dueño del conjunto (id y nombre); vacíos si Meta no lo dijo. */
    businessId: string;
    businessName: string;
    checked: boolean;
    assigned: boolean;
    /** Si el conjunto aparece en la lista de la cuenta publicitaria (segunda prueba, independiente). */
    inList: boolean;
    adAccountId: string;
    error: string;
};

// Junta las dos lecturas que hacemos a Meta sobre cada conjunto: `shared_accounts` (¿está asignado
// a esta cuenta?) y la lista `adspixels` de la cuenta. Basta con que UNA de las dos diga que sí para
// darlo por asociado: son vistas distintas del mismo hecho y Meta tarda en reflejar un cambio en
// una antes que en la otra. Si ninguna pudo consultarse, no se afirma nada: `checked` queda en false
// y el error explica por qué, en vez de mostrar «sin asociar» por un fallo nuestro.
export const mergeDatasetAssignments = (params: {
    targets: DatasetAssignmentTarget[];
    checks: DatasetAssignmentCheck[];
    listed: AdAccountDatasetsList;
    adAccountId: string;
}): DatasetAssignmentRow[] =>
    params.targets.map((target, index) => {
        const check: DatasetAssignmentCheck = params.checks[index] ?? {
            checked: false, assigned: false, adAccountId: params.adAccountId, error: "",
            datasetName: "", businessId: "", businessName: "",
        };
        const found = params.listed.datasets.find((dataset) => dataset.id === target.datasetId);
        const checked = check.checked || params.listed.checked;
        return {
            key: target.key,
            datasetId: target.datasetId,
            datasetName: found?.name || check.datasetName,
            businessId: check.businessId || found?.businessId || "",
            businessName: check.businessName || found?.businessName || "",
            checked,
            assigned: check.assigned || Boolean(found),
            inList: Boolean(found),
            adAccountId: params.adAccountId,
            error: checked ? "" : check.error || params.listed.error,
        };
    });

// Descubre la pagina de Facebook y la cuenta de Instagram del negocio con el token que ya
// tenemos, para no pedirle al dueno dos identificadores mas. Solo lee.
export const discoverMessagingAssets = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    businessId?: unknown;
    knownPageId?: unknown;
}): Promise<{ pageId: string; pageName: string; instagramAccountId: string; error: string }> => {
    const token = normalizeAccessToken(params.accessToken);
    const empty = { pageId: "", pageName: "", instagramAccountId: "", error: "" };
    // Messenger e Instagram estan fuera de alcance: no hace falta buscar la pagina ni la
    // cuenta de Instagram, y asi el panel no muestra avisos de permisos que no aplican.
    if (!AD_ATTRIBUTION_CHANNELS.has("messenger") && !AD_ATTRIBUTION_CHANNELS.has("instagram")) {
        return empty;
    }
    if (!token) return { ...empty, error: "Falta el token de acceso de Meta." };

    const version = normalizeVersion(params.graphVersion);
    const fields = "id,name,instagram_business_account{id,username}";
    const read = async (path: string, query: UnknownRecord = {}) => {
        const url = new URL(`https://graph.facebook.com/${version}/${path}`);
        url.searchParams.set("access_token", token);
        for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
        const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
        const text = await response.text();
        try { return { ok: response.ok, body: JSON.parse(text) as UnknownRecord, text }; } catch { return { ok: false, body: {}, text }; }
    };

    try {
        // Si ya sabemos cual es la pagina, se usa esa: es la que el negocio tiene en su panel.
        const knownPageId = cleanText(params.knownPageId);
        if (knownPageId) {
            const page = await read(encodeURIComponent(knownPageId), { fields });
            if (page.ok && cleanText(page.body.id)) {
                return {
                    pageId: cleanText(page.body.id),
                    pageName: cleanText(page.body.name),
                    instagramAccountId: cleanText(page.body.instagram_business_account?.id),
                    error: "",
                };
            }
        }

        const businessId = cleanText(params.businessId);
        for (const path of businessId ? [`${encodeURIComponent(businessId)}/owned_pages`, "me/accounts"] : ["me/accounts"]) {
            const list = await read(path, { fields, limit: 50 });
            const rows = Array.isArray(list.body?.data) ? list.body.data : [];
            const withIg = rows.find((r: UnknownRecord) => r?.instagram_business_account?.id) || rows[0];
            if (withIg) {
                return {
                    pageId: cleanText(withIg.id),
                    pageName: cleanText(withIg.name),
                    instagramAccountId: cleanText(withIg.instagram_business_account?.id),
                    error: "",
                };
            }
        }
        return { ...empty, error: "El token de Meta no alcanza ninguna pagina de Facebook del negocio." };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ...empty, error: message.slice(0, 300) };
    }
};

export interface MetaCapiLogRow {
    accountId: number;
    eventKind: string;
    conversationId?: unknown;
    meetingId?: unknown;
    eventName?: unknown;
    eventId?: unknown;
    status: "success" | "error" | "skipped";
    testMode?: boolean;
    requestPayload?: unknown;
    responsePayload?: unknown;
    errorMessage?: unknown;
}

export const logMetaCapiEvent = async (supabase: any, row: MetaCapiLogRow) => {
    const { error } = await supabase
        .schema("cw")
        .from("meta_capi_events")
        .insert({
            account_id: row.accountId,
            event_kind: row.eventKind,
            conversation_id: cleanText(row.conversationId) || null,
            meeting_id: cleanText(row.meetingId) || null,
            event_name: cleanText(row.eventName) || null,
            event_id: cleanText(row.eventId) || null,
            status: row.status,
            test_mode: Boolean(row.testMode),
            request_payload: row.requestPayload || {},
            response_payload: row.responsePayload || {},
            error_message: cleanText(row.errorMessage) || null,
            sent_at: row.status === "skipped" ? null : new Date().toISOString(),
        });

    if (error) console.error("Could not log Meta CAPI event:", error);
};

// La documentacion de Conversions API for Business Messaging dice, textualmente, que Meta NO
// deduplica los eventos de mensajeria: a diferencia de los eventos web, mandar dos veces la
// misma conversion con el mismo `event_id` la cuenta dos veces. La deduplicacion es nuestra.
//
// Por eso, antes de enviar, se busca ese `event_id` ya enviado con exito en el historial. Si
// la consulta falla, se deja pasar el envio: perder una conversion es peor que arriesgar un
// duplicado, y el dashboard igual registra el intento.
export const alreadySent = async (
    supabase: any,
    params: { accountId: number; eventId: unknown; organizationId?: unknown },
): Promise<boolean> => {
    const eventId = cleanText(params.eventId);
    if (!eventId) return false;
    try {
        let query = supabase
            .schema("cw")
            .from("meta_capi_events")
            .select("id")
            .eq("event_id", eventId)
            .eq("status", "success")
            .eq("test_mode", false)
            .limit(1);
        const organizationId = cleanText(params.organizationId);
        if (organizationId) query = query.eq("organization_id", organizationId);
        const { data, error } = await query;
        if (error) {
            console.error("No se pudo comprobar si el evento ya se envio:", error);
            return false;
        }
        return Array.isArray(data) && data.length > 0;
    } catch (error) {
        console.error("No se pudo comprobar si el evento ya se envio:", error);
        return false;
    }
};
