import type { GuideVideo, IntegrationGuide, IntegrationGuideStep } from "./types";

/**
 * Turns a guide into the ordered slides the in-app viewer shows — the same
 * order as the approved decks: overview, benefits, requirements, one slide
 * per step, the optional text-only steps, the full video, then questions.
 * Empty sections are skipped instead of rendering a blank slide.
 */
export type GuideSlide =
    | { kind: "intro"; label: string }
    | { kind: "benefits"; label: string }
    | { kind: "requirements"; label: string }
    | { kind: "step"; label: string; step: IntegrationGuideStep; stepNumber: number; stepTotal: number }
    | { kind: "textSteps"; label: string }
    | { kind: "video"; label: string; video: GuideVideo }
    | { kind: "faq"; label: string };

export const buildGuideSlides = (guide: IntegrationGuide): GuideSlide[] => {
    const slides: GuideSlide[] = [{ kind: "intro", label: "Cómo funciona" }];
    if (guide.benefits.length > 0) slides.push({ kind: "benefits", label: "Para qué te sirve" });
    if (guide.requirements.length > 0 || guide.dataChips.length > 0) slides.push({ kind: "requirements", label: "Lo que necesitas" });
    guide.steps.forEach((step, index) => {
        slides.push({ kind: "step", label: step.title, step, stepNumber: index + 1, stepTotal: guide.steps.length });
    });
    if (guide.textSteps && guide.textSteps.items.length > 0) slides.push({ kind: "textSteps", label: guide.textSteps.title });
    // Una diapositiva por videoguía. Con una sola etiqueta "Video completo" para todas, el índice
    // del diálogo repetía el mismo nombre y no se sabía cuál era cuál.
    guide.videos.forEach((video) => {
        slides.push({ kind: "video", label: video.title || "Video completo", video });
    });
    if (guide.faq.length > 0 || guide.closing) slides.push({ kind: "faq", label: "Dudas comunes" });
    return slides;
};
