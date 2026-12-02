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
