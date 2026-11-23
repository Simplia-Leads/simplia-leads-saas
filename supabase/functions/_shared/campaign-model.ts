// Copia exacta de src/domain/campaigns/campaignModel.ts (paridad: tests/features/campaignsParity.test.mjs).
/**
 * Campañas puntuales: estados, transiciones, variables, tandas y validación.
 *
 * Tres tipos:
 * - `window`   — ventana abierta (‑24 h): texto libre por Chatwoot (`channelWindows.ts`).
 * - `template` — fuera de ventana (+24 h): plantilla aprobada de WhatsApp por la Graph API.
 * - `email`    — correo desde el Gmail o Microsoft 365 del propio negocio, con una
 *                plantilla por bloques (`emailTemplate.ts`, docs/campaigns/CAMPANAS_POR_CORREO.md).
 *
 * Copia exacta en `supabase/functions/_shared/campaign-model.ts` (paridad:
 * `tests/features/campaignsParity.test.mjs`): la UI muestra qué botones
 * aplican y el servidor rechaza cualquier transición que no esté aquí.
 * Sin imports a propósito: la copia Deno tiene que ser idéntica byte a byte.
 */

export type CampaignKind = "window" | "template" | "email";
export type CampaignAudienceSource = "conversations" | "import";
export type CampaignStatus = "draft" | "scheduled" | "sending" | "paused" | "completed" | "cancelled";
export type CampaignAction = "edit" | "launch" | "pause" | "resume" | "cancel" | "delete";
export type CampaignRecipientStatus = "pending" | "claimed" | "sent" | "failed" | "skipped";
export type CampaignHistoryFilter = "active" | "paused" | "drafts" | "finished" | "deleted";

export const CAMPAIGN_KIND_LABELS: Record<CampaignKind, string> = {
    window: "Ventana abierta",
    template: "Plantilla de WhatsApp",
    email: "Correo",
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
    missing_variable: "Le faltaba un dato de la plantilla y la campaña pide no enviarle en ese caso",
    no_email: "No tiene correo",
    invalid_address: "Su correo no es válido o el proveedor lo rechazó",
    unsubscribed: "Se dio de baja de tus correos",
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

/**
 * Datos del lead que una plantilla puede usar. Se toman de Chatwoot (columnas y
 * atributos que llena el asistente) al lanzar la campaña y quedan congelados en
 * `campaign_recipients.source_data.__lead` (SQL: `public.campaign_lead_fields`).
 * Solo existen para «Leads que ya escribieron»; una lista de Excel usa sus columnas.
 */
export type CampaignLeadField = "producto" | "ciudad" | "fecha_cita" | "hora_cita" | "sede";

export const CAMPAIGN_LEAD_FIELDS: ReadonlyArray<{ key: CampaignLeadField; label: string }> = [
    { key: "producto", label: "Producto o servicio que le interesa" },
    { key: "ciudad", label: "Ciudad" },
    { key: "fecha_cita", label: "Fecha de su cita" },
    { key: "hora_cita", label: "Hora de su cita" },
    { key: "sede", label: "Sede o agencia" },
];

export const isCampaignLeadField = (value: unknown): value is CampaignLeadField =>
    CAMPAIGN_LEAD_FIELDS.some((field) => field.key === value);

/**
 * Qué hacer si a una persona le falta el dato:
 * - `fallback` — usar el texto de respaldo (obligatorio escribirlo).
 * - `skip`     — no enviarle (queda «Omitido: missing_variable»).
 * Meta rechaza un parámetro vacío, así que nunca se envía un hueco.
 */
export type CampaignMissingPolicy = "fallback" | "skip";

/** De dónde sale el valor de cada variable de la plantilla. */
export type CampaignVariableSource =
    | { type: "lead_name"; fallback?: string; ifMissing?: CampaignMissingPolicy }
    | { type: "lead_field"; field: CampaignLeadField; fallback?: string; ifMissing?: CampaignMissingPolicy }
    | { type: "column"; column: string; fallback?: string; ifMissing?: CampaignMissingPolicy }
    | { type: "fixed"; value: string; fallback?: string };

export type CampaignVariableMapping = Record<string, CampaignVariableSource>;

export interface CampaignRecipientData {
    name: string;
    columns: Record<string, string>;
    leadFields?: Partial<Record<CampaignLeadField, string>>;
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
        else if (source.type === "lead_field") value = clean(recipient.leadFields?.[source.field]);
        else if (source.type === "column") value = clean(recipient.columns?.[source.column]);
        else if (source.type === "fixed") value = clean(source.value);
        const usesFallback = source.type === "fixed" || source.ifMissing !== "skip";
        values[key] = value || (usesFallback ? clean(source.fallback) : "");
    }
    return values;
};

/**
 * Variables que quedaron vacías para esta persona. El worker no le envía si
 * hay alguna: Meta rechaza un parámetro vacío y un guion («Hola -,») se ve roto.
 */
export const findMissingRecipientValues = (keys: string[], values: Record<string, string>): string[] =>
    keys.filter((key) => !clean(values[key]));

/** Variables sin fuente, o cuya fuente fija, de columna o de dato del lead está incompleta. */
export const findUnmappedVariables = (keys: string[], mapping: CampaignVariableMapping): string[] =>
    keys.filter((key) => {
        const source = mapping?.[key];
        if (!source) return true;
        if (source.type === "fixed") return !clean(source.value);
        if (source.type === "column") return !clean(source.column);
        if (source.type === "lead_field") return !isCampaignLeadField(source.field);
        return false;
    });

/** Variables que pueden faltarle a alguien y no dicen qué hacer: ni respaldo ni «no enviarle». */
export const findVariablesWithoutMissingPolicy = (keys: string[], mapping: CampaignVariableMapping): string[] =>
    keys.filter((key) => {
        const source = mapping?.[key];
        if (!source || source.type === "fixed") return false;
        return source.ifMissing !== "skip" && !clean(source.fallback);
    });

const normalizeKey = (value: string) => clean(value).toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

const SUGGESTED_LEAD_FIELDS: Record<string, CampaignLeadField> = {
    producto: "producto", servicio: "producto", producto_o_servicio: "producto", producto_interes: "producto",
    ciudad: "ciudad", fecha: "fecha_cita", fecha_cita: "fecha_cita", hora: "hora_cita", hora_cita: "hora_cita",
    sede: "sede", agencia: "sede", sucursal: "sede",
};

const NAME_KEYS = new Set(["nombre", "name", "cliente", "primer_nombre", "first_name", "nombre_cliente"]);
const BUSINESS_KEYS = new Set(["negocio", "empresa", "nombre_negocio", "nombre_empresa"]);

/**
 * Fuente sugerida al elegir la plantilla, según el nombre de la variable:
 * «{{nombre}}» → nombre de la persona; «{{producto}}» → su producto (o la
 * columna del Excel que se llame igual); «{{negocio}}» → el nombre del negocio
 * como texto fijo, si se conoce. Sin sugerencia, queda por elegir.
 */
export const suggestVariableSource = (
    key: string,
    audienceSource: CampaignAudienceSource,
    columns: string[],
    context: { businessName?: string } = {},
): CampaignVariableSource | null => {
    const normalized = normalizeKey(key);
    if (audienceSource === "import") {
        const column = columns.find((item) => normalizeKey(item) === normalized);
        if (column) return { type: "column", column, fallback: "" };
    }
    if (NAME_KEYS.has(normalized)) return { type: "lead_name", fallback: "" };
    if (BUSINESS_KEYS.has(normalized) && clean(context.businessName)) return { type: "fixed", value: clean(context.businessName) };
    const field = SUGGESTED_LEAD_FIELDS[normalized];
    if (field && audienceSource === "conversations") return { type: "lead_field", field, fallback: "" };
    return null;
};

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
    /** Variables de la plantilla elegida (de WhatsApp o de correo). */
    templateVariableKeys: string[];
    variableMapping: CampaignVariableMapping;
    batchSize: number;
    batchIntervalMinutes: number;
    scheduledAtMs: number | null;
    /** Solo `email`: plantilla de correo, nombre visible del remitente y «Responder a». */
    emailTemplateId?: string | null;
    senderName?: string;
    replyTo?: string;
}

export const EMAIL_SENDER_NAME_MAX = 80;

/**
 * Nombre visible del remitente («Clínica Buena Vida <cuenta@…>»). Sin saltos de
 * línea, comillas ni < > : van en el encabezado From y abrirían una inyección.
 */
export const validateSenderName = (value: unknown): string | null => {
    const name = clean(value);
    if (!name) return "Escribe el nombre que verán como remitente.";
    if (name.length > EMAIL_SENDER_NAME_MAX) return `El nombre del remitente admite hasta ${EMAIL_SENDER_NAME_MAX} caracteres.`;
    if (/[\r\n"<>\\]/.test(name)) return "El nombre del remitente no puede tener comillas, < > ni saltos de línea.";
    return null;
};

/** Comprobación simple de «Responder a»; el servidor normaliza con email-address.ts. */
const looksLikeEmail = (value: string) => /^[^\s@<>"(),;:]{1,64}@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]{2,}$/.test(value);

const validateTemplateMapping = (draft: CampaignDraftInput, errors: string[]) => {
    const missing = findUnmappedVariables(draft.templateVariableKeys || [], draft.variableMapping || {});
    if (missing.length > 0) {
        errors.push(`Indica de dónde sale ${missing.map((key) => `{{${key}}}`).join(", ")}.`);
    }
    const withoutPolicy = findVariablesWithoutMissingPolicy(draft.templateVariableKeys || [], draft.variableMapping || {});
    if (withoutPolicy.length > 0) {
        errors.push(
            `Para ${withoutPolicy.map((key) => `{{${key}}}`).join(", ")}: escribe qué poner si una persona no tiene ese dato, o elige «No enviarle».`,
        );
    }
    const leadFieldOnImport = Object.entries(draft.variableMapping || {})
        .filter(([key, source]) => (draft.templateVariableKeys || []).includes(key) && source.type === "lead_field");
    if (draft.audienceSource === "import" && leadFieldOnImport.length > 0) {
        errors.push("Una lista de Excel no tiene datos del lead de Chatwoot: usa una columna del archivo o un texto fijo.");
    }
};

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
    } else if (draft.kind === "email") {
        if (!clean(draft.emailTemplateId)) errors.push("Elige una plantilla de correo.");
        const senderError = validateSenderName(draft.senderName);
        if (senderError) errors.push(senderError);
        const replyTo = clean(draft.replyTo);
        if (replyTo && !looksLikeEmail(replyTo)) errors.push("«Responder a» debe ser un correo válido, o déjalo vacío.");
        validateTemplateMapping(draft, errors);
    } else {
        if (!clean(draft.templateId)) errors.push("Elige una plantilla aprobada.");
        validateTemplateMapping(draft, errors);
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
