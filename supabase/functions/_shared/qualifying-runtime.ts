import type {
    QualifyingOption,
    QualifyingOutcome,
    QualifyingQuestion,
    QualifyingTree,
} from "./qualifying-tree.ts";

// The published tree snapshot has explicit terminal outcomes and optional
// fallbacks. The editor's legacy tree type still models the older values.
// Keep this adapter local to the runtime until the editor model is migrated.
type RuntimeOutcome = QualifyingOutcome | "qualify" | "handoff";
type RuntimeQuestion = QualifyingQuestion & {
    fallbackOutcome?: RuntimeOutcome | null;
    fallbackQuestionKey?: string | null;
    completionOutcome?: RuntimeOutcome | null;
};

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
}

export interface QualifyingTurn {
    text: string;
    /** The classifier may express intent, but cannot choose a destination. */
    intent: "advance" | "information" | "answer" | "cancel";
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

const findQuestion = (tree: QualifyingTree, key: string | null): RuntimeQuestion | null =>
    (tree.questions.find((question) => question.nodeKey === key) as RuntimeQuestion | undefined) ?? null;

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
    outcome: RuntimeOutcome | null | undefined,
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
    outcome: RuntimeOutcome | null | undefined,
    nextQuestionKey: string | null | undefined,
): QualifyingDecision => {
    if (outcome !== "continue") return terminal(state, tree, outcome);
    const next = nextQuestionKey ? findQuestion(tree, nextQuestionKey) : null;
    if (!next) return terminal(state, tree, "handoff");
    return decision("ask", {
        ...state, nodeKey: next.nodeKey, attempts: 0, pendingOptionKeys: [],
    }, tree);
};

const selectedOptions = (question: QualifyingQuestion, turn: QualifyingTurn): QualifyingOption[] => {
    const options = orderedOptions(question);
    const keys = turn.selectedOptionKeys ?? [];
    if (turn.selectedOptionKeys !== undefined) {
        if (!keys.length || !keys.every((key) => options.some((option) => option.optionKey === key))) return [];
        return options.filter((option) => keys.includes(option.optionKey));
    }
    const raw = turn.text.trim().toLowerCase();
    if (/^(?:(?:opci[oó]n|la)\s+)?\d{1,2}(?:\s*(?:,|\by\b)\s*\d{1,2})*\.?$/.test(raw)) {
        const indexes = [...turn.text.matchAll(/\d{1,2}/g)].map((match) => Number(match[0]) - 1);
        if (indexes.length && indexes.every((index) => index >= 0 && index < options.length)) {
            return options.filter((_, index) => indexes.includes(index));
        }
        return [];
    }
    const matched = options.filter((option) => fold(option.label) === fold(raw));
    return matched.length === 1 ? matched : [];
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

const noMatch = (
    tree: QualifyingTree,
    state: QualifyingRuntimeState,
    question: RuntimeQuestion,
    response: string,
): QualifyingDecision => {
    const omitted = /^(?:prefiero no(?: responder)?|no quiero responder|omitir|saltar|sin respuesta|no tengo|no aplica)$/i
        .test(fold(response));
    if (!question.isRequired && omitted) {
        return transition(tree, state, question.fallbackOutcome ?? "handoff", question.fallbackQuestionKey);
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
    if (turn.intent === "cancel") return current
        ? terminal(current, tree, "handoff")
        : decision("idle", null, tree);
    if (!tree.config.enabled || !tree.questions.length) return decision("bypass", null, tree);
    if (!current) {
        if (turn.intent !== "advance") return decision("idle", null, tree);
        const root = tree.questions.find((question) => question.isRoot);
        if (!root) return decision("handoff", null, tree);
        return decision("ask", {
            status: "active", nodeKey: root.nodeKey, attempts: 0,
            pendingOptionKeys: [], captures: {},
        }, tree);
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
        return transition(tree, { ...current, captures }, question.nextQuestionKey ? "continue" : question.completionOutcome, question.nextQuestionKey);
    }

    const options = selectedOptions(question, turn);
    if (!options.length) return noMatch(tree, current, question, turn.text);
    const pending = current.pendingOptionKeys;
    if (pending.length) {
        const prioritized = options.filter((option) => pending.includes(option.optionKey));
        if (prioritized.length !== 1) return decision("ask_priority", current, tree);
        const selected = prioritized[0];
        const nextState = capture(current, orderedOptions(question).filter((option) => pending.includes(option.optionKey)));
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
    const nextState = capture(current, options);
    const first = options[0];
    const result = transition(tree, nextState, first.outcome, first.nextQuestionKey);
    return { ...result, selectedOptionKeys: options.map((option) => option.optionKey) };
};
