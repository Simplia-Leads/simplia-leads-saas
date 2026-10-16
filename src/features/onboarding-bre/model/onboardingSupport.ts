import { STAGE_SHORT_LABELS, type WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import { ONBOARDING_STEP_COPY } from "@/features/onboarding-bre/model/onboardingStepCopy";

const ONBOARDING_SUPPORT_WHATSAPP = "593980267544";

export const buildOnboardingSupportWhatsAppUrl = (stage: WizardStage, rawQuestion: string): string => {
    const question = rawQuestion.trim() || "Necesito ayuda con este paso.";
    const message = [
        "Hola, necesito ayuda con mi configuración inicial de SimpliaLeads.",
        `Sección: ${STAGE_SHORT_LABELS[stage]}.`,
        `Paso: ${ONBOARDING_STEP_COPY[stage].title}`,
        `Pregunta: ${question}`,
    ].join("\n");
    return `https://wa.me/${ONBOARDING_SUPPORT_WHATSAPP}?text=${encodeURIComponent(message)}`;
};
