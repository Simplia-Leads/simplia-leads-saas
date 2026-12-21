/**
 * Avisos preventivos (NUNCA bloqueantes) sobre configuraciones del árbol de
 * preguntas filtro que son válidas pero producen un resultado sorprendente en
 * la práctica. Se muestran aparte de `validateQualifyingTree`, que sigue siendo
 * la única fuente de errores que impiden guardar.
 *
 * Deliberadamente separado de `qualifyingTree.ts` y SIN espejo en
 * supabase/functions/_shared/: el backend nunca lee estos avisos, son solo
 * para la pantalla del negocio. No lo repliques a Deno.
 *
 * `successorsOf`/la caminata por profundidad mínima se reimplementan aquí
 * para mantener este cálculo de UI fuera del espejo Deno del compilador.
 */

import {
    orderQualifyingQuestions,
    qualifyingTreeDepth,
    QUALIFYING_PERSISTED_CAPTURES,
    type QualifyingQuestion,
    type QualifyingTree,
} from "./qualifyingTree";
import { canReachBooking } from "./qualifyingRuntime";
import { hasLeadFieldCondition, leadFieldGeneralScope, leadFieldStorageKey, type LeadFieldCondition } from "./leadFieldConditions";
import { collectsDataBeforeHandoff, listQualifyingExits, teamFieldKeysInUse, teamFieldsForExit, type FlowLeadField } from "./qualifyingFlow";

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

/** Aviso (no bloquea) cuando un recorrido ya va por la 4.ª pregunta seguida. Es el mismo para todos los negocios. */
export const DEEP_QUESTION_WARNING_MESSAGE = "Tu recorrido ya va por la 4.ª pregunta seguida. Con cada pregunta extra, más clientes dejan de responder antes de agendar o de hablar con tu equipo. Deja solo las que cambian el camino. Los demás detalles pídelos en «Datos del lead» o déjalos para tu asesor.";

/** Desde esta pregunta seguida el recorrido se considera largo. */
export const DEEP_QUESTION_LEVEL = 4;

/**
 * La primera pregunta (en el orden P1..Pn) que algún recorrido alcanza como 4.ª o más, o null. Cuenta la
 * profundidad del camino MÁS LARGO hasta cada pregunta: basta un camino de cuatro para que ese cliente ya haya
 * respondido tres antes.
 */
export const firstDeepQuestion = (questions: QualifyingQuestion[]): QualifyingQuestion | null => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const root = questions.find((question) => question.isRoot);
    if (!root) return null;
    const longest = new Map<string, number>();
    const walk = (key: string, depth: number, path: Set<string>) => {
        if (path.has(key)) return;
        const question = byKey.get(key);
        if (!question) return;
        longest.set(key, Math.max(longest.get(key) ?? 0, depth));
        const next = new Set(path);
        next.add(key);
        for (const successor of successorsOf(question)) walk(successor, depth + 1, next);
    };
    walk(root.nodeKey, 1, new Set());
    return orderQualifyingQuestions(questions).find((question) => (longest.get(question.nodeKey) ?? 0) >= DEEP_QUESTION_LEVEL) ?? null;
};

const successorsOf = (question: QualifyingQuestion): string[] => {
    if (question.answerKind === "free_text") {
        return [question.nextQuestionKey, question.fallbackQuestionKey].filter((key): key is string => Boolean(key));
    }
    return question.options
        .filter((option) => option.outcome === "continue" && option.nextQuestionKey)
        .map((option) => option.nextQuestionKey as string)
        .concat(question.fallbackQuestionKey ? [question.fallbackQuestionKey] : []);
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
 * prompt, incluso si se cambia la primera pregunta.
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
export const collectQualifyingWarnings = (
    tree: QualifyingTree,
    leadFields: Array<LeadFieldCondition & { enabled?: boolean; label?: string; fieldKey?: string; customKey?: string | null; required?: boolean }> = [],
): QualifyingWarning[] => {
    const { config, questions } = tree;
    if (!config.enabled || !questions.length) return [];

    const warnings: QualifyingWarning[] = [];
    const numbering = qualifyingQuestionNumbering(questions);
    const persistedVariables = new Set<string>(QUALIFYING_PERSISTED_CAPTURES.map((entry) => entry.variable));
    const depth = qualifyingTreeDepth(questions);
    if (depth >= 7) warnings.push({
        id: "long-path",
        message: `Una ruta puede exigir ${depth} preguntas. Revisa si cada una cambia una decisión comercial; las rutas largas suelen aumentar abandonos.`,
    });

    // Un solo aviso por árbol, en la primera pregunta de nivel 4.
    const deep = firstDeepQuestion(questions);
    if (deep) warnings.push({ id: "deep-question", questionKey: deep.nodeKey, message: DEEP_QUESTION_WARNING_MESSAGE });

    // Quien llega aquí nunca podrá agendar con el asistente, responda lo que responda.
    for (const question of questions) {
        if (numbering[question.nodeKey]?.reachable && !canReachBooking(tree, question.nodeKey)) {
            warnings.push({
                id: `no-booking-path:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `${questionLabel(question, numbering)} no lleva a agendar con ninguna respuesta: quien llegue ahí siempre pasa a una persona de tu equipo y el asistente no podrá agendarle.`,
            });
        }
    }

    // Pregunta abierta sin dónde guardar la respuesta: se pregunta y se descarta.
    for (const question of questions) {
        if (question.answerKind === "free_text" && !question.captureVariable) {
            warnings.push({
                id: `free-text-no-capture:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `${questionLabel(question, numbering)} es de texto libre pero no tiene dónde guardar la respuesta — el asistente la pregunta y la respuesta se pierde.`,
            });
        }
    }

    // Derivar sin pedir datos: el equipo recibe solo lo que el cliente haya escrito (2026-11-05). Desde el
    // 2026-11-18 cada opción puede pedirlos antes («Pedir datos antes de pasar al equipo»).
    for (const question of questions) {
        const handedOff = question.options
            .filter((option) => option.outcome === "handoff" && option.collectDataBeforeHandoff !== true)
            .map((option) => `"${option.label}"`);
        if (handedOff.length && numbering[question.nodeKey]?.reachable) {
            warnings.push({
                id: `handoff-without-data:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `En ${questionLabel(question, numbering)}, ${handedOff.join(", ")} pasa${handedOff.length > 1 ? "n" : ""} a una persona sin pedir datos: tu equipo solo tendrá lo que el cliente haya escrito en el chat. Si quieres sus datos, marca «Pedir datos antes de pasar al equipo».`,
            });
        }
    }

    // Una opción sin datos propios cuando las demás los tienen suele ser un olvido, y llega sin lo necesario para cotizar.
    const asksRouteData = (questionKey: string, optionKey: string) => leadFields.some((field) => field.enabled !== false
        && (field.conditionExitRefs ?? []).some((ref) => ref.questionKey === questionKey && ref.exit === "option" && ref.optionKey === optionKey));
    for (const question of questions) {
        const booking = question.options.filter((option) => option.outcome === "qualify");
        const withData = booking.filter((option) => asksRouteData(question.nodeKey, option.optionKey));
        if (!withData.length || withData.length === booking.length) continue;
        const without = booking.filter((option) => !withData.includes(option)).map((option) => `"${option.label}"`);
        warnings.push({
            id: `option-without-route-data:${question.nodeKey}`,
            questionKey: question.nodeKey,
            message: `En ${questionLabel(question, numbering)}, ${without.join(", ")} no pide${without.length > 1 ? "n" : ""} datos propios y otras opciones sí. Revisa si tu equipo necesita algo más para atender ese caso.`,
        });
    }

    // «Pedir datos antes de pasar al equipo» (2026-11-19): cada salida que pasa al equipo elige sus datos, así
    // que una puede quedar sin ninguno.
    const flowFields = leadFields.filter((field): field is FlowLeadField => typeof field.fieldKey === "string");
    for (const question of questions) {
        if (!numbering[question.nodeKey]?.reachable) continue;
        const empty = listQualifyingExits(tree).filter((exit) => exit.questionKey === question.nodeKey
            && collectsDataBeforeHandoff(tree, exit.ref) && !teamFieldsForExit(tree, flowFields, exit.ref).length)
            .map((exit) => exit.ref.exit === "fallback" ? "«Si no responde ninguna opción clara»"
                : exit.ref.exit === "completion" ? "«Después de su respuesta»" : `"${exit.label}"`);
        if (empty.length) {
            warnings.push({
                id: `handoff-data-empty:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `En ${questionLabel(question, numbering)}, ${empty.join(", ")} pasa${empty.length > 1 ? "n" : ""} a tu equipo después de pedir los datos, pero no tiene${empty.length > 1 ? "n" : ""} ningún dato elegido. Marca los datos de esa respuesta en el paso de datos.`,
            });
        }
    }
    const inUse = teamFieldKeysInUse(tree, flowFields);
    const unused = flowFields.filter((field) => field.enabled !== false && !hasLeadFieldCondition(field)
        && leadFieldGeneralScope(field) === "handoff" && !inUse.has(leadFieldStorageKey(field)))
        .map((field) => `"${field.label ?? ""}"`);
    if (unused.length) {
        const plural = unused.length > 1;
        warnings.push({
            id: "handoff-fields-unused",
            message: `${unused.join(", ")} solo se pide${plural ? "n" : ""} antes de pasar al equipo y ninguna respuesta lo hace. Al guardar quedará${plural ? "n" : ""} desactivado${plural ? "s" : ""}; su definición se conserva.`,
        });
    }

    // La captura personal pertenece al módulo de Datos del lead. Es un aviso
    // porque el texto es libre y no podemos clasificarlo con certeza total.
    for (const question of questions) {
        if (/nombre completo|apellidos?|correo electr[oó]nico|e-?mail|tel[eé]fono|celular|c[eé]dula|documento de identidad/i.test(question.question)) {
            warnings.push({
                id: `personal-data-question:${question.nodeKey}`,
                questionKey: question.nodeKey,
                message: `${questionLabel(question, numbering)} parece pedir un dato personal. Configúralo en «Datos del lead»; aquí deja solo preguntas que decidan si el cliente encaja y hacia dónde continúa.`,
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
