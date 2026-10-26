import type { OnboardingBreProjectV1 } from "../domain/types";
import type { WizardStage } from "./onboardingParts";

/**
 * Which onboarding steps can be opened, and which already hold real data.
 * Moved verbatim from ProjectWizard (2026-10-15) so the URL step (`?paso=`)
 * is validated with exactly the same rules and the rules can be tested.
 * Do not loosen these to make navigation "easier": the server enforces the
 * same order (assertBaseCompleted in onboarding-bre-api).
 */
/** Preguntas decididas = el negocio ya dijo «sí» (y armó el árbol) o «no». */
export const isQualifyingDecided = (project: OnboardingBreProjectV1): boolean => Boolean(project.qualifyingTree);
export const isQualifyingEnabled = (project: OnboardingBreProjectV1): boolean => Boolean(project.qualifyingTree?.config.enabled);

export const canVisitWizardStage = (project: OnboardingBreProjectV1, target: WizardStage): boolean => {
    const baseDone = Boolean(project.completionEvent);
    if (target === "before_start") return true;
    if (target === "sources") return true;
    if (target === "processing") return project.sources.length > 0;
    if (target === "gaps") return project.contextFields.length > 0 && project.status !== "scraping";
    if (target === "internal") return baseDone || Boolean(project.internalData) || project.currentStep === "internal" || (project.sources.length > 0 && (project.status === "scraping" || project.dynamicQuestions.length === 0));
    // El catálogo no lee context_fields (2026-09-16), así que se abre en
    // cuanto hay Datos internos guardados.
    if (target === "catalog") return baseDone || Boolean(project.internalData);
    // Orden 2026-10-26: objetivo → (sedes) → agenda → estilo → preguntas y
    // datos → generar. Lo ya guardado sigue abierto: un proyecto que armó sus
    // preguntas con el orden anterior no queda bloqueado fuera de ellas.
    if (target === "objective") return baseDone;
    if (target === "locations") return project.operationalObjective?.objective === "appointments";
    if (target === "agenda") return Boolean(project.operationalObjective);
    if (target === "style") return Boolean(project.agendaConfig) || Boolean(project.stylePreference);
    if (target === "qualifying") return (baseDone || Boolean(project.internalData))
        && (Boolean(project.stylePreference) || isQualifyingDecided(project));
    if (target === "lead_fields") return !isQualifyingEnabled(project)
        && (isQualifyingDecided(project) || project.leadCaptureFields.length > 0);
    if (target === "generate") return Boolean(project.promptVersion) || (Boolean(project.stylePreference)
        && (isQualifyingDecided(project) || project.leadCaptureFields.length > 0)
        && project.leadCaptureFields.length > 0);
    if (target === "review") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
    if (target === "connect") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
    return false;
};

export type WizardStageBlocker = {
    message: string;
    actionLabel: string;
    actionStage: WizardStage;
};

const businessContextBlocker = (project: OnboardingBreProjectV1): WizardStageBlocker => {
    if (project.sources.length === 0) {
        return {
            message: "Primero agrega la página web de tu negocio para preparar la información de tu asistente.",
            actionLabel: "Agregar mi web",
            actionStage: "sources",
        };
    }
    if (!project.internalData) {
        return {
            message: project.status === "scraping"
                ? "Estamos leyendo tu web en segundo plano. Mientras terminamos, completa tus números de venta para poder continuar después."
                : "Antes de continuar, completa tus números de venta.",
            actionLabel: "Completar números de venta",
            actionStage: "internal",
        };
    }
    if (project.status === "scraping" || project.contextFields.length === 0) {
        return {
            message: "Todavía estamos leyendo tu web y tus redes. Te avisaremos aquí cuando la información esté lista para revisar.",
            actionLabel: "Ver avance del análisis",
            actionStage: "processing",
        };
    }
    if (project.dynamicQuestions.length > 0) {
        return {
            message: "Encontramos información que necesitas confirmar o completar antes de continuar.",
            actionLabel: "Revisar lo encontrado",
            actionStage: "gaps",
        };
    }
    return {
        message: "Estamos terminando de preparar la información de tu negocio. Revisa el resultado para continuar.",
        actionLabel: "Revisar mi información",
        actionStage: "gaps",
    };
};

/**
 * Explains the first real prerequisite for a locked destination and points to
 * the exact step where the person can resolve it. This deliberately replaces
 * backend-oriented errors such as “completa los puntos 1 al 9”.
 */
export const wizardStageBlocker = (
    project: OnboardingBreProjectV1,
    target: WizardStage,
): WizardStageBlocker | null => {
    if (canVisitWizardStage(project, target)) {
        // Agenda can be opened after choosing an objective, but appointments
        // still require at least one location before they can be saved.
        if (target === "agenda" && project.operationalObjective?.objective === "appointments" && project.locations.length === 0) {
            return {
                message: "Antes de configurar los horarios, agrega al menos una sede para tus citas.",
                actionLabel: "Agregar una sede",
                actionStage: "locations",
            };
        }
        return null;
    }

    if (target === "processing" || target === "internal") {
        return {
            message: "Primero agrega la página web de tu negocio para iniciar el análisis.",
            actionLabel: "Agregar mi web",
            actionStage: "sources",
        };
    }
    if (target === "gaps") {
        if (project.status === "scraping") {
            return {
                message: "Todavía estamos leyendo tu web y tus redes. Puedes completar tus números de venta mientras terminamos.",
                actionLabel: "Completar números de venta",
                actionStage: "internal",
            };
        }
        return businessContextBlocker(project);
    }
    if (target === "catalog" || (target === "qualifying" && !project.completionEvent && !project.internalData)) {
        return {
            message: "Antes de continuar, completa tus números de venta.",
            actionLabel: "Completar números de venta",
            actionStage: "internal",
        };
    }
    if (target === "objective") return businessContextBlocker(project);
    if (target === "qualifying") {
        return {
            message: "Primero elige el tono y el uso de emojis de tu asistente.",
            actionLabel: "Elegir estilo",
            actionStage: "style",
        };
    }
    if (target === "locations" || target === "agenda") {
        return {
            message: "Primero elige si quieres conseguir citas presenciales o reuniones en línea.",
            actionLabel: "Elegir mi objetivo",
            actionStage: "objective",
        };
    }
    if (target === "lead_fields") {
        return {
            message: isQualifyingEnabled(project)
                ? "Como tu asistente hará preguntas antes de agendar, los datos se eligen dentro de «Qué preguntar antes», en cada respuesta que lleva a la agenda."
                : "Primero decide si tu asistente hará preguntas antes de pasar a la cita o reunión.",
            actionLabel: isQualifyingEnabled(project) ? "Ir a mis preguntas" : "Decidir preguntas",
            actionStage: "qualifying",
        };
    }
    if (target === "style") {
        return {
            message: "Primero configura los horarios y las reglas de tu agenda.",
            actionLabel: "Configurar horarios",
            actionStage: "agenda",
        };
    }
    if (target === "generate") {
        if (!project.stylePreference) {
            return {
                message: "Primero elige el tono y el uso de emojis de tu asistente.",
                actionLabel: "Elegir estilo",
                actionStage: "style",
            };
        }
        return {
            message: "Primero elige qué datos pedirá tu asistente a cada lead.",
            actionLabel: isQualifyingEnabled(project) || !isQualifyingDecided(project) ? "Ir a mis preguntas" : "Elegir datos del lead",
            actionStage: isQualifyingEnabled(project) || !isQualifyingDecided(project) ? "qualifying" : "lead_fields",
        };
    }
    if (target === "review" || target === "connect") {
        return {
            message: "Primero revisa la configuración y genera tu asistente.",
            actionLabel: "Revisar y crear",
            actionStage: "generate",
        };
    }
    return null;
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
        // Con preguntas activas el paso incluye los datos: sin datos guardados no está completo.
        case "qualifying": return isQualifyingDecided(project)
            && (!isQualifyingEnabled(project) || project.leadCaptureFields.length > 0);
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
