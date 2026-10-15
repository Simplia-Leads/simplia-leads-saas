import type { OnboardingBreProjectV1 } from "../domain/types";
import type { WizardStage } from "./onboardingParts";

/**
 * Which onboarding steps can be opened, and which already hold real data.
 * Moved verbatim from ProjectWizard (2026-10-15) so the URL step (`?paso=`)
 * is validated with exactly the same rules and the rules can be tested.
 * Do not loosen these to make navigation "easier": the server enforces the
 * same order (assertBaseCompleted in onboarding-bre-api).
 */
export const canVisitWizardStage = (project: OnboardingBreProjectV1, target: WizardStage): boolean => {
    const baseDone = Boolean(project.completionEvent);
    if (target === "before_start") return true;
    if (target === "sources") return true;
    if (target === "processing") return project.sources.length > 0;
    if (target === "gaps") return project.contextFields.length > 0 && project.status !== "scraping";
    if (target === "internal") return baseDone || Boolean(project.internalData) || project.currentStep === "internal" || (project.sources.length > 0 && (project.status === "scraping" || project.dynamicQuestions.length === 0));
    // Catálogo y preguntas filtro no leen context_fields (2026-09-16), así
    // que se abren en cuanto hay Datos internos guardados — no hace falta
    // esperar a que el contexto base esté cerrado.
    if (target === "catalog" || target === "qualifying") return baseDone || Boolean(project.internalData);
    if (target === "objective") return baseDone;
    if (target === "locations") return project.operationalObjective?.objective === "appointments";
    if (target === "agenda") return Boolean(project.operationalObjective);
    if (target === "lead_fields") return Boolean(project.agendaConfig);
    if (target === "style") return project.leadCaptureFields.length > 0;
    if (target === "generate") return Boolean(project.stylePreference);
    if (target === "review") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
    if (target === "connect") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
    return false;
};

// Verde/gris real por sección (2026-09-16), no por posición respecto al
// paso activo: cada caso mira el dato real de esa sección específica.
// "Bienvenida" also counts as done once sources exist — with the step in
// the URL a user can come back to it, and it must not turn grey again.
export const isWizardStageFilled = (project: OnboardingBreProjectV1, target: WizardStage, activeStage: WizardStage): boolean => {
    switch (target) {
        case "before_start": return activeStage !== "before_start" || project.sources.length > 0;
        case "sources": return project.sources.length > 0;
        case "processing": return project.status !== "scraping" && project.contextFields.length > 0;
        case "gaps": return project.contextFields.length > 0 && project.dynamicQuestions.length === 0;
        case "internal": return Boolean(project.internalData);
        case "catalog": return (project.catalog?.items.length ?? 0) > 0;
        case "qualifying": return (project.qualifyingTree?.questions.length ?? 0) > 0;
        case "objective": return Boolean(project.operationalObjective);
        case "locations": return project.locations.length > 0;
        case "agenda": return Boolean(project.agendaConfig);
        case "lead_fields": return project.leadCaptureFields.length > 0;
        case "style": return Boolean(project.stylePreference);
        case "generate": return Boolean(project.promptVersion);
        case "review": return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
        case "connect": return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
        default: return false;
    }
};
