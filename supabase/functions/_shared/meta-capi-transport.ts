// Envio a la Graph API de Meta y registro del intento en `cw.meta_capi_events`.
// Compartido por `meta-capi` (clic en el dashboard) y `meta-capi-sweeper` (cron), para que
// los dos caminos registren lo mismo y clasifiquen los errores igual.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { cleanText } from "./meta-capi-payload.ts";

type UnknownRecord = Record<string, any>;

export const normalizeVersion = (value: unknown) => {
    const version = cleanText(value || "v20.0");
    return version.startsWith("v") ? version : `v${version}`;
};

export const normalizeAccessToken = (value: unknown) =>
    cleanText(value).replace(/^Bearer\s+/i, "").trim();

// Meta rechaza con este subcodigo los eventos de mas de 7 dias. No es un fallo del envio:
// la fila no debe reintentarse.
export const META_TOO_OLD_SUBCODE = 2804003;

export const isTooOldMetaError = (value: unknown) => {
    const text = cleanText(typeof value === "string" ? value : JSON.stringify(value ?? ""));
    return text.includes(String(META_TOO_OLD_SUBCODE)) || /demasiado antigua|too old/i.test(text);
};

// `datasetOverride` existe porque los eventos de mensajeria van al dataset vinculado a la
// cuenta de WhatsApp Business, que no es el mismo que el dataset web de la configuracion.
export const sendPayloadToMeta = async (
    config: UnknownRecord,
    payload: UnknownRecord,
    datasetOverride?: unknown,
) => {
    const version = normalizeVersion(config.graph_version);
    const datasetId = cleanText(datasetOverride) || cleanText(config.dataset_id);
    const token = normalizeAccessToken(config.access_token);
    const url = new URL(`https://graph.facebook.com/${version}/${datasetId}/events`);
    url.searchParams.set("access_token", token);

    const response = await fetch(url.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
    });

    const text = await response.text();
    const body = text ? JSON.parse(text) : {};
    if (!response.ok) {
        throw new Error(`Meta CAPI falló: ${response.status} ${text.slice(0, 700)}`);
    }
    return body;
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
