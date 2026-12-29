// Preguntas del cliente sobre las sedes («¿dónde están?», «¿tienen agencia en Quito?», «¿qué horario tiene la
// sede Norte?»), respondidas sin modelo con las sedes de «Qué preguntar antes» (2026-12-21, solo citas).
//
// Puro a propósito: lo usan qualification-runtime-api y el simulador de tests/conversation/. Solo responde cuando
// el mensaje es claro. Un lugar que el negocio no puso en sus sedes («¿tienen en Otavalo?») devuelve null y lo
// contesta el asistente con las preguntas frecuentes: aquí no se inventan zonas ni distancias.
import {
    advanceQualifyingTurn, matchMentionedOptionKey, optionNames, optionTitle, positionAtQuestion,
    type QualifyingDecision, type QualifyingRuntimeState, type QualifyingTurn,
} from "./qualifying-runtime.ts";
import type { QualifyingOption, QualifyingQuestion, QualifyingTree } from "./qualifying-tree.ts";
import {
    formatLocationForCustomer, formatWeeklyHoursForCustomer, isCompleteQualifyingLocation, type QualifyingLocation,
} from "./qualifying-locations.ts";
import { acceptsBookingConsent, looksLikeInformationRequest, wantsToBook } from "./qualification-intent.ts";

const fold = (value: string): string => value.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const byOrder = (question: QualifyingQuestion): QualifyingOption[] =>
    [...question.options].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

/**
 * La pregunta tal como la recibe el cliente. Una respuesta que es sede lleva debajo sus datos completos, un dato por
 * línea; sin sede, el texto de siempre. Es la misma forma que `renderQualifyingQuestionForCustomer`.
 */
export const presentQuestion = (question: QualifyingQuestion) => ({
    nodeKey: question.nodeKey, text: question.question,
    options: question.options.map((option) => isCompleteQualifyingLocation(option.location)
        ? [...option.label.trim().split(/\r?\n/).map((line) => line.trim()), formatLocationForCustomer(option.location)].join("\n")
        : option.label),
    answerKind: question.answerKind,
});

interface BranchOption {
    question: QualifyingQuestion;
    option: QualifyingOption;
    location: QualifyingLocation;
}

const branchOptions = (tree: QualifyingTree): BranchOption[] => tree.questions.flatMap((question) =>
    byOrder(question).flatMap((option) => isCompleteQualifyingLocation(option.location)
        ? [{ question, option, location: option.location }] : []));

const uniqueByName = (branches: BranchOption[]): BranchOption[] =>
    branches.filter((item, index) => branches.findIndex((other) => fold(other.location.name) === fold(item.location.name)) === index);

const HOURS = /\b(?:horarios?|hora(?:s)? (?:atienden|abren|cierran)|(?:a|hasta|desde) que hora|que dias (?:atienden|abren|trabajan)|(?:abren|atienden|trabajan) (?:los|el|hoy|manana|en)|estan abiertos)\b/;
const WHERE = /\b(?:donde|direccion(?:es)?|ubicacion(?:es)?|ubicad\w*|sedes?|agencias?|sucursal(?:es)?|locales|tiendas?|oficinas?|como llego|como llegar|mapa|maps)\b/;
const HAS_IN = /\b(?:tienen|hay|estan|atienden|cuentan con)\b.*\ben\b/;
const OF_THIS_BRANCH = /\b(?:donde (?:queda|esta|es)|direccion|ubicacion|como llego|como llegar|mapa|maps|horario de atencion|(?:a|hasta|desde) que hora (?:abren|cierran|atienden))\b/;
const ASKS = /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|disculpe|disculpa|por favor|y|pero)\s+)*(?:donde|direccion|ubicacion|horarios?|sedes|agencias|sucursales|locales|a que|en que|hasta que|que dias)\b|\b(?:me (?:da|das|pasa|pasas|envia|envias|comparte|indica|dice|ayuda con)|quiero (?:saber|conocer)|quisiera (?:saber|conocer)|necesito (?:saber|la direccion|la ubicacion))\b/;
const FREE_HOURS = /\b(?:disponib\w*|libres?|turnos?|citas?|cupos?)\b/;
// Todo lo que se puede decir al preguntar por una sede. Lo que sobra es un lugar o un tema que las sedes no contestan.
const KNOWN_WORDS = new Set(`a al algun alguna alguno agencia agencias abren abre abiertos abierto atencion atiende atienden buenas buenos buen
    ciudad ciudades cierra cierran como con conocer cual cuales cuantas cuantos cuentan da das de del desde dia dias dice direccion direcciones
    disculpa disculpe domingo domingos donde el en encuentra encuentran encuentro entre envia envias es esa ese esta estan estas este exactamente
    fines fin favor feriados fisica fisicas fisico gracias google gustaria hasta hay hola hora horario horarios horas hoy indica ir jueves la las le
    llegar llego lo local locales los lugar lunes manana mapa maps martes me mi mis miercoles nos noches oficina oficinas ofrecen otra otras otro
    para pasa pasas pero por porfa podria puede pueden puedo que queda quedan quiero quisiera saber sabado sabados se sede sedes semana son su
    sucursal sucursales sus tardes tiene tienen tienda tiendas trabajan trabaja tu tus ubicacion ubicaciones ubicada ubicadas ubicado ubicados
    ubican un una unas unos ustedes viernes visitar visitarlos y necesito comparte ayuda atendido atendida virtual tambien ofrece centro comercial
    cc mall`.split(/\s+/).filter(Boolean));

const listNames = (branches: BranchOption[]): string => branches.map((item) => item.location.name.trim()).join(", ");

/** «En Quito», salvo que la respuesta esté escrita como una frase («Soy de Quito»). */
const placeOf = (title: string): string | null =>
    fold(title).split(" ").length <= 3 && !/^(?:soy|vivo|estoy|en|para|de|quiero)\b/.test(fold(title)) ? title : null;

export interface BranchQuestionReply {
    text: string;
    /** Estado a guardar: ubica al cliente en la pregunta de esas sedes. Null = no cambia nada. */
    state: QualifyingRuntimeState | null;
    /** Pregunta con la que se sigue. Null cuando el texto ya termina con la suya o falta un dato. */
    question: QualifyingQuestion | null;
}

/**
 * `awaiting`: `question` durante las preguntas (o al empezar), `field` mientras se piden datos y `booking` al elegir
 * la hora. En las dos últimas solo se informa: el recorrido ya terminó.
 */
export const planBranchQuestion = ({ tree, state, message, awaiting }: {
    tree: QualifyingTree;
    state: QualifyingRuntimeState | null;
    message: string;
    awaiting: "question" | "field" | "booking";
}): BranchQuestionReply | null => {
    const branches = tree.config.enabled ? branchOptions(tree) : [];
    if (!branches.length || wantsToBook(message)) return null;
    const folded = fold(message);
    const hours = HOURS.test(folded);
    const where = WHERE.test(folded);
    if (!hours && !where && !HAS_IN.test(folded)) return null;
    if (!looksLikeInformationRequest(message) && !ASKS.test(folded)) return null;
    // «¿Qué horarios tienen disponibles?» pregunta por la agenda, no por la atención de la sede.
    if (hours && !where && (FREE_HOURS.test(folded) || (awaiting === "booking" && !OF_THIS_BRANCH.test(folded)))) return null;

    const named = uniqueByName(branches.filter((item) => matchMentionedOptionKey(item.question, message) === item.option.optionKey));
    const groups = named.length ? [] : tree.questions.flatMap((question) => {
        const option = question.options.find((item) => item.optionKey === matchMentionedOptionKey(question, message));
        const reached = option?.outcome === "continue" && option.nextQuestionKey ? branchesFrom(tree, option.nextQuestionKey, branches) : [];
        return option && reached.length ? [{ option, reached }] : [];
    });
    if (named.length > 1 || groups.length > 1) return null;
    const spoken = new Set([...named.map((item) => item.option), ...groups.map((item) => item.option)]
        .flatMap((option) => optionNames(option, false)).flatMap((name) => fold(name).split(" ")));
    if (folded.split(" ").some((word) => word.length >= 3 && !KNOWN_WORDS.has(word)
        && ![...spoken].some((token) => token === word || (word.length >= 5 && token.length >= 5 && token.slice(0, 5) === word.slice(0, 5))))) return null;
    if (!named.length && !groups.length && !hours && !where) return null;

    const all = uniqueByName(branches);
    const chosen = state?.location;
    const one = named[0] ?? (!groups.length && chosen
        ? { location: chosen, option: { optionKey: chosen.optionKey }, question: { nodeKey: chosen.nodeKey } }
        : !groups.length && all.length === 1 ? all[0] : null);
    const pending = state?.status === "active" ? tree.questions.find((item) => item.nodeKey === state.nodeKey) ?? null : null;

    if (one) {
        const text = hours && !/\b(?:donde|direccion|ubicacion|como lleg\w*|maps?|mapa)\b/.test(folded)
            ? `Horario de atención de ${one.location.name.trim()}:\n${formatWeeklyHoursForCustomer(one.location.weeklyHours)}`
            : `Con gusto. Estos son los datos de la sede:\n\n${formatLocationForCustomer(one.location)}`;
        if (awaiting !== "question") return { text, state: null, question: null };
        // Ya la eligió: se informa y se sigue donde estaba.
        if (chosen && fold(chosen.name) === fold(one.location.name)) return { text, state, question: pending };
        const base = state ?? startOf(tree);
        if (!base) return null;
        return {
            text: `${text}\n\n¿Desea agendar su cita en esta sede?`,
            state: { ...base, locationOffer: { nodeKey: one.question.nodeKey, optionKey: one.option.optionKey } },
            question: null,
        };
    }

    const group = groups[0] ?? null;
    const reached = uniqueByName(group?.reached ?? all);
    const holders = [...new Set(reached.map((item) => item.question))];
    const place = group ? placeOf(optionTitle(group.option)) : null;
    const lead = place ? `En ${place} contamos con ${reached.length === 1 ? "esta sede" : "estas sedes"}` : "Con gusto. Estas son nuestras sedes";
    // Todas en una misma pregunta: se muestra esa pregunta, que ya trae cada sede con sus datos.
    const target = holders.length === 1 ? holders[0] : commonQuestion(tree, holders);
    const positioned = awaiting === "question" && target ? positionAtQuestion(tree, state, target.nodeKey) : null;
    if (positioned && target && holders.length === 1) return { text: `${lead}.`, state: positioned, question: target };
    const listed = holders.length === 1 && reached.length <= 3
        ? `${lead}:\n\n${reached.map((item) => formatLocationForCustomer(item.location)).join("\n\n")}`
        : `${hours && !group ? "El horario depende de la sede. Estas son nuestras sedes" : lead}:\n${holders.map((holder) => {
            const parent = parentTitles(tree, holder);
            const names = listNames(reached.filter((item) => item.question === holder));
            return parent.length === 1 && holders.length > 1 ? `${parent[0]}: ${names}` : names;
        }).join("\n")}`;
    if (awaiting !== "question") return { text: listed, state: null, question: null };
    if (positioned && target) return { text: listed, state: positioned, question: target };
    const stays = state ?? startOf(tree);
    return stays ? { text: listed, state: stays, question: tree.questions.find((item) => item.nodeKey === stays.nodeKey) ?? null } : null;
};

const startOf = (tree: QualifyingTree): QualifyingRuntimeState | null => {
    const root = tree.questions.find((question) => question.isRoot);
    return root ? positionAtQuestion(tree, null, root.nodeKey) : null;
};

const goesOn = (question: QualifyingQuestion): string[] => question.options
    .flatMap((option) => option.outcome === "continue" && option.nextQuestionKey ? [option.nextQuestionKey] : []);

/** Las sedes que se encuentran siguiendo el recorrido desde una pregunta (incluida). */
const branchesFrom = (tree: QualifyingTree, startKey: string, branches: BranchOption[]): BranchOption[] => {
    const seen = new Set([startKey]);
    for (const key of seen) {
        const question = tree.questions.find((item) => item.nodeKey === key);
        for (const next of question ? goesOn(question) : []) seen.add(next);
    }
    return branches.filter((item) => seen.has(item.question.nodeKey));
};

/** Las respuestas que llevan directo a esta pregunta: «Quito» para las sedes de Quito. */
const parentTitles = (tree: QualifyingTree, question: QualifyingQuestion): string[] => [...new Set(tree.questions
    .flatMap((item) => item.options.filter((option) => option.outcome === "continue" && option.nextQuestionKey === question.nodeKey))
    .map(optionTitle))];

/** La pregunta que separa esas sedes: la única cuyas respuestas llevan a todas ellas («¿De qué ciudad nos escribe?»). */
const commonQuestion = (tree: QualifyingTree, holders: QualifyingQuestion[]): QualifyingQuestion | null => {
    const parents = tree.questions.filter((question) => holders.every((holder) => holder === question || goesOn(question).includes(holder.nodeKey)));
    return parents.length === 1 ? parents[0] : null;
};

/** El cliente quiere su cita en una sede que nombra, también cuando lo escribe como pregunta («¿puedo agendar en la Norte?»). */
export const booksNamedBranch = (tree: QualifyingTree, message: string): boolean => wantsToBook(message)
    && branchOptions(tree).some((item) => matchMentionedOptionKey(item.question, message) === item.option.optionKey);

/**
 * La respuesta a «¿Desea agendar su cita en esta sede?». Un «sí» entra por el mismo camino que si el cliente la
 * hubiera nombrado, así que se salta las preguntas de arriba igual que entonces. Un «no» suelto rechaza esa sede, no la
 * cita: se vuelve a la pregunta que tenía. Cualquier otra cosa se lee como siempre (null).
 */
export const planBranchOffer = (tree: QualifyingTree, state: QualifyingRuntimeState | null, message: string):
    { kind: "accept"; turn: QualifyingTurn; decision: QualifyingDecision }
    | { kind: "decline"; state: QualifyingRuntimeState; question: QualifyingQuestion | null } | null => {
    const offer = state?.locationOffer;
    const question = offer ? tree.questions.find((item) => item.nodeKey === offer.nodeKey) : null;
    const option = question?.options.find((item) => item.optionKey === offer?.optionKey);
    if (!state || !question || !option) return null;
    const base = withoutBranchOffer(state);
    if (/^(?:no|nop|no gracias|mejor no|en esa no|esa no)$/.test(fold(message))) {
        return { kind: "decline", state: base, question: tree.questions.find((item) => item.nodeKey === base.nodeKey) ?? null };
    }
    const namesOne = tree.questions.some((item) => matchMentionedOptionKey(item, message) !== null);
    if (namesOne || !(acceptsBookingConsent(message) || wantsToBook(message))) return null;
    const placed = positionAtQuestion(tree, base, question.nodeKey);
    const turn: QualifyingTurn = placed
        ? { text: optionTitle(option), intent: "answer", selectedOptionKeys: [option.optionKey], source: "code" }
        // Varios caminos llevan a ella: se pregunta por dónde y la sede queda guardada.
        : { text: option.location?.name ?? optionTitle(option), intent: "answer" };
    return { kind: "accept", turn, decision: advanceQualifyingTurn(tree, placed ?? base, turn) };
};

export const withoutBranchOffer = <T extends QualifyingRuntimeState | null>(state: T): T => {
    if (!state?.locationOffer) return state;
    const copy: QualifyingRuntimeState = { ...state };
    delete copy.locationOffer;
    return copy as T;
};
