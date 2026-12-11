/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { dualUpsertCw, tenantTableName } from "../_shared/tenant-safe-cw.ts";

import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const DEFAULT_LIMIT = 250;
const DEFAULT_BATCH_SIZE = 5;

const toIso = (value: unknown) => {
    if (!value) return null;
    const numeric = Number(value);
    const date = Number.isNaN(numeric)
        ? new Date(String(value))
        : new Date(numeric < 10000000000 ? numeric * 1000 : numeric);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const parseNumber = (value: unknown) => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number") return Number.isNaN(value) ? null : value;
    const parsed = Number.parseFloat(String(value).replace(/[^0-9.-]/g, ""));
    return Number.isNaN(parsed) ? null : parsed;
};

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const asObject = (value: unknown): Record<string, any> =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, any>
        : {};

const normalizeText = (value: unknown) =>
    String(value || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();

const CHANNEL_ALIAS_LABELS: Array<{ label: string; tokens: string[] }> = [
    { label: "WhatsApp", tokens: ["whatsapp", "whats app", "wa.me"] },
    { label: "Instagram", tokens: ["instagram"] },
    { label: "Facebook", tokens: ["facebook", "messenger"] },
    { label: "Telegram", tokens: ["telegram", "t.me", "tg://", "cwcloudbot_bot"] },
    { label: "TikTok", tokens: ["tiktok", "tik tok", "douyin", "simplia.social"] },
    { label: "Sitio web", tokens: ["webwidget", "web_widget", "web widget", "website", "web site", "sitio web", "pagina web", "livechat", "live chat", "widget"] },
];

const resolveKnownChannelLabel = (value: unknown) => {
    const normalizedValue = normalizeText(value);
    if (!normalizedValue) return "";

    const matched = CHANNEL_ALIAS_LABELS.find(({ tokens }) =>
        tokens.some((token) => normalizedValue.includes(token))
    );

    return matched?.label || "";
};

const cleanStoredChannel = (value: unknown) => {
    const text = String(value || "").trim();
    const normalized = normalizeText(text);
    return normalized && !["otro", "other", "unknown", "sin canal", "n/a", "na"].includes(normalized)
        ? text
        : "";
};

const channelLabelFromType = (type?: unknown, fallback?: unknown) =>
    resolveKnownChannelLabel(type) || resolveKnownChannelLabel(fallback) || "";

const resolveConversationChannel = (
    conversation: Record<string, any>,
    attrs: Record<string, any>,
    inbox?: Record<string, any> | null,
) => {
    const embeddedInbox = asObject(conversation.inbox || conversation.channel);
    const senderAdditional = asObject(conversation.meta?.sender?.additional_attributes);
    const fallbackHints = [
        attrs.canal,
        conversation.canal,
        conversation.channel_name,
        conversation.source,
        conversation.provider,
        conversation.additional_attributes?.channel,
        conversation.additional_attributes?.social_channel,
        senderAdditional.channel,
        senderAdditional.social_channel,
        senderAdditional.provider,
        senderAdditional.platform,
        senderAdditional.source,
        embeddedInbox.name,
        embeddedInbox.website_url,
        embeddedInbox.website_token,
        embeddedInbox.channel_type,
        embeddedInbox.provider,
        embeddedInbox.slug,
        inbox?.name,
        inbox?.website_url,
        inbox?.website_token,
        inbox?.channel_type,
        inbox?.provider,
        inbox?.slug,
    ].filter(Boolean).join(" ");

    return channelLabelFromType(
        conversation.channel_type || embeddedInbox.channel_type || embeddedInbox.type || inbox?.channel_type,
        fallbackHints,
    ) || cleanStoredChannel(attrs.canal) || null;
};

const resolveAttributeSnapshots = (conversation: Record<string, any>) => {
    const sender = conversation.meta?.sender || conversation.contact || {};
    const contactAttrs = asObject(sender.custom_attributes);
    const conversationAttrs = asObject(conversation.custom_attributes);

    return {
        contactAttrs,
        conversationAttrs,
        resolvedAttrs: { ...contactAttrs, ...conversationAttrs },
    };
};

const compactObject = (obj: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined && value !== null && value !== ""));

const normalizeLabels = (labels: unknown): string[] => {
    if (!Array.isArray(labels)) return [];
    return Array.from(new Set(
        labels
            .map((label) => String(label || "").trim())
            .filter(Boolean),
    )).sort();
};

const labelDelta = (previousLabels: unknown, nextLabels: unknown) => {
    const previous = normalizeLabels(previousLabels);
    const next = normalizeLabels(nextLabels);
    const previousSet = new Set(previous);
    const nextSet = new Set(next);

    return {
        previous,
        next,
        added: next.filter((label) => !previousSet.has(label)),
        removed: previous.filter((label) => !nextSet.has(label)),
    };
};

const decodeJwtPayload = (token: string): Record<string, any> | null => {
    try {
        const payload = token.split(".")[1];
        if (!payload) return null;
        const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
        return JSON.parse(atob(padded));
    } catch {
        return null;
    }
};

const optionalNumber = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const upsertLabelTitles = async (
    supabase: ReturnType<typeof createClient<Database>>,
    labels: string[],
    dashboardAccountId: number,
    chatwootAccountId: unknown,
    organizationId: string,
) => {
    const rows = normalizeLabels(labels)
        .map((title) => ({
            account_id: dashboardAccountId,
            chatwoot_account_id: optionalNumber(chatwootAccountId),
            title,
            raw_payload: { source: "chatwoot-repair-conversations", title },
            last_seen_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        }));

    if (rows.length === 0) return;

    await dualUpsertCw(supabase, "label_catalog", rows, organizationId, {
        legacyConflict: "account_id,normalized_title",
        v2Conflict: "organization_id,normalized_title",
    });
};

const uniqueIds = (values: unknown[]) =>
    Array.from(new Set(
        values
            .map((value) => Number(value))
            .filter((value) => Number.isFinite(value) && value > 0),
    ));

// conversations_current.chatwoot_contact_id has a foreign key into
// contacts_current -- upsert the contact first so a conversation whose
// contact was never synced (edge case for this repair path) doesn't fail.
const buildContactUpsertRow = (sender: Record<string, any>) => {
    if (!sender?.id) return null;

    const identityKey = sender.phone_number || sender.email || sender.identifier || `cw_${sender.id}`;

    return {
        chatwoot_contact_id: sender.id,
        lead_identity_key: identityKey,
        identifier: sender.identifier || null,
        name: sender.name || null,
        phone_number: sender.phone_number || null,
        email: sender.email || null,
        blocked: sender.blocked ?? null,
        thumbnail: sender.thumbnail || null,
        availability_status: sender.availability_status || null,
        additional_attributes: sender.additional_attributes || {},
        custom_attributes: sender.custom_attributes || {},
        created_at_chatwoot: toIso(sender.created_at),
        last_activity_at_chatwoot: toIso(sender.last_activity_at),
        raw_payload: sender,
        updated_at: new Date().toISOString(),
    };
};

const buildConversationUpsertRow = (conversation: Record<string, any>, inbox?: Record<string, any> | null) => {
    if (!conversation?.id) return null;

    const sender = conversation.meta?.sender || conversation.contact || {};
    const {
        contactAttrs,
        conversationAttrs,
        resolvedAttrs: attrs,
    } = resolveAttributeSnapshots(conversation);
    const lastNonActivity = conversation.last_non_activity_message || {};
    const canal = resolveConversationChannel(conversation, attrs, inbox);
    const resolvedAttrs = canal ? { ...attrs, canal } : attrs;

    return {
        chatwoot_conversation_id: Number(conversation.id),
        chatwoot_contact_id: sender.id || conversation.contact_id || null,
        chatwoot_account_id: conversation.account_id || null,
        chatwoot_inbox_id: conversation.inbox_id || null,
        chatwoot_team_id: conversation.team_id || null,
        assignee_id: conversation.assignee_id || null,
        uuid: conversation.uuid || null,
        status: conversation.status || null,
        priority: conversation.priority || null,
        can_reply: conversation.can_reply ?? null,
        muted: conversation.muted ?? null,
        snoozed_until: toIso(conversation.snoozed_until),
        unread_count: conversation.unread_count ?? null,
        labels: normalizeLabels(conversation.labels || []),
        business_stage_current: attrs.business_stage || null,
        additional_attributes: conversation.additional_attributes || {},
        contact_custom_attributes: contactAttrs,
        conversation_custom_attributes: conversationAttrs,
        custom_attributes: resolvedAttrs,
        meta: conversation.meta || {},
        applied_sla: conversation.applied_sla || {},
        sla_events: conversation.sla_events || [],
        first_reply_created_at_chatwoot: toIso(conversation.first_reply_created_at),
        waiting_since_chatwoot: toIso(conversation.waiting_since),
        last_activity_at_chatwoot: toIso(conversation.last_activity_at || conversation.timestamp || conversation.updated_at),
        created_at_chatwoot: toIso(conversation.created_at || conversation.timestamp),
        updated_at_chatwoot: toIso(conversation.updated_at || conversation.last_activity_at || conversation.timestamp),
        last_non_activity_message_id: lastNonActivity.id || null,
        last_non_activity_message_preview: lastNonActivity.content || null,
        last_message_at: toIso(lastNonActivity.created_at || conversation.last_activity_at || conversation.timestamp),
        raw_payload: conversation,
        ...compactObject({
            nombre_completo: attrs.nombre_completo,
            fecha_visita: attrs.fecha_visita,
            hora_visita: attrs.hora_visita,
            agencia: attrs.agencia,
            celular: attrs.celular,
            correo: attrs.correo,
            campana: attrs.campana,
            ciudad: attrs.ciudad,
            edad: attrs.edad,
            canal,
            agente: attrs.agente === true || attrs.agente === "true",
            score_interes: parseNumber(attrs.score_interes),
            monto_operacion: attrs.monto_operacion,
            fecha_monto_operacion: toIso(attrs.fecha_monto_operacion),
        }),
        updated_at: new Date().toISOString(),
    };
};

const chunk = <T,>(items: T[], size: number) => {
    const chunks: T[][] = [];
    for (let index = 0; index < items.length; index += size) {
        chunks.push(items.slice(index, index + size));
    }
    return chunks;
};

serve(async (req) => {
    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        const fallbackChatwootBaseUrl = Deno.env.get("CHATWOOT_BASE_URL")
            ?? Deno.env.get("VITE_CHATWOOT_BASE_URL")
            ?? "https://app.chatwoot.com";

        if (!supabaseUrl || !serviceRoleKey) {
            throw new Error("Missing Supabase environment variables.");
        }

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey);
        const cwV2 = supabase.schema("cw") as any;
        const body = await req.json().catch(() => ({}));
        const requestedIds = uniqueIds(Array.isArray(body.ids) ? body.ids : []);
        const limit = Math.max(1, Number(body.limit) || DEFAULT_LIMIT);
        const batchSize = Math.max(1, Number(body.batch_size) || DEFAULT_BATCH_SIZE);

        // Resolve the organization for this reconciliation: first from the
        // calling user's own profile (the normal case -- a dashboard user
        // fixing a lead they were just looking at), falling back to whatever
        // organization already owns the requested conversation ids in our
        // snapshot (covers platform_admin / accounts with no bound org).
        const authHeader = req.headers.get("Authorization") || "";
        const callerJwt = authHeader.replace(/^Bearer\s+/i, "");
        const callerClaims = callerJwt ? decodeJwtPayload(callerJwt) : null;
        const callerUserId = callerClaims?.sub as string | undefined;

        let organizationId: string | null = null;

        if (callerUserId) {
            const { data: profile } = await supabase
                .from("user_profiles")
                .select("current_organization_id, role")
                .eq("id", callerUserId)
                .maybeSingle();
            organizationId = profile?.current_organization_id ?? null;
            if (!organizationId && profile?.role === "platform_admin") {
                const viewOrganization = req.headers.get("x-admin-view-organization");
                if (viewOrganization && /^[0-9a-f-]{36}$/i.test(viewOrganization)) {
                    organizationId = viewOrganization;
                }
            }
        }

        if (!organizationId) {
            throw new Error("No se pudo determinar la organizacion para esta reconciliacion.");
        }

        const { data: accountRow } = await supabase
            .from("organization_chatwoot_accounts")
            .select("chatwoot_account_id, chatwoot_base_url")
            .eq("organization_id", organizationId)
            .maybeSingle();

        if (!accountRow?.chatwoot_account_id) {
            throw new Error("La organizacion no tiene una cuenta de Chatwoot registrada.");
        }

        const chatwootAccountId = Number(accountRow.chatwoot_account_id);
        const chatwootBaseUrl = resolveOrganizationChatwootBaseUrl(
            accountRow.chatwoot_base_url,
            fallbackChatwootBaseUrl,
        );

        const { data: resolvedApiToken, error: secretError } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });

        if (secretError || !resolvedApiToken) {
            throw new Error("La organizacion no tiene un token de API de Chatwoot configurado.");
        }

        const chatwootApiToken = resolvedApiToken as string;
        // dashboard_tag_settings/label_catalog/attribute_key_catalog are keyed
        // by this same chatwoot_account_id (see cw.refresh_dashboard_discovery).
        const dashboardAccountId = chatwootAccountId;

        const idsToRepair = requestedIds.length > 0
            ? requestedIds.slice(0, limit)
            : [];

        if (requestedIds.length === 0) {
            const { data, error } = await cwV2
                .from(tenantTableName("conversations_current"))
                .select("chatwoot_conversation_id")
                .eq("organization_id", organizationId)
                .order("chatwoot_conversation_id", { ascending: true })
                .limit(limit);

            if (error) throw error;
            idsToRepair.splice(0, idsToRepair.length, ...uniqueIds((data || []).map((row: any) => row.chatwoot_conversation_id)));
        }

        if (idsToRepair.length === 0) {
            return new Response(JSON.stringify({ success: true, stats: { repaired: 0, label_events: 0 } }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200,
            });
        }

        const { data: existingRows, error: existingError } = await cwV2
            .from(tenantTableName("conversations_current"))
            .select("chatwoot_conversation_id, labels")
            .eq("organization_id", organizationId)
            .in("chatwoot_conversation_id", idsToRepair);

        if (existingError) throw existingError;

        const existingLabelsById = new Map<number, string[]>();
        (existingRows || []).forEach((row: any) => {
            existingLabelsById.set(Number(row.chatwoot_conversation_id), normalizeLabels(row.labels));
        });

        const apiGetConversation = async (conversationId: number) => {
            const response = await fetch(`${chatwootBaseUrl}/api/v1/accounts/${chatwootAccountId}/conversations/${conversationId}`, {
                headers: {
                    api_access_token: chatwootApiToken,
                },
            });

            if (!response.ok) {
                throw new Error(`Chatwoot conversation ${conversationId} failed: ${response.status} ${await response.text()}`);
            }

            const json = await response.json();
            const rawBody = json.data || json;
            return Array.isArray(rawBody) ? rawBody[0] : (rawBody.payload || rawBody);
        };

        const conversationRows: Record<string, any>[] = [];
        const contactRows: Record<string, any>[] = [];
        const labelEventRows: Record<string, any>[] = [];
        const confirmedDeletedIds: number[] = [];

        for (const idBatch of chunk(idsToRepair, batchSize)) {
            const batchResults = await Promise.all(idBatch.map(async (conversationId) => {
                try {
                    const conversation = await apiGetConversation(conversationId);
                    return { conversationId, conversation, error: null };
                } catch (error) {
                    return { conversationId, conversation: null, error };
                }
            }));

            const inboxIds = uniqueIds(batchResults.map(({ conversation }) => conversation?.inbox_id));
            const inboxById = new Map<number, Record<string, any>>();
            if (inboxIds.length > 0) {
                const { data: inboxRows, error: inboxError } = await cwV2
                    .from(tenantTableName("inboxes"))
                    .select("*")
                    .eq("organization_id", organizationId)
                    .in("chatwoot_inbox_id", inboxIds);

                if (inboxError) {
                    console.warn("Could not load inbox metadata for repair channel resolution:", inboxError);
                } else {
                    (inboxRows || []).forEach((inbox: any) => {
                        inboxById.set(Number(inbox.chatwoot_inbox_id), inbox);
                    });
                }
            }

            batchResults.forEach(({ conversationId, conversation, error }) => {
                if (error || !conversation) {
                    if (errorMessage(error).includes("failed: 404")) confirmedDeletedIds.push(conversationId);
                    return;
                }

                const payloadAccountId = optionalNumber(conversation.account_id);
                if (payloadAccountId !== null && payloadAccountId !== chatwootAccountId) {
                    throw new Error(
                        `Chatwoot account mismatch for organization ${organizationId}: expected ${chatwootAccountId}, received ${payloadAccountId}`,
                    );
                }

                const conversationRow = buildConversationUpsertRow(
                    conversation,
                    inboxById.get(Number(conversation.inbox_id)),
                );
                if (conversationRow) {
                    conversationRow.chatwoot_account_id = chatwootAccountId;
                    conversationRows.push(conversationRow);

                    const contactRow = buildContactUpsertRow(
                        conversation.meta?.sender
                        || conversation.contact
                        || (conversation.contact_id ? { id: conversation.contact_id } : {}),
                    );
                    if (contactRow) {
                        contactRows.push({ ...contactRow, chatwoot_account_id: chatwootAccountId });
                    }
                }

                const delta = labelDelta(existingLabelsById.get(conversationId) || [], conversation.labels || []);
                if (delta.added.length === 0 && delta.removed.length === 0) return;

                const occurredAt = toIso(conversation.updated_at || conversation.last_activity_at || conversation.timestamp) || new Date().toISOString();
                labelEventRows.push({
                    chatwoot_conversation_id: conversationId,
                    previous_labels: delta.previous,
                    next_labels: delta.next,
                    added_labels: delta.added,
                    removed_labels: delta.removed,
                    event_source: "repair",
                    occurred_at: occurredAt,
                    detected_at: new Date().toISOString(),
                    raw_payload: {
                        source: "chatwoot-repair-conversations",
                        conversation,
                    },
                    event_key: ["repair", organizationId, conversationId, occurredAt, delta.previous.join("|"), delta.next.join("|")].join(":"),
                });
            });
        }

        for (const deletedId of confirmedDeletedIds) {
            const { error: tombstoneError } = await cwV2.rpc("mark_conversation_source_deleted", {
                p_organization_id: organizationId,
                p_chatwoot_account_id: chatwootAccountId,
                p_chatwoot_conversation_id: deletedId,
                p_reason: "confirmed_404_repair",
            });
            if (tombstoneError) throw tombstoneError;
        }

        if (contactRows.length > 0) {
            const uniqueContacts = Array.from(
                new Map(contactRows.map((row) => [row.chatwoot_contact_id, row])).values(),
            );
            await dualUpsertCw(supabase, "contacts_current", uniqueContacts, organizationId, {
                legacyConflict: "chatwoot_contact_id",
                v2Conflict: "organization_id,chatwoot_contact_id",
            });
        }

        if (conversationRows.length > 0) {
            await dualUpsertCw(supabase, "conversations_current", conversationRows, organizationId, {
                legacyConflict: "chatwoot_conversation_id",
                v2Conflict: "organization_id,chatwoot_conversation_id",
            });
        }

        if (labelEventRows.length > 0) {
            await dualUpsertCw(supabase, "conversation_label_events", labelEventRows, organizationId, {
                legacyConflict: "event_key",
                v2Conflict: "organization_id,event_key",
                ignoreDuplicates: true,
            });
        }

        let dashboardDiscovery: unknown = null;
        try {
            await upsertLabelTitles(
                supabase,
                conversationRows.flatMap((row) => Array.isArray(row.labels) ? row.labels : []),
                dashboardAccountId,
                conversationRows.find((row) => row.chatwoot_account_id)?.chatwoot_account_id,
                organizationId,
            );
            dashboardDiscovery = {
                source: "tenant_safe_catalog_v2",
                organization_id: organizationId,
            };
        } catch (discoveryError) {
            console.warn("Dashboard discovery refresh failed after repair:", discoveryError);
        }

        return new Response(JSON.stringify({
            success: true,
            stats: {
                requested: idsToRepair.length,
                repaired: conversationRows.length,
                tombstoned: confirmedDeletedIds.length,
                label_events: labelEventRows.length,
                dashboard_discovery: dashboardDiscovery,
            },
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
        });
    } catch (error) {
        return new Response(JSON.stringify({
            success: false,
            error: errorMessage(error),
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 400,
        });
    }
});
