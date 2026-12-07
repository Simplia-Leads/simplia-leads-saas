/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { N8N_BOT_WEBHOOK_BASE_URLS, withIntegrationToken } from "./n8n-bot-webhook.ts";

type DeliveryRow = {
    id: string;
    organization_id: string;
    workflow_key: "appointments" | "meetings";
    payload: Record<string, unknown>;
    attempts: number;
    /** «Reentregado: …» cuando claim_bot_event_deliveries rescató un evento que n8n aceptó y nunca ejecutó. */
    last_error?: string | null;
};

/** Lo que pone claim_bot_event_deliveries al reentregar (migración 20261207120000). Se conserva al entregar. */
export const REDELIVERY_MARK = "Reentregado: n8n aceptó el evento y nunca empezó la ejecución.";

export type BotDeliveryDrainResult = {
    claimed: number;
    delivered: number;
    retried: number;
};

const bytesToHex = (buffer: ArrayBuffer) =>
    Array.from(new Uint8Array(buffer))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");

const signPayload = async (secret: string, timestamp: string, rawBody: string) => {
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );
    const digest = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(`${timestamp}.${rawBody}`),
    );
    return `sha256=${bytesToHex(digest)}`;
};

const errorMessage = (error: unknown) =>
    error instanceof Error ? error.message : String(error || "Error desconocido");

/**
 * Claims and delivers durable Chatwoot events. Safe to call concurrently: the
 * claim RPC uses FOR UPDATE SKIP LOCKED and a short lease.
 */
export const drainBotEventDeliveries = async (
    supabase: SupabaseClient<any>,
    deliveryId: string | null = null,
    limit = 10,
): Promise<BotDeliveryDrainResult> => {
    const { data, error } = await supabase.rpc("claim_bot_event_deliveries", {
        p_delivery_id: deliveryId,
        p_limit: limit,
    });
    if (error) throw error;

    const rows = (data || []) as DeliveryRow[];
    const result: BotDeliveryDrainResult = { claimed: rows.length, delivered: 0, retried: 0 };

    for (const row of rows) {
        try {
            const [{ data: mapping, error: mappingError }, { data: botSecret, error: secretError }] = await Promise.all([
                supabase
                    .from("organization_chatwoot_accounts")
                    .select("webhook_route_token,bot_delivery_mode")
                    .eq("organization_id", row.organization_id)
                    .single(),
                supabase.rpc("get_organization_secret", {
                    p_organization_id: row.organization_id,
                    p_secret_key: "chatwoot_bot_webhook_secret",
                }),
            ]);
            if (mappingError) throw mappingError;
            if (secretError) throw secretError;
            if (mapping?.bot_delivery_mode !== "durable") throw new Error("La entrega durable no está activa para el negocio.");
            if (!mapping?.webhook_route_token) throw new Error("El negocio no tiene webhook_route_token.");
            if (!botSecret) throw new Error("El negocio no tiene chatwoot_bot_webhook_secret.");

            const baseUrl = N8N_BOT_WEBHOOK_BASE_URLS[row.workflow_key];
            if (!baseUrl) throw new Error(`Workflow desconocido: ${row.workflow_key}`);

            const rawBody = JSON.stringify(row.payload);
            const timestamp = String(Math.floor(Date.now() / 1000));
            const signature = await signPayload(String(botSecret), timestamp, rawBody);
            const response = await fetch(withIntegrationToken(baseUrl, String(mapping.webhook_route_token)), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-chatwoot-signature": signature,
                    "x-chatwoot-timestamp": timestamp,
                    "x-simplia-delivery-id": row.id,
                },
                body: rawBody,
                signal: AbortSignal.timeout(15_000),
            });
            if (!response.ok) {
                const preview = (await response.text().catch(() => "")).slice(0, 160);
                throw Object.assign(new Error(`n8n HTTP ${response.status}${preview ? `: ${preview}` : ""}`), {
                    httpStatus: response.status,
                });
            }

            const { error: deliveredError } = await supabase
                .from("bot_event_deliveries")
                .update({
                    status: "delivered",
                    delivered_at: new Date().toISOString(),
                    lease_until: null,
                    // Una reentrega deja su rastro: es la única señal de que n8n perdió una ejecución.
                    last_error: row.last_error === REDELIVERY_MARK ? REDELIVERY_MARK : null,
                    last_http_status: response.status,
                    updated_at: new Date().toISOString(),
                })
                .eq("id", row.id);
            if (deliveredError) throw deliveredError;
            result.delivered += 1;
        } catch (error) {
            const attempts = Math.max(1, Number(row.attempts || 1));
            const delaySeconds = Math.min(900, 15 * (2 ** Math.min(attempts - 1, 6)));
            const nextAttempt = new Date(Date.now() + delaySeconds * 1000).toISOString();
            const status = Number((error as { httpStatus?: number } | null)?.httpStatus || 0) || null;
            const { error: retryError } = await supabase
                .from("bot_event_deliveries")
                .update({
                    status: "pending",
                    next_attempt_at: nextAttempt,
                    lease_until: null,
                    last_error: errorMessage(error).slice(0, 1000),
                    last_http_status: status,
                    updated_at: new Date().toISOString(),
                })
                .eq("id", row.id);
            if (retryError) console.error("No se pudo reprogramar la entrega del bot", row.id, retryError);
            result.retried += 1;
        }
    }

    return result;
};

