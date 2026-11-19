import { normalizeHandoffFieldKeys, type QualifyingOutcome, type QualifyingTree } from './qualifyingTree';
import type { QualifyingPathStep } from './leadFieldConditions';

export interface QualifyingRouteStep {
    nodeKey: string;
    question: string;
    answer: string;
}

export interface QualifyingRoutePreview {
    id: string;
    steps: QualifyingRouteStep[];
    result: 'qualify' | 'handoff' | 'disqualify';
    /** Termina en una respuesta con «Pedir datos antes de pasar al equipo»: pide datos y después deriva. */
    collectsData?: boolean;
    /** Lo que pide esa salida antes de pasar al equipo; `null` = sin lista propia (regla de antes). */
    handoffFieldKeys?: string[] | null;
    /** Lo que el runtime registraría en `state.path` al recorrer esta ruta. */
    path: QualifyingPathStep[];
    /** Capturas acumuladas, igual que `state.captures` (para datos con la condición antigua). */
    captures: Record<string, string>;
}

/** Enumerates published or draft branch outcomes without making model calls. */
export const enumerateQualifyingRoutes = (tree: QualifyingTree, maxRoutes = 100): {
    routes: QualifyingRoutePreview[];
    truncated: boolean;
} => {
    const routes: QualifyingRoutePreview[] = [];
    let truncated = false;
    if (!tree.config.enabled) return { routes, truncated };
    const root = tree.questions.find((question) => question.isRoot);
    if (!root) return { routes, truncated };
    const questions = new Map(tree.questions.map((question) => [question.nodeKey, question]));
    type Trail = { steps: QualifyingRouteStep[]; path: QualifyingPathStep[]; captures: Record<string, string> };
    const finish = (trail: Trail, outcome?: QualifyingOutcome | null, collectsData = false, handoffFieldKeys: string[] | null = null) => {
        if (routes.length >= maxRoutes) { truncated = true; return; }
        routes.push({
            id: `ruta_${routes.length + 1}`,
            steps: trail.steps,
            result: outcome === 'qualify' ? 'qualify'
                : outcome === 'disqualify' ? 'disqualify' : 'handoff',
            ...(collectsData && outcome === 'handoff' ? { collectsData: true, handoffFieldKeys } : {}),
            path: trail.path,
            captures: trail.captures,
        });
    };
    const walk = (key: string, trail: Trail, visited: Set<string>) => {
        if (routes.length >= maxRoutes) { truncated = true; return; }
        const question = questions.get(key);
        if (!question || visited.has(key) || visited.size >= 20) {
            finish(trail, 'handoff');
            return;
        }
        const seen = new Set([...visited, key]);
        const advance = (
            answer: string,
            step: QualifyingPathStep,
            captures: Record<string, string>,
            outcome?: QualifyingOutcome | null,
            next?: string | null,
            collectsData = false,
            handoffFieldKeys: string[] | null = null,
        ) => {
            const nextTrail: Trail = {
                steps: [...trail.steps, { nodeKey: key, question: question.question, answer }],
                path: [...trail.path, step],
                captures,
            };
            if (outcome === 'continue' && next) walk(next, nextTrail, seen);
            else finish(nextTrail, outcome, collectsData, handoffFieldKeys);
        };
        if (question.answerKind === 'free_text') {
            advance('Respuesta libre', { nodeKey: key, exit: 'completion', optionKeys: [] }, trail.captures,
                question.nextQuestionKey ? 'continue' : question.completionOutcome, question.nextQuestionKey,
                !question.nextQuestionKey && question.completionCollectDataBeforeHandoff === true,
                normalizeHandoffFieldKeys(question.completionHandoffFieldKeys));
        } else {
            for (const option of [...question.options].sort((a, b) =>
                (a.displayOrder ?? 0) - (b.displayOrder ?? 0))) {
                const captures = { ...trail.captures };
                if (option.captureVariable && option.captureValue?.trim()) {
                    const prior = captures[option.captureVariable];
                    const values = new Set(prior ? prior.split(', ').filter(Boolean) : []);
                    values.add(option.captureValue.trim());
                    captures[option.captureVariable] = [...values].join(', ');
                }
                advance(option.label, { nodeKey: key, exit: 'option', optionKeys: [option.optionKey] }, captures,
                    option.outcome, option.nextQuestionKey, option.collectDataBeforeHandoff === true,
                    normalizeHandoffFieldKeys(option.handoffFieldKeys));
            }
        }
        if (!question.isRequired) {
            advance('Sin respuesta', { nodeKey: key, exit: 'fallback', optionKeys: [] }, trail.captures,
                question.fallbackOutcome, question.fallbackQuestionKey, question.fallbackCollectDataBeforeHandoff === true,
                normalizeHandoffFieldKeys(question.fallbackHandoffFieldKeys));
        }
    };
    walk(root.nodeKey, { steps: [], path: [], captures: {} }, new Set());
    return { routes, truncated };
};
