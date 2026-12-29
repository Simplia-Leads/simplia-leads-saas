// Decides how a visitor's message is read against the qualifying tree (2026-11-04).
//
// Pure on purpose: qualification-runtime-api wraps it with the database and the real model, and
// tests/conversation/ runs the same code against the published tree of EVERY business with no model
// and no cost. Fixes that were validated against one business kept breaking another
// (N8N_WORKFLOW.md §78), so these rules must not depend on what a tree talks about.
import {
    MAX_HANDOFF_REOPENS, advanceQualifyingTurn, answersOptionExactly, isOptionIndexAnswer, matchMentionedOptionKey, matchQualifyingOptionKeys,
    namesLaterOption, namesOptionOnRoute, optionSaysWord, optionTitle, rememberMention, repeatsChosenOption, resolveReentry, resolveRouteChange,
    type QualifyingDecision, type QualifyingRuntimeState, type QualifyingTurn,
} from "./qualifying-runtime.ts";
import type { QualifyingAnswerKind, QualifyingTree } from "./qualifying-tree.ts";
import {
    acceptsAdvanceOffer, acceptsBookingConsent, classifyGlobalConversationIntent, declinesPerson, isBarePersonRequest,
    looksLikeConfusion, looksLikeInformationRequest, managesBooking, wantsAnotherBooking, wantsToBook, wantsToDeclineField,
} from "./qualification-intent.ts";
import { classifyVisitorMessage } from "./visitor-message.ts";
import { asksForDayAndTime } from "./agenda-slots.ts";

export interface QualifierModelInput {
    question: string;
    answerKind: QualifyingAnswerKind;
    options: Array<{ key: string; label: string }>;
    answer: string;
}
/** Null means the model could not answer (no key, timeout, invalid JSON). */
export type AskQualifierModel = (input: QualifierModelInput) => Promise<Record<string, unknown> | null>;

const foldText = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Wording that says the visitor changed their mind. In front of a free-text question only this
// counts, because its answer can name an option in passing ("quiero priorizar mi vida").
const CHANGES_MIND = /\b(?:mejor|prefiero|cambi\w+|en realidad|mas bien|en vez|en lugar|ya no)\b/;
// «Estoy buscando un seguro para mi carro» did not count as a wish (PRODESEG, conversation 19).
const WANTS_SOMETHING = /\b(?:quiero|quisiera|busco|buscaba|buscando|necesito|me interesa|deseo|me gustaria|tambien quiero|ademas)\b/;
// «ya no quiero el vehicular, mejor el médico»: the negated part names what they are leaving.
const CLAUSE_BREAK = /[,.;:!\n]+|\s+(?=(?:mejor|sino|pero|ahora)\b)/i;

/** Asks for a person, except when the single word is an option of the question on screen («Persona natural»). */
export const asksForPerson = ({ tree, state, message }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
}): boolean => {
    if (classifyGlobalConversationIntent(message) !== "human_request") return false;
    const shown = state?.status === "active" ? tree.questions.find((item) => item.nodeKey === state.nodeKey) : null;
    return !(shown && shown.answerKind !== "free_text" && isBarePersonRequest(message) && optionSaysWord(shown, message));
};

export const interpretQualifyingMessage = async ({ tree, state, message, advanceOffered = false, askModel }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    advanceOffered?: boolean;
    askModel: AskQualifierModel;
}): Promise<QualifyingTurn> => {
    const folded = foldText(message);
    if (asksForPerson({ tree, state, message })) return { text: message, intent: "human_request" };
    const question = state
        ? tree.questions.find((item) => item.nodeKey === state.nodeKey)
        : tree.questions.find((item) => item.isRoot);
    if (!state && advanceOffered && acceptsAdvanceOffer(message)) {
        return { text: message, intent: "advance" };
    }
    if (state && state.status !== "active") return {
        text: message,
        intent: looksLikeInformationRequest(message) ? "information" : "answer",
    };
    // A business without filter questions has no root to answer: "information" would be returned for
    // every message and the request would never reach `bypass`, so the visitor's name/phone were
    // never read and the assistant asked the same thing forever (Coriesgos, 2026-10-28). Only an
    // explicit wish to book (or a plain «sí» to the booking offer) starts the data step.
    if (!state && (!tree.config.enabled || !tree.questions.length)
        && !looksLikeInformationRequest(message)
        && (wantsToBook(message) || acceptsBookingConsent(message))) {
        return { text: message, intent: "advance" };
    }
    if (!state && (!question || question.answerKind === "free_text")) {
        return { text: message, intent: "information" };
    }
    if (!question || question.answerKind === "free_text") {
        // A doubt is not the answer: a request to explain the choices must never
        // be stored as the free-text value; a concrete description still is.
        const doubt = (/[?¿]/.test(message) && looksLikeInformationRequest(message))
            || looksLikeConfusion(message)
            || /\b(?:que opciones|cuales son|como funciona|no se|no estoy segur\w*|cuanto (?:cuesta|vale|sale)|precios?)\b/.test(folded);
        if (doubt) return { text: message, intent: "information" };
        // An open question took anything as its answer: «hola» or «quiero agendar» were saved as the
        // budget and it moved on (2026-11-05). «Sí» and «no» can be real answers here, and so can a name.
        if (wantsToBook(message)) return { text: message, intent: "answer", notAnAnswer: "booking" };
        const kind = classifyVisitorMessage(message);
        if (kind === "greeting" || kind === "declines_person" || (kind === "acknowledgement" && !/^(?:si|sip|claro)\b/.test(folded))) {
            return { text: message, intent: "answer", notAnAnswer: kind };
        }
        return { text: message, intent: "answer" };
    }
    // 0) A concrete question that merely mentions an option is answered first
    //    and the node stays active; a short reply naming it still picks it.
    if (looksLikeInformationRequest(message) && folded.trim().split(/\s+/).length >= 3) {
        return { text: message, intent: "information" };
    }
    // A number answers nothing while the question has not been shown: show it.
    if (!state && isOptionIndexAnswer(message)) return { text: message, intent: "advance" };
    // What is not an answer never reaches an option by resemblance and spends no attempt. The option
    // itself still wins, so a business can have one called «Sí» or «Después».
    const kind = state && !answersOptionExactly(question, message) ? classifyVisitorMessage(message) : null;
    if (kind === "greeting" || kind === "acknowledgement" || kind === "declines_person") {
        return { text: message, intent: "answer", notAnAnswer: kind };
    }
    // 1) Deterministic: numbers, ordinals, exact or misspelt labels. No model.
    const matched = matchQualifyingOptionKeys(question, message);
    if (matched.length) return {
        text: message,
        intent: state ? "answer" : "advance",
        selectedOptionKeys: matched,
        source: "code",
    };
    // A number that is not on the list fits nothing: no model can make it fit.
    if (state && isOptionIndexAnswer(message)) return { text: message, intent: "answer", selectedOptionKeys: [] };
    // After the options, because a time can be an answer: «mañana» picks «Por la mañana» if it exists.
    if (kind === "objection") return { text: message, intent: "information" };
    // An option of the business always wins over looking like a name: «Papel Comercial» is two capitalised
    // words, but it is what the visitor wants further down (Metrovalores, GO_STRAIGHT_TO_BRANCH_2026_12_10).
    if (kind === "data_ahead" && !(state && namesLaterOption(tree, question.nodeKey, message))) {
        return { text: message, intent: "answer", notAnAnswer: kind };
    }
    // Repeating what they already chose is not a wrong answer to this question.
    if (state && repeatsChosenOption(tree, state, message)) return { text: message, intent: "answer", notAnAnswer: "acknowledgement" };
    // 2) A concrete question about the catalogue keeps the active node, and so does «tengo dudas sobre el
    //    seguro»: only a doubt with nothing else in it offers a person.
    if (looksLikeInformationRequest(message) || classifyGlobalConversationIntent(message) === "human_doubt") {
        return { text: message, intent: "information" };
    }
    // 3) Naming something a later question asks, or asking to book, is kept without guessing what
    //    it means for this question. A model reading "seguro médico" against "cotizar / asesoría"
    //    picked one at random (2026-11-04, PRODESEG, conversation 8).
    const bookingRequest = wantsToBook(message);
    if (state && (bookingRequest || namesLaterOption(tree, question.nodeKey, message))) {
        return { text: message, intent: "answer", selectedOptionKeys: [], bookingRequest };
    }
    // 4) A question nobody has seen is consumed only by the visitor's own words (step 1), and real
    //    questions were answered above (steps 0 and 2): anything else just shows it. Asking the model
    //    here read "estoy buscando un seguro" as a question and it wrote its own on top of P1
    //    (2026-11-04, PRODESEG, live). No model, no cost, no way to pick for the visitor.
    if (!state) return { text: message, intent: "advance" };
    // 5) Only synonyms or genuinely ambiguous answers to a question already shown reach the model.
    const parsed = await askModel({
        question: question.question,
        answerKind: question.answerKind,
        options: question.options.map((option) => ({ key: option.optionKey, label: optionTitle(option) })),
        answer: message,
    });
    if (!parsed) return { text: message, intent: "answer" };
    if (parsed.intent === "information") return { text: message, intent: "information" };
    const keys: unknown[] = Array.isArray(parsed.keys) ? parsed.keys : [];
    const valid = parsed.confidence === "high" && keys.length > 0
        && (question.answerKind !== "single_choice" || keys.length === 1)
        && keys.every((key) => typeof key === "string"
            && question.options.some((option) => option.optionKey === key));
    return valid
        ? { text: message, intent: "answer", selectedOptionKeys: keys as string[], source: "model" }
        : { text: message, intent: "answer", selectedOptionKeys: [] };
};

/**
 * Why this message is not the value of a pending lead field: a thank-you used to be saved as the city
 * (2026-11-05). «Sí» can still answer a field the business wrote itself («¿Tiene seguro actualmente?»),
 * never the name, phone, email or city.
 */
export const fieldFillerKind = ({ message, customField }: { message: string; customField: boolean }): string | null => {
    const kind = classifyVisitorMessage(message);
    if (kind === "greeting" || kind === "declines_person") return kind;
    if (wantsToBook(message)) return "booking";
    return kind === "acknowledgement" && !(customField && /^(?:si|sip|claro)\b/.test(foldText(message).trim())) ? kind : null;
};

export type VisitorTurnPlan = { kind: "declined_interest" } | { kind: "postponed" } | { kind: "manage_booking" };

/**
 * Messages answered the same way at every stage, before anything else reads them. `awaiting` is what
 * the conversation is waiting for: a refusal to give a field belongs to that field, and a bare «no»
 * while choosing a time rejects that time, not the booking.
 */
export const planVisitorTurn = ({ tree, state, message, awaiting }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    awaiting: "question" | "field" | "booking" | "none";
}): VisitorTurnPlan | null => {
    const question = state?.status === "active" ? tree.questions.find((item) => item.nodeKey === state.nodeKey) : null;
    if (question && question.answerKind !== "free_text" && answersOptionExactly(question, message)) return null;
    const kind = classifyVisitorMessage(message);
    if (kind === "manage_booking") return { kind: "manage_booking" };
    if (kind !== "no_interest" && kind !== "postpone") return null;
    const bareNo = /^(?:no|nop|nel)$/i.test(message.trim());
    if (awaiting === "field" && wantsToDeclineField(message)) return null;
    if (bareNo && (awaiting === "booking" || question?.answerKind === "free_text")) return null;
    return { kind: kind === "no_interest" ? "declined_interest" : "postponed" };
};

export type HandoffPlan =
    /** The handoff stands: keep answering, booking stays blocked. `state` keeps what they just named. */
    | { kind: "stay"; state?: QualifyingRuntimeState }
    /** The visitor asked to book and no answer of this tree leads there, or the reopenings ran out. */
    | { kind: "unreachable" }
    | {
        kind: "reopen";
        reason: "booking_requested" | "declined_human" | "route_reopened";
        /** State to persist when `decision` is null: the question is asked again. */
        state: QualifyingRuntimeState;
        /** The same message already answers the reopened question. */
        decision: QualifyingDecision | null;
        turn: QualifyingTurn;
    };

/** Whether a visitor handed off can still get a booking by saying so. Told to them, so it must be true. */
export const canResumeBooking = (tree: QualifyingTree, state: QualifyingRuntimeState | null): boolean => {
    if ((state?.reopenCount ?? 0) >= MAX_HANDOFF_REOPENS) return false;
    return !tree.config.enabled || !tree.questions.length || state?.handoffFromData === true
        || Boolean(resolveReentry(tree, state)?.nodeKey);
};

/**
 * Whether this message undoes a handoff or a rejection. Asking to book, saying a person was not wanted
 * or a clear wish for an option always can («quiero un seguro médico», 2026-11-05: it stayed handed off
 * and only the word «agendar» resumed it). A bare option can too, except when they asked for a person
 * themselves: then it is only kept, so it is not asked again if they resume. Requests handed off before
 * reasons were recorded have none, so a bare option does nothing for them.
 */
export const planHandoffReentry = ({ tree, state, message, stuckNodeKey = null }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    stuckNodeKey?: string | null;
}): HandoffPlan => {
    if (classifyGlobalConversationIntent(message) === "human_request") return { kind: "stay" };
    const rejected = state?.status === "disqualified";
    const asksToBook = wantsToBook(message);
    const declinesHuman = !rejected && declinesPerson(message);
    const target = resolveReentry(tree, state, stuckNodeKey);
    const reason = state?.handoffReason;
    const folded = foldText(message);
    const isQuestion = looksLikeInformationRequest(message);
    // The question they would go back to reads its own options as usual, which also covers «varias opciones».
    const resumesAt = target?.nodeKey ? tree.questions.find((item) => item.nodeKey === target.nodeKey) : null;
    const answersIt = Boolean(resumesAt) && resumesAt?.answerKind !== "free_text" && !isOptionIndexAnswer(message)
        && matchQualifyingOptionKeys(resumesAt!, message).length > 0;
    const namesOption = !isQuestion && Boolean(target?.nodeKey) && (answersIt || namesOptionOnRoute(tree, target?.nodeKey ?? "", message));
    const wish = !isQuestion && (CHANGES_MIND.test(folded) || WANTS_SOMETHING.test(folded));
    const reopened = (state?.reopenCount ?? 0) < MAX_HANDOFF_REOPENS;
    // A wish that contradicts an answer already given: the route follows it from there.
    const change = wish && state && reopened ? clauseRouteChange(tree, state, message) : null;
    if (change?.decision.state) {
        const counted = (next: QualifyingRuntimeState): QualifyingRuntimeState => ({ ...next, reopenCount: (state?.reopenCount ?? 0) + 1,
            handoffFromData: undefined, handoffReason: undefined, handoffNodeKey: undefined });
        return { kind: "reopen", reason: "route_reopened", state: counted(change.decision.state), turn: change.turn,
            decision: { ...change.decision, state: counted(change.decision.state) } };
    }
    const namesRoute = !asksToBook && !declinesHuman && namesOption
        && (wish || rejected || reason === "configured_option" || reason === "no_match");
    if (!asksToBook && !declinesHuman && !namesRoute) {
        if (!namesOption || !state || (state.mentions ?? []).includes(message.trim())) return { kind: "stay" };
        return { kind: "stay", state: { ...state, mentions: rememberMention(state.mentions, message) } };
    }
    const planReason = asksToBook ? "booking_requested" : declinesHuman ? "declined_human" : "route_reopened";
    const resumeTurn: QualifyingTurn = { text: message, intent: "answer", selectedOptionKeys: [], bookingRequest: asksToBook };
    // With no filter questions there is nothing to reopen: the data step simply resumes.
    if (state && reopened && (!tree.config.enabled || !tree.questions.length)) {
        return { kind: "reopen", reason: planReason, state, turn: resumeTurn,
            decision: { action: "bypass", state: null, question: null, selectedOptionKeys: [] } };
    }
    // Asked for a person while giving their data: every question was answered, so none is repeated.
    if (state?.handoffFromData && reopened) {
        const resumed: QualifyingRuntimeState = { ...state, status: "qualified", reopenCount: (state.reopenCount ?? 0) + 1,
            handoffFromData: undefined, handoffReason: undefined, handoffNodeKey: undefined };
        return { kind: "reopen", reason: planReason, state: resumed, turn: resumeTurn,
            decision: { action: "qualified", state: resumed, question: null, selectedOptionKeys: [] } };
    }
    if (!target?.nodeKey || !reopened) {
        return asksToBook ? { kind: "unreachable" } : { kind: "stay" };
    }
    const question = tree.questions.find((item) => item.nodeKey === target.nodeKey);
    const hasOptions = Boolean(question && question.answerKind !== "free_text");
    const keys = question && hasOptions ? matchQualifyingOptionKeys(question, message) : [];
    if (keys.length) {
        const turn: QualifyingTurn = { text: message, intent: "answer", selectedOptionKeys: keys, source: "code" };
        return { kind: "reopen", reason: planReason, state: target, decision: advanceQualifyingTurn(tree, target, turn), turn };
    }
    // What they named while waiting for a person already answers it: it is not asked again.
    const mentioned = question && hasOptions
        ? (target.mentions ?? []).map((text) => ({ text, key: matchMentionedOptionKey(question, text) })).find((item) => item.key)
        : null;
    if (mentioned?.key) {
        const turn: QualifyingTurn = { text: mentioned.text, intent: "answer", selectedOptionKeys: [mentioned.key], source: "mention" };
        return { kind: "reopen", reason: planReason, state: target, decision: advanceQualifyingTurn(tree, target, turn), turn };
    }
    // Nothing answered yet: the question is asked again and what they said is kept for later.
    const turn: QualifyingTurn = { text: message, intent: "answer", selectedOptionKeys: [], bookingRequest: asksToBook };
    const noted = hasOptions ? advanceQualifyingTurn(tree, target, turn) : null;
    return { kind: "reopen", reason: planReason, state: noted?.noted && noted.state ? noted.state : target, decision: null, turn };
};

// «Mi cita de mañana», «ya agendé»: about the booking they have, not asking for another.
const ABOUT_EXISTING_BOOKING = /\b(?:ya|tengo|mi|su|la|esa)\s+(?:\w+\s+)?(?:agend\w*|cita|reunion|reserva)\b/;

/**
 * After a confirmed booking the regular assistant handles what follows (cancelling, moving it,
 * questions), but with no validation it could also book again with no questions and no data
 * (2026-11-05). Asking to book, or for another option of the route, opens a new request instead.
 */
export const planAfterBooking = ({ tree, state, message, bookingPassed = false }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    /** The appointment already took place: this visitor is back for a new case, not talking about that one. */
    bookingPassed?: boolean;
}): "stay" | "new_request" => {
    if (managesBooking(message)) return "stay";
    if (wantsAnotherBooking(message)) return "new_request";
    // «Sí» to «¿desea agendar?» or «mañana a las 10»: with the last one already behind them, that is a new booking and
    // it goes through the questions, instead of the regular assistant booking it with none (2026-12-21).
    if (bookingPassed && (acceptsBookingConsent(message) || asksForDayAndTime(message, "UTC", new Date()))) return "new_request";
    const folded = foldText(message).replace(/[^a-z0-9]+/g, " ");
    if (wantsToBook(message) && !ABOUT_EXISTING_BOOKING.test(folded)) return "new_request";
    if (looksLikeInformationRequest(message) || !(CHANGES_MIND.test(folded) || WANTS_SOMETHING.test(folded)) || !state) return "stay";
    return clauseRouteChange(tree, { ...state, routeChanges: 0 }, message) ? "new_request" : "stay";
};

export interface RouteChangePlan {
    label: string;
    decision: QualifyingDecision;
    turn: QualifyingTurn;
    /** The answer was inferred from something further down, not named (GO_STRAIGHT_TO_BRANCH_2026_12_10). */
    inferred?: boolean;
}

/**
 * The route the new request takes when, after booking, the visitor asks for another option of the
 * tree («busco un seguro vehicular» after booking the medical one). Applied to the new request, it
 * keeps the answers that still apply and goes straight to the new route's data, instead of asking the
 * first question again (PRODESEG, conversation 19, 2026-11-18). Once that booking has passed there is nothing to keep:
 * a new visit starts from the first question (owner's decision, 2026-12-21).
 */
export const afterBookingRouteChange = ({ tree, state, message, bookingPassed = false }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    bookingPassed?: boolean;
}): RouteChangePlan | null => {
    if (!state || bookingPassed || planAfterBooking({ tree, state, message }) !== "new_request") return null;
    const folded = foldText(message).replace(/[^a-z0-9]+/g, " ");
    if (looksLikeInformationRequest(message) || !(CHANGES_MIND.test(folded) || WANTS_SOMETHING.test(folded))) return null;
    return clauseRouteChange(tree, { ...state, status: "qualified", routeChanges: 0 }, message);
};

/** The first clause that names, in full, another option of a question already answered. */
const clauseRouteChange = (tree: QualifyingTree, state: QualifyingRuntimeState, message: string): RouteChangePlan | null => {
    for (const clause of message.split(CLAUSE_BREAK)) {
        const change = resolveRouteChange(tree, state, clause);
        if (!change) continue;
        const turn: QualifyingTurn = { text: clause.trim(), intent: "answer", selectedOptionKeys: [change.optionKey],
            source: change.inferred ? "inferred" : "code" };
        return { label: change.label, decision: advanceQualifyingTurn(tree, change.state, turn), turn,
            ...(change.inferred ? { inferred: true } : {}) };
    }
    return null;
};

/**
 * Whether this message changes an answer already given (conversation 8 of PRODESEG, 2026-11-05: the
 * visitor moved from vehicular to médico while giving their data and kept being asked for the plate).
 * It takes a clear wish plus the full name of another option: a bare label can be the value of a
 * pending field, and a question about another option is just a question.
 */
export const planRouteChange = ({ tree, state, message }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
}): RouteChangePlan | null => {
    if (!state || (state.status !== "active" && state.status !== "qualified")) return null;
    if (looksLikeInformationRequest(message) || looksLikeConfusion(message)
        || classifyGlobalConversationIntent(message) === "human_request") return null;
    const question = state.status === "active" ? tree.questions.find((item) => item.nodeKey === state.nodeKey) : null;
    const freeText = question?.answerKind === "free_text";
    const folded = foldText(message);
    if (!CHANGES_MIND.test(folded) && (freeText || !WANTS_SOMETHING.test(folded))) return null;
    const change = clauseRouteChange(tree, state, message);
    // The question on screen keeps an answer that fits it, unless the visitor names in full another answer they
    // already gave: «mejor quiero vender acciones» while buying changes to Vender even though «Acciones» is also an
    // option here (Metrovalores, GO_STRAIGHT_TO_BRANCH_2026_12_10). An inferred change never beats a direct answer.
    if (question && !freeText && matchQualifyingOptionKeys(question, message).length && (!change || change.inferred)) return null;
    return change;
};
