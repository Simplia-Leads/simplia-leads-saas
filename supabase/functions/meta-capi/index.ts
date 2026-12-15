/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { toJson } from "../_shared/db-typing.ts";
import {
    assignDatasetToAdAccount,
    discoverMessagingAssets,
    ensureChannelDataset,
    listAdAccountDatasets,
    mergeDatasetAssignments,
    sendPayloadToMeta,
    verifyDatasetAssignment,
} from "../_shared/meta-capi-transport.ts";
import { metaCapiErrorDetail } from "../_shared/meta-capi-errors.ts";
import {
    AD_CLICK_PAGE_SIZE,
    collapseToFirstClicks,
    daysSinceClick,
    filterByClickWindow,
    matchesAdClickSearch,
    parseAdClickListQuery,
    resolveAdClickLeadView,
    type AdClickReferralRow,
} from "../_shared/meta-ad-click-list.ts";
import {
    DEFAULT_META_GRAPH_VERSION,
    describeMetaGraphVersionProblem,
    normalizeMetaGraphVersion,
} from "../_shared/meta-graph-version.ts";
import {
    readSharedMetaCredential,
    saveSharedMetaCredential,
} from "../_shared/meta-credential.ts";
import { normalizeMetaEventSourceUrl } from "../_shared/meta-event-source-url.ts";
import {
    buildCapiPayload as buildSharedCapiPayload,
    type MetaEventKind,
    normalizeSaleOrigin,
} from "../_shared/meta-capi-payload.ts";
import { normalizeTestScenario, resolveTestScenario } from "../_shared/meta-capi-test-scenario.ts";
import {
    describeTokenPassed,
    describeTokenProblems,
    evaluateMetaToken,
    MetaTokenCheckError,
    readMetaTokenFacts,
} from "../_shared/meta-token-check.ts";
import type { Database } from "../_shared/database.types.ts";
import {
    deleteMetaAccessToken,
    getMetaAccessToken,
    setMetaAccessToken,
} from "../_shared/meta-secrets.ts";
import { isTrialOrganization } from "../_shared/plan-tier.ts";
import {
    accountIdMatchesOrganization,
    hasOperationalOrganizationAccess,
    resolveRequestOrganization,
} from "../_shared/request-organization.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const DEFAULT_ACCOUNT_ID = 0;
const ORIGIN_SYSTEM = "crm_saas";

const cleanText = (value: unknown) => String(value ?? "").trim();

const asObject = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const normalizeAccountId = (value: unknown) => {
    const numeric = Number(value ?? DEFAULT_ACCOUNT_ID);
    return Number.isFinite(numeric) && numeric >= 0 ? Math.trunc(numeric) : DEFAULT_ACCOUNT_ID;
};

// Resolver unico (`_shared/meta-graph-version.ts`), compartido con el frontend.
const normalizeVersion = (value: unknown) => normalizeMetaGraphVersion(value);

const normalizeAccessToken = (value: unknown) =>
    cleanText(value).replace(/^Bearer\s+/i, "").trim();

const tokenLastFour = (value: string) => value.slice(-4);

const normalizeChannel = (value: unknown, fallback: string) => {
    const text = cleanText(value || fallback)
        .replace(/^Channel::/i, "")
        .replace(/\s+/g, "_")
        .toLowerCase();
    return text || fallback;
};

const sha256Hex = async (value: string) => {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
};

// Union con permissions.ts del frontend (que solo listaba company_owner) en
// vez de reemplazo — evita que un negocio cuyo user_profiles.role sea
// company_owner (en vez de company_admin, el valor que hoy pone
// handle_new_user para el dueño) pierda acceso a Meta CAPI.
const canConfigureMetaCapi = (role: string | null) =>
    role === "platform_admin" || role === "company_owner" || role === "company_admin";

const canSendMetaCapi = (role: string | null) =>
    role === "platform_admin" || role === "company_owner" || role === "company_admin" || role === "operator";

// Por NEGOCIO, nunca por account_id: dos Chatwoot self-hosted pueden tener la
// misma cuenta 1 (incidente 2026-09-24).
const readMetaCapiConfig = async (supabase: SupabaseClient, organizationId: string) => {
    const { data, error } = await supabase
        .schema("cw")
        .from("meta_capi_configs")
        .select("*")
        .eq("organization_id", organizationId)
        .maybeSingle();

    if (error) throw error;
    return data as UnknownRecord | null;
};

// La cuenta publicitaria del cliente ya esta guardada para Meta Ads Insights: se reusa para
// asignarle los conjuntos de datos, sin pedirla otra vez.
const readAdAccountId = async (supabase: SupabaseClient, organizationId: string) => {
    try {
        const { data, error } = await supabase
            .schema("cw")
            .from("meta_ads_configs")
            .select("ad_account_id")
            .eq("organization_id", organizationId)
            .maybeSingle();
        if (error || !data) return "";
        return cleanText((data as UnknownRecord).ad_account_id);
    } catch (error) {
        console.error("No se pudo leer la cuenta publicitaria:", error);
        return "";
    }
};

const toPublicConfig = (config: UnknownRecord | null) => {
    const accessToken = normalizeAccessToken(config?.access_token);
    return {
        configured: Boolean(cleanText(config?.dataset_id) && (cleanText(config?.token_last_four) || accessToken)),
        accountId: normalizeAccountId(config?.account_id),
        graphVersion: normalizeVersion(config?.graph_version),
        datasetId: cleanText(config?.dataset_id),
        tokenLast4: cleanText(config?.token_last_four) || (accessToken ? tokenLastFour(accessToken) : ""),
        eventSourceUrl: cleanText(config?.event_source_url),
        eventName: cleanText(config?.event_name) || "Schedule",
        source: cleanText(config?.source) || "chatwoot",
        systemName: cleanText(config?.system_name) || "Simplia Leads",
        appointmentStatus: cleanText(config?.appointment_status) || "scheduled",
        actionSource: cleanText(config?.action_source) || "website",
        defaultChannel: cleanText(config?.default_channel) || "whatsapp",
        clientUserAgent: cleanText(config?.client_user_agent),
        testEventCode: cleanText(config?.test_event_code),
        whatsappBusinessAccountId: cleanText(config?.whatsapp_business_account_id),
        pageId: cleanText(config?.page_id),
        messagingDatasetId: cleanText(config?.messaging_dataset_id),
        messengerDatasetId: cleanText(config?.messenger_dataset_id),
        instagramAccountId: cleanText(config?.instagram_account_id),
        instagramDatasetId: cleanText(config?.instagram_dataset_id),
        datasetAssignment: config?.dataset_assignment || {},
        originSystem: ORIGIN_SYSTEM,
        enabled: config?.enabled !== false,
        configuredAt: cleanText(config?.configured_at),
        updatedAt: cleanText(config?.updated_at),
    };
};

const saveMetaCapiConfig = async (
    supabase: SupabaseClient,
    params: {
        accountId: number;
        organizationId: string;
        userId: string;
        datasetId: unknown;
        eventSourceUrl: unknown;
        eventName: unknown;
        source: unknown;
        systemName: unknown;
        appointmentStatus: unknown;
        actionSource: unknown;
        defaultChannel: unknown;
        clientUserAgent: unknown;
        whatsappBusinessAccountId: unknown;
        pageId: unknown;
        messagingDatasetId: unknown;
        instagramAccountId: unknown;
        enabled: unknown;
    },
) => {
    const existingConfig = await readMetaCapiConfig(supabase, params.organizationId);
    // El token y la version ya NO se piden aqui: son la credencial compartida de Meta, que se
    // guarda una sola vez en su tarjeta (decision del dueno, 2026-12-14).
    const credential = await readSharedMetaCredential(supabase, params.organizationId);
    const accessToken = credential.accessToken || normalizeAccessToken(existingConfig?.access_token);
    const datasetId = cleanText(params.datasetId || existingConfig?.dataset_id);
    const rawEventSourceUrl = cleanText(params.eventSourceUrl || existingConfig?.event_source_url);
    const eventSourceUrl = normalizeMetaEventSourceUrl(rawEventSourceUrl);
    const eventName = cleanText(params.eventName || existingConfig?.event_name || "Schedule");
    const source = cleanText(params.source || existingConfig?.source || "chatwoot");
    const systemName = cleanText(params.systemName || existingConfig?.system_name || "Simplia Leads");
    const appointmentStatus = cleanText(params.appointmentStatus || existingConfig?.appointment_status || "scheduled");
    const actionSource = cleanText(params.actionSource || existingConfig?.action_source || "website");
    const defaultChannel = normalizeChannel(params.defaultChannel || existingConfig?.default_channel || "whatsapp", "whatsapp");
    const clientUserAgent = cleanText(params.clientUserAgent || existingConfig?.client_user_agent || "Mozilla/5.0");
    const graphVersion = credential.graphVersion || normalizeVersion(existingConfig?.graph_version);
    if (!datasetId) throw new Error("Ingresa el ID del conjunto de datos de Meta.");
    if (!accessToken) {
        throw new Error("Primero guarda tu token de acceso en «Tu conexión con Meta», arriba.");
    }
    if (accessToken.length < 20) throw new Error("El token de acceso de Meta parece incompleto.");
    if (!rawEventSourceUrl) throw new Error("Ingresa el sitio web del negocio.");
    if (!eventSourceUrl) throw new Error("Ingresa un sitio web válido, por ejemplo www.tunegocio.com.");
    if (!systemName) throw new Error("Ingresa el system_name.");
    // Identificadores de mensajeria: solo con el dataset creado sobre la cuenta de WhatsApp
    // Business (POST /{waba-id}/dataset) Meta puede atribuir la conversion al anuncio de clic a
    // WhatsApp. Sin el, los eventos de WhatsApp salen como `chat` al dataset web.
    const whatsappBusinessAccountId = cleanText(
        params.whatsappBusinessAccountId ?? existingConfig?.whatsapp_business_account_id,
    );
    const pageId = cleanText(params.pageId ?? existingConfig?.page_id);

    // Encendido solo se guarda si Meta confirma que el token sirve para lo configurado: el
    // conjunto principal siempre y, si hay cuenta de WhatsApp, verla con sus permisos y los de
    // la cuenta publicitaria. Va antes de crear conjuntos o escribir nada, asi un token que no
    // alcanza no deja nada a medias. Apagar nunca se bloquea.
    const enabled = params.enabled === undefined ? true : params.enabled !== false;
    let tokenCheckNotice = "";
    if (enabled) {
        const evaluation = evaluateMetaToken({
            facts: await readMetaTokenFacts({ graphVersion, accessToken, datasetId, wabaId: whatsappBusinessAccountId }),
            datasetId,
            wabaId: whatsappBusinessAccountId,
        });
        if (!evaluation.ok) throw new MetaTokenCheckError(evaluation);
        tokenCheckNotice = describeTokenPassed(evaluation);
    }

    // El conjunto de datos de mensajeria no se puede crear desde Events Manager: cuelga de la
    // cuenta de WhatsApp Business. Por eso el panel pide solo el id de la cuenta y aqui se
    // resuelve el dataset. Si la cuenta cambia, el dataset anterior ya no sirve (pertenece a
    // otra cuenta) y se vuelve a resolver; si se borra el id, se borra el dataset con el.
    const previousWabaId = cleanText(existingConfig?.whatsapp_business_account_id);
    let messagingDatasetId = cleanText(params.messagingDatasetId)
        || (whatsappBusinessAccountId && whatsappBusinessAccountId === previousWabaId
            ? cleanText(existingConfig?.messaging_dataset_id)
            : "");
    let messagingDatasetNotice = "";

    if (whatsappBusinessAccountId && !messagingDatasetId) {
        const resolved = await ensureChannelDataset({
            graphVersion,
            accessToken,
            channel: "whatsapp",
            assetId: whatsappBusinessAccountId,
        });
        if (resolved.datasetId) {
            messagingDatasetId = resolved.datasetId;
            messagingDatasetNotice = resolved.created
                ? "Conjunto de WhatsApp creado. Las conversaciones que lleguen desde un anuncio "
                    + "podrán enviar su identificador de clic a Meta."
                : "Conjunto de WhatsApp existente vinculado. Para atribuir un anuncio, "
                    + "la conversación debe conservar el identificador del clic.";
        } else {
            // No se bloquea el guardado: el negocio queda como estaba, enviando como `chat`.
            messagingDatasetNotice = resolved.error;
        }
    }

    // Messenger e Instagram funcionan igual, pero cada uno cuelga de su propio activo: la
    // pagina de Facebook y la cuenta de Instagram. Se descubren con el mismo token para no
    // pedirle al cliente dos identificadores mas, y sus datasets se crean solos.
    const assets = await discoverMessagingAssets({ graphVersion, accessToken, knownPageId: pageId });
    const resolvedPageId = pageId || assets.pageId;
    const instagramAccountId = cleanText(params.instagramAccountId ?? existingConfig?.instagram_account_id)
        || assets.instagramAccountId;

    const channelNotices: string[] = [];
    const resolveChannelDataset = async (
        channel: "messenger" | "instagram",
        assetId: string,
        previousAssetId: string,
        previousDatasetId: string,
    ) => {
        if (!assetId) return "";
        if (previousDatasetId && assetId === previousAssetId) return previousDatasetId;
        const resolved = await ensureChannelDataset({ graphVersion, accessToken, channel, assetId });
        if (resolved.datasetId) return resolved.datasetId;
        if (resolved.error) channelNotices.push(resolved.error);
        return "";
    };

    const messengerDatasetId = await resolveChannelDataset(
        "messenger",
        resolvedPageId,
        cleanText(existingConfig?.page_id),
        cleanText(existingConfig?.messenger_dataset_id),
    );
    const instagramDatasetId = await resolveChannelDataset(
        "instagram",
        instagramAccountId,
        cleanText(existingConfig?.instagram_account_id),
        cleanText(existingConfig?.instagram_dataset_id),
    );

    // Crear un dataset no basta: si no esta asignado a la cuenta publicitaria del cliente, los
    // eventos llegan pero no sirven para optimizar campanas ni salen en las columnas de Ads
    // Manager. La cuenta ya esta guardada para Meta Ads Insights, asi que se reusa.
    const adAccountId = await readAdAccountId(supabase, params.organizationId);
    const datasetAssignment: UnknownRecord = asObject(existingConfig?.dataset_assignment);
    for (const dataset of [datasetId, messagingDatasetId, messengerDatasetId, instagramDatasetId]) {
        if (!dataset || !adAccountId) continue;
        const previous = asObject(datasetAssignment[dataset]);
        if (previous.assigned && previous.ad_account_id === adAccountId) continue;
        const result = await assignDatasetToAdAccount({
            graphVersion,
            accessToken,
            datasetId: dataset,
            adAccountId,
        });
        datasetAssignment[dataset] = {
            assigned: result.assigned,
            ad_account_id: adAccountId,
            at: new Date().toISOString(),
            error: result.error,
        };
        if (result.error) channelNotices.push(result.error);
    }

    if (channelNotices.length) {
        messagingDatasetNotice = [messagingDatasetNotice, ...channelNotices].filter(Boolean).join(" ");
    }

    const now = new Date().toISOString();
    const row = {
        organization_id: params.organizationId,
        account_id: params.accountId,
        graph_version: graphVersion,
        dataset_id: datasetId,
        access_token: accessToken,
        token_last_four: tokenLastFour(accessToken),
        event_source_url: eventSourceUrl,
        event_name: eventName,
        source,
        system_name: systemName,
        appointment_status: appointmentStatus,
        action_source: actionSource,
        default_channel: defaultChannel,
        client_user_agent: clientUserAgent,
        // `test_event_code` ya no se guarda desde la configuracion: el codigo de Probar eventos es
        // distinto en cada conjunto y vive solo dentro del panel de prueba. La columna se conserva
        // para no romper filas viejas ni el barrido.
        test_event_code: cleanText(existingConfig?.test_event_code),
        whatsapp_business_account_id: whatsappBusinessAccountId,
        page_id: resolvedPageId,
        messaging_dataset_id: messagingDatasetId,
        messenger_dataset_id: messengerDatasetId,
        instagram_account_id: instagramAccountId,
        instagram_dataset_id: instagramDatasetId,
        dataset_assignment: datasetAssignment,
        enabled,
        configured_by: params.userId,
        configured_at: now,
        updated_at: now,
    };

    const { error } = await supabase
        .schema("cw")
        .from("meta_capi_configs")
        .upsert(row, { onConflict: "organization_id" });

    if (error) throw error;

    // Doble escritura durante la transición al Vault (Release 1, SL-PMO-009
    // C07): la columna en texto plano sigue siendo la fuente de verdad hasta
    // Release 2, pero cada guardado ya deja el token también en el Vault.
    await setMetaAccessToken(supabase, params.organizationId, "meta_capi_access_token", accessToken)
        .catch((vaultError) => console.error("No se pudo espejar el token de Meta CAPI al Vault:", vaultError));

    return { ...toPublicConfig(row), messagingDatasetNotice, tokenCheckNotice };
};

const extractLead = (body: UnknownRecord) => {
    const lead = asObject(body.lead);
    return {
        email: cleanText(body.email || lead.email),
        phone: cleanText(body.phone || lead.phone),
        fullName: cleanText(body.fullName || body.full_name || lead.fullName || lead.full_name || lead.name),
        conversationId: cleanText(body.conversationId || body.conversation_id || lead.conversationId || lead.conversation_id || lead.id),
        meetingId: cleanText(body.meetingId || body.meeting_id || lead.meetingId || lead.meeting_id || lead.id),
        clientUserAgent: cleanText(body.clientUserAgent || body.client_user_agent || lead.clientUserAgent || lead.client_user_agent),
    };
};

const CONVERSATION_COLUMNS = [
    "chatwoot_conversation_id",
    "external_lead_id",
    "nombre_completo",
    "celular",
    "correo",
    "ciudad",
    "canal",
    "channel_type",
    "contact_source_id",
    "monto_operacion",
    "fecha_monto_operacion",
    "fecha_visita",
    "hora_visita",
].join(",");

const asConversationId = (value: unknown) => {
    const numeric = Number(cleanText(value));
    return Number.isFinite(numeric) ? numeric : null;
};

// El navegador manda muy pocos datos del lead. Leer la conversacion del negocio aqui es lo
// que permite enviar monto, ciudad, fecha real e identidad. Siempre filtrado por
// organization_id: dos Chatwoot self-hosted pueden repetir el mismo chatwoot_conversation_id.
const readConversationContext = async (
    supabase: SupabaseClient,
    organizationId: string,
    conversationId: unknown,
) => {
    const numericId = asConversationId(conversationId);
    if (numericId === null || !cleanText(organizationId)) return {} as UnknownRecord;

    const { data, error } = await supabase
        .schema("cw")
        .from("conversations_current_v2")
        .select(CONVERSATION_COLUMNS)
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", numericId)
        .maybeSingle();

    if (error) {
        console.error("No se pudo leer la conversacion para Meta CAPI:", error);
        return {} as UnknownRecord;
    }

    return asObject(data);
};

// Chatwoot guarda el identificador del clic del anuncio (`ctwa_clid`) en el primer mensaje
// entrante de la conversacion. Es la senal de match mas fuerte cuando el lead llego de un
// anuncio de Click-to-WhatsApp.
const readAdReferral = async (
    supabase: SupabaseClient,
    organizationId: string,
    conversationId: unknown,
) => {
    const numericId = asConversationId(conversationId);
    if (numericId === null || !cleanText(organizationId)) return {} as UnknownRecord;

    const { data, error } = await supabase
        .schema("cw")
        .from("messages_v2")
        .select("content_attributes")
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", numericId)
        .not("content_attributes->referral->>ctwa_clid", "is", null)
        .order("created_at_chatwoot", { ascending: true })
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error("No se pudo leer el referral del anuncio para Meta CAPI:", error);
        return {} as UnknownRecord;
    }

    return asObject(asObject(asObject(data).content_attributes).referral);
};

// El clic de anuncio mas reciente de las conversaciones del negocio. Lo usa la prueba
// "WhatsApp con anuncio" cuando el negocio no pega uno: Meta rechaza los ctwa_clid
// inventados, asi que la prueba necesita uno real de esa cuenta de WhatsApp.
const readLatestAdClick = async (supabase: SupabaseClient, organizationId: string) => {
    if (!cleanText(organizationId)) return null;
    const { data, error } = await supabase
        .schema("cw")
        .from("messages_v2")
        .select("chatwoot_conversation_id,created_at_chatwoot,content_attributes")
        .eq("organization_id", organizationId)
        .not("content_attributes->referral->>ctwa_clid", "is", null)
        .order("created_at_chatwoot", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) {
        console.error("No se pudo buscar el ultimo clic de anuncio:", error);
        return null;
    }
    if (!data) return null;
    const row = asObject(data);
    return {
        ctwaClid: cleanText(asObject(asObject(row.content_attributes).referral).ctwa_clid),
        conversationId: cleanText(row.chatwoot_conversation_id),
        date: cleanText(row.created_at_chatwoot),
    };
};

// ---------------------------------------------------------------------------------------------
// Selector de clics de anuncio (`list_ad_clicks`). El clic NO se guarda aparte: su momento es el
// del PRIMER mensaje de la conversacion con referral `ctwa_clid` (cuando la persona entro). Se
// recorren los mensajes con ese dato (indice parcial `messages_v2_ad_click_idx`) y se colapsa a
// una fila por conversacion. Nunca se registra en logs un ctwa_clid ni un telefono.
// ---------------------------------------------------------------------------------------------
const AD_CLICK_SCAN_PAGE = 1000;
const AD_CLICK_SCAN_MAX_PAGES = 15;
const AD_CLICK_JOIN_CHUNK = 250;
const AD_CLICK_JOIN_MAX = 3000;

const chunkList = <T>(items: T[], size: number) => {
    const chunks: T[][] = [];
    for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
    return chunks;
};

const readAdClickReferrals = async (supabase: SupabaseClient, organizationId: string) => {
    const rows: AdClickReferralRow[] = [];
    let truncated = false;
    for (let page = 0; page < AD_CLICK_SCAN_MAX_PAGES; page += 1) {
        const { data, error } = await supabase
            .schema("cw")
            .from("messages_v2")
            .select("chatwoot_conversation_id,created_at_chatwoot,ctwa_clid:content_attributes->referral->>ctwa_clid")
            .eq("organization_id", organizationId)
            .not("content_attributes->referral->>ctwa_clid", "is", null)
            .order("created_at_chatwoot", { ascending: false })
            .order("chatwoot_message_id", { ascending: false })
            .range(page * AD_CLICK_SCAN_PAGE, (page + 1) * AD_CLICK_SCAN_PAGE - 1);
        if (error) throw error;
        const batch = (data ?? []) as unknown as UnknownRecord[];
        for (const row of batch) {
            rows.push({
                conversationId: cleanText(row.chatwoot_conversation_id),
                ctwaClid: cleanText(row.ctwa_clid),
                clickedAt: cleanText(row.created_at_chatwoot),
            });
        }
        if (batch.length < AD_CLICK_SCAN_PAGE) return { rows, truncated };
        if (page === AD_CLICK_SCAN_MAX_PAGES - 1) truncated = true;
    }
    return { rows, truncated };
};

// Nombre, telefono y canal de cada conversacion: del contacto de Chatwoot primero (es lo que
// muestra la app) y, si no, de los datos que el asistente capturo.
const readAdClickConversations = async (supabase: SupabaseClient, organizationId: string, conversationIds: string[]) => {
    const byConversation = new Map<string, { name: string; phone: string; isWhatsapp: boolean }>();
    const conversations: UnknownRecord[] = [];
    for (const chunk of chunkList(conversationIds.map(Number).filter(Number.isFinite), AD_CLICK_JOIN_CHUNK)) {
        const { data, error } = await supabase
            .schema("cw")
            .from("conversations_current_v2")
            .select("chatwoot_conversation_id,chatwoot_contact_id,nombre_completo,celular,channel_type,canal")
            .eq("organization_id", organizationId)
            .in("chatwoot_conversation_id", chunk);
        if (error) throw error;
        conversations.push(...((data ?? []) as unknown as UnknownRecord[]));
    }

    const contactIds = [...new Set(conversations.map((row) => Number(row.chatwoot_contact_id)).filter((id) => Number.isFinite(id) && id > 0))];
    const contacts = new Map<number, UnknownRecord>();
    for (const chunk of chunkList(contactIds, AD_CLICK_JOIN_CHUNK)) {
        const { data, error } = await supabase
            .schema("cw")
            .from("contacts_current_v2")
            .select("chatwoot_contact_id,name,phone_number")
            .eq("organization_id", organizationId)
            .in("chatwoot_contact_id", chunk);
        if (error) throw error;
        for (const contact of (data ?? []) as unknown as UnknownRecord[]) contacts.set(Number(contact.chatwoot_contact_id), contact);
    }

    for (const row of conversations) {
        const contact = contacts.get(Number(row.chatwoot_contact_id)) ?? {};
        const channel = `${cleanText(row.channel_type)} ${cleanText(row.canal)}`.trim();
        byConversation.set(cleanText(row.chatwoot_conversation_id), {
            name: cleanText(contact.name) || cleanText(row.nombre_completo),
            phone: cleanText(contact.phone_number) || cleanText(row.celular),
            // Solo se descarta lo que se SABE que no es WhatsApp: un canal sin dato no oculta un clic real.
            isWhatsapp: !channel || /whatsapp/i.test(channel),
        });
    }
    return byConversation;
};

// Donde vive cada lead en Conversaciones: las mismas funciones que pintan «Leads por atender» e
// «Historial de leads», para que el enlace caiga en la pestana que de verdad lo muestra.
const readLeadViewSets = async (supabase: SupabaseClient, organizationId: string) => {
    const attendIds = new Set<string>();
    const historyIds = new Set<string>();
    const [attend, history] = await Promise.all([
        supabase.rpc("leads_to_attend", { p_organization_id: organizationId, p_days: 30, p_limit: 5000 }),
        supabase.rpc("lead_history", { p_organization_id: organizationId, p_limit: 20000 }),
    ]);
    if (attend.error) console.error("No se pudo leer Leads por atender para el selector de clics:", attend.error.message);
    if (history.error) console.error("No se pudo leer el Historial de leads para el selector de clics:", history.error.message);
    for (const row of attend.data ?? []) attendIds.add(cleanText(row.conversation_id));
    for (const row of history.data ?? []) historyIds.add(cleanText(row.conversation_id));
    return { attendIds, historyIds };
};

const listAdClicks = async (supabase: SupabaseClient, organizationId: string, body: UnknownRecord) => {
    const query = parseAdClickListQuery(body);
    const nowMs = Date.now();
    const { rows, truncated } = await readAdClickReferrals(supabase, organizationId);
    const inWindow = filterByClickWindow(collapseToFirstClicks(rows), query, nowMs);

    // Los datos de cada conversacion se leen una vez (acotado) y de ahi salen busqueda, canal y pagina.
    const candidates = inWindow.slice(0, AD_CLICK_JOIN_MAX);
    const details = await readAdClickConversations(supabase, organizationId, candidates.map((row) => row.conversationId));
    const matches = candidates.filter((row) => {
        const detail = details.get(row.conversationId);
        return Boolean(detail?.isWhatsapp) && matchesAdClickSearch(query.search, detail?.name ?? "", detail?.phone ?? "");
    });

    const page = matches.slice(query.offset, query.offset + Math.min(query.limit, AD_CLICK_PAGE_SIZE));
    const { attendIds, historyIds } = page.length
        ? await readLeadViewSets(supabase, organizationId)
        : { attendIds: new Set<string>(), historyIds: new Set<string>() };

    return {
        total: matches.length,
        truncated: truncated || inWindow.length > AD_CLICK_JOIN_MAX,
        items: page.map((row) => {
            const detail = details.get(row.conversationId);
            return {
                conversationId: row.conversationId,
                name: detail?.name ?? "",
                phone: detail?.phone ?? "",
                ctwaClid: row.ctwaClid,
                clickedAt: row.clickedAt,
                daysAgo: daysSinceClick(row.clickedAt, nowMs),
                view: resolveAdClickLeadView(row.conversationId, attendIds, historyIds),
            };
        }),
    };
};

const buildCapiPayload = async (
    supabase: SupabaseClient,
    organizationId: string,
    config: UnknownRecord,
    body: UnknownRecord,
    eventKind: MetaEventKind,
) => {
    const publicConfig = toPublicConfig(config);
    const lead = extractLead(body);
    const conversation = await readConversationContext(supabase, organizationId, lead.conversationId);
    // Una prueba no lee la base: solo lleva clic de anuncio si la prueba "WhatsApp con
    // anuncio" ya resolvio uno (pegado por el negocio o el ultimo real de sus conversaciones).
    const referral = eventKind === "test"
        ? (cleanText(body.ctwaClid) ? { ctwa_clid: cleanText(body.ctwaClid) } : {}) as UnknownRecord
        : await readAdReferral(supabase, organizationId, lead.conversationId);

    return await buildSharedCapiPayload({
        kind: eventKind,
        config: publicConfig,
        lead: {
            conversationId: lead.conversationId,
            meetingId: lead.meetingId,
            identityKey: conversation.external_lead_id,
            fullName: lead.fullName || conversation.nombre_completo,
            email: lead.email || conversation.correo,
            phone: lead.phone || conversation.celular,
            city: conversation.ciudad,
            channel: normalizeChannel(
                body.channel || body.canal || body.sourceChannel || conversation.canal || conversation.channel_type,
                publicConfig.defaultChannel,
            ),
            // PSID / IGSID de la persona en Messenger o Instagram. Hoy esos canales estan fuera
            // de alcance y salen como chat, pero el dato ya viaja para cuando entren.
            channelUserId: body.channelUserId ?? body.channel_user_id ?? conversation.contact_source_id,
        },
        sale: {
            amountRaw: body.amountRaw ?? body.monto_operacion ?? conversation.monto_operacion,
            amountNumber: body.value ?? body.amount,
            date: body.saleDate
                ?? body.fecha_monto_operacion
                ?? conversation.fecha_monto_operacion
                ?? body.appointmentDate,
            // "Registrar Venta Manual" manda donde se cerro la venta: es el action_source.
            origin: body.saleOrigin ?? body.sale_origin,
        },
        appointment: {
            date: body.appointmentDate ?? body.appointment_date ?? body.fecha_visita ?? conversation.fecha_visita,
            time: body.appointmentTime ?? body.appointment_time ?? body.hora_visita ?? conversation.hora_visita,
        },
        attribution: {
            ctwaClid: referral.ctwa_clid,
            adSourceId: referral.source_id,
            adSourceUrl: referral.source_url,
            adHeadline: referral.headline,
            clientUserAgent: lead.clientUserAgent,
            fbp: body.fbp,
            fbc: body.fbc,
        },
        occurredAt: body.occurredAt ?? body.occurred_at,
        explicitEventName: body.eventName ?? body.event_name,
        // El test_event_code existe SOLO para el boton "Probar test": un evento real nunca lo
        // lleva, este o no guardado en la config (el modulo compartido lo garantiza).
        testEventCode: body.testEventCode ?? body.test_event_code,
    });
};

const logCapiEvent = async (
    supabase: SupabaseClient,
    row: {
        accountId: number;
        organizationId: string;
        eventKind: string;
        conversationId?: string;
        meetingId?: string;
        eventName?: string;
        eventId?: string;
        status: "success" | "error" | "skipped";
        testMode?: boolean;
        requestPayload?: unknown;
        responsePayload?: unknown;
        errorMessage?: string;
    },
) => {
    const { error } = await supabase
        .schema("cw")
        .from("meta_capi_events")
        .insert({
            account_id: row.accountId,
            organization_id: row.organizationId,
            event_kind: row.eventKind,
            conversation_id: row.conversationId || null,
            meeting_id: row.meetingId || null,
            event_name: row.eventName || null,
            event_id: row.eventId || null,
            status: row.status,
            test_mode: Boolean(row.testMode),
            request_payload: toJson(row.requestPayload || {}),
            response_payload: toJson(row.responsePayload || {}),
            error_message: row.errorMessage || null,
            sent_at: row.status === "skipped" ? null : new Date().toISOString(),
        });

    if (error) console.error("Could not log Meta CAPI event:", error);
};

const handleSendEvent = async (
    supabase: SupabaseClient,
    accountId: number,
    organizationId: string,
    body: UnknownRecord,
    eventKind: MetaEventKind,
) => {
    const config = await readMetaCapiConfig(supabase, organizationId);
    if (!config || config.enabled === false || !cleanText(config.dataset_id) || !normalizeAccessToken(config.access_token)) {
        await logCapiEvent(supabase, {
            accountId,
            organizationId,
            eventKind,
            conversationId: cleanText(asObject(body.lead).id || body.conversationId || body.conversation_id),
            status: "skipped",
            errorMessage: config?.enabled === false ? "Meta CAPI esta desactivado." : "Meta CAPI no esta configurado.",
        });
        const reason = config?.enabled === false ? "Meta CAPI esta desactivado." : "Meta CAPI no esta configurado.";
        return jsonResponse({
            ok: true,
            sent: false,
            skipped: true,
            reason,
            config: toPublicConfig(config),
        });
    }

    const built = await buildCapiPayload(supabase, organizationId, config, body, eventKind);
    if (!built.shouldSend || !built.payload) {
        await logCapiEvent(supabase, {
            accountId,
            organizationId,
            eventKind,
            conversationId: built.conversationId,
            meetingId: built.meetingId,
            status: "skipped",
            testMode: built.testMode,
            errorMessage: built.reason,
        });
        return jsonResponse({
            ok: true,
            sent: false,
            skipped: true,
            reason: built.reason,
            testMode: built.testMode,
        });
    }

    // Lo que se le muestra al negocio en la prueba: el payload exacto y a que conjunto va.
    const testDetails = eventKind === "test"
        ? {
            payload: built.payload,
            datasetId: cleanText(built.datasetId) || cleanText(config.dataset_id),
            adClick: body.adClick ?? null,
        }
        : {};

    try {
        const resolvedToken = await getMetaAccessToken(supabase, organizationId, "meta_capi_access_token", config.access_token);
        // El ID de built solo existe cuando WhatsApp usa su conjunto de mensajería.
        // Para web/chat, el transporte conserva el dataset principal de la config.
        const responsePayload = await sendPayloadToMeta({ ...config, access_token: resolvedToken }, built.payload, built.datasetId);
        await logCapiEvent(supabase, {
            accountId,
            organizationId,
            eventKind,
            conversationId: built.conversationId,
            meetingId: built.meetingId,
            eventName: cleanText(built.payload.data?.[0]?.event_name),
            eventId: built.eventId,
            status: "success",
            testMode: built.testMode,
            requestPayload: built.payload,
            responsePayload,
        });

        // El lugar del cierre de una venta manual queda guardado en la conversacion, para que un
        // reintento del barrido lo mande igual en vez de degradarlo a system_generated.
        const saleOrigin = normalizeSaleOrigin(body.saleOrigin ?? body.sale_origin);
        const numericConversation = asConversationId(built.conversationId);
        if (eventKind === "sale" && saleOrigin && numericConversation !== null) {
            const { error: originError } = await supabase
                .schema("cw")
                .from("conversations_current_v2")
                .update({ sale_origin: saleOrigin } as never)
                .eq("organization_id", organizationId)
                .eq("chatwoot_conversation_id", numericConversation);
            if (originError) console.error("No se pudo guardar el lugar del cierre:", originError);
        }

        return jsonResponse({
            ok: true,
            sent: true,
            skipped: false,
            testMode: built.testMode,
            eventId: built.eventId,
            response: responsePayload,
            ...testDetails,
        });
    } catch (error) {
        const message = errorMessage(error);
        // Lo que contesto Meta es el unico diagnostico fiable, asi que se GUARDA en la fila y se
        // devuelve al navegador. Antes se perdia: `response_payload` quedaba en `{}` y el unico
        // rastro era nuestro texto traducido, que para los subcodigos de mensajeria no alcanza.
        const detail = metaCapiErrorDetail(error);
        await logCapiEvent(supabase, {
            accountId,
            organizationId,
            eventKind,
            conversationId: built.conversationId,
            meetingId: built.meetingId,
            eventName: cleanText(built.payload.data?.[0]?.event_name),
            eventId: built.eventId,
            status: "error",
            testMode: built.testMode,
            requestPayload: built.payload,
            responsePayload: detail?.body || {},
            errorMessage: message,
        });

        return jsonResponse({
            ok: false,
            sent: false,
            skipped: false,
            testMode: built.testMode,
            eventId: built.eventId,
            error: message,
            metaError: detail
                ? {
                    title: detail.metaTitle,
                    message: detail.metaMessage,
                    raw: detail.rawMessage,
                    code: detail.code,
                    subcode: detail.subcode,
                    fbtraceId: detail.fbtraceId,
                    status: detail.status,
                    body: detail.body,
                }
                : null,
            ...testDetails,
        }, { status: 502 });
    }
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({}));
        const authProfile = await resolveRequestOrganization(supabase, req);
        if (!authProfile?.role) return jsonResponse({ ok: false, error: "No autenticado." }, { status: 401 });

        const action = cleanText(body.action || "send_event") || "send_event";
        // El negocio sale de la SESIÓN, nunca del accountId del cliente: dos
        // Chatwoot self-hosted pueden compartir la cuenta 1 (incidente
        // 2026-09-24). El accountId que aún manda el frontend solo se usa para
        // detectar un desfase y rechazarlo.
        const organizationId = authProfile.organizationId;
        const accountId = authProfile.chatwootAccountId ?? 0;
        if (!organizationId || accountId <= 0) {
            return jsonResponse({ ok: false, error: "No se pudo resolver el negocio o su cuenta de Chatwoot." }, { status: 400 });
        }
        if (!accountIdMatchesOrganization(body.accountId ?? body.account_id, authProfile)) {
            return jsonResponse({ ok: false, error: "La cuenta de Chatwoot no corresponde a tu negocio." }, { status: 409 });
        }
        if (!await hasOperationalOrganizationAccess(supabase, authProfile)) {
            return jsonResponse({ ok: false, error: "El acceso operativo de esta organización está bloqueado." }, { status: 403 });
        }

        // Gate de plan REAL (SL-PMO-011 §4): el candado de /integraciones solo
        // evita que se intente. Bloquea escribir configuración y probar, nunca:
        //  - get_config, porque la UI bloqueada necesita pintar su estado,
        //  - revoke_token, porque retirar una credencial jamás debe impedirse,
        //  - send_event, cuyo corte en prueba es responsabilidad del
        //    TRIAL_PERSIST_GATE de n8n y del frontend; duplicarlo aquí rompería
        //    a un negocio que pasa de prueba a pagado a mitad de conversación.
        if (
            action === "save_config" || action === "test_event" || action === "save_credential"
            || action === "assign_dataset_to_ad_account"
        ) {
            // Simplia entrando como administrador no tiene las restricciones de la prueba (2026-10-27).
            if (!authProfile.isPlatformAdmin && await isTrialOrganization(supabase, organizationId)) {
                return jsonResponse(
                    { ok: false, error: "Meta CAPI se habilita en el plan completo." },
                    { status: 403 },
                );
            }
        }

        if (action === "get_config") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para configurar Meta CAPI." }, { status: 403 });
            }

            const config = await readMetaCapiConfig(supabase, organizationId);
            const credential = await readSharedMetaCredential(supabase, organizationId);
            return jsonResponse({
                ok: true,
                config: toPublicConfig(config),
                credential: {
                    tokenLast4: credential.tokenLast4,
                    graphVersion: credential.graphVersion,
                    connected: Boolean(credential.accessToken),
                },
            });
        }

        // Selector de la prueba «WhatsApp con anuncio»: los clics (ctwa_clid) de las conversaciones del
        // negocio, del mas reciente al mas antiguo. Solo lectura: no pasa por el candado de prueba.
        if (action === "list_ad_clicks") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para consultar los clics de anuncio." }, { status: 403 });
            }
            return jsonResponse({ ok: true, ...(await listAdClicks(supabase, organizationId, body)) });
        }

        // La credencial de Meta es UNA sola para las dos integraciones. Se comprueba con Meta antes
        // de guardarla, y si no sirve se conserva la anterior: nunca se deja al negocio con una
        // integracion muda por un token mal pegado.
        if (action === "save_credential" || action === "verify_credential") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para configurar Meta." }, { status: 403 });
            }

            const stored = await readSharedMetaCredential(supabase, organizationId);
            const incoming = normalizeAccessToken(body.accessToken ?? body.access_token ?? body.token);
            const accessToken = incoming || stored.accessToken;
            if (!accessToken) {
                return jsonResponse({ ok: false, error: "Ingresa el token de acceso de Meta." }, { status: 400 });
            }

            const requestedVersion = cleanText(body.graphVersion ?? body.graph_version);
            const versionProblem = describeMetaGraphVersionProblem(requestedVersion);
            if (versionProblem) {
                return jsonResponse({ ok: false, error: versionProblem }, { status: 400 });
            }
            const graphVersion = requestedVersion
                ? normalizeVersion(requestedVersion)
                : (stored.graphVersion || DEFAULT_META_GRAPH_VERSION);

            // Se comprueba contra lo que el negocio YA tiene configurado: su conjunto de datos y,
            // si la puso, su cuenta de WhatsApp. Sin conjunto todavia, solo se valida el token.
            const existing = await readMetaCapiConfig(supabase, organizationId);
            const facts = await readMetaTokenFacts({
                graphVersion,
                accessToken,
                datasetId: cleanText(existing?.dataset_id),
                wabaId: cleanText(existing?.whatsapp_business_account_id),
            });
            const evaluation = cleanText(existing?.dataset_id)
                ? evaluateMetaToken({
                    facts,
                    datasetId: cleanText(existing?.dataset_id),
                    wabaId: cleanText(existing?.whatsapp_business_account_id),
                })
                : {
                    ok: facts.tokenValid === true,
                    problems: facts.tokenValid === true ? [] : [{
                        code: facts.tokenValid === null ? "check_failed" as const : "token_invalid" as const,
                        problem: facts.tokenValid === null
                            ? `No se pudo comprobar el token con Meta${facts.tokenError ? ` (${facts.tokenError})` : ""}.`
                            : `Meta dice que el token no es válido${facts.tokenError ? `: ${facts.tokenError}` : ""}.`,
                        fix: facts.tokenValid === null
                            ? "Vuelve a intentarlo en unos minutos."
                            : "Copia el token completo otra vez o genera uno nuevo.",
                    }],
                    passed: facts.tokenValid === true ? ["el token es válido"] : [],
                    notices: [],
                };

            const credentialState = {
                tokenLast4: accessToken.slice(-4),
                graphVersion,
                connected: true,
                scopes: facts.scopes,
                expiresAt: facts.expiresAt,
                problems: evaluation.problems,
                notices: evaluation.notices || [],
                passed: evaluation.passed,
                checkedAt: new Date().toISOString(),
            };

            if (action === "verify_credential") {
                return jsonResponse({ ok: evaluation.ok, credential: credentialState });
            }

            if (!evaluation.ok) {
                // No se guarda nada: el token anterior, si habia, sigue vivo.
                return jsonResponse({
                    ok: false,
                    error: describeTokenProblems(evaluation),
                    tokenProblems: evaluation.problems,
                    credential: credentialState,
                }, { status: 400 });
            }

            await saveSharedMetaCredential(supabase, {
                organizationId,
                accountId,
                userId: authProfile.userId,
                accessToken,
                graphVersion,
            });
            return jsonResponse({ ok: true, credential: credentialState });
        }

        // Crear un conjunto de datos no basta: sin asignarlo a la cuenta publicitaria los eventos
        // llegan pero no sirven para optimizar campanas. Y una asignacion se puede deshacer desde
        // Meta sin avisarnos, asi que aqui se le pregunta a Meta en vez de creerle al cache.
        if (action === "verify_dataset_assignment") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para configurar Meta." }, { status: 403 });
            }
            const config = await readMetaCapiConfig(supabase, organizationId);
            const credential = await readSharedMetaCredential(supabase, organizationId);
            const adAccountId = await readAdAccountId(supabase, organizationId);
            if (!credential.accessToken) {
                return jsonResponse({ ok: false, error: "Primero guarda tu token de acceso en «Tu conexión con Meta»." }, { status: 400 });
            }
            if (!adAccountId) {
                return jsonResponse({
                    ok: false,
                    error: "Primero guarda tu ID de cuenta publicitaria en Meta Ads Insights: es la cuenta a la que "
                        + "se asignan los conjuntos de datos.",
                }, { status: 400 });
            }

            const targets: Array<{ key: string; datasetId: string }> = [
                { key: "principal", datasetId: cleanText(config?.dataset_id) },
                { key: "whatsapp", datasetId: cleanText(config?.messaging_dataset_id) },
            ].filter((entry) => Boolean(entry.datasetId));
            // Dos lecturas independientes a Meta: ¿esta asignado? (`shared_accounts`) y la lista de
            // todos los conjuntos que la cuenta publicitaria ya tiene (`adspixels`). La lista es lo
            // que se le ensena al negocio, para que vea que hay dentro de su cuenta.
            const [checks, listed] = await Promise.all([
                Promise.all(targets.map((entry) => verifyDatasetAssignment({
                    graphVersion: credential.graphVersion,
                    accessToken: credential.accessToken,
                    datasetId: entry.datasetId,
                    adAccountId,
                }))),
                listAdAccountDatasets({
                    graphVersion: credential.graphVersion,
                    accessToken: credential.accessToken,
                    adAccountId,
                }),
            ]);
            return jsonResponse({
                ok: true,
                adAccountId,
                assignments: mergeDatasetAssignments({ targets, checks, listed, adAccountId }),
                datasets: listed.datasets,
                datasetsChecked: listed.checked,
                datasetsError: listed.error,
            });
        }

        // Asocia UN conjunto a la cuenta publicitaria con un clic. Solo acepta las dos llaves que
        // nosotros conocemos (nunca un id escrito por el navegador), y deja el resultado en el cache
        // `dataset_assignment` para que `save_config` no lo repita.
        if (action === "assign_dataset_to_ad_account") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para configurar Meta." }, { status: 403 });
            }
            const key = cleanText(body.key);
            if (key !== "principal" && key !== "whatsapp") {
                return jsonResponse({ ok: false, error: "Conjunto desconocido." }, { status: 400 });
            }
            const config = await readMetaCapiConfig(supabase, organizationId);
            const credential = await readSharedMetaCredential(supabase, organizationId);
            const adAccountId = await readAdAccountId(supabase, organizationId);
            if (!credential.accessToken) {
                return jsonResponse({ ok: false, error: "Primero guarda tu token de acceso en «Tu conexión con Meta»." }, { status: 400 });
            }
            if (!adAccountId) {
                return jsonResponse({ ok: false, error: "Primero guarda tu ID de cuenta publicitaria en Meta Ads Insights." }, { status: 400 });
            }
            const datasetId = key === "principal"
                ? cleanText(config?.dataset_id)
                : cleanText(config?.messaging_dataset_id);
            if (!datasetId) {
                return jsonResponse({ ok: false, error: "Ese conjunto todavía no está configurado." }, { status: 400 });
            }

            const result = await assignDatasetToAdAccount({
                graphVersion: credential.graphVersion,
                accessToken: credential.accessToken,
                datasetId,
                adAccountId,
            });
            const cache: UnknownRecord = asObject(config?.dataset_assignment);
            cache[datasetId] = {
                assigned: result.assigned,
                ad_account_id: adAccountId,
                at: new Date().toISOString(),
                error: result.error,
            };
            await supabase.schema("cw").from("meta_capi_configs")
                .update({ dataset_assignment: cache, updated_at: new Date().toISOString() })
                .eq("organization_id", organizationId);
            return jsonResponse({
                ok: !result.error,
                key,
                datasetId,
                assigned: result.assigned,
                already: result.already,
                error: result.error,
            }, { status: result.error ? 400 : 200 });
        }

        if (action === "revoke_token") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para configurar Meta CAPI." }, { status: 403 });
            }
            // La credencial es una sola para las dos integraciones: revocarla las apaga a las dos.
            // Dejar viva la de Meta Ads seria peor que apagarla, porque el negocio creeria que el
            // token sigue puesto y no entenderia por que Conversions API dejo de avisar.
            await deleteMetaAccessToken(supabase, organizationId, "meta_capi_access_token");
            await deleteMetaAccessToken(supabase, organizationId, "meta_ads_access_token")
                .catch((error) => console.error("No se pudo borrar el token de Meta Ads del Vault:", error));
            const revokedAt = new Date().toISOString();
            const { error } = await supabase.schema("cw").from("meta_capi_configs")
                .update({ access_token: null, token_last_four: "", enabled: false, updated_at: revokedAt })
                .eq("organization_id", organizationId);
            if (error) throw error;
            const { error: adsError } = await supabase.schema("cw").from("meta_ads_configs")
                .update({ access_token: "", token_last_four: "", enabled: false, updated_at: revokedAt } as never)
                .eq("organization_id", organizationId);
            if (adsError) console.error("No se pudo revocar el token de Meta Ads:", adsError);
            return jsonResponse({
                ok: true,
                config: toPublicConfig(await readMetaCapiConfig(supabase, organizationId)),
                credential: { tokenLast4: "", graphVersion: DEFAULT_META_GRAPH_VERSION, connected: false },
            });
        }

        if (action === "save_config") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para configurar Meta CAPI." }, { status: 403 });
            }

            let config: Awaited<ReturnType<typeof saveMetaCapiConfig>>;
            try {
                config = await saveMetaCapiConfig(supabase, {
                    accountId,
                    organizationId,
                    userId: authProfile.userId,
                    datasetId: body.datasetId ?? body.dataset_id,
                    eventSourceUrl: body.eventSourceUrl ?? body.event_source_url,
                    eventName: body.eventName ?? body.event_name,
                    source: body.source,
                    systemName: body.systemName ?? body.system_name,
                    appointmentStatus: body.appointmentStatus ?? body.appointment_status,
                    actionSource: body.actionSource ?? body.action_source,
                    defaultChannel: body.defaultChannel ?? body.default_channel,
                    clientUserAgent: body.clientUserAgent ?? body.client_user_agent,
                    whatsappBusinessAccountId: body.whatsappBusinessAccountId ?? body.whatsapp_business_account_id,
                    pageId: body.pageId ?? body.page_id,
                    messagingDatasetId: body.messagingDatasetId ?? body.messaging_dataset_id,
                    instagramAccountId: body.instagramAccountId ?? body.instagram_account_id,
                    enabled: body.enabled,
                });
            } catch (error) {
                if (error instanceof MetaTokenCheckError) {
                    return jsonResponse({
                        ok: false,
                        error: error.message,
                        tokenProblems: error.evaluation.problems,
                    }, { status: 400 });
                }
                throw error;
            }

            return jsonResponse({ ok: true, config });
        }

        if (action === "test_event") {
            if (!canConfigureMetaCapi(authProfile.role)) {
                return jsonResponse({ ok: false, error: "No tienes permisos para probar Meta CAPI." }, { status: 403 });
            }
            const config = await readMetaCapiConfig(supabase, organizationId);
            // Dos pruebas: "WhatsApp con anuncio" (QualifiedLead al conjunto de WhatsApp, con un
            // clic real) u "Otra red social, sin anuncio" (Schedule + chat al principal).
            const scenario = normalizeTestScenario(body.scenario);
            const manualClick = cleanText(body.ctwaClid ?? body.ctwa_clid);
            const latestClick = scenario === "whatsapp_ad" && !manualClick
                ? await readLatestAdClick(supabase, organizationId)
                : null;
            const resolved = resolveTestScenario({
                scenario,
                channel: body.channel,
                ctwaClid: manualClick,
                messagingDatasetId: config?.messaging_dataset_id,
                latestClick,
            });
            if (!resolved.ok) {
                return jsonResponse({ ok: false, error: resolved.error }, { status: 400 });
            }
            const testBody = {
                ...body,
                channel: resolved.channel,
                ctwaClid: resolved.ctwaClid,
                adClick: resolved.adClick,
            };

            // "Ver parametros": arma el payload exacto y lo devuelve sin mandarlo a Meta ni
            // registrar nada.
            if (body.preview === true) {
                if (!config || !cleanText(config.dataset_id)) {
                    return jsonResponse({ ok: false, error: "Guarda primero la configuración de Meta CAPI." }, { status: 400 });
                }
                const previewCode = cleanText(body.testEventCode || body.test_event_code) || "TU_CODIGO_DE_PRUEBA";
                const built = await buildCapiPayload(supabase, organizationId, config, { ...testBody, testEventCode: previewCode }, "test");
                return jsonResponse({
                    ok: true,
                    preview: true,
                    sent: false,
                    skipped: !built.shouldSend,
                    reason: built.reason,
                    testMode: true,
                    eventId: built.eventId,
                    payload: built.payload,
                    datasetId: cleanText(built.datasetId) || cleanText(config.dataset_id),
                    adClick: resolved.adClick,
                });
            }

            // La prueba con anuncio usa un clic REAL: si el codigo no es el de una sesion activa
            // del conjunto de WhatsApp, Meta la cuenta como una conversion verdadera de ese
            // anuncio. Por eso aqui el codigo es obligatorio y no se toma el guardado en la
            // config, que es el del conjunto principal.
            const typedCode = cleanText(body.testEventCode || body.test_event_code);
            if (scenario === "whatsapp_ad" && !typedCode) {
                return jsonResponse({
                    ok: false,
                    error: "Pega el código de prueba del conjunto de WhatsApp (Events Manager → ese conjunto → "
                        + "Probar eventos). Sin él, Meta contaría esta prueba como una conversión real del anuncio.",
                }, { status: 400 });
            }
            const testEventCode = typedCode || cleanText(config?.test_event_code);
            if (!testEventCode) {
                return jsonResponse({ ok: false, error: "Configura un test_event_code antes de probar CAPI." }, { status: 400 });
            }
            return await handleSendEvent(supabase, accountId, organizationId, { ...testBody, testEventCode }, "test");
        }

        if (!canSendMetaCapi(authProfile.role)) {
            return jsonResponse({ ok: false, error: "No tienes permisos para enviar eventos Meta CAPI." }, { status: 403 });
        }

        const requestedKind = cleanText(body.eventKind || body.event_kind);
        const eventKind = requestedKind === "sale" ? "sale" : "appointment";
        return await handleSendEvent(supabase, accountId, organizationId, body, eventKind);
    } catch (error) {
        return jsonResponse({
            ok: false,
            error: errorMessage(error),
        }, { status: 500 });
    }
});
