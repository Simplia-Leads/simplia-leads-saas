// Envio a la Graph API de Meta y registro del intento en `cw.meta_capi_events`.
// Compartido por `meta-capi` (clic en el dashboard) y `meta-capi-sweeper` (cron), para que
// los dos caminos registren lo mismo y clasifiquen los errores igual.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { cleanText } from "./meta-capi-payload.ts";
import { describeMetaCapiError } from "./meta-capi-errors.ts";

type UnknownRecord = Record<string, any>;

export const normalizeVersion = (value: unknown) => {
    const version = cleanText(value || "v20.0");
    return version.startsWith("v") ? version : `v${version}`;
};

export const normalizeAccessToken = (value: unknown) =>
    cleanText(value).replace(/^Bearer\s+/i, "").trim();

export const resolveMetaDatasetId = (configuredId: unknown, messagingOverride: unknown) =>
    cleanText(messagingOverride) || cleanText(configuredId);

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
    const datasetId = resolveMetaDatasetId(config.dataset_id, datasetOverride);
    if (!datasetId) throw new Error("Falta el ID del conjunto de datos de Meta CAPI.");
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
        throw new Error(describeMetaCapiError(response.status, text));
    }
    if (!(Number(body?.events_received) > 0)) {
        throw new Error("Meta respondió sin registrar el evento. Comprueba el conjunto de datos y repite la prueba.");
    }
    return body;
};

// Un conjunto de datos de mensajeria no se puede crear desde Events Manager: solo existe
// colgado de la cuenta de WhatsApp Business (`POST /{waba-id}/dataset`). Por eso el panel
// pide unicamente el id de la cuenta y el servidor resuelve el dataset: primero pregunta si
// ya hay uno (una cuenta no deberia tener dos) y solo lo crea si no existe.
//
// Devuelve el motivo en texto en vez de lanzar: si el token no tiene el permiso
// `whatsapp_business_management`, guardar la configuracion debe seguir funcionando y el
// negocio queda como estaba, enviando sus eventos de WhatsApp como `chat` al dataset web.
export const ensureMessagingDataset = async (params: {
    graphVersion?: unknown;
    accessToken: unknown;
    whatsappBusinessAccountId: unknown;
}): Promise<{ datasetId: string; created: boolean; error: string }> => {
    const wabaId = cleanText(params.whatsappBusinessAccountId);
    const token = normalizeAccessToken(params.accessToken);
    if (!wabaId) return { datasetId: "", created: false, error: "" };
    if (!token) {
        return { datasetId: "", created: false, error: "Falta el token de acceso de Meta." };
    }

    const version = normalizeVersion(params.graphVersion);
    const base = `https://graph.facebook.com/${version}/${encodeURIComponent(wabaId)}/dataset`;

    const call = async (method: "GET" | "POST") => {
        const url = new URL(base);
        url.searchParams.set("access_token", token);
        const response = await fetch(url.toString(), {
            method,
            headers: { Accept: "application/json" },
        });
        const text = await response.text();
        let body: UnknownRecord = {};
        try {
            body = text ? JSON.parse(text) : {};
        } catch {
            body = { raw: text };
        }
        return { ok: response.ok, body, text };
    };

    try {
        const existing = await call("GET");
        if (existing.ok) {
            const rows = Array.isArray(existing.body?.data) ? existing.body.data : [];
            const found = cleanText(rows[0]?.id);
            if (found) return { datasetId: found, created: false, error: "" };
        } else if (/whatsapp_business_management|permission|#200|#10\b/i.test(existing.text)) {
            // Sin permiso sobre esa cuenta no tiene sentido intentar crear.
            return {
                datasetId: "",
                created: false,
                error: describeDatasetError(existing.text),
            };
        }

        const created = await call("POST");
        const createdId = cleanText(created.body?.id);
        if (created.ok && createdId) return { datasetId: createdId, created: true, error: "" };

        return { datasetId: "", created: false, error: describeDatasetError(created.text) };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { datasetId: "", created: false, error: message.slice(0, 300) };
    }
};

// Los mensajes los lee el dueno del negocio en el panel, no un tecnico: dicen que paso y que
// hacer. Los unicos terminos en ingles son los que va a tener que buscar dentro de Meta.
const describeDatasetError = (text: string) => {
    const raw = cleanText(text).slice(0, 500);
    if (/whatsapp_business_management/i.test(raw)) {
        return "No se pudo activar: al token de Meta le falta el permiso whatsapp_business_management. "
            + "Genera un token nuevo con ese permiso (mira la ayuda del campo) y pegalo aqui arriba. "
            + "Mientras tanto, tus citas y ventas se siguen avisando a Meta como hasta ahora.";
    }
    if (/does not exist|cannot be loaded|#803/i.test(raw)) {
        return "Meta no encontro esa cuenta de WhatsApp. Revisa el numero: se copia desde Meta Business "
            + "Suite, en Configuracion del negocio -> Cuentas de WhatsApp.";
    }
    if (/permission|#200|#10\b/i.test(raw)) {
        return "El token de Meta no tiene permiso sobre esa cuenta de WhatsApp. Asignale la cuenta al "
            + "usuario del sistema con control total y genera el token otra vez.";
    }
    return `Meta no pudo activarlo: ${raw}`;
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
