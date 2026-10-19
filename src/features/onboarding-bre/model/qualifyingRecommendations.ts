import type { BreOperationalObjective } from "@/features/onboarding-bre/domain/types";
import type { QualifyingQuestion, QualifyingTree } from "@/domain/bre/qualifyingTree";

export type QualifyingRecommendation = {
    id: "catalog-interest" | "guided-example";
    title: string;
    explanation: string;
    source: "business" | "example";
    question: QualifyingQuestion;
};

const cleanNames = (names: string[]) => [...new Set(names.map((name) => name.trim()).filter(Boolean))].slice(0, 6);

export const buildQualifyingRecommendation = (
    catalogItemNames: string[],
    objective: BreOperationalObjective | null | undefined,
): QualifyingRecommendation => {
    const names = cleanNames(catalogItemNames);
    if (names.length >= 2) {
        return {
            id: "catalog-interest",
            title: "Empezar por lo que vendes",
            explanation: "Usa los nombres reales de tu catálogo para saber qué busca cada cliente.",
            source: "business",
            question: {
                nodeKey: "producto_interes",
                question: "¿Qué producto o servicio te interesa?",
                isRoot: true,
                isRequired: false,
                answerKind: "single_choice",
                fallbackOutcome: "handoff",
                options: names.map((name, index) => ({
                    optionKey: `producto_${index + 1}`,
                    label: name,
                    outcome: "qualify",
                    captureVariable: "producto_interes",
                    captureValue: name,
                })),
            },
        };
    }

    const goal = objective === "meetings" ? "reunión" : "cita";
    return {
        id: "guided-example",
        title: "Separar quién está listo para avanzar",
        explanation: `Ejemplo adaptable para distinguir a quien quiere agendar una ${goal} de quien primero necesita orientación.`,
        source: "example",
        question: {
            nodeKey: "intencion_principal",
            question: "¿Qué te gustaría hacer ahora?",
            isRoot: true,
            isRequired: false,
            answerKind: "single_choice",
            fallbackOutcome: "handoff",
            options: [
                { optionKey: "agendar", label: `Quiero agendar una ${goal}`, outcome: "qualify" },
                { optionKey: "orientacion", label: "Necesito orientación primero", outcome: "handoff" },
            ],
        },
    };
};

export const treeFromQualifyingRecommendation = (recommendation: QualifyingRecommendation): QualifyingTree => ({
    config: { enabled: true, maxQuestionsPerConversation: 3, askAllQuestions: true },
    questions: [recommendation.question],
});
