/**
 * Avisos preventivos (NUNCA bloqueantes) sobre configuraciones del árbol de
 * preguntas filtro que son válidas pero producen un resultado sorprendente en
 * la práctica — p. ej. una pregunta bloqueante que el tope nunca deja
 * alcanzar. Se muestran aparte de `validateQualifyingTree`, que sigue siendo
 * la única fuente de errores que impiden guardar.
 *
 * Deliberadamente separado de `qualifyingTree.ts` y SIN espejo en
 * supabase/functions/_shared/: el backend nunca lee estos avisos, son solo
 * para la pantalla del negocio. No lo repliques a Deno.
 *
 * `successorsOf`/la caminata por profundidad mínima se reimplementan aquí a
 * propósito, en vez de exportarlas desde `qualifyingTree.ts`, para no tocar
 * ese archivo: está cubierto por tests/features/qualifyingTreeParity.test.mjs
 * y cualquier cambio ahí obliga a mantener el espejo Deno en sincronía.
 */

import {
    effectiveMaxQuestions,
    orderQualifyingQuestions,
    qualifyingTreeDepth,
    QUALIFYING_PERSISTED_CAPTURES,
    type QualifyingQuestion,
    type QualifyingTree,
} from "./qualifyingTree";

export interface QualifyingQuestionNumbering {
    /** Número real que usa el prompt (P1, P2, ...) — igual al de `buildQualifyingTreeBlock`. */
    number: number;
    /** false = no hay ningún camino desde la raíz hasta aquí; el árbol nunca la alcanza. */
    reachable: boolean;
}

export interface QualifyingWarning {
    id: string;
    questionKey?: string;
    message: string;
}

const successorsOf = (question: QualifyingQuestion): string[] => {
    if (question.answerKind === "free_text") {
        return question.nextQuestionKey ? [question.nextQuestionKey] : [];
    }
    return question.options
        .filter((option) => option.outcome === "continue" && option.nextQuestionKey)
        .map((option) => option.nextQuestionKey as string);
};

/**
 * Profundidad MÍNIMA (en preguntas, raíz = 1) desde la raíz a cada nodo
 * alcanzable — BFS, así que es el camino más corto posible. Sirve para saber
 * si una pregunta es alcanzable EN EL MEJOR DE LOS CASOS: si ni siquiera su
 * camino más corto entra en el tope, ninguna respuesta del cliente la salva.
 */
const minDepthFromRoot = (questions: QualifyingQuestion[]): Map<string, number> => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const root = questions.find((question) => question.isRoot);
    const depths = new Map<string, number>();
    if (!root) return depths;

    const queue: Array<{ key: string; depth: number }> = [{ key: root.nodeKey, depth: 1 }];
    while (queue.length) {
        const current = queue.shift() as { key: string; depth: number };
        if (depths.has(current.key)) continue;
        const question = byKey.get(current.key);
        if (!question) continue;
        depths.set(current.key, current.depth);
        for (const next of successorsOf(question)) {
            if (!depths.has(next)) queue.push({ key: next, depth: current.depth + 1 });
        }
    }
    return depths;
};

/**
 * Numeración real de cada pregunta (la que ve el modelo, P1..Pn) más si el
 * árbol de verdad puede llegar a ella. Reusa `orderQualifyingQuestions` para
 * que el número mostrado en el editor sea SIEMPRE el mismo que compila el
 * prompt — nunca el de la posición en la lista del editor, que puede diferir
 * en cuanto el árbol se ramifica.
 */
export const qualifyingQuestionNumbering = (
    questions: QualifyingQuestion[],
): Record<string, QualifyingQuestionNumbering> => {
    const ordered = orderQualifyingQuestions(questions);
    const depths = minDepthFromRoot(questions);
    const result: Record<string, QualifyingQuestionNumbering> = {};
    ordered.forEach((question, index) => {
        result[question.nodeKey] = { number: index + 1, reachable: depths.has(question.nodeKey) };
    });
    return result;
};

const questionLabel = (question: QualifyingQuestion, numbering: Record<string, QualifyingQuestionNumbering>) => {
    const number = numbering[question.nodeKey]?.number;
    return `"${number ? `P${number}: ` : ""}${question.question}"`;
};

/**
 * Avisos que NO impiden guardar: configuraciones válidas que producen un
 * resultado sorprendente. Se muestran junto a (nunca en vez de) los errores
 * de `validateQualifyingTree`.
 */
export const collectQualifyingWarnings = (tree: QualifyingTree): QualifyingWarning[] => {
    const { config, questions } = tree;
    if (!config.enabled || !questions.length) return [];

    const warnings: QualifyingWarning[] = [];
    const numbering = qualifyingQuestionNumbering(questions);
    const depths = minDepthFromRoot(questions);
    const cap = effectiveMaxQuestions(tree);
    const deepestBranch = qualifyingTreeDepth(questions);
    const persistedVariables = new Set<string>(QUALIFYING_PERSISTED_CAPTURES.map((entry) => entry.variable));

    // 1) Bloqueante que el tope nunca deja alcanzar, responda lo que responda el cliente.
    if (!config.askAllQuestions) {
        for (const question of questions) {
            if (!question.isRequired) continue;
            const minDepth = depths.get(question.nodeKey);
            if (minDepth !== undefined && minDepth > cap) {
                warnings.push({
                    id: `unreachable-required:${question.nodeKey}`,
                    questionKey: question.nodeKey,
                    message: `${questionLabel(question, numbering)} está marcada como bloqueante, pero con el tope actual (${cap}) el asistente nunca llega a hacerla — deja de bloquear el agendamiento para todos los clientes.`,
                });
            }
        }
    }

    // 2) Alguna rama es más larga que el tope: no todos los clientes reciben el árbol completo.
    if (!config.askAllQuestions && deepestBranch > cap) {
        warnings.push({
            id: "branch-longer-than-cap",
            message: `Al menos una rama del árbol tiene ${deepestBranch} preguntas de profundidad, pero el tope es ${cap}. Los clientes que caigan en esa rama no llegarán a las últimas preguntas.`,
        });
    }

    // 3) Pregunta abierta sin dónde guardar la respuesta: se pregunta y se descarta.
    for (const question of questions) {
        if (question.answerKind === "free_text" && !question.captureVariable) {
            warnings.push({
                id: `free-text-no-capture:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `${questionLabel(question, numbering)} es de texto libre pero no tiene dónde guardar la respuesta — el asistente la pregunta y la respuesta se pierde.`,
            });
        }
    }

    // 4) Dos opciones con el mismo texto dentro de la misma pregunta: la validación
    //    solo detecta `optionKey` duplicada, no que el cliente vea el mismo texto dos veces.
    for (const question of questions) {
        const seenLabels = new Map<string, number>();
        for (const option of question.options) {
            const normalized = option.label.trim().toLowerCase();
            if (!normalized) continue;
            seenLabels.set(normalized, (seenLabels.get(normalized) ?? 0) + 1);
        }
        const [firstDuplicate] = [...seenLabels.entries()].filter(([, count]) => count > 1);
        if (firstDuplicate) {
            warnings.push({
                id: `duplicate-option-label:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `${questionLabel(question, numbering)} tiene opciones con el mismo texto ("${firstDuplicate[0]}") — el cliente las verá repetidas y no podrá distinguirlas.`,
            });
        }
    }

    // 5) Captura a una variable que nunca se persiste (hoy solo `lead_clasificacion`).
    for (const question of questions) {
        const variablesInUse = [question.captureVariable, ...question.options.map((option) => option.captureVariable)]
            .filter((value): value is NonNullable<typeof value> => Boolean(value));
        for (const variable of variablesInUse) {
            if (!persistedVariables.has(variable)) {
                warnings.push({
                    id: `capture-not-persisted:${question.nodeKey}:${variable}`,
                    questionKey: question.nodeKey,
                    message: `${questionLabel(question, numbering)} guarda la respuesta en "${variable}", que no se persiste en ningún lado (no llega a la ficha del lead ni a Chatwoot) — la respuesta se pierde igual.`,
                });
            }
        }
    }

    return warnings;
};
