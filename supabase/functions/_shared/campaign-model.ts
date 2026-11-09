// Copia exacta de src/domain/campaigns/campaignModel.ts (paridad: tests/features/campaignsParity.test.mjs).
/**
 * Campañas puntuales: estados, transiciones, variables, tandas y validación.
 *
 * Dos tipos, según la ventana del canal (`channelWindows.ts`):
 * - `window`   — ventana abierta (‑24 h): texto libre por Chatwoot.
 * - `template` — fuera de ventana (+24 h): plantilla aprobada de WhatsApp por la Graph API.
 *
 * Copia exacta en `supabase/functions/_shared/campaign-model.ts` (paridad:
 * `tests/features/campaignsParity.test.mjs`): la UI muestra qué botones
 * aplican y el servidor rechaza cualquier transición que no esté aquí.
 */

export type CampaignKind = "window" | "template";
export type CampaignAudienceSource = "conversations" | "import";
export type CampaignStatus = "draft" | "scheduled" | "sending" | "paused" | "completed" | "cancelled";
export type CampaignAction = "edit" | "launch" | "pause" | "resume" | "cancel" | "delete";
export type CampaignRecipientStatus = "pending" | "claimed" | "sent" | "failed" | "skipped";
export type CampaignHistoryFilter = "active" | "paused" | "drafts" | "finished" | "deleted";

export const CAMPAIGN_KIND_LABELS: Record<CampaignKind, string> = {
    window: "Ventana abierta",
    template: "Plantilla de WhatsApp",
};

export const CAMPAIGN_AUDIENCE_LABELS: Record<CampaignAudienceSource, string> = {
    conversations: "Leads que ya escribieron",
    import: "Lista importada de Excel",
};

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
    draft: "Borrador",
    scheduled: "Programada",
    sending: "Enviando",
    paused: "Pausada",
    completed: "Terminada",
    cancelled: "Cancelada",
};

export const CAMPAIGN_RECIPIENT_STATUS_LABELS: Record<CampaignRecipientStatus, string> = {
    pending: "En cola",
    claimed: "Enviando",
    sent: "Enviado",
    failed: "Falló",
    skipped: "Omitido",
};

/** Motivos de `campaign_recipients.skip_reason`. */
export const CAMPAIGN_SKIP_REASON_LABELS: Record<string, string> = {
    window_closed: "Su ventana ya había cerrado al llegar su turno",
    suppressed: "Está en la lista de exclusión",
    not_interested: "Marcado como desinteresado",
    conversation_missing: "La conversación ya no existe en Chatwoot",
    campaign_cancelled: "La campaña se canceló antes de su turno",
    template_not_approved: "La plantilla dejó de estar aprobada",
    channel_not_supported: "Su canal no permite este tipo de campaña",
    duplicate: "Número repetido en la lista",
};

const TRANSITIONS: Record<CampaignAction, CampaignStatus[]> = {
    edit: ["draft", "scheduled", "paused"],
    launch: ["draft"],
    pause: ["scheduled", "sending"],
    resume: ["paused"],
    cancel: ["draft", "scheduled", "sending", "paused"],
    // Una campaña enviando se pausa o se cancela primero: borrarla a mitad dejaría envíos sin dueño visible.
    delete: ["draft", "scheduled", "paused", "completed", "cancelled"],
};

export const canApplyCampaignAction = (status: CampaignStatus, action: CampaignAction): boolean =>
    TRANSITIONS[action].includes(status);

/** Estado al que lleva una acción (delete no cambia el estado: marca `deleted_at`). */
export const nextCampaignStatus = (
    status: CampaignStatus,
    action: CampaignAction,
    options: { scheduledAtMs?: number | null; nowMs: number },
): CampaignStatus | null => {
    if (!canApplyCampaignAction(status, action)) return null;
    switch (action) {
        case "launch":
            return options.scheduledAtMs && options.scheduledAtMs > options.nowMs ? "scheduled" : "sending";
        case "pause":
            return "paused";
        case "resume":
            return "sending";
        case "cancel":
            return "cancelled";
        default:
            return status;
    }
};

export const matchesHistoryFilter = (
    campaign: { status: CampaignStatus; deletedAt: string | null },
    filter: CampaignHistoryFilter,
): boolean => {
    if (filter === "deleted") return Boolean(campaign.deletedAt);
    if (campaign.deletedAt) return false;
    if (filter === "active") return campaign.status === "scheduled" || campaign.status === "sending";
    if (filter === "paused") return campaign.status === "paused";
    if (filter === "drafts") return campaign.status === "draft";
    return campaign.status === "completed" || campaign.status === "cancelled";
};

// ---------------------------------------------------------------------------
// Variables
// ---------------------------------------------------------------------------

/** De dónde sale el valor de cada variable de la plantilla. */
export type CampaignVariableSource =
    | { type: "lead_name"; fallback?: string }
    | { type: "column"; column: string; fallback?: string }
    | { type: "fixed"; value: string; fallback?: string };

export type CampaignVariableMapping = Record<string, CampaignVariableSource>;

export interface CampaignRecipientData {
    name: string;
    columns: Record<string, string>;
}

const clean = (value: unknown) => String(value ?? "").trim();

/** Primer nombre, para que «Hola {{nombre}}» no diga «Hola María José Pérez Andrade». */
export const firstName = (fullName: unknown): string => {
    const name = clean(fullName).replace(/\s+/g, " ");
    if (!name || /^\+?\d[\d\s]*$/.test(name)) return "";
    return name.split(" ")[0];
};

export const resolveRecipientVariables = (
    mapping: CampaignVariableMapping,
    recipient: CampaignRecipientData,
): Record<string, string> => {
    const values: Record<string, string> = {};
    for (const [key, source] of Object.entries(mapping || {})) {
        let value = "";
        if (source.type === "lead_name") value = firstName(recipient.name);
        else if (source.type === "column") value = clean(recipient.columns?.[source.column]);
        else if (source.type === "fixed") value = clean(source.value);
        values[key] = value || clean(source.fallback);
    }
    return values;
};

/** Variables sin fuente, o cuya fuente fija o de columna está vacía. */
export const findUnmappedVariables = (keys: string[], mapping: CampaignVariableMapping): string[] =>
    keys.filter((key) => {
        const source = mapping?.[key];
        if (!source) return true;
        if (source.type === "fixed") return !clean(source.value);
        if (source.type === "column") return !clean(source.column);
        return false;
    });

/** Mensaje de una campaña con ventana abierta: solo admite `{{nombre}}`. */
export const WINDOW_MESSAGE_TOKENS = [{ key: "nombre", label: "Nombre del lead" }] as const;

export const renderWindowMessage = (text: string, leadName: unknown): string => {
    const name = firstName(leadName);
    const rendered = String(text ?? "").replace(/\{\{\s*nombre\s*\}\}/g, name);
    if (name) return rendered.trim();
    // Sin nombre, «Hola {{nombre}}, …» queda «Hola, …» y no «Hola , …».
    return rendered.replace(/[ \t]+([,.!?;:])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
};

// ---------------------------------------------------------------------------
// Tandas y límites
// ---------------------------------------------------------------------------

export interface CampaignLimits {
    maxRecipientsPerCampaign: number;
    maxImportRows: number;
    maxActiveCampaigns: number;
    maxBatchSize: number;
    minBatchIntervalMinutes: number;
    maxBatchIntervalMinutes: number;
    maxWindowMessageLength: number;
}

/** Valores por defecto; el servidor los sobrescribe con `billing_settings.campaign_limits`. */
export const DEFAULT_CAMPAIGN_LIMITS: CampaignLimits = {
    maxRecipientsPerCampaign: 5000,
    maxImportRows: 5000,
    maxActiveCampaigns: 5,
    maxBatchSize: 500,
    minBatchIntervalMinutes: 5,
    maxBatchIntervalMinutes: 1440,
    maxWindowMessageLength: 2000,
};

export const resolveCampaignLimits = (raw: unknown): CampaignLimits => {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const pick = (key: keyof CampaignLimits) => {
        const value = Number(source[key]);
        return Number.isFinite(value) && value > 0 ? Math.trunc(value) : DEFAULT_CAMPAIGN_LIMITS[key];
    };
    return {
        maxRecipientsPerCampaign: pick("maxRecipientsPerCampaign"),
        maxImportRows: pick("maxImportRows"),
        maxActiveCampaigns: pick("maxActiveCampaigns"),
        maxBatchSize: pick("maxBatchSize"),
        minBatchIntervalMinutes: pick("minBatchIntervalMinutes"),
        maxBatchIntervalMinutes: pick("maxBatchIntervalMinutes"),
        maxWindowMessageLength: pick("maxWindowMessageLength"),
    };
};

export interface CampaignBatchPlan {
    batches: number;
    /** Minutos desde el inicio hasta que sale la última tanda. */
    lastBatchOffsetMinutes: number;
}

export const planCampaignBatches = (total: number, batchSize: number, intervalMinutes: number): CampaignBatchPlan => {
    const size = Math.max(1, Math.trunc(batchSize) || 1);
    const batches = total > 0 ? Math.ceil(total / size) : 0;
    return { batches, lastBatchOffsetMinutes: Math.max(0, batches - 1) * Math.max(0, Math.trunc(intervalMinutes) || 0) };
};

export interface CampaignDraftInput {
    name: string;
    kind: CampaignKind;
    audienceSource: CampaignAudienceSource;
    messageText: string;
    templateId: string | null;
    templateVariableKeys: string[];
    variableMapping: CampaignVariableMapping;
    batchSize: number;
    batchIntervalMinutes: number;
    scheduledAtMs: number | null;
}

export const validateCampaignDraft = (
    draft: CampaignDraftInput,
    limits: CampaignLimits,
    nowMs: number,
): string[] => {
    const errors: string[] = [];
    const name = clean(draft.name);
    if (!name) errors.push("Ponle un nombre a la campaña.");
    if (name.length > 120) errors.push("El nombre no puede pasar de 120 caracteres.");

    if (draft.kind === "window") {
        if (draft.audienceSource !== "conversations") {
            errors.push("Una campaña con ventana abierta solo puede escribir a leads que ya escribieron.");
        }
        const message = clean(draft.messageText);
        if (!message) errors.push("Escribe el mensaje.");
        if (message.length > limits.maxWindowMessageLength) {
            errors.push(`El mensaje no puede pasar de ${limits.maxWindowMessageLength} caracteres.`);
        }
        const unknownTokens = [...String(draft.messageText ?? "").matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)]
            .map((match) => match[1])
            .filter((token) => token !== "nombre");
        if (unknownTokens.length > 0) {
            errors.push(`Este mensaje solo admite {{nombre}}; quita ${unknownTokens.map((token) => `{{${token}}}`).join(", ")}.`);
        }
    } else {
        if (!clean(draft.templateId)) errors.push("Elige una plantilla aprobada.");
        const missing = findUnmappedVariables(draft.templateVariableKeys || [], draft.variableMapping || {});
        if (missing.length > 0) {
            errors.push(`Indica de dónde sale ${missing.map((key) => `{{${key}}}`).join(", ")}.`);
        }
    }

    const batchSize = Math.trunc(Number(draft.batchSize));
    if (!Number.isFinite(batchSize) || batchSize < 1 || batchSize > limits.maxBatchSize) {
        errors.push(`Cada tanda debe tener entre 1 y ${limits.maxBatchSize} mensajes.`);
    }
    const interval = Math.trunc(Number(draft.batchIntervalMinutes));
    if (!Number.isFinite(interval) || interval < limits.minBatchIntervalMinutes || interval > limits.maxBatchIntervalMinutes) {
        errors.push(
            `Entre tandas deben pasar entre ${limits.minBatchIntervalMinutes} y ${limits.maxBatchIntervalMinutes} minutos.`,
        );
    }
    if (draft.scheduledAtMs !== null && draft.scheduledAtMs !== undefined) {
        if (!Number.isFinite(draft.scheduledAtMs)) errors.push("La fecha programada no es válida.");
        else if (draft.scheduledAtMs < nowMs - 60_000) errors.push("La fecha programada ya pasó.");
        else if (draft.scheduledAtMs > nowMs + 60 * 86_400_000) errors.push("Solo se puede programar hasta 60 días adelante.");
    }
    return errors;
};
