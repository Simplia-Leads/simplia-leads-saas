/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { dualUpsertCw, insertTenantCw, tenantTableName } from "../_shared/tenant-safe-cw.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { assignmentEffectForLabels, syncLeadAssignment } from "../_shared/lead-assignment.ts";
import { type ChatwootAccess, reconcileDuplicateOpenConversation } from "../_shared/conversation-dedup.ts";
import { drainBotEventDeliveries } from "../_shared/bot-event-delivery.ts";
import {
    contactHasHumanAgent,
    incomingMessageInboxId,
    isWebWidgetEvent,
    loadChannelNoticeSettings,
    loadWebsiteWhatsAppInvite,
    sendBotOffNotice,
    sendWebsiteWhatsAppInvite,
} from "../_shared/channel-bot.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { returnHistoryLeadOnCustomerMessage } from "../_shared/lead-workflow-executor.ts";
import { mergeImportedLeadOnRealConversation, realLeadIdentity } from "../_shared/lead-import-merge.ts";
import { applyCampaignFromAdReferral } from "../_shared/campaign-from-ad.ts";
import { readSharedMetaCredential } from "../_shared/meta-credential.ts";
import { asUntypedRpcClient } from "../_shared/chatwoot-test-instances.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-chatwoot-signature, x-chatwoot-timestamp, x-chatwoot-delivery, x-chatwoot-webhook-signature, x-webhook-secret",
};

const bytesToHex = (buffer: ArrayBuffer) =>
    Array.from(new Uint8Array(buffer))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");

const constantTimeEqual = (left: string, right: string) => {
    if (left.length !== right.length) return false;
    let mismatch = 0;
    for (let index = 0; index < left.length; index += 1) {
        mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
    }
    return mismatch === 0;
};

const verifyChatwootSignature = async (req: Request, rawBody: string, secret: string) => {
    const signature = req.headers.get("x-chatwoot-signature");
    const timestamp = req.headers.get("x-chatwoot-timestamp");
    if (!signature || !timestamp) return false;

    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const payload = `${timestamp}.${rawBody}`;
    const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
    return constantTimeEqual(`sha256=${bytesToHex(digest)}`, signature);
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

const TRACKED_COMMERCIAL_ATTRIBUTE_KEYS = [
    "monto_operacion",
    "fecha_monto_operacion",
    "score_interes",
    "score",
    "lead_score",
    "puntaje",
    "responsable",
    "campana",
    "utm_campaign",
    "business_stage",
];

const emptyToNull = (value: unknown) =>
    value === undefined || value === null || value === "" ? null : value;

const stableJson = (value: unknown) => JSON.stringify(value ?? null);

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
            raw_payload: { source: "chatwoot-label-webhook", title },
            last_seen_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        }));

    if (rows.length === 0) return;

    await dualUpsertCw(supabase, "label_catalog", rows, organizationId, {
        legacyConflict: "account_id,normalized_title",
        v2Conflict: "organization_id,normalized_title",
    });
};

const buildAttributeHistoryRows = (
    conversationId: number,
    previousAttrs: Record<string, any>,
    nextAttrs: Record<string, any>,
    changedAt: string,
    changeSource: "sync" | "webhook" | "repair" | "manual",
) => TRACKED_COMMERCIAL_ATTRIBUTE_KEYS
    .map((attributeKey) => {
        const oldValue = emptyToNull(previousAttrs?.[attributeKey]);
        const newValue = emptyToNull(nextAttrs?.[attributeKey]);
        if (stableJson(oldValue) === stableJson(newValue)) return null;

        return {
            chatwoot_conversation_id: conversationId,
            attribute_key: attributeKey,
            old_value: oldValue,
            new_value: newValue,
            changed_at: changedAt,
            change_source: changeSource,
            event_key: [
                changeSource,
                conversationId,
                attributeKey,
                changedAt,
                stableJson(oldValue),
                stableJson(newValue),
            ].join(":"),
        };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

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

const toIso = (value: unknown) => {
    if (!value) return null;
    const n = Number(value);
    const date = Number.isNaN(n)
        ? new Date(String(value))
        : new Date(n < 10000000000 ? n * 1000 : n);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const toIsoOrNow = (value: unknown) => toIso(value) || new Date().toISOString();

const firstArray = (...values: unknown[]) =>
    values.find((value) => Array.isArray(value)) as unknown[] | undefined;

const changedAttributePair = (changes: unknown, attributeKey: string) => {
    if (Array.isArray(changes)) {
        const match = changes.find((entry) => Object.prototype.hasOwnProperty.call(asObject(entry), attributeKey));
        return asObject(asObject(match)[attributeKey]);
    }
    return asObject(asObject(changes)[attributeKey]);
};

// conversations_current.chatwoot_contact_id has a foreign key into
// contacts_current -- a conversation upsert for a contact chatwoot-sync
// hasn't seen yet (brand new lead, real-time webhook fires before the next
// daily sync) would otherwise fail that constraint. Upsert the contact first,
// same shape chatwoot-sync already writes.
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
        nombre_completo: emptyToNull(attrs.nombre_completo),
        fecha_visita: emptyToNull(attrs.fecha_visita),
        hora_visita: emptyToNull(attrs.hora_visita),
        agencia: emptyToNull(attrs.agencia),
        celular: emptyToNull(attrs.celular),
        correo: emptyToNull(attrs.correo),
        campana: emptyToNull(attrs.campana),
        ciudad: emptyToNull(attrs.ciudad),
        edad: emptyToNull(attrs.edad),
        canal,
        agente: emptyToNull(attrs.agente) === null ? null : attrs.agente === true || attrs.agente === "true",
        score_interes: parseNumber(attrs.score_interes),
        monto_operacion: emptyToNull(attrs.monto_operacion),
        fecha_monto_operacion: toIso(attrs.fecha_monto_operacion),
        updated_at: new Date().toISOString(),
    };
};

const buildMessageUpsertRow = (
    message: Record<string, any>,
    conversationId: number,
    chatwootAccountId: number,
) => {
    const messageId = optionalNumber(message.id ?? message.chatwoot_message_id);
    if (!messageId) return null;

    const messageType = String(message.message_type ?? "").toLowerCase();
    const numericType = Number(message.message_type);
    const messageDirection = messageType === "outgoing" || numericType === 1
        ? "outgoing"
        : messageType === "incoming" || numericType === 0
            ? "incoming"
            : message.private
                ? "note"
                : "activity";

    return {
        chatwoot_message_id: messageId,
        chatwoot_conversation_id: optionalNumber(message.conversation_id) ?? conversationId,
        chatwoot_contact_id: optionalNumber(message.sender?.id),
        chatwoot_account_id: chatwootAccountId,
        chatwoot_inbox_id: optionalNumber(message.inbox_id),
        sender_id: optionalNumber(message.sender?.id),
        sender_type: emptyToNull(message.sender_type),
        message_type: String(message.message_type ?? ""),
        message_direction: messageDirection,
        content: emptyToNull(message.content),
        content_type: emptyToNull(message.content_type),
        content_attributes: asObject(message.content_attributes),
        additional_attributes: asObject(message.additional_attributes),
        external_source_ids: asObject(message.external_source_ids),
        attachments: Array.isArray(message.attachments) ? message.attachments : [],
        sender: asObject(message.sender),
        sentiment: asObject(message.sentiment),
        processed_message_content: emptyToNull(message.processed_message_content),
        source_id: emptyToNull(message.source_id),
        status: emptyToNull(message.status),
        is_private: Boolean(message.private),
        created_at_chatwoot: toIso(message.created_at),
        updated_at_chatwoot: toIso(message.updated_at),
        raw_payload: message,
    };
};

// Resuelve token + base URL de Chatwoot de la organización desde el vault.
// Usado tanto por el reparto de leads como por la reconciliación de
// conversaciones duplicadas (ver _shared/conversation-dedup.ts) — ambos son
// efectos secundarios best-effort sobre la API en vivo de Chatwoot, no sobre
// nuestras tablas.
const resolveChatwootAccessForOrg = async (
    supabase: ReturnType<typeof createClient<Database>>,
    organizationId: string,
    chatwootAccountId: number,
): Promise<ChatwootAccess | null> => {
    const { data: apiToken } = await supabase.rpc("get_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "chatwoot_api_token",
    });
    if (!apiToken) return null;

    const { data: accountRow } = await supabase
        .from("organization_chatwoot_accounts")
        .select("chatwoot_base_url")
        .eq("organization_id", organizationId)
        .maybeSingle();

    return {
        baseUrl: resolveOrganizationChatwootBaseUrl(
            accountRow?.chatwoot_base_url,
            Deno.env.get("CHATWOOT_BASE_URL"),
        ),
        accountId: chatwootAccountId,
        apiToken: String(apiToken),
    };
};

serve(async (req) => {
    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }

    try {
        const rawBody = await req.text();
        const body = JSON.parse(rawBody || "{}");

        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) {
            throw new Error("Missing Supabase environment variables.");
        }
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey);
        const cwV2 = supabase.schema("cw") as any;

        const eventName = body.event || body.name || body.event_name || "conversation_label_change";
        // Chatwoot Cloud payload examples commonly nest the conversation, but
        // current self-hosted releases send conversation_* events with the
        // serialized conversation at the JSON root. Treat that root as the
        // conversation only for conversation events; message/contact roots use
        // different entity ids and must not be mistaken for conversations.
        const rootConversation = String(eventName).startsWith("conversation_")
            && optionalNumber(body.id)
            && (body.account || body.inbox_id)
            ? body
            : null;

        // Every Chatwoot webhook event carries which account it belongs to,
        // either at the top level or nested in the conversation payload.
        // We resolve that account to one of our organizations and verify
        // the request against THAT organization's own webhook secret
        // (auto-generated by Chatwoot when we created the webhook via its
        // API) — never a single global secret shared by every business.
        const conversationForAccount = body.conversation
            || body.current_conversation
            || body.data?.conversation
            || rootConversation;
        const chatwootAccountId = optionalNumber(
            body.account?.id ?? conversationForAccount?.account_id ?? body.data?.account?.id,
        );

        if (!chatwootAccountId) {
            return new Response(JSON.stringify({ success: false, error: "No se pudo determinar la cuenta de Chatwoot del evento." }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 401,
            });
        }

        const webhookRouteToken = new URL(req.url).searchParams.get("integration");
        let organizationId: string | null = null;
        if (webhookRouteToken) {
            const { data: resolvedIntegration, error: integrationError } = await supabase.rpc(
                "resolve_chatwoot_webhook_integration" as never,
                {
                    p_webhook_route_token: webhookRouteToken,
                    p_chatwoot_account_id: chatwootAccountId,
                } as never,
            );
            if (integrationError) throw integrationError;
            const integrationRow = Array.isArray(resolvedIntegration)
                ? resolvedIntegration[0]
                : resolvedIntegration;
            organizationId = String((integrationRow as Record<string, unknown> | null)?.organization_id || "") || null;
        } else {
            // Compatibility only for webhooks provisioned before the tenant-safe
            // route existed. Re-provisioning replaces this path with the opaque
            // integration route and permits repeated account ids across hosts.
            const { data: legacyOrganizationId, error: legacyResolveError } = await supabase.rpc(
                "organization_id_for_chatwoot_account",
                { p_chatwoot_account_id: chatwootAccountId },
            );
            if (legacyResolveError) throw legacyResolveError;
            organizationId = legacyOrganizationId ? String(legacyOrganizationId) : null;
        }
        if (!organizationId) {
            return new Response(JSON.stringify({ success: false, error: "Cuenta de Chatwoot no registrada en ninguna organizacion." }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 401,
            });
        }

        const { data: webhookSecret } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_webhook_secret",
        });
        if (!webhookSecret) {
            return new Response(JSON.stringify({ success: false, error: "La organizacion no tiene un secreto de webhook configurado." }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 401,
            });
        }

        const signatureIsValid = await verifyChatwootSignature(req, rawBody, webhookSecret as string);
        if (!signatureIsValid) {
            return new Response(JSON.stringify({ success: false, error: "Unauthorized webhook" }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 401,
            });
        }

        // Durable bot ingress. Chatwoot's direct n8n webhook is fire-and-forget:
        // a workflow publish/restart can lose a customer turn permanently. The
        // synchronization webhook is already signed and tenant-scoped, so for
        // organizations migrated to `durable` it persists each incoming message
        // before attempting n8n. A one-minute cron retries anything n8n did not
        // accept. The unique key makes Chatwoot retries harmless.
        const messageType = String(body.message_type ?? body.message?.message_type ?? "").toLowerCase();
        const isIncomingMessage = eventName === "message_created"
            && (messageType === "incoming" || messageType === "0")
            && body.private !== true;
        if (isIncomingMessage) {
            const { data: deliveryMapping, error: deliveryMappingError } = await supabase
                .from("organization_chatwoot_accounts")
                .select("bot_delivery_mode")
                .eq("organization_id", organizationId)
                .single();
            if (deliveryMappingError) throw deliveryMappingError;

            // Asistente apagado en este canal (Integraciones → Canales, 2026-12-02): el mensaje no
            // se encola y el asistente no lo ve. Esta es su única entrada, así que tampoco
            // etiqueta, puntúa ni avisa fuera de horario. El resto del webhook sigue igual.
            // Desde 2026-12-15 el canal apagado puede, además, responder UN aviso informativo
            // («Gracias por tu mensaje. Te responderemos lo antes posible.»): no retiene el mensaje.
            const incomingInboxId = incomingMessageInboxId(body);
            const channelSettings = await loadChannelNoticeSettings(
                supabase,
                organizationId,
                chatwootAccountId,
                incomingInboxId,
            );
            const channelBotOff = !channelSettings.botEnabled;
            if (channelBotOff) {
                console.log("Asistente apagado en este canal: el mensaje no va al asistente", {
                    organizationId,
                    inboxId: incomingInboxId,
                    botOffNotice: channelSettings.botOffNoticeEnabled,
                });
                if (channelSettings.botOffNoticeEnabled && !contactHasHumanAgent(body)) {
                    const noticeAccess = await resolveChatwootAccessForOrg(supabase, organizationId, chatwootAccountId)
                        .catch(() => null);
                    await sendBotOffNotice(supabase, {
                        organizationId,
                        chatwootAccountId,
                        conversationId: optionalNumber(body.conversation?.id ?? body.conversation_id),
                        inboxId: incomingInboxId,
                        access: noticeAccess,
                    });
                }
            }

            // Un lead del Historial que vuelve a escribir (docs/operacion/BANDEJAS_Y_APROBACIONES.md §6): si salió
            // con una etiqueta que no resolvió la conversación, regresa a «Leads por atender» de su asesor con
            // `gestion_humana`. Mejor esfuerzo: nunca hace reintentar el webhook de sincronización.
            try {
                const returningConversationId = optionalNumber(body.conversation?.id ?? body.conversation_id);
                if (returningConversationId) {
                    await returnHistoryLeadOnCustomerMessage(
                        supabase,
                        () => resolveChatwootAccessForOrg(supabase, organizationId, chatwootAccountId),
                        organizationId,
                        String(returningConversationId),
                    );
                }
            } catch (returnError) {
                console.error("No se pudo regresar el lead del Historial (no bloqueante):", returnError);
            }

            // Invitación a WhatsApp del canal «Sitio web» (2026-12-15): en el PRIMER mensaje de una conversación
            // nueva el visitante recibe el mensaje del negocio con su enlace de WhatsApp, antes de la respuesta del
            // asistente, una sola vez (`claim_website_whatsapp_invite`). Solo con el asistente encendido en el canal
            // y sin «agente» en el contacto (una persona ya lo atiende). No usa el modelo y nunca lanza.
            if (!channelBotOff && !contactHasHumanAgent(body) && isWebWidgetEvent(body)) {
                const websiteInvite = await loadWebsiteWhatsAppInvite(supabase, organizationId, chatwootAccountId, incomingInboxId);
                if (websiteInvite?.enabled) {
                    const inviteAccess = await resolveChatwootAccessForOrg(supabase, organizationId, chatwootAccountId)
                        .catch(() => null);
                    await sendWebsiteWhatsAppInvite(supabase, {
                        organizationId,
                        chatwootAccountId,
                        conversationId: optionalNumber(body.conversation?.id ?? body.conversation_id),
                        inboxId: incomingInboxId,
                        messageId: optionalNumber(body.id ?? body.message?.id),
                        invite: websiteInvite,
                        access: inviteAccess,
                    });
                }
            }

            if (!channelBotOff && (deliveryMapping as { bot_delivery_mode?: string } | null)?.bot_delivery_mode === "durable") {
                const { data: n8nMapping, error: n8nMappingError } = await supabase
                    .from("integration_project_ids")
                    .select("metadata")
                    .eq("organization_id", organizationId)
                    .eq("integration", "n8n")
                    .order("updated_at", { ascending: false })
                    .limit(1)
                    .maybeSingle();
                if (n8nMappingError) throw n8nMappingError;

                const workflowKey = String(asObject((n8nMapping as Record<string, unknown> | null)?.metadata).objective || "");
                const messageId = optionalNumber(body.id ?? body.message?.id);
                const conversationId = optionalNumber(body.conversation?.id ?? body.conversation_id);
                if ((workflowKey === "appointments" || workflowKey === "meetings") && messageId) {
                    const deliveryStore = supabase as any;
                    const { error: enqueueError } = await deliveryStore
                        .from("bot_event_deliveries")
                        .upsert({
                            organization_id: organizationId,
                            chatwoot_message_id: messageId,
                            chatwoot_conversation_id: conversationId,
                            workflow_key: workflowKey,
                            payload: body,
                        } as never, {
                            onConflict: "organization_id,chatwoot_message_id,workflow_key",
                            ignoreDuplicates: true,
                        });
                    if (enqueueError) throw enqueueError;

                    const { data: queued, error: queuedError } = await deliveryStore
                        .from("bot_event_deliveries")
                        .select("id")
                        .eq("organization_id", organizationId)
                        .eq("chatwoot_message_id", messageId)
                        .eq("workflow_key", workflowKey)
                        .single();
                    if (queuedError) throw queuedError;

                    // Immediate best effort for normal latency. A failure is
                    // already converted back to `pending` by the helper, so it
                    // must never make Chatwoot retry the whole sync webhook.
                    try {
                        await drainBotEventDeliveries(supabase as any, String(queued.id), 1);
                    } catch (deliveryError) {
                        console.error("Entrega inmediata del bot falló; queda en cola", deliveryError);
                    }
                } else {
                    console.error("No se pudo encolar el mensaje del bot: falta objetivo o message id", {
                        organizationId,
                        workflowKey,
                        hasMessageId: Boolean(messageId),
                    });
                }
            }
        }

        // dashboard_tag_settings/label_catalog/attribute_key_catalog are keyed
        // by this same chatwoot_account_id (see cw.refresh_dashboard_discovery) --
        // never fall back to a global env var/body default of 0, or every
        // business's labels collapse into one shared account_id=0 row.
        const dashboardAccountId = chatwootAccountId;

        let conversation =
            body.conversation ||
            body.current_conversation ||
            body.data?.conversation ||
            rootConversation;

        // If it's a contact_updated event, we might not have a conversation object directly
        if (!conversation && (eventName === "contact_updated" || body.contact)) {
            const contact = body.contact || body.data?.contact || body;
            const contactId = contact.id;

            if (contactId) {
                // Try to find the most recent conversation for this contact to update its attributes
                const { data: latestConv } = await supabase
                    .schema("cw")
                    .from(tenantTableName("conversations_current") as never)
                    .select("chatwoot_conversation_id, raw_payload")
                    .eq("organization_id", organizationId)
                    .eq("chatwoot_contact_id", contactId)
                    .order("last_activity_at_chatwoot", { ascending: false })
                    .limit(1)
                    .maybeSingle();

                const latestConversation = latestConv as Record<string, any> | null;
                if (latestConversation) {
                    conversation = {
                        ...asObject(latestConversation.raw_payload),
                        id: latestConversation.chatwoot_conversation_id,
                        meta: {
                            ...asObject(asObject(latestConversation.raw_payload).meta),
                            sender: contact
                        }
                    };
                }
            }
        }

        const conversationId = conversation ? Number(conversation.id || body.conversation_id || body.chatwoot_conversation_id) : null;
        const standaloneContact = asObject(body.contact || body.data?.contact);

        // writeLegacy=false: the legacy (non-_v2) cw.* tables, including
        // cw.raw_ingest, were dropped 2026-09-28 (see tenant-safe-cw.ts's own
        // header comment). This call kept passing `true` after that cutover —
        // found 2026-09-30 while verifying the duplicate-conversation fix
        // below: it threw on every single invocation (cw.raw_ingest no longer
        // exists), aborting the whole webhook AFTER the raw_ingest_v2 insert
        // had already succeeded, so real-time conversation/contact/message/
        // label-event sync and lead assignment silently stopped working for
        // every business the moment the table was dropped, papered over by
        // chatwoot-sync's periodic batch reconciliation.
        await insertTenantCw(supabase, "raw_ingest", {
                source_type: "webhook",
                endpoint_name: "chatwoot-label-webhook",
                event_name: eventName,
                entity_type: conversationId ? "conversation" : "other",
                chatwoot_entity_id: conversationId,
                payload: body,
            }, organizationId, false);

        const standaloneContactRow = buildContactUpsertRow(standaloneContact);
        if (standaloneContactRow) {
            await dualUpsertCw(supabase, "contacts_current", {
                ...standaloneContactRow,
                chatwoot_account_id: chatwootAccountId,
            }, organizationId, {
                legacyConflict: "chatwoot_contact_id",
                v2Conflict: "organization_id,chatwoot_contact_id",
            });
        }

        if (!conversationId) {
            return new Response(JSON.stringify({ success: true, message: "No conversation context found for this event" }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200,
            });
        }

        const { data: existingRow, error: existingError } = await cwV2
            .from(tenantTableName("conversations_current"))
            .select("labels, custom_attributes, conversation_custom_attributes, contact_custom_attributes")
            .eq("organization_id", organizationId)
            .eq("chatwoot_conversation_id", conversationId)
            .maybeSingle();

        if (existingError) throw existingError;

        const payloadPreviousLabels = firstArray(
            body.previous_labels,
            body.previous?.labels,
            changedAttributePair(body.changed_attributes, "label_list").previous_value,
            changedAttributePair(body.changed_attributes, "labels").previous_value,
            body.changed_attributes?.labels?.previous_value,
            body.changed_attributes?.labels?.previous,
            body.changes?.labels?.previous,
            body.labels_before,
        );
        const payloadNextLabels = firstArray(
            conversation.labels,
            body.labels,
            body.current_labels,
            changedAttributePair(body.changed_attributes, "label_list").current_value,
            changedAttributePair(body.changed_attributes, "labels").current_value,
            body.changed_attributes?.labels?.current_value,
            body.changed_attributes?.labels?.current,
            body.changes?.labels?.current,
            body.labels_after,
        );

        const previousLabels = payloadPreviousLabels || existingRow?.labels || [];
        const nextLabels = payloadNextLabels || (conversation ? normalizeLabels(conversation.labels) : []);
        const delta = labelDelta(previousLabels, nextLabels);

        let pendingLabelEventRow: Record<string, unknown> | null = null;
        if (delta.added.length > 0 || delta.removed.length > 0) {
            const occurredAt = toIsoOrNow(
                body.event_created_at
                || changedAttributePair(body.changed_attributes, "updated_at").current_value
                || body.updated_at
                || body.timestamp
                || (rootConversation ? null : body.created_at)
                || conversation?.timestamp
                || conversation?.updated_at,
            );
            const eventKey = [
                "webhook",
                organizationId,
                conversationId,
                occurredAt,
                delta.previous.join("|"),
                delta.next.join("|"),
            ].join(":");

            pendingLabelEventRow = {
                    chatwoot_conversation_id: conversationId,
                    previous_labels: delta.previous,
                    next_labels: delta.next,
                    added_labels: delta.added,
                    removed_labels: delta.removed,
                    event_source: "webhook",
                    occurred_at: occurredAt,
                    detected_at: new Date().toISOString(),
                    raw_payload: body,
                    event_key: eventKey,
                };
        }

        let inboxForConversation: Record<string, any> | null = null;
        const inboxId = Number(conversation?.inbox_id);
        if (Number.isFinite(inboxId) && inboxId > 0) {
            const { data: inboxRow, error: inboxError } = await cwV2
                .from(tenantTableName("inboxes"))
                .select("*")
                .eq("organization_id", organizationId)
                .eq("chatwoot_inbox_id", inboxId)
                .maybeSingle();

            if (inboxError) {
                console.warn("Could not load inbox metadata for webhook channel resolution:", inboxError);
            } else {
                inboxForConversation = inboxRow;
            }
        }

        // Red de seguridad contra el find-or-create no atómico de Chatwoot:
        // varios mensajes casi simultáneos de un contacto SIN conversación
        // abierta pueden crearle más de una. Solo tiene sentido comprobarlo
        // quien acaba de nacer (conversation_created) -- ver
        // _shared/conversation-dedup.ts para el incidente real que lo motivó.
        if (eventName === "conversation_created" && Number.isFinite(inboxId) && inboxId > 0) {
            try {
                const dedupContactId = Number(conversation?.meta?.sender?.id ?? conversation?.contact_id);
                if (Number.isFinite(dedupContactId) && dedupContactId > 0) {
                    const chatwootAccess = await resolveChatwootAccessForOrg(supabase, organizationId, chatwootAccountId);
                    if (chatwootAccess) {
                        const createdAtIso = toIso(conversation?.created_at || conversation?.timestamp);
                        const conversationCreatedAt = createdAtIso
                            ? Math.floor(new Date(createdAtIso).getTime() / 1000)
                            : Math.floor(Date.now() / 1000);
                        const dedupResult = await reconcileDuplicateOpenConversation({
                            chatwoot: chatwootAccess,
                            contactId: dedupContactId,
                            inboxId,
                            conversationId,
                            conversationCreatedAt,
                        });
                        if (dedupResult.action === "resolved_duplicate") {
                            console.warn(
                                `Conversación duplicada #${conversationId} resuelta automáticamente (canónica #${dedupResult.canonicalConversationId}).`,
                            );
                        }
                    }
                }
            } catch (dedupError) {
                // Nunca romper el webhook por esto: es un saneamiento best-effort,
                // no la fuente de verdad del dashboard.
                console.warn("Reconciliación de conversación duplicada falló (no bloqueante):", dedupError);
            }
        }

        const conversationUpsertRow = buildConversationUpsertRow(conversation, inboxForConversation);

        if (conversationUpsertRow) {
            conversationUpsertRow.chatwoot_account_id = chatwootAccountId;
            const contactUpsertRow = buildContactUpsertRow(
                conversation.meta?.sender
                || conversation.contact
                || (conversation.contact_id ? { id: conversation.contact_id } : {}),
            );
            if (contactUpsertRow) {
                await dualUpsertCw(supabase, "contacts_current", {
                    ...contactUpsertRow,
                    chatwoot_account_id: chatwootAccountId,
                }, organizationId, {
                    legacyConflict: "chatwoot_contact_id",
                    v2Conflict: "organization_id,chatwoot_contact_id",
                });
            }

            let pendingAttributeHistoryRows: Record<string, unknown>[] = [];
            if (existingRow) {
                const occurredAt = toIsoOrNow(
                    body.event_created_at
                    || changedAttributePair(body.changed_attributes, "updated_at").current_value
                    || body.updated_at
                    || body.timestamp
                    || (rootConversation ? null : body.created_at)
                    || conversation?.timestamp
                    || conversation?.updated_at,
                );
                const previousAttrs = {
                    ...asObject(existingRow.contact_custom_attributes),
                    ...asObject(existingRow.conversation_custom_attributes),
                    ...asObject(existingRow.custom_attributes),
                };
                pendingAttributeHistoryRows = buildAttributeHistoryRows(
                    conversationId,
                    previousAttrs,
                    asObject(conversationUpsertRow.custom_attributes),
                    occurredAt,
                    "webhook",
                ).map((row) => ({ ...row, event_key: `${organizationId}:${row.event_key}` }));

            }

            await dualUpsertCw(supabase, "conversations_current", conversationUpsertRow, organizationId, {
                legacyConflict: "chatwoot_conversation_id",
                v2Conflict: "organization_id,chatwoot_conversation_id",
            });

            // The v2 event tables reference the composite tenant conversation
            // key. Persist the conversation before recording its transitions,
            // including the first webhook received for a brand-new lead.
            if (pendingLabelEventRow) {
                await dualUpsertCw(supabase, "conversation_label_events", pendingLabelEventRow, organizationId, {
                    legacyConflict: "event_key",
                    v2Conflict: "organization_id,event_key",
                    ignoreDuplicates: true,
                });
            }

            if (pendingAttributeHistoryRows.length > 0) {
                await dualUpsertCw(supabase, "conversation_attribute_history", pendingAttributeHistoryRows, organizationId, {
                    legacyConflict: "event_key",
                    v2Conflict: "organization_id,event_key",
                    ignoreDuplicates: true,
                });
            }

            // --- La asignación sigue a la etiqueta ---------------------------
            // Una sola etiqueta (2026-12-08): entrar a la Cola (`seguimiento_humano`) o reservar
            // (`cita_agendada`) cierra la asignación; ninguna etiqueta reparte. Este webhook es el
            // único punto por el que pasan todos los cambios de etiqueta (asistente, campañas, la app y
            // el propio Chatwoot), así que un solo enganche cubre todas las vías. Best-effort: alimenta
            // el dashboard entero y un fallo aquí no debe perder el evento.
            if (assignmentEffectForLabels(delta.added)) {
                try {
                    const assignment = await syncLeadAssignment({
                        supabase,
                        organizationId,
                        conversationId: String(conversationId),
                        addedLabels: delta.added,
                    });
                    if (assignment.warning) console.warn("Asignación del lead:", assignment.warning);
                } catch (assignmentError) {
                    console.error("Asignación del lead falló (no bloqueante):", assignmentError);
                }
            }

            const messagePayload = asObject(body.message || body.data?.message || (
                String(eventName).startsWith("message_") ? body : null
            ));
            const messageUpsertRow = buildMessageUpsertRow(messagePayload, conversationId, chatwootAccountId);
            if (messageUpsertRow) {
                await dualUpsertCw(supabase, "messages", messageUpsertRow, organizationId, {
                    legacyConflict: "chatwoot_message_id",
                    v2Conflict: "organization_id,chatwoot_message_id",
                });
            }

            // Un lead importado de Excel que ahora escribe de verdad (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): se
            // une con su conversación real por teléfono y, si no, por correo, en vez de quedar dos veces. Va después de
            // guardar la conversación (la sintética solo se retira si la real ya está en la base). No hace nada si el
            // negocio no tiene importaciones sintéticas con ese teléfono o correo, y nunca rompe el webhook.
            if (
                conversationId > 0
                && (isIncomingMessage || eventName === "conversation_created" || eventName === "conversation_updated" || eventName === "contact_updated")
            ) {
                const merge = await mergeImportedLeadOnRealConversation({
                    supabase,
                    organizationId,
                    conversationId,
                    getAccess: () => resolveChatwootAccessForOrg(supabase, organizationId, chatwootAccountId),
                    identity: realLeadIdentity(
                        conversation.meta?.sender || conversation.contact || standaloneContact,
                        { celular: conversationUpsertRow.celular, correo: conversationUpsertRow.correo },
                    ),
                });
                if (merge?.action === "merged") {
                    console.log("Lead importado unido con su conversación real", {
                        organizationId,
                        conversationId,
                        syntheticConversationId: merge.syntheticConversationId,
                        by: merge.by,
                        result: merge.result,
                        retired: merge.retired,
                    });
                }
            }
        }

        let dashboardDiscovery: unknown = null;
        try {
            await upsertLabelTitles(
                supabase,
                [
                    ...delta.next,
                    ...normalizeLabels(conversation?.labels || body.labels || []),
                ],
                dashboardAccountId,
                conversation?.account_id || body.account_id,
                organizationId,
            );
            dashboardDiscovery = {
                source: "tenant_safe_catalog_v2",
                organization_id: organizationId,
            };
        } catch (discoveryError) {
            console.warn("Dashboard discovery refresh failed after webhook:", discoveryError);
        }

        // `campana` se llena sola cuando el lead entra por un anuncio (2026-12-15): lee el `referral` del
        // mensaje y, si el contacto no tiene campaña, escribe la que devuelve Graph (o el título del anuncio).
        // Además guarda de qué anuncio y campaña vino (2026-12-26, `lead_ad_attributions`), aunque ya tenga
        // `campana`: es lo que lee la columna «Campaña» y lo que se cruza con Meta Ads.
        // Va al final y fuera del camino de la respuesta: nunca retrasa la sincronización ni la hace fallar.
        const attributionConversationId = Number.isInteger(conversationId) && Number(conversationId) > 0
            ? Number(conversationId)
            : null;
        if (isIncomingMessage) {
            const campaignTask = applyCampaignFromAdReferral({
                body,
                getChatwootAccess: () => resolveChatwootAccessForOrg(supabase, organizationId, chatwootAccountId),
                getMetaCredential: async () => {
                    const credential = await readSharedMetaCredential(supabase, organizationId);
                    return credential.accessToken
                        ? { accessToken: credential.accessToken, graphVersion: credential.graphVersion }
                        : null;
                },
                // `record_lead_ad_attribution` aún no está en database.types.ts: se regenera al subir la migración
                // 20261226130000 a producción. Frontera explícita, con la respuesta validada a mano.
                recordAttribution: attributionConversationId
                    ? async (attribution) => {
                        const { data, error } = await asUntypedRpcClient(supabase).rpc("record_lead_ad_attribution", {
                            p_organization_id: organizationId,
                            p_conversation_id: attributionConversationId,
                            p_channel: null,
                            p_ad_id: attribution.adId,
                            p_campaign_id: attribution.campaignId,
                            p_campaign_name: attribution.campaignName,
                            p_name_source: attribution.nameSource,
                        });
                        if (error) throw new Error("record_lead_ad_attribution");
                        return data === true;
                    }
                    : undefined,
            }).then((result) => {
                if (result.outcome === "written" || result.outcome === "failed" || result.attribution === "failed") {
                    console.log("[campana-anuncio] resultado", result);
                }
            }).catch(() => undefined);
            const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (task: Promise<unknown>) => void } }).EdgeRuntime;
            if (typeof edgeRuntime?.waitUntil === "function") edgeRuntime.waitUntil(campaignTask);
            else await campaignTask;
        }

        return new Response(JSON.stringify({
            success: true,
            conversation_id: conversationId,
            event: eventName,
            added_labels: delta.added,
            removed_labels: delta.removed,
            dashboard_discovery: dashboardDiscovery,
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
