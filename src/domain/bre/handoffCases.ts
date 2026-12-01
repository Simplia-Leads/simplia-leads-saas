/**
 * Los casos en los que el asistente le pasa un lead a una persona del equipo, en palabras del negocio
 * (Operación → tiempo de respuesta del asesor, fase 3 del rediseño, 2026-12-01).
 *
 * Se arma solo, sin modelo: las rutas del árbol publicado que terminan en «pasa a una persona»
 * (`enumerateQualifyingRoutes`), la oferta de contacto si el negocio la encendió, y los casos que existen en
 * TODO negocio porque los decide el motor y no el árbol (pedir una persona, aceptar «¿desea que le avise?», que el
 * asistente lo prometa, que falle o que no se guarde una reserva). Cada caso coincide con un correo real al
 * asesor y al negocio (`qualification-handoff-dispatcher`).
 *
 * Nunca menciona la herramienta de mensajería: el dueño lo pidió explícitamente para esta tarjeta.
 */
import type { QualifyingTree } from "./qualifyingTree";
import { enumerateQualifyingRoutes } from "./qualifyingRoutes";

export type HandoffCaseSource = "tree" | "offer" | "always";

export interface HandoffCase {
    id: string;
    title: string;
    detail: string;
    source: HandoffCaseSource;
}

/** Los que no dependen del árbol: los decide el motor en cualquier negocio. */
export const ALWAYS_HANDOFF_CASES: readonly HandoffCase[] = [
    {
        id: "asked_for_person",
        title: "Pide hablar con una persona",
        detail: "En cualquier momento de la conversación, por ejemplo «quiero hablar con un asesor».",
        source: "always",
    },
    {
        id: "accepts_notice",
        title: "Acepta que le avisen a una persona",
        detail: "El asistente le pregunta «¿desea que le avise a nuestro equipo?» y el cliente responde que sí.",
        source: "always",
    },
    {
        id: "model_promised",
        title: "El asistente le dijo que una persona lo contactará",
        detail: "Aunque no venga de una pregunta, se avisa igual: lo que se le promete al cliente siempre llega a alguien.",
        source: "always",
    },
    {
        id: "model_failed",
        title: "El asistente no pudo responder",
        detail: "Se le pidió disculpas y espera una respuesta por el mismo chat.",
        source: "always",
    },
    {
        id: "booking_failed",
        title: "No se pudo guardar su reserva",
        detail: "Pidió una cita o reunión y no quedó guardada: hay que confirmarla con él y registrarla a mano.",
        source: "always",
    },
    {
        id: "handoff_no_engine",
        title: "Pide una persona sin preguntas publicadas",
        detail: "Si el asistente todavía no tiene una versión publicada, toda petición de una persona se avisa al equipo.",
        source: "always",
    },
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * La instantánea publicada (`bre.prompt_versions.qualifying_tree_snapshot`) ya tiene la forma de `QualifyingTree`.
 * Aquí solo se comprueba lo mínimo para no romper la pantalla con una instantánea vieja o vacía.
 */
export const parsePublishedTree = (raw: unknown): QualifyingTree | null => {
    if (!isRecord(raw) || !isRecord(raw.config) || !Array.isArray(raw.questions)) return null;
    const questionsLookValid = raw.questions.every((question) =>
        isRecord(question) && typeof question.nodeKey === "string" && Array.isArray(question.options));
    return questionsLookValid ? (raw as unknown as QualifyingTree) : null;
};

const describeRoute = (steps: ReadonlyArray<{ question: string; answer: string }>) =>
    steps.map((step) => `${step.question.trim()} → «${step.answer.trim()}»`).join(" · ");

export const buildHandoffCases = (input: { published: boolean; tree: unknown }): HandoffCase[] => {
    const cases: HandoffCase[] = [];
    const tree = input.published ? parsePublishedTree(input.tree) : null;

    if (tree?.config.enabled) {
        const { routes, truncated } = enumerateQualifyingRoutes(tree);
        routes
            .filter((route) => route.result === "handoff")
            .forEach((route, index) => {
                cases.push({
                    id: `tree_${index + 1}`,
                    title: `Responde así a las preguntas (${index + 1})`,
                    detail: `${describeRoute(route.steps)}${route.collectsData ? ". Antes de pasar al equipo, el asistente le pide sus datos." : "."}`,
                    source: "tree",
                });
            });
        if (truncated) {
            cases.push({
                id: "tree_more",
                title: "Y otras combinaciones de respuestas",
                detail: "El árbol tiene más caminos de los que se listan aquí; todos los que terminan en «pasar al equipo» avisan igual.",
                source: "tree",
            });
        }
    }

    const config = tree?.config as (QualifyingTree["config"] & { offerContactEnabled?: unknown }) | undefined;
    if (config?.offerContactEnabled === true) {
        cases.push({
            id: "contact_offer",
            title: "Pide que lo contacten en lugar de agendar",
            detail: "El negocio ofrece «contactar con un asesor sin agendar»: si el cliente lo elige, o pide solo la cotización, pasa al equipo.",
            source: "offer",
        });
    }

    return [...cases, ...ALWAYS_HANDOFF_CASES.filter((item) => item.id !== "handoff_no_engine" || !input.published)];
};
