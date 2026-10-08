import { invokeAuthenticatedFunction } from "./EdgeFunctionClient";

const FUNCTION_NAME = "marketing-api";

interface BaseResponse {
    ok: boolean;
    error?: string;
}

export interface ContactSourceRow {
    id: string;
    code: string;
    label: string;
    description: string | null;
}

export interface ContactRow {
    id: string;
    email: string;
    first_name: string | null;
    last_name: string | null;
    company_name: string | null;
    source_id: string;
    organization_id: string | null;
    status: "active" | "unsubscribed" | "bounced" | "complained";
    tags: string[];
    notes: string | null;
    created_at: string;
    mkt_contact_sources?: { label: string } | null;
}

export interface SuppressionEntryRow {
    id: string;
    email: string;
    reason: "unsubscribed" | "hard_bounce" | "complaint" | "manual";
    detail: string | null;
    created_at: string;
}

export interface SegmentRules {
    sourceIds?: string[];
    statuses?: string[];
    tags?: string[];
    hasOrganization?: boolean;
    search?: string;
}

export interface SegmentRow {
    id: string;
    name: string;
    description: string | null;
    rules: SegmentRules;
    created_at: string;
}

export interface TemplateRow {
    id: string;
    name: string;
    subject: string;
    html_body: string;
    variables: string[];
    is_active: boolean;
    created_at: string;
}

export interface SenderDomainRow {
    id: string;
    from_address: string;
    display_name: string;
    is_verified: boolean;
    domain: string | null;
    // provider_status es historico de Resend; desde la migracion a Amazon SES
    // (2026-10-07, ver docs/email/MIGRACION_RESEND_A_SES.md) "pending_dns"
    // significa "el dominio todavia no esta verificado a mano en la consola
    // de AWS SES" — ya no hay registros DNS que el backend pueda devolver.
    provider_status: "unchecked" | "pending_dns" | "verified" | "failed";
    last_checked_at: string | null;
    created_at: string;
}

/** Resultado por fila de una importación masiva de contactos — ver bulk_import_contacts en marketing-api. */
export type ContactImportOutcome = "created" | "updated" | "invalid_email" | "suppressed" | "duplicate_in_file" | "error";
export interface ContactImportRowResult {
    rowNumber: number;
    email: string;
    outcome: ContactImportOutcome;
    reason?: string;
}
export interface ContactImportSummary {
    created: number;
    updated: number;
    invalidEmail: number;
    suppressed: number;
    duplicateInFile: number;
    error: number;
    total: number;
    rows: ContactImportRowResult[];
}

export type CampaignStatus = "draft" | "pending_approval" | "approved" | "scheduled" | "sending" | "sent" | "paused" | "canceled" | "failed";

export interface CampaignRow {
    id: string;
    name: string;
    template_id: string;
    segment_id: string;
    sender_domain_id: string;
    status: CampaignStatus;
    is_mass: boolean;
    scheduled_at: string | null;
    sent_at: string | null;
    approval_request_id: string | null;
    created_at: string;
    mkt_email_templates?: { name: string } | null;
    mkt_segments?: { name: string } | null;
}

export interface CampaignMessageRow {
    id: string;
    contact_id: string;
    status: "queued" | "sent" | "delivered" | "bounced" | "failed" | "suppressed";
    provider_message_id: string | null;
    error_message: string | null;
    mkt_contacts?: { email: string } | null;
}

export interface PendingCampaignSend {
    pending: true;
    approvalRequestId: string;
    expiresAt: string;
    recipients: number;
}

const call = <T>(action: string, body?: Record<string, unknown>) =>
    invokeAuthenticatedFunction<BaseResponse & T>(FUNCTION_NAME, { action, ...body });

const unwrap = async <T>(promise: Promise<BaseResponse & T>, fallbackError: string): Promise<T> => {
    const result = await promise;
    if (!result.ok) throw new Error(result.error || fallbackError);
    return result;
};

// ---- Contactos ----
export const listContactSources = () => unwrap(call<{ items: ContactSourceRow[] }>("list_contact_sources"), "No se pudieron cargar las fuentes.").then((r) => r.items);

export const listContacts = (params: { status?: string; sourceId?: string; search?: string; limit?: number; offset?: number } = {}) =>
    unwrap(call<{ items: ContactRow[]; total: number }>("list_contacts", params), "No se pudieron cargar los contactos.");

export const createContact = (input: { email: string; sourceId: string; firstName?: string; lastName?: string; companyName?: string; tags?: string[]; organizationId?: string }) =>
    unwrap(call<{ contactId: string }>("create_contact", input), "No se pudo crear el contacto.");

export const updateContact = (contactId: string, updates: Partial<{ status: string; tags: string[]; notes: string; firstName: string; lastName: string; companyName: string }>) =>
    unwrap(call<Record<string, never>>("update_contact", { contactId, ...updates }), "No se pudo actualizar el contacto.");

export const bulkImportContacts = (sourceId: string, contacts: Array<{ email: string; firstName?: string; lastName?: string; companyName?: string; tags?: string[]; notes?: string }>) =>
    unwrap(call<ContactImportSummary>("bulk_import_contacts", { sourceId, contacts }), "No se pudo importar la lista.");

// ---- Supresión ----
export const listSuppressionEntries = () => unwrap(call<{ items: SuppressionEntryRow[] }>("list_suppression_entries"), "No se pudo cargar la lista de supresión.").then((r) => r.items);
export const addSuppressionEntry = (email: string, detail?: string) => unwrap(call<Record<string, never>>("add_suppression_entry", { email, detail }), "No se pudo suprimir el correo.");
export const removeSuppressionEntry = (email: string) => unwrap(call<Record<string, never>>("remove_suppression_entry", { email }), "No se pudo quitar de la supresión.");

// ---- Segmentos ----
export const listSegments = () => unwrap(call<{ items: SegmentRow[] }>("list_segments"), "No se pudieron cargar los segmentos.").then((r) => r.items);
export const createSegment = (name: string, description: string | undefined, rules: SegmentRules) => unwrap(call<{ segmentId: string }>("create_segment", { name, description, rules }), "No se pudo crear el segmento.");
export const updateSegment = (segmentId: string, updates: Partial<{ name: string; description: string; rules: SegmentRules }>) => unwrap(call<Record<string, never>>("update_segment", { segmentId, ...updates }), "No se pudo actualizar el segmento.");
export const deleteSegment = (segmentId: string) => unwrap(call<Record<string, never>>("delete_segment", { segmentId }), "No se pudo borrar el segmento.");
export const previewSegment = (rules: SegmentRules, segmentId?: string) => unwrap(call<{ count: number; isMass: boolean }>("preview_segment", { rules, segmentId }), "No se pudo calcular la audiencia.");

// ---- Plantillas ----
export const listTemplates = () => unwrap(call<{ items: TemplateRow[] }>("list_templates"), "No se pudieron cargar las plantillas.").then((r) => r.items);
export const createTemplate = (input: { name: string; subject: string; htmlBody: string; variables?: string[] }) => unwrap(call<{ templateId: string }>("create_template", input), "No se pudo crear la plantilla.");
export const updateTemplate = (templateId: string, updates: Partial<{ name: string; subject: string; htmlBody: string; variables: string[]; isActive: boolean }>) => unwrap(call<Record<string, never>>("update_template", { templateId, ...updates }), "No se pudo actualizar la plantilla.");
export const deleteTemplate = (templateId: string) => unwrap(call<Record<string, never>>("delete_template", { templateId }), "No se pudo borrar la plantilla.");

// ---- Remitentes ----
export const listSenderDomains = () => unwrap(call<{ items: SenderDomainRow[] }>("list_sender_domains"), "No se pudieron cargar los remitentes.").then((r) => r.items);
/** Crea el remitente y lo prueba contra Amazon SES por SMTP (sin enviar correo). Si el dominio no está verificado a mano en AWS todavía, queda "pending_dns". */
export const createSenderDomain = (fromAddress: string, displayName: string) =>
    unwrap(call<{ senderDomainId: string; providerStatus: SenderDomainRow["provider_status"]; isVerified: boolean }>("create_sender_domain", { fromAddress, displayName }), "No se pudo crear el remitente.");
/** Vuelve a probar el remitente contra Amazon SES por SMTP — úsalo después de verificar el dominio a mano en la consola de AWS SES. */
export const refreshSenderDomainStatus = (senderDomainId: string) =>
    unwrap(call<{ providerStatus: SenderDomainRow["provider_status"]; isVerified: boolean }>("refresh_sender_domain_status", { senderDomainId }), "No se pudo comprobar el estado del remitente.");
/** Re-confirma el remitente contra Amazon SES con reautenticación reforzada (deja auditoría N2) — para cuando un admin acaba de terminar el alta manual en AWS. Exige step-up. */
export const provisionSenderDns = (senderDomainId: string, stepUpChallengeId: string) =>
    unwrap(call<{ providerStatus: SenderDomainRow["provider_status"]; isVerified: boolean }>("provision_sender_dns", { senderDomainId, stepUpChallengeId }), "No se pudo volver a comprobar el remitente.");
/** Anulación manual de emergencia (solo platform_owner) — el camino normal es la verificación automática de arriba. Exige step-up. */
export const overrideSenderDomainVerification = (senderDomainId: string, isVerified: boolean, stepUpChallengeId: string) =>
    unwrap(call<Record<string, never>>("update_sender_domain", { senderDomainId, isVerified, stepUpChallengeId }), "No se pudo actualizar el remitente.");

// ---- Campañas ----
export const listCampaigns = () => unwrap(call<{ items: CampaignRow[] }>("list_campaigns"), "No se pudieron cargar las campañas.").then((r) => r.items);
export const getCampaignDetail = (campaignId: string) =>
    unwrap(call<{ campaign: CampaignRow & { mkt_email_templates: TemplateRow; mkt_segments: SegmentRow; mkt_sender_domains: SenderDomainRow }; messages: CampaignMessageRow[]; eventSummary: Record<string, number> }>("get_campaign_detail", { campaignId }), "No se pudo cargar la campaña.");
export const createCampaign = (input: { name: string; templateId: string; segmentId: string; senderDomainId: string }) => unwrap(call<{ campaignId: string }>("create_campaign", input), "No se pudo crear la campaña.");
export const updateCampaign = (campaignId: string, updates: Partial<{ name: string; templateId: string; segmentId: string; senderDomainId: string }>) => unwrap(call<Record<string, never>>("update_campaign", { campaignId, ...updates }), "No se pudo actualizar la campaña.");
export const deleteCampaign = (campaignId: string) => unwrap(call<Record<string, never>>("delete_campaign", { campaignId }), "No se pudo borrar la campaña.");
export const sendTestCampaign = (campaignId: string, testEmail: string) => unwrap(call<{ providerMessageId: string }>("send_test", { campaignId, testEmail }), "No se pudo enviar la prueba.");
export const cancelCampaign = (campaignId: string) => unwrap(call<Record<string, never>>("cancel_campaign", { campaignId }), "No se pudo cancelar la campaña.");

export const requestCampaignSend = (campaignId: string, stepUpChallengeId: string, reason: string, scheduledAt?: string | null) =>
    unwrap(call<{ pending?: true; approvalRequestId?: string; expiresAt?: string; recipients?: number; sentNow?: true; sent?: number; failed?: number; scheduled?: true }>("request_campaign_send", { campaignId, stepUpChallengeId, reason, scheduledAt: scheduledAt ?? null }), "No se pudo solicitar el envío.");

export const decideMarketingApprovalRequest = (approvalRequestId: string, decision: "approved" | "rejected", stepUpChallengeId: string) =>
    unwrap(call<{ status: string }>("admin_decide_approval_request", { approvalRequestId, decision, stepUpChallengeId }), "No se pudo decidir la solicitud.");

export const recordConversion = (campaignId: string, contactId: string, conversionType: "trial_started" | "subscription_started" | "other", notes?: string) =>
    unwrap(call<Record<string, never>>("record_conversion", { campaignId, contactId, conversionType, notes }), "No se pudo registrar la conversión.");
