/* eslint-disable @typescript-eslint/no-explicit-any */
// Barre la base y envia a Meta las conversiones pendientes, negocio por negocio.
//
// Existe porque el envio desde el dashboard solo cubre el caso en que un humano hace clic:
// las etiquetas que pone el bot, n8n, un agente en Chatwoot o la sincronizacion nocturna no
// generaban ningun evento. Cada fila lleva su estado, asi que un fallo se reintenta de forma
// acotada y lo ya enviado nunca se duplica (el `event_id` es determinista y lo comparte con
// el envio del navegador).
//
// Multi-tenant: recorre los negocios con Meta CAPI habilitado, resuelve el token de cada uno
// desde Vault y filtra SIEMPRE por organization_id. Dos Chatwoot self-hosted pueden repetir el
// mismo chatwoot_conversation_id, asi que la clave es compuesta.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import {
    buildCapiPayload,
    cleanText,
    type MetaEventKind,
    normalizeChannel,
    resolveConversationLeadIdentity,
} from "../_shared/meta-capi-payload.ts";
import {
    isTooOldMetaError,
    normalizeAccessToken,
    sendPayloadToMeta,
} from "../_shared/meta-capi-transport.ts";
import { metaCapiErrorDetail } from "../_shared/meta-capi-errors.ts";
import { getMetaAccessToken } from "../_shared/meta-secrets.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;
type ConversationUpdate = Database["cw"]["Tables"]["conversations_current_v2"]["Update"];

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ORIGIN_SYSTEM = "crm_saas";
const DEFAULT_BATCH_LIMIT = 50;
const MAX_ATTEMPTS = 5;

type SweepKind = Exclude<MetaEventKind, "test">;

interface KindPlan {
    kind: SweepKind;
    statusColumn: string;
    sentAtColumn: string;
    eventIdColumn: string;
    orderColumn: string;
    tags: string[];
}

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

const toPublicConfig = (config: UnknownRecord) => ({
    eventName: cleanText(config.event_name),
    source: cleanText(config.source) || "chatwoot",
    systemName: cleanText(config.system_name) || "Simplia Leads",
    appointmentStatus: cleanText(config.appointment_status) || "scheduled",
    actionSource: cleanText(config.action_source) || "website",
    defaultChannel: cleanText(config.default_channel) || "whatsapp",
    eventSourceUrl: cleanText(config.event_source_url),
    testEventCode: cleanText(config.test_event_code),
    whatsappBusinessAccountId: cleanText(config.whatsapp_business_account_id),
    pageId: cleanText(config.page_id),
    messagingDatasetId: cleanText(config.messaging_dataset_id),
    messengerDatasetId: cleanText(config.messenger_dataset_id),
    instagramAccountId: cleanText(config.instagram_account_id),
    instagramDatasetId: cleanText(config.instagram_dataset_id),
    originSystem: ORIGIN_SYSTEM,
});

const readEnabledConfigs = async (supabase: SupabaseClient, organizationId: string) => {
    let query = supabase
        .schema("cw")
        .from("meta_capi_configs")
        .select("*")
        .eq("sweeper_enabled", true)
        .neq("enabled", false);

    if (organizationId) query = query.eq("organization_id", organizationId);

    const { data, error } = await query;
    if (error) throw error;

    return (data || []).filter((row: UnknownRecord) =>
        cleanText(row.organization_id) && cleanText(row.dataset_id)
    ) as UnknownRecord[];
};

const readTagList = (settings: UnknownRecord, key: string, fallback: string[]) => {
    const raw = settings[key];
    const list = Array.isArray(raw) ? raw.map((item) => cleanText(item)).filter(Boolean) : [];
    return list.length > 0 ? list : fallback;
};

// Cada negocio usa sus propios nombres de etiqueta, asi que no se pueden codificar.
const readTagSettings = async (supabase: SupabaseClient, organizationId: string) => {
    const { data, error } = await supabase
        .schema("cw")
        .from("dashboard_tag_settings")
        .select("settings")
        .eq("organization_id", organizationId)
        .maybeSingle();

    if (error) throw error;
    return asObject(asObject(data).settings);
};

const CONVERSATION_COLUMNS = [
    "chatwoot_conversation_id",
    "external_lead_id",
    "nombre_completo",
    "celular",
    "correo",
    "meta",
    "ciudad",
    "canal",
    "channel_type",
    "contact_source_id",
    "sale_origin",
    "labels",
    "monto_operacion",
    "fecha_monto_operacion",
    "fecha_visita",
    "hora_visita",
    "last_activity_at_chatwoot",
    "created_at_chatwoot",
    "meta_capi_attempts",
].join(",");

const readPendingRows = async (
    supabase: SupabaseClient,
    organizationId: string,
    plan: KindPlan,
    batchLimit: number,
) => {
    const { data, error } = await supabase
        .schema("cw")
        .from("conversations_current_v2")
        .select(CONVERSATION_COLUMNS)
        .eq("organization_id", organizationId)
        .overlaps("labels", plan.tags)
        .is(plan.statusColumn, null)
        .lt("meta_capi_attempts", MAX_ATTEMPTS)
        .order(plan.orderColumn, { ascending: true, nullsFirst: false })
        .limit(batchLimit);

    if (error) throw error;
    return (data || []) as UnknownRecord[];
};

const readAdReferral = async (
    supabase: SupabaseClient,
    organizationId: string,
    conversationId: unknown,
) => {
    const numericId = Number(cleanText(conversationId));
    if (!Number.isFinite(numericId)) return {} as UnknownRecord;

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
        console.error("No se pudo leer el referral del anuncio:", error);
        return {} as UnknownRecord;
    }

    return asObject(asObject(asObject(data).content_attributes).referral);
};

// La fecha real en que se aplico la etiqueta: sin esto el evento viajaria con la hora de envio
// y Meta lo atribuiria al dia equivocado.
const readLabelOccurredAt = async (
    supabase: SupabaseClient,
    organizationId: string,
    conversationId: unknown,
    tags: string[],
) => {
    const numericId = Number(cleanText(conversationId));
    if (!Number.isFinite(numericId)) return "";

    const { data, error } = await supabase
        .schema("cw")
        .from("conversation_label_events_v2")
        .select("occurred_at")
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", numericId)
        .overlaps("added_labels", tags)
        .order("occurred_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error("No se pudo leer el evento de etiqueta:", error);
        return "";
    }

    return cleanText(asObject(data).occurred_at);
};

const updateRowStatus = async (
    supabase: SupabaseClient,
    organizationId: string,
    conversationId: unknown,
    patch: UnknownRecord,
) => {
    const { error } = await supabase
        .schema("cw")
        .from("conversations_current_v2")
        .update(patch as ConversationUpdate)
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", Number(cleanText(conversationId)));

    if (error) console.error("No se pudo actualizar el estado del barrido:", error);
};

// Log propio (y no el del modulo compartido) porque aqui cada evento lleva su organization_id.
const logCapiEvent = async (supabase: SupabaseClient, row: UnknownRecord) => {
    const { error } = await supabase
        .schema("cw")
        .from("meta_capi_events")
        .insert({
            account_id: Number(row.accountId ?? 0) || 0,
            organization_id: cleanText(row.organizationId) || null,
            event_kind: cleanText(row.eventKind),
            conversation_id: cleanText(row.conversationId) || null,
            meeting_id: cleanText(row.meetingId) || null,
            event_name: cleanText(row.eventName) || null,
            event_id: cleanText(row.eventId) || null,
            status: cleanText(row.status),
            test_mode: Boolean(row.testMode),
            request_payload: row.requestPayload || {},
            response_payload: row.responsePayload || {},
            error_message: cleanText(row.errorMessage) || null,
            sent_at: row.status === "skipped" ? null : new Date().toISOString(),
        });

    if (error) console.error("Could not log Meta CAPI event:", error);
};

const STATUS_BY_SKIP_CODE: Record<string, string> = {
    too_old: "skipped_too_old",
    no_match_data: "skipped_no_match",
    no_conversation: "skipped_no_match",
    no_value: "skipped_no_value",
};

const buildPlans = (settings: UnknownRecord, leadEnabled: boolean) => {
    const plans: KindPlan[] = [
        {
            kind: "sale",
            statusColumn: "meta_capi_sale_status",
            sentAtColumn: "meta_capi_sale_sent_at",
            eventIdColumn: "meta_capi_sale_event_id",
            orderColumn: "fecha_monto_operacion",
            tags: readTagList(settings, "saleTags", ["venta_exitosa"]),
        },
        {
            kind: "appointment",
            statusColumn: "meta_capi_appt_status",
            sentAtColumn: "meta_capi_appt_sent_at",
            eventIdColumn: "meta_capi_appt_event_id",
            orderColumn: "last_activity_at_chatwoot",
            tags: readTagList(settings, "appointmentTags", ["cita_agendada_humano"]),
        },
    ];

    if (leadEnabled) {
        const leadTags = readTagList(settings, "sqlTags", []);
        if (leadTags.length > 0) {
            plans.push({
                kind: "lead",
                statusColumn: "meta_capi_lead_status",
                sentAtColumn: "meta_capi_lead_sent_at",
                eventIdColumn: "meta_capi_lead_event_id",
                orderColumn: "last_activity_at_chatwoot",
                tags: leadTags,
            });
        }
    }

    return plans;
};

// Un `error_meta` no es terminal: la fila vuelve a quedar pendiente mientras no agote los
// intentos, asi un token vencido o una caida de Meta se recupera sola.
const requeueRetriableRows = async (
    supabase: SupabaseClient,
    organizationId: string,
    plan: KindPlan,
) => {
    const { error } = await supabase
        .schema("cw")
        .from("conversations_current_v2")
        .update({ [plan.statusColumn]: null } as ConversationUpdate)
        .eq("organization_id", organizationId)
        .eq(plan.statusColumn, "error_meta")
        .lt("meta_capi_attempts", MAX_ATTEMPTS);

    if (error) console.error("No se pudo reencolar el barrido:", error);
};

const sweepKind = async (
    supabase: SupabaseClient,
    params: {
        organizationId: string;
        accountId: number;
        config: UnknownRecord;
        accessToken: string;
        plan: KindPlan;
        batchLimit: number;
    },
) => {
    const { organizationId, accountId, config, accessToken, plan, batchLimit } = params;
    const publicConfig = toPublicConfig(config);
    const rows = await readPendingRows(supabase, organizationId, plan, batchLimit);
    const stats = { pending: rows.length, sent: 0, skipped: 0, failed: 0 };

    for (const row of rows) {
        const conversationId = row.chatwoot_conversation_id;
        // Set right before sending: from then on Meta may have the event, so a later unclear failure is never resent.
        let submitted = false;

        try {
            const [referral, occurredAt] = await Promise.all([
                readAdReferral(supabase, organizationId, conversationId),
                readLabelOccurredAt(supabase, organizationId, conversationId, plan.tags),
            ]);

            // The contact's own name, email and phone (`meta.sender`) back up the custom-attribute columns.
            const identity = resolveConversationLeadIdentity(row);
            const built = await buildCapiPayload({
                kind: plan.kind,
                config: publicConfig,
                lead: {
                    conversationId,
                    meetingId: conversationId,
                    identityKey: row.external_lead_id,
                    fullName: identity.fullName,
                    email: identity.email,
                    phone: identity.phone,
                    city: row.ciudad,
                    channel: normalizeChannel(
                        row.canal || row.channel_type,
                        publicConfig.defaultChannel,
                    ),
                    // PSID en Messenger, IGSID en Instagram.
                    channelUserId: row.contact_source_id,
                },
                sale: {
                    amountRaw: row.monto_operacion,
                    date: row.fecha_monto_operacion,
                    // El lugar del cierre que eligio el asesor: sin el, un reintento degradaria
                    // la venta a `system_generated`.
                    origin: row.sale_origin,
                },
                appointment: { date: row.fecha_visita, time: row.hora_visita },
                attribution: {
                    ctwaClid: referral.ctwa_clid,
                    adSourceId: referral.source_id,
                    adSourceUrl: referral.source_url,
                    adHeadline: referral.headline,
                },
                occurredAt: occurredAt || row.last_activity_at_chatwoot || row.created_at_chatwoot,
            });

            if (!built.shouldSend || !built.payload) {
                const status = STATUS_BY_SKIP_CODE[built.skipCode] || "skipped_no_match";
                await updateRowStatus(supabase, organizationId, conversationId, {
                    [plan.statusColumn]: status,
                    meta_capi_last_error: built.reason.slice(0, 1200),
                });
                await logCapiEvent(supabase, {
                    accountId,
                    organizationId,
                    eventKind: plan.kind,
                    conversationId,
                    eventName: built.eventName,
                    eventId: built.eventId,
                    status: "skipped",
                    errorMessage: built.reason,
                });
                stats.skipped += 1;
                continue;
            }

            // n8n puede haber enviado la reserva antes de que la réplica de
            // conversaciones tenga esta fila. Al llegar luego al barrido,
            // reconocer el event_id registrado evita un segundo intento.
            const { data: prior, error: priorError } = await supabase.schema("cw")
                .from("meta_capi_events").select("id")
                .eq("organization_id", organizationId).eq("event_id", built.eventId)
                .eq("status", "success").limit(1).maybeSingle();
            if (priorError) throw priorError;
            if (prior) {
                await updateRowStatus(supabase, organizationId, conversationId, {
                    [plan.statusColumn]: "sent",
                    [plan.sentAtColumn]: new Date().toISOString(),
                    [plan.eventIdColumn]: built.eventId,
                    meta_capi_last_error: null,
                });
                stats.skipped += 1;
                continue;
            }

            submitted = true;
            const responsePayload = await sendPayloadToMeta(
                { ...config, access_token: accessToken },
                built.payload,
                built.datasetId,
            );

            await updateRowStatus(supabase, organizationId, conversationId, {
                [plan.statusColumn]: "sent",
                [plan.sentAtColumn]: new Date().toISOString(),
                [plan.eventIdColumn]: built.eventId,
                meta_capi_last_error: null,
            });
            await logCapiEvent(supabase, {
                accountId,
                organizationId,
                eventKind: plan.kind,
                conversationId,
                meetingId: built.meetingId,
                eventName: built.eventName,
                eventId: built.eventId,
                status: "success",
                testMode: built.testMode,
                requestPayload: built.payload,
                responsePayload,
            });
            stats.sent += 1;
        } catch (error) {
            const message = errorMessage(error);
            // Con el detalle de Meta a mano, «demasiado antigua» se decide por el subcodigo y no
            // por buscar un numero dentro de un texto ya traducido.
            const detail = metaCapiErrorDetail(error);
            const tooOld = isTooOldMetaError(error) || isTooOldMetaError(message);
            const attempts = Number(row.meta_capi_attempts ?? 0) || 0;
            // A failure BEFORE sending (reading the database, building the event) never reached Meta: it becomes
            // `error_meta`, which is requeued. After sending, only a confirmed Meta rejection (`detail`) is requeued.
            // Without a clear answer (network dropped, 200 without events, or saving the status failed after Meta
            // accepted it) the event may have gone through, and Meta does not deduplicate messaging: it becomes
            // `error_internal`, which is never resent automatically (same rule as `_shared/meta-capi-sale.ts`, Codex
            // review on PR #145).
            const retryable = !submitted || detail !== null;

            await updateRowStatus(supabase, organizationId, conversationId, {
                [plan.statusColumn]: tooOld ? "skipped_too_old" : retryable ? "error_meta" : "error_internal",
                meta_capi_attempts: tooOld ? attempts : attempts + 1,
                meta_capi_last_error: message.slice(0, 1200),
            });
            await logCapiEvent(supabase, {
                accountId,
                organizationId,
                eventKind: plan.kind,
                conversationId,
                status: tooOld ? "skipped" : "error",
                responsePayload: detail?.body || {},
                errorMessage: message,
            });

            if (tooOld) stats.skipped += 1;
            else stats.failed += 1;
        }
    }

    return stats;
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    // Solo el barrido completo deja latido: ni un negocio suelto ni un dryRun prueban que el cron corre.
    let cronBeat: ((ok: boolean, error?: string | null, result?: unknown) => Promise<void>) | null = null;
    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        // Solo el cron (o un operador con una llave de servicio comprobada) puede disparar el barrido:
        // un usuario del dashboard no debe poder gastar cuota de Meta de todos los negocios. Con
        // verify_jwt = false, un JWT que solo diga "service_role" no basta: nadie comprobó su firma.
        if (!(await verifyServiceCaller(req)).trusted) {
            return jsonResponse({ ok: false, error: "Solo el cron puede ejecutar el barrido." }, { status: 401 });
        }

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({})) as UnknownRecord;
        const organizationId = cleanText(body.organizationId ?? body.organization_id);
        const batchLimit = Math.min(
            Math.max(Number(body.batchLimit ?? body.batch_limit ?? DEFAULT_BATCH_LIMIT) || DEFAULT_BATCH_LIMIT, 1),
            200,
        );
        const dryRun = body.dryRun === true || body.dry_run === true;
        if (!organizationId && !dryRun) cronBeat = (ok, error, result) => recordCronHeartbeat(supabase, "meta-capi-sweeper", 15, ok, error, result);

        const configs = await readEnabledConfigs(supabase, organizationId);
        if (configs.length === 0) {
            await cronBeat?.(true, null, { organizations: 0 });
            return jsonResponse({
                ok: true,
                skipped: true,
                reason: "Ningun negocio tiene el barrido automatico habilitado.",
            });
        }

        const results: UnknownRecord = {};

        for (const config of configs) {
            const orgId = cleanText(config.organization_id);
            const accountId = Number(config.account_id ?? 0) || 0;
            const [access, tier] = await Promise.all([
                supabase.rpc("can_run_organization_automation", { p_organization_id: orgId }),
                supabase.rpc("organization_plan_tier", { p_organization_id: orgId }),
            ]);
            if (access.error || tier.error) throw new Error("No se pudo comprobar el plan del negocio para Meta CAPI.");
            if (access.data !== true || tier.data === "trial") {
                results[orgId] = { skipped: "plan o suscripción sin automatización comercial" };
                continue;
            }
            const settings = await readTagSettings(supabase, orgId);
            const plans = buildPlans(settings, config.sweeper_lead_enabled === true);
            const perOrg: UnknownRecord = {};

            if (dryRun) {
                for (const plan of plans) {
                    const rows = await readPendingRows(supabase, orgId, plan, batchLimit);
                    perOrg[plan.kind] = { pending: rows.length, tags: plan.tags };
                }
                results[orgId] = perOrg;
                continue;
            }

            const accessToken = normalizeAccessToken(
                await getMetaAccessToken(supabase, orgId, "meta_capi_access_token", config.access_token),
            );
            if (!accessToken) {
                results[orgId] = { skipped: "sin access_token" };
                continue;
            }

            for (const plan of plans) {
                await requeueRetriableRows(supabase, orgId, plan);
                perOrg[plan.kind] = await sweepKind(supabase, {
                    organizationId: orgId,
                    accountId,
                    config,
                    accessToken,
                    plan,
                    batchLimit,
                });
            }

            results[orgId] = perOrg;
        }

        await cronBeat?.(true, null, { organizations: configs.length });
        return jsonResponse({ ok: true, dryRun, organizations: configs.length, batchLimit, results });
    } catch (error) {
        await cronBeat?.(false, errorMessage(error));
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
