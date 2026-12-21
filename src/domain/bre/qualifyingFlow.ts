/**
 * Preguntas filtro + datos del lead como UN solo flujo editable.
 *
 * El onboarding arma la conversación pregunta por pregunta y, en cada salida
 * que llega a agenda, decide qué datos se piden. Aquí vive la lógica pura de
 * ese editor: qué salidas existen, qué datos efectivos pide cada una, cómo se
 * crea una pregunta desde una respuesta y cómo se deshace sin dejar huérfanos.
 *
 * Solo frontend: el backend no lo necesita, porque persiste el árbol y los
 * datos por separado y valida las referencias con `pruneLeadFieldExitRefs`
 * (espejado en `_shared/lead-field-conditions.ts`). No lo repliques a Deno.
 */
import {
    hasLeadFieldCondition,
    leadFieldConditionMatches,
    leadFieldExitRefId,
    leadFieldGeneralScope,
    leadFieldStorageKey,
    listQualifyingExitRefs,
    normalizeLeadConditionValue,
    normalizeLeadFieldExitRefs,
    pruneLeadFieldExitRefs,
    type LeadFieldCondition,
    type LeadFieldExitRef,
    type QualifyingPathStep,
} from "./leadFieldConditions";
import {
    QUALIFYING_MAX_NODES,
    normalizeHandoffFieldKeys,
    orderQualifyingQuestions,
    type QualifyingOption,
    type QualifyingQuestion,
    type QualifyingTree,
} from "./qualifyingTree";

/** Lo mínimo que el flujo necesita de un dato del lead (estructural: no importa features). */
export interface FlowLeadField extends LeadFieldCondition {
    fieldKey: string;
    customKey?: string | null;
    label: string;
    enabled: boolean;
    required: boolean;
    captureTiming?: "conversation_start" | "when_scheduling";
    blocksEarlyFlow?: boolean;
    valueType?: string;
}

export type FlowDestination =
    | { kind: "qualify" }
    | { kind: "handoff" }
    | { kind: "disqualify" }
    | { kind: "end_branch" }
    | { kind: "question"; questionKey: string };

export interface QualifyingExit {
    id: string;
    ref: LeadFieldExitRef;
    questionKey: string;
    questionText: string;
    /** Texto de la respuesta que lleva a esta salida («Seguro Vehicular», «Respuesta libre», «Sin respuesta»). */
    label: string;
    destination: FlowDestination;
}

export interface FlowPath {
    steps: QualifyingPathStep[];
    captures: Record<string, string>;
}

export interface ExitLeadFields<F extends FlowLeadField> {
    /** Se piden en toda ruta que llega a agenda. */
    general: F[];
    /** Se piden en esta salida por cualquier camino que llegue a ella. */
    route: F[];
    /** Se piden en esta salida solo por algunos caminos (dependen de una respuesta anterior). */
    varies: F[];
}

const MAX_PATHS = 200;

export const leadFieldIdentity = (field: Pick<FlowLeadField, "fieldKey" | "customKey">): string =>
    field.fieldKey === "custom" ? `custom:${field.customKey ?? ""}` : field.fieldKey;

const findQuestion = (tree: QualifyingTree, key: string | null | undefined) =>
    tree.questions.find((question) => question.nodeKey === key) ?? null;

const orderedOptions = (question: QualifyingQuestion): QualifyingOption[] =>
    [...question.options].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

const destinationOf = (outcome: string | null | undefined, next: string | null | undefined): FlowDestination => {
    if (outcome === "continue" && next) return { kind: "question", questionKey: next };
    if (outcome === "qualify") return { kind: "qualify" };
    if (outcome === "disqualify") return { kind: "disqualify" };
    if (outcome === "end_branch") return { kind: "end_branch" };
    return { kind: "handoff" };
};

export const exitDestination = (tree: QualifyingTree, ref: LeadFieldExitRef): FlowDestination | null => {
    const question = findQuestion(tree, ref.questionKey);
    if (!question) return null;
    if (ref.exit === "fallback") return destinationOf(question.fallbackOutcome, question.fallbackQuestionKey);
    if (ref.exit === "completion") {
        return question.nextQuestionKey
            ? { kind: "question", questionKey: question.nextQuestionKey }
            : destinationOf(question.completionOutcome, null);
    }
    const option = question.options.find((item) => item.optionKey === ref.optionKey);
    return option ? destinationOf(option.outcome, option.nextQuestionKey) : null;
};

const exitLabel = (question: QualifyingQuestion, ref: LeadFieldExitRef): string => {
    if (ref.exit === "fallback") return "Sin respuesta clara";
    if (ref.exit === "completion") return "Respuesta libre";
    // Una respuesta puede llevar varias líneas: la primera es su nombre.
    return question.options.find((option) => option.optionKey === ref.optionKey)?.label.trim().split(/\r?\n/)[0].trim() || "Opción sin texto";
};

/** Todas las salidas del árbol, en orden P1..Pn y luego por opción. */
export const listQualifyingExits = (tree: QualifyingTree): QualifyingExit[] =>
    listQualifyingExitRefs(tree).flatMap((ref) => {
        const question = findQuestion(tree, ref.questionKey);
        const destination = exitDestination(tree, ref);
        if (!question || !destination) return [];
        return [{
            id: leadFieldExitRefId(ref),
            ref,
            questionKey: question.nodeKey,
            questionText: question.question,
            label: exitLabel(question, ref),
            destination,
        }];
    });

export const isAgendaExit = (exit: Pick<QualifyingExit, "destination">): boolean =>
    exit.destination.kind === "qualify";

export const agendaExitsOfQuestion = (tree: QualifyingTree, questionKey: string): QualifyingExit[] =>
    listQualifyingExits(tree).filter((exit) => exit.questionKey === questionKey && isAgendaExit(exit));

/**
 * «Pedir datos antes de pasar al equipo» (2026-11-18): una salida que deriva y antes pide datos. Desde el
 * 2026-11-19 la tiene cualquier salida que pasa al equipo: una opción, «Si no responde ninguna opción clara» y
 * «Después de su respuesta» de una pregunta de texto libre.
 */
export const collectsDataBeforeHandoff = (tree: QualifyingTree, ref: LeadFieldExitRef): boolean => {
    const question = findQuestion(tree, ref.questionKey);
    if (!question) return false;
    if (ref.exit === "fallback") {
        return !question.isRequired && question.fallbackOutcome === "handoff" && question.fallbackCollectDataBeforeHandoff === true;
    }
    if (ref.exit === "completion") {
        return question.answerKind === "free_text" && !question.nextQuestionKey && question.completionOutcome === "handoff"
            && question.completionCollectDataBeforeHandoff === true;
    }
    const option = question.options.find((item) => item.optionKey === ref.optionKey);
    return option?.outcome === "handoff" && option.collectDataBeforeHandoff === true;
};

/** Salidas de una pregunta donde se piden datos: las que llevan a la agenda y las que pasan al equipo pidiéndolos antes. */
export const dataExitsOfQuestion = (tree: QualifyingTree, questionKey: string): QualifyingExit[] =>
    listQualifyingExits(tree).filter((exit) => exit.questionKey === questionKey
        && (isAgendaExit(exit) || collectsDataBeforeHandoff(tree, exit.ref)));

/** Dónde se usan los datos generales: al agendar o antes de pasar al equipo. */
export type GeneralLeadFieldsStage = "booking" | "handoff";

/** ¿Alguna salida pide datos antes de pasar al equipo? Espejo de `treeCollectsDataBeforeHandoff` en onboarding-bre-api. */
export const treeCollectsDataBeforeHandoff = (tree: QualifyingTree | null | undefined): boolean =>
    Boolean(tree?.config.enabled) && (tree?.questions ?? []).some((question) => question.fallbackCollectDataBeforeHandoff === true
        || question.completionCollectDataBeforeHandoff === true
        || question.options.some((option) => option.outcome === "handoff" && option.collectDataBeforeHandoff === true));

const generalFor = (field: FlowLeadField, stage: GeneralLeadFieldsStage): boolean => {
    const scope = leadFieldGeneralScope(field);
    return scope === "all" || scope === stage;
};

/** Datos generales de una etapa: `handoff` es la selección de las salidas sin lista propia (antes del 2026-11-19). */
export const generalLeadFields = <F extends FlowLeadField>(fields: F[], stage: GeneralLeadFieldsStage = "booking"): F[] =>
    fields.filter((field) => field.enabled && !hasLeadFieldCondition(field) && generalFor(field, stage));

const asGeneral = <F extends FlowLeadField>(field: F, generalScope: "all" | GeneralLeadFieldsStage): F => ({
    ...field,
    enabled: true,
    generalScope,
    conditionCaptureVariable: null,
    conditionValues: [],
    conditionExitRefs: [],
});

const switchedOff = <F extends FlowLeadField>(field: F): F => ({
    ...field, enabled: false, required: false, generalScope: "all", captureTiming: "when_scheduling", blocksEarlyFlow: false,
});

/** La lista propia de una salida que pasa al equipo; `null` si no la tiene (salida guardada antes del 2026-11-19). */
export const handoffFieldKeysOfExit = (tree: QualifyingTree, ref: LeadFieldExitRef): string[] | null => {
    const question = findQuestion(tree, ref.questionKey);
    if (!question) return null;
    if (ref.exit === "fallback") return normalizeHandoffFieldKeys(question.fallbackHandoffFieldKeys);
    if (ref.exit === "completion") return normalizeHandoffFieldKeys(question.completionHandoffFieldKeys);
    return normalizeHandoffFieldKeys(question.options.find((item) => item.optionKey === ref.optionKey)?.handoffFieldKeys);
};

/**
 * Qué pide una salida antes de pasar al equipo, en el orden de los datos. Con lista propia, esa lista (un dato
 * apagado o un archivo no se pide); sin ella, lo de antes: los generales para el equipo y los extras de la salida.
 */
export const teamFieldsForExit = <F extends FlowLeadField>(tree: QualifyingTree, fields: F[], ref: LeadFieldExitRef): F[] => {
    const keys = handoffFieldKeysOfExit(tree, ref);
    if (keys) return fields.filter((field) => field.enabled && field.valueType !== "file" && keys.includes(leadFieldStorageKey(field)));
    const legacy = leadFieldsForExit(tree, fields, ref);
    return [...legacy.general, ...legacy.route, ...legacy.varies];
};

const writeExitKeys = (tree: QualifyingTree, ref: LeadFieldExitRef, collect: boolean, keys: string[] | null): QualifyingTree => ({
    ...tree,
    questions: tree.questions.map((question) => {
        if (question.nodeKey !== ref.questionKey) return question;
        if (ref.exit === "fallback") return { ...question, fallbackCollectDataBeforeHandoff: collect, fallbackHandoffFieldKeys: collect ? keys : null };
        if (ref.exit === "completion") return { ...question, completionCollectDataBeforeHandoff: collect, completionHandoffFieldKeys: collect ? keys : null };
        return {
            ...question,
            options: question.options.map((option) => option.optionKey !== ref.optionKey ? option
                : { ...option, collectDataBeforeHandoff: collect, handoffFieldKeys: collect ? keys : null }),
        };
    }),
});

/**
 * Marca o desmarca «Pedir datos antes de pasar al equipo» en una salida. Al marcarla arranca con los datos
 * generales de la agenda; después cada salida quita o suma los suyos.
 */
export const setExitCollectsData = <F extends FlowLeadField>(tree: QualifyingTree, fields: F[], ref: LeadFieldExitRef, on: boolean): QualifyingTree =>
    writeExitKeys(tree, ref, on, on
        ? generalLeadFields(fields, "booking").filter((field) => field.valueType !== "file").map(leadFieldStorageKey)
        : null);

/** Claves que alguna salida que pasa al equipo pide hoy (con lista propia o con la regla de antes). */
export const teamFieldKeysInUse = <F extends FlowLeadField>(tree: QualifyingTree | null | undefined, fields: F[]): Set<string> => {
    const keys = new Set<string>();
    if (!tree?.config.enabled) return keys;
    for (const exit of listQualifyingExits(tree)) {
        if (!collectsDataBeforeHandoff(tree, exit.ref)) continue;
        for (const field of teamFieldsForExit(tree, fields, exit.ref)) keys.add(leadFieldStorageKey(field));
    }
    return keys;
};

/**
 * Pide (o deja de pedir) un dato en una salida que pasa al equipo. Una salida sin lista propia la estrena con lo
 * que pedía. Un dato apagado se enciende solo para el equipo (no se pide al agendar); uno que solo era del equipo
 * y ya no lo pide nadie se apaga, y su definición se conserva.
 */
export const setHandoffExitField = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    ref: LeadFieldExitRef,
    identity: string,
    on: boolean,
): { tree: QualifyingTree; fields: F[] } => {
    const target = fields.find((field) => leadFieldIdentity(field) === identity);
    if (!target) return { tree, fields };
    const key = leadFieldStorageKey(target);
    const current = teamFieldsForExit(tree, fields, ref).map(leadFieldStorageKey);
    const keys = on ? [...current.filter((item) => item !== key), key] : current.filter((item) => item !== key);
    const nextTree = writeExitKeys(tree, ref, true, keys);
    let nextFields = fields;
    if (on && !target.enabled) {
        nextFields = fields.map((field) => field === target
            ? asGeneral({ ...field, required: false, captureTiming: "when_scheduling", blocksEarlyFlow: false }, "handoff")
            : field);
    }
    if (!on && target.enabled && !hasLeadFieldCondition(target) && leadFieldGeneralScope(target) === "handoff"
        && !teamFieldKeysInUse(nextTree, fields).has(key)) {
        nextFields = fields.map((field) => field === target ? switchedOff(field) : field);
    }
    return { tree: nextTree, fields: nextFields };
};

/**
 * Enciende o apaga un dato en la agenda. Apagar uno que también pide alguna salida que pasa al equipo lo deja
 * solo del equipo (no se pide al agendar); encender uno así lo devuelve a la agenda.
 */
export const setBookingGeneral = <F extends FlowLeadField>(fields: F[], identity: string, on: boolean, usedByTeam: boolean): F[] =>
    fields.map((field) => {
        if (leadFieldIdentity(field) !== identity) return field;
        if (field.enabled && hasLeadFieldCondition(field)) return field;
        const scope = leadFieldGeneralScope(field);
        if (on) {
            if (!field.enabled) return asGeneral(field, "all");
            return scope === "handoff" ? { ...field, generalScope: "all" } : field;
        }
        if (!field.enabled) return field;
        if (usedByTeam && field.captureTiming !== "conversation_start") return { ...field, generalScope: "handoff" };
        return switchedOff(field);
    });

/**
 * Caminos desde P1 hasta (e incluyendo) una salida. Simula lo que el runtime
 * registra: un paso por pregunta respondida y las capturas acumuladas, para
 * evaluar con la MISMA función que usa el motor (`leadFieldConditionMatches`).
 */
export const pathsToExit = (tree: QualifyingTree, target: LeadFieldExitRef): FlowPath[] => {
    const paths: FlowPath[] = [];
    if (!tree.config.enabled) return paths;
    const root = tree.questions.find((question) => question.isRoot);
    if (!root) return paths;
    const targetId = leadFieldExitRefId(target);
    const walk = (key: string, steps: QualifyingPathStep[], captures: Record<string, string>, visited: Set<string>) => {
        if (paths.length >= MAX_PATHS || visited.has(key) || visited.size >= QUALIFYING_MAX_NODES) return;
        const question = findQuestion(tree, key);
        if (!question) return;
        const seen = new Set([...visited, key]);
        const follow = (ref: LeadFieldExitRef, step: QualifyingPathStep, nextCaptures: Record<string, string>) => {
            const nextSteps = [...steps, step];
            if (leadFieldExitRefId(ref) === targetId) {
                paths.push({ steps: nextSteps, captures: nextCaptures });
                return;
            }
            const destination = exitDestination(tree, ref);
            if (destination?.kind === "question") walk(destination.questionKey, nextSteps, nextCaptures, seen);
        };
        if (question.answerKind === "free_text") {
            follow({ questionKey: key, exit: "completion", optionKey: null },
                { nodeKey: key, exit: "completion", optionKeys: [] }, captures);
        } else {
            for (const option of orderedOptions(question)) {
                const nextCaptures = { ...captures };
                if (option.captureVariable && option.captureValue?.trim()) {
                    const prior = nextCaptures[option.captureVariable];
                    const values = new Set(prior ? prior.split(", ").filter(Boolean) : []);
                    values.add(option.captureValue.trim());
                    nextCaptures[option.captureVariable] = [...values].join(", ");
                }
                follow({ questionKey: key, exit: "option", optionKey: option.optionKey },
                    { nodeKey: key, exit: "option", optionKeys: [option.optionKey] }, nextCaptures);
            }
        }
        if (!question.isRequired) {
            follow({ questionKey: key, exit: "fallback", optionKey: null },
                { nodeKey: key, exit: "fallback", optionKeys: [] }, captures);
        }
    };
    walk(root.nodeKey, [], {}, new Set());
    return paths;
};

/** Qué datos pedirá el asistente cuando un lead sale por `exit` (vista del editor y de la simulación). */
export const leadFieldsForExit = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    exit: LeadFieldExitRef,
): ExitLeadFields<F> => {
    const general = generalLeadFields(fields, collectsDataBeforeHandoff(tree, exit) ? "handoff" : "booking");
    const paths = pathsToExit(tree, exit);
    const route: F[] = [];
    const varies: F[] = [];
    for (const field of fields) {
        if (!field.enabled || !hasLeadFieldCondition(field)) continue;
        const matches = paths.map((path) => leadFieldConditionMatches(field, path.captures, path.steps));
        if (matches.length && matches.every(Boolean)) route.push(field);
        else if (matches.some(Boolean)) varies.push(field);
    }
    return { general, route, varies };
};

/**
 * Traduce una condición antigua («si producto_interes = Seguro Vehicular») a
 * las salidas que escriben ese valor. Devuelve null si ninguna opción lo
 * escribe ya: convertir una condición rota la volvería incondicional.
 */
export const legacyConditionExitRefs = (
    tree: QualifyingTree,
    field: LeadFieldCondition,
): LeadFieldExitRef[] | null => {
    const variable = field.conditionCaptureVariable;
    const expected = new Set((field.conditionValues || []).map(normalizeLeadConditionValue).filter(Boolean));
    if (!variable || !expected.size) return null;
    const refs: LeadFieldExitRef[] = [];
    for (const question of orderQualifyingQuestions(tree.questions)) {
        for (const option of question.options) {
            if (option.captureVariable === variable
                && expected.has(normalizeLeadConditionValue(option.captureValue))) {
                refs.push({ questionKey: question.nodeKey, exit: "option", optionKey: option.optionKey });
            }
        }
    }
    return refs.length ? refs : null;
};

/** Salidas a las que hoy está ligado un dato, sea con la regla nueva o la antigua. */
export const exitRefsOfField = (tree: QualifyingTree, field: LeadFieldCondition): LeadFieldExitRef[] => {
    const refs = normalizeLeadFieldExitRefs(field.conditionExitRefs);
    if (refs.length) return refs;
    return legacyConditionExitRefs(tree, field) ?? [];
};

const withRefs = <F extends FlowLeadField>(field: F, refs: LeadFieldExitRef[]): F => ({
    ...field,
    conditionCaptureVariable: null,
    conditionValues: [],
    conditionExitRefs: refs,
    generalScope: "all",
    enabled: refs.length > 0,
    required: refs.length > 0 ? field.required : false,
    captureTiming: "when_scheduling",
    blocksEarlyFlow: false,
});

/**
 * Pide (o deja de pedir) un dato en una salida. Un dato general no se toca: ya
 * se pide en todas. Un dato condicionado con la regla antigua se convierte a
 * salidas antes de editarlo, así su comportamiento previo se conserva.
 * Al quitarlo de su última salida se desactiva, pero su definición (etiqueta,
 * tipo, clave) se conserva para reutilizarlo.
 */
export const setLeadFieldOnExit = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    identity: string,
    exit: LeadFieldExitRef,
    on: boolean,
): F[] => fields.map((field) => {
    if (leadFieldIdentity(field) !== identity) return field;
    if (field.enabled && !hasLeadFieldCondition(field)) return field;
    const current = field.enabled ? exitRefsOfField(tree, field) : [];
    const targetId = leadFieldExitRefId(exit);
    const without = current.filter((ref) => leadFieldExitRefId(ref) !== targetId);
    return withRefs(field, on ? [...without, exit] : without);
});

/** «Copiar los datos extra de «X»»: copia los datos de ruta de una salida a otra. */
export const copyExitLeadFields = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    from: LeadFieldExitRef,
    to: LeadFieldExitRef,
): F[] => {
    const source = leadFieldsForExit(tree, fields, from).route.map(leadFieldIdentity);
    const target = new Set(leadFieldsForExit(tree, fields, to).route.map(leadFieldIdentity));
    let next = fields;
    for (const field of fields) {
        if (!field.enabled || !hasLeadFieldCondition(field)) continue;
        const identity = leadFieldIdentity(field);
        const wanted = source.includes(identity);
        if (wanted !== target.has(identity)) next = setLeadFieldOnExit(tree, next, identity, to, wanted);
    }
    return next;
};

/**
 * Tras editar el árbol: quita referencias a salidas que ya no existen. Un dato
 * que se queda sin ninguna se desactiva (no pasa a pedirse a todos).
 */
export const pruneFlowLeadFields = <F extends FlowLeadField>(tree: QualifyingTree, fields: F[]): F[] =>
    fields.map((field) => {
        const refs = normalizeLeadFieldExitRefs(field.conditionExitRefs);
        if (!refs.length) return field;
        const kept = pruneLeadFieldExitRefs(refs, tree);
        if (kept.length === refs.length) return field;
        return withRefs(field, kept);
    });

// ---------------------------------------------------------------------------
// Grafo: destinos válidos, crear una pregunta desde una respuesta y deshacerla.
// ---------------------------------------------------------------------------

const successorKeys = (question: QualifyingQuestion): string[] => {
    const keys = question.answerKind === "free_text"
        ? [question.nextQuestionKey]
        : question.options.filter((option) => option.outcome === "continue").map((option) => option.nextQuestionKey);
    return [...keys, question.fallbackQuestionKey].filter((key): key is string => Boolean(key));
};

const canReach = (tree: QualifyingTree, from: string, to: string): boolean => {
    const stack = [from];
    const seen = new Set<string>();
    while (stack.length) {
        const key = stack.pop() as string;
        if (key === to) return true;
        if (seen.has(key)) continue;
        seen.add(key);
        const question = findQuestion(tree, key);
        if (question) stack.push(...successorKeys(question));
    }
    return false;
};

/** `false` si apuntar `fromKey → toKey` sería un bucle (incluye a sí misma). */
export const canLinkQuestion = (tree: QualifyingTree, fromKey: string, toKey: string): boolean =>
    fromKey !== toKey && !canReach(tree, toKey, fromKey);

/** Qué salidas apuntan hoy a una pregunta (para avisar antes de borrarla). */
export const exitsPointingTo = (tree: QualifyingTree, questionKey: string): QualifyingExit[] =>
    listQualifyingExits(tree).filter((exit) =>
        exit.destination.kind === "question" && exit.destination.questionKey === questionKey);

const uniqueKey = (base: string, taken: Set<string>): string => {
    let candidate = base;
    let suffix = 2;
    while (taken.has(candidate)) {
        candidate = `${base}_${suffix}`.slice(0, 40);
        suffix += 1;
    }
    return candidate;
};

const nextDisplayOrder = (tree: QualifyingTree): number =>
    tree.questions.reduce((max, question, index) => Math.max(max, question.displayOrder ?? index), -1) + 1;

/** Pregunta nueva con los mismos valores por defecto que el editor histórico. */
export const newQualifyingQuestion = (tree: QualifyingTree): QualifyingQuestion => {
    const taken = new Set(tree.questions.map((question) => question.nodeKey));
    return {
        nodeKey: uniqueKey(`pregunta_${tree.questions.length + 1}`, taken),
        question: "",
        isRoot: tree.questions.length === 0,
        isRequired: false,
        fallbackOutcome: "handoff",
        answerKind: "single_choice",
        displayOrder: nextDisplayOrder(tree),
        options: [
            { optionKey: "opcion_1", label: "", outcome: "handoff", displayOrder: 0 },
            { optionKey: "opcion_2", label: "", outcome: "handoff", displayOrder: 1 },
        ],
    };
};

/** Fotografía exacta del destino de una salida, para restaurarlo al cancelar. */
export interface ExitDestinationSnapshot {
    ref: LeadFieldExitRef;
    outcome: string | null | undefined;
    nextQuestionKey: string | null | undefined;
}

const snapshotExit = (tree: QualifyingTree, ref: LeadFieldExitRef): ExitDestinationSnapshot => {
    const question = findQuestion(tree, ref.questionKey);
    if (!question) return { ref, outcome: null, nextQuestionKey: null };
    if (ref.exit === "fallback") return { ref, outcome: question.fallbackOutcome, nextQuestionKey: question.fallbackQuestionKey };
    if (ref.exit === "completion") return { ref, outcome: question.completionOutcome, nextQuestionKey: question.nextQuestionKey };
    const option = question.options.find((item) => item.optionKey === ref.optionKey);
    return { ref, outcome: option?.outcome, nextQuestionKey: option?.nextQuestionKey };
};

const patchExit = (
    tree: QualifyingTree,
    ref: LeadFieldExitRef,
    outcome: string | null | undefined,
    nextQuestionKey: string | null | undefined,
): QualifyingTree => ({
    ...tree,
    questions: tree.questions.map((question) => {
        if (question.nodeKey !== ref.questionKey) return question;
        if (ref.exit === "fallback") {
            return {
                ...question,
                fallbackOutcome: (outcome ?? null) as QualifyingQuestion["fallbackOutcome"],
                fallbackQuestionKey: nextQuestionKey ?? null,
                // El producto relacionado solo existe mientras la salida pasa al equipo.
                fallbackRelatedProductName: outcome === "handoff" ? question.fallbackRelatedProductName : null,
            };
        }
        if (ref.exit === "completion") {
            return nextQuestionKey
                ? { ...question, nextQuestionKey, completionOutcome: null, completionRelatedProductName: null }
                : {
                    ...question,
                    nextQuestionKey: null,
                    completionOutcome: (outcome ?? "handoff") as QualifyingQuestion["completionOutcome"],
                    completionRelatedProductName: (outcome ?? "handoff") === "handoff" ? question.completionRelatedProductName : null,
                };
        }
        return {
            ...question,
            options: question.options.map((option) => option.optionKey === ref.optionKey
                ? {
                    ...option, outcome: (outcome ?? "handoff") as QualifyingOption["outcome"], nextQuestionKey: nextQuestionKey ?? null,
                    // Pedir datos antes de derivar solo existe mientras la opción pasa al equipo.
                    collectDataBeforeHandoff: (outcome ?? "handoff") === "handoff" ? option.collectDataBeforeHandoff : false,
                    relatedProductName: (outcome ?? "handoff") === "handoff" ? option.relatedProductName : null,
                }
                : option),
        };
    }),
});

/** Cambia el destino de una salida desde el selector del editor. */
export const setExitDestination = (
    tree: QualifyingTree,
    ref: LeadFieldExitRef,
    destination: FlowDestination,
): QualifyingTree => {
    if (destination.kind === "question") return patchExit(tree, ref, "continue", destination.questionKey);
    return patchExit(tree, ref, destination.kind, null);
};

export interface LinkedQuestionResult {
    tree: QualifyingTree;
    questionKey: string;
    previous: ExitDestinationSnapshot;
}

/** «Crear nueva pregunta» desde una salida: la crea y deja la salida apuntándole. */
export const createLinkedQuestion = (tree: QualifyingTree, origin: LeadFieldExitRef): LinkedQuestionResult => {
    const previous = snapshotExit(tree, origin);
    const question = { ...newQualifyingQuestion(tree), isRoot: false };
    const withQuestion = { ...tree, questions: [...tree.questions, question] };
    return { tree: setExitDestination(withQuestion, origin, { kind: "question", questionKey: question.nodeKey }), questionKey: question.nodeKey, previous };
};

/**
 * Borra preguntas y re-apunta lo que las referenciaba. Un destino borrado
 * deriva a una persona para revisión: nunca califica por accidente.
 */
const removeQuestions = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    keys: Set<string>,
    replacement: FlowDestination,
): { tree: QualifyingTree; fields: F[] } => {
    let next: QualifyingTree = { ...tree, questions: tree.questions.filter((question) => !keys.has(question.nodeKey)) };
    for (const exit of listQualifyingExits(tree)) {
        if (keys.has(exit.questionKey)) continue;
        if (exit.destination.kind === "question" && keys.has(exit.destination.questionKey)) {
            next = setExitDestination(next, exit.ref, replacement);
        }
    }
    if (next.questions.length && !next.questions.some((question) => question.isRoot)) {
        const [first, ...rest] = orderQualifyingQuestions(next.questions);
        next = { ...next, questions: [{ ...first, isRoot: true }, ...rest] };
    }
    return { tree: next, fields: pruneFlowLeadFields(next, fields) };
};

export const removeQuestionWithReplacement = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    questionKey: string,
    replacement: FlowDestination = { kind: "handoff" },
): { tree: QualifyingTree; fields: F[] } => {
    const safe = replacement.kind === "question" && replacement.questionKey === questionKey
        ? { kind: "handoff" as const }
        : replacement;
    return removeQuestions(tree, fields, new Set([questionKey]), safe);
};

/** Un nivel de la pila de edición: qué pregunta se edita y, si nació de una respuesta, cuál. */
export interface QuestionEditFrame {
    questionKey: string;
    slide: number;
    origin?: LeadFieldExitRef | null;
    /** Solo cuando la pregunta se creó desde `origin` en esta misma edición. */
    previous?: ExitDestinationSnapshot | null;
    /** Preguntas creadas mientras este nivel estaba abierto (se deshacen juntas al cancelar). */
    createdKeys: string[];
}

/**
 * «Cancelar» una pregunta recién creada desde una respuesta: la borra junto con
 * lo que se creó dentro de ella y que nadie más usa, y devuelve la respuesta de
 * origen a su destino anterior. Si la pregunta ya existía, no borra nada.
 */
export const cancelLinkedQuestion = <F extends FlowLeadField>(
    tree: QualifyingTree,
    fields: F[],
    frame: QuestionEditFrame,
): { tree: QualifyingTree; fields: F[] } => {
    if (!frame.previous) return { tree, fields };
    const created = new Set([frame.questionKey, ...frame.createdKeys]);
    const referencedOutside = (key: string) => listQualifyingExits(tree).some((exit) =>
        !created.has(exit.questionKey)
        && leadFieldExitRefId(exit.ref) !== leadFieldExitRefId(frame.previous!.ref)
        && exit.destination.kind === "question" && exit.destination.questionKey === key);
    const removable = new Set([...created].filter((key) => key === frame.questionKey || !referencedOutside(key)));
    const restored = patchExit(tree, frame.previous.ref, frame.previous.outcome, frame.previous.nextQuestionKey);
    return removeQuestions(restored, fields, removable, { kind: "handoff" });
};

/** Lo mínimo para «Guardar y volver»: texto, opciones con texto y ninguna salida a «Fin antiguo». */
export const questionLocalErrors = (question: QualifyingQuestion): string[] => {
    const errors: string[] = [];
    const text = question.question.trim();
    if (text.length < 5) errors.push("Escribe la pregunta (al menos 5 caracteres).");
    if (question.answerKind !== "free_text") {
        const labels = question.options.map((option) => option.label.trim());
        if (labels.filter(Boolean).length < 2) errors.push("Pon al menos 2 respuestas.");
        if (labels.some((label) => !label)) errors.push("Hay una respuesta sin texto: escríbela o quítala.");
    }
    return errors;
};
