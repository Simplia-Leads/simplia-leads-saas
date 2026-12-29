/**
 * Onboarding redesign (2026-10-15): the three-part grouping, local drafts and
 * the "Calcúlalo conmigo" formulas. Pure logic only — see
 * docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const parts = jiti("../../src/features/onboarding-bre/model/onboardingParts.ts");
const journey = jiti("../../src/features/onboarding-bre/model/onboardingJourney.ts");
const coordination = jiti("../../src/features/onboarding-bre/model/onboardingCoordination.ts");
const gating = jiti("../../src/features/onboarding-bre/model/stageGating.ts");
const { ONBOARDING_STEP_COPY } = jiti("../../src/features/onboarding-bre/model/onboardingStepCopy.ts");
const draft = jiti("../../src/features/onboarding-bre/model/stepDraft.ts");
const calc = jiti("../../src/domain/business/salesMetricCalculators.ts");
const recommendations = jiti("../../src/features/onboarding-bre/model/qualifyingRecommendations.ts");
const qualifying = jiti("../../src/domain/bre/qualifyingTree.ts");
const wizardSource = readFileSync(new URL("../../src/features/onboarding-bre/ui/ProjectWizard.tsx", import.meta.url), "utf8");
const generateSource = readFileSync(new URL("../../src/features/onboarding-bre/ui/steps/GenerateStep.tsx", import.meta.url), "utf8");

// --- Customer progress has exactly three parts. Welcome lives outside it;
// technical review belongs to Funnel but is filtered out for non-admins.
assert.deepEqual(parts.ONBOARDING_PARTS.map((p) => p.label), ["Tu negocio", "Tu embudo de ventas", "Conecta y activa"]);
const grouped = parts.ONBOARDING_PARTS.flatMap((p) => p.stages);
assert.deepEqual(grouped, parts.WIZARD_STAGE_ORDER.filter((stage) => stage !== "before_start"), "parts keep every guided stage once");
assert.equal(grouped.includes("before_start"), false, "welcome is outside progress");
assert.equal(grouped.includes("review"), true, "technical review is the admin-only final funnel step");
for (const stage of parts.WIZARD_STAGE_ORDER) {
    const copy = ONBOARDING_STEP_COPY[stage];
    assert.ok(copy, `${stage} has copy`);
    for (const key of ["title", "purpose", "example", "check", "fallback"]) assert.ok(copy[key]?.trim(), `${stage}.${key} is filled`);
    assert.ok(parts.STAGE_SHORT_LABELS[stage], `${stage} has a short label`);
    assert.ok(parts.lockedReason(stage), `${stage} explains why it is locked`);
}

// --- «Tus sedes» y «Datos que pedirá» ya no son pasos (2026-12-20): viven dentro de «Qué preguntar antes».
const all = parts.WIZARD_STAGE_ORDER;
const business = all.filter((s) => s !== "review");
for (const objective of ["meetings", "appointments", null]) {
    assert.equal(parts.isStageApplicable("locations", { visibleStages: business, objective }), false, "Sedes ya no es un paso");
    assert.equal(parts.isStageApplicable("lead_fields", { visibleStages: business, objective }), false, "Datos que pedirá ya no es un paso");
}
assert.equal(parts.resolveLegacyStage("locations"), "agenda");
assert.equal(parts.resolveLegacyStage("lead_fields"), "qualifying");
assert.equal(parts.resolveLegacyStage("style"), "style");
assert.equal(parts.OPTIONAL_STAGES.has("qualifying"), false, "las preguntas son obligatorias");
assert.equal(parts.isStageApplicable("review", { visibleStages: business, objective: null }), false);
assert.equal(parts.isStageApplicable("review", { visibleStages: all, objective: null }), true, "platform admins see technical review inside the funnel");
assert.equal(parts.canSeeTechnicalReview("platform_admin"), true, "view-as does not remove the real admin role");
for (const role of ["company_owner", "company_admin", "project_admin", "operator", "viewer", "marketing", null]) {
    assert.equal(parts.canSeeTechnicalReview(role), false, `${role} cannot see technical review`);
}
assert.match(wizardSource, /const isPlatformAdmin = canSeeTechnicalReview\(role\)/, "wizard gates review by real role, not view-as state");
assert.match(generateSource, /const isTechnicalReviewer = canSeeTechnicalReview\(role\)/, "generation routes admins to technical review");
assert.doesNotMatch(wizardSource, /stage !== "review"/, "the funnel header remains visible while technical review is active");
const funnel = parts.ONBOARDING_PARTS[1];
// Orden 2026-10-26: primero lo que define el negocio, después la conversación.
assert.equal(funnel.stages[0], "objective", "the funnel starts with what the business wants to achieve");
assert.equal(parts.applicableStagesForPart(funnel, { visibleStages: business, objective: "meetings" }).includes("locations"), false);
assert.deepEqual(
    parts.applicableStagesForPart(funnel, { visibleStages: business, objective: "meetings" }),
    ["objective", "agenda", "style", "qualifying", "generate"],
    "the funnel has no separate locations or lead-data steps",
);
assert.deepEqual(
    parts.applicableStagesForPart(funnel, { visibleStages: all, objective: "meetings" }),
    ["objective", "agenda", "style", "qualifying", "generate", "review"],
    "admin funnel adds technical review after generation",
);
assert.deepEqual(
    parts.applicableStagesForPart(funnel, { visibleStages: business, objective: "appointments", qualifyingEnabled: true }),
    ["objective", "agenda", "style", "qualifying", "generate"],
    "appointments no longer have a separate locations step either",
);
assert.equal(journey.isOnboardingRouteApplicable("funnel.lead-data", "appointments", true), false);
assert.equal(journey.isOnboardingRouteApplicable("funnel.lead-data", "appointments", false), false);

// --- Statuses: current wins, then done, then locked; no step is optional anymore.
assert.equal(parts.stageStatus("catalog", { active: "catalog", filled: true, visitable: true }), "current");
assert.equal(parts.stageStatus("catalog", { active: "internal", filled: true, visitable: true }), "done");
assert.equal(parts.stageStatus("objective", { active: "internal", filled: false, visitable: false }), "locked");
assert.equal(parts.stageStatus("qualifying", { active: "internal", filled: false, visitable: true }), "available", "las preguntas ya no se pueden omitir");
assert.equal(parts.stageStatus("catalog", { active: "internal", filled: false, visitable: true }), "available");

// --- Clicking a part lands on its first open, unfinished step.
const ctx = { visibleStages: business, objective: "appointments" };
const filled = new Set(["before_start", "sources", "processing", "gaps"]);
const entry = parts.entryStageForPart(parts.ONBOARDING_PARTS[0], ctx, () => true, (s) => filled.has(s));
assert.equal(entry, "internal");
assert.equal(parts.entryStageForPart(parts.ONBOARDING_PARTS[2], ctx, () => false, () => false), null, "a fully locked part cannot be entered");
assert.deepEqual(parts.partProgress(parts.ONBOARDING_PARTS[0], ctx, (s) => filled.has(s)), { done: 3, total: 5 });

// --- Locked destinations explain the real pending task and offer a direct
// action. While scraping, the useful next task is sales data, not a waiting
// screen; after scraping, unanswered context goes to the review step.
const projectForBlocker = (overrides = {}) => ({
    sources: [{ type: "website", url: "https://example.com", origin: "user", status: "processing" }],
    status: "scraping",
    currentStep: "internal",
    contextFields: [],
    dynamicQuestions: [],
    internalData: null,
    qualifyingTree: null,
    completionEvent: null,
    operationalObjective: null,
    locations: [],
    agendaConfig: null,
    leadCaptureFields: [],
    stylePreference: null,
    promptVersion: null,
    ...overrides,
});
const scrapingBlocker = gating.wizardStageBlocker(projectForBlocker(), "objective");
assert.equal(scrapingBlocker.actionStage, "internal");
assert.match(scrapingBlocker.message, /segundo plano/i);
const reviewBlocker = gating.wizardStageBlocker(projectForBlocker({
    status: "collecting_answers",
    contextFields: [{ fieldKey: "industry" }],
    dynamicQuestions: [{ fieldKey: "industry" }],
    internalData: { businessModel: "services" },
}), "objective");
assert.equal(reviewBlocker.actionStage, "gaps");
assert.equal(gating.wizardStageBlocker(projectForBlocker({ internalData: { businessModel: "services" } }), "catalog"), null);
const baseWithoutQualifyingDecision = projectForBlocker({
    status: "base_context_complete",
    contextFields: [{ fieldKey: "industry" }],
    internalData: { businessModel: "services" },
    completionEvent: { eventType: "BaseBusinessContextCompletedV1" },
});
assert.equal(gating.canVisitWizardStage(baseWithoutQualifyingDecision, "objective"), true, "the objective no longer waits for the questions");
assert.equal(gating.canVisitWizardStage(baseWithoutQualifyingDecision, "qualifying"), false, "questions open after the tone is chosen");
assert.equal(gating.wizardStageBlocker(baseWithoutQualifyingDecision, "qualifying").actionStage, "style");
const withStyle = { ...baseWithoutQualifyingDecision, agendaConfig: { timezone: "America/Guayaquil" }, stylePreference: { emojiMode: "moderate" } };
assert.equal(gating.canVisitWizardStage(withStyle, "qualifying"), true);
assert.equal(gating.canVisitWizardStage(withStyle, "lead_fields"), false, "lead data is never a separate step");
assert.equal(gating.canVisitWizardStage(withStyle, "locations"), false, "locations is never a separate step");
assert.equal(gating.wizardStageBlocker(withStyle, "lead_fields").actionStage, "qualifying");
assert.equal(gating.wizardStageBlocker(withStyle, "locations").actionStage, "qualifying");
const savedWithoutQuestions = {
    ...withStyle,
    qualifyingTree: { config: { enabled: false, maxQuestionsPerConversation: 3 }, questions: [] },
};
assert.equal(gating.canVisitWizardStage(savedWithoutQuestions, "lead_fields"), false, "an explicit no no longer opens «Datos que pedirá»");
assert.equal(gating.isWizardStageFilled(savedWithoutQuestions, "qualifying", "qualifying"), false, "questions are mandatory: a tree without questions is not complete");
assert.equal(gating.canVisitWizardStage(savedWithoutQuestions, "generate"), false, "creating waits for at least one question");
const noQuestionsBlocker = gating.wizardStageBlocker(savedWithoutQuestions, "generate");
assert.equal(noQuestionsBlocker.actionStage, "qualifying");
assert.equal(noQuestionsBlocker.message, qualifying.QUALIFYING_REQUIRED_MESSAGE);
const emptyButEnabled = { ...withStyle, qualifyingTree: { config: { enabled: true, maxQuestionsPerConversation: 3 }, questions: [] }, leadCaptureFields: [{ fieldKey: "full_name", enabled: true }] };
assert.equal(gating.canVisitWizardStage(emptyButEnabled, "generate"), false, "enabled without a single question does not open «Revisa y crea»");
const appointmentsNoLocations = { ...withStyle, operationalObjective: { objective: "appointments" }, locations: [] };
assert.equal(gating.wizardStageBlocker(appointmentsNoLocations, "agenda"), null, "la agenda ya no pide una sede aparte");
const savedWithQuestions = {
    ...withStyle,
    qualifyingTree: { config: { enabled: true, maxQuestionsPerConversation: 3 }, questions: [{ nodeKey: "pregunta_1" }] },
};
assert.equal(gating.canVisitWizardStage(savedWithQuestions, "lead_fields"), false, "with questions, lead data is not a separate step");
assert.equal(gating.canVisitWizardStage(savedWithQuestions, "generate"), false, "questions without saved data do not open «Revisa y crea»");
assert.equal(gating.isWizardStageFilled(savedWithQuestions, "qualifying", "generate"), false, "questions without saved data are not complete");
const savedFlow = { ...savedWithQuestions, leadCaptureFields: [{ fieldKey: "full_name", enabled: true }] };
assert.equal(gating.isWizardStageFilled(savedFlow, "qualifying", "generate"), true);
assert.equal(gating.canVisitWizardStage(savedFlow, "generate"), true);

// --- URL validation helper.
assert.equal(parts.isWizardStage("catalog"), true);
assert.equal(parts.isWizardStage("../admin"), false);
assert.equal(parts.isWizardStage(null), false);

// --- Stable v2 route ids map to the unchanged backend stages. Legacy links
// still open, then the router can canonicalize them.
assert.equal(journey.stageForRouteId("coordination"), "before_start");
assert.equal(journey.normalizeOnboardingRouteId("coordination"), "coordination");
assert.equal(journey.stageForRouteId("business.website"), "sources");
assert.equal(journey.stageForRouteId("business.social"), "sources");
assert.equal(journey.stageForRouteId("funnel.qualifying"), "qualifying");
assert.equal(journey.stageForRouteId("activate.google"), "connect");
assert.equal(journey.normalizeOnboardingRouteId("qualifying"), "funnel.qualifying");
assert.equal(journey.normalizeOnboardingRouteId("../admin"), null);
assert.equal(journey.sectionForStepId("business.catalog"), "business");
assert.equal(journey.sectionForStepId("funnel.summary"), "funnel");
assert.equal(journey.sectionForStepId("activate.meta"), "activate");
assert.equal(journey.isOnboardingRouteApplicable("funnel.locations", "meetings"), false);
assert.equal(journey.isOnboardingRouteApplicable("funnel.locations", "appointments"), false, "los enlaces viejos a Sedes caen en otro paso");
assert.equal(journey.isOnboardingRouteApplicable("funnel.schedule", "meetings"), true);
assert.equal(journey.connectRequirementForStepId("activate.notifications"), "notifications");
assert.equal(journey.connectRequirementForStepId("activate.telegram"), "telegram");
assert.equal(journey.connectRequirementForStepId("activate.website"), "website");
assert.equal(journey.connectRequirementForStepId("activate.meta-capi"), null);
assert.equal(journey.stepIdForConnectRequirement("website"), "activate.website");
assert.deepEqual(
    journey.CONNECT_SLIDE_ROUTE_IDS,
    ["activate.google", "activate.telegram", "activate.website", "activate.notifications", "activate.openai", "activate.waiting"],
    "connections are presented as six ordered slides",
);

const progressValues = new Map();
global.window = {
    localStorage: {
        getItem: (key) => progressValues.get(key) ?? null,
        setItem: (key, value) => progressValues.set(key, value),
    },
};
journey.writeJourneyProgress("project-1", "funnel.style");
assert.equal(journey.readJourneyProgress("project-1"), "funnel.style");
progressValues.set(journey.journeyProgressStorageKey("project-2"), JSON.stringify({ v: 1, stepId: "funnel.style" }));
assert.equal(journey.readJourneyProgress("project-2"), null, "unknown progress versions never override server state");
delete global.window;

// --- Coordination is a mandatory persisted gate before the three parts.
assert.deepEqual(coordination.validateOnboardingCoordination({
    method: "phone",
    countryCode: "+593",
    phone: "099 999 9999",
    email: "",
    consent: true,
}), {});
assert.ok(coordination.validateOnboardingCoordination({
    method: "phone",
    countryCode: "+593",
    phone: "123",
    email: "",
    consent: true,
}).phone);
assert.deepEqual(coordination.validateOnboardingCoordination({
    method: "email",
    countryCode: "+593",
    phone: "",
    email: "equipo@empresa.com",
    consent: true,
}), {});
assert.ok(coordination.validateOnboardingCoordination({
    method: "email",
    countryCode: "+593",
    phone: "",
    email: "correo-invalido",
    consent: false,
}).consent);
assert.match(wizardSource, /coordinationRequired \? "coordination"/, "missing coordination hard-gates every later URL");

// --- Drafts: restored only while the saved value is still the one it started from.
const server = { urls: { website: "https://a.com" }, otherUrls: [] };
const edited = { urls: { website: "https://b.com" }, otherUrls: [] };
const stored = { v: draft.DRAFT_VERSION, baseline: draft.fingerprint(server), value: edited, updatedAt: 1 };
assert.deepEqual(draft.resolveDraft(stored, server), { kind: "restored", value: edited });
assert.equal(draft.resolveDraft(stored, { urls: { website: "https://c.com" }, otherUrls: [] }).kind, "stale", "server changed meanwhile: never overwrite newer data");
assert.equal(draft.resolveDraft(null, server).kind, "none");
assert.equal(draft.resolveDraft({ v: 99, baseline: "x", value: edited }, server).kind, "none", "unknown draft versions are ignored");
assert.equal(draft.resolveDraft({ ...stored, value: server }, server).kind, "none", "a draft equal to the saved value is not a draft");
assert.equal(draft.fingerprint({ a: 1, b: 2 }), draft.fingerprint({ b: 2, a: 1 }), "key order does not matter");
assert.equal(draft.draftStorageKey("p1", "internal"), "sl-onb-draft:p1:internal:main");

// --- Calculators: real examples from the spec, and no division by zero.
assert.equal(calc.calculateAverageTicket(10000, 50), 200);
assert.equal(calc.calculateAverageTicket(10000, 0), null);
assert.equal(calc.calculateAverageTicket(null, 10), null);
assert.equal(calc.calculateLtv(200, 0.5, 24), 2400);
assert.equal(calc.calculateLtv(200, 0, 24), null);
assert.equal(calc.calculateCac(1000, 500, 10), 150);
assert.equal(calc.calculateCac(1000, null, 10), 100, "other spend is optional");
assert.equal(calc.calculateCac(0, 0, 10), null, "no spend, no CAC");
assert.equal(calc.calculateCac(1000, 500, 0), null);
assert.equal(calc.calculateAverageTicket(100, 3), 33.33, "rounded to cents");

// --- Recommendations are deterministic and never persist an invented value
// until the user explicitly applies the returned tree.
const fromCatalog = recommendations.buildQualifyingRecommendation(["Plan Growth", "Plan Scale", "Plan Growth"], "meetings");
assert.equal(fromCatalog.source, "business");
assert.deepEqual(fromCatalog.question.options.map((option) => option.label), ["Plan Growth", "Plan Scale"]);
const fromExample = recommendations.buildQualifyingRecommendation([], "appointments");
assert.equal(fromExample.source, "example");
assert.match(fromExample.explanation, /Ejemplo/);
const recommendedTree = recommendations.treeFromQualifyingRecommendation(fromCatalog);
assert.deepEqual(qualifying.validateQualifyingTree(recommendedTree), []);

// --- Recorded clips: an objective-specific clip wins, the shared one is the fallback.
const media = jiti("../../src/features/onboarding-bre/model/onboardingMediaManifest.ts");
const fakeManifest = { version: "v1", prefix: "x", items: { "agenda/main": {}, "agenda/main@meetings": {}, "internal/ticket": {} } };
assert.equal(media.resolveOnboardingMediaKey(fakeManifest, "agenda", null, "meetings"), "agenda/main@meetings");
assert.equal(media.resolveOnboardingMediaKey(fakeManifest, "agenda", "", "appointments"), "agenda/main", "falls back to the shared clip");
assert.equal(media.resolveOnboardingMediaKey(fakeManifest, "internal", "ticket", null), "internal/ticket");
assert.equal(media.resolveOnboardingMediaKey(fakeManifest, "style", null, "meetings"), null, "no clip, simulated example only");

console.log("onboardingStageParts: OK");
