import { isLegacyWizardStage, isWizardStage, resolveLegacyStage, type WizardStage } from "./onboardingParts";

export type OnboardingSection = "business" | "funnel" | "activate";

/**
 * Stable, customer-facing route ids. They describe the task the person is
 * completing rather than the legacy backend stage that stores the data.
 */
export type OnboardingStepId =
    | "business.website"
    | "business.social"
    | "business.analysis"
    | "business.review"
    | "business.internal"
    | "business.catalog"
    | "funnel.objective"
    | "funnel.locations"
    | "funnel.schedule"
    | "funnel.qualifying"
    | "funnel.lead-data"
    | "funnel.style"
    | "funnel.summary"
    | "activate.google"
    | "activate.telegram"
    | "activate.website"
    | "activate.openai"
    | "activate.notifications"
    | "activate.meta"
    | "activate.meta-capi"
    | "activate.waiting";

export type OnboardingRouteId = OnboardingStepId | "coordination" | "welcome" | "admin.review";

export const CONNECT_SLIDE_ROUTE_IDS: readonly OnboardingStepId[] = [
    "activate.google",
    "activate.telegram",
    "activate.website",
    "activate.notifications",
    "activate.openai",
    "activate.waiting",
] as const;

/**
 * Pantallas del cierre según el plan (2026-10-26). En prueba solo Telegram y
 * Sitio web, ambos opcionales: el correo está bloqueado y la clave de OpenAI la
 * pone Simplia. En pago: correo (opcional), clave de OpenAI (obligatoria) y
 * avisos solo si ya hay un correo conectado que los envíe.
 */
export const connectSlideRoutesFor = (
    planTier: "trial" | "paid" | null | undefined,
    emailConnected: boolean,
): OnboardingStepId[] => planTier === "trial"
    ? ["activate.telegram", "activate.website", "activate.waiting"]
    : [
        "activate.google",
        "activate.openai",
        ...(emailConnected ? ["activate.notifications" as const] : []),
        "activate.waiting",
    ];

export const ONBOARDING_STEP_IDS: readonly OnboardingStepId[] = [
    "business.website",
    "business.social",
    "business.analysis",
    "business.review",
    "business.internal",
    "business.catalog",
    "funnel.objective",
    "funnel.locations",
    "funnel.schedule",
    "funnel.style",
    "funnel.qualifying",
    "funnel.lead-data",
    "funnel.summary",
    "activate.google",
    "activate.telegram",
    "activate.website",
    "activate.openai",
    "activate.notifications",
    "activate.meta",
    "activate.meta-capi",
    "activate.waiting",
] as const;

const STEP_ID_SET = new Set<string>(ONBOARDING_STEP_IDS);

export const isOnboardingStepId = (value: unknown): value is OnboardingStepId =>
    typeof value === "string" && STEP_ID_SET.has(value);

export const isOnboardingRouteId = (value: unknown): value is OnboardingRouteId =>
    value === "coordination" || value === "welcome" || value === "admin.review" || isOnboardingStepId(value);

const STAGE_BY_STEP: Record<OnboardingStepId, WizardStage> = {
    "business.website": "sources",
    "business.social": "sources",
    "business.analysis": "processing",
    "business.review": "gaps",
    "business.internal": "internal",
    "business.catalog": "catalog",
    "funnel.objective": "objective",
    "funnel.locations": "agenda",
    "funnel.schedule": "agenda",
    "funnel.qualifying": "qualifying",
    "funnel.lead-data": "qualifying",
    "funnel.style": "style",
    "funnel.summary": "generate",
    "activate.google": "connect",
    "activate.telegram": "connect",
    "activate.website": "connect",
    "activate.openai": "connect",
    "activate.notifications": "connect",
    "activate.meta": "connect",
    "activate.meta-capi": "connect",
    "activate.waiting": "connect",
};

const DEFAULT_ROUTE_BY_STAGE: Record<WizardStage, OnboardingRouteId> = {
    before_start: "welcome",
    sources: "business.website",
    processing: "business.analysis",
    gaps: "business.review",
    internal: "business.internal",
    catalog: "business.catalog",
    qualifying: "funnel.qualifying",
    objective: "funnel.objective",
    agenda: "funnel.schedule",
    style: "funnel.style",
    generate: "funnel.summary",
    review: "admin.review",
    connect: "activate.google",
};

export const routeIdForStage = (stage: WizardStage): OnboardingRouteId => DEFAULT_ROUTE_BY_STAGE[stage];

export const stageForRouteId = (routeId: OnboardingRouteId): WizardStage => {
    if (routeId === "coordination" || routeId === "welcome") return "before_start";
    if (routeId === "admin.review") return "review";
    return STAGE_BY_STEP[routeId];
};

/** Accept the old `?paso=<stage>` links and convert them to the stable v2 id. */
export const normalizeOnboardingRouteId = (value: unknown): OnboardingRouteId | null => {
    if (isOnboardingRouteId(value)) return value;
    if (isWizardStage(value)) return routeIdForStage(value);
    if (isLegacyWizardStage(value)) return routeIdForStage(resolveLegacyStage(value));
    return null;
};

export const sectionForStepId = (stepId: OnboardingStepId): OnboardingSection => {
    if (stepId.startsWith("business.")) return "business";
    if (stepId.startsWith("funnel.")) return "funnel";
    return "activate";
};

export const isOnboardingRouteApplicable = (
    routeId: OnboardingRouteId,
    objective: "appointments" | "meetings" | null | undefined,
    qualifyingEnabled = false,
) => {
    // Las sedes y los datos del lead viven dentro de «Qué preguntar antes»:
    // esas dos rutas siguen existiendo solo para que un enlace viejo no dé error.
    void objective;
    void qualifyingEnabled;
    return routeId !== "funnel.locations" && routeId !== "funnel.lead-data";
};

export type ConnectRequirementKey = "emailCalendar" | "telegram" | "website" | "openaiBot" | "notifications";

export const connectRequirementForStepId = (stepId: OnboardingRouteId): ConnectRequirementKey | null => {
    if (stepId === "activate.google") return "emailCalendar";
    if (stepId === "activate.telegram") return "telegram";
    if (stepId === "activate.website") return "website";
    if (stepId === "activate.openai") return "openaiBot";
    if (stepId === "activate.notifications") return "notifications";
    return null;
};

export const stepIdForConnectRequirement = (key: ConnectRequirementKey): OnboardingStepId => {
    if (key === "emailCalendar") return "activate.google";
    if (key === "telegram") return "activate.telegram";
    if (key === "website") return "activate.website";
    if (key === "openaiBot") return "activate.openai";
    if (key === "notifications") return "activate.notifications";
    return "activate.notifications";
};

export const JOURNEY_PROGRESS_VERSION = 2;

type StoredJourneyProgress = {
    v: typeof JOURNEY_PROGRESS_VERSION;
    stepId: OnboardingStepId;
    updatedAt: number;
};

export const journeyProgressStorageKey = (projectId: string) => `sl-onb-progress:v${JOURNEY_PROGRESS_VERSION}:${projectId}`;

export const readJourneyProgress = (projectId: string): OnboardingStepId | null => {
    if (typeof window === "undefined") return null;
    try {
        const parsed = JSON.parse(window.localStorage.getItem(journeyProgressStorageKey(projectId)) || "null") as Partial<StoredJourneyProgress> | null;
        return parsed?.v === JOURNEY_PROGRESS_VERSION && isOnboardingStepId(parsed.stepId) ? parsed.stepId : null;
    } catch {
        return null;
    }
};

export const writeJourneyProgress = (projectId: string, stepId: OnboardingStepId) => {
    if (typeof window === "undefined") return;
    const payload: StoredJourneyProgress = { v: JOURNEY_PROGRESS_VERSION, stepId, updatedAt: Date.now() };
    window.localStorage.setItem(journeyProgressStorageKey(projectId), JSON.stringify(payload));
};
