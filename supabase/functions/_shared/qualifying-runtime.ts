import { isCompleteQualifyingLocation } from "./qualifying-locations.ts";
import type { QualifyingLocation } from "./qualifying-locations.ts";
import { normalizeHandoffFieldKeys } from "./qualifying-tree.ts";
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
    /**
     * The visitor's own words naming an option of a question not reached yet,
     * newest first. Reused when the flow gets there, so nothing is asked twice.
     */
    mentions?: string[];
    /**
     * What the visitor ASKED about («¿cuánto cuesta el papel comercial?»), newest first (2026-12-10). A question
     * is not a choice: these only help to place the visitor on a branch and to take options that lead further
     * down, never an exit (booking, team, not applicable).
     */
    questionMentions?: string[];
    /** Why the request is handed off. Requests handed off before 2026-11-04 have none. */
    handoffReason?: QualifyingHandoffReason;
    /** Question that was active when the handoff happened. */
    handoffNodeKey?: string | null;
    /** Handed off while giving their data: resuming goes back there, with no question to repeat. */
    handoffFromData?: boolean;
    /**
     * Chose an option that hands off after asking for data (`collectDataBeforeHandoff`, 2026-11-18): the
     * request goes through the data stage and, once complete, is handed off instead of offered slots.
     * Not billed as SQL unless the visitor asks for a person.
     */
    handoffAfterData?: boolean;
    /**
     * The data that exit asks before handing off, chosen per exit (2026-11-19). Absent = the general data for
     * the team plus the exit's extras (exits saved before per-exit lists existed).
     */
    handoffFieldKeys?: string[];
    /**
     * How the filter questions ended (2026-12-21). Only an exit of the tree writes it: asking for a person, a
     * promise of the model or a cancellation never do. Gone as soon as the route is reopened. The qualified SQL
     * is decided from it (`sqlRuleForExit`).
     */
    exit?: QualifyingExit;
    /** The last answer of the route that is a branch of the business: where the appointment is, whatever the model says. */
    location?: QualifyingRouteLocation;
    /** Branch whose details were just given with «¿Desea agendar su cita en esta sede?»: a «sí» chooses it, for one message. */
    locationOffer?: { nodeKey: string; optionKey: string };
    /** Times a handoff of this request was undone (capped: see MAX_HANDOFF_REOPENS). */
    reopenCount?: number;
    /** Times the visitor changed an answer already given (capped: see MAX_ROUTE_CHANGES). */
    routeChanges?: number;
}

/**
 * `model_promised` (2026-11-30): the assistant told the visitor a person would contact them without any
 * engine rule handing off. It is recorded as a real handoff so the team hears about it, and it is NOT
 * «asked for a person», so it never bills as SQL (handoffAskedForPerson, HANDOFF_SQL_2026_10_19).
 */
export type QualifyingHandoffReason = "human_request" | "configured_option" | "no_match" | "model_promised";
/**
 * Who decided a step: the deterministic matcher, a carried mention, the model, or `inferred` (2026-12-10): the
 * only option of that question that leads to something the visitor named further down the tree.
 */
export type QualifyingStepSource = "code" | "mention" | "model" | "inferred";

export interface QualifyingPathStep {
    nodeKey: string;
    exit: "option" | "completion" | "fallback";
    optionKeys: string[];
    source?: QualifyingStepSource;
}

/** The branch the visitor chose and the answer it comes from. */
export interface QualifyingRouteLocation extends QualifyingLocation {
    nodeKey: string;
    optionKey: string;
}

export interface QualifyingExit {
    /** `fallback` = «Si no responde ninguna opción clara»: whatever its destination, it is never a qualified SQL. */
    kind: "option" | "completion" | "fallback";
    nodeKey: string;
    optionKeys: string[];
    /** What the visitor answered, as evidence: the title of the option or their own words. Null in a fallback. */
    answer: string | null;
    outcome: "qualify" | "handoff" | "disqualify";
    /** The exit asks for data before handing off («Pedir datos antes de pasar al equipo»). */
    collectData: boolean;
    source: QualifyingStepSource;
    /** Product the business tied to this exit (only exits to the team have one). */
    relatedProductName: string | null;
    location: QualifyingRouteLocation | null;
    /** Visitor message that produced it and when. The engine is pure: the caller adds both. */
    messageId?: string;
    at?: string;
}

export interface QualifyingTurn {
    text: string;
    /** The classifier may express intent, but cannot choose a destination. */
    intent: "advance" | "information" | "answer" | "cancel" | "human_request";
    /** Semantic interpretation is accepted only if every key belongs to the active node. */
    selectedOptionKeys?: string[];
    interpretedFreeText?: string | null;
    source?: QualifyingStepSource;
    /** The visitor asked to book: not an answer, and not a failed attempt either. */
    bookingRequest?: boolean;
    /** This is not an answer at all (a greeting, a thank-you, a name): the question stays, with no attempt spent. */
    notAnAnswer?: string;
}

export interface QualifyingDecision {
    action: QualifyingAction;
    state: QualifyingRuntimeState | null;
    question: QualifyingQuestion | null;
    selectedOptionKeys: string[];
    /** The question is asked (again) because the visitor said something worth keeping, not a failure. */
    noted?: boolean;
    /** What the message was, when it was not an answer. The reply opens accordingly. */
    messageKind?: string;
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

/** Only the option that set it keeps `handoffAfterData`: any later decision starts without it. */
const withoutHandoffAfterData = (state: QualifyingRuntimeState): QualifyingRuntimeState => {
    const copy = { ...state };
    delete copy.handoffAfterData;
    delete copy.handoffFieldKeys;
    return copy;
};

const MAX_EXIT_ANSWER = 300;

/** What a tree exit knows about itself before its destination is resolved. */
type ExitAnswer = Pick<QualifyingExit, "kind" | "nodeKey" | "optionKeys" | "answer" | "source"> & { relatedProductName?: string | null };

const routeLocation = (tree: QualifyingTree, path: QualifyingPathStep[] | undefined): QualifyingRouteLocation | null => {
    for (const step of [...(path ?? [])].reverse()) {
        const option = step.exit === "option"
            ? findQuestion(tree, step.nodeKey)?.options.find((item) =>
                step.optionKeys.includes(item.optionKey) && isCompleteQualifyingLocation(item.location))
            : null;
        if (option?.location) return { ...option.location, nodeKey: step.nodeKey, optionKey: option.optionKey };
    }
    return null;
};

/** `state.location` always follows the route: a change of answer or a reentry can leave it without a branch. */
const withRouteLocation = <T extends QualifyingRuntimeState | null>(tree: QualifyingTree, state: T): T => {
    if (!state) return state;
    const location = routeLocation(tree, state.path);
    if (!location && !state.location) return state;
    const copy: QualifyingRuntimeState = { ...state };
    delete copy.location;
    return { ...copy, ...(location ? { location } : {}) } as T;
};

const terminal = (
    state: QualifyingRuntimeState,
    tree: QualifyingTree,
    outcome: QualifyingOutcome | null | undefined,
    handoffReason: QualifyingHandoffReason = "configured_option",
    collectDataBeforeHandoff = false,
    handoffFieldKeys: string[] | null = null,
    answer: ExitAnswer | null = null,
): QualifyingDecision => {
    const base = withoutHandoffAfterData(state);
    // Without an answer of the tree (a person was asked for while giving the data) the exit already taken stays.
    if (answer && (outcome === "qualify" || outcome === "handoff" || outcome === "disqualify")) {
        base.exit = {
            kind: answer.kind, nodeKey: answer.nodeKey, optionKeys: answer.optionKeys, answer: answer.answer, outcome,
            collectData: outcome === "handoff" && collectDataBeforeHandoff, source: answer.source,
            relatedProductName: outcome === "handoff" ? answer.relatedProductName?.trim() || null : null,
            location: routeLocation(tree, state.path),
        };
    }
    // «Pedir datos antes de pasar al equipo»: the data stage first, the handoff when it is complete. An option,
    // «no clear answer» or a free-text answer can ask for it; asking for a person never waits for data.
    if (outcome === "handoff" && collectDataBeforeHandoff && handoffReason !== "human_request") {
        return decision("qualified", {
            ...base, status: "qualified", nodeKey: null, attempts: 0, pendingOptionKeys: [],
            handoffAfterData: true, handoffReason, handoffNodeKey: state.nodeKey,
            ...(handoffFieldKeys ? { handoffFieldKeys } : {}),
        }, tree);
    }
    const status: QualifyingStatus = outcome === "qualify" ? "qualified"
        : outcome === "disqualify" ? "disqualified" : "handoff";
    return decision(status === "disqualified" ? "disqualified" : status, {
        ...base, status, nodeKey: null, attempts: 0, pendingOptionKeys: [],
        ...(status === "handoff" ? { handoffReason, handoffNodeKey: state.nodeKey } : {}),
        ...(status === "handoff" && state.status === "qualified" ? { handoffFromData: true } : {}),
    }, tree);
};

const transition = (
    tree: QualifyingTree,
    state: QualifyingRuntimeState,
    outcome: QualifyingOutcome | null | undefined,
    nextQuestionKey: string | null | undefined,
    collectDataBeforeHandoff = false,
    handoffFieldKeys: string[] | null = null,
    answer: ExitAnswer | null = null,
): QualifyingDecision => {
    if (outcome !== "continue") {
        return terminal(state, tree, outcome, "configured_option", collectDataBeforeHandoff, handoffFieldKeys, answer);
    }
    const next = nextQuestionKey ? findQuestion(tree, nextQuestionKey) : null;
    // A tree that goes on to nowhere is broken, not an exit the business chose: it hands off without one.
    if (!next) return terminal(state, tree, "handoff");
    const open = withoutHandoffAfterData(state);
    delete open.exit;
    return decision("ask", { ...open, nodeKey: next.nodeKey, attempts: 0, pendingOptionKeys: [] }, tree);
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
    "unos", "unas", "para", "por", "mi", "mis", "me", "quiero", "quisiera", "necesito", "busco", "buscando",
    "buscar", "estoy", "interesa",
    // «opciones» elegía «Acciones» por error de escritura (Metrovalores, 2026-12-10): es una palabra genérica.
    "interesado", "interesada", "sobre", "con", "en", "y", "o", "opcion", "opciones", "que", "es", "al", "tipo", "plan",
    "planes", "servicio", "servicios", "producto", "productos", "algo", "info", "informacion", "porfa", "favor"]);
const NEGATIONS = new Set(["no", "ninguno", "ninguna", "nada", "tampoco"]);
/** A catch-all option ("Otro seguro") is only ever chosen on purpose, never carried over. */
const CATCH_ALL_TOKENS = new Set(["otro", "otra", "otros", "otras", "demas"]);
/** Same word family ("cotización" / "cotizar", "vehículo" / "vehicular"). */
const SHARED_STEM_LENGTH = 6;

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions). */
const editDistance = (a: string, b: string, substitutionCost = 1): number => {
    const rows = a.length + 1;
    const cols = b.length + 1;
    const d: number[][] = Array.from({ length: rows }, (_, i) =>
        Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i < rows; i += 1) {
        for (let j = 1; j < cols; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : substitutionCost;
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
    if (answer.slice(0, SHARED_STEM_LENGTH) === label.slice(0, SHARED_STEM_LENGTH) && label.length >= SHARED_STEM_LENGTH) return true;
    // The shorter the word, the fewer changes it takes to make another real word: with 4 letters «hola»
    // was one edit from «hogar» and «cosa» from «Costa», so a greeting picked Seguro de Hogar
    // (2026-11-05). 5 letters: only two letters swapped places («hogra»), since «medio» is not «médico».
    // 6: also one missing or extra letter, since «tierra» is not «sierra». 7 or more: any single change.
    // What this leaves unread goes to the classifier, which costs a fraction of a cent. Only a long word
    // is compared against the start of a longer label, which lets «vehciul» reach «vehicular».
    if (answer.length < 5) return false;
    if (answer.length === 5) return label.length === 5 && editDistance(answer, label, 2) <= 1;
    // The same word in another gender: «médica» for «Médico».
    if (answer.length === label.length && answer.slice(0, -1) === label.slice(0, -1) && /[ao]$/.test(answer) && /[ao]$/.test(label)) return true;
    const allowed = answer.length >= 8 ? 2 : 1;
    const substitutionCost = answer.length >= 7 ? 1 : 2;
    return [label, label.slice(0, answer.length), label.slice(0, answer.length + 1)]
        .some((candidate) => candidate.length >= 4 && editDistance(answer, candidate, substitutionCost) <= allowed);
};

/** An answer can have several lines (a branch with its address): only the first one is its name. */
export const optionTitle = (option: Pick<QualifyingOption, "label">): string => option.label.trim().split(/\r?\n/)[0].trim();

/** Words that say «a branch» without saying which one. */
const PLACE_WORDS = /\b(?:sedes?|agencias?|sucursal(?:es)?|locales|local|tiendas?|oficinas?|centro comercial|cc|mall)\b/g;
const PLACE_PREFIXES = ["sede", "agencia", "sucursal", "local", "tienda", "oficina", "centro comercial", "mall"];

/**
 * How a visitor names a branch: «Sede Condado Shopping» is also «Condado Shopping». When a single word is left
 * («Sede Norte») it only counts with a word that says it is a branch («la agencia norte»): on its own, «norte» is
 * where someone lives. In front of the question it does count (`shown`), because it answers it.
 */
const branchNames = (option: QualifyingOption, shown: boolean): string[] => {
    if (!isCompleteQualifyingLocation(option.location)) return [];
    const names = new Set<string>([option.location.name]);
    for (const full of [option.location.name, optionTitle(option)]) {
        const bare = fold(full).replace(PLACE_WORDS, " ").replace(/\s+/g, " ").trim();
        if (!bare || bare === fold(full)) continue;
        if (shown || coreTokens(bare).length > 1) names.add(bare);
        else for (const prefix of PLACE_PREFIXES) names.add(`${prefix} ${bare}`);
    }
    return [...names];
};

/** The option's title plus the other ways the business said its customers name it («carro»), and its branch. */
export const optionNames = (option: QualifyingOption, shown = true): string[] =>
    [optionTitle(option), ...(option.aliases ?? []).map((alias) => alias.trim()).filter(Boolean), ...branchNames(option, shown)];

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

/** The whole message is an option number or ordinal ("2", "la segunda"). */
export const isOptionIndexAnswer = (text: string): boolean => parseOptionIndexes(text) !== null;

/** «Los dos», «ambos», «todos»: about several options, never the option numbered two. */
const ALL_OF_THEM = /^(?:(?:los|las) (?:dos|tres|cuatro|cinco)|ambos|ambas|todos|todas|todo|(?:todos los|todas las) anteriores)$/;

/** A catch-all word only decides for a label made of it: «otra cosa» is not «Para otra persona». */
const distinctiveTokens = (tokens: string[]): string[] => {
    const rest = tokens.filter((token) => !CATCH_ALL_TOKENS.has(token));
    return rest.length ? rest : tokens;
};

/** «Sí» or «no» answers the only option that opens with that word («Sí, quiero», «No tengo seguro»). */
const yesNoOption = (options: QualifyingOption[], folded: string): QualifyingOption | null => {
    if (folded !== "si" && folded !== "no") return null;
    const opening = options.filter((option) => fold(optionTitle(option)).startsWith(`${folded} `));
    return opening.length === 1 ? opening[0] : null;
};

/**
 * The visitor answered with the option itself: its number, its exact text or its emoji. That wins over
 * what the words seem to mean, so a business can have an option called «No me interesa».
 */
export const answersOptionExactly = (question: QualifyingQuestion, text: string): boolean => {
    const options = orderedOptions(question);
    const folded = fold(text);
    if (ALL_OF_THEM.test(folded)) return false;
    const indexes = parseOptionIndexes(text);
    if (indexes) return indexes.length > 0 && indexes.every((index) => index >= 0 && index < options.length);
    if (!folded) {
        const emojis = text.match(/\p{Extended_Pictographic}/gu) || [];
        return options.filter((option) => emojis.some((emoji) => optionTitle(option).includes(emoji))).length === 1;
    }
    return options.some((option) => optionNames(option).some((name) => fold(name) === folded)) || yesNoOption(options, folded) !== null;
};

/**
 * Returns the option keys the visitor's own words select, or [] when the
 * answer is not decidable without a model (no match, a tie, or a negation).
 * Never returns a key that does not belong to the question.
 */
export const matchQualifyingOptionKeys = (question: QualifyingQuestion, text: string): string[] => {
    const options = orderedOptions(question);
    if (ALL_OF_THEM.test(fold(text))) {
        return question.answerKind === "multi_choice"
            ? options.filter((option) => !coreTokens(optionTitle(option)).some((token) => NEGATIONS.has(token) || CATCH_ALL_TOKENS.has(token)))
                .map((option) => option.optionKey)
            : [];
    }
    const indexes = parseOptionIndexes(text);
    if (indexes) {
        if (!indexes.length || !indexes.every((index) => index >= 0 && index < options.length)) return [];
        return options.filter((_, index) => indexes.includes(index)).map((option) => option.optionKey);
    }
    // An answer made of emojis ("🚗") selects the only option that carries it.
    const emojis = text.match(/\p{Extended_Pictographic}/gu) || [];
    if (emojis.length) {
        const byEmoji = options.filter((option) => emojis.some((emoji) => optionTitle(option).includes(emoji)));
        if (byEmoji.length === 1 && !fold(text)) return [byEmoji[0].optionKey];
    }
    const folded = fold(text);
    if (!folded) return [];
    const exact = options.filter((option) => optionNames(option).some((name) => fold(name) === folded));
    if (exact.length === 1) return [exact[0].optionKey];
    const opening = yesNoOption(options, folded);
    if (opening) return [opening.optionKey];
    const answerTokens = folded.split(" ").filter(Boolean);
    if (answerTokens.some((token) => NEGATIONS.has(token))) return [];
    const meaningful = answerTokens.filter((token) => !GENERIC_TOKENS.has(token) && token.length >= 3);
    if (!meaningful.length || meaningful.length > 6) return [];
    // An option worded as a negation ("No estoy seguro") only answers with its exact label:
    // "estoy buscando un seguro" shares words with it and means the opposite.
    const affirmative = options.filter((option) => !coreTokens(optionTitle(option)).some((token) => NEGATIONS.has(token)));
    const scored = affirmative.map((option) => {
        // The best of its names: «carro» answers «Seguro Vehicular» when the business declared it.
        const score = Math.max(...optionNames(option).map((name) => {
            const label = distinctiveTokens(coreTokens(name));
            const hits = label.filter((token) => meaningful.some((answer) => tokenMatches(answer, token))).length;
            return label.length ? hits / label.length : 0;
        }));
        return { option, score };
        // In a long sentence, one word of a longer label is a coincidence: the classifier reads it.
    }).filter((entry) => entry.score === 1 || (entry.score > 0 && meaningful.length <= 2));
    if (!scored.length) return [];
    if (question.answerKind === "multi_choice") return scored.map((entry) => entry.option.optionKey);
    const best = Math.max(...scored.map((entry) => entry.score));
    const top = scored.filter((entry) => entry.score === best);
    return top.length === 1 ? [top[0].option.optionKey] : [];
};

/**
 * The option a message names by its FULL label, with no number, negation or tie. Stricter than
 * matchQualifyingOptionKeys on purpose: it answers a question the visitor has not seen yet, so a
 * "2" given to P1 never picks option 2 of P2 and a partial word never decides anything.
 */
export const matchMentionedOptionKey = (question: QualifyingQuestion, text: string): string | null => {
    if (question.answerKind !== "single_choice") return null;
    const tokens = fold(text).split(" ").filter(Boolean);
    if (tokens.some((token) => NEGATIONS.has(token))) return null;
    const meaningful = tokens.filter((token) => !GENERIC_TOKENS.has(token) && token.length >= 3);
    if (meaningful.length > 8) return null;
    const hits = orderedOptions(question).filter((option) => optionNames(option, false).some((name) => {
        const label = coreTokens(name);
        // A label made only of generic words ("Para mí") has nothing to compare word by word: it counts only if the message
        // ends exactly like that. "para mi esposa" is someone else. One word ("Sí") never: any sentence can end that way.
        if (label.length >= 2 && label.every((token) => GENERIC_TOKENS.has(token))) {
            return tokens.slice(-label.length).join(" ") === label.join(" ");
        }
        if (label.some((token) => NEGATIONS.has(token) || CATCH_ALL_TOKENS.has(token) || GENERIC_TOKENS.has(token))) return false;
        return label.length > 0 && label.every((token) => meaningful.some((answer) => tokenMatches(answer, token)));
    }));
    return hits.length === 1 ? hits[0].optionKey : null;
};

const successorKeys = (question: QualifyingQuestion): string[] => {
    const next = question.answerKind === "free_text"
        ? [question.nextQuestionKey]
        : question.options.filter((option) => option.outcome === "continue").map((option) => option.nextQuestionKey);
    return [...next, question.fallbackOutcome === "continue" ? question.fallbackQuestionKey : null]
        .filter((key): key is string => Boolean(key));
};

/** Questions that can come after this one, nearest first. */
const laterQuestions = (tree: QualifyingTree, nodeKey: string): QualifyingQuestion[] => {
    const seen = new Set([nodeKey]);
    const queue = [nodeKey];
    const later: QualifyingQuestion[] = [];
    while (queue.length) {
        const question = findQuestion(tree, queue.shift() ?? null);
        for (const key of question ? successorKeys(question) : []) {
            if (seen.has(key)) continue;
            seen.add(key);
            const next = findQuestion(tree, key);
            if (next) { later.push(next); queue.push(key); }
        }
    }
    return later;
};

/** The message names an option of a question that comes after this one. */
export const namesLaterOption = (tree: QualifyingTree, nodeKey: string, text: string): boolean =>
    laterQuestions(tree, nodeKey).some((question) => matchMentionedOptionKey(question, text) !== null);

/** The message names an option of this question or of one that comes after it. */
export const namesOptionOnRoute = (tree: QualifyingTree, nodeKey: string, text: string): boolean => {
    const question = findQuestion(tree, nodeKey);
    return Boolean(question && matchMentionedOptionKey(question, text) !== null) || namesLaterOption(tree, nodeKey, text);
};

// ---------------------------------------------------------------------------
// GO_STRAIGHT_TO_BRANCH_2026_12_10 (owner's decision, from Metrovalores): what the visitor names deep in the tree
// takes them straight to that branch. «Quiero invertir en papel comercial» answers «¿comprar o vender?» by itself,
// because Papel Comercial only exists under Comprar. The rule: infer only what every reading of the visitor agrees
// on. «Acciones» lives under Comprar AND under Vender, so that question is asked (and «acciones» is kept for later).
// Until 2026-12-10 the engine never inferred upwards, so a question could not be answered and billed without the
// visitor saying it; with SQL v2 (2026-12-08) billing is the booking the assistant makes, not «interesado».
// ---------------------------------------------------------------------------

/** Whether a question reachable from `startKey` (included), without going back through `fromKey`, has an option `text` names. */
const namesOptionFrom = (tree: QualifyingTree, startKey: string, fromKey: string, text: string): boolean => {
    const seen = new Set([fromKey, startKey]);
    const queue = [startKey];
    while (queue.length) {
        const question = findQuestion(tree, queue.shift() ?? null);
        if (!question) continue;
        if (matchMentionedOptionKey(question, text) !== null) return true;
        for (const key of successorKeys(question)) {
            if (seen.has(key)) continue;
            seen.add(key);
            queue.push(key);
        }
    }
    return false;
};

/**
 * The only option of this question that leads further down to something `text` names. Null when none does, or
 * when two or more do: then the visitor has to choose. Only single-choice questions and only options that go on to
 * another question: a free-text value or one of several choices is never guessed, and an exit is never inferred.
 */
export const inferOptionToward = (
    tree: QualifyingTree,
    question: QualifyingQuestion,
    text: string,
): QualifyingOption | null => {
    if (question.answerKind !== "single_choice" || !text.trim()) return null;
    const leading = orderedOptions(question).filter((option) => option.outcome === "continue" && option.nextQuestionKey
        && namesOptionFrom(tree, option.nextQuestionKey, question.nodeKey, text));
    return leading.length === 1 ? leading[0] : null;
};

/** The first of these texts (newest first) that points to exactly one option of the question. */
const inferFromTexts = (tree: QualifyingTree, question: QualifyingQuestion, texts: string[]): QualifyingOption | null => {
    for (const text of texts) {
        const option = inferOptionToward(tree, question, text);
        if (option) return option;
    }
    return null;
};

/** The message repeats an option the visitor already chose: «quiero cotizar» after choosing to quote. */
export const repeatsChosenOption = (tree: QualifyingTree, state: QualifyingRuntimeState, text: string): boolean =>
    (state.path ?? []).some((step) => {
        const question = findQuestion(tree, step.nodeKey);
        const optionKey = question ? matchMentionedOptionKey(question, text) : null;
        return optionKey !== null && step.optionKeys.includes(optionKey);
    });

/** Some option of this question carries the whole word: «persona» in «Persona natural», never in «Personales». */
export const optionSaysWord = (question: QualifyingQuestion, text: string): boolean => {
    const word = fold(text).split(" ").pop() ?? "";
    return orderedOptions(question).some((option) => optionNames(option).some((name) => fold(name).split(" ").includes(word)));
};

const MAX_MENTIONS = 3;
const MAX_MENTION_LENGTH = 200;
export const rememberMention = (mentions: string[] | undefined, text: string): string[] => {
    const value = text.trim().slice(0, MAX_MENTION_LENGTH);
    return [value, ...(mentions ?? []).filter((item) => item !== value)].slice(0, MAX_MENTIONS);
};
const remember = rememberMention;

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
    const answer: ExitAnswer = {
        kind: "fallback", nodeKey: question.nodeKey, optionKeys: [], answer: null, source: "code",
        relatedProductName: question.fallbackRelatedProductName,
    };
    if (!question.isRequired && omitted) {
        return transition(tree, recordStep(state, { nodeKey: question.nodeKey, exit: "fallback", optionKeys: [] }),
            question.fallbackOutcome ?? "handoff", question.fallbackQuestionKey,
            question.fallbackCollectDataBeforeHandoff === true, normalizeHandoffFieldKeys(question.fallbackHandoffFieldKeys), answer);
    }
    if (state.attempts < 1) return decision("clarify", { ...state, attempts: 1 }, tree);
    // Twice with something that fits nothing: where the business said it should go. A blocking
    // question is never skipped, and no configuration means a person.
    const destination = question.fallbackOutcome;
    // «Si no responde ninguna opción clara» → al equipo, pidiendo antes los datos que eligió el negocio (2026-11-19).
    if (!question.isRequired && destination === "handoff" && question.fallbackCollectDataBeforeHandoff === true) {
        return terminal(recordStep(state, { nodeKey: question.nodeKey, exit: "fallback", optionKeys: [] }), tree,
            "handoff", "no_match", true, normalizeHandoffFieldKeys(question.fallbackHandoffFieldKeys), answer);
    }
    if (question.isRequired || !destination || destination === "handoff") {
        return terminal(state, tree, "handoff", "no_match", false, null, answer);
    }
    return transition(tree, recordStep(state, { nodeKey: question.nodeKey, exit: "fallback", optionKeys: [] }),
        destination, question.fallbackQuestionKey, false, null, answer);
};

/**
 * The assistant already promised the visitor that a person will contact them (the model wrote
 * PLANTILLA_CLIENTE_TIENE_DUDAS on its own). The engine turns that promise into a real handoff, through
 * the same `terminal()` as any other, so the notice goes out exactly as for a requested person.
 */
export const promisedHandoff = (tree: QualifyingTree, current: QualifyingRuntimeState | null): QualifyingDecision =>
    terminal(current ?? {
        status: "active", nodeKey: null, attempts: 0, pendingOptionKeys: [], captures: {},
    }, tree, "handoff", "model_promised");

const ASKS_FOR_AMOUNT = /\b(?:cuant[oa]s?|edad|anos|valor|presupuesto|monto|precio|numero|cantidad|capacidad)\b/;

const stepQualifyingTurn = (
    tree: QualifyingTree,
    current: QualifyingRuntimeState | null,
    turn: QualifyingTurn,
): QualifyingDecision => {
    if (turn.intent === "human_request") return terminal(current ?? {
        status: "active", nodeKey: null, attempts: 0, pendingOptionKeys: [], captures: {},
    }, tree, "handoff", "human_request");
    if (turn.intent === "cancel") return current
        ? terminal(current, tree, "handoff", "no_match")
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
        // A number means nothing for a question nobody has seen: "2" to a welcome message picked
        // the second option of a list the visitor never read (Test 100, 2026-10-28).
        const unseenIndex = turn.selectedOptionKeys === undefined && isOptionIndexAnswer(turn.text);
        if (root.answerKind !== "free_text" && !unseenIndex && selectedOptions(root, turn).length) {
            return stepQualifyingTurn(tree, initialState, { ...turn, intent: "answer" });
        }
        if (namesLaterOption(tree, root.nodeKey, turn.text)) {
            return { ...decision("ask", { ...initialState, mentions: remember(undefined, turn.text) }, tree), noted: true };
        }
        return decision("ask", initialState, tree);
    }
    if (current.status !== "active") {
        return decision(turn.intent === "information" ? "answer_catalog" : "idle", current, tree);
    }
    const question = findQuestion(tree, current.nodeKey);
    if (!question) return terminal(current, tree, "handoff", "no_match");
    // A question about something further down («¿cuánto cuesta el papel comercial?») places the visitor on its
    // branch, without choosing an option of the question on screen for them (GO_STRAIGHT_TO_BRANCH_2026_12_10).
    if (turn.intent === "information") return { ...positionForQuestion(tree, current, turn.text), action: "answer_catalog" };
    if (turn.notAnAnswer) return { ...decision("clarify", current, tree), messageKind: turn.notAnAnswer };
    const source = turn.source ?? "code";

    if (question.answerKind === "free_text") {
        const value = (turn.interpretedFreeText ?? turn.text).trim();
        if (!question.isRequired && /^(?:prefiero no(?: responder)?|no quiero responder|omitir|saltar|sin respuesta|no tengo|no aplica)$/i
            .test(fold(turn.text))) return noMatch(tree, current, question, turn.text);
        // A lone digit answers «¿Cuántas personas?», while in front of «Describa su necesidad» it is an
        // option number typed by mistake. «Sí» and «no» can be real answers to an open question.
        const countsAsNumber = /^\d+$/.test(value) && ASKS_FOR_AMOUNT.test(fold(question.question));
        if (!countsAsNumber && ((value.length < 3 && !/^(?:si|no)$/.test(fold(value))) || /^\d$/.test(value))) {
            return noMatch(tree, current, question, turn.text);
        }
        const captures = question.captureVariable
            ? { ...current.captures, [question.captureVariable]: value }
            : current.captures;
        const answered = recordStep({ ...current, captures }, { nodeKey: question.nodeKey, exit: "completion", optionKeys: [], source });
        return transition(tree, answered, question.nextQuestionKey ? "continue" : question.completionOutcome, question.nextQuestionKey,
            !question.nextQuestionKey && question.completionCollectDataBeforeHandoff === true,
            normalizeHandoffFieldKeys(question.completionHandoffFieldKeys), {
                kind: "completion", nodeKey: question.nodeKey, optionKeys: [], answer: value.slice(0, MAX_EXIT_ANSWER), source,
                relatedProductName: question.completionRelatedProductName,
            });
    }

    const options = selectedOptions(question, turn);
    // Naming something that only one option of this question leads to answers it: «papel comercial» in front
    // of «¿comprar o vender?» is Comprar (GO_STRAIGHT_TO_BRANCH_2026_12_10). The next steps take the rest.
    const inferred = !options.length ? inferOptionToward(tree, question, turn.text) : null;
    if (inferred) {
        const nextState = recordStep(capture(current, [inferred]), {
            nodeKey: question.nodeKey, exit: "option", optionKeys: [inferred.optionKey], source: "inferred",
        });
        const result = transition(tree, nextState, inferred.outcome, inferred.nextQuestionKey);
        return { ...result, selectedOptionKeys: [inferred.optionKey] };
    }
    if (!options.length) {
        // Naming what comes later ("seguro médico" before saying what they want to do) is not a wrong
        // answer: it is kept and the question asked again, once per phrase. Asking to book never is,
        // however many times: it used to end up handing off whoever insisted on booking (2026-11-05).
        const repeated = (current.mentions ?? []).includes(turn.text.trim().slice(0, MAX_MENTION_LENGTH));
        if (turn.bookingRequest === true || (namesLaterOption(tree, question.nodeKey, turn.text) && !repeated)) {
            return { ...decision("clarify", { ...current, mentions: remember(current.mentions, turn.text) }, tree), noted: true };
        }
        return noMatch(tree, current, question, turn.text);
    }
    const pending = current.pendingOptionKeys;
    if (pending.length) {
        const prioritized = options.filter((option) => pending.includes(option.optionKey));
        if (prioritized.length !== 1) return decision("ask_priority", current, tree);
        const selected = prioritized[0];
        const nextState = recordStep(
            capture(current, orderedOptions(question).filter((option) => pending.includes(option.optionKey))),
            { nodeKey: question.nodeKey, exit: "option", optionKeys: pending, source },
        );
        const result = transition(tree, nextState, selected.outcome, selected.nextQuestionKey, selected.collectDataBeforeHandoff === true,
            normalizeHandoffFieldKeys(selected.handoffFieldKeys), {
                kind: "option", nodeKey: question.nodeKey, optionKeys: pending, answer: optionTitle(selected), source,
                relatedProductName: selected.relatedProductName,
            });
        return { ...result, selectedOptionKeys: pending };
    }
    if (question.answerKind === "single_choice" && options.length !== 1) return noMatch(tree, current, question, turn.text);
    // Handing off with or without asking for data first are different paths.
    const paths = new Set(options.map((option) =>
        `${option.outcome}:${option.nextQuestionKey ?? ""}:${option.outcome === "handoff" && option.collectDataBeforeHandoff === true
            ? `data:${(normalizeHandoffFieldKeys(option.handoffFieldKeys) ?? ["*"]).join(",")}` : ""}`));
    if (paths.size > 1) {
        return decision("ask_priority", {
            ...current, pendingOptionKeys: options.map((option) => option.optionKey), attempts: 0,
        }, tree, options.map((option) => option.optionKey));
    }
    const nextState = recordStep(capture(current, options), {
        nodeKey: question.nodeKey, exit: "option", optionKeys: options.map((option) => option.optionKey), source,
    });
    const first = options[0];
    const result = transition(tree, nextState, first.outcome, first.nextQuestionKey, first.collectDataBeforeHandoff === true,
        normalizeHandoffFieldKeys(first.handoffFieldKeys), {
            kind: "option", nodeKey: question.nodeKey, optionKeys: options.map((option) => option.optionKey),
            answer: options.map(optionTitle).join(", "), source,
            relatedProductName: first.relatedProductName,
        });
    return { ...result, selectedOptionKeys: options.map((option) => option.optionKey) };
};

/**
 * Pure decision engine. It never trusts a model-selected destination or a
 * remembered question number. The caller persists its result atomically with
 * the inbound message id and checks `status === qualified` again at booking.
 *
 * A question the visitor already answered in their own words is not asked: "quiero cotizar un
 * seguro médico" answers P1 and P2 at once (2026-11-04, PRODESEG, conversation 8).
 */
export const advanceQualifyingTurn = (
    tree: QualifyingTree,
    current: QualifyingRuntimeState | null,
    turn: QualifyingTurn,
): QualifyingDecision => {
    let result = stepQualifyingTurn(tree, current, turn);
    const keys = [...result.selectedOptionKeys];
    for (let hops = 0; hops < tree.questions.length && result.action === "ask" && result.state; hops += 1) {
        const question = findQuestion(tree, result.state.nodeKey);
        if (!question) break;
        const mentions = [turn.text, ...(result.state.mentions ?? [])];
        const asked = result.state.questionMentions ?? [];
        const said = mentions
            .map((text) => ({ text, optionKey: matchMentionedOptionKey(question, text) }))
            .find((entry) => entry.optionKey)
            // What they only asked about takes an option that goes on, never an exit (GO_STRAIGHT_TO_BRANCH_2026_12_10).
            ?? asked.map((text) => ({ text, optionKey: matchMentionedOptionKey(question, text) }))
                .find((entry) => entry.optionKey && question.options.some((option) =>
                    option.optionKey === entry.optionKey && option.outcome === "continue"));
        // Nothing of this question was named, but something further down only one of its options leads to.
        const inferred = said?.optionKey ? null : inferFromTexts(tree, question, [...mentions, ...asked]);
        const next: QualifyingTurn | null = said?.optionKey
            ? { text: said.text, intent: "answer", selectedOptionKeys: [said.optionKey], source: "mention" }
            : inferred ? { text: turn.text, intent: "answer", selectedOptionKeys: [inferred.optionKey], source: "inferred" } : null;
        if (!next) break;
        result = stepQualifyingTurn(tree, result.state, next);
        keys.push(...result.selectedOptionKeys);
    }
    if (result.action === "ask" && result.state?.nodeKey && turn.text.trim()
        && namesLaterOption(tree, result.state.nodeKey, turn.text)) {
        result = { ...result, state: { ...result.state, mentions: remember(result.state.mentions, turn.text) } };
    }
    return { ...result, state: withRouteLocation(tree, result.state), selectedOptionKeys: keys };
};

/**
 * Where a QUESTION from the visitor («¿cuál es la rentabilidad del papel comercial?») leaves them in the tree
 * (GO_STRAIGHT_TO_BRANCH_2026_12_10). The question is answered by the model; the engine only places them on the
 * branch it is about. Asking what something is never chooses it: the question on screen (or the first one, on a
 * first message) is only passed by inference, the ones below by naming an option that goes on, and an exit is
 * never taken. What it could not place yet stays in `questionMentions` for the visitor's next answer.
 * Returns `ask` with the question to show, `bypass` when the business has no filter questions.
 */
export const positionForQuestion = (
    tree: QualifyingTree,
    current: QualifyingRuntimeState | null,
    text: string,
): QualifyingDecision => {
    if (!current && (!tree.config.enabled || !tree.questions.length)) return decision("bypass", null, tree);
    const root = tree.questions.find((question) => question.isRoot);
    if (!current && !root) return decision("handoff", null, tree);
    let state: QualifyingRuntimeState = current ?? {
        status: "active", nodeKey: root?.nodeKey ?? null, attempts: 0, pendingOptionKeys: [], captures: {},
    };
    if (state.status !== "active") return decision("ask", state, tree);
    const startKey = state.nodeKey;
    const texts = [text, ...(state.questionMentions ?? [])].filter((item) => item.trim());
    const keys: string[] = [];
    for (let hops = 0; hops < tree.questions.length; hops += 1) {
        const question = findQuestion(tree, state.nodeKey);
        if (!question) break;
        const named = question.nodeKey === startKey ? null : texts
            .map((item) => matchMentionedOptionKey(question, item))
            .map((key) => question.options.find((option) => option.optionKey === key) ?? null)
            .find((option) => option) ?? null;
        const option = named ?? inferFromTexts(tree, question, texts);
        if (!option || option.outcome !== "continue" || !option.nextQuestionKey) break;
        const next = findQuestion(tree, option.nextQuestionKey);
        if (!next) break;
        state = {
            ...recordStep(capture(state, [option]), {
                nodeKey: question.nodeKey, exit: "option", optionKeys: [option.optionKey],
                source: named ? "mention" : "inferred",
            }),
            nodeKey: next.nodeKey, attempts: 0, pendingOptionKeys: [],
        };
        keys.push(option.optionKey);
    }
    // Only what lies further down is kept: asking what an option on screen means must never choose it later.
    if (text.trim() && state.nodeKey && namesLaterOption(tree, state.nodeKey, text)) {
        state = { ...state, questionMentions: rememberMention(state.questionMentions, text) };
    }
    return { ...decision("ask", withRouteLocation(tree, state), tree), selectedOptionKeys: keys };
};

const leadsToBooking = (
    tree: QualifyingTree,
    outcome: QualifyingOutcome | null | undefined,
    nextKey: string | null | undefined,
    seen: Set<string>,
): boolean => outcome === "qualify" || (outcome === "continue" && Boolean(nextKey) && reachesBooking(tree, nextKey ?? null, seen));

const reachesBooking = (tree: QualifyingTree, nodeKey: string | null, seen: Set<string>): boolean => {
    const question = findQuestion(tree, nodeKey);
    if (!question || seen.has(question.nodeKey)) return false;
    seen.add(question.nodeKey);
    const answered = question.answerKind === "free_text"
        ? leadsToBooking(tree, question.nextQuestionKey ? "continue" : question.completionOutcome, question.nextQuestionKey, seen)
        : question.options.some((option) => leadsToBooking(tree, option.outcome, option.nextQuestionKey, seen));
    return answered || (!question.isRequired && leadsToBooking(tree, question.fallbackOutcome, question.fallbackQuestionKey, seen));
};

/** Whether some answer to this question ends in booking, following the same rules as the engine. */
export const canReachBooking = (tree: QualifyingTree, nodeKey: string | null): boolean =>
    reachesBooking(tree, nodeKey, new Set());

const rebuildCaptures = (
    tree: QualifyingTree,
    path: QualifyingPathStep[],
    prior: Record<string, string>,
): Record<string, string> => {
    let rebuilt: QualifyingRuntimeState = {
        status: "active", nodeKey: null, attempts: 0, pendingOptionKeys: [], captures: {},
    };
    for (const step of path) {
        const question = findQuestion(tree, step.nodeKey);
        if (!question) continue;
        if (question.answerKind === "free_text") {
            const variable = question.captureVariable;
            if (variable && prior[variable]) rebuilt = { ...rebuilt, captures: { ...rebuilt.captures, [variable]: prior[variable] } };
            continue;
        }
        rebuilt = capture(rebuilt, question.options.filter((option) => step.optionKeys.includes(option.optionKey)));
    }
    return rebuilt.captures;
};

/** The answers between two questions, when there is exactly one way to get from one to the other with single answers. */
const onlyPath = (tree: QualifyingTree, fromKey: string, targetKey: string): QualifyingPathStep[] | null => {
    const found: QualifyingPathStep[][] = [];
    const walk = (nodeKey: string, steps: QualifyingPathStep[], seen: Set<string>) => {
        if (nodeKey === targetKey) { found.push(steps); return; }
        const question = findQuestion(tree, nodeKey);
        if (question?.answerKind !== "single_choice") return;
        for (const option of orderedOptions(question)) {
            const next = option.outcome === "continue" ? option.nextQuestionKey : null;
            if (!next || seen.has(next) || found.length > 1) continue;
            walk(next, [...steps, { nodeKey, exit: "option", optionKeys: [option.optionKey], source: "inferred" }], new Set([...seen, next]));
        }
    };
    walk(fromKey, [], new Set([fromKey]));
    return found.length === 1 ? found[0] : null;
};

/**
 * Leaves the visitor in front of one question of the tree («¿tienen agencia en Quito?» → the branches of Quito),
 * keeping what they answered that still applies. Null when several routes lead there, or one goes through something
 * only they can say: then the question they had stays.
 */
export const positionAtQuestion = (
    tree: QualifyingTree,
    current: QualifyingRuntimeState | null,
    targetKey: string,
): QualifyingRuntimeState | null => {
    if (current && current.status !== "active") return null;
    const root = tree.questions.find((question) => question.isRoot);
    const path = current?.path ?? [];
    const starts = [
        { nodeKey: current?.nodeKey ?? root?.nodeKey ?? null, keep: path.length },
        ...path.map((step, index) => ({ nodeKey: step.nodeKey, keep: index })).reverse(),
    ];
    for (const { nodeKey, keep } of starts) {
        const steps = nodeKey ? onlyPath(tree, nodeKey, targetKey) : null;
        if (!steps) continue;
        if (current && keep === path.length && !steps.length) return current;
        const kept = [...path.slice(0, keep), ...steps];
        return withRouteLocation<QualifyingRuntimeState>(tree, {
            status: "active", nodeKey: targetKey, attempts: 0, pendingOptionKeys: [],
            captures: rebuildCaptures(tree, kept, current?.captures ?? {}), path: kept,
            ...(current?.mentions ? { mentions: current.mentions } : {}),
            ...(current?.questionMentions ? { questionMentions: current.questionMentions } : {}),
            ...(current?.reopenCount ? { reopenCount: current.reopenCount } : {}),
            ...(current?.routeChanges ? { routeChanges: current.routeChanges } : {}),
        });
    }
    return null;
};

/** A handoff can be undone this many times per request, so it can never become an endless loop. */
export const MAX_HANDOFF_REOPENS = 2;

/**
 * Where a handed-off request resumes when the visitor still wants to book: the deepest question
 * they visited from which booking is reachable (a question whose options all hand off would only
 * hand off again). Everything answered after it is removed, so no route-specific data or capture
 * of the abandoned branch survives; those answers stay as mentions in case they apply on the new
 * route. It never picks an option: which one applies is a fact only the visitor knows.
 * Null when no question of this tree leads to booking.
 */
export const resolveReentry = (
    tree: QualifyingTree,
    state: QualifyingRuntimeState | null,
    stuckNodeKey: string | null = null,
): QualifyingRuntimeState | null => {
    const path = state?.path ?? [];
    const stuck = state?.handoffNodeKey ?? stuckNodeKey;
    let keep = -1;
    let nodeKey: string | null = null;
    if (stuck && !path.some((step) => step.nodeKey === stuck) && canReachBooking(tree, stuck)) {
        keep = path.length;
        nodeKey = stuck;
    }
    for (let index = path.length - 1; index >= 0 && !nodeKey; index -= 1) {
        if (canReachBooking(tree, path[index].nodeKey)) {
            keep = index;
            nodeKey = path[index].nodeKey;
        }
    }
    if (!nodeKey) {
        const root = tree.questions.find((question) => question.isRoot);
        if (!root || !canReachBooking(tree, root.nodeKey)) return null;
        keep = 0;
        nodeKey = root.nodeKey;
    }
    const kept = path.slice(0, keep);
    const dropped = path.slice(keep + 1).flatMap((step) => {
        const question = findQuestion(tree, step.nodeKey);
        return (question?.options ?? []).filter((option) => step.optionKeys.includes(option.optionKey)).map(optionTitle);
    });
    let mentions = state?.mentions ?? [];
    for (const label of dropped) mentions = remember(mentions, label);
    return withRouteLocation<QualifyingRuntimeState>(tree, {
        status: "active", nodeKey, attempts: 0, pendingOptionKeys: [],
        captures: rebuildCaptures(tree, kept, state?.captures ?? {}),
        path: kept,
        ...(mentions.length ? { mentions } : {}),
        reopenCount: (state?.reopenCount ?? 0) + 1,
        ...(state?.routeChanges ? { routeChanges: state.routeChanges } : {}),
    });
};

/** A visitor can change an answer this many times per request, so it can never become a loop. */
export const MAX_ROUTE_CHANGES = 2;

export interface QualifyingRouteChange {
    optionKey: string;
    label: string;
    /** State to answer from: the changed question is active again and the abandoned branch is gone. */
    state: QualifyingRuntimeState;
    /**
     * The visitor did not name this option: they named something further down that only this option leads to
     * («mejor quiero obligaciones del mercado secundario» while buying). GO_STRAIGHT_TO_BRANCH_2026_12_10.
     */
    inferred?: boolean;
}

/**
 * The first answer of the route this text contradicts by naming, in full, another option of that same
 * question. Everything answered from there on is removed so no capture or route-specific data of the
 * abandoned branch survives. What they answered after it stays as a mention: moving from advice to a
 * quote does not change that it is about Seguro Vehicular, and it only applies where the new route asks.
 * Null when it contradicts nothing or the changes ran out.
 */
export const resolveRouteChange = (
    tree: QualifyingTree,
    state: QualifyingRuntimeState | null,
    text: string,
): QualifyingRouteChange | null => {
    const path = state?.path ?? [];
    const routeChanges = state?.routeChanges ?? 0;
    if (routeChanges >= MAX_ROUTE_CHANGES) return null;
    const changeAt = (index: number, question: QualifyingQuestion, optionKey: string, inferred: boolean): QualifyingRouteChange => {
        const kept = path.slice(0, index);
        const answeredAfter = path.slice(index + 1).flatMap((later) => (findQuestion(tree, later.nodeKey)?.options ?? [])
            .filter((option) => later.optionKeys.includes(option.optionKey)).map(optionTitle));
        return {
            optionKey,
            label: optionTitle(question.options.find((option) => option.optionKey === optionKey) ?? { label: "" }),
            state: withRouteLocation<QualifyingRuntimeState>(tree, {
                status: "active", nodeKey: question.nodeKey, attempts: 0, pendingOptionKeys: [],
                captures: rebuildCaptures(tree, kept, state?.captures ?? {}),
                path: kept,
                ...(answeredAfter.length ? { mentions: answeredAfter.slice(-MAX_MENTIONS) } : {}),
                routeChanges: routeChanges + 1,
                ...(state?.reopenCount ? { reopenCount: state.reopenCount } : {}),
            }),
            ...(inferred ? { inferred } : {}),
        };
    };
    for (const [index, step] of path.entries()) {
        const question = findQuestion(tree, step.nodeKey);
        if (!question) continue;
        const optionKey = matchMentionedOptionKey(question, text);
        if (!optionKey || step.optionKeys.includes(optionKey)) continue;
        return changeAt(index, question, optionKey, false);
    }
    // Something only another branch has, named further down (GO_STRAIGHT_TO_BRANCH_2026_12_10). The inference
    // looks at every option of the answered question, the chosen one included: if the current branch also has
    // it, nothing changes.
    for (const [index, step] of path.entries()) {
        const question = findQuestion(tree, step.nodeKey);
        const option = question ? inferOptionToward(tree, question, text) : null;
        if (!question || !option || step.optionKeys.includes(option.optionKey)) continue;
        return changeAt(index, question, option.optionKey, true);
    }
    return null;
};
