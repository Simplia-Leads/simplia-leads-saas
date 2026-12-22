import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type {
    BreLeadCaptureFieldV1,
    CreateBreProjectV1,
    InternalBusinessDataV1,
    OnboardingBreProjectSummaryV1,
    OnboardingBreProjectV1,
    SaveBreAgendaConfigV1,
    SaveBreConversationOptionsV1,
    SaveBreLeadCaptureFieldsV1,
    SaveBreLocationsV1,
    SaveBreStylePreferenceV1,
    SaveBreSourcesV1,
    SaveContextAnswerV1,
    SaveOperationalObjectiveV1,
    SaveOnboardingCoordinationRequestV1,
} from "../domain/types";
import { buildDynamicQuestions } from "../model/onboardingBreModel";
import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";
import type { CatalogItem } from "@/domain/bre/catalog";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";

type ApiResponse<T> = T & { error?: string; success?: boolean };

/**
 * Los navegadores reportan `.md` (y a veces `.csv`) con `type` vacío, y el
 * bucket sólo admite una lista cerrada de mime types: sin esto la subida se
 * rechazaría por un dato que el navegador simplemente no rellenó.
 */
const CATALOG_CONTENT_TYPES: Record<string, string> = {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
    txt: "text/plain",
    md: "text/markdown",
};

export const inferCatalogContentType = (fileName: string): string =>
    CATALOG_CONTENT_TYPES[fileName.split(".").pop()?.toLowerCase() || ""] || "text/plain";

export class OnboardingBreApiClient {
    constructor(private readonly client: SupabaseClient = supabase) {}

    private async invoke<T>(body: Record<string, unknown>): Promise<T> {
        const data = await invokeAuthenticatedFunction<ApiResponse<T>>("onboarding-bre-api", body, this.client);
        if (data?.error) throw new Error(data.error);
        return data as T;
    }

    async listProjects() {
        return this.invoke<{ projects: OnboardingBreProjectSummaryV1[] }>({ action: "list_projects" });
    }

    async listCompanyAdmins() {
        return this.invoke<{ users: Array<{ id: string; email: string | null }> }>({ action: "list_company_admins" });
    }

    async createProject(input: CreateBreProjectV1) {
        return this.invoke<{ projectId: string }>({ action: "create_project", ...input });
    }

    async getProject(projectId: string): Promise<OnboardingBreProjectV1> {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({ action: "get_project", projectId });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveCoordinationRequest(input: SaveOnboardingCoordinationRequestV1): Promise<OnboardingBreProjectV1> {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_coordination_request",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async getDynamicQuestions(projectId: string) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({ action: "get_project", projectId });
        return buildDynamicQuestions(project.contextFields);
    }

    async saveSources(input: SaveBreSourcesV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({ action: "save_sources", ...input });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    startScrape(projectId: string, idempotencyKey: string) {
        return this.invoke<{ runId: string }>({ action: "start_scrape", projectId, idempotencyKey });
    }

    retrySource(projectId: string, sourceId: string, idempotencyKey: string) {
        return this.invoke<{ runId: string }>({ action: "retry_source", projectId, sourceId, idempotencyKey });
    }

    async saveContextAnswer(input: SaveContextAnswerV1) {
        const { action: answerAction, ...payload } = input;
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            ...payload,
            action: "save_context_answer",
            answerAction,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveContextField(projectId: string, fieldKey: string, value: unknown) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_context_field",
            projectId,
            fieldKey,
            value,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveInternalData(projectId: string, data: InternalBusinessDataV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_internal_data",
            projectId,
            data,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveCatalogItems(projectId: string, items: CatalogItem[]) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_catalog_items",
            projectId,
            items,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    /**
     * Sube un documento del catálogo en tres pasos: el servidor valida límites y
     * emite una URL firmada para UN objeto, el navegador sube directo a Storage
     * y luego se registra la fila (que encola la indexación).
     *
     * El navegador nunca recibe credenciales de Storage, y el registro comprueba
     * que la ruta pertenezca al proyecto, así que una ruta ajena no se cuela.
     */
    async uploadCatalogDocument(projectId: string, file: File) {
        const upload = await this.invoke<{ storagePath: string; token: string }>({
            action: "create_catalog_upload",
            projectId,
            fileName: file.name,
            sizeBytes: file.size,
            contentType: file.type,
        });

        const { error } = await this.client.storage
            .from("bre-catalog")
            .uploadToSignedUrl(upload.storagePath, upload.token, file, {
                // Explícito a propósito: el navegador reporta `.md` con tipo
                // vacío y la lista de mime types del bucket lo rechazaría.
                contentType: file.type || inferCatalogContentType(file.name),
            });
        if (error) throw error;

        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "register_catalog_document",
            projectId,
            storagePath: upload.storagePath,
            fileName: file.name,
            sizeBytes: file.size,
            contentType: file.type || inferCatalogContentType(file.name),
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async deleteCatalogDocument(projectId: string, documentId: string) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "delete_catalog_document",
            projectId,
            documentId,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveQualifyingTree(projectId: string, qualifying: QualifyingTree) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_qualifying_tree",
            projectId,
            qualifying,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    /**
     * SL-LEGAL-002 («Términos y Condiciones de SQL calificado») y si este negocio ya lo aceptó. La aceptación es la
     * frontera de cobro: desde ella sus SQLs se cuentan con la regla v3 (docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md).
     */
    async getSqlTerms() {
        return this.invoke<{
            document: { id: string; code: string; version: string; title: string; contentMd: string; effectiveAt: string | null } | null;
            acceptanceText: string;
            acceptedAt: string | null;
        }>({ action: "get_sql_terms" });
    }

    /** Idempotente: si el negocio ya aceptó, devuelve la fecha original y no mueve la frontera. */
    async acceptSqlTerms(projectId: string) {
        return this.invoke<{ acceptedAt: string; duplicate: boolean }>({
            action: "accept_sql_terms",
            projectId,
            accepted: true,
        });
    }

    /** Preguntas filtro + datos del lead en un solo guardado validado en conjunto. */
    async saveQualifyingFlow(projectId: string, qualifying: QualifyingTree, fields: BreLeadCaptureFieldV1[]) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_qualifying_flow",
            projectId,
            qualifying,
            fields,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async finalizeBaseContext(projectId: string) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "finalize_base_context",
            projectId,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveOperationalObjective(input: SaveOperationalObjectiveV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_operational_objective",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveLocations(input: SaveBreLocationsV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_locations",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveAgendaConfig(input: SaveBreAgendaConfigV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_agenda_config",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveLeadCaptureFields(input: SaveBreLeadCaptureFieldsV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_lead_capture_fields",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    /** Solo las dos opciones de conversación (`save_conversation_options`): no mueve el paso del onboarding. */
    async saveConversationOptions(input: SaveBreConversationOptionsV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_conversation_options",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveStylePreference(input: SaveBreStylePreferenceV1) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_style_preference",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async generateBotVersion(projectId: string, input?: { legalTextOverride?: string }) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "generate_bot_version",
            projectId,
            legalTextOverride: input?.legalTextOverride,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async savePromptCandidate(input: { projectId: string; promptVersionId: string; compiledPrompt: string }) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_prompt_candidate",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    async saveMatcherCandidate(input: { projectId: string; matcherVersionId: string; matcherCode: string }) {
        const { project } = await this.invoke<{ project: OnboardingBreProjectV1 }>({
            action: "save_matcher_candidate",
            ...input,
        });
        return { ...project, dynamicQuestions: buildDynamicQuestions(project.contextFields) };
    }

    /**
     * Marca a mano si el cliente llegó a la cita/reunión. Es el único de los
     * estados de `lead_appointment_status_events` sin detección automática
     * posible hoy: nada en el producto sabe si el cliente se presentó.
     */
    async recordAppointmentStatusEvent(conversationId: number, appointmentStatus: "completed" | "no_show") {
        return this.invoke<{ success: true }>({
            action: "record_appointment_status_event",
            conversationId: String(conversationId),
            appointmentStatus,
        });
    }
}

export const onboardingBreApiClient = new OnboardingBreApiClient();
