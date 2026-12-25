/**
 * The «venta» (Purchase) event sent to Meta from the server, at the moment the sale is saved (2026-12-24,
 * docs/integraciones/META_ADS_Y_CAPI.md §«La venta sale del servidor»).
 *
 * Why here and not in the screen: the browser only sent the event when the person registered the sale themselves.
 * A sale that went through Approvals (approved by someone else, in another tab) and manual Excel sales never reached
 * Meta, and neither did a direct sale if the tab closed too early. The browser also read the sale date from the
 * conversation row, which at that moment still held the PREVIOUS sale's date (the Chatwoot webhook writes that
 * column later), so the `event_id` came out with another day.
 *
 * Called by `lead-workflow-api` (direct sale, approved sale, single and bulk manual sale, direct or approved). The
 * sweeper (`meta-capi-sweeper`) remains the safety net: it shares the deterministic `event_id` and reads the same
 * status columns, so the same sale is never sent twice.
 *
 * Rules:
 *   - Never throws nor undoes the sale: every error is recorded in `cw.meta_capi_events` and on the conversation row.
 *   - Meta does NOT deduplicate messaging events, so deduplication is ours: an `event_id` already sent successfully
 *     is not sent again.
 *   - A batch goes in a single call per dataset (up to `META_EVENTS_PER_REQUEST`). Meta rejects the whole call when
 *     one event is invalid: then each event is retried on its own, so one bad event does not take down the rest.
 *   - Only a CONFIRMED REJECTION (`MetaCapiError`: Meta answered with an error) is retried, here one by one and later
 *     by the sweeper (`error_meta`). A failure without a clear answer (the network dropped, the response could not be
 *     read, or it arrived without counting events) may have gone through anyway: it becomes `error_internal`, which
 *     the sweeper does not requeue, and it is never resent automatically, because the sale would count twice (Codex
 *     review on PR #145).
 *   - Two sales of the same conversation on different dates are two events (the `event_id` includes the date). The
 *     conversation row keeps a single status: that of the batch's last sale, which is the one the row holds.
 *   - `meta-capi-transport.ts` is still the only module that talks to Meta (`stagingEmailGuard.test.mjs`).
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { toJson } from "./db-typing.ts";
import { resolveStagingMetaTestEventCode } from "./environment.ts";
import { metaCapiErrorDetail } from "./meta-capi-errors.ts";
import {
    buildCapiPayload,
    cleanText,
    normalizeChannel,
    resolveConversationLeadIdentity,
    type MetaCapiBuildResult,
} from "./meta-capi-payload.ts";
import { isTooOldMetaError, normalizeAccessToken, sendPayloadToMeta } from "./meta-capi-transport.ts";
import { getMetaAccessToken } from "./meta-secrets.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;
type ConversationUpdate = Database["cw"]["Tables"]["conversations_current_v2"]["Update"];

/** Meta accepts up to 1,000 events per call; 500 leaves headroom for the body size. */
export const META_EVENTS_PER_REQUEST = 500;
/** How many rows are marked at once (same criterion as the bulk executor: do not saturate PostgREST). */
const MARK_CONCURRENCY = 5;
/** Reads via `in (...)`: a PostgREST URL with hundreds of ids gets truncated. */
const READ_CHUNK = 100;

export interface SaleEventInput {
    /** Chatwoot conversation id, or the deterministic negative id of a manual sale. */
    conversationId: string | number;
    /** The amount of THIS sale. Without it, the row's (`monto_operacion`) is used. */
    amount?: number | null;
    /** The date of THIS sale (YYYY-MM-DD). Without it, the row's: it may belong to a previous sale. */
    saleDate?: string | null;
    /** Where a manual sale was closed (chat, phone_call, physical_store, website). */
    saleOrigin?: string | null;
    /** Customer data carried by the sale (an Excel row); it takes precedence over the conversation row's. */
    lead?: { fullName?: string | null; phone?: string | null; email?: string | null };
}

export interface SaleEventsSummary {
    /** Non-null when the business does not send sales to Meta: no Meta CAPI, disabled, free trial or no token. */
    inactiveReason: string | null;
    sent: number;
    alreadySent: number;
    skipped: number;
    failed: number;
    /** The first readable reason for what was skipped or failed, for the screen's notice. */
    reason: string | null;
}

/** What the screen receives: a summary without customer data. */
export type MetaSaleOutcome = {
    status: "sent" | "already_sent" | "skipped" | "failed" | "inactive";
    sent: number;
    failed: number;
    skipped: number;
    reason: string | null;
};

const emptySummary = (): SaleEventsSummary => ({ inactiveReason: null, sent: 0, alreadySent: 0, skipped: 0, failed: 0, reason: null });

/** Summarizes for the screen. A failure outranks what was sent: it is what the person needs to know. */
export const metaSaleOutcome = (summary: SaleEventsSummary): MetaSaleOutcome => {
    const counts = { sent: summary.sent, failed: summary.failed, skipped: summary.skipped };
    if (summary.inactiveReason) return { status: "inactive", ...counts, reason: summary.inactiveReason };
    if (summary.failed > 0) return { status: "failed", ...counts, reason: summary.reason };
    if (summary.sent > 0) return { status: "sent", ...counts, reason: null };
    if (summary.alreadySent > 0 && summary.skipped === 0) return { status: "already_sent", ...counts, reason: null };
    return { status: "skipped", ...counts, reason: summary.reason };
};

const STATUS_BY_SKIP_CODE: Record<string, string> = {
    too_old: "skipped_too_old",
    no_match_data: "skipped_no_match",
    no_conversation: "skipped_no_match",
    no_value: "skipped_no_value",
};

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error ?? "");

export const chunk = <T>(items: readonly T[], size: number): T[][] => {
    const out: T[][] = [];
    for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
    return out;
};

const mapWithLimit = async <T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) => {
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next];
            next += 1;
            await work(item);
        }
    });
    await Promise.all(runners);
};

/** Groups events by destination dataset ("" = the configuration's main one). */
export const groupByDataset = <T extends { datasetId: string }>(items: readonly T[]): Map<string, T[]> => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const key = cleanText(item.datasetId);
        groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return groups;
};

/** Sales without a valid conversation id have no stable `event_id`: they are not sent (and none is invented). */
export const usableSales = (sales: readonly SaleEventInput[]): SaleEventInput[] => {
    const seen = new Set<string>();
    const out: SaleEventInput[] = [];
    for (const sale of sales) {
        const id = cleanText(sale.conversationId);
        // A sale's `event_id` is conversation + date: the same person on two dates is two sales.
        const key = `${id}|${cleanText(sale.saleDate)}`;
        if (!/^-?\d+$/.test(id) || id === "0" || seen.has(key)) continue;
        seen.add(key);
        out.push({ ...sale, conversationId: id });
    }
    return out;
};

const toPublicConfig = (config: UnknownRecord) => ({
    eventName: cleanText(config.event_name),
    source: cleanText(config.source) || "chatwoot",
    systemName: cleanText(config.system_name) || "Simplia Leads",
    appointmentStatus: cleanText(config.appointment_status) || "scheduled",
    actionSource: cleanText(config.action_source) || "website",
    defaultChannel: cleanText(config.default_channel) || "whatsapp",
    eventSourceUrl: cleanText(config.event_source_url),
    whatsappBusinessAccountId: cleanText(config.whatsapp_business_account_id),
    pageId: cleanText(config.page_id),
    messagingDatasetId: cleanText(config.messaging_dataset_id),
    messengerDatasetId: cleanText(config.messenger_dataset_id),
    instagramAccountId: cleanText(config.instagram_account_id),
    instagramDatasetId: cleanText(config.instagram_dataset_id),
    originSystem: "crm_saas",
});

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
    "monto_operacion",
    "fecha_monto_operacion",
    "fecha_visita",
    "hora_visita",
    "meta_capi_attempts",
].join(",");

type ActiveContext = { config: UnknownRecord; accessToken: string; accountId: number };

/** Does this business send sale events? The same rules as the screen's sender and the bot. */
const readActiveContext = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<ActiveContext | { inactive: string }> => {
    const [access, tier, configResult] = await Promise.all([
        supabase.rpc("can_run_organization_automation", { p_organization_id: organizationId }),
        supabase.rpc("organization_plan_tier", { p_organization_id: organizationId }),
        supabase.schema("cw").from("meta_capi_configs").select("*").eq("organization_id", organizationId).maybeSingle(),
    ]);
    if (access.error || tier.error || configResult.error) throw new Error("No se pudo leer la configuración de Meta CAPI del negocio.");
    // Free trial: no Meta events (docs/business/SL-PMO-011).
    if (access.data !== true || tier.data === "trial") return { inactive: "El negocio no tiene el envío comercial habilitado." };
    const config = (configResult.data ?? null) as UnknownRecord | null;
    if (!config || config.enabled === false || !cleanText(config.dataset_id)) return { inactive: "Meta CAPI no está activo para este negocio." };
    const accessToken = normalizeAccessToken(await getMetaAccessToken(supabase, organizationId, "meta_capi_access_token", config.access_token));
    if (!accessToken) return { inactive: "Falta el token de Meta CAPI." };
    return { config, accessToken, accountId: Number(config.account_id ?? 0) || 0 };
};

const readConversationRows = async (supabase: SupabaseClient, organizationId: string, ids: number[]) => {
    const rows = new Map<string, UnknownRecord>();
    for (const part of chunk(ids, READ_CHUNK)) {
        const { data, error } = await supabase.schema("cw").from("conversations_current_v2")
            .select(CONVERSATION_COLUMNS)
            .eq("organization_id", organizationId)
            .in("chatwoot_conversation_id", part);
        if (error) throw new Error(error.message);
        for (const row of (data ?? []) as unknown as UnknownRecord[]) rows.set(cleanText(row.chatwoot_conversation_id), row);
    }
    return rows;
};

/** The conversation's WhatsApp ad click, if any. A manual sale (negative id) has none. */
const readAdReferral = async (supabase: SupabaseClient, organizationId: string, conversationId: string): Promise<UnknownRecord> => {
    const numericId = Number(conversationId);
    if (!(numericId > 0)) return {};
    const { data, error } = await supabase.schema("cw").from("messages_v2")
        .select("content_attributes")
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", numericId)
        .not("content_attributes->referral->>ctwa_clid", "is", null)
        .order("created_at_chatwoot", { ascending: true })
        .limit(1)
        .maybeSingle();
    if (error) {
        console.error("Meta CAPI (venta): no se pudo leer el clic del anuncio:", error.message);
        return {};
    }
    const attributes = (data as UnknownRecord | null)?.content_attributes as UnknownRecord | undefined;
    const referral = attributes?.referral;
    return referral && typeof referral === "object" && !Array.isArray(referral) ? referral as UnknownRecord : {};
};

const readAlreadySent = async (supabase: SupabaseClient, organizationId: string, eventIds: string[]) => {
    const sent = new Set<string>();
    for (const part of chunk(eventIds, READ_CHUNK)) {
        const { data, error } = await supabase.schema("cw").from("meta_capi_events")
            .select("event_id")
            .eq("organization_id", organizationId)
            .eq("status", "success")
            .eq("test_mode", false)
            .in("event_id", part);
        // If the lookup fails the send goes ahead: losing a sale is worse than risking a duplicate (the same
        // criterion as `alreadySent` in meta-capi-transport.ts).
        if (error) {
            console.error("Meta CAPI (venta): no se pudo comprobar lo ya enviado:", error.message);
            continue;
        }
        for (const row of data ?? []) sent.add(cleanText(row.event_id));
    }
    return sent;
};

/** Error prefix when it is unknown whether Meta received the event (it is never resent automatically). */
export const UNCONFIRMED_PREFIX = "No se pudo confirmar si Meta recibió la venta; no se reenvía sola para no contarla dos veces. Detalle: ";

interface BuiltSale {
    /** Position of the sale in the batch: decides which status the row keeps if the conversation repeats. */
    order: number;
    conversationId: string;
    attempts: number;
    built: MetaCapiBuildResult;
    datasetId: string;
}

export const sendSaleEvents = async (
    supabase: SupabaseClient,
    params: { organizationId: string; sales: readonly SaleEventInput[]; now?: Date },
): Promise<SaleEventsSummary> => {
    const summary = emptySummary();
    const sales = usableSales(params.sales);
    if (!sales.length) return summary;
    const organizationId = params.organizationId;
    const now = params.now ?? new Date();
    const testMode = Boolean(resolveStagingMetaTestEventCode());
    const noteReason = (reason: string) => {
        if (!summary.reason && reason) summary.reason = reason;
    };

    try {
        const context = await readActiveContext(supabase, organizationId);
        if ("inactive" in context) return { ...summary, inactiveReason: context.inactive };
        const { config, accessToken, accountId } = context;
        const publicConfig = toPublicConfig(config);

        const rows = await readConversationRows(supabase, organizationId, sales.map((sale) => Number(sale.conversationId)));
        const logRows: UnknownRecord[] = [];
        // One status per conversation: if it repeats in the batch, the later sale wins (the one the row holds).
        const marks = new Map<string, { order: number; patch: UnknownRecord }>();
        const setMark = (conversationId: string, order: number, patch: UnknownRecord) => {
            const current = marks.get(conversationId);
            if (!current || order >= current.order) marks.set(conversationId, { order, patch });
        };
        const log = (entry: {
            conversationId: string;
            built?: MetaCapiBuildResult;
            status: "success" | "error" | "skipped";
            requestPayload?: unknown;
            responsePayload?: unknown;
            errorMessage?: string;
        }) => {
            logRows.push({
                account_id: accountId,
                organization_id: organizationId,
                event_kind: "sale",
                conversation_id: entry.conversationId,
                meeting_id: entry.built?.meetingId || entry.conversationId,
                event_name: entry.built?.eventName || null,
                event_id: entry.built?.eventId || null,
                status: entry.status,
                test_mode: testMode,
                request_payload: toJson(entry.requestPayload ?? {}),
                response_payload: toJson(entry.responsePayload ?? {}),
                error_message: entry.errorMessage || null,
                sent_at: entry.status === "skipped" ? null : new Date().toISOString(),
            });
        };
        const markSent = (item: BuiltSale) => setMark(item.conversationId, item.order, {
            meta_capi_sale_status: "sent",
            meta_capi_sale_sent_at: new Date().toISOString(),
            meta_capi_sale_event_id: item.built.eventId,
            meta_capi_last_error: null,
        });

        // 1. Build each event with the same builder as the sweeper and the screen.
        const ready: BuiltSale[] = [];
        for (const [order, sale] of sales.entries()) {
            const conversationId = cleanText(sale.conversationId);
            const row = rows.get(conversationId) ?? {};
            const identity = resolveConversationLeadIdentity(row);
            const referral = await readAdReferral(supabase, organizationId, conversationId);
            const built = await buildCapiPayload({
                kind: "sale",
                config: publicConfig,
                lead: {
                    conversationId,
                    meetingId: conversationId,
                    identityKey: row.external_lead_id,
                    fullName: cleanText(sale.lead?.fullName) || identity.fullName,
                    email: cleanText(sale.lead?.email) || identity.email,
                    phone: cleanText(sale.lead?.phone) || identity.phone,
                    city: row.ciudad,
                    channel: normalizeChannel(row.canal || row.channel_type, publicConfig.defaultChannel),
                    // PSID on Messenger, IGSID on Instagram.
                    channelUserId: row.contact_source_id,
                },
                sale: {
                    amountNumber: typeof sale.amount === "number" ? sale.amount : undefined,
                    amountRaw: row.monto_operacion,
                    date: cleanText(sale.saleDate) || row.fecha_monto_operacion,
                    origin: cleanText(sale.saleOrigin) || row.sale_origin,
                },
                appointment: { date: row.fecha_visita, time: row.hora_visita },
                attribution: {
                    ctwaClid: referral.ctwa_clid,
                    adSourceId: referral.source_id,
                    adSourceUrl: referral.source_url,
                    adHeadline: referral.headline,
                },
                // The sale was just registered: without a valid date, it happened now.
                occurredAt: now.toISOString(),
                now,
            });
            const attempts = Number(row.meta_capi_attempts ?? 0) || 0;
            if (!built.shouldSend || !built.payload) {
                summary.skipped += 1;
                noteReason(built.reason);
                log({ conversationId, built, status: "skipped", errorMessage: built.reason });
                if (rows.has(conversationId)) {
                    setMark(conversationId, order, {
                        meta_capi_sale_status: STATUS_BY_SKIP_CODE[built.skipCode] || "skipped_no_match",
                        meta_capi_last_error: built.reason.slice(0, 1200),
                    });
                }
                continue;
            }
            ready.push({ order, conversationId, attempts, built, datasetId: cleanText(built.datasetId) });
        }

        // 2. What was already sent successfully is not sent again.
        const already = await readAlreadySent(supabase, organizationId, ready.map((item) => item.built.eventId));
        const toSend: BuiltSale[] = [];
        for (const item of ready) {
            if (already.has(item.built.eventId)) {
                summary.alreadySent += 1;
                if (rows.has(item.conversationId)) markSent(item);
            } else {
                toSend.push(item);
            }
        }

        // 3. One call per dataset; if Meta rejects the call, event by event.
        const recordSuccess = (item: BuiltSale, response: unknown) => {
            summary.sent += 1;
            log({ conversationId: item.conversationId, built: item.built, status: "success", requestPayload: item.built.payload, responsePayload: response });
            if (rows.has(item.conversationId)) markSent(item);
        };
        const recordFailure = (item: BuiltSale, error: unknown) => {
            // Confirmed rejection: Meta answered with an error, so the event did not go in and can be retried.
            // Any other failure may have gone through: it is recorded and never resent automatically.
            const confirmed = metaCapiErrorDetail(error) !== null;
            const message = confirmed
                ? errorText(error) || "Meta rechazó el evento."
                : `${UNCONFIRMED_PREFIX}${errorText(error) || "sin respuesta de Meta"}`;
            const tooOld = confirmed && (isTooOldMetaError(error) || isTooOldMetaError(message));
            if (tooOld) summary.skipped += 1;
            else summary.failed += 1;
            noteReason(message);
            log({
                conversationId: item.conversationId,
                built: item.built,
                status: tooOld ? "skipped" : "error",
                requestPayload: item.built.payload,
                responsePayload: metaCapiErrorDetail(error)?.body ?? {},
                errorMessage: message,
            });
            if (rows.has(item.conversationId)) {
                setMark(item.conversationId, item.order, {
                    meta_capi_sale_status: tooOld ? "skipped_too_old" : confirmed ? "error_meta" : "error_internal",
                    meta_capi_attempts: tooOld ? item.attempts : item.attempts + 1,
                    meta_capi_last_error: message.slice(0, 1200),
                });
            }
        };
        const sendOne = async (item: BuiltSale) => {
            try {
                recordSuccess(item, await sendPayloadToMeta({ ...config, access_token: accessToken }, item.built.payload ?? {}, item.datasetId));
            } catch (error) {
                recordFailure(item, error);
            }
        };

        for (const [datasetId, group] of groupByDataset(toSend)) {
            for (const part of chunk(group, META_EVENTS_PER_REQUEST)) {
                if (part.length === 1) {
                    await sendOne(part[0]);
                    continue;
                }
                const events = part.flatMap((item) => (Array.isArray(item.built.payload?.data) ? item.built.payload.data : []));
                let response: unknown;
                try {
                    response = await sendPayloadToMeta({ ...config, access_token: accessToken }, { data: events }, datasetId);
                } catch (batchError) {
                    if (metaCapiErrorDetail(batchError) === null) {
                        // No clear answer from Meta: the batch may have gone through. Resending it would count twice.
                        console.error("Meta CAPI (venta): el lote falló sin respuesta clara, no se reenvía:", errorText(batchError));
                        for (const item of part) recordFailure(item, batchError);
                        continue;
                    }
                    // Meta rejected the whole call (one invalid event takes down the batch): nothing went in, so resending
                    // one by one does not duplicate and lets the valid ones through.
                    console.error("Meta CAPI (venta): Meta rechazó el lote, se manda evento por evento:", errorText(batchError));
                    for (const item of part) await sendOne(item);
                    continue;
                }
                // On 200 nothing is resent, even if fewer were counted: we cannot know which went in and Meta does not deduplicate.
                const received = Number((response as UnknownRecord)?.events_received);
                if (received !== part.length) console.error(`Meta CAPI (venta): Meta contó ${received} de ${part.length} eventos del lote.`);
                for (const item of part) recordSuccess(item, response);
            }
        }

        // 4. Record it: a single log insert and each conversation's status.
        if (logRows.length) {
            const { error } = await supabase.schema("cw").from("meta_capi_events").insert(logRows as never);
            if (error) console.error("Meta CAPI (venta): no se pudo registrar el envío:", error.message);
        }
        await mapWithLimit([...marks].map(([conversationId, { patch }]) => ({ conversationId, patch })), MARK_CONCURRENCY, async ({ conversationId, patch }) => {
            const { error } = await supabase.schema("cw").from("conversations_current_v2")
                .update(patch as ConversationUpdate)
                .eq("organization_id", organizationId)
                .eq("chatwoot_conversation_id", Number(conversationId));
            if (error) console.error("Meta CAPI (venta): no se pudo marcar la conversación:", error.message);
        });
        return summary;
    } catch (error) {
        console.error("Meta CAPI (venta), no bloqueante:", errorText(error));
        const pending = sales.length - summary.sent - summary.alreadySent - summary.skipped - summary.failed;
        return { ...summary, failed: summary.failed + Math.max(pending, 0), reason: summary.reason ?? "No se pudo enviar la venta a Meta." };
    }
};
