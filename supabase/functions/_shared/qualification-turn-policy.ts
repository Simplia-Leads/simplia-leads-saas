// Decides how a visitor's message is read against the qualifying tree (2026-11-04).
//
// Pure on purpose: qualification-runtime-api wraps it with the database and the real model, and
// tests/conversation/ runs the same code against the published tree of EVERY business with no model
// and no cost. Fixes that were validated against one business kept breaking another
// (N8N_WORKFLOW.md §78), so these rules must not depend on what a tree talks about.
import {
    MAX_HANDOFF_REOPENS, advanceQualifyingTurn, answersOptionExactly, isOptionIndexAnswer, matchQualifyingOptionKeys,
    namesLaterOption, namesOptionOnRoute, optionSaysWord, repeatsChosenOption, resolveReentry, resolveRouteChange,
    type QualifyingDecision, type QualifyingRuntimeState, type QualifyingTurn,
} from "./qualifying-runtime.ts";
import type { QualifyingAnswerKind, QualifyingTree } from "./qualifying-tree.ts";
import {
    acceptsAdvanceOffer, acceptsBookingConsent, classifyGlobalConversationIntent, declinesPerson, isBarePersonRequest,
    looksLikeConfusion, looksLikeInformationRequest, wantsToBook, wantsToDeclineField,
} from "./qualification-intent.ts";
import { classifyVisitorMessage } from "./visitor-message.ts";

export interface QualifierModelInput {
    question: string;
    answerKind: QualifyingAnswerKind;
    options: Array<{ key: string; label: string }>;
    answer: string;
}
/** Null means the model could not answer (no key, timeout, invalid JSON). */
export type AskQualifierModel = (input: QualifierModelInput) => Promise<Record<string, unknown> | null>;

const foldText = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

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
    if (kind === "data_ahead") return { text: message, intent: "answer", notAnAnswer: kind };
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
        options: question.options.map((option) => ({ key: option.optionKey, label: option.label })),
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
    /** The handoff stands: keep answering, booking stays blocked. */
    | { kind: "stay" }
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

/**
 * Whether this message undoes a handoff. Asking to book or saying a person was not wanted always
 * can; naming an option of the route can too (a visitor who says what they need is not waiting for
 * anyone), except when they asked for a person themselves. Requests handed off before this existed
 * have no recorded reason, so they keep only the two explicit triggers.
 */
export const planHandoffReentry = ({ tree, state, message, stuckNodeKey = null }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    stuckNodeKey?: string | null;
}): HandoffPlan => {
    if (classifyGlobalConversationIntent(message) === "human_request") return { kind: "stay" };
    const asksToBook = wantsToBook(message);
    const declinesHuman = declinesPerson(message);
    const target = resolveReentry(tree, state, stuckNodeKey);
    const reason = state?.handoffReason;
    const namesRoute = !asksToBook && !declinesHuman && Boolean(target?.nodeKey)
        && (reason === "configured_option" || reason === "no_match")
        && !looksLikeInformationRequest(message)
        && namesOptionOnRoute(tree, target?.nodeKey ?? "", message);
    if (!asksToBook && !declinesHuman && !namesRoute) return { kind: "stay" };
    const planReason = asksToBook ? "booking_requested" : declinesHuman ? "declined_human" : "route_reopened";
    const reopened = (state?.reopenCount ?? 0) < MAX_HANDOFF_REOPENS;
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
    // Nothing answered yet: the question is asked again and what they said is kept for later.
    const turn: QualifyingTurn = { text: message, intent: "answer", selectedOptionKeys: [], bookingRequest: asksToBook };
    const noted = hasOptions ? advanceQualifyingTurn(tree, target, turn) : null;
    return { kind: "reopen", reason: planReason, state: noted?.noted && noted.state ? noted.state : target, decision: null, turn };
};

// Wording that says the visitor changed their mind. In front of a free-text question only this
// counts, because its answer can name an option in passing ("quiero priorizar mi vida").
const CHANGES_MIND = /\b(?:mejor|prefiero|cambi\w+|en realidad|mas bien|en vez|en lugar|ya no)\b/;
const WANTS_SOMETHING = /\b(?:quiero|quisiera|busco|buscaba|necesito|me interesa)\b/;
// «ya no quiero el vehicular, mejor el médico»: the negated part names what they are leaving.
const CLAUSE_BREAK = /[,.;:!\n]+|\s+(?=(?:mejor|sino|pero|ahora)\b)/i;

export interface RouteChangePlan {
    label: string;
    decision: QualifyingDecision;
    turn: QualifyingTurn;
}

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
    if (question && !freeText && matchQualifyingOptionKeys(question, message).length) return null;
    const folded = foldText(message);
    if (!CHANGES_MIND.test(folded) && (freeText || !WANTS_SOMETHING.test(folded))) return null;
    for (const clause of message.split(CLAUSE_BREAK)) {
        const change = resolveRouteChange(tree, state, clause);
        if (!change) continue;
        const turn: QualifyingTurn = { text: clause.trim(), intent: "answer", selectedOptionKeys: [change.optionKey], source: "code" };
        return { label: change.label, decision: advanceQualifyingTurn(tree, change.state, turn), turn };
    }
    return null;
};
