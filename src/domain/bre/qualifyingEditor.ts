/**
 * Reglas puras de la pantalla de «Qué preguntar antes» (2026-12-21), las mismas en el onboarding y en Ajustes →
 * Asistente de Ventas: el texto de una respuesta con varias líneas, la casilla de sede, qué salidas pueden continuar
 * hacia la cita, el producto relacionado, el ejemplo del estado vacío y lo que se manda a guardar.
 *
 * Solo frontend: el servidor valida con `validateQualifyingTreeForSave` y no necesita nada de aquí. No lo repliques a
 * Deno.
 */
import { leadFieldExitRefId, type LeadFieldExitRef } from "./leadFieldConditions";
import { validateLeadCaptureFields, type LeadCaptureField } from "./leadCaptureFields";
import {
    exitDestination,
    listQualifyingExits,
    newQualifyingQuestion,
    setExitDestination,
    type FlowDestination,
} from "./qualifyingFlow";
import {
    LOCATION_NAME_MAX_LENGTH,
    WEEKDAYS,
    isCompleteQualifyingLocation,
    listQualifyExitAvailability,
    validateQualifyingLocation,
    describeLocationPath,
    type QualifyExitAvailability,
    type QualifyingLocation,
    type WeeklyHours,
} from "./qualifyingLocations";
import {
    foldProductName,
    renderQualifyingQuestionForCustomer,
    validateQualifyingTreeForSave,
    type QualifyingOption,
    type QualifyingQuestion,
    type QualifyingTree,
} from "./qualifyingTree";

export type EditorObjective = "appointments" | "meetings" | null | undefined;

// ---------------------------------------------------------------------------
// Texto de una respuesta: la primera línea es su nombre; las demás, detalles
// ---------------------------------------------------------------------------

export const ANSWER_TEXT_HELP = "La primera línea es el nombre de la respuesta. Las demás son detalles que también lee el cliente.";

/** El nombre de la respuesta: su primera línea, sin espacios sobrantes. */
export const answerName = (label: string | null | undefined): string => String(label ?? "").trim().split(/\r?\n/)[0].trim();

/** Lo que va debajo del nombre, una línea por detalle. */
export const answerDetails = (label: string | null | undefined): string[] => String(label ?? "").trim().split(/\r?\n/).slice(1)
    .map((line) => line.trim()).filter(Boolean);

// ---------------------------------------------------------------------------
// «Varias opciones» ya no existe
// ---------------------------------------------------------------------------

export const LEGACY_MULTI_CHOICE_NOTICE = "Esta pregunta usaba «Varias opciones», que ya no existe. Se muestra como «Opciones: el cliente elige una» y se cambiará así al guardar.";

export const isLegacyMultiChoice = (question: Pick<QualifyingQuestion, "answerKind">): boolean => question.answerKind === "multi_choice";

/** Lo que muestra el selector de tipo: una pregunta vieja con varias opciones se ve como «Opciones». */
export const displayedAnswerKind = (question: Pick<QualifyingQuestion, "answerKind">): "single_choice" | "free_text" =>
    question.answerKind === "free_text" ? "free_text" : "single_choice";

export const legacyMultiChoiceQuestionKeys = (tree: QualifyingTree): string[] =>
    tree.questions.filter(isLegacyMultiChoice).map((question) => question.nodeKey);

// ---------------------------------------------------------------------------
// Sede (solo citas)
// ---------------------------------------------------------------------------

const DEFAULT_OPEN: [string, string] = ["09:00", "18:00"];

/** Lunes a viernes de 09:00 a 18:00: un punto de partida que el negocio ajusta día por día. */
export const defaultLocationHours = (): WeeklyHours => WEEKDAYS.map((day, index) => ({
    day,
    enabled: index < 5,
    startTime: DEFAULT_OPEN[0],
    endTime: DEFAULT_OPEN[1],
}));

export const locationNameFromAnswer = (label: string | null | undefined): string =>
    answerName(label).slice(0, LOCATION_NAME_MAX_LENGTH);

/** Una sede nueva: el nombre sale del texto de la respuesta (puede quedar vacío). */
export const newLocationForAnswer = (label: string | null | undefined): QualifyingLocation => ({
    name: locationNameFromAnswer(label),
    address: "",
    weeklyHours: defaultLocationHours(),
    mapsUrl: null,
    references: null,
});

const sameHours = (a: WeeklyHours, b: WeeklyHours): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * ¿La sede ya tiene algo que el negocio escribió? Sirve para pedir confirmación antes de desmarcarla. El nombre que
 * solo copia el de la respuesta y el horario de partida no cuentan.
 */
export const locationHasUserData = (location: QualifyingLocation | null | undefined, label: string | null | undefined): boolean => {
    if (!location) return false;
    if (location.address.trim() || (location.mapsUrl ?? "").trim() || (location.references ?? "").trim()) return true;
    const name = location.name.trim();
    if (name && name !== locationNameFromAnswer(label)) return true;
    return !sameHours(location.weeklyHours, defaultLocationHours());
};

/**
 * El texto de la respuesta cambió. Mientras el nombre de la sede siga siendo copia del nombre de la respuesta (o esté
 * vacío), lo acompaña.
 */
export const applyAnswerText = (option: QualifyingOption, label: string): QualifyingOption => {
    if (!option.location) return { ...option, label };
    const followed = !option.location.name.trim() || option.location.name.trim() === locationNameFromAnswer(option.label);
    return {
        ...option,
        label,
        location: followed ? { ...option.location, name: locationNameFromAnswer(label) } : option.location,
    };
};

/**
 * Se editó un dato de la sede. Si la respuesta todavía no tiene texto, el nombre de la sede pasa a ser el nombre de la
 * respuesta: así no se pide lo mismo dos veces.
 */
export const applyLocationPatch = (option: QualifyingOption, patch: Partial<QualifyingLocation>): QualifyingOption => {
    const location = { ...(option.location ?? newLocationForAnswer(option.label)), ...patch };
    const name = location.name.trim();
    return {
        ...option,
        location,
        label: !answerName(option.label) && name ? name : option.label,
    };
};

export const setOptionIsLocation = (option: QualifyingOption, on: boolean): QualifyingOption =>
    on ? { ...option, location: option.location ?? newLocationForAnswer(option.label) } : { ...option, location: null };

/** Una sede que el scraper encontró en las redes y la web del negocio. */
export interface LocationSuggestion {
    name: string;
    address?: string | null;
    googleMapsUrl?: string | null;
    weeklyHours?: WeeklyHours | null;
}

export const suggestionToLocation = (suggestion: LocationSuggestion): QualifyingLocation => ({
    name: suggestion.name.trim().slice(0, LOCATION_NAME_MAX_LENGTH),
    address: (suggestion.address ?? "").trim(),
    // Un horario con todos los días cerrados es «no se encontró horario», no «cerrada siempre»: se parte del estándar.
    weeklyHours: suggestion.weeklyHours?.some((day) => day.enabled) ? suggestion.weeklyHours.map((item) => ({ ...item })) : defaultLocationHours(),
    mapsUrl: (suggestion.googleMapsUrl ?? "").trim() || null,
    // Las referencias («frente al parque») las escribe el negocio: el scraper ya no las inventa.
    references: null,
});

const foldName = (value: string): string => foldProductName(value);

/** Las sugerencias que todavía no están en el árbol, sin repetir nombre. */
export const unusedLocationSuggestions = (suggestions: readonly LocationSuggestion[], tree: QualifyingTree): LocationSuggestion[] => {
    const used = new Set<string>();
    for (const question of tree.questions) {
        for (const option of question.options) {
            if (option.location?.name.trim()) used.add(foldName(option.location.name));
        }
    }
    const seen = new Set<string>();
    return suggestions.filter((suggestion) => {
        const key = foldName(suggestion.name);
        if (!key || used.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

/** Marca la respuesta como sede usando una sugerencia: nombre, ubicación, horario y enlace ya vienen. */
export const applyLocationSuggestion = (option: QualifyingOption, suggestion: LocationSuggestion): QualifyingOption => {
    const location = suggestionToLocation(suggestion);
    return { ...option, location, label: answerName(option.label) ? option.label : location.name };
};

// ---------------------------------------------------------------------------
// «Puede continuar hacia la cita»
// ---------------------------------------------------------------------------

export const QUALIFY_BLOCKED_SUFFIX = " (marca una sede primero)";
export const DISQUALIFY_LABEL = "No aplica: queda como desinteresado";

export const QUALIFY_BLOCKED_MESSAGE = "Marca esta respuesta como sede y completa sus datos, o haz que el cliente pase antes por una sede.";

const exitKey = (ref: { questionKey: string; exit: LeadFieldExitRef["exit"]; optionKey?: string | null }): string =>
    leadFieldExitRefId({ questionKey: ref.questionKey, exit: ref.exit, optionKey: ref.optionKey ?? null });

export interface QualifyExitState {
    /** Solo en citas hay sedes: en reuniones la salida siempre está disponible. */
    allowed: boolean;
    /** Por qué no, con el camino que falla cuando lo hay. Vacío si está permitida. */
    message: string;
    path: string;
}

/** Disponibilidad de «Puede continuar hacia la cita» de cada salida del árbol, por id de salida. */
export const qualifyExitStates = (tree: QualifyingTree, objective: EditorObjective): Map<string, QualifyExitState> => {
    const states = new Map<string, QualifyExitState>();
    if (objective !== "appointments") return states;
    for (const item of listQualifyExitAvailability(tree)) states.set(exitKey(item), qualifyStateOf(item));
    return states;
};

const qualifyStateOf = (item: QualifyExitAvailability): QualifyExitState => item.allowed
    ? { allowed: true, message: "", path: "" }
    : { allowed: false, message: QUALIFY_BLOCKED_MESSAGE, path: describeLocationPath(item.failingPath) };

export const qualifyExitState = (states: Map<string, QualifyExitState>, ref: LeadFieldExitRef): QualifyExitState =>
    states.get(exitKey(ref)) ?? { allowed: true, message: "", path: "" };

/**
 * Salidas que hoy dicen «Puede continuar hacia la cita» pero ya no cumplen la regla (por ejemplo, porque se desmarcó
 * una sede). La pantalla las avisa en esa respuesta; nunca se cambian solas.
 */
export const invalidQualifyExits = (tree: QualifyingTree, objective: EditorObjective): Array<{ id: string; ref: LeadFieldExitRef; state: QualifyExitState }> => {
    if (objective !== "appointments") return [];
    const states = qualifyExitStates(tree, objective);
    return listQualifyingExits(tree).flatMap((exit) => {
        if (exit.destination.kind !== "qualify") return [];
        const state = states.get(exit.id);
        return state && !state.allowed ? [{ id: exit.id, ref: exit.ref, state }] : [];
    });
};

// ---------------------------------------------------------------------------
// Producto relacionado (solo si la salida pasa al equipo humano)
// ---------------------------------------------------------------------------

export const PRODUCT_RELATION_LABEL = "¿Relacionar este flujo con un producto?";
export const PRODUCT_HELP_RELATED = "El lead llega solo a los asesores que atienden ese producto.";
export const PRODUCT_HELP_UNRELATED = "El lead llega a los asesores que no tienen productos asignados. Si todos tienen, se reparte entre todos.";
export const PRODUCT_NO_CATALOG_MESSAGE = "Aún no tienes productos. Agrégalos en Productos.";
export const PRODUCT_CHOOSE_MESSAGE = "Elige el producto o desmarca «¿Relacionar este flujo con un producto?».";

export type RelatedProductState =
    | { kind: "off" }
    /** La casilla está marcada y todavía no se eligió el producto. */
    | { kind: "pending" }
    | { kind: "ok"; name: string }
    /** El producto guardado ya no está en el catálogo. */
    | { kind: "missing"; name: string };

export const relatedProductState = (value: string | null | undefined, catalogProductNames: readonly string[]): RelatedProductState => {
    if (value === null || value === undefined) return { kind: "off" };
    const name = value.trim();
    if (!name) return { kind: "pending" };
    const known = new Set(catalogProductNames.map(foldProductName));
    return known.has(foldProductName(name)) ? { kind: "ok", name } : { kind: "missing", name };
};

export const missingProductMessage = (name: string): string =>
    `El producto «${name}» ya no está en tu catálogo. Elige otro o quita la relación.`;

export const exitRelatedProduct = (tree: QualifyingTree, ref: LeadFieldExitRef): string | null | undefined => {
    const question = tree.questions.find((item) => item.nodeKey === ref.questionKey);
    if (!question) return null;
    if (ref.exit === "fallback") return question.fallbackRelatedProductName;
    if (ref.exit === "completion") return question.completionRelatedProductName;
    return question.options.find((option) => option.optionKey === ref.optionKey)?.relatedProductName;
};

/** `""` = casilla marcada sin producto elegido todavía; `null` = sin relación. */
export const setExitRelatedProduct = (tree: QualifyingTree, ref: LeadFieldExitRef, value: string | null): QualifyingTree => ({
    ...tree,
    questions: tree.questions.map((question) => {
        if (question.nodeKey !== ref.questionKey) return question;
        if (ref.exit === "fallback") return { ...question, fallbackRelatedProductName: value };
        if (ref.exit === "completion") return { ...question, completionRelatedProductName: value };
        return {
            ...question,
            options: question.options.map((option) => option.optionKey === ref.optionKey ? { ...option, relatedProductName: value } : option),
        };
    }),
});

// ---------------------------------------------------------------------------
// Qué datos pide cada salida
// ---------------------------------------------------------------------------

export type ExitDataRule =
    /** «No aplica»: no se pide nada. */
    | "none"
    /** Hacia la reunión: correo y ciudad se piden siempre. */
    | "meeting_required"
    /** Hacia la cita, o hacia el equipo con «Pedir datos». */
    | "chosen";

export const exitDataRule = (objective: EditorObjective, destination: FlowDestination, collectsData: boolean): ExitDataRule => {
    if (destination.kind === "disqualify") return "none";
    if (destination.kind === "qualify") return objective === "meetings" ? "meeting_required" : "chosen";
    return destination.kind === "handoff" && collectsData ? "chosen" : "none";
};

export const MEETING_REQUIRED_REASON = "Se pide siempre hacia la reunión: hace falta para crear y enviar la invitación.";
/** El motor hace lo mismo: hacia el equipo, correo y ciudad se piden una vez y nunca frenan el paso. */
export const TEAM_OPTIONAL_NOTE = "Hacia tu equipo, correo y ciudad son opcionales: se piden solo si los activas y, si el cliente no los da, igual pasa a tu equipo.";
export const DISQUALIFY_NOTE = "El lead queda como desinteresado. No se piden datos.";

// ---------------------------------------------------------------------------
// Estado vacío: para qué sirven las preguntas y un ejemplo según el objetivo
// ---------------------------------------------------------------------------

export const QUALIFYING_PURPOSE = "Son las preguntas que tu asistente hace antes de pasar a la cita o a tu equipo. Sirven para saber qué necesita cada cliente, llevarlo por el camino correcto y decidir cuándo puede agendar, cuándo lo atiende una persona y cuándo la solicitud no aplica. Hace falta al menos una.";

export interface QualifyingExample {
    objective: "appointments" | "meetings";
    title: string;
    /** Cada pregunta del ejemplo con sus respuestas, tal como la lee el cliente. */
    questions: Array<{ question: string; answers: string[] }>;
    explanation: string;
}

export const qualifyingExampleFor = (objective: EditorObjective): QualifyingExample => objective === "meetings"
    ? {
        objective: "meetings",
        title: "Ejemplo para reuniones",
        questions: [{ question: "¿Qué te gustaría hacer ahora?", answers: ["Agendar una reunión", "Hablar con una persona del equipo"] }],
        explanation: "Una sola pregunta basta: quien quiere reunirse sigue hacia la reunión y quien prefiere una persona pasa a tu equipo.",
    }
    : {
        objective: "appointments",
        title: "Ejemplo para citas",
        questions: [
            { question: "¿De qué ciudad eres?", answers: ["Quito", "Otra ciudad"] },
            { question: "¿En cuál de estas sedes deseas agendar una cita?", answers: ["Sede Norte", "Sede Sur"] },
        ],
        explanation: "Cada respuesta de la segunda pregunta es una sede con su dirección y su horario. Quien elige una sede puede seguir hacia la cita.",
    };

/** Pone el ejemplo en el árbol, listo para editar. Nunca pisa preguntas que ya existan. */
export const addQualifyingExample = (tree: QualifyingTree, objective: EditorObjective): QualifyingTree => {
    if (tree.questions.length) return tree;
    if (objective === "meetings") {
        const question: QualifyingQuestion = {
            ...newQualifyingQuestion(tree),
            question: "¿Qué te gustaría hacer ahora?",
            options: [
                { optionKey: "opcion_1", label: "Agendar una reunión", outcome: "qualify", displayOrder: 0 },
                { optionKey: "opcion_2", label: "Hablar con una persona del equipo", outcome: "handoff", displayOrder: 1 },
            ],
        };
        return { ...tree, config: { ...tree.config, enabled: true }, questions: [question] };
    }
    const city: QualifyingQuestion = {
        ...newQualifyingQuestion(tree),
        question: "¿De qué ciudad eres?",
        options: [
            { optionKey: "opcion_1", label: "Quito", outcome: "continue", nextQuestionKey: "pregunta_2", displayOrder: 0 },
            { optionKey: "opcion_2", label: "Otra ciudad", outcome: "handoff", displayOrder: 1 },
        ],
    };
    const base: QualifyingTree = { ...tree, config: { ...tree.config, enabled: true }, questions: [city] };
    const venue: QualifyingQuestion = {
        ...newQualifyingQuestion(base),
        question: "¿En cuál de estas sedes deseas agendar una cita?",
        isRoot: false,
        options: ["Sede Norte", "Sede Sur"].map((label, index) => ({
            optionKey: `opcion_${index + 1}`,
            label,
            outcome: "qualify" as const,
            displayOrder: index,
            location: newLocationForAnswer(label),
        })),
    };
    // La clave de la segunda pregunta la decide `newQualifyingQuestion`; la primera opción la apunta.
    const linked: QualifyingQuestion = {
        ...city,
        options: city.options.map((option) => option.optionKey === "opcion_1" ? { ...option, nextQuestionKey: venue.nodeKey } : option),
    };
    return { ...base, questions: [linked, venue] };
};

// ---------------------------------------------------------------------------
// Vista previa
// ---------------------------------------------------------------------------

/**
 * Los pasos de una ruta como el cliente los lee: la pregunta con sus respuestas (y la sede completa) y, de su parte,
 * el nombre de la respuesta que eligió. El asistente manda las respuestas con viñetas.
 */
export const previewStepsForRoute = (
    tree: QualifyingTree,
    steps: ReadonlyArray<{ nodeKey: string; question: string; answer: string }>,
): Array<{ question: string; answer: string }> => steps.map((step) => {
    const question = tree.questions.find((item) => item.nodeKey === step.nodeKey);
    return {
        question: question ? renderQualifyingQuestionForCustomer(question, "bullets") : step.question,
        answer: answerName(step.answer) || step.answer,
    };
});

// ---------------------------------------------------------------------------
// Guardado
// ---------------------------------------------------------------------------

/** Lo que se manda a guardar: preguntas siempre activas, «Varias opciones» convertida y sin marcas a medias. */
export const prepareQualifyingTreeForSave = (tree: QualifyingTree): QualifyingTree => {
    const blankToNull = (value: string | null | undefined) => (value && value.trim() ? value : null);
    return {
        ...tree,
        config: { ...tree.config, enabled: true },
        questions: tree.questions.map((question) => ({
            ...question,
            answerKind: question.answerKind === "multi_choice" ? "single_choice" : question.answerKind,
            completionRelatedProductName: blankToNull(question.completionRelatedProductName),
            fallbackRelatedProductName: blankToNull(question.fallbackRelatedProductName),
            options: question.options.map((option) => ({ ...option, relatedProductName: blankToNull(option.relatedProductName) })),
        })),
    };
};

/** Todo lo que impide guardar, con los textos de la pantalla. Lo usan el onboarding y Ajustes. */
export const qualifyingSaveErrors = (
    tree: QualifyingTree,
    context: { objective: EditorObjective; catalogProductNames: readonly string[] },
): string[] => {
    const errors: string[] = [];
    const exits = listQualifyingExits(tree);
    for (const exit of exits) {
        if (exit.destination.kind !== "handoff") continue;
        if (relatedProductState(exitRelatedProduct(tree, exit.ref), context.catalogProductNames).kind === "pending") {
            errors.push(`Pregunta «${tree.questions.find((question) => question.nodeKey === exit.questionKey)?.question.trim() || "sin texto"}», «${exit.label}»: ${PRODUCT_CHOOSE_MESSAGE}`);
        }
    }
    errors.push(...validateQualifyingTreeForSave(prepareQualifyingTreeForSave(tree), {
        objective: context.objective ?? null,
        catalogProductNames: context.catalogProductNames,
    }));
    return errors;
};

/** El destino actual de una salida, para quien solo tiene la referencia. */
export const destinationOfExit = (tree: QualifyingTree, ref: LeadFieldExitRef): FlowDestination | null => exitDestination(tree, ref);

/** Cambia el destino y, si ya no pasa al equipo, quita lo que solo existía con ese destino. */
export const changeExitDestination = (tree: QualifyingTree, ref: LeadFieldExitRef, destination: FlowDestination): QualifyingTree =>
    setExitDestination(tree, ref, destination);

export { isCompleteQualifyingLocation };

/** Las sedes de una pregunta que todavía no están completas, con el número de su respuesta. */
export const questionLocationErrors = (question: QualifyingQuestion): string[] =>
    question.options.flatMap((option, index) => option.location
        ? validateQualifyingLocation(option.location).map((error) => `Respuesta ${index + 1}: ${error}`)
        : []);

/** Los errores de guardar el flujo completo: las preguntas (con su catálogo y sus sedes) y los datos de cada ruta. */
export const qualifyingFlowErrors = (
    tree: QualifyingTree,
    fields: LeadCaptureField[],
    context: { objective: EditorObjective; catalogProductNames: readonly string[] },
): string[] => [
    ...qualifyingSaveErrors(tree, context),
    ...validateLeadCaptureFields(fields, context.objective ?? null, prepareQualifyingTreeForSave(tree)),
];
