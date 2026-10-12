import type { QualifyingOutcome, QualifyingTree } from './qualifyingTree';

export interface QualifyingRouteStep {
    nodeKey: string;
    question: string;
    answer: string;
}

export interface QualifyingRoutePreview {
    id: string;
    steps: QualifyingRouteStep[];
    result: 'qualify' | 'handoff' | 'disqualify';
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
    const finish = (steps: QualifyingRouteStep[], outcome?: QualifyingOutcome | null) => {
        if (routes.length >= maxRoutes) { truncated = true; return; }
        routes.push({
            id: `ruta_${routes.length + 1}`,
            steps,
            result: outcome === 'qualify' ? 'qualify'
                : outcome === 'disqualify' ? 'disqualify' : 'handoff',
        });
    };
    const walk = (key: string, steps: QualifyingRouteStep[], visited: Set<string>) => {
        if (routes.length >= maxRoutes) { truncated = true; return; }
        const question = questions.get(key);
        if (!question || visited.has(key) || visited.size >= 20) {
            finish(steps, 'handoff');
            return;
        }
        const seen = new Set([...visited, key]);
        const advance = (answer: string, outcome?: QualifyingOutcome | null, next?: string | null) => {
            const path = [...steps, { nodeKey: key, question: question.question, answer }];
            if (outcome === 'continue' && next) walk(next, path, seen);
            else finish(path, outcome);
        };
        if (question.answerKind === 'free_text') {
            advance('Respuesta libre', question.nextQuestionKey ? 'continue' : question.completionOutcome,
                question.nextQuestionKey);
        } else {
            for (const option of [...question.options].sort((a, b) =>
                (a.displayOrder ?? 0) - (b.displayOrder ?? 0))) {
                advance(option.label, option.outcome, option.nextQuestionKey);
            }
        }
        if (!question.isRequired) advance('Sin respuesta', question.fallbackOutcome, question.fallbackQuestionKey);
    };
    walk(root.nodeKey, [], new Set());
    return { routes, truncated };
};
