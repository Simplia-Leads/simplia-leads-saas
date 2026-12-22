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

import {
    formatLocationForCustomer,
    isCompleteQualifyingLocation,
    validateQualifyingLocations,
    type QualifyingLocation,
} from "./qualifying-locations.ts";

/** `multi_choice` ya no se ofrece ni se guarda; el runtime sigue leyéndolo en instantáneas viejas. */
export type QualifyingAnswerKind = "single_choice" | "multi_choice" | "free_text";
/** `end_branch` is retained only to load trees created before explicit outcomes. */
export type QualifyingOutcome = "continue" | "qualify" | "handoff" | "disqualify" | "end_branch";
export type QualifyingTerminalOutcome = "qualify" | "handoff" | "disqualify";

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

/**
 * Variables que además de leerse SE GUARDAN, y dónde.
 *
 * La única vía de persistencia que existe es la plantilla de confirmación: n8n
 * la parsea por etiqueta (`extractByLabel`) y de ahí escribe el atributo de
 * Chatwoot y la fila de `scheduled_appointments`. Esa plantilla la LEE EL
 * CLIENTE, así que solo puede llevar datos que no den vergüenza mostrarle.
 *
 * Por eso `lead_clasificacion` no está: es el fit comercial A/B/C que el propio
 * prompt marca "No mostrar al usuario". Escribir "Clasificación del lead: C" en
 * el mensaje de confirmación sería enseñarle al cliente cómo lo puntuamos.
 * Sigue en `QUALIFYING_CAPTURE_VARIABLES` (y en el CHECK de la tabla) para no
 * romper árboles antiguos, pero el editor no lo ofrece y nada lo guarda.
 */
export const QUALIFYING_PERSISTED_CAPTURES = [
    {
        variable: "producto_interes",
        /** Etiqueta EXACTA de la plantilla de confirmación; n8n busca por ella. */
        label: "Producto de interés",
        /** Atributo de contacto de Chatwoot donde acaba. */
        contactAttribute: "producto",
    },
    {
        variable: "necesidad_principal",
        label: "Necesidad principal",
        contactAttribute: "necesidad_principal",
    },
    {
        variable: "volumen_o_frecuencia",
        label: "Volumen o frecuencia",
        contactAttribute: "volumen_o_frecuencia",
    },
    {
        variable: "rango_inversion",
        label: "Presupuesto estimado",
        contactAttribute: "rango_inversion",
    },
] as const satisfies ReadonlyArray<{
    variable: QualifyingCaptureVariable;
    label: string;
    contactAttribute: string;
}>;

export interface QualifyingOption {
    id?: string;
    optionKey: string;
    label: string;
    displayOrder?: number;
    nextQuestionKey?: string | null;
    outcome: QualifyingOutcome;
    captureVariable?: QualifyingCaptureVariable | null;
    captureValue?: string | null;
    /** Otras formas de nombrar la opción («carro» para «Seguro Vehicular»); cada una cuenta como su nombre completo. */
    aliases?: string[];
    /**
     * Solo con `outcome: "handoff"`: antes de pasar al equipo, el asistente pide los datos generales y los
     * ligados a esta salida (2026-11-18). No cobra SQL salvo que el cliente pida una persona.
     */
    collectDataBeforeHandoff?: boolean;
    /**
     * Qué datos pide esta salida antes de pasar al equipo (claves de `lead_capture_fields`, 2026-11-19). Cada
     * salida elige los suyos. `null`/ausente = como antes: datos generales para el equipo + extras de la salida.
     */
    handoffFieldKeys?: string[] | null;
    /**
     * Solo en citas: esta respuesta ES una sede o agencia (nombre, ubicación y horario semanal; Google Maps y
     * referencias opcionales). `null`/ausente = una respuesta cualquiera. Solo una sede completa, o una respuesta
     * que llega después de una, puede continuar hacia la cita.
     */
    location?: QualifyingLocation | null;
    /**
     * Solo con `outcome: "handoff"`: el producto del catálogo con el que se relaciona esta salida, para repartir el
     * lead entre los asesores que lo atienden. Se guarda por NOMBRE (el id del catálogo cambia al guardarlo).
     */
    relatedProductName?: string | null;
    // Hubo un `catalogItemId` que vinculaba la opcion con una ficha del
    // catalogo por id, en vez de por texto. Se retiro el 2026-08-24: ninguna
    // UI lo escribio jamas (0 de 11 filas en produccion, 11 dias despues de
    // creado) y el CHECK que lo "necesitaba" nunca tomo esa rama. Ver
    // supabase/migrations/20260824130000_qualifying_options_drop_catalog_link.sql.
}

export interface QualifyingQuestion {
    id?: string;
    nodeKey: string;
    question: string;
    helpText?: string | null;
    isRoot: boolean;
    /**
     * Gate bloqueante. Las preguntas filtro son, por definición, previas al
     * agendamiento: lo que este campo decide NO es "si se preguntan", sino qué
     * pasa cuando el usuario responde algo que no encaja con ninguna opción.
     * `true` = insiste y no agenda hasta obtener una respuesta válida.
     * `false` = da la pregunta por perdida de inmediato y sigue el flujo, sin
     * volver a preguntarla.
     */
    isRequired: boolean;
    answerKind: QualifyingAnswerKind;
    /** Solo para `free_text`: dónde se guarda la respuesta literal del usuario. */
    captureVariable?: QualifyingCaptureVariable | null;
    /** Solo para `free_text`: con opciones, la continuación vive en cada opción. */
    nextQuestionKey?: string | null;
    /** Free-text answer with no successor: the business chooses the result. */
    completionOutcome?: QualifyingTerminalOutcome | null;
    /** Explicit transition when a nonblocking question receives no usable answer. */
    fallbackOutcome?: "continue" | QualifyingTerminalOutcome | null;
    fallbackQuestionKey?: string | null;
    /** «Si no responde ninguna opción clara» pasa al equipo pidiendo antes estos datos (2026-11-19). */
    fallbackCollectDataBeforeHandoff?: boolean;
    fallbackHandoffFieldKeys?: string[] | null;
    /** Respuesta libre que pasa al equipo pidiendo antes estos datos (2026-11-19). */
    completionCollectDataBeforeHandoff?: boolean;
    completionHandoffFieldKeys?: string[] | null;
    /** Producto relacionado cuando «Después de su respuesta» pasa al equipo (solo con `completionOutcome: "handoff"`). */
    completionRelatedProductName?: string | null;
    /** Producto relacionado cuando «Si no responde ninguna opción clara» pasa al equipo (solo con `fallbackOutcome: "handoff"`). */
    fallbackRelatedProductName?: string | null;
    displayOrder?: number;
    options: QualifyingOption[];
}

export interface QualifyingConfig {
    enabled: boolean;
    /** Columna histórica de compatibilidad. Ya no corta el recorrido. */
    maxQuestionsPerConversation: number;
    /** Columna histórica: nuevas escrituras siempre la dejan en true. */
    askAllQuestions?: boolean;
    /** Trato del asistente con el cliente (`_shared/address-form.ts`). Ausente = «usted», como siempre. */
    addressForm?: "usted" | "tu";
    /** «Pedir los datos en varios mensajes»: el reparto lo decide el código (`_shared/lead-field-grouping.ts`). */
    splitLeadRequest?: boolean;
    /** «Ofrecer contacto con un asesor sin agendar» (`_shared/contact-offer.ts`). */
    offerContactEnabled?: boolean;
    /** Texto de la oferta. null = el texto por defecto. */
    offerContactText?: string | null;
    /** Cuándo se ofrece, una vez por solicitud: al mostrar los horarios o al pedir los datos. */
    offerContactMoment?: "booking" | "data";
}

export interface QualifyingTree {
    config: QualifyingConfig;
    questions: QualifyingQuestion[];
}

export const QUALIFYING_MAX_NODES = 20;
export const QUALIFYING_MAX_DEPTH = QUALIFYING_MAX_NODES;
export const QUALIFYING_MIN_OPTIONS = 2;
export const QUALIFYING_MAX_OPTIONS = 8;
/**
 * Una respuesta puede llevar varias líneas: la primera es su nombre (lo que el cliente elige y lo que el asistente
 * compara) y las demás son detalles que el cliente también lee. Mismos topes que el CHECK de `bre.qualifying_options`.
 */
export const QUALIFYING_ANSWER_NAME_MAX_LENGTH = 120;
export const QUALIFYING_ANSWER_MAX_LENGTH = 600;

export const emptyQualifyingTree = (): QualifyingTree => ({
    config: { enabled: false, maxQuestionsPerConversation: 3, askAllQuestions: true },
    questions: [],
});

/**
 * Qué variables llena de verdad este árbol.
 *
 * El compilador la usa para dos cosas que TIENEN que ir juntas o el dato se
 * pierde en silencio: declarar la variable en el prompt y añadir su línea a la
 * plantilla de confirmación, que es lo único que n8n parsea.
 */
export const qualifyingCapturedVariables = (tree: QualifyingTree | null): QualifyingCaptureVariable[] => {
    if (!tree?.config.enabled) return [];
    const found = new Set<QualifyingCaptureVariable>();
    for (const question of tree.questions) {
        if (question.answerKind === "free_text" && question.captureVariable) found.add(question.captureVariable);
        for (const option of question.options) {
            if (option.captureVariable) found.add(option.captureVariable);
        }
    }
    // Se devuelve en el orden de la lista blanca, no en el del árbol: así la
    // plantilla de confirmación sale siempre igual y `computeChangedBlocks` no
    // reporta un cambio por haber reordenado preguntas.
    return QUALIFYING_PERSISTED_CAPTURES
        .map((entry) => entry.variable)
        .filter((variable) => found.has(variable));
};

/** Campo histórico: el recorrido ya no se corta por un tope conversacional. */
export const effectiveMaxQuestions = (tree: QualifyingTree): number => {
    return Math.max(tree.questions.length, 1);
};

const NODE_KEY_PATTERN = /^[a-z0-9_]{2,40}$/;

/** Formas de decir una opción: lo mismo que admite la base (CHECK de `bre.qualifying_options.aliases`). */
export const QUALIFYING_MAX_ALIASES = 12;
export const QUALIFYING_ALIAS_MAX_LENGTH = 60;
const foldOptionName = (value: string): string => value.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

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
        return [question.nextQuestionKey, question.fallbackQuestionKey].filter((key): key is string => Boolean(key));
    }
    return question.options
        .filter((option) => option.outcome === "continue" && option.nextQuestionKey)
        .map((option) => option.nextQuestionKey as string)
        .concat(question.fallbackQuestionKey ? [question.fallbackQuestionKey] : []);
};

/**
 * Numeración estable: la raíz es P1 y las demás siguen el orden de creación.
 * Las flechas deciden el recorrido del lead; no reenumeramos preguntas cuando
 * alguien conecta una rama con una pregunta añadida después.
 */
export const orderQualifyingQuestions = (questions: QualifyingQuestion[]): QualifyingQuestion[] => {
    const root = questions.find((question) => question.isRoot);
    if (!root) return sortByOrder(questions);
    return [root, ...sortByOrder(questions.filter((question) => question !== root))];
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

/** Claves de los datos de una salida que pasa al equipo: sin vacías ni repetidas. `null` = sin lista propia. */
export const normalizeHandoffFieldKeys = (value: unknown): string[] | null => Array.isArray(value)
    ? [...new Set(value.map((key) => String(key ?? "").trim()).filter(Boolean))].slice(0, 40)
    : null;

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

    if (questions.length > QUALIFYING_MAX_NODES) {
        errors.push(`El árbol no puede pasar de ${QUALIFYING_MAX_NODES} preguntas (tiene ${questions.length}).`);
    }

    const roots = questions.filter((question) => question.isRoot);
    if (roots.length === 0) errors.push("Marca cuál es la primera pregunta del árbol.");
    if (roots.length > 1) {
        errors.push(`Solo puede haber una primera pregunta (hay ${roots.length}).`);
    }

    const keys = new Set<string>();
    for (const [index, question] of questions.entries()) {
        // Espejo de src/domain/bre/qualifyingTree.ts: el negocio nunca ve la
        // clave interna, así que el aviso nombra la pregunta por su texto y,
        // si todavía no lo tiene, por su posición.
        const label = (question.question || "").trim() || `Pregunta ${index + 1} (sin texto)`;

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
        // «Ciudad» no está en la lista (2026-12-20): preguntar la ciudad para elegir la sede es un camino, no un dato del lead.
        if (/nombre completo|apellidos?|correo electr[oó]nico|e-?mail|tel[eé]fono|celular|c[eé]dula|documento de identidad|n[uú]mero de identificaci[oó]n|direcci[oó]n de domicilio|\bedad\b|\bplaca\b/i.test(text)) {
            errors.push(`Pregunta "${label}": parece pedir datos personales. Configúralos en Datos del lead.`);
        }

        if (question.answerKind === "free_text") {
            if (question.options.length) {
                errors.push(`Pregunta "${label}": una pregunta abierta no lleva opciones de respuesta.`);
            }
            if (!question.nextQuestionKey && !question.completionOutcome) {
                errors.push(`Pregunta "${label}": define qué ocurre al responderla.`);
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
        if (!question.isRequired && !question.fallbackOutcome) {
            errors.push(`Pregunta "${label}": define la salida «sin respuesta».`);
        }
        if (question.fallbackOutcome === "continue" && !question.fallbackQuestionKey) {
            errors.push(`Pregunta "${label}": la salida «sin respuesta» necesita una pregunta destino.`);
        }
        if (question.fallbackOutcome !== "continue" && question.fallbackQuestionKey) {
            errors.push(`Pregunta "${label}": la salida «sin respuesta» no debe tener destino si termina la rama.`);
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
            if (option.outcome !== "continue" && option.nextQuestionKey) {
                errors.push(`Pregunta "${label}", opción "${optionLabel}": una salida final no puede apuntar a otra pregunta.`);
            }
            if (option.nextQuestionKey && option.nextQuestionKey === question.nodeKey) {
                errors.push(`Pregunta "${label}", opción "${optionLabel}": no puede continuar hacia sí misma.`);
            }
            if (option.captureVariable && !option.captureValue?.trim()) {
                errors.push(
                    `Pregunta "${label}", opción "${optionLabel}": indica qué valor se guarda en `
                    + `${option.captureVariable}.`,
                );
            }
            const aliases = (option.aliases ?? []).map((alias) => alias.trim()).filter(Boolean);
            if (aliases.length > QUALIFYING_MAX_ALIASES) {
                errors.push(`Pregunta "${label}", opción "${optionLabel}": máximo ${QUALIFYING_MAX_ALIASES} formas de decirlo.`);
            }
            if (aliases.some((alias) => alias.length > QUALIFYING_ALIAS_MAX_LENGTH)) {
                errors.push(`Pregunta "${label}", opción "${optionLabel}": cada forma de decirlo admite hasta ${QUALIFYING_ALIAS_MAX_LENGTH} caracteres.`);
            }
        }
        // Un alias que nombra otra opción de la misma pregunta haría que dos opciones respondan igual.
        // Dos opciones con el mismo texto siguen siendo solo un aviso (qualifyingWarnings).
        const names = new Map<string, string>();
        for (const option of question.options) {
            const name = foldOptionName(option.label ?? "");
            if (name && !names.has(name)) names.set(name, option.optionKey);
        }
        for (const option of question.options) {
            const optionLabel = option.label?.trim() || option.optionKey || "(sin nombre)";
            for (const alias of (option.aliases ?? []).map(foldOptionName).filter(Boolean)) {
                const owner = names.get(alias);
                if (owner && owner !== option.optionKey) {
                    errors.push(`Pregunta "${label}", opción "${optionLabel}": «${alias}» ya nombra otra opción de esta pregunta.`);
                }
                if (!owner) names.set(alias, option.optionKey);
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

/** El árbol de «Qué preguntar antes» es obligatorio: sin al menos una pregunta no se termina el onboarding ni se publica. */
export const QUALIFYING_REQUIRED_MESSAGE = "Agrega al menos una pregunta en «Qué preguntar antes» para continuar.";

export interface QualifyingSaveContext {
    /** Sin objetivo conocido no se juzga lo que depende de él (sedes). */
    objective?: "appointments" | "meetings" | null;
    /**
     * Nombres del catálogo del proyecto. Si se pasa, cada producto relacionado debe existir en él; sin lista no se
     * comprueba (publicar no debe fallar porque después borraron un producto).
     */
    catalogProductNames?: readonly string[] | null;
    /** Por defecto `true`: el árbol es obligatorio. */
    requireQuestions?: boolean;
}

/** Mismo plegado que usa la comparación de nombres de producto en todo el repo. */
export const foldProductName = (value: string): string => value.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Las reglas con las que se GUARDA y se PUBLICA un árbol (2026-12-20): `validateQualifyingTree` más lo que ya no se
 * acepta («Varias opciones»), lo que pide cada tipo de respuesta (sedes en citas, producto solo hacia el equipo)
 * y que haya al menos una pregunta. `validateQualifyingTree` sigue siendo la validación estructural: lo que se lee
 * de una instantánea vieja no se rechaza por las reglas nuevas.
 */
export const validateQualifyingTreeForSave = (tree: QualifyingTree, context: QualifyingSaveContext = {}): string[] => {
    if (context.requireQuestions !== false && (!tree.config.enabled || !tree.questions.length)) {
        return [QUALIFYING_REQUIRED_MESSAGE];
    }
    const errors = validateQualifyingTree(tree);
    if (!tree.config.enabled) return errors;

    const labelOf = (question: QualifyingQuestion, index: number) =>
        (question.question || "").trim() || `Pregunta ${index + 1} (sin texto)`;
    const catalog = context.catalogProductNames ? new Set(context.catalogProductNames.map(foldProductName)) : null;
    const checkProduct = (place: string, product: string | null | undefined, hands: boolean) => {
        const name = (product ?? "").trim();
        if (!name) return;
        if (!hands) errors.push(`${place}: solo puedes relacionar un producto cuando la respuesta pasa al equipo humano.`);
        else if (name.length > 200) errors.push(`${place}: el nombre del producto admite hasta 200 caracteres.`);
        else if (catalog && !catalog.has(foldProductName(name))) {
            errors.push(`${place}: el producto «${name}» ya no está en tu catálogo. Elige otro o quita la relación.`);
        }
    };

    tree.questions.forEach((question, index) => {
        const label = labelOf(question, index);
        if (question.answerKind === "multi_choice") {
            errors.push(`Pregunta "${label}": «Varias opciones» ya no existe. Elige «Opciones» o «Respuesta libre».`);
        }
        for (const option of question.options) {
            const place = `Pregunta "${label}", opción "${option.label?.trim() || option.optionKey || "(sin nombre)"}"`;
            checkProduct(place, option.relatedProductName, option.outcome === "handoff");
            const answer = (option.label ?? "").trim();
            const [answerName = ""] = answer.split(/\r?\n/);
            if (answerName.trim().length > QUALIFYING_ANSWER_NAME_MAX_LENGTH) {
                errors.push(`${place}: la primera línea de la respuesta (su nombre) admite hasta ${QUALIFYING_ANSWER_NAME_MAX_LENGTH} caracteres.`);
            }
            if (answer.length > QUALIFYING_ANSWER_MAX_LENGTH) {
                errors.push(`${place}: la respuesta admite hasta ${QUALIFYING_ANSWER_MAX_LENGTH} caracteres en total.`);
            }
        }
        checkProduct(`Pregunta "${label}", «Después de su respuesta»`, question.completionRelatedProductName,
            question.answerKind === "free_text" && !question.nextQuestionKey && question.completionOutcome === "handoff");
        checkProduct(`Pregunta "${label}", «Si no responde ninguna opción clara»`, question.fallbackRelatedProductName,
            !question.isRequired && question.fallbackOutcome === "handoff");
    });

    errors.push(...validateQualifyingLocations(tree, context.objective ?? null));
    return errors;
};

const consequenceOf = (option: QualifyingOption, numberOf: Map<string, number>): string => {
    if (option.outcome === "disqualify") {
        // Antes decía "explica con amabilidad que no aplica", texto libre: el
        // modelo improvisaba una despedida distinta cada vez y se saltaba la
        // plantilla que el negocio sí puede editar. Ahora apunta a la plantilla
        // real, que es la misma que usa cualquier otra consulta fuera de alcance.
        return "DESCALIFICA: responde con PLANTILLA_NO_APLICA, no ofrezcas agenda y no pidas datos, sede, fecha ni hora.";
    }
    if (option.outcome === "qualify") return "CALIFICA: permite avanzar a agenda";
    if (option.outcome === "handoff" || option.outcome === "end_branch") return "DERIVA A HUMANO: no agendes automáticamente";
    const target = option.nextQuestionKey ? numberOf.get(option.nextQuestionKey) : undefined;
    return target ? `ir a P${target}` : "DERIVA A HUMANO";
};

const LISTING_INDENT = " ".repeat(9);

/**
 * Una alternativa en la lista numerada del prompt. Una respuesta con saltos de línea mantiene sus líneas debajo del
 * número, y una sede lleva debajo sus datos completos (los mismos que recibe el cliente). Con una respuesta de una
 * sola línea y sin sede es exactamente la línea de siempre.
 */
const optionListing = (option: QualifyingOption, position: number): string[] => {
    const [first, ...rest] = option.label.trim().split(/\r?\n/);
    const lines = [`      ${position + 1}. ${first}`, ...rest.map((line) => `${LISTING_INDENT}${line.trim()}`)];
    if (isCompleteQualifyingLocation(option.location)) {
        lines.push(...formatLocationForCustomer(option.location).split("\n").map((line) => `${LISTING_INDENT}${line}`));
    }
    return lines;
};

/** El texto de una opción en una sola línea, para citarlo entre comillas. */
const inlineLabel = (option: QualifyingOption): string => option.label.trim().replace(/\s*\n\s*/g, " ");

/**
 * Qué hacer cuando la respuesta no encaja con ninguna opción.
 *
 * Esta es toda la diferencia entre una pregunta bloqueante y una que no lo es.
 * Las preguntas filtro son, por definición, previas al agendamiento — marcarlas
 * "obligatorias antes de agendar" no distinguía nada. Lo que de verdad hay que
 * decidir es si una respuesta fuera de lugar detiene el agendamiento o solo se
 * da por perdida.
 */
const noMatchArm = (question: QualifyingQuestion, hasOptions: boolean, numberOf: Map<string, number>): string => {
    // Etiquetas distintas por tipo: en una pregunta abierta no hay opciones con
    // las que "coincidir", y `tests/domain/qualifyingTree.test.mjs` cuenta las
    // salidas SIN COINCIDENCIA una por nodo con opciones.
    const label = hasOptions ? "SIN COINCIDENCIA" : "SIN RESPUESTA CLARA";
    if (question.isRequired) {
        const retry = hasOptions
            ? "vuelve a preguntar con empatía y menciona las alternativas sin numerarlas"
            : "vuelve a preguntar reformulando con otras palabras";
        return `    - ${label} -> ${retry}. Tras el segundo intento sin respuesta clara, DERIVA A HUMANO; no confundas una respuesta ambigua con «no aplica» ni permitas agenda.`;
    }
    // No bloqueante: NO se reformula ni se vuelve a preguntar. Una pregunta que
    // no bloquea y aun así insiste una vez es indistinguible de una bloqueante
    // para el cliente; la diferencia real entre los dos modos es justo esta.
    const target = question.fallbackQuestionKey ? numberOf.get(question.fallbackQuestionKey) : undefined;
    const fallback = question.fallbackOutcome === "continue" && target
        ? `ir a P${target}`
        : question.fallbackOutcome === "qualify" ? "CALIFICA"
        : question.fallbackOutcome === "disqualify" ? "NO APLICA"
        : "DERIVA A HUMANO";
    return `    - ${label} -> no insistas: sigue la flecha explícita «sin respuesta»: ${fallback}.`;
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
export const buildQualifyingTreeBlock = (
    tree: QualifyingTree,
    objective?: "appointments" | "meetings",
): string | null => {
    if (!tree.config.enabled || !tree.questions.length) return null;

    const ordered = orderQualifyingQuestions(tree.questions);
    const numberOf = new Map(ordered.map((question, index) => [question.nodeKey, index + 1]));
    const objectiveNoun = objective === "meetings" ? "reunión" : objective === "appointments" ? "cita" : "cita o reunión";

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
        "- PRIORIDAD: responde primero una consulta factual con el catálogo. Después pide, uno por uno, los datos configurados AL INICIO; solo un bloqueo temprano explícito pausa el avance comercial. Si el usuario pide cotización, asesoría, recomendación o agenda, o acepta avanzar, inicia P1 y completa su rama ANTES de ofrecer horarios o reservar.",
        "- Empieza siempre por P1 y avanza solo por la transición que corresponda a lo que respondió el usuario.",
        "- TONO COMERCIAL: conversa como un asesor amable y claro. Ayuda a elegir sin presionar; si pregunta por precio, cobertura u objeta el costo, responde primero con lo confirmado en el catálogo y retoma la pregunta pendiente. No inventes precios, requisitos ni promesas.",
        "- CÓMO PRESENTAR UNA PREGUNTA CON OPCIONES: integra las alternativas en una frase natural (por ejemplo: «¿Sería para ti, tu pareja o tu familia?»). Si son muchas, usa viñetas sin números. Nunca digas «responde con el número o el nombre de la opción», «opción 1» ni lenguaje de formulario. Una pregunta por mensaje.",
        "- CÓMO LEER LA RESPUESTA: vale por igual el número («2», «la 2», «opción 2»), el texto exacto de la opción, una abreviatura, un sinónimo o una frase que exprese esa intención. Elige la opción por lo que el usuario quiso decir, no por coincidencia literal de palabras. Un número que no exista en la lista se trata como SIN COINCIDENCIA.",
        "- Nunca inventes opciones que no estén en la lista de esa pregunta, ni mezcles opciones de preguntas distintas.",
        "- No repitas una pregunta ya respondida en esta conversación. No adelantes preguntas de otra rama. Si el usuario ya expresó espontáneamente lo que pregunta un nodo, dalo por respondido y no lo repitas.",
        "- CALIFICA permite avanzar a los datos y la agenda. DERIVA A HUMANO detiene la agenda automática. NO APLICA cierra sin reserva. Un FIN DE RAMA heredado se deriva a humano hasta que el negocio lo revise.",
        // DEFINICION_OPERATIVA_SQL_v2.0.md §9: la plantilla de calificación es
        // recomendada, no obligatoria a nivel de negocio, pero cuando el árbol
        // existe y el lead califica, este es el punto donde debe usarse — antes
        // de seguir pidiendo datos, sede, fecha u hora. La etiqueta interesado
        // NO se aplica al enviarla (ver PLANTILLA_LEAD_CALIFICADO en
        // bre-matcher.ts): se activa en el turno siguiente si el usuario acepta
        // avanzar, con las mismas plantillas que ya lo hacen (p. ej.
        // PLANTILLA_DATOS_CITA/PLANTILLA_MOSTRAR_HORARIOS).
        `- Solo una salida CALIFICA validada por el motor califica al lead. Entonces usa PLANTILLA_LEAD_CALIFICADO y propone coordinar la ${objectiveNoun}; no apliques una etiqueta SQL solo por mostrar esa plantilla.`,
        // MEDIDO 2026-08-25 (Coriesgos): tras enviar PLANTILLA_LEAD_CALIFICADO,
        // "sí, quiero agendar" volvía a mostrar P1 en vez de seguir con datos,
        // sede, fecha u hora — el árbol ya estaba completo (FIN DE RAMA) pero el
        // modelo lo re-recorría igual, aparentemente confundiendo "aceptar
        // avanzar" con la regla de OTRO AGENDAMIENTO de abajo (que solo aplica
        // tras una cita/reunión ya CONFIRMADA, no tras una simple calificación).
        "- CUANDO EL USUARIO ACEPTA AVANZAR TRAS PLANTILLA_LEAD_CALIFICADO: el árbol de esta solicitud YA está completo. No vuelvas a P1; continúa con los datos del lead, la sede, la fecha y la hora.",
        "- Las preguntas marcadas BLOQUEANTE detienen el agendamiento SOLO si llegaste a ellas: si es el caso y no tienes una respuesta válida, no pidas fecha ni hora y no confirmes hasta obtenerla. Las que no lo son nunca detienen nada.",
        // Encontrado probando en vivo: ante una pregunta BLOQUEANTE con una
        // respuesta que no encajaba, el modelo la trataba como "consulta fuera
        // del negocio" y se despedía en el PRIMER intento, sin reformular ni
        // insistir dos veces como manda esta misma regla. Reforzado aquí (el
        // bloque que el modelo lee con más atención sobre este tema) y también
        // en la plantilla de "fuera del negocio" y en el ORDEN FINAL — la
        // repetición en varios puntos es deliberada, no redundancia sobrante.
        "- UNA RESPUESTA QUE NO ENCAJA CON UNA PREGUNTA BLOQUEANTE NO SIGNIFICA «NO APLICA». Reformula una vez y, tras el segundo intento fallido, deriva a humano sin reservar.",
        // Sin esta regla, tras confirmar una cita el modelo daba por hechas las
        // respuestas de la anterior y agendaba la segunda a ciegas.
        "- OTRO AGENDAMIENTO EN LA MISMA CONVERSACIÓN: si ya se confirmó una cita o reunión y el usuario pide agendar OTRA, vuelve a recorrer el árbol desde P1 para esa nueva solicitud. Las respuestas anteriores pertenecen a la cita ya confirmada y no se reutilizan.",
        "- Sin tope de preguntas por conversación: sigue únicamente las transiciones de la rama elegida hasta CALIFICA, DERIVA A HUMANO o NO APLICA. Nunca saltes a agenda por haber hecho cierto número de preguntas ni preguntes nodos de otras ramas.",
        ...(ordered.some((question) => question.options.some((option) => isCompleteQualifyingLocation(option.location)))
            ? ["- SEDES: la alternativa que lleva debajo Nombre, Ubicación, Horario de atención (y, si existen, Google maps y Referencias) es una sede. Cuando el cliente la elija o la pida, envíale esos datos tal cual, un dato por línea, sin resumirlos ni cambiar el horario. No inventes sedes ni horarios."]
            : []),
    ].join("\n");

    const nodes = ordered.map((question, index) => {
        const number = index + 1;
        const lines: string[] = [];
        lines.push(`P${number}. ${question.question.trim()}${question.isRequired ? "   [BLOQUEANTE]" : ""}`);

        if (question.answerKind === "free_text") {
            lines.push("    Tipo de respuesta: libre. NO le muestres ninguna lista de opciones: deja que conteste con sus propias palabras.");
            if (question.captureVariable) {
                lines.push(`    Guarda la respuesta del usuario en: ${question.captureVariable}`);
            }
            const target = question.nextQuestionKey ? numberOf.get(question.nextQuestionKey) : undefined;
            const result = question.completionOutcome === "qualify" ? "CALIFICA" : question.completionOutcome === "disqualify" ? "NO APLICA" : "DERIVA A HUMANO";
            lines.push(`    - Acepta una respuesta clara y pertinente; un número suelto no responde una solicitud de datos libres. Luego ${target ? `continúa en P${target}` : result}.`);
            lines.push(noMatchArm(question, false, numberOf));
            return lines.join("\n");
        }

        const multi = question.answerKind === "multi_choice";
        lines.push(multi
            // MEDIDO 2026-08-25 (Coriesgos): un usuario que respondía "1" a
            // secas (sin coma) a esta pregunta no era reconocido — el modelo
            // repetía la lista en vez de aceptarlo como "solo la opción 1".
            // "Puede elegir varias" hacía sonar la coma como obligatoria; la
            // regla general de más arriba (CÓMO LEER LA RESPUESTA) ya cubre
            // un número suelto, pero aquí compite con esa frase y perdía.
            ? "    Tipo de respuesta: puede elegir VARIAS opciones a la vez. Aclara de forma natural que puede mencionar más de una; acepta también un solo número si el cliente lo escribe espontáneamente, sin pedirle que use números."
            : "    Tipo de respuesta: UNA sola opción.");
        lines.push("    Alternativas internas, en este orden. Preséntalas en una frase o con viñetas SIN números:");
        const options = sortByOrder(question.options);
        options.forEach((option, position) => {
            lines.push(...optionListing(option, position));
        });

        lines.push("    Transiciones:");
        options.forEach((option, position) => {
            const capture = option.captureVariable
                ? ` -> ${option.captureVariable} = "${(option.captureValue || "").trim()}"`
                : "";
            lines.push(`    - Si responde «${position + 1}» o «${inlineLabel(option)}»${capture} -> ${consequenceOf(option, numberOf)}`);
        });

        if (multi) {
            // Una respuesta múltiple puede activar transiciones incompatibles.
            // Sin reglas explícitas el modelo elige una al azar, y descartar un
            // lead que además marcó algo válido es el peor de los desenlaces.
            if (options.some((option) => option.captureVariable)) {
                lines.push("    - Si elige VARIAS opciones: guarda la captura de TODAS las elegidas, separadas por \", \".");
            }
            lines.push("    - Si las opciones elegidas llevan a destinos distintos, pregunta cuál atender primero. Guarda todas las elecciones; nunca elijas una rama por el orden del editor.");
        }
        // Sin salida explícita para lo inesperado, los modelos entran en bucle
        // repitiendo la misma pregunta.
        lines.push(noMatchArm(question, true, numberOf));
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
                ? ` Solo puede tomar estos valores: ${[...entry.values].map((value) => `"${value}"`).join(", ")}`
                    + " — copiados exactamente así. Si el usuario eligió varias opciones, únelos con \", \"."
                    + " Si ninguno aplica, déjala vacía; no la inventes."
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
        "Solo CALIFICA habilita la agenda automática; DERIVA A HUMANO y NO APLICA la bloquean.",
    ].join("\n"));

    return parts.join("\n\n");
};

/**
 * La pregunta con sus respuestas tal como las lee el cliente: el texto, y debajo cada opción numerada (o con viñeta).
 * Una respuesta con saltos de línea los conserva y una sede lleva debajo sus datos completos: Nombre, Ubicación,
 * Horario de atención, Google maps y Referencias. Es lo que muestra la vista previa de la pantalla. Una pregunta
 * abierta no lleva opciones.
 */
export const renderQualifyingQuestionForCustomer = (
    question: QualifyingQuestion,
    style: "numbered" | "bullets" = "numbered",
): string => {
    const text = question.question.trim();
    if (question.answerKind === "free_text") return text;
    const blocks = sortByOrder(question.options).map((option, position) => {
        const [first, ...rest] = option.label.trim().split(/\r?\n/);
        const lines = [`${style === "numbered" ? `${position + 1}. ` : "• "}${first}`, ...rest.map((line) => line.trim())];
        if (isCompleteQualifyingLocation(option.location)) lines.push(...formatLocationForCustomer(option.location).split("\n"));
        return lines;
    });
    // Con una sede o una respuesta de varias líneas, una línea en blanco separa cada opción.
    const roomy = blocks.some((lines) => lines.length > 1);
    return `${text}\n\n${blocks.map((lines) => lines.join("\n")).join(roomy ? "\n\n" : "\n")}`;
};
