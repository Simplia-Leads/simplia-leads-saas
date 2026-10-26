import type {
    QualifyingOption,
    QualifyingOutcome,
    QualifyingQuestion,
    QualifyingTree,
} from "./qualifying-tree.ts";

export type QualifyingStatus = "active" | "qualified" | "handoff" | "disqualified";
export type QualifyingAction =
    | "idle" | "ask" | "answer_catalog" | "clarify" | "ask_priority"
    | "qualified" | "handoff" | "disqualified" | "bypass";

export interface QualifyingRuntimeState {
    status: QualifyingStatus;
    nodeKey: string | null;
    attempts: number;
    pendingOptionKeys: string[];
    captures: Record<string, string>;
    /**
     * Answered questions in visiting order. Route-specific lead data matches
     * against it. Optional: requests opened before 2026-10-26 have none.
     */
    path?: QualifyingPathStep[];
}

export interface QualifyingPathStep {
    nodeKey: string;
    exit: "option" | "completion" | "fallback";
    optionKeys: string[];
}

export interface QualifyingTurn {
    text: string;
    /** The classifier may express intent, but cannot choose a destination. */
    intent: "advance" | "information" | "answer" | "cancel" | "human_request";
    /** Semantic interpretation is accepted only if every key belongs to the active node. */
    selectedOptionKeys?: string[];
    interpretedFreeText?: string | null;
}

export interface QualifyingDecision {
    action: QualifyingAction;
    state: QualifyingRuntimeState | null;
    question: QualifyingQuestion | null;
    selectedOptionKeys: string[];
}

const fold = (value: string): string => value.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const orderedOptions = (question: QualifyingQuestion) =>
    [...question.options].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

const findQuestion = (tree: QualifyingTree, key: string | null) =>
    tree.questions.find((question) => question.nodeKey === key) ?? null;

const decision = (
    action: QualifyingAction,
    state: QualifyingRuntimeState | null,
    tree: QualifyingTree,
    selectedOptionKeys: string[] = [],
): QualifyingDecision => ({
    action,
    state,
    question: state?.status === "active" ? findQuestion(tree, state.nodeKey) : null,
    selectedOptionKeys,
});

const terminal = (
    state: QualifyingRuntimeState,
    tree: QualifyingTree,
    outcome: QualifyingOutcome | null | undefined,
): QualifyingDecision => {
    const status: QualifyingStatus = outcome === "qualify" ? "qualified"
        : outcome === "disqualify" ? "disqualified" : "handoff";
    return decision(status === "disqualified" ? "disqualified" : status, {
        ...state, status, nodeKey: null, attempts: 0, pendingOptionKeys: [],
    }, tree);
};

const transition = (
    tree: QualifyingTree,
    state: QualifyingRuntimeState,
    outcome: QualifyingOutcome | null | undefined,
    nextQuestionKey: string | null | undefined,
): QualifyingDecision => {
    if (outcome !== "continue") return terminal(state, tree, outcome);
    const next = nextQuestionKey ? findQuestion(tree, nextQuestionKey) : null;
    if (!next) return terminal(state, tree, "handoff");
    return decision("ask", {
        ...state, nodeKey: next.nodeKey, attempts: 0, pendingOptionKeys: [],
    }, tree);
};

// ---------------------------------------------------------------------------
// Deterministic option matching. Visitors answer with typos ("vehciul"),
// partial labels ("accidentes"), numbers ("2", "opción 2") or ordinals
// ("la segunda"). None of those need a model; only a genuinely ambiguous or
// synonym answer ("carro") is left for the classifier.
// ---------------------------------------------------------------------------

const ORDINALS: Record<string, number> = {
    uno: 1, primera: 1, primero: 1, primer: 1,
    dos: 2, segunda: 2, segundo: 2,
    tres: 3, tercera: 3, tercero: 3, tercer: 3,
    cuatro: 4, cuarta: 4, cuarto: 4,
    cinco: 5, quinta: 5, quinto: 5,
    seis: 6, sexta: 6, sexto: 6,
    siete: 7, septima: 7, septimo: 7,
    ocho: 8, octava: 8, octavo: 8,
    nueve: 9, novena: 9, noveno: 9,
    diez: 10, decima: 10, decimo: 10,
};
const INDEX_FILLERS = new Set(["la", "el", "lo", "las", "los", "opcion", "opciones", "numero", "nro", "num",
    "y", "e", "quiero", "elijo", "escojo", "prefiero", "seria", "es", "me", "quedo", "con", "de", "por", "favor", "ok"]);
const GENERIC_TOKENS = new Set(["seguro", "seguros", "de", "del", "la", "el", "lo", "los", "las", "un", "una",
    "unos", "unas", "para", "por", "mi", "mis", "me", "quiero", "quisiera", "necesito", "busco", "interesa",
    "interesado", "interesada", "sobre", "con", "en", "y", "o", "opcion", "que", "es", "al", "tipo", "plan",
    "planes", "servicio", "servicios", "producto", "productos", "algo", "info", "informacion", "porfa", "favor"]);
const NEGATIONS = new Set(["no", "ninguno", "ninguna", "nada", "tampoco"]);

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions). */
const editDistance = (a: string, b: string): number => {
    const rows = a.length + 1;
    const cols = b.length + 1;
    const d: number[][] = Array.from({ length: rows }, (_, i) =>
        Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i < rows; i += 1) {
        for (let j = 1; j < cols; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
    }
    return d[a.length][b.length];
};

const tokenMatches = (answer: string, label: string): boolean => {
    if (answer === label) return true;
    if (answer.length < 4 || label.length < 3) return false;
    if (label.startsWith(answer) || (label.length >= 4 && answer.startsWith(label))) return true;
    const allowed = answer.length >= 6 ? 2 : 1;
    const candidates = [label, label.slice(0, answer.length), label.slice(0, answer.length + 1)];
    return candidates.some((candidate) => candidate.length >= 4 && editDistance(answer, candidate) <= allowed);
};

const coreTokens = (value: string): string[] => {
    const tokens = fold(value).split(" ").filter(Boolean);
    const core = tokens.filter((token) => !GENERIC_TOKENS.has(token));
    return core.length ? core : tokens;
};

/** "2", "opción 2", "la segunda", "1 y 3" → zero-based indexes; null when the answer is not an index. */
const parseOptionIndexes = (text: string): number[] | null => {
    const tokens = fold(text).replace(/\b(opcion|numero|nro|num)(\d)/g, "$1 $2")
        .split(" ").filter((token) => token && !INDEX_FILLERS.has(token));
    if (!tokens.length || tokens.length > 4) return null;
    const indexes: number[] = [];
    for (const token of tokens) {
        if (/^\d{1,2}$/.test(token)) indexes.push(Number(token) - 1);
        else if (ORDINALS[token]) indexes.push(ORDINALS[token] - 1);
        else return null;
    }
    return indexes;
};

/**
 * Returns the option keys the visitor's own words select, or [] when the
 * answer is not decidable without a model (no match, a tie, or a negation).
 * Never returns a key that does not belong to the question.
 */
export const matchQualifyingOptionKeys = (question: QualifyingQuestion, text: string): string[] => {
    const options = orderedOptions(question);
    const indexes = parseOptionIndexes(text);
    if (indexes) {
        if (!indexes.length || !indexes.every((index) => index >= 0 && index < options.length)) return [];
        return options.filter((_, index) => indexes.includes(index)).map((option) => option.optionKey);
    }
    // An answer made of emojis ("🚗") selects the only option that carries it.
    const emojis = text.match(/\p{Extended_Pictographic}/gu) || [];
    if (emojis.length) {
        const byEmoji = options.filter((option) => emojis.some((emoji) => option.label.includes(emoji)));
        if (byEmoji.length === 1 && !fold(text)) return [byEmoji[0].optionKey];
    }
    const folded = fold(text);
    if (!folded) return [];
    const exact = options.filter((option) => fold(option.label) === folded);
    if (exact.length === 1) return [exact[0].optionKey];
    const answerTokens = folded.split(" ").filter(Boolean);
    if (answerTokens.some((token) => NEGATIONS.has(token))) return [];
    const meaningful = answerTokens.filter((token) => !GENERIC_TOKENS.has(token) && token.length >= 3);
    if (!meaningful.length || meaningful.length > 6) return [];
    const scored = options.map((option) => {
        const label = coreTokens(option.label);
        const hits = label.filter((token) => meaningful.some((answer) => tokenMatches(answer, token))).length;
        return { option, score: label.length ? hits / label.length : 0 };
    }).filter((entry) => entry.score > 0);
    if (!scored.length) return [];
    if (question.answerKind === "multi_choice") return scored.map((entry) => entry.option.optionKey);
    const best = Math.max(...scored.map((entry) => entry.score));
    const top = scored.filter((entry) => entry.score === best);
    return top.length === 1 ? [top[0].option.optionKey] : [];
};

const selectedOptions = (question: QualifyingQuestion, turn: QualifyingTurn): QualifyingOption[] => {
    const options = orderedOptions(question);
    const keys = turn.selectedOptionKeys ?? [];
    if (turn.selectedOptionKeys !== undefined) {
        if (!keys.length || !keys.every((key) => options.some((option) => option.optionKey === key))) return [];
        return options.filter((option) => keys.includes(option.optionKey));
    }
    const matched = matchQualifyingOptionKeys(question, turn.text);
    return options.filter((option) => matched.includes(option.optionKey));
};

const capture = (state: QualifyingRuntimeState, options: QualifyingOption[]) => {
    const captures = { ...state.captures };
    for (const option of options) {
        if (!option.captureVariable || !option.captureValue?.trim()) continue;
        const prior = captures[option.captureVariable];
        const values = new Set(prior ? prior.split(", ").filter(Boolean) : []);
        values.add(option.captureValue.trim());
        captures[option.captureVariable] = [...values].join(", ");
    }
    return { ...state, captures };
};

const recordStep = (state: QualifyingRuntimeState, step: QualifyingPathStep): QualifyingRuntimeState => ({
    ...state, path: [...(state.path ?? []), step],
});

const noMatch = (
    tree: QualifyingTree,
    state: QualifyingRuntimeState,
    question: QualifyingQuestion,
    response: string,
): QualifyingDecision => {
    const omitted = /^(?:prefiero no(?: responder)?|no quiero responder|omitir|saltar|sin respuesta|no tengo|no aplica)$/i
        .test(fold(response));
    if (!question.isRequired && omitted) {
        return transition(tree, recordStep(state, { nodeKey: question.nodeKey, exit: "fallback", optionKeys: [] }),
            question.fallbackOutcome ?? "handoff", question.fallbackQuestionKey);
    }
    if (state.attempts >= 1) return terminal(state, tree, "handoff");
    return decision("clarify", { ...state, attempts: 1 }, tree);
};

/**
 * Pure decision engine. It never trusts a model-selected destination or a
 * remembered question number. The caller persists its result atomically with
 * the inbound message id and checks `status === qualified` again at booking.
 */
export const advanceQualifyingTurn = (
    tree: QualifyingTree,
    current: QualifyingRuntimeState | null,
    turn: QualifyingTurn,
): QualifyingDecision => {
    if (turn.intent === "human_request") return terminal(current ?? {
        status: "active", nodeKey: null, attempts: 0, pendingOptionKeys: [], captures: {},
    }, tree, "handoff");
    if (turn.intent === "cancel") return current
        ? terminal(current, tree, "handoff")
        : decision("idle", null, tree);
    if (!tree.config.enabled || !tree.questions.length) return decision("bypass", null, tree);
    if (!current) {
        if (turn.intent !== "advance") return decision("idle", null, tree);
        const root = tree.questions.find((question) => question.isRoot);
        if (!root) return decision("handoff", null, tree);
        const initialState: QualifyingRuntimeState = {
            status: "active", nodeKey: root.nodeKey, attempts: 0,
            pendingOptionKeys: [], captures: {},
        };
        // The first meaningful message can already answer the configured root.
        // Consume it only when its selected keys belong to that exact question;
        // vague openers still receive P1 and never skip a branch.
        if (root.answerKind !== "free_text" && selectedOptions(root, turn).length) {
            return advanceQualifyingTurn(tree, initialState, { ...turn, intent: "answer" });
        }
        return decision("ask", initialState, tree);
    }
    if (current.status !== "active") {
        return decision(turn.intent === "information" ? "answer_catalog" : "idle", current, tree);
    }
    const question = findQuestion(tree, current.nodeKey);
    if (!question) return terminal(current, tree, "handoff");
    if (turn.intent === "information") return decision("answer_catalog", current, tree);

    if (question.answerKind === "free_text") {
        const value = (turn.interpretedFreeText ?? turn.text).trim();
        if (!question.isRequired && /^(?:prefiero no(?: responder)?|no quiero responder|omitir|saltar|sin respuesta|no tengo|no aplica)$/i
            .test(fold(turn.text))) return noMatch(tree, current, question, turn.text);
        if (value.length < 3 || /^\d$/.test(value)) return noMatch(tree, current, question, turn.text);
        const captures = question.captureVariable
            ? { ...current.captures, [question.captureVariable]: value }
            : current.captures;
        const answered = recordStep({ ...current, captures }, { nodeKey: question.nodeKey, exit: "completion", optionKeys: [] });
        return transition(tree, answered, question.nextQuestionKey ? "continue" : question.completionOutcome, question.nextQuestionKey);
    }

    const options = selectedOptions(question, turn);
    if (!options.length) return noMatch(tree, current, question, turn.text);
    const pending = current.pendingOptionKeys;
    if (pending.length) {
        const prioritized = options.filter((option) => pending.includes(option.optionKey));
        if (prioritized.length !== 1) return decision("ask_priority", current, tree);
        const selected = prioritized[0];
        const nextState = recordStep(
            capture(current, orderedOptions(question).filter((option) => pending.includes(option.optionKey))),
            { nodeKey: question.nodeKey, exit: "option", optionKeys: pending },
        );
        const result = transition(tree, nextState, selected.outcome, selected.nextQuestionKey);
        return { ...result, selectedOptionKeys: pending };
    }
    if (question.answerKind === "single_choice" && options.length !== 1) return noMatch(tree, current, question, turn.text);
    const paths = new Set(options.map((option) => `${option.outcome}:${option.nextQuestionKey ?? ""}`));
    if (paths.size > 1) {
        return decision("ask_priority", {
            ...current, pendingOptionKeys: options.map((option) => option.optionKey), attempts: 0,
        }, tree, options.map((option) => option.optionKey));
    }
    const nextState = recordStep(capture(current, options), {
        nodeKey: question.nodeKey, exit: "option", optionKeys: options.map((option) => option.optionKey),
    });
    const first = options[0];
    const result = transition(tree, nextState, first.outcome, first.nextQuestionKey);
    return { ...result, selectedOptionKeys: options.map((option) => option.optionKey) };
};
