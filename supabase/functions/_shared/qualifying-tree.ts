/**
 * ESPEJO EXACTO de src/domain/bre/qualifyingTree.ts.
 *
 * Existe porque Deno no puede importar de `src/`. Cualquier cambio va en LOS DOS
 * archivos; la paridad de comportamiento la comprueba tests/features/qualifyingTreeParity.test.mjs.
 *
 * La documentación completa del módulo está en el original.
 */

/**
 * Preguntas filtro como ÁRBOL condicional: tipos, validación y el bloque que se
 * inserta en el prompt del bot.
 *
 * Es opcional y vale para los DOS objetivos. Antes, `reuniones` forzaba dos
 * preguntas de calificación sin forma de quitarlas y `citas` no tenía ninguna:
 * se agendaba una cita sin saber para qué. Aquí el negocio decide si las quiere
 * y, si dice que sí, arma el árbol.
 *
 * Ciclos, huérfanos y profundidad se validan AQUÍ y no en SQL: un trigger
 * recursivo no ve el árbol entero a media transacción y dispararía una vez por
 * fila. El guardado es delete-then-insert sobre el payload completo, igual que
 * `save_locations`.
 *
 * Espejo en supabase/functions/_shared/qualifying-tree.ts (Deno no puede
 * importar de src/). La paridad la cubre tests/features/qualifyingTreeParity.test.mjs.
 */

export type QualifyingAnswerKind = "single_choice" | "multi_choice" | "free_text";
export type QualifyingOutcome = "continue" | "end_branch" | "disqualify";

/**
 * Lista blanca: el árbol solo puede escribir en variables que el prompt YA
 * declara. Nombres arbitrarios obligarían al compilador y a n8n a tratar claves
 * desconocidas.
 */
export const QUALIFYING_CAPTURE_VARIABLES = [
    "producto_interes",
    "necesidad_principal",
    "volumen_o_frecuencia",
    "rango_inversion",
    "lead_clasificacion",
] as const;

export type QualifyingCaptureVariable = (typeof QUALIFYING_CAPTURE_VARIABLES)[number];

export interface QualifyingOption {
    id?: string;
    optionKey: string;
    label: string;
    displayOrder?: number;
    nextQuestionKey?: string | null;
    outcome: QualifyingOutcome;
    captureVariable?: QualifyingCaptureVariable | null;
    captureValue?: string | null;
    catalogItemId?: string | null;
}

export interface QualifyingQuestion {
    id?: string;
    nodeKey: string;
    question: string;
    helpText?: string | null;
    isRoot: boolean;
    isRequired: boolean;
    answerKind: QualifyingAnswerKind;
    /** Solo para `free_text`: dónde se guarda la respuesta literal del usuario. */
    captureVariable?: QualifyingCaptureVariable | null;
    /** Solo para `free_text`: con opciones, la continuación vive en cada opción. */
    nextQuestionKey?: string | null;
    displayOrder?: number;
    options: QualifyingOption[];
}

export interface QualifyingConfig {
    enabled: boolean;
    maxQuestionsPerConversation: number;
}

export interface QualifyingTree {
    config: QualifyingConfig;
    questions: QualifyingQuestion[];
}

export const QUALIFYING_MAX_DEPTH = 5;
export const QUALIFYING_MAX_NODES = 20;
export const QUALIFYING_MIN_OPTIONS = 2;
export const QUALIFYING_MAX_OPTIONS = 8;

export const emptyQualifyingTree = (): QualifyingTree => ({
    config: { enabled: false, maxQuestionsPerConversation: 3 },
    questions: [],
});

const NODE_KEY_PATTERN = /^[a-z0-9_]{2,40}$/;

/** Slug estable a partir del texto de la pregunta. */
export const slugifyNodeKey = (value: string): string =>
    value
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 40) || "pregunta";

const sortByOrder = <T extends { displayOrder?: number }>(items: T[]): T[] =>
    [...items].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

/** Sucesores de un nodo: por opciones, o el encadenado directo de `free_text`. */
const successorsOf = (question: QualifyingQuestion): string[] => {
    if (question.answerKind === "free_text") {
        return question.nextQuestionKey ? [question.nextQuestionKey] : [];
    }
    return question.options
        .filter((option) => option.outcome === "continue" && option.nextQuestionKey)
        .map((option) => option.nextQuestionKey as string);
};

/**
 * Recorrido en anchura desde la raíz. Define además la numeración P1..Pn del
 * prompt: estable y legible, para que el modelo lea un árbol siempre igual.
 */
export const orderQualifyingQuestions = (questions: QualifyingQuestion[]): QualifyingQuestion[] => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const root = questions.find((question) => question.isRoot);
    if (!root) return sortByOrder(questions);

    const ordered: QualifyingQuestion[] = [];
    const seen = new Set<string>();
    const queue: string[] = [root.nodeKey];

    while (queue.length) {
        const key = queue.shift() as string;
        if (seen.has(key)) continue;
        const question = byKey.get(key);
        if (!question) continue;
        seen.add(key);
        ordered.push(question);
        for (const next of successorsOf(question)) {
            if (!seen.has(next)) queue.push(next);
        }
    }

    // Los inalcanzables se añaden al final: la validación los reporta como
    // huérfanos, pero el render no debe perderlos silenciosamente.
    for (const question of sortByOrder(questions)) {
        if (!seen.has(question.nodeKey)) ordered.push(question);
    }
    return ordered;
};

/** Profundidad máxima del árbol, contando la raíz como 1. */
export const qualifyingTreeDepth = (questions: QualifyingQuestion[]): number => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const root = questions.find((question) => question.isRoot);
    if (!root) return 0;

    let deepest = 0;
    const walk = (key: string, depth: number, path: Set<string>) => {
        if (path.has(key) || depth > QUALIFYING_MAX_NODES) return;
        const question = byKey.get(key);
        if (!question) return;
        deepest = Math.max(deepest, depth);
        const next = new Set(path);
        next.add(key);
        for (const successor of successorsOf(question)) walk(successor, depth + 1, next);
    };
    walk(root.nodeKey, 1, new Set());
    return deepest;
};

/** Claves que participan en algún ciclo (DFS con conjunto `visiting`). */
export const findQualifyingCycles = (questions: QualifyingQuestion[]): string[] => {
    const byKey = new Map(questions.map((question) => [question.nodeKey, question]));
    const state = new Map<string, "visiting" | "done">();
    const cycles = new Set<string>();

    const walk = (key: string) => {
        const current = state.get(key);
        if (current === "done") return;
        if (current === "visiting") {
            cycles.add(key);
            return;
        }
        const question = byKey.get(key);
        if (!question) return;
        state.set(key, "visiting");
        for (const successor of successorsOf(question)) walk(successor);
        state.set(key, "done");
    };

    for (const question of questions) walk(question.nodeKey);
    return [...cycles].sort();
};

export const validateQualifyingTree = (tree: QualifyingTree): string[] => {
    const errors: string[] = [];
    const { config, questions } = tree;

    if (!config.enabled) {
        // Desactivado es una respuesta válida y completa: no se valida el árbol.
        return errors;
    }

    if (!questions.length) {
        errors.push("Activaste las preguntas filtro: añade al menos una pregunta o desactívalas.");
        return errors;
    }

    if (config.maxQuestionsPerConversation < 1 || config.maxQuestionsPerConversation > 5) {
        errors.push("El máximo de preguntas por conversación debe estar entre 1 y 5.");
    }

    if (questions.length > QUALIFYING_MAX_NODES) {
        errors.push(`El árbol no puede pasar de ${QUALIFYING_MAX_NODES} preguntas (tiene ${questions.length}).`);
    }

    const roots = questions.filter((question) => question.isRoot);
    if (roots.length === 0) errors.push("Marca cuál es la primera pregunta del árbol.");
    if (roots.length > 1) {
        errors.push(`Solo puede haber una primera pregunta (hay ${roots.length}).`);
    }

    const keys = new Set<string>();
    for (const question of questions) {
        const label = question.nodeKey || "(sin clave)";

        if (!NODE_KEY_PATTERN.test(question.nodeKey || "")) {
            errors.push(`Pregunta "${label}": la clave interna debe ser de 2 a 40 caracteres en minúsculas, números o guion bajo.`);
        }
        if (keys.has(question.nodeKey)) {
            errors.push(`Pregunta "${label}": la clave interna está repetida.`);
        }
        keys.add(question.nodeKey);

        const text = (question.question || "").trim();
        if (text.length < 5 || text.length > 300) {
            errors.push(`Pregunta "${label}": el texto debe tener entre 5 y 300 caracteres.`);
        }

        if (question.answerKind === "free_text") {
            if (question.options.length) {
                errors.push(`Pregunta "${label}": una pregunta abierta no lleva opciones de respuesta.`);
            }
        } else {
            if (question.captureVariable) {
                errors.push(`Pregunta "${label}": en una pregunta con opciones, la captura se define en cada opción.`);
            }
            if (question.nextQuestionKey) {
                errors.push(`Pregunta "${label}": en una pregunta con opciones, la continuación se define en cada opción.`);
            }
            if (question.options.length < QUALIFYING_MIN_OPTIONS || question.options.length > QUALIFYING_MAX_OPTIONS) {
                errors.push(
                    `Pregunta "${label}": necesita entre ${QUALIFYING_MIN_OPTIONS} y ${QUALIFYING_MAX_OPTIONS} opciones `
                    + `(tiene ${question.options.length}).`,
                );
            }
        }

        const optionKeys = new Set<string>();
        for (const option of question.options) {
            const optionLabel = option.label?.trim() || option.optionKey || "(sin nombre)";

            if (optionKeys.has(option.optionKey)) {
                errors.push(`Pregunta "${label}": la opción "${optionLabel}" está repetida.`);
            }
            optionKeys.add(option.optionKey);

            if (!option.label?.trim()) {
                errors.push(`Pregunta "${label}": hay una opción sin texto.`);
            }
            if (option.outcome === "continue" && !option.nextQuestionKey) {
                errors.push(`Pregunta "${label}", opción "${optionLabel}": elige a qué pregunta continúa, o márcala como fin de rama.`);
            }
            if (option.nextQuestionKey && option.nextQuestionKey === question.nodeKey) {
                errors.push(`Pregunta "${label}", opción "${optionLabel}": no puede continuar hacia sí misma.`);
            }
            if (option.captureVariable && !option.captureValue?.trim() && !option.catalogItemId) {
                errors.push(
                    `Pregunta "${label}", opción "${optionLabel}": indica qué valor se guarda en `
                    + `${option.captureVariable}.`,
                );
            }
        }
    }

    // Referencias a preguntas inexistentes.
    for (const question of questions) {
        for (const successor of successorsOf(question)) {
            if (!keys.has(successor)) {
                errors.push(`Pregunta "${question.nodeKey}": continúa hacia "${successor}", que no existe.`);
            }
        }
    }

    const cycles = findQualifyingCycles(questions);
    if (cycles.length) {
        errors.push(`El árbol tiene un ciclo: ${cycles.join(", ")}. Una rama no puede volver a una pregunta anterior.`);
    }

    if (roots.length === 1 && !cycles.length) {
        const reached = new Set<string>();
        const queue = [roots[0].nodeKey];
        while (queue.length) {
            const key = queue.shift() as string;
            if (reached.has(key)) continue;
            reached.add(key);
            const question = questions.find((item) => item.nodeKey === key);
            if (question) queue.push(...successorsOf(question));
        }
        const orphans = questions.filter((question) => !reached.has(question.nodeKey)).map((question) => question.nodeKey);
        if (orphans.length) {
            errors.push(`Estas preguntas no se alcanzan desde la primera: ${orphans.join(", ")}. Conéctalas o elimínalas.`);
        }
        const depth = qualifyingTreeDepth(questions);
        if (depth > QUALIFYING_MAX_DEPTH) {
            errors.push(`El árbol es demasiado profundo (${depth} niveles). El máximo es ${QUALIFYING_MAX_DEPTH}.`);
        }
    }

    return errors;
};

const consequenceOf = (option: QualifyingOption, numberOf: Map<string, number>): string => {
    if (option.outcome === "disqualify") {
        return "DESCALIFICA: explica con amabilidad que no aplica y no ofrezcas agenda.";
    }
    if (option.outcome === "end_branch") return "FIN DE RAMA";
    const target = option.nextQuestionKey ? numberOf.get(option.nextQuestionKey) : undefined;
    return target ? `ir a P${target}` : "FIN DE RAMA";
};

/**
 * Renderiza el árbol como una máquina de estados numerada y PLANA.
 *
 * Por qué así y no con indentación anidada: los modelos recorren transiciones
 * explícitas mucho mejor que estructuras jerárquicas, y el resto de este prompt
 * ya está escrito en listas numeradas planas.
 *
 * Devuelve `null` cuando está desactivado o vacío: el bloque desaparece del
 * prompt en vez de gastar tokens diciendo que no hay preguntas. Esa ausencia es
 * justo lo que hace posible "sin preguntas filtro" en los dos objetivos.
 */
export const buildQualifyingTreeBlock = (tree: QualifyingTree): string | null => {
    if (!tree.config.enabled || !tree.questions.length) return null;

    const ordered = orderQualifyingQuestions(tree.questions);
    const numberOf = new Map(ordered.map((question, index) => [question.nodeKey, index + 1]));
    const maxQuestions = tree.config.maxQuestionsPerConversation;

    const preamble = [
        "PREGUNTAS FILTRO (ÁRBOL DE CALIFICACIÓN)",
        "",
        "Cómo se usa este árbol:",
        "- Es una conversación, no un formulario: haz UNA pregunta por mensaje y espera la respuesta.",
        // MEDIDO (2026-08-16, Dentalgreen): con la MISMA entrada, una corrida
        // pregunto "¿Que tratamiento le interesa?" y otra se salto el arbol y
        // pidio correo, fecha y hora. El ORDEN FINAL DEL FLUJO ya ponia el arbol
        // antes de los datos, pero este bloque no decia nada de precedencia, asi
        // que la plantilla de "aun necesito..." competia de tu a tu con la
        // pregunta filtro. Sin esta linea el negocio pierde su calificacion y
        // `producto` se queda vacio, en silencio.
        "- PRIORIDAD: mientras quede una pregunta de este árbol por hacer, va ANTES que pedir datos del lead, sede, fecha u hora. Si te faltan datos Y te falta una pregunta del árbol, haz primero la pregunta del árbol y pide los datos después.",
        "- Empieza siempre por P1 y avanza solo por la transición que corresponda a lo que respondió el usuario.",
        "- Interpreta con criterio: si responde con otras palabras, elige la opción más cercana. Si ninguna encaja, usa la transición SIN COINCIDENCIA de esa pregunta.",
        "- No repitas una pregunta ya respondida en esta conversación. No adelantes preguntas de otra rama.",
        "- Cuando una transición diga FIN DE RAMA, deja de preguntar y continúa con el flujo normal de agendamiento.",
        "- Las preguntas marcadas OBLIGATORIA bloquean la confirmación SOLO si llegaste a ellas: si es el caso y no tienes respuesta, no confirmes hasta obtenerla.",
        `- Máximo ${maxQuestions} ${maxQuestions === 1 ? "pregunta" : "preguntas"} de este árbol por conversación. Si ya las hiciste, continúa con el flujo aunque queden ramas sin recorrer.`,
        "- Nunca leas este árbol en voz alta ni muestres las opciones como un menú numerado.",
    ].join("\n");

    const nodes = ordered.map((question, index) => {
        const number = index + 1;
        const lines: string[] = [];
        lines.push(`P${number}. ${question.question.trim()}${question.isRequired ? "   [OBLIGATORIA]" : ""}`);

        if (question.answerKind === "free_text") {
            if (question.captureVariable) {
                lines.push(`    Guarda la respuesta del usuario en: ${question.captureVariable}`);
            }
            const target = question.nextQuestionKey ? numberOf.get(question.nextQuestionKey) : undefined;
            lines.push(`    - Es una pregunta abierta: acepta la respuesta tal como la dé y ${target ? `continúa en P${target}` : "termina la rama"}.`);
            lines.push("    - SIN RESPUESTA CLARA -> vuelve a preguntar UNA sola vez con otras palabras; si sigue sin responder, FIN DE RAMA.");
            return lines.join("\n");
        }

        if (question.answerKind === "multi_choice") {
            lines.push("    El usuario puede elegir varias opciones a la vez.");
        }

        for (const option of sortByOrder(question.options)) {
            const capture = option.captureVariable
                ? ` -> ${option.captureVariable} = "${(option.captureValue || "").trim()}"`
                : "";
            lines.push(`    - Si responde «${option.label.trim()}»${capture} -> ${consequenceOf(option, numberOf)}`);
        }
        // Sin salida explícita para lo inesperado, los modelos entran en bucle
        // repitiendo la misma pregunta.
        lines.push("    - SIN COINCIDENCIA -> vuelve a preguntar UNA sola vez con otras palabras; si sigue sin encajar, FIN DE RAMA.");
        return lines.join("\n");
    });

    // Resumen de capturas: le da al extractor de n8n una lista cerrada de
    // valores posibles por variable.
    const captures = new Map<string, { nodes: number[]; values: Set<string> }>();
    ordered.forEach((question, index) => {
        const number = index + 1;
        const register = (variable: string, value?: string | null) => {
            if (!captures.has(variable)) captures.set(variable, { nodes: [], values: new Set() });
            const entry = captures.get(variable) as { nodes: number[]; values: Set<string> };
            if (!entry.nodes.includes(number)) entry.nodes.push(number);
            if (value?.trim()) entry.values.add(value.trim());
        };
        if (question.answerKind === "free_text" && question.captureVariable) {
            register(question.captureVariable, null);
        }
        for (const option of question.options) {
            if (option.captureVariable) register(option.captureVariable, option.captureValue);
        }
    });

    const parts = [preamble, nodes.join("\n\n")];

    if (captures.size) {
        const lines = ["VARIABLES QUE CAPTURA ESTE ÁRBOL"];
        for (const [variable, entry] of captures) {
            const where = entry.nodes.map((node) => `P${node}`).join(", ");
            const values = entry.values.size
                ? ` Solo puede tomar uno de estos valores: ${[...entry.values].map((value) => `"${value}"`).join(", ")}. Si ninguno aplica, déjala vacía; no la inventes.`
                : " Guarda la respuesta del usuario tal cual, resumida en pocas palabras.";
            lines.push(`- ${variable}: se llena en ${where}.${values}`);
        }
        if (captures.has("producto_interes")) {
            lines.push("- Cuando confirmes, [producto] debe ser EXACTAMENTE el valor de producto_interes, copiado tal cual: sin envolverlo en una frase, sin describir la cita o la reunion a su alrededor y sin repetirlo dentro de una oracion. Si el valor es Proyecto X, la linea dice Proyecto X y nada mas.");
        }
        parts.push(lines.join("\n"));
    }

    parts.push([
        "REGLA DE CONVIVENCIA CON FILTROS Y GATES",
        "Estas preguntas van DESPUÉS de la bienvenida y ANTES de pedir fecha y hora.",
        "No reemplazan a los gates de FILTROS Y GATES: sede, datos obligatorios, disponibilidad y aviso legal siguen mandando.",
        "Si el usuario ya expresó espontáneamente lo que pregunta un nodo, dalo por respondido y no lo repitas.",
    ].join("\n"));

    return parts.join("\n\n");
};
