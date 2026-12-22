import type { AddressForm } from "@/domain/bre/addressForm";
import type { CatalogItem, CatalogLimits } from "@/domain/bre/catalog";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import type { Weekday, WeeklyHour } from "@/domain/bre/qualifyingLocations";

import type { InternalBusinessData, MoneyMetric } from '@/domain/business/internalBusinessData';

export type OnboardingBreRole = "platform_admin" | "company_owner" | "company_admin" | "project_admin" | "marketing" | "operator" | "viewer";

export interface OnboardingActor {
    id: string;
    role: OnboardingBreRole;
    email?: string | null;
}

export type BreProjectStatus =
    | "draft"
    | "sources_ready"
    | "scraping"
    | "review_context"
    | "collecting_answers"
    | "base_context_complete"
    | "objective_selected"
    | "locations_configured"
    | "agenda_configured"
    | "lead_fields_configured"
    | "style_configured"
    | "generating_bot"
    | "ready_for_technical_review";

export type BreSourceType =
    | "website"
    | "instagram"
    | "facebook"
    | "tiktok"
    | "linkedin"
    | "youtube"
    | "other";

export type BreSourceStatus =
    | "pending"
    | "queued"
    | "processing"
    | "completed"
    | "partial"
    | "platform_blocked"
    | "failed";

export type ContextFieldOrigin = "extracted" | "inferred" | "user";
export type ContextConfidence = "high" | "medium" | "low" | null;
export type ContextFieldStatus =
    | "extracted"
    | "inferred"
    | "not_found"
    | "pending_validation"
    | "confirmed"
    | "corrected";

export type ContextCategory =
    | "identity"
    | "classification"
    | "offer"
    | "icp"
    | "communication"
    | "faqs"
    | "locations"
    | "hours"
    | "contacts"
    | "marketing"
    | "legal";

export interface EvidenceV1 {
    id?: string;
    url: string;
    sourceType: BreSourceType;
    originalText: string;
    capturedAt: string;
    contentHash: string;
}

export interface ContextFieldV1 {
    key: string;
    category: ContextCategory;
    value: unknown;
    origin: ContextFieldOrigin;
    confidence: ContextConfidence;
    status: ContextFieldStatus;
    evidence: EvidenceV1[];
    alternatives?: Array<{ value: unknown; evidenceIds?: string[] }>;
    contradiction?: boolean;
    requiredForBase?: boolean;
}

export interface OnboardingBreSourceV1 {
    id?: string;
    type: BreSourceType;
    url: string;
    origin: "user" | "discovered";
    status: BreSourceStatus;
    pagesProcessed?: number;
    attemptCount?: number;
    retryCount?: number;
    retryLimitReached?: boolean;
    errorCode?: string | null;
    errorMessage?: string | null;
}

export interface OnboardingBreProjectSummaryV1 {
    id: string;
    name: string;
    status: BreProjectStatus;
    currentStep: string;
    assignedUserIds: string[];
    updatedAt: string;
}

export interface OnboardingCoordinationRequestV1 {
    method: "phone" | "email";
    countryCode: string | null;
    phone: string | null;
    email: string | null;
    consentAt: string;
    requestedAt: string;
    updatedAt: string;
}

export interface ScrapeSourceProgressV1 {
    sourceId: string;
    sourceType: BreSourceType;
    status: BreSourceStatus;
    pagesProcessed: number;
    attemptCount?: number;
    retryCount?: number;
    retryLimitReached?: boolean;
    errorCode?: string | null;
    errorMessage?: string | null;
}

export interface ScrapeRunV1 {
    id: string;
    status: "queued" | "processing" | "completed" | "partial" | "failed";
    pagesProcessed: number;
    sourcesTotal: number;
    sourcesCompleted: number;
    sourceProgress: ScrapeSourceProgressV1[];
    createdAt?: string | null;
    startedAt?: string | null;
    finishedAt?: string | null;
}

export type MoneyMetricV1 = MoneyMetric;
export type InternalBusinessDataV1 = InternalBusinessData;

export type BreOperationalObjective = "appointments" | "meetings";
export type BreMeetSetupStatus = "not_applicable" | "pending_technical_setup" | "configured";

export interface OperationalObjectiveConfigV1 {
    objective: BreOperationalObjective;
    meetingSetupFeeUsd?: number | null;
    calendarEmail?: string | null;
    meetStatus?: BreMeetSetupStatus;
    locationTerm?: string | null;
    updatedAt?: string | null;
}

export interface BreLocationReferenceV1 {
    id?: string;
    locationId?: string;
    referenceType: "alias" | "city" | "sector" | "phrase";
    value: string;
    confidence: ContextConfidence;
}

export interface BreLocationV1 {
    id?: string;
    name: string;
    address: string;
    hours: string;
    weeklyHours?: BreWeeklyHourV1[];
    scheduleNotes?: string | null;
    googleMapsUrl?: string | null;
    appointmentTimezone?: string | null;
    status: "confirmed" | "suggested";
    references: BreLocationReferenceV1[];
}

// Misma forma que `bre.agenda_configs.weekly_hours`; la comparten el horario
// de la agenda y el de cada sede de «Qué preguntar antes».
export type BreWeekday = Weekday;
export type BreWeeklyHourV1 = WeeklyHour;

export interface BreAgendaConfigV1 {
    timezone: string;
    startIntervalMinutes: 15 | 30 | 60;
    durationMinutes: number;
    capacityPerSlot: number;
    weeklyHours: BreWeeklyHourV1[];
    notes?: string | null;
}

// Datos del lead: el tipo vive en domain desde 2026-10-26 (lo comparten el
// onboarding y Ajustes). Estos alias conservan los nombres históricos.
export type BreLeadFieldKey = import("@/domain/bre/leadCaptureFields").LeadFieldKey;
export type BreLeadFieldCaptureTiming = import("@/domain/bre/leadCaptureFields").LeadFieldCaptureTiming;
export type BreLeadCaptureFieldV1 = import("@/domain/bre/leadCaptureFields").LeadCaptureField;
/** Árbol y datos de ruta guardados al desactivar las preguntas, para poder restaurarlos. */
export type QualifyingArchiveV1 = import("@/domain/bre/leadCaptureFields").QualifyingArchive;

export type BreEmojiMode = "moderate" | "none" | "commercial_only";

export interface BreStylePreferenceV1 {
    emojiMode: BreEmojiMode;
    /** Trato del asistente con el cliente. Ausente = «usted», lo que ya tienen todos los negocios. */
    addressForm?: AddressForm;
}

export type BrePromptBlockKey =
    | "business_context"
    | "objective_config"
    | "locations_block"
    | "agenda_block"
    | "lead_fields_block"
    | "catalog_block"
    | "filters_block"
    | "qualifying_tree_block"
    | "lopdp_block"
    | "templates_block"
    | "variables_block"
    | "faq_products_block"
    | "payment_block"
    | "compiled_prompt";

export interface BrePromptBlockV1 {
    id?: string;
    blockKey: BrePromptBlockKey;
    content: string;
    metadata?: Record<string, unknown>;
}

export interface BrePromptVersionV1 {
    id: string;
    versionNumber: number;
    status: "candidate" | "published" | "archived";
    compiledPrompt: string;
    blocks: BrePromptBlockV1[];
    createdAt: string;
}

export interface BreMatcherVersionV1 {
    id: string;
    versionNumber: number;
    status: "candidate" | "published" | "archived";
    labels: Array<"bienvenida" | "solicita_informacion" | "interesado" | "desinteresado" | "cita_agendada" | "tiene_dudas">;
    matcherConfig: Record<string, unknown>;
    matcherCode: string;
    createdAt: string;
}

export interface OperationalOnboardingCompletedV1 {
    eventType: "OperationalOnboardingCompletedV1";
    version: 1;
    projectId: string;
    completedAt: string;
    reviewStatus: "ready_for_technical_review";
    objective: OperationalObjectiveConfigV1;
    agenda: BreAgendaConfigV1;
    locations: BreLocationV1[];
    leadCaptureFields: BreLeadCaptureFieldV1[];
    stylePreference: BreStylePreferenceV1;
    promptVersionId: string;
    matcherVersionId: string;
}

export interface DynamicQuestionV1 {
    fieldKey: DynamicContextFieldKey;
    label: string;
    prompt: string;
    reason: "not_found" | "low_confidence" | "confirmation" | "contradiction";
    suggestedValue?: unknown;
    alternatives?: Array<{ value: unknown; evidenceIds?: string[] }>;
    infoSeal: InfoSealV1;
}

export interface InfoSealV1 {
    definition: string;
    examples: string[];
    reason: string;
    expectedFormat: string;
}

export const DYNAMIC_CONTEXT_FIELD_KEYS = [
    "commercial_name",
    "business_description",
    "industry",
    "country",
    "value_proposition",
    "primary_offers",
    "benefits",
    "general_restrictions",
    "ideal_customer_profile",
    "communication_tone",
    "faqs",
] as const;

export type DynamicContextFieldKey = typeof DYNAMIC_CONTEXT_FIELD_KEYS[number];

export interface OnboardingBreProjectV1 extends OnboardingBreProjectSummaryV1 {
    coordinationRequest: OnboardingCoordinationRequestV1 | null;
    sources: OnboardingBreSourceV1[];
    latestRun: ScrapeRunV1 | null;
    contextFields: ContextFieldV1[];
    dynamicQuestions: DynamicQuestionV1[];
    internalData: InternalBusinessDataV1 | null;
    catalog: BreCatalogV1;
    qualifyingTree: QualifyingTree | null;
    qualifyingArchive?: QualifyingArchiveV1 | null;
    completionEvent: BaseBusinessContextCompletedV1 | null;
    operationalObjective: OperationalObjectiveConfigV1 | null;
    locations: BreLocationV1[];
    agendaConfig: BreAgendaConfigV1 | null;
    leadCaptureFields: BreLeadCaptureFieldV1[];
    stylePreference: BreStylePreferenceV1 | null;
    promptVersion: BrePromptVersionV1 | null;
    matcherVersion: BreMatcherVersionV1 | null;
    operationalCompletionEvent: OperationalOnboardingCompletedV1 | null;
    n8nBotWebhook: N8nBotWebhookV1 | null;
}

/** Catálogo de productos/servicios tal como lo devuelve onboarding-bre-api. */
export interface BreCatalogV1 {
    items: CatalogItem[];
    documents: BreCatalogDocumentV1[];
    /** Límites ya resueltos por el servidor (globales recortados por plan). */
    limits: CatalogLimits;
    usage: { files: number; totalBytes: number; chunks: number };
}

export type BreCatalogDocumentStatus =
    | "uploaded" | "queued" | "processing" | "indexed" | "partial" | "failed" | "skipped";

export interface BreCatalogDocumentV1 {
    id: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    status: BreCatalogDocumentStatus;
    chunkCount: number;
    pageCount: number | null;
    errorMessage: string | null;
    indexedAt: string | null;
    createdAt: string;
}

export interface N8nBotWebhookV1 {
    externalProjectId: string;
    webhookUrl: string | null;
}

export interface BaseBusinessContextCompletedV1 {
    eventType: "BaseBusinessContextCompletedV1";
    version: 1;
    projectId: string;
    completedAt: string;
    context: ContextFieldV1[];
    internalData: InternalBusinessDataV1;
    sources: OnboardingBreSourceV1[];
}

export interface CreateBreProjectV1 {
    name: string;
    assignedUserIds: string[];
}

export interface SaveOnboardingCoordinationRequestV1 {
    projectId: string;
    method: "phone" | "email";
    countryCode: string | null;
    phone: string | null;
    email: string | null;
    consent: boolean;
}

export interface SaveBreSourcesV1 {
    projectId: string;
    sources: Array<Pick<OnboardingBreSourceV1, "type" | "url">>;
}

export interface SaveContextAnswerV1 {
    projectId: string;
    fieldKey: DynamicContextFieldKey;
    value: unknown;
    action: "confirm" | "correct";
}

export interface SaveOperationalObjectiveV1 {
    projectId: string;
    objective: BreOperationalObjective;
    calendarEmail?: string | null;
    locationTerm?: string | null;
}

export interface SaveBreLocationsV1 {
    projectId: string;
    locationTerm: string;
    locations: Array<Omit<BreLocationV1, "references"> & { references?: BreLocationReferenceV1[] }>;
}

export interface SaveBreAgendaConfigV1 {
    projectId: string;
    agenda: BreAgendaConfigV1;
}

export interface SaveBreLeadCaptureFieldsV1 {
    projectId: string;
    fields: BreLeadCaptureFieldV1[];
}

/** «Cómo conversa el asistente» (Plan 7, 2026-11-19): las dos opciones de conversación del onboarding. */
export interface SaveBreConversationOptionsV1 {
    projectId: string;
    splitLeadRequest: boolean;
    offerContactEnabled: boolean;
    offerContactText: string | null;
    offerContactMoment: "booking" | "data";
}

export interface SaveBreStylePreferenceV1 {
    projectId: string;
    stylePreference: BreStylePreferenceV1;
}
