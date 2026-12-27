// API de campañas puntuales (/campanas): cuenta de WhatsApp Cloud, plantillas de
// Meta, campañas con ventana abierta (‑24 h) y con plantilla (+24 h), campañas
// por correo desde el buzón del negocio (email-campaigns.ts) e importación de
// Excel. Docs: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md y
// docs/campaigns/CAMPANAS_POR_CORREO.md
//
// La UI LEE directo por PostgREST (RLS `can_access_organization_data`); todo lo
// que escribe pasa por aquí, que valida rol, plan, transiciones y límites.
// El envío lo hace `campaign-dispatch-worker`; esta función nunca envía.
//
// El negocio sale de la sesión (`resolveRequestOrganization`), nunca del body.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { toJson } from "../_shared/db-typing.ts";
import { auditedAction } from "../_shared/organization-action-log.ts";
import { isTrialOrganization } from "../_shared/plan-tier.ts";
import { hasOperationalOrganizationAccess, resolveRequestOrganization } from "../_shared/request-organization.ts";
import { inferCallingCode, normalizePhoneE164 } from "../_shared/phone.ts";
import {
    buildMetaTemplateDefinition,
    extractTemplateVariableKeys,
    normalizeTemplateStatus,
    parseMetaTemplate,
    resolveParameterFormat,
    validateTemplateDraft,
    type WhatsappTemplateButton,
    type WhatsappTemplateCategory,
    type WhatsappTemplateDraft,
    type WhatsappTemplateVariable,
} from "../_shared/whatsapp-template.ts";
import {
    type CampaignAction,
    type CampaignAudienceSource,
    type CampaignKind,
    type CampaignLimits,
    type CampaignStatus,
    type CampaignVariableMapping,
    canApplyCampaignAction,
    nextCampaignStatus,
    resolveCampaignLimits,
    validateCampaignDraft,
} from "../_shared/campaign-model.ts";
import {
    createMessageTemplate,
    deleteMessageTemplate,
    editMessageTemplate,
    getMessageTemplate,
    getPhoneNumberInfo,
    listMessageTemplates,
    loadWhatsappCloudCredentials,
    WhatsappCloudError,
} from "../_shared/whatsapp-cloud.ts";
import { HttpError } from "./http-error.ts";
import {
    CONVERSATION_TEMPLATE_ROLES,
    listConversationTemplates,
    sendConversationTemplate,
} from "./conversation-template.ts";
import {
    addEmailImportRows,
    archiveEmailTemplate,
    createEmailTemplate,
    duplicateEmailTemplate,
    emailTemplateVariableKeys,
    normalizeReplyTo,
    prepareEmailCampaignLaunch,
    requireMailboxForResume,
    sendEmailTest,
    setEmailSuppression,
    updateEmailTemplate,
    uploadEmailAsset,
} from "./email-campaigns.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;
type TemplateRow = Database["public"]["Tables"]["whatsapp_templates"]["Row"];
type CampaignRow = Database["public"]["Tables"]["campaigns"]["Row"];
type RecipientInsert = Database["public"]["Tables"]["campaign_recipients"]["Insert"];

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

const MANAGER_ROLES = new Set(["company_owner", "company_admin"]);
const IMPORT_CHUNK_MAX = 500;

const cleanText = (value: unknown) => String(value ?? "").trim();
const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

const jsonResponse = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

const fail = (error: string, status = 400, code?: string) => jsonResponse({ ok: false, error, ...(code ? { code } : {}) }, status);

const errorMessage = (error: unknown) => {
    if (error instanceof WhatsappCloudError) return error.userMessage;
    if (error instanceof Error) return error.message;
    return String(error);
};

const resolveRequestIp = (req: Request) =>
    cleanText(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]) || null;

// ---------------------------------------------------------------------------
// Lecturas compartidas
// ---------------------------------------------------------------------------

const loadLimits = async (supabase: SupabaseClient): Promise<CampaignLimits> => {
    const { data } = await supabase.from("billing_settings").select("value").eq("key", "campaign_limits").maybeSingle();
    return resolveCampaignLimits(data?.value);
};

const requireCredentials = async (supabase: SupabaseClient, organizationId: string) => {
    const credentials = await loadWhatsappCloudCredentials(supabase, organizationId);
    if (!credentials) {
        throw new HttpError(409, "Primero configura tu WhatsApp Cloud (Phone Number ID, WABA y token permanente).");
    }
    return credentials;
};

const loadTemplate = async (supabase: SupabaseClient, organizationId: string, templateId: string): Promise<TemplateRow> => {
    if (!templateId) throw new HttpError(400, "Falta la plantilla.");
    const { data, error } = await supabase.from("whatsapp_templates").select("*")
        .eq("organization_id", organizationId).eq("id", templateId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new HttpError(404, "La plantilla no existe.");
    return data;
};

const loadCampaign = async (supabase: SupabaseClient, organizationId: string, campaignId: string): Promise<CampaignRow> => {
    if (!campaignId) throw new HttpError(400, "Falta la campaña.");
    const { data, error } = await supabase.from("campaigns").select("*")
        .eq("organization_id", organizationId).eq("id", campaignId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new HttpError(404, "La campaña no existe.");
    return data;
};

/**
 * Una plantilla enviada desde la conversación (`origin = 'conversation'`, 2026-12-26) es el registro de un envío ya
 * hecho y de su costo congelado: no se edita, no se relanza y no se borra. `origin` aún no está en
 * `database.types.ts` (se regenera con «a producción»), por eso se lee con un cast.
 */
const assertCampaignOriginEditable = (campaign: CampaignRow) => {
    if ((campaign as CampaignRow & { origin?: string | null }).origin === "conversation") {
        throw new HttpError(409, "Un envío desde la conversación no se edita ni se borra: es el registro de ese mensaje y su costo.");
    }
};

const templateDraftFromRow = (row: TemplateRow): WhatsappTemplateDraft => ({
    name: row.name,
    language: row.language,
    category: (row.category_requested || row.category || "MARKETING") as WhatsappTemplateCategory,
    headerText: row.header_text,
    bodyText: row.body_text,
    footerText: row.footer_text,
    buttons: Array.isArray(row.buttons) ? row.buttons as unknown as WhatsappTemplateButton[] : [],
    variables: Array.isArray(row.variables) ? row.variables as unknown as WhatsappTemplateVariable[] : [],
});

const readDraft = (raw: unknown): WhatsappTemplateDraft => {
    const draft = asRecord(raw);
    const buttons = Array.isArray(draft.buttons) ? draft.buttons.map(asRecord) : [];
    const variables = Array.isArray(draft.variables) ? draft.variables.map(asRecord) : [];
    return {
        name: cleanText(draft.name),
        language: cleanText(draft.language) || "es",
        category: (cleanText(draft.category).toUpperCase() || "MARKETING") as WhatsappTemplateCategory,
        headerText: String(draft.headerText ?? ""),
        bodyText: String(draft.bodyText ?? ""),
        footerText: String(draft.footerText ?? ""),
        buttons: buttons.slice(0, 10).map((button): WhatsappTemplateButton => ({
            type: cleanText(button.type).toUpperCase() === "URL" ? "URL" : "QUICK_REPLY",
            text: cleanText(button.text),
            url: cleanText(button.url) || undefined,
        })),
        variables: variables.slice(0, 50).map((variable) => ({
            key: cleanText(variable.key),
            example: cleanText(variable.example),
        })),
    };
};

/** Aplica a la fila local lo que Meta devolvió de una plantilla. */
const metaTemplateToRow = (raw: UnknownRecord) => {
    const draft = parseMetaTemplate(raw);
    return {
        meta_template_id: cleanText(raw.id) || null,
        name: draft.name,
        language: draft.language,
        category: cleanText(raw.category).toUpperCase() || null,
        parameter_format: resolveParameterFormat(draft),
        status: normalizeTemplateStatus(raw.status),
        rejected_reason: cleanText(raw.rejected_reason) || null,
        quality_score: cleanText(asRecord(raw.quality_score).score) || null,
        header_text: draft.headerText,
        body_text: draft.bodyText,
        footer_text: draft.footerText,
        buttons: toJson(draft.buttons),
        variables: toJson(draft.variables),
        last_synced_at: new Date().toISOString(),
    };
};

// ---------------------------------------------------------------------------
// WhatsApp Cloud
// ---------------------------------------------------------------------------

/**
 * Dice QUÉ dato falló y adjunta el texto de Meta. El código 100 de Graph
 * («no existe o no tienes permiso») no distingue entre un ID equivocado y un
 * token sin acceso, así que el mensaje nombra el campo y las dos causas.
 */
const explainMetaFailure = (error: unknown, field: string, value: string, hint: string): never => {
    if (!(error instanceof WhatsappCloudError)) throw error;
    const notFound = error.code === 100 || error.code === 803 || error.status === 404;
    const base = notFound
        ? `${field} «${value}» no existe o tu token no tiene acceso a él. ${hint}`
        : error.userMessage.startsWith("Meta respondió") ? `Al comprobar ${field}:` : `Al comprobar ${field}: ${error.userMessage}`;
    error.userMessage = `${base} Meta respondió: ${error.message}`;
    throw error;
};

const verifyWhatsappCloud = async (phoneNumberId: string, wabaId: string, token: string) => {
    const phone = await getPhoneNumberInfo(phoneNumberId, token).catch((error) => explainMetaFailure(
        error, "el Phone Number ID", phoneNumberId,
        "Cópialo de WhatsApp Manager → Números de teléfono («Phone number ID»).",
    ));
    // Comprueba el permiso whatsapp_business_management: sin él no se pueden crear plantillas.
    await listMessageTemplates(wabaId, token, { maxPages: 1 }).catch((error) => explainMetaFailure(
        error, "el WhatsApp Business Account ID", wabaId,
        "Es el ID de la cuenta de WhatsApp (en WhatsApp Manager aparece como «asset_id» en la URL), no el del portafolio ni el de la app, y el usuario del sistema del token debe tenerla asignada.",
    ));
    return phone;
};

const saveWhatsappConfig = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const phoneNumberId = cleanText(body.phoneNumberId);
    const wabaId = cleanText(body.wabaId);
    const newToken = cleanText(body.accessToken);
    if (!/^\d{5,25}$/.test(phoneNumberId)) {
        throw new HttpError(400, "El Phone Number ID son solo números (lo ves en Meta → WhatsApp → Configuración de la API).");
    }
    if (!/^\d{5,25}$/.test(wabaId)) throw new HttpError(400, "El WhatsApp Business Account ID son solo números.");

    let token = newToken;
    if (!token) {
        const existing = await loadWhatsappCloudCredentials(supabase, organizationId);
        token = existing?.accessToken ?? "";
    }
    if (!token) throw new HttpError(400, "Pega el token permanente del usuario del sistema.");

    let phone;
    try {
        phone = await verifyWhatsappCloud(phoneNumberId, wabaId, token);
    } catch (error) {
        throw new HttpError(400, errorMessage(error));
    }

    if (newToken) {
        const { error: secretError } = await supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "whatsapp_cloud_access_token",
            p_secret_value: newToken,
        });
        if (secretError) throw new Error(secretError.message);
    }

    const chatwootInboxId = Number(body.chatwootInboxId);
    const { error } = await supabase.from("organization_whatsapp_cloud_accounts").upsert({
        organization_id: organizationId,
        phone_number_id: phoneNumberId,
        waba_id: wabaId,
        chatwoot_inbox_id: Number.isFinite(chatwootInboxId) && chatwootInboxId > 0 ? Math.trunc(chatwootInboxId) : null,
        display_phone_number: phone.displayPhoneNumber || null,
        verified_name: phone.verifiedName || null,
        status: "connected",
        last_checked_at: new Date().toISOString(),
        last_error: null,
        updated_by: userId,
    }, { onConflict: "organization_id" });
    if (error) {
        if (error.code === "23505") throw new HttpError(409, "Ese número de WhatsApp ya está conectado a otro negocio.");
        throw new Error(error.message);
    }
    return { phoneNumberId, wabaId, displayPhoneNumber: phone.displayPhoneNumber, verifiedName: phone.verifiedName };
};

const testWhatsappConfig = async (supabase: SupabaseClient, organizationId: string) => {
    const credentials = await requireCredentials(supabase, organizationId);
    let status: "connected" | "invalid_token" | "missing_permission" | "error" = "connected";
    let lastError: string | null = null;
    let phone = null;
    try {
        phone = await verifyWhatsappCloud(credentials.phoneNumberId, credentials.wabaId, credentials.accessToken);
    } catch (error) {
        lastError = errorMessage(error);
        const code = error instanceof WhatsappCloudError ? error.code : null;
        status = code === 190 ? "invalid_token" : code === 10 || code === 200 ? "missing_permission" : "error";
    }
    await supabase.from("organization_whatsapp_cloud_accounts").update({
        status,
        last_error: lastError,
        last_checked_at: new Date().toISOString(),
        ...(phone ? { display_phone_number: phone.displayPhoneNumber || null, verified_name: phone.verifiedName || null } : {}),
    }).eq("organization_id", organizationId);
    return { status, error: lastError };
};

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

const syncTemplates = async (supabase: SupabaseClient, organizationId: string) => {
    const credentials = await requireCredentials(supabase, organizationId);
    const remote = await listMessageTemplates(credentials.wabaId, credentials.accessToken);
    const { data: localRows, error } = await supabase.from("whatsapp_templates").select("*")
        .eq("organization_id", organizationId).is("deleted_at", null);
    if (error) throw new Error(error.message);
    const local = localRows ?? [];
    const seen = new Set<string>();
    let created = 0;
    let updated = 0;

    for (const raw of remote) {
        const values = metaTemplateToRow(raw);
        const existing = local.find((row) =>
            (values.meta_template_id && row.meta_template_id === values.meta_template_id)
            || (row.name === values.name && row.language === values.language)
        );
        if (existing) {
            seen.add(existing.id);
            const { error: updateError } = await supabase.from("whatsapp_templates")
                .update({ ...values, waba_id: credentials.wabaId }).eq("id", existing.id);
            if (updateError) throw new Error(updateError.message);
            updated += 1;
        } else {
            const { error: insertError } = await supabase.from("whatsapp_templates").insert({
                ...values,
                organization_id: organizationId,
                waba_id: credentials.wabaId,
                category_requested: values.category,
                origin: "meta",
            });
            if (insertError && insertError.code !== "23505") throw new Error(insertError.message);
            if (!insertError) created += 1;
        }
    }

    // Las que borraron en Business Manager desaparecen del listado de Meta.
    const vanished = local.filter((row) => row.meta_template_id && !seen.has(row.id));
    for (const row of vanished) {
        await supabase.from("whatsapp_templates")
            .update({ status: "DELETED", deleted_at: new Date().toISOString() }).eq("id", row.id);
    }
    return { created, updated, removed: vanished.length };
};

const refreshTemplate = async (supabase: SupabaseClient, token: string, row: TemplateRow) => {
    if (!row.meta_template_id) return row;
    const raw = await getMessageTemplate(row.meta_template_id, token);
    const { data, error } = await supabase.from("whatsapp_templates").update(metaTemplateToRow(raw))
        .eq("id", row.id).select("*").single();
    if (error) throw new Error(error.message);
    return data;
};

const createTemplate = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const credentials = await requireCredentials(supabase, organizationId);
    const draft = readDraft(body.draft);
    const issues = validateTemplateDraft(draft);
    if (issues.length > 0) throw new HttpError(400, issues.map((issue) => issue.message).join(" "));

    const { data: duplicate } = await supabase.from("whatsapp_templates").select("id")
        .eq("organization_id", organizationId).eq("name", draft.name).eq("language", draft.language)
        .is("deleted_at", null).maybeSingle();
    if (duplicate) throw new HttpError(409, "Ya tienes una plantilla con ese nombre e idioma.");

    const keys = new Set([...extractTemplateVariableKeys(draft.headerText), ...extractTemplateVariableKeys(draft.bodyText)]);
    draft.variables = draft.variables.filter((variable) => keys.has(variable.key));

    const created = await createMessageTemplate(credentials.wabaId, credentials.accessToken, buildMetaTemplateDefinition(draft));
    const { data, error } = await supabase.from("whatsapp_templates").insert({
        organization_id: organizationId,
        waba_id: credentials.wabaId,
        meta_template_id: created.id || null,
        name: draft.name,
        language: draft.language,
        category_requested: draft.category,
        category: created.category || draft.category,
        parameter_format: resolveParameterFormat(draft),
        status: normalizeTemplateStatus(created.status),
        header_text: draft.headerText.trim(),
        body_text: draft.bodyText.trim(),
        footer_text: draft.footerText.trim(),
        buttons: toJson(draft.buttons),
        variables: toJson(draft.variables),
        origin: "simplialeads",
        created_by: userId,
        last_synced_at: new Date().toISOString(),
    }).select("*").single();
    if (error) throw new Error(error.message);
    return data;
};

const updateTemplate = async (supabase: SupabaseClient, organizationId: string, body: UnknownRecord) => {
    const credentials = await requireCredentials(supabase, organizationId);
    const row = await loadTemplate(supabase, organizationId, cleanText(body.templateId));
    if (row.deleted_at) throw new HttpError(409, "La plantilla ya fue eliminada.");
    if (!row.meta_template_id) throw new HttpError(409, "Esta plantilla no tiene id de Meta; sincroniza primero.");
    // Nombre e idioma no se pueden cambiar en Meta: se conservan los de la fila.
    const draft = { ...readDraft(body.draft), name: row.name, language: row.language };
    const issues = validateTemplateDraft(draft);
    if (issues.length > 0) throw new HttpError(400, issues.map((issue) => issue.message).join(" "));

    const definition = buildMetaTemplateDefinition(draft);
    const editBody: UnknownRecord = { components: definition.components, parameter_format: definition.parameter_format };
    if (row.status !== "APPROVED") editBody.category = draft.category;
    await editMessageTemplate(row.meta_template_id, credentials.accessToken, editBody);

    const { data, error } = await supabase.from("whatsapp_templates").update({
        category_requested: draft.category,
        parameter_format: definition.parameter_format,
        status: "PENDING",
        rejected_reason: null,
        header_text: draft.headerText.trim(),
        body_text: draft.bodyText.trim(),
        footer_text: draft.footerText.trim(),
        buttons: toJson(draft.buttons),
        variables: toJson(draft.variables),
        last_synced_at: new Date().toISOString(),
    }).eq("id", row.id).select("*").single();
    if (error) throw new Error(error.message);
    return { previous: templateDraftFromRow(row), template: data };
};

const deleteTemplate = async (supabase: SupabaseClient, organizationId: string, body: UnknownRecord) => {
    const row = await loadTemplate(supabase, organizationId, cleanText(body.templateId));
    if (row.deleted_at) return row;
    const { count } = await supabase.from("campaigns").select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId).eq("template_id", row.id)
        .in("status", ["scheduled", "sending", "paused"]).is("deleted_at", null);
    if ((count ?? 0) > 0) {
        throw new HttpError(409, "Hay una campaña programada, enviando o pausada que usa esta plantilla. Cancélala primero.");
    }
    const credentials = await loadWhatsappCloudCredentials(supabase, organizationId);
    if (credentials && row.meta_template_id) {
        try {
            await deleteMessageTemplate(credentials.wabaId, credentials.accessToken, row.name, row.meta_template_id);
        } catch (error) {
            // Si Meta ya no la tiene, borrarla aquí es lo correcto; cualquier otro error se informa.
            if (!(error instanceof WhatsappCloudError && (error.code === 100 || error.status === 404))) throw error;
        }
    }
    const { data, error } = await supabase.from("whatsapp_templates")
        .update({ status: "DELETED", deleted_at: new Date().toISOString() }).eq("id", row.id).select("*").single();
    if (error) throw new Error(error.message);
    return data;
};

// ---------------------------------------------------------------------------
// Campañas
// ---------------------------------------------------------------------------

interface CampaignInput {
    name: string;
    kind: CampaignKind;
    audienceSource: CampaignAudienceSource;
    messageText: string;
    templateId: string | null;
    variableMapping: CampaignVariableMapping;
    audienceFilters: Record<string, unknown>;
    batchSize: number;
    batchIntervalMinutes: number;
    scheduledAtMs: number | null;
    emailTemplateId: string | null;
    senderName: string;
    replyTo: string;
}

const readCampaignInput = (body: UnknownRecord): CampaignInput => {
    const scheduledRaw = cleanText(body.scheduledAt);
    const parsed = scheduledRaw ? Date.parse(scheduledRaw) : null;
    const filters = asRecord(body.audienceFilters);
    const list = (value: unknown) => (Array.isArray(value) ? value.map(cleanText).filter(Boolean).slice(0, 50) : []);
    const kind = cleanText(body.kind);
    return {
        name: cleanText(body.name),
        kind: kind === "template" || kind === "email" ? kind : "window",
        emailTemplateId: cleanText(body.emailTemplateId) || null,
        senderName: cleanText(body.senderName),
        replyTo: cleanText(body.replyTo),
        audienceSource: cleanText(body.audienceSource) === "import" ? "import" : "conversations",
        messageText: String(body.messageText ?? ""),
        templateId: cleanText(body.templateId) || null,
        variableMapping: asRecord(body.variableMapping) as CampaignVariableMapping,
        audienceFilters: {
            channels: list(filters.channels),
            includeLabels: list(filters.includeLabels),
            excludeLabels: Array.isArray(filters.excludeLabels) ? list(filters.excludeLabels) : ["desinteresado"],
            lastIncomingFrom: cleanText(filters.lastIncomingFrom) || null,
            lastIncomingTo: cleanText(filters.lastIncomingTo) || null,
            // Leads quitados a mano en el editor (public.campaign_conversation_candidates los descarta).
            excludeConversationIds: Array.isArray(filters.excludeConversationIds)
                ? [...new Set(filters.excludeConversationIds.map((value) => Math.trunc(Number(value))).filter((value) => Number.isFinite(value) && value > 0))]
                    .slice(0, 5000)
                : [],
        },
        batchSize: Math.trunc(Number(body.batchSize ?? 100)),
        batchIntervalMinutes: Math.trunc(Number(body.batchIntervalMinutes ?? 10)),
        scheduledAtMs: parsed === null ? null : Number.isFinite(parsed) ? parsed : NaN,
    };
};

const validateCampaignInput = async (
    supabase: SupabaseClient,
    organizationId: string,
    input: CampaignInput,
    limits: CampaignLimits,
) => {
    let templateKeys: string[] = [];
    if (input.kind === "template") {
        if (input.templateId) {
            const template = await loadTemplate(supabase, organizationId, input.templateId);
            if (template.deleted_at) throw new HttpError(409, "Esa plantilla fue eliminada.");
            templateKeys = [...extractTemplateVariableKeys(template.header_text), ...extractTemplateVariableKeys(template.body_text)];
        }
        await requireCredentials(supabase, organizationId);
    } else if (input.kind === "email") {
        templateKeys = await emailTemplateVariableKeys(supabase, organizationId, input.emailTemplateId);
        input.replyTo = normalizeReplyTo(input.replyTo);
    }
    const errors = validateCampaignDraft({ ...input, templateVariableKeys: templateKeys }, limits, Date.now());
    if (errors.length > 0) throw new HttpError(400, errors.join(" "));
};

/**
 * Campaña de asesor (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): a quién le llegan las respuestas. `undefined` =
 * el cuerpo no trae el campo (no se toca); `null` = campaña normal; un id = un miembro ACTIVO del negocio. La
 * columna `advisor_user_id` (migración 20261217200000) todavía no está en `database.types.ts`, así que se escribe
 * por un acceso sin tipos.
 */
const readCampaignAdvisor = async (
    supabase: SupabaseClient,
    organizationId: string,
    body: UnknownRecord,
): Promise<string | null | undefined> => {
    if (!Object.prototype.hasOwnProperty.call(body, "advisorUserId")) return undefined;
    const raw = cleanText(body.advisorUserId);
    if (!raw) return null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) {
        throw new HttpError(400, "Elige un asesor del equipo.");
    }
    const { data } = await supabase.from("organization_members").select("user_id")
        .eq("organization_id", organizationId).eq("user_id", raw).eq("status", "active").maybeSingle();
    if (!data) throw new HttpError(400, "El asesor de la campaña tiene que ser un miembro activo del equipo.");
    return raw;
};

const saveCampaignAdvisor = async <T extends { id: string }>(
    supabase: SupabaseClient,
    campaign: T,
    advisorUserId: string | null | undefined,
): Promise<T & { advisor_user_id: string | null }> => {
    if (advisorUserId === undefined) return { ...campaign, advisor_user_id: (campaign as { advisor_user_id?: string | null }).advisor_user_id ?? null };
    // deno-lint-ignore no-explicit-any
    const untyped = supabase as any;
    const { error } = await untyped.from("campaigns").update({ advisor_user_id: advisorUserId }).eq("id", campaign.id);
    if (error) throw new Error(error.message);
    return { ...campaign, advisor_user_id: advisorUserId };
};

const createCampaign = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const limits = await loadLimits(supabase);
    const input = readCampaignInput(body);
    await validateCampaignInput(supabase, organizationId, input, limits);
    const advisorUserId = await readCampaignAdvisor(supabase, organizationId, body);
    const { data, error } = await supabase.from("campaigns").insert({
        organization_id: organizationId,
        kind: input.kind,
        audience_source: input.audienceSource,
        name: input.name,
        message_text: input.kind === "window" ? input.messageText.trim() : "",
        template_id: input.kind === "template" ? input.templateId : null,
        variable_mapping: toJson(input.kind === "window" ? {} : input.variableMapping),
        ...emailColumns(input),
        audience_filters: toJson(input.audienceFilters),
        batch_size: input.batchSize,
        batch_interval_minutes: input.batchIntervalMinutes,
        scheduled_at: input.scheduledAtMs ? new Date(input.scheduledAtMs).toISOString() : null,
        created_by: userId,
        updated_by: userId,
    }).select("*").single();
    if (error) throw new Error(error.message);
    return await saveCampaignAdvisor(supabase, data, advisorUserId);
};

/** Columnas de una campaña por correo; vacías en las de WhatsApp. */
const emailColumns = (input: CampaignInput) => ({
    email_template_id: input.kind === "email" ? input.emailTemplateId : null,
    sender_name: input.kind === "email" ? input.senderName : "",
    reply_to: input.kind === "email" ? input.replyTo : "",
});

const rescheduleBatches = async (supabase: SupabaseClient, campaignId: string, startIso: string) => {
    const { error } = await supabase.rpc("campaign_schedule_batches", { p_campaign_id: campaignId, p_start: startIso });
    if (error) throw new Error(error.message);
};

const updateCampaign = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const campaign = await loadCampaign(supabase, organizationId, cleanText(body.campaignId));
    assertCampaignOriginEditable(campaign);
    if (campaign.deleted_at || !canApplyCampaignAction(campaign.status as CampaignStatus, "edit")) {
        throw new HttpError(409, "Solo se edita una campaña en borrador, programada o pausada.");
    }
    const limits = await loadLimits(supabase);
    // Tipo y origen de la audiencia se fijan al crearla: cambiarlos invalidaría la lista ya cargada.
    const input: CampaignInput = {
        ...readCampaignInput(body),
        kind: campaign.kind as CampaignKind,
        audienceSource: campaign.audience_source as CampaignAudienceSource,
    };
    await validateCampaignInput(supabase, organizationId, input, limits);
    const advisorUserId = await readCampaignAdvisor(supabase, organizationId, body);
    const { data: updated, error } = await supabase.from("campaigns").update({
        name: input.name,
        message_text: input.kind === "window" ? input.messageText.trim() : "",
        template_id: input.kind === "template" ? input.templateId : null,
        variable_mapping: toJson(input.kind === "window" ? {} : input.variableMapping),
        ...emailColumns(input),
        // La audiencia de conversaciones se toma al lanzar; después ya no cambia.
        audience_filters: campaign.status === "draft" ? toJson(input.audienceFilters) : campaign.audience_filters,
        batch_size: input.batchSize,
        batch_interval_minutes: input.batchIntervalMinutes,
        scheduled_at: input.scheduledAtMs ? new Date(input.scheduledAtMs).toISOString() : null,
        updated_by: userId,
    }).eq("id", campaign.id).select("*").single();
    if (error) throw new Error(error.message);
    const data = await saveCampaignAdvisor(supabase, updated, advisorUserId);
    if (campaign.status === "scheduled") {
        const start = data.scheduled_at && Date.parse(data.scheduled_at) > Date.now() ? data.scheduled_at : new Date().toISOString();
        await rescheduleBatches(supabase, campaign.id, start);
        if (!data.scheduled_at || Date.parse(data.scheduled_at) <= Date.now()) {
            await supabase.from("campaigns").update({ status: "sending", started_at: new Date().toISOString() }).eq("id", campaign.id);
        }
    }
    return { previous: campaign, campaign: data };
};

const addImportRows = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const campaign = await loadCampaign(supabase, organizationId, cleanText(body.campaignId));
    if (campaign.audience_source !== "import") throw new HttpError(409, "Esta campaña no usa una lista importada.");
    if (campaign.status !== "draft" || campaign.deleted_at) throw new HttpError(409, "Solo se importa a una campaña en borrador.");
    if (campaign.kind === "email") {
        return await addEmailImportRows(supabase, organizationId, userId, campaign, body, await loadLimits(supabase));
    }
    const rows = Array.isArray(body.rows) ? body.rows.map(asRecord) : [];
    if (rows.length === 0) throw new HttpError(400, "No llegaron filas.");
    if (rows.length > IMPORT_CHUNK_MAX) throw new HttpError(400, `Envía como máximo ${IMPORT_CHUNK_MAX} filas por vez.`);

    const limits = await loadLimits(supabase);
    const { count: existingCount } = await supabase.from("campaign_recipients").select("id", { count: "exact", head: true })
        .eq("campaign_id", campaign.id);
    const maxRows = Math.min(limits.maxImportRows, limits.maxRecipientsPerCampaign);
    const room = maxRows - (existingCount ?? 0);
    if (room <= 0) throw new HttpError(409, `La lista ya tiene el máximo de ${maxRows} destinatarios.`);

    const credentials = await loadWhatsappCloudCredentials(supabase, organizationId);
    const callingCode = cleanText(body.defaultCallingCode).replace(/\D/g, "")
        || inferCallingCode(credentials?.displayPhoneNumber ?? "");

    let importId = cleanText(body.importId);
    if (!importId) {
        const columns = Array.isArray(body.columns) ? body.columns.map(cleanText).filter(Boolean).slice(0, 60) : [];
        const { data: created, error } = await supabase.from("campaign_imports").insert({
            campaign_id: campaign.id,
            organization_id: organizationId,
            file_name: cleanText(body.fileName).slice(0, 200),
            columns: toJson(columns),
            phone_column: cleanText(body.phoneColumn).slice(0, 120),
            name_column: cleanText(body.nameColumn).slice(0, 120),
            default_calling_code: callingCode,
            created_by: userId,
        }).select("id").single();
        if (error) throw new Error(error.message);
        importId = created.id;
    } else {
        const { data: owned } = await supabase.from("campaign_imports").select("id")
            .eq("id", importId).eq("campaign_id", campaign.id).maybeSingle();
        if (!owned) throw new HttpError(404, "La importación no corresponde a esta campaña.");
    }

    const { data: suppressions } = await supabase.from("campaign_suppressions").select("phone_e164")
        .eq("organization_id", organizationId);
    const suppressed = new Set((suppressions ?? []).map((row) => row.phone_e164));

    let invalid = 0;
    let excluded = 0;
    let repeatedInChunk = 0;
    const seen = new Set<string>();
    const toInsert: RecipientInsert[] = [];
    for (const row of rows) {
        const phone = normalizePhoneE164(row.phone, callingCode);
        if (!phone.ok) {
            invalid += 1;
            continue;
        }
        if (seen.has(phone.e164)) {
            repeatedInChunk += 1;
            continue;
        }
        seen.add(phone.e164);
        if (suppressed.has(phone.e164)) {
            excluded += 1;
            continue;
        }
        const data = Object.fromEntries(
            Object.entries(asRecord(row.data)).slice(0, 60).map(([key, value]) => [cleanText(key).slice(0, 120), cleanText(value).slice(0, 500)]),
        );
        toInsert.push({
            campaign_id: campaign.id,
            organization_id: organizationId,
            import_id: importId,
            phone_e164: phone.e164,
            display_name: cleanText(row.name).slice(0, 200),
            source_data: toJson(data),
            channel: "whatsapp",
        });
    }
    const batch = toInsert.slice(0, room);
    const truncated = toInsert.length - batch.length;
    let inserted = 0;
    if (batch.length > 0) {
        const { data: insertedRows, error } = await supabase.from("campaign_recipients")
            .upsert(batch, { onConflict: "campaign_id,phone_e164", ignoreDuplicates: true }).select("id");
        if (error) throw new Error(error.message);
        inserted = insertedRows?.length ?? 0;
    }
    // Repetidos dentro del archivo + los que ya estaban en la lista de una tanda anterior.
    const duplicates = repeatedInChunk + (batch.length - inserted);

    const { data: current } = await supabase.from("campaign_imports")
        .select("total_rows, valid_rows, invalid_rows, duplicate_rows, excluded_rows").eq("id", importId).single();
    await supabase.from("campaign_imports").update({
        total_rows: (current?.total_rows ?? 0) + rows.length,
        valid_rows: (current?.valid_rows ?? 0) + inserted,
        invalid_rows: (current?.invalid_rows ?? 0) + invalid,
        duplicate_rows: (current?.duplicate_rows ?? 0) + duplicates,
        excluded_rows: (current?.excluded_rows ?? 0) + excluded,
    }).eq("id", importId);

    return { importId, inserted, invalid, duplicates, excluded, truncated };
};

const clearImport = async (supabase: SupabaseClient, organizationId: string, body: UnknownRecord) => {
    const campaign = await loadCampaign(supabase, organizationId, cleanText(body.campaignId));
    if (campaign.status !== "draft") throw new HttpError(409, "Solo se vacía la lista de una campaña en borrador.");
    const { error: recipientsError } = await supabase.from("campaign_recipients").delete().eq("campaign_id", campaign.id);
    if (recipientsError) throw new Error(recipientsError.message);
    const { error: importsError } = await supabase.from("campaign_imports").delete().eq("campaign_id", campaign.id);
    if (importsError) throw new Error(importsError.message);
    return { cleared: true };
};

const applyCampaignAction = async (
    supabase: SupabaseClient,
    organizationId: string,
    userId: string,
    action: CampaignAction,
    body: UnknownRecord,
) => {
    const campaign = await loadCampaign(supabase, organizationId, cleanText(body.campaignId));
    assertCampaignOriginEditable(campaign);
    const status = campaign.status as CampaignStatus;
    if (campaign.deleted_at) throw new HttpError(409, "La campaña ya fue eliminada.");
    if (!canApplyCampaignAction(status, action)) throw new HttpError(409, "Esa acción no aplica al estado actual de la campaña.");
    const nowIso = new Date().toISOString();

    if (action === "launch") {
        const limits = await loadLimits(supabase);
        let scheduledAtMs = campaign.scheduled_at ? Date.parse(campaign.scheduled_at) : null;
        if (scheduledAtMs !== null && scheduledAtMs < Date.now()) scheduledAtMs = null;
        await validateCampaignInput(supabase, organizationId, {
            name: campaign.name,
            kind: campaign.kind as CampaignKind,
            audienceSource: campaign.audience_source as CampaignAudienceSource,
            messageText: campaign.message_text,
            templateId: campaign.template_id,
            variableMapping: asRecord(campaign.variable_mapping) as CampaignVariableMapping,
            audienceFilters: asRecord(campaign.audience_filters),
            batchSize: campaign.batch_size,
            batchIntervalMinutes: campaign.batch_interval_minutes,
            scheduledAtMs,
            emailTemplateId: campaign.email_template_id,
            senderName: campaign.sender_name,
            replyTo: campaign.reply_to,
        }, limits);
        if (campaign.kind === "template" && campaign.template_id) {
            const template = await loadTemplate(supabase, organizationId, campaign.template_id);
            if (template.status !== "APPROVED") {
                throw new HttpError(409, "La plantilla todavía no está aprobada por Meta. Actualiza su estado y vuelve a intentar.");
            }
        }
        const { count: active } = await supabase.from("campaigns").select("id", { count: "exact", head: true })
            .eq("organization_id", organizationId).in("status", ["scheduled", "sending"]).is("deleted_at", null);
        if ((active ?? 0) >= limits.maxActiveCampaigns) {
            throw new HttpError(409, `Ya tienes ${limits.maxActiveCampaigns} campañas activas. Espera a que termine una o pausa otra.`);
        }

        if (campaign.kind === "email") {
            // Buzón utilizable, plantilla congelada en email_snapshot y audiencia de correo.
            await prepareEmailCampaignLaunch(supabase, organizationId, campaign, limits);
        } else if (campaign.audience_source === "conversations") {
            const { error } = await supabase.rpc("campaign_materialize_conversation_recipients", {
                p_campaign_id: campaign.id,
                p_max: limits.maxRecipientsPerCampaign,
            });
            if (error) throw new Error(error.message);
        }
        const { count: pending } = await supabase.from("campaign_recipients").select("id", { count: "exact", head: true })
            .eq("campaign_id", campaign.id).eq("status", "pending");
        if (!pending) {
            throw new HttpError(409, campaign.audience_source === "import"
                ? "La lista no tiene destinatarios válidos. Importa el Excel primero."
                : campaign.kind === "email"
                    ? "Ningún lead con correo cumple los filtros en este momento."
                    : "Ningún lead cumple los filtros en este momento.");
        }
        const next = nextCampaignStatus(status, "launch", { scheduledAtMs, nowMs: Date.now() }) ?? "sending";
        const start = next === "scheduled" && campaign.scheduled_at ? campaign.scheduled_at : nowIso;
        await rescheduleBatches(supabase, campaign.id, start);
        const { data, error } = await supabase.from("campaigns").update({
            status: next,
            started_at: next === "sending" ? nowIso : null,
            scheduled_at: next === "scheduled" ? campaign.scheduled_at : null,
            updated_by: userId,
        }).eq("id", campaign.id).select("*").single();
        if (error) throw new Error(error.message);
        return { campaign: data, recipients: pending };
    }

    if (action === "pause") {
        // pause_reason queda en null: la pausó una persona, no el proveedor de correo.
        const { data, error } = await supabase.from("campaigns")
            .update({ status: "paused", paused_at: nowIso, pause_reason: null, updated_by: userId }).eq("id", campaign.id).select("*").single();
        if (error) throw new Error(error.message);
        return { campaign: data };
    }

    if (action === "resume") {
        if (campaign.kind === "template" && campaign.template_id) {
            const template = await loadTemplate(supabase, organizationId, campaign.template_id);
            if (template.status !== "APPROVED") throw new HttpError(409, "La plantilla no está aprobada; no se puede reanudar.");
        }
        if (campaign.kind === "email") await requireMailboxForResume(supabase, organizationId);
        await rescheduleBatches(supabase, campaign.id, nowIso);
        const { data, error } = await supabase.from("campaigns")
            .update({ status: "sending", paused_at: null, pause_reason: null, started_at: campaign.started_at ?? nowIso, updated_by: userId })
            .eq("id", campaign.id).select("*").single();
        if (error) throw new Error(error.message);
        return { campaign: data };
    }

    // cancel y delete: lo que estaba en cola ya no sale.
    const skipPending = async () => {
        const { error } = await supabase.from("campaign_recipients")
            .update({ status: "skipped", skip_reason: "campaign_cancelled" })
            .eq("campaign_id", campaign.id).eq("status", "pending");
        if (error) throw new Error(error.message);
    };

    if (action === "cancel") {
        await skipPending();
        const { data, error } = await supabase.from("campaigns")
            .update({ status: "cancelled", cancelled_at: nowIso, updated_by: userId }).eq("id", campaign.id).select("*").single();
        if (error) throw new Error(error.message);
        return { campaign: data };
    }

    // delete: borrado lógico, sigue en el historial como «Eliminada».
    const stillQueued = status === "scheduled" || status === "paused";
    if (stillQueued) await skipPending();
    const { data, error } = await supabase.from("campaigns").update({
        deleted_at: nowIso,
        deleted_by: userId,
        ...(stillQueued ? { status: "cancelled", cancelled_at: nowIso } : {}),
    }).eq("id", campaign.id).select("*").single();
    if (error) throw new Error(error.message);
    return { campaign: data };
};

const setSuppression = async (
    supabase: SupabaseClient,
    organizationId: string,
    userId: string,
    body: UnknownRecord,
    add: boolean,
): Promise<{ phone?: string; email?: string }> => {
    if (cleanText(body.email)) return await setEmailSuppression(supabase, organizationId, userId, body, add);
    const credentials = await loadWhatsappCloudCredentials(supabase, organizationId);
    const phone = normalizePhoneE164(body.phone, inferCallingCode(credentials?.displayPhoneNumber ?? ""));
    if (!phone.ok) throw new HttpError(400, "Escribe el número con código de país (por ejemplo +593…).");
    if (add) {
        const { error } = await supabase.from("campaign_suppressions").upsert({
            organization_id: organizationId,
            phone_e164: phone.e164,
            reason: cleanText(body.reason).slice(0, 200),
            created_by: userId,
        }, { onConflict: "organization_id,phone_e164" });
        if (error) throw new Error(error.message);
    } else {
        const { error } = await supabase.from("campaign_suppressions").delete()
            .eq("organization_id", organizationId).eq("phone_e164", phone.e164);
        if (error) throw new Error(error.message);
    }
    return { phone: phone.e164 };
};

// ---------------------------------------------------------------------------
// Enrutador
// ---------------------------------------------------------------------------

/** Acción → código de auditoría (`organization_action_log`). Vacío = no se audita (solo lectura de Meta). */
const ACTIONS: Record<string, string> = {
    get_limits: "",
    save_whatsapp_config: "save_whatsapp_cloud_config",
    test_whatsapp_config: "test_whatsapp_cloud_config",
    sync_templates: "sync_whatsapp_templates",
    create_template: "create_whatsapp_template",
    update_template: "update_whatsapp_template",
    delete_template: "delete_whatsapp_template",
    refresh_template_status: "",
    create_campaign: "create_campaign",
    update_campaign: "update_campaign",
    add_import_rows: "add_campaign_import_rows",
    clear_import: "clear_campaign_import",
    launch_campaign: "launch_campaign",
    pause_campaign: "pause_campaign",
    resume_campaign: "resume_campaign",
    cancel_campaign: "cancel_campaign",
    delete_campaign: "delete_campaign",
    add_suppression: "add_campaign_suppression",
    remove_suppression: "remove_campaign_suppression",
    // Campañas por correo (email-campaigns.ts).
    create_email_template: "create_email_template",
    update_email_template: "update_email_template",
    duplicate_email_template: "duplicate_email_template",
    archive_email_template: "archive_email_template",
    upload_email_asset: "upload_email_asset",
    send_email_test: "send_email_test",
    // Plantilla desde la conversación (conversation-template.ts, 2026-12-26).
    list_conversation_templates: "",
    send_conversation_template: "send_conversation_template",
};

/** Las usa quien puede responder en una conversación, no solo quien gestiona campañas. */
const CONVERSATION_ACTIONS = new Set(["list_conversation_templates", "send_conversation_template"]);

/** Acciones que la prueba gratuita puede usar: solo leer. */
const TRIAL_ALLOWED_ACTIONS = new Set(["get_limits"]);

type Outcome = {
    response: Response;
    resourceType?: string;
    resourceId?: string | null;
    previousValue?: unknown;
    newValue?: unknown;
    errorMessage?: string | null;
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const body = asRecord(await req.json().catch(() => ({})));
        const profile = await resolveRequestOrganization(supabase, req);
        if (!profile?.role) return fail("No autenticado.", 401);
        const organizationId = profile.organizationId;
        if (!organizationId) return fail("No se pudo resolver el negocio.", 400);
        if (!await hasOperationalOrganizationAccess(supabase, profile)) {
            return fail("El acceso operativo de esta organización está bloqueado.", 403);
        }

        const action = cleanText(body.action);
        if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) return fail("Acción desconocida.", 400);
        if (CONVERSATION_ACTIONS.has(action)) {
            if (!profile.isPlatformAdmin && !CONVERSATION_TEMPLATE_ROLES.has(profile.role)) {
                return fail("Tu rol no puede escribirle a los clientes.", 403);
            }
        } else if (!profile.isPlatformAdmin && !MANAGER_ROLES.has(profile.role)) {
            return fail("Solo el dueño o el administrador del negocio gestiona campañas.", 403);
        }

        // Candado real de la prueba gratuita (SL-PMO-011 §4); la UI solo evita que se intente.
        // Simplia entrando como administrador no tiene las restricciones de la prueba.
        if (!TRIAL_ALLOWED_ACTIONS.has(action) && !profile.isPlatformAdmin && await isTrialOrganization(supabase, organizationId)) {
            return fail("Las campañas se habilitan en el plan completo.", 403);
        }

        const userId = profile.userId;
        const run = async (): Promise<Outcome> => {
            switch (action) {
                case "get_limits":
                    return { response: jsonResponse({ ok: true, limits: await loadLimits(supabase) }) };
                case "list_conversation_templates":
                    return { response: jsonResponse({ ok: true, ...await listConversationTemplates(supabase, organizationId, body) }) };
                case "send_conversation_template": {
                    const result = await sendConversationTemplate(supabase, {
                        organizationId,
                        userId,
                        // Simplia entrando como administrador no cuenta como respuesta de un miembro.
                        creditReply: !profile.isPlatformAdmin,
                        body,
                    });
                    return {
                        response: jsonResponse({ ok: true, ...result }),
                        resourceType: "conversation",
                        resourceId: cleanText(body.conversationId),
                        newValue: result.duplicate
                            ? { repetida: true }
                            : { plantilla: cleanText(body.templateId), campana: result.campaignId, costo_usd: result.costUsd },
                    };
                }
                case "save_whatsapp_config": {
                    const saved = await saveWhatsappConfig(supabase, organizationId, userId, body);
                    return {
                        resourceType: "whatsapp_cloud_account",
                        resourceId: saved.phoneNumberId,
                        newValue: {
                            phoneNumberId: saved.phoneNumberId,
                            wabaId: saved.wabaId,
                            displayPhoneNumber: saved.displayPhoneNumber,
                            tokenUpdated: Boolean(cleanText(body.accessToken)),
                        },
                        response: jsonResponse({ ok: true, account: saved }),
                    };
                }
                case "test_whatsapp_config": {
                    const result = await testWhatsappConfig(supabase, organizationId);
                    return { resourceType: "whatsapp_cloud_account", newValue: result, response: jsonResponse({ ok: true, ...result }) };
                }
                case "sync_templates": {
                    const result = await syncTemplates(supabase, organizationId);
                    return { resourceType: "whatsapp_template", newValue: result, response: jsonResponse({ ok: true, ...result }) };
                }
                case "create_template": {
                    const template = await createTemplate(supabase, organizationId, userId, body);
                    return {
                        resourceType: "whatsapp_template",
                        resourceId: template.id,
                        newValue: { name: template.name, language: template.language, category: template.category_requested, status: template.status },
                        response: jsonResponse({ ok: true, template }),
                    };
                }
                case "update_template": {
                    const result = await updateTemplate(supabase, organizationId, body);
                    return {
                        resourceType: "whatsapp_template",
                        resourceId: result.template.id,
                        previousValue: { bodyText: result.previous.bodyText, category: result.previous.category },
                        newValue: { bodyText: result.template.body_text, category: result.template.category_requested },
                        response: jsonResponse({ ok: true, template: result.template }),
                    };
                }
                case "delete_template": {
                    const template = await deleteTemplate(supabase, organizationId, body);
                    return {
                        resourceType: "whatsapp_template",
                        resourceId: template.id,
                        previousValue: { name: template.name, language: template.language },
                        response: jsonResponse({ ok: true, template }),
                    };
                }
                case "refresh_template_status": {
                    const credentials = await requireCredentials(supabase, organizationId);
                    const templateId = cleanText(body.templateId);
                    if (templateId) {
                        const row = await loadTemplate(supabase, organizationId, templateId);
                        const template = await refreshTemplate(supabase, credentials.accessToken, row);
                        return { response: jsonResponse({ ok: true, template }) };
                    }
                    const result = await syncTemplates(supabase, organizationId);
                    return { response: jsonResponse({ ok: true, ...result }) };
                }
                case "create_campaign": {
                    const campaign = await createCampaign(supabase, organizationId, userId, body);
                    return {
                        resourceType: "campaign",
                        resourceId: campaign.id,
                        newValue: { name: campaign.name, kind: campaign.kind, audienceSource: campaign.audience_source },
                        response: jsonResponse({ ok: true, campaign }),
                    };
                }
                case "update_campaign": {
                    const result = await updateCampaign(supabase, organizationId, userId, body);
                    return {
                        resourceType: "campaign",
                        resourceId: result.campaign.id,
                        previousValue: { name: result.previous.name, batchSize: result.previous.batch_size, scheduledAt: result.previous.scheduled_at },
                        newValue: { name: result.campaign.name, batchSize: result.campaign.batch_size, scheduledAt: result.campaign.scheduled_at },
                        response: jsonResponse({ ok: true, campaign: result.campaign }),
                    };
                }
                case "add_import_rows": {
                    const result = await addImportRows(supabase, organizationId, userId, body);
                    return {
                        resourceType: "campaign",
                        resourceId: cleanText(body.campaignId),
                        newValue: result,
                        response: jsonResponse({ ok: true, ...result }),
                    };
                }
                case "clear_import": {
                    const result = await clearImport(supabase, organizationId, body);
                    return { resourceType: "campaign", resourceId: cleanText(body.campaignId), response: jsonResponse({ ok: true, ...result }) };
                }
                case "launch_campaign":
                case "pause_campaign":
                case "resume_campaign":
                case "cancel_campaign":
                case "delete_campaign": {
                    const campaignAction = action.replace("_campaign", "") as CampaignAction;
                    const result = await applyCampaignAction(supabase, organizationId, userId, campaignAction, body);
                    return {
                        resourceType: "campaign",
                        resourceId: result.campaign.id,
                        newValue: { name: result.campaign.name, status: result.campaign.status, deleted: Boolean(result.campaign.deleted_at) },
                        response: jsonResponse({ ok: true, ...result }),
                    };
                }
                case "add_suppression":
                case "remove_suppression": {
                    const result = await setSuppression(supabase, organizationId, userId, body, action === "add_suppression");
                    return {
                        resourceType: "campaign_suppression",
                        resourceId: result.phone ?? result.email ?? null,
                        response: jsonResponse({ ok: true, ...result }),
                    };
                }
                case "create_email_template": {
                    const template = await createEmailTemplate(supabase, organizationId, userId, body);
                    return {
                        resourceType: "email_template",
                        resourceId: template.id,
                        newValue: { name: template.name, subject: template.subject },
                        response: jsonResponse({ ok: true, template }),
                    };
                }
                case "update_email_template": {
                    const result = await updateEmailTemplate(supabase, organizationId, userId, body);
                    return {
                        resourceType: "email_template",
                        resourceId: result.template.id,
                        previousValue: { name: result.previous.name, subject: result.previous.subject },
                        newValue: { name: result.template.name, subject: result.template.subject },
                        response: jsonResponse({ ok: true, template: result.template }),
                    };
                }
                case "duplicate_email_template": {
                    const template = await duplicateEmailTemplate(supabase, organizationId, userId, body);
                    return {
                        resourceType: "email_template",
                        resourceId: template.id,
                        newValue: { name: template.name, from: cleanText(body.templateId) },
                        response: jsonResponse({ ok: true, template }),
                    };
                }
                case "archive_email_template": {
                    const template = await archiveEmailTemplate(supabase, organizationId, body);
                    return {
                        resourceType: "email_template",
                        resourceId: template.id,
                        previousValue: { name: template.name },
                        response: jsonResponse({ ok: true, template }),
                    };
                }
                case "upload_email_asset": {
                    const result = await uploadEmailAsset(supabase, organizationId, userId, body);
                    return { resourceType: "email_asset", resourceId: result.assetId, response: jsonResponse({ ok: true, ...result }) };
                }
                case "send_email_test": {
                    const result = await sendEmailTest(supabase, organizationId, userId, body);
                    return {
                        resourceType: "email_template",
                        resourceId: cleanText(body.templateId) || null,
                        newValue: { to: result.to },
                        response: jsonResponse({ ok: true, ...result }),
                    };
                }
            }
            return { response: fail("Acción desconocida.", 400) };
        };

        const guarded = async (): Promise<Outcome> => {
            try {
                return await run();
            } catch (error) {
                if (error instanceof HttpError) return { response: fail(error.message, error.status, error.code), errorMessage: error.message };
                if (error instanceof WhatsappCloudError) {
                    // Sin esto el fallo quedaba en la auditoría sin detalle y no se podía saber qué rechazó Meta.
                    const detail = `${error.userMessage} [Graph ${error.status} code=${error.code ?? "-"} subcode=${error.subcode ?? "-"}]`;
                    console.error("campaigns-api", action, detail);
                    return { response: fail(error.userMessage, 502), errorMessage: detail };
                }
                throw error;
            }
        };

        const auditCode = ACTIONS[action];
        if (!auditCode) return (await guarded()).response;
        return await auditedAction({
            supabase,
            source: "campaigns-api",
            action: auditCode,
            organizationId,
            actorUserId: userId,
            actorRole: profile.role,
            ip: resolveRequestIp(req),
            userAgent: req.headers.get("user-agent"),
        }, guarded);
    } catch (error) {
        console.error("campaigns-api", errorMessage(error));
        return fail("No se pudo completar la acción. Intenta de nuevo en unos minutos.", 500);
    }
});
