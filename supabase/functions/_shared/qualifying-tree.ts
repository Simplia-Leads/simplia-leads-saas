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
    displayOrder?: number;
    options: QualifyingOption[];
}

export interface QualifyingConfig {
    enabled: boolean;
    maxQuestionsPerConversation: number;
    /**
     * "Responder todas": recorre el árbol entero por el camino que toque, sin
     * techo. Es un booleano y no un número mágico porque el negocio añade y
     * quita preguntas después de elegirlo: guardar el conteo del momento
     * dejaría el tope desfasado en silencio en cuanto añadiera una pregunta.
     */
    askAllQuestions?: boolean;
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
    config: { enabled: false, maxQuestionsPerConversation: 3, askAllQuestions: false },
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

/**
 * Tope efectivo: "responder todas" equivale al número de preguntas del árbol.
 * Se resuelve aquí y no en la UI para que el prompt y la validación lean el
 * mismo número.
 */
export const effectiveMaxQuestions = (tree: QualifyingTree): number => {
    if (tree.config.askAllQuestions) return Math.max(tree.questions.length, 1);
    return tree.config.maxQuestionsPerConversation;
};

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

    // Con "responder todas" el número guardado deja de mandar: el tope es el
    // árbol entero, así que un valor viejo fuera de rango no debe bloquear.
    if (!config.askAllQuestions
        && (config.maxQuestionsPerConversation < 1 || config.maxQuestionsPerConversation > QUALIFYING_MAX_NODES)) {
        errors.push(`El máximo de preguntas por conversación debe estar entre 1 y ${QUALIFYING_MAX_NODES}.`);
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
            if (option.captureVariable && !option.captureValue?.trim()) {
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
        // Antes decía "explica con amabilidad que no aplica", texto libre: el
        // modelo improvisaba una despedida distinta cada vez y se saltaba la
        // plantilla que el negocio sí puede editar. Ahora apunta a la plantilla
        // real, que es la misma que usa cualquier otra consulta fuera de alcance.
        return "DESCALIFICA: responde con PLANTILLA_NO_APLICA, no ofrezcas agenda y no pidas datos, sede, fecha ni hora.";
    }
    if (option.outcome === "end_branch") return "FIN DE RAMA";
    const target = option.nextQuestionKey ? numberOf.get(option.nextQuestionKey) : undefined;
    return target ? `ir a P${target}` : "FIN DE RAMA";
};

/**
 * Qué hacer cuando la respuesta no encaja con ninguna opción.
 *
 * Esta es toda la diferencia entre una pregunta bloqueante y una que no lo es.
 * Las preguntas filtro son, por definición, previas al agendamiento — marcarlas
 * "obligatorias antes de agendar" no distinguía nada. Lo que de verdad hay que
 * decidir es si una respuesta fuera de lugar detiene el agendamiento o solo se
 * da por perdida.
 */
const noMatchArm = (isRequired: boolean, hasOptions: boolean): string => {
    // Etiquetas distintas por tipo: en una pregunta abierta no hay opciones con
    // las que "coincidir", y `tests/domain/qualifyingTree.test.mjs` cuenta las
    // salidas SIN COINCIDENCIA una por nodo con opciones.
    const label = hasOptions ? "SIN COINCIDENCIA" : "SIN RESPUESTA CLARA";
    if (isRequired) {
        const retry = hasOptions
            ? "vuelve a preguntar reformulando y repite la lista numerada"
            : "vuelve a preguntar reformulando con otras palabras";
        return `    - ${label} -> ${retry}. Esta pregunta es BLOQUEANTE: no pidas datos del lead, sede, fecha ni hora, y no confirmes, mientras no obtengas una respuesta válida. Esta regla manda sobre cualquier plantilla genérica de "consulta fuera del negocio": una respuesta ajena a esta pregunta NO es, por sí sola, motivo para despedirte ni para usar PLANTILLA_NO_APLICA. Solo si tras dos intentos el usuario deja claro que ninguna opción le sirve o que no va a responder, usa PLANTILLA_NO_APLICA y no ofrezcas agenda.`;
    }
    // No bloqueante: NO se reformula ni se vuelve a preguntar. Una pregunta que
    // no bloquea y aun así insiste una vez es indistinguible de una bloqueante
    // para el cliente; la diferencia real entre los dos modos es justo esta.
    return `    - ${label} -> no insistas ni reformules: da la pregunta por no respondida ahora mismo y continúa con el flujo normal de agendamiento (FIN DE RAMA).`;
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
    const askAll = Boolean(tree.config.askAllQuestions);
    const maxQuestions = effectiveMaxQuestions(tree);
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
        "- PRIORIDAD: mientras quede una pregunta de este árbol por hacer, va ANTES que pedir datos del lead, sede, fecha u hora. Si te faltan datos Y te falta una pregunta del árbol, haz primero la pregunta del árbol y pide los datos después.",
        "- Empieza siempre por P1 y avanza solo por la transición que corresponda a lo que respondió el usuario.",
        // El bloque decía "nunca muestres las opciones como un menú numerado" y
        // dejaba al modelo redactar la pregunta a su manera: cada corrida
        // enumeraba distinto (o no enumeraba) y el usuario no tenía forma barata
        // de contestar. Con la lista numerada, responder es escribir un número.
        "- CÓMO PRESENTAR UNA PREGUNTA CON OPCIONES: escribe la pregunta y debajo la lista de opciones NUMERADA (1., 2., 3., …), una opción por línea, en el mismo orden y con el mismo texto que aparecen aquí. Cierra invitándole a responder con el número o con el nombre de la opción.",
        "- CÓMO LEER LA RESPUESTA: vale por igual el número («2», «la 2», «opción 2»), el texto exacto de la opción, una abreviatura, un sinónimo o una frase que exprese esa intención. Elige la opción por lo que el usuario quiso decir, no por coincidencia literal de palabras. Un número que no exista en la lista se trata como SIN COINCIDENCIA.",
        "- Nunca inventes opciones que no estén en la lista de esa pregunta, ni mezcles opciones de preguntas distintas.",
        "- No repitas una pregunta ya respondida en esta conversación. No adelantes preguntas de otra rama. Si el usuario ya expresó espontáneamente lo que pregunta un nodo, dalo por respondido y no lo repitas.",
        "- Cuando una transición diga FIN DE RAMA, deja de preguntar y continúa con el flujo normal de agendamiento.",
        // DEFINICION_OPERATIVA_SQL_v1.0.md §9: la plantilla de calificación es
        // recomendada, no obligatoria a nivel de negocio, pero cuando el árbol
        // existe y el lead califica, este es el punto donde debe usarse — antes
        // de seguir pidiendo datos, sede, fecha u hora. La etiqueta interesado
        // NO se aplica al enviarla (ver PLANTILLA_LEAD_CALIFICADO en
        // bre-matcher.ts): se activa en el turno siguiente si el usuario acepta
        // avanzar, con las mismas plantillas que ya lo hacen (p. ej.
        // PLANTILLA_DATOS_CITA/PLANTILLA_MOSTRAR_HORARIOS).
        `- Si llegaste a un FIN DE RAMA sin haber pasado por DESCALIFICA (el lead califica), usa PLANTILLA_LEAD_CALIFICADO antes de continuar con datos del lead, sede, fecha u hora: confirma que puede encajar y propone coordinar la ${objectiveNoun} antes de pedir más información. No apliques la etiqueta interesado solo por enviarla — se activa en el turno siguiente si el usuario acepta avanzar.`,
        // MEDIDO 2026-08-25 (Coriesgos): tras enviar PLANTILLA_LEAD_CALIFICADO,
        // "sí, quiero agendar" volvía a mostrar P1 en vez de seguir con datos,
        // sede, fecha u hora — el árbol ya estaba completo (FIN DE RAMA) pero el
        // modelo lo re-recorría igual, aparentemente confundiendo "aceptar
        // avanzar" con la regla de OTRO AGENDAMIENTO de abajo (que solo aplica
        // tras una cita/reunión ya CONFIRMADA, no tras una simple calificación).
        "- CUANDO EL USUARIO ACEPTA AVANZAR TRAS PLANTILLA_LEAD_CALIFICADO: el árbol de esta solicitud YA está completo (llegaste a FIN DE RAMA). No vuelvas a P1 ni repitas ninguna pregunta del árbol — continúa directo con los datos del lead, la sede, la fecha y la hora.",
        "- Las preguntas marcadas BLOQUEANTE detienen el agendamiento SOLO si llegaste a ellas: si es el caso y no tienes una respuesta válida, no pidas fecha ni hora y no confirmes hasta obtenerla. Las que no lo son nunca detienen nada.",
        // Encontrado probando en vivo: ante una pregunta BLOQUEANTE con una
        // respuesta que no encajaba, el modelo la trataba como "consulta fuera
        // del negocio" y se despedía en el PRIMER intento, sin reformular ni
        // insistir dos veces como manda esta misma regla. Reforzado aquí (el
        // bloque que el modelo lee con más atención sobre este tema) y también
        // en la plantilla de "fuera del negocio" y en el ORDEN FINAL — la
        // repetición en varios puntos es deliberada, no redundancia sobrante.
        "- UNA RESPUESTA QUE NO ENCAJA CON UNA PREGUNTA BLOQUEANTE NO ES, POR SÍ SOLA, UNA CONSULTA FUERA DEL NEGOCIO. No la ignores ni te despidas: es el caso SIN COINCIDENCIA de esa pregunta. Reformula y repite sus opciones; solo tras el SEGUNDO intento fallido de esa misma pregunta puedes cerrar la conversación.",
        // Sin esta regla, tras confirmar una cita el modelo daba por hechas las
        // respuestas de la anterior y agendaba la segunda a ciegas.
        "- OTRO AGENDAMIENTO EN LA MISMA CONVERSACIÓN: si ya se confirmó una cita o reunión y el usuario pide agendar OTRA, vuelve a recorrer el árbol desde P1 para esa nueva solicitud. Las respuestas anteriores pertenecen a la cita ya confirmada y no se reutilizan; el tope de preguntas vuelve a contar desde cero.",
        askAll
            ? "- Sin tope de preguntas: recorre el árbol completo por el camino que corresponda hasta llegar a un FIN DE RAMA."
            : `- Máximo ${maxQuestions} ${maxQuestions === 1 ? "pregunta" : "preguntas"} de este árbol por agendamiento. Si ya las hiciste, continúa con el flujo aunque queden ramas sin recorrer.`,
        // El tope y el bloqueo se contradecían: un nodo BLOQUEANTE al que el
        // tope impide llegar dejaría la conversación colgada para siempre.
        "- El tope limita cuántas preguntas haces, no cuáles bloquean: si el tope te impide hacer una pregunta, esa pregunta ya no bloquea nada.",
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
            lines.push(`    - Acepta la respuesta tal como la dé, siempre que tenga que ver con lo que se pregunta, y ${target ? `continúa en P${target}` : "termina la rama"}.`);
            lines.push(noMatchArm(question.isRequired, false));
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
            ? "    Tipo de respuesta: puede elegir VARIAS opciones a la vez, pero UN SOLO número sin coma («1») también es una respuesta completa y válida: significa que eligió solo esa opción. Al hacer la pregunta dile explícitamente que puede escoger más de una (por ejemplo: «puede elegir varias, indíqueme los números separados por comas»)."
            : "    Tipo de respuesta: UNA sola opción.");
        lines.push("    Muéstrale esta lista tal cual, numerada y en este orden:");
        const options = sortByOrder(question.options);
        options.forEach((option, position) => {
            lines.push(`      ${position + 1}. ${option.label.trim()}`);
        });

        lines.push("    Transiciones:");
        options.forEach((option, position) => {
            const capture = option.captureVariable
                ? ` -> ${option.captureVariable} = "${(option.captureValue || "").trim()}"`
                : "";
            lines.push(`    - Si responde «${position + 1}» o «${option.label.trim()}»${capture} -> ${consequenceOf(option, numberOf)}`);
        });

        if (multi) {
            // Una respuesta múltiple puede activar transiciones incompatibles.
            // Sin reglas explícitas el modelo elige una al azar, y descartar un
            // lead que además marcó algo válido es el peor de los desenlaces.
            if (options.some((option) => option.captureVariable)) {
                lines.push("    - Si elige VARIAS opciones: guarda la captura de TODAS las elegidas, separadas por \", \".");
            }
            lines.push("    - Si las opciones elegidas llevan a destinos distintos, aplica la transición de la que aparezca PRIMERO en esta lista.");
            lines.push("    - Solo DESCALIFICA si TODAS las opciones elegidas descalifican: si al menos una no descalifica, continúa por esa.");
        }
        // Sin salida explícita para lo inesperado, los modelos entran en bucle
        // repitiendo la misma pregunta.
        lines.push(noMatchArm(question.isRequired, true));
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
        "Un FIN DE RAMA cierra solo el árbol: el agendamiento continúa normalmente después.",
    ].join("\n"));

    return parts.join("\n\n");
};
