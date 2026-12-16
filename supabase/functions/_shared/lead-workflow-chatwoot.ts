/**
 * Lo que `lead-workflow-api` lee y escribe en Chatwoot: el estado vivo de una conversación, UNA etiqueta explícita,
 * el espejo `en_historial`, «Seguimiento manual» (`agente`) y resolver o reabrir la conversación.
 *
 * Las etiquetas y los atributos de una persona no pasan por la política del asistente (`label-policy.ts`): cada
 * acción elige la suya. Las etiquetas que el negocio creó por su cuenta se conservan detrás de la nueva, porque
 * `POST /labels` reemplaza el conjunto entero.
 */
import type { ChatwootConversationAccess } from "./bot-labels.ts";
import { readEnHistorial } from "./label-policy.ts";
import { withExplicitLabel } from "./lead-workflow-rules.ts";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value);

const TIMEOUT_MS = 10_000;

export interface LiveConversation {
    labels: string[];
    enHistorial: boolean;
    /** `open`, `resolved`, `pending` o `snoozed`. */
    status: string;
    contactId: number | null;
    /** Los atributos de contacto que Chatwoot ya trae en la conversación (`meta.sender.custom_attributes`). */
    contactAttributes: UnknownRecord;
}

const base = (access: ChatwootConversationAccess) => `${access.baseUrl}/api/v1/accounts/${access.accountId}`;
const headers = (access: ChatwootConversationAccess) => ({ api_access_token: access.apiToken, "content-type": "application/json" });

const call = async (
    access: ChatwootConversationAccess,
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: unknown,
): Promise<unknown> => {
    const response = await fetch(`${base(access)}${path}`, {
        method,
        headers: headers(access),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Chatwoot rechazó ${method} ${path.replace(/\/\d+/g, "/{id}")} (HTTP ${response.status}).`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
};

export const readLiveConversation = async (
    access: ChatwootConversationAccess,
    conversationId: string,
): Promise<LiveConversation | null> => {
    const response = await fetch(`${base(access)}/conversations/${encodeURIComponent(conversationId)}`, {
        headers: headers(access),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Chatwoot rechazó la lectura de la conversación (HTTP ${response.status}).`);
    const conversation = await response.json() as UnknownRecord;
    const sender = isRecord(conversation.meta) && isRecord(conversation.meta.sender) ? conversation.meta.sender : {};
    const contactId = Number(sender.id);
    return {
        labels: (Array.isArray(conversation.labels) ? conversation.labels : [])
            .filter((value: unknown): value is string => typeof value === "string"),
        enHistorial: readEnHistorial(conversation.custom_attributes),
        status: typeof conversation.status === "string" ? conversation.status : "open",
        contactId: Number.isFinite(contactId) && contactId > 0 ? contactId : null,
        contactAttributes: isRecord(sender.custom_attributes) ? sender.custom_attributes : {},
    };
};

/** Una sola etiqueta de la política: la nueva, con las del negocio detrás. */
export const writeExplicitLabel = async (
    access: ChatwootConversationAccess,
    conversationId: string,
    current: readonly string[],
    target: string,
): Promise<string[]> => {
    const labels = withExplicitLabel(current, target);
    await call(access, "POST", `/conversations/${encodeURIComponent(conversationId)}/labels`, { labels });
    return labels;
};

/** Atributos de CONVERSACIÓN (`en_historial`, fechas y montos de una cita o una venta). */
export const writeConversationAttributes = async (
    access: ChatwootConversationAccess,
    conversationId: string,
    attributes: UnknownRecord,
): Promise<void> => {
    if (!Object.keys(attributes).length) return;
    await call(access, "POST", `/conversations/${encodeURIComponent(conversationId)}/custom_attributes`, {
        custom_attributes: attributes,
    });
};

/**
 * Atributos de CONTACTO (`agente`, `responsable`). Chatwoot reemplaza `custom_attributes` entero: se mezclan con lo
 * que el contacto ya traía (es lo que hace también el reparto, `reflectAdvisorInChatwoot`).
 */
export const writeContactAttributes = async (
    access: ChatwootConversationAccess,
    contactId: number,
    current: UnknownRecord,
    patch: UnknownRecord,
): Promise<UnknownRecord> => {
    if (!Object.keys(patch).length) return current;
    const next = { ...current, ...patch };
    await call(access, "PUT", `/contacts/${contactId}`, { custom_attributes: next });
    return next;
};

export const setConversationStatus = async (
    access: ChatwootConversationAccess,
    conversationId: string,
    status: "resolved" | "open",
): Promise<void> => {
    await call(access, "POST", `/conversations/${encodeURIComponent(conversationId)}/toggle_status`, { status });
};

export interface SnapshotRow {
    labels?: unknown;
    custom_attributes?: unknown;
    contact_custom_attributes?: unknown;
    conversation_custom_attributes?: unknown;
    meta?: unknown;
}

export interface SnapshotPatch {
    labels: string[];
    conversation: UnknownRecord;
    contact: UnknownRecord;
}

/**
 * La fila de `cw.conversations_current_v2` se refresca por webhook en segundos. Para que la bandeja cambie al
 * instante se parchea aquí, con la MISMA regla que `buildPatchedConversationAttributes` del navegador: el lead
 * lee tres fuentes (snapshot < contacto < conversación) y escribir solo `custom_attributes` no se ve, porque la
 * copia vieja de las otras gana. Se parcha cada fuente que la fila YA traía y ninguna que no traía.
 */
export const buildSnapshotUpdate = (row: SnapshotRow, patch: SnapshotPatch): UnknownRecord => {
    const update: UnknownRecord = {
        labels: patch.labels,
        custom_attributes: {
            ...(isRecord(row.custom_attributes) ? row.custom_attributes : {}),
            ...patch.contact,
            ...patch.conversation,
        },
    };
    if (isRecord(row.contact_custom_attributes)) {
        update.contact_custom_attributes = { ...row.contact_custom_attributes, ...patch.contact };
    }
    if (isRecord(row.conversation_custom_attributes)) {
        update.conversation_custom_attributes = { ...row.conversation_custom_attributes, ...patch.conversation };
    }
    if (isRecord(row.meta) && isRecord(row.meta.sender)) {
        update.meta = {
            ...row.meta,
            sender: {
                ...row.meta.sender,
                custom_attributes: {
                    ...(isRecord(row.meta.sender.custom_attributes) ? row.meta.sender.custom_attributes : {}),
                    ...patch.contact,
                },
            },
        };
    }
    if (typeof patch.contact.agente === "boolean") update.agente = patch.contact.agente;
    return update;
};
