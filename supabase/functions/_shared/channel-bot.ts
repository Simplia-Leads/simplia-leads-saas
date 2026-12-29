/**
 * Asistente de Ventas encendido o apagado por canal (Integraciones → Canales, 2026-12-02).
 *
 * La tabla es `public.organization_channel_bot_settings` y SIN FILA = ENCENDIDO: solo se guarda
 * lo que el negocio cambió. La leen:
 *   - `chatwoot-label-webhook`, que no encola un mensaje entrante de un canal apagado. Es la única
 *     entrada al asistente (todos los negocios están en `bot_delivery_mode = 'durable'`);
 *   - `public.claim_due_followups`, que no manda recordatorios en un canal apagado.
 * La escribe `organization-integrations-api` (`set_channel_bot_enabled`).
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import {
    type ChannelNoticeSettings,
    BOT_OFF_NOTICE_TEXT,
    CHANNEL_NOTICE_WINDOW_HOURS,
    DEFAULT_CHANNEL_NOTICE_SETTINGS,
    NEW_CHANNEL_NOTICE_SETTINGS,
    resolveChannelNoticeSettings,
} from "./channel-service-notices.ts";
import {
    buildWebsiteInviteMessage,
    resolveWebsiteWhatsAppInvite,
    type WebsiteWhatsAppInvite,
} from "./website-whatsapp-invite.ts";

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

const positiveInteger = (value: unknown): number | null => {
    const numeric = Number(value);
    return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
};

/**
 * El inbox (canal) de un evento `message_created` de Chatwoot. Cloud y autoalojado lo mandan en
 * `inbox.id`, en `conversation.inbox_id` o en la raíz; se acepta cualquiera de los tres.
 */
export const incomingMessageInboxId = (body: unknown): number | null => {
    const root = asRecord(body);
    return positiveInteger(asRecord(root.inbox).id)
        ?? positiveInteger(asRecord(root.conversation).inbox_id)
        ?? positiveInteger(root.inbox_id);
};

/**
 * ¿El negocio apagó el asistente en este canal?
 *
 * Ante un error responde `false` (el asistente contesta): un cliente sin respuesta en un canal
 * encendido es peor que una respuesta de más en uno apagado.
 */
export const isChannelBotDisabled = async (
    supabase: SupabaseClient<Database>,
    organizationId: string,
    chatwootAccountId: number,
    inboxId: number | null,
): Promise<boolean> => {
    if (!inboxId) return false;
    const { data, error } = await supabase
        .from("organization_channel_bot_settings")
        .select("bot_enabled")
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId)
        .eq("chatwoot_inbox_id", inboxId)
        .maybeSingle();
    if (error) {
        console.error("[channel-bot] no se pudo leer el ajuste del canal; el asistente responde", {
            organizationId,
            inboxId,
            message: error.message,
        });
        return false;
    }
    return data?.bot_enabled === false;
};

/** Inboxes con el asistente apagado, para pintar el interruptor de cada canal. */
export const loadDisabledBotInboxIds = async (
    supabase: SupabaseClient<Database>,
    organizationId: string,
    chatwootAccountId: number,
): Promise<Set<number>> => {
    const { data, error } = await supabase
        .from("organization_channel_bot_settings")
        .select("chatwoot_inbox_id")
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId)
        .eq("bot_enabled", false);
    if (error) throw error;
    return new Set((data ?? []).map((row) => Number(row.chatwoot_inbox_id)));
};

// ---------------------------------------------------------------------------------------------
// Avisos por canal (2026-12-15): `off_hours_notice_enabled` y `bot_off_notice_enabled`.
// La migración 20261215120000 los agrega; hasta que llegue a producción los tipos generados no
// los conocen, por eso el cliente se trata como sin tipos en estas dos lecturas.
// ---------------------------------------------------------------------------------------------
// deno-lint-ignore no-explicit-any
type LooseClient = { from: (table: string) => any };

const NOTICE_COLUMNS = "chatwoot_inbox_id, bot_enabled, off_hours_notice_enabled, bot_off_notice_enabled";

/**
 * Los tres interruptores de UN canal. Sin fila, o ante un error de lectura, devuelve lo de siempre
 * (asistente encendido, aviso de horario encendido, aviso de «responderemos pronto» apagado).
 */
export const loadChannelNoticeSettings = async (
    supabase: SupabaseClient<Database>,
    organizationId: string,
    chatwootAccountId: number,
    inboxId: number | null,
): Promise<ChannelNoticeSettings> => {
    if (!inboxId) return { ...DEFAULT_CHANNEL_NOTICE_SETTINGS };
    const { data, error } = await (supabase as unknown as LooseClient)
        .from("organization_channel_bot_settings")
        .select(NOTICE_COLUMNS)
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId)
        .eq("chatwoot_inbox_id", inboxId)
        .maybeSingle();
    if (error) {
        console.error("[channel-bot] no se pudieron leer los avisos del canal; valores de siempre", {
            organizationId,
            inboxId,
            message: error.message,
        });
        return { ...DEFAULT_CHANNEL_NOTICE_SETTINGS };
    }
    return resolveChannelNoticeSettings(data);
};

/** Los tres interruptores de todos los canales con fila, para pintar la lista de Canales. */
export const loadChannelNoticeSettingsByInbox = async (
    supabase: SupabaseClient<Database>,
    organizationId: string,
    chatwootAccountId: number,
): Promise<Map<number, ChannelNoticeSettings>> => {
    const { data, error } = await (supabase as unknown as LooseClient)
        .from("organization_channel_bot_settings")
        .select(NOTICE_COLUMNS)
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId);
    if (error) throw error;
    const byInbox = new Map<number, ChannelNoticeSettings>();
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
        byInbox.set(Number(row.chatwoot_inbox_id), resolveChannelNoticeSettings(row));
    }
    return byInbox;
};

export type ChatwootSendAccess = { baseUrl: string; accountId: number; apiToken: string };

/** ¿El contacto tiene marcado «agente»? Entonces una persona lo atiende y no se le manda ningún aviso. */
export const contactHasHumanAgent = (body: unknown): boolean => {
    const root = asRecord(body);
    const candidates = [
        asRecord(asRecord(root.sender).custom_attributes),
        asRecord(asRecord(asRecord(asRecord(root.conversation).meta).sender).custom_attributes),
    ];
    return candidates.some((attributes) => attributes.agente === true || attributes.agente === "true");
};

/**
 * Manda «Gracias por tu mensaje. Te responderemos lo antes posible.» a un canal con el asistente
 * apagado y el aviso encendido. Solo informa: no se retiene el mensaje ni se responde después.
 *
 * Un aviso por conversación cada `CHANNEL_NOTICE_WINDOW_HOURS` (`claim_channel_off_notice`, que lo
 * reserva antes de enviar para que dos entregas de Chatwoot no manden dos). Nunca lanza: un fallo
 * del aviso no debe hacer que Chatwoot reintente todo el webhook de sincronización.
 */
export const sendBotOffNotice = async (
    supabase: SupabaseClient<Database>,
    params: {
        organizationId: string;
        chatwootAccountId: number;
        conversationId: number | null;
        inboxId: number | null;
        access: ChatwootSendAccess | null;
    },
): Promise<"sent" | "skipped" | "failed"> => {
    const { organizationId, chatwootAccountId, conversationId, inboxId, access } = params;
    if (!conversationId || !access) return "skipped";
    const store = supabase as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
        from: (table: string) => any; // deno-lint-ignore no-explicit-any
    };
    let claimId: string | null = null;
    try {
        const { data, error } = await store.rpc("claim_channel_off_notice", {
            p_organization_id: organizationId,
            p_chatwoot_account_id: chatwootAccountId,
            p_conversation_id: conversationId,
            p_inbox_id: inboxId,
            p_window_hours: CHANNEL_NOTICE_WINDOW_HOURS,
        });
        if (error) throw new Error(error.message);
        claimId = typeof data === "string" && data ? data : null;
        if (!claimId) return "skipped";

        const response = await fetch(
            `${access.baseUrl.replace(/\/+$/, "")}/api/v1/accounts/${access.accountId}/conversations/${conversationId}/messages`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json", api_access_token: access.apiToken },
                body: JSON.stringify({ content: BOT_OFF_NOTICE_TEXT, message_type: "outgoing", private: false }),
                signal: AbortSignal.timeout(8000),
            },
        );
        await store.from("channel_off_notices")
            .update({ status: response.ok ? "sent" : "failed", detail: response.ok ? null : `HTTP ${response.status}` })
            .eq("id", claimId);
        return response.ok ? "sent" : "failed";
    } catch (error) {
        console.error("[channel-bot] no se pudo mandar el aviso de asistente apagado", {
            organizationId,
            conversationId,
            message: error instanceof Error ? error.message : String(error),
        });
        if (claimId) {
            try {
                await store.from("channel_off_notices")
                    .update({ status: "failed", detail: error instanceof Error ? error.message.slice(0, 300) : "error" })
                    .eq("id", claimId);
            } catch { /* el aviso ya falló; nada más que hacer */ }
        }
        return "failed";
    }
};

/**
 * ¿El canal de esta conversación quiere avisar «estamos fuera de horario»? Lo lee `record_assistant_incident`
 * (`kind = 'out_of_hours'`), que es lo que n8n consulta antes de mandar el aviso. Sin conversación en la copia,
 * sin fila de ajustes o ante un error, avisa como siempre: un aviso de más es mejor que uno de menos.
 */
export const isOffHoursNoticeEnabledForConversation = async (
    db: LooseClient & { schema: (name: string) => LooseClient },
    organizationId: string,
    conversationId: string | number,
): Promise<boolean> => {
    const id = Number(conversationId);
    if (!organizationId || !Number.isInteger(id) || id <= 0) return true;
    try {
        const { data: conversation, error } = await db.schema("cw").from("conversations_current_v2")
            .select("chatwoot_account_id, chatwoot_inbox_id")
            .eq("organization_id", organizationId)
            .eq("chatwoot_conversation_id", id)
            .limit(1)
            .maybeSingle();
        if (error || !conversation) return true;
        const accountId = positiveInteger(conversation.chatwoot_account_id);
        const inboxId = positiveInteger(conversation.chatwoot_inbox_id);
        if (!accountId || !inboxId) return true;
        const { data: row, error: settingsError } = await db.from("organization_channel_bot_settings")
            .select(NOTICE_COLUMNS)
            .eq("organization_id", organizationId)
            .eq("chatwoot_account_id", accountId)
            .eq("chatwoot_inbox_id", inboxId)
            .maybeSingle();
        if (settingsError) return true;
        return resolveChannelNoticeSettings(row).offHoursNoticeEnabled;
    } catch {
        return true;
    }
};

/**
 * Un canal que el negocio conecta desde Integraciones entra con los tres interruptores apagados
 * (decisión del dueño, 2026-12-15): él decide cuándo el asistente empieza a responder ahí. Los canales
 * que crea la activación (onboarding) NO pasan por aquí: la prueba y el primer asistente necesitan responder.
 *
 * `ignoreDuplicates`: reconectar o reclamar de nuevo un canal que ya tenía ajustes no los reinicia.
 * Es de mejor esfuerzo; si falla, el canal queda como los demás sin fila (asistente encendido) y se registra.
 */
export const seedNewChannelNoticeSettings = async (
    supabase: SupabaseClient<Database>,
    params: { organizationId: string; chatwootAccountId: number; inboxId: number; userId: string | null },
): Promise<void> => {
    try {
        const { error } = await (supabase as unknown as LooseClient)
            .from("organization_channel_bot_settings")
            .upsert({
                organization_id: params.organizationId,
                chatwoot_account_id: params.chatwootAccountId,
                chatwoot_inbox_id: params.inboxId,
                bot_enabled: NEW_CHANNEL_NOTICE_SETTINGS.botEnabled,
                off_hours_notice_enabled: NEW_CHANNEL_NOTICE_SETTINGS.offHoursNoticeEnabled,
                bot_off_notice_enabled: NEW_CHANNEL_NOTICE_SETTINGS.botOffNoticeEnabled,
                updated_at: new Date().toISOString(),
                updated_by: params.userId,
            }, { onConflict: "organization_id,chatwoot_account_id,chatwoot_inbox_id", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
    } catch (error) {
        console.error("[channel-bot] no se pudo sembrar los ajustes del canal nuevo", {
            organizationId: params.organizationId,
            inboxId: params.inboxId,
            message: error instanceof Error ? error.message : String(error),
        });
    }
};

// ---------------------------------------------------------------------------------------------
// Invitación a WhatsApp del canal «Sitio web» (2026-12-15, migración 20261215140000).
// ---------------------------------------------------------------------------------------------
const INVITE_COLUMNS = "chatwoot_inbox_id, website_whatsapp_invite_enabled, website_whatsapp_invite_message, website_whatsapp_invite_url";

/** La invitación de UN canal. Sin fila, o ante un error de lectura, está apagada (no se manda nada). */
export const loadWebsiteWhatsAppInvite = async (
    supabase: SupabaseClient<Database>,
    organizationId: string,
    chatwootAccountId: number,
    inboxId: number | null,
): Promise<WebsiteWhatsAppInvite | null> => {
    if (!inboxId) return null;
    const { data, error } = await (supabase as unknown as LooseClient)
        .from("organization_channel_bot_settings")
        .select(INVITE_COLUMNS)
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId)
        .eq("chatwoot_inbox_id", inboxId)
        .maybeSingle();
    if (error) {
        console.error("[channel-bot] no se pudo leer la invitación a WhatsApp del canal; no se manda", {
            organizationId,
            inboxId,
            message: error.message,
        });
        return null;
    }
    return resolveWebsiteWhatsAppInvite(data);
};

/** La invitación de todos los canales con fila, para pintar la lista de Canales. */
export const loadWebsiteWhatsAppInvitesByInbox = async (
    supabase: SupabaseClient<Database>,
    organizationId: string,
    chatwootAccountId: number,
): Promise<Map<number, WebsiteWhatsAppInvite>> => {
    const { data, error } = await (supabase as unknown as LooseClient)
        .from("organization_channel_bot_settings")
        .select(INVITE_COLUMNS)
        .eq("organization_id", organizationId)
        .eq("chatwoot_account_id", chatwootAccountId);
    if (error) throw error;
    const byInbox = new Map<number, WebsiteWhatsAppInvite>();
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
        byInbox.set(Number(row.chatwoot_inbox_id), resolveWebsiteWhatsAppInvite(row));
    }
    return byInbox;
};

/** ¿El evento viene de un chat de sitio web? Sin dato de canal en el evento se acepta: solo ese canal tiene invitación. */
export const isWebWidgetEvent = (body: unknown): boolean => {
    const root = asRecord(body);
    const channel = asRecord(root.conversation).channel ?? root.channel ?? asRecord(root.inbox).channel_type;
    if (typeof channel !== "string" || !channel) return true;
    const normalized = channel.toLowerCase();
    return normalized.includes("webwidget") || normalized.includes("web_widget");
};

/**
 * Manda la invitación a WhatsApp al primer mensaje de una conversación del canal Sitio web.
 *
 * Una sola vez por conversación (`claim_website_whatsapp_invite` la reserva antes de enviar y descarta
 * las conversaciones que ya tenían mensajes). Nunca lanza: un fallo de la invitación no debe hacer que
 * Chatwoot reintente todo el webhook de sincronización.
 */
export const sendWebsiteWhatsAppInvite = async (
    supabase: SupabaseClient<Database>,
    params: {
        organizationId: string;
        chatwootAccountId: number;
        conversationId: number | null;
        inboxId: number | null;
        messageId: number | null;
        invite: WebsiteWhatsAppInvite | null;
        access: ChatwootSendAccess | null;
    },
): Promise<"sent" | "skipped" | "failed"> => {
    const { organizationId, chatwootAccountId, conversationId, inboxId, messageId, invite, access } = params;
    const content = buildWebsiteInviteMessage(invite);
    if (!content || !conversationId || !access) return "skipped";
    const store = supabase as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
        from: (table: string) => any; // deno-lint-ignore no-explicit-any
    };
    let claimId: string | null = null;
    try {
        const { data, error } = await store.rpc("claim_website_whatsapp_invite", {
            p_organization_id: organizationId,
            p_chatwoot_account_id: chatwootAccountId,
            p_conversation_id: conversationId,
            p_inbox_id: inboxId,
            p_message_id: messageId,
        });
        if (error) throw new Error(error.message);
        claimId = typeof data === "string" && data ? data : null;
        if (!claimId) return "skipped";

        const response = await fetch(
            `${access.baseUrl.replace(/\/+$/, "")}/api/v1/accounts/${access.accountId}/conversations/${conversationId}/messages`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json", api_access_token: access.apiToken },
                body: JSON.stringify({ content, message_type: "outgoing", private: false }),
                signal: AbortSignal.timeout(8000),
            },
        );
        await store.from("website_whatsapp_invites")
            .update({ status: response.ok ? "sent" : "failed", detail: response.ok ? null : `HTTP ${response.status}` })
            .eq("id", claimId);
        return response.ok ? "sent" : "failed";
    } catch (error) {
        console.error("[channel-bot] no se pudo mandar la invitación a WhatsApp", {
            organizationId,
            conversationId,
            message: error instanceof Error ? error.message : String(error),
        });
        if (claimId) {
            try {
                await store.from("website_whatsapp_invites")
                    .update({ status: "failed", detail: error instanceof Error ? error.message.slice(0, 300) : "error" })
                    .eq("id", claimId);
            } catch { /* la invitación ya falló; nada más que hacer */ }
        }
        return "failed";
    }
};
