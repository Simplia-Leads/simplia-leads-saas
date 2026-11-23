// Campañas por correo dentro de campaigns-api: plantillas por bloques, imágenes,
// envío de prueba, lista de Excel con correo, exclusiones por correo y la
// preparación del lanzamiento. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md
//
// El envío real lo hace campaign-dispatch-worker; aquí solo sale el correo de
// «Enviarme una prueba», y solo a la cuenta de quien lo pide o al buzón conectado.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { toJson } from "../_shared/db-typing.ts";
import { normalizeEmailAddress } from "../_shared/email-address.ts";
import {
    type EmailTemplateDraft,
    extractEmailTemplateVariableKeys,
    normalizeEmailTemplateDraft,
    renderEmailTemplate,
    sampleEmailTemplateValues,
    validateEmailTemplate,
} from "../_shared/email-template.ts";
import { asMailboxError, type MailboxError, resolveBusinessMailboxAccess, sendBusinessEmail } from "../_shared/business-mailbox.ts";
import { type CampaignLimits, validateSenderName } from "../_shared/campaign-model.ts";
import { HttpError } from "./http-error.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;
type EmailTemplateRow = Database["public"]["Tables"]["email_templates"]["Row"];
type CampaignRow = Database["public"]["Tables"]["campaigns"]["Row"];
type RecipientInsert = Database["public"]["Tables"]["campaign_recipients"]["Insert"];

const ASSET_BUCKET = "campaign-email-assets";
const MAX_ASSET_BYTES = 1_048_576;
const MAX_ASSETS_PER_ORGANIZATION = 300;
const IMPORT_CHUNK_MAX = 500;

const cleanText = (value: unknown) => String(value ?? "").trim();
const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

export const appBaseUrl = () => (cleanText(Deno.env.get("APP_BASE_URL")) || "https://simplialeads.com").replace(/\/+$/, "");

// ---------------------------------------------------------------------------
// Estado del buzón (public.email_campaign_readiness: misma fuente que el claim)
// ---------------------------------------------------------------------------

export interface EmailReadiness {
    planTier: string;
    businessName: string;
    connected: boolean;
    mailbox: string | null;
    remainingToday: number;
    testEmailsToday: number;
    testEmailsPerDay: number;
    blockReason: string | null;
}

export const loadEmailReadiness = async (supabase: SupabaseClient, organizationId: string): Promise<EmailReadiness> => {
    const { data, error } = await supabase.rpc("email_campaign_readiness", { p_organization_id: organizationId });
    if (error) throw new Error(error.message);
    const raw = asRecord(data);
    const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
    return {
        planTier: cleanText(raw.planTier),
        businessName: cleanText(raw.businessName),
        connected: raw.connected === true,
        mailbox: cleanText(raw.mailbox) || null,
        remainingToday: num(raw.remainingToday),
        testEmailsToday: num(raw.testEmailsToday),
        testEmailsPerDay: num(raw.testEmailsPerDay),
        blockReason: cleanText(raw.blockReason) || null,
    };
};

const isConnectionBroken = (readiness: EmailReadiness) =>
    readiness.blockReason === "email_auth_failed" || readiness.blockReason === "email_blocked";

/** El buzón puede enviar campañas: conectado y sin un bloqueo que exija reconectar. */
export const requireSendableMailbox = (readiness: EmailReadiness) => {
    if (!readiness.connected) {
        throw new HttpError(409, "Primero conecta el correo de tu negocio (Gmail o Microsoft 365) en Integraciones → Correo.");
    }
    if (isConnectionBroken(readiness)) {
        throw new HttpError(409, "La conexión con tu correo dejó de funcionar. Vuelve a conectarla en Integraciones → Correo y reanuda.");
    }
};

/** Texto para el negocio según el tipo de error del proveedor. */
export const explainMailboxError = (error: MailboxError): string => {
    switch (error.kind) {
        case "auth":
            return "La conexión con tu correo venció o se revocó. Vuelve a conectarlo en Integraciones → Correo.";
        case "blocked":
            return "Tu proveedor de correo no dejó enviar desde esta cuenta. Revisa que la API de Gmail esté habilitada en tu proyecto de Google Cloud, o el aviso de Microsoft en tu bandeja.";
        case "daily":
            return "Tu proveedor dice que ya llegaste a su límite diario de envíos. Intenta mañana.";
        case "rate":
            return "Tu proveedor pidió bajar el ritmo. Intenta en unos minutos.";
        case "invalid_recipient":
            return "El proveedor rechazó la dirección de destino.";
        default:
            return "El proveedor de correo no respondió bien. Intenta de nuevo en unos minutos.";
    }
};

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

export const templateDraftFromRow = (row: EmailTemplateRow): EmailTemplateDraft => normalizeEmailTemplateDraft({
    name: row.name,
    subject: row.subject,
    preheader: row.preheader,
    design: row.design,
    blocks: row.blocks,
});

export const loadEmailTemplate = async (supabase: SupabaseClient, organizationId: string, templateId: string): Promise<EmailTemplateRow> => {
    if (!templateId) throw new HttpError(400, "Falta la plantilla de correo.");
    const { data, error } = await supabase.from("email_templates").select("*")
        .eq("organization_id", organizationId).eq("id", templateId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new HttpError(404, "La plantilla de correo no existe.");
    return data;
};

const readValidDraft = (raw: unknown): EmailTemplateDraft => {
    const draft = normalizeEmailTemplateDraft(raw);
    const issues = validateEmailTemplate(draft);
    if (issues.length > 0) throw new HttpError(400, issues.slice(0, 6).map((issue) => issue.message).join(" "));
    return draft;
};

const draftColumns = (draft: EmailTemplateDraft) => ({
    name: draft.name.trim(),
    subject: draft.subject.trim(),
    preheader: draft.preheader.trim(),
    design: toJson(draft.design),
    blocks: toJson(draft.blocks),
    variables: extractEmailTemplateVariableKeys(draft),
});

const duplicateName = (error: { code?: string; message: string }) => {
    if (error.code === "23505") throw new HttpError(409, "Ya tienes una plantilla de correo con ese nombre.");
    throw new Error(error.message);
};

export const createEmailTemplate = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const draft = readValidDraft(body.template);
    const { data, error } = await supabase.from("email_templates").insert({
        organization_id: organizationId,
        ...draftColumns(draft),
        created_by: userId,
        updated_by: userId,
    }).select("*").single();
    if (error) duplicateName(error);
    return data as EmailTemplateRow;
};

export const updateEmailTemplate = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const row = await loadEmailTemplate(supabase, organizationId, cleanText(body.templateId));
    if (row.deleted_at) throw new HttpError(409, "La plantilla ya fue eliminada.");
    const draft = readValidDraft(body.template);
    // Las campañas ya lanzadas usan su copia congelada (campaigns.email_snapshot): editar aquí no las cambia.
    const { data, error } = await supabase.from("email_templates").update({ ...draftColumns(draft), updated_by: userId })
        .eq("id", row.id).select("*").single();
    if (error) duplicateName(error);
    return { previous: row, template: data as EmailTemplateRow };
};

export const duplicateEmailTemplate = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const row = await loadEmailTemplate(supabase, organizationId, cleanText(body.templateId));
    const base = `${row.name} (copia)`.slice(0, 74);
    for (let attempt = 1; attempt <= 20; attempt += 1) {
        const name = attempt === 1 ? base : `${base} ${attempt}`;
        const { data, error } = await supabase.from("email_templates").insert({
            organization_id: organizationId,
            name,
            subject: row.subject,
            preheader: row.preheader,
            design: row.design,
            blocks: row.blocks,
            variables: row.variables,
            created_by: userId,
            updated_by: userId,
        }).select("*").single();
        if (!error) return data as EmailTemplateRow;
        if (error.code !== "23505") throw new Error(error.message);
    }
    throw new HttpError(409, "No se encontró un nombre libre para la copia. Renombra alguna de tus plantillas.");
};

export const archiveEmailTemplate = async (supabase: SupabaseClient, organizationId: string, body: UnknownRecord) => {
    const row = await loadEmailTemplate(supabase, organizationId, cleanText(body.templateId));
    if (row.deleted_at) return row;
    const { count } = await supabase.from("campaigns").select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId).eq("email_template_id", row.id)
        .in("status", ["draft", "scheduled", "paused"]).is("deleted_at", null);
    if ((count ?? 0) > 0) {
        throw new HttpError(409, "Una campaña en borrador, programada o pausada usa esta plantilla. Cámbiale la plantilla o elimínala primero.");
    }
    const { data, error } = await supabase.from("email_templates").update({ deleted_at: new Date().toISOString() })
        .eq("id", row.id).select("*").single();
    if (error) throw new Error(error.message);
    return data as EmailTemplateRow;
};

// ---------------------------------------------------------------------------
// Imágenes (bucket público campaign-email-assets)
// ---------------------------------------------------------------------------

const IMAGE_SIGNATURES: Array<{ type: string; ext: string; matches: (bytes: Uint8Array) => boolean }> = [
    { type: "image/png", ext: "png", matches: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
    { type: "image/jpeg", ext: "jpg", matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { type: "image/gif", ext: "gif", matches: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
    {
        type: "image/webp",
        ext: "webp",
        matches: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
    },
];

export const uploadEmailAsset = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const base64 = cleanText(body.dataBase64).replace(/^data:[^;]+;base64,/, "");
    if (!base64) throw new HttpError(400, "No llegó la imagen.");
    let bytes: Uint8Array;
    try {
        const binary = atob(base64);
        bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    } catch {
        throw new HttpError(400, "La imagen no se pudo leer.");
    }
    if (bytes.length > MAX_ASSET_BYTES) throw new HttpError(413, "La imagen pesa más de 1 MB. Redúcela e inténtalo otra vez.");
    // El tipo sale de los primeros bytes, nunca del nombre ni del tipo que diga el navegador.
    const kind = IMAGE_SIGNATURES.find((signature) => signature.matches(bytes));
    if (!kind) throw new HttpError(415, "Solo se aceptan imágenes JPG, PNG, GIF o WEBP.");

    const { count } = await supabase.from("campaign_email_assets").select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId);
    if ((count ?? 0) >= MAX_ASSETS_PER_ORGANIZATION) {
        throw new HttpError(409, `Llegaste al máximo de ${MAX_ASSETS_PER_ORGANIZATION} imágenes. Reutiliza las que ya subiste.`);
    }

    const path = `${organizationId}/${crypto.randomUUID()}.${kind.ext}`;
    const { error: uploadError } = await supabase.storage.from(ASSET_BUCKET).upload(path, bytes, {
        contentType: kind.type,
        upsert: false,
        cacheControl: "31536000",
    });
    if (uploadError) throw new Error(uploadError.message);
    const publicUrl = supabase.storage.from(ASSET_BUCKET).getPublicUrl(path).data.publicUrl;
    const { data, error } = await supabase.from("campaign_email_assets").insert({
        organization_id: organizationId,
        storage_path: path,
        public_url: publicUrl,
        content_type: kind.type,
        size_bytes: bytes.length,
        created_by: userId,
    }).select("id").single();
    if (error) {
        await supabase.storage.from(ASSET_BUCKET).remove([path]);
        throw new Error(error.message);
    }
    return { assetId: data.id, url: publicUrl };
};

// ---------------------------------------------------------------------------
// «Enviarme una prueba»
// ---------------------------------------------------------------------------

export const sendEmailTest = async (supabase: SupabaseClient, organizationId: string, userId: string, body: UnknownRecord) => {
    const readiness = await loadEmailReadiness(supabase, organizationId);
    requireSendableMailbox(readiness);
    if (readiness.testEmailsToday >= readiness.testEmailsPerDay) {
        throw new HttpError(429, `Ya enviaste ${readiness.testEmailsPerDay} correos de prueba en las últimas 24 horas. Intenta más tarde.`);
    }
    if (readiness.remainingToday <= 0) {
        throw new HttpError(409, "Hoy ya se usó todo el cupo de envíos de tu correo. La prueba tendrá que esperar a mañana.");
    }

    const templateId = cleanText(body.templateId) || null;
    const draft = body.template !== undefined
        ? normalizeEmailTemplateDraft(body.template)
        : templateDraftFromRow(await loadEmailTemplate(supabase, organizationId, templateId ?? ""));
    // Una plantilla sin guardar todavía no tiene nombre: no impide probarla.
    const issues = validateEmailTemplate({ ...draft, name: draft.name.trim() || "Prueba" });
    if (issues.length > 0) throw new HttpError(400, issues.slice(0, 6).map((issue) => issue.message).join(" "));

    const { data: userData } = await supabase.auth.admin.getUserById(userId);
    const userEmail = cleanText(userData?.user?.email).toLowerCase();
    const allowed = new Set([userEmail, readiness.mailbox ?? ""].filter(Boolean));
    const requested = normalizeEmailAddress(body.to);
    const to = requested.ok ? requested.email : userEmail || readiness.mailbox || "";
    // Una prueba no puede servir para escribirle a terceros.
    if (!to || !allowed.has(to)) {
        throw new HttpError(400, "La prueba solo se envía a tu propio correo o al correo conectado del negocio.");
    }

    const senderName = cleanText(body.senderName) || readiness.businessName;
    const senderError = validateSenderName(senderName);
    if (senderError) throw new HttpError(400, senderError);
    const replyTo = normalizeReplyTo(body.replyTo);

    const rendered = renderEmailTemplate(
        draft,
        sampleEmailTemplateValues(extractEmailTemplateVariableKeys(draft), readiness.businessName),
        { businessName: readiness.businessName, unsubscribeUrl: `${appBaseUrl()}/baja?prueba=1`, audienceSource: "conversations" },
    );
    try {
        const access = await resolveBusinessMailboxAccess(supabase, organizationId);
        await sendBusinessEmail(access, {
            fromName: senderName,
            to,
            replyTo,
            subject: `[Prueba] ${rendered.subject}`,
            html: rendered.html,
            text: rendered.text,
            listUnsubscribeUrl: null,
        });
    } catch (error) {
        const mailboxError = asMailboxError(error);
        if (mailboxError.kind === "auth" || mailboxError.kind === "blocked") {
            await supabase.rpc("pause_email_sending", {
                p_organization_id: organizationId,
                p_reason: mailboxError.kind === "auth" ? "email_auth_failed" : "email_blocked",
                p_blocked_until: "infinity",
                p_error: mailboxError.message,
            });
        }
        console.error("campaigns-api", "send_email_test", mailboxError.kind, mailboxError.message);
        throw new HttpError(502, explainMailboxError(mailboxError));
    }
    await supabase.from("campaign_email_test_sends").insert({
        organization_id: organizationId,
        template_id: templateId,
        sent_by: userId,
        to_email: to,
    });
    return { to };
};

// ---------------------------------------------------------------------------
// Campañas: plantilla, remitente, lanzamiento
// ---------------------------------------------------------------------------

/** «Responder a»: vacío o un correo válido (normalizado). */
export const normalizeReplyTo = (value: unknown): string => {
    const raw = cleanText(value);
    if (!raw) return "";
    const normalized = normalizeEmailAddress(raw);
    if (!normalized.ok) throw new HttpError(400, "«Responder a» debe ser un correo válido, o déjalo vacío.");
    return normalized.email;
};

/** Variables de la plantilla de correo elegida (para validar el mapeo de la campaña). */
export const emailTemplateVariableKeys = async (supabase: SupabaseClient, organizationId: string, templateId: string | null) => {
    if (!templateId) return [];
    const row = await loadEmailTemplate(supabase, organizationId, templateId);
    if (row.deleted_at) throw new HttpError(409, "Esa plantilla de correo fue eliminada.");
    return extractEmailTemplateVariableKeys(templateDraftFromRow(row));
};

/**
 * Antes de lanzar: buzón utilizable, plantilla válida congelada en
 * `email_snapshot` (editarla después no cambia esta campaña) y, para «Leads del
 * dashboard», la audiencia tomada en este momento.
 */
export const prepareEmailCampaignLaunch = async (
    supabase: SupabaseClient,
    organizationId: string,
    campaign: CampaignRow,
    limits: CampaignLimits,
) => {
    requireSendableMailbox(await loadEmailReadiness(supabase, organizationId));
    const row = await loadEmailTemplate(supabase, organizationId, cleanText(campaign.email_template_id));
    if (row.deleted_at) throw new HttpError(409, "La plantilla de correo de esta campaña fue eliminada. Elige otra.");
    const draft = templateDraftFromRow(row);
    const issues = validateEmailTemplate(draft);
    if (issues.length > 0) throw new HttpError(409, `La plantilla tiene errores: ${issues.slice(0, 4).map((issue) => issue.message).join(" ")}`);
    const { error: snapshotError } = await supabase.from("campaigns").update({ email_snapshot: toJson(draft) }).eq("id", campaign.id);
    if (snapshotError) throw new Error(snapshotError.message);
    if (campaign.audience_source === "conversations") {
        const { error } = await supabase.rpc("campaign_materialize_email_recipients", {
            p_campaign_id: campaign.id,
            p_max: limits.maxRecipientsPerCampaign,
        });
        if (error) throw new Error(error.message);
    }
};

/** Reanudar una campaña de correo exige que el buzón vuelva a funcionar. */
export const requireMailboxForResume = async (supabase: SupabaseClient, organizationId: string) => {
    requireSendableMailbox(await loadEmailReadiness(supabase, organizationId));
};

// ---------------------------------------------------------------------------
// Excel con correos
// ---------------------------------------------------------------------------

export const addEmailImportRows = async (
    supabase: SupabaseClient,
    organizationId: string,
    userId: string,
    campaign: CampaignRow,
    body: UnknownRecord,
    limits: CampaignLimits,
) => {
    const rows = Array.isArray(body.rows) ? body.rows.map(asRecord) : [];
    if (rows.length === 0) throw new HttpError(400, "No llegaron filas.");
    if (rows.length > IMPORT_CHUNK_MAX) throw new HttpError(400, `Envía como máximo ${IMPORT_CHUNK_MAX} filas por vez.`);

    const { count: existingCount } = await supabase.from("campaign_recipients").select("id", { count: "exact", head: true })
        .eq("campaign_id", campaign.id);
    const maxRows = Math.min(limits.maxImportRows, limits.maxRecipientsPerCampaign);
    const room = maxRows - (existingCount ?? 0);
    if (room <= 0) throw new HttpError(409, `La lista ya tiene el máximo de ${maxRows} destinatarios.`);

    let importId = cleanText(body.importId);
    if (!importId) {
        // Sin esta declaración no se carga la lista: queda registrado quién y cuándo la hizo.
        if (body.consentAttested !== true) {
            throw new HttpError(400, "Confirma que estas personas aceptaron recibir correos de tu negocio.");
        }
        const columns = Array.isArray(body.columns) ? body.columns.map(cleanText).filter(Boolean).slice(0, 60) : [];
        const { data: created, error } = await supabase.from("campaign_imports").insert({
            campaign_id: campaign.id,
            organization_id: organizationId,
            file_name: cleanText(body.fileName).slice(0, 200),
            columns: toJson(columns),
            email_column: cleanText(body.emailColumn).slice(0, 120),
            name_column: cleanText(body.nameColumn).slice(0, 120),
            consent_attested_by: userId,
            consent_attested_at: new Date().toISOString(),
            created_by: userId,
        }).select("id").single();
        if (error) throw new Error(error.message);
        importId = created.id;
    } else {
        const { data: owned } = await supabase.from("campaign_imports").select("id")
            .eq("id", importId).eq("campaign_id", campaign.id).maybeSingle();
        if (!owned) throw new HttpError(404, "La importación no corresponde a esta campaña.");
    }

    const { data: suppressions } = await supabase.from("campaign_suppressions").select("email")
        .eq("organization_id", organizationId).not("email", "is", null);
    const suppressed = new Set((suppressions ?? []).map((row) => cleanText(row.email)));

    let invalid = 0;
    let excluded = 0;
    let repeatedInChunk = 0;
    const seen = new Set<string>();
    const toInsert: RecipientInsert[] = [];
    for (const row of rows) {
        const email = normalizeEmailAddress(row.email);
        if (!email.ok) {
            invalid += 1;
            continue;
        }
        if (seen.has(email.email)) {
            repeatedInChunk += 1;
            continue;
        }
        seen.add(email.email);
        if (suppressed.has(email.email)) {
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
            email: email.email,
            display_name: cleanText(row.name).slice(0, 200),
            source_data: toJson(data),
            channel: "email",
        });
    }
    const batch = toInsert.slice(0, room);
    const truncated = toInsert.length - batch.length;
    let inserted = 0;
    if (batch.length > 0) {
        const { data: insertedRows, error } = await supabase.from("campaign_recipients")
            .upsert(batch, { onConflict: "campaign_id,email", ignoreDuplicates: true }).select("id");
        if (error) throw new Error(error.message);
        inserted = insertedRows?.length ?? 0;
    }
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

// ---------------------------------------------------------------------------
// «No contactar» por correo
// ---------------------------------------------------------------------------

export const setEmailSuppression = async (
    supabase: SupabaseClient,
    organizationId: string,
    userId: string,
    body: UnknownRecord,
    add: boolean,
) => {
    const email = normalizeEmailAddress(body.email);
    if (!email.ok) throw new HttpError(400, "Escribe un correo válido.");
    if (add) {
        const { error } = await supabase.from("campaign_suppressions").upsert({
            organization_id: organizationId,
            email: email.email,
            reason: cleanText(body.reason).slice(0, 200),
            created_by: userId,
        }, { onConflict: "organization_id,email" });
        if (error) throw new Error(error.message);
    } else {
        const { error } = await supabase.from("campaign_suppressions").delete()
            .eq("organization_id", organizationId).eq("email", email.email);
        if (error) throw new Error(error.message);
    }
    return { email: email.email };
};
