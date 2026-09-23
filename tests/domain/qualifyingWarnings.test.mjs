/**
 * Numeración real y avisos preventivos del árbol de preguntas filtro.
 *
 * El caso que motiva este archivo: el editor numeraba las preguntas por su
 * posición en la lista, pero el prompt las numera por recorrido desde la raíz
 * (BFS) — cuando el árbol se ramifica, esos dos órdenes NO coinciden, y el
 * negocio configuraba el tope creyendo que cortaba en un punto cuando cortaba
 * en otro. `qualifyingQuestionNumbering` debe devolver siempre el número REAL
 * (el mismo que compila `buildQualifyingTreeBlock`), nunca la posición en el
 * array.
 *
 * `collectQualifyingWarnings` son avisos, nunca errores: ninguno de estos
 * casos debe aparecer en `validateQualifyingTree`.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { qualifyingQuestionNumbering, collectQualifyingWarnings } = jiti("../../src/domain/bre/qualifyingWarnings.ts");
const { validateQualifyingTree } = jiti("../../src/domain/bre/qualifyingTree.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const option = (overrides = {}) => ({
    optionKey: "op",
    label: "Opción",
    outcome: "end_branch",
    ...overrides,
});

const question = (overrides = {}) => ({
    nodeKey: "q",
    question: "¿Pregunta?",
    isRoot: false,
    isRequired: false,
    answerKind: "single_choice",
    options: [option({ optionKey: "a", label: "A" }), option({ optionKey: "b", label: "B" })],
    ...overrides,
});

// ---------------------------------------------------------------------------
// Numeración: el orden de la lista NO es el orden real del prompt.
// ---------------------------------------------------------------------------

test("la numeración sigue el recorrido real (BFS), no la posición en el array", () => {
    // Orden del array: root, second, third — pero la raíz enlaza PRIMERO a
    // "third" y DESPUÉS a "second", así que el prompt (y por tanto el número
    // real) visita third antes que second.
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({
                nodeKey: "root", isRoot: true,
                options: [
                    option({ optionKey: "a", label: "A", outcome: "continue", nextQuestionKey: "third" }),
                    option({ optionKey: "b", label: "B", outcome: "continue", nextQuestionKey: "second" }),
                ],
            }),
            question({ nodeKey: "second" }),
            question({ nodeKey: "third" }),
        ],
    };
    const numbering = qualifyingQuestionNumbering(tree.questions);
    assert.equal(numbering.root.number, 1);
    assert.equal(numbering.third.number, 2, "third es la 2da en el recorrido real, aunque esté 3ra en el array");
    assert.equal(numbering.second.number, 3, "second es la 3ra en el recorrido real, aunque esté 2da en el array");
    assert.ok(numbering.root.reachable && numbering.second.reachable && numbering.third.reachable);
});

test("una pregunta sin camino desde la raíz queda marcada como no alcanzable", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({ nodeKey: "root", isRoot: true }),
            question({ nodeKey: "huerfana" }),
        ],
    };
    const numbering = qualifyingQuestionNumbering(tree.questions);
    assert.equal(numbering.root.reachable, true);
    assert.equal(numbering.huerfana.reachable, false);
});

// ---------------------------------------------------------------------------
// Aviso 1: bloqueante que el tope nunca deja alcanzar.
// ---------------------------------------------------------------------------

test("bloqueante fuera del alcance del tope genera aviso", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 1, askAllQuestions: false },
        questions: [
            question({
                nodeKey: "p1", isRoot: true,
                options: [
                    option({ optionKey: "a", label: "A", outcome: "continue", nextQuestionKey: "p2" }),
                    option({ optionKey: "b", label: "B", outcome: "end_branch" }),
                ],
            }),
            question({
                nodeKey: "p2",
                options: [
                    option({ optionKey: "a", label: "A", outcome: "continue", nextQuestionKey: "p3" }),
                    option({ optionKey: "b", label: "B", outcome: "end_branch" }),
                ],
            }),
            question({ nodeKey: "p3", isRequired: true }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    const found = warnings.find((warning) => warning.id === "unreachable-required:p3");
    assert.ok(found, "debe avisar que p3 (bloqueante) nunca se alcanza con tope=1");
    assert.match(found.message, /P3/);
    assert.deepEqual(validateQualifyingTree(tree), [], "esto es válido para guardar: es un aviso, no un error");
});

test("con 'responder todas' el aviso de bloqueante inalcanzable no aplica", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 1, askAllQuestions: true },
        questions: [
            question({
                nodeKey: "p1", isRoot: true,
                options: [
                    option({ optionKey: "a", label: "A", outcome: "continue", nextQuestionKey: "p2" }),
                    option({ optionKey: "b", label: "B", outcome: "end_branch" }),
                ],
            }),
            question({
                nodeKey: "p2",
                options: [
                    option({ optionKey: "a", label: "A", outcome: "continue", nextQuestionKey: "p3" }),
                    option({ optionKey: "b", label: "B", outcome: "end_branch" }),
                ],
            }),
            question({ nodeKey: "p3", isRequired: true }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    assert.ok(!warnings.some((warning) => warning.id.startsWith("unreachable-required")));
    assert.ok(!warnings.some((warning) => warning.id === "branch-longer-than-cap"));
});

// ---------------------------------------------------------------------------
// Aviso 2: alguna rama es más profunda que el tope.
// ---------------------------------------------------------------------------

test("rama más larga que el tope genera aviso, sin preguntas bloqueantes de por medio", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 1, askAllQuestions: false },
        questions: [
            question({
                nodeKey: "p1", isRoot: true,
                options: [
                    option({ optionKey: "a", label: "A", outcome: "continue", nextQuestionKey: "p2" }),
                    option({ optionKey: "b", label: "B", outcome: "end_branch" }),
                ],
            }),
            question({ nodeKey: "p2" }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    const found = warnings.find((warning) => warning.id === "branch-longer-than-cap");
    assert.ok(found, "el árbol tiene 2 niveles pero el tope es 1");
    assert.deepEqual(validateQualifyingTree(tree), []);
    assert.ok(!warnings.some((warning) => warning.id.startsWith("unreachable-required")), "ninguna pregunta es bloqueante aquí");
});

// ---------------------------------------------------------------------------
// Aviso 3: pregunta abierta sin variable donde guardar.
// ---------------------------------------------------------------------------

test("pregunta de texto libre sin captureVariable genera aviso", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({ nodeKey: "p1", isRoot: true, answerKind: "free_text", options: [], captureVariable: null }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    assert.ok(warnings.some((warning) => warning.id === "free-text-no-capture:p1"));
});

test("pregunta de texto libre CON captureVariable no genera ese aviso", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({ nodeKey: "p1", isRoot: true, answerKind: "free_text", options: [], captureVariable: "necesidad_principal" }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    assert.ok(!warnings.some((warning) => warning.id === "free-text-no-capture:p1"));
});

// ---------------------------------------------------------------------------
// Aviso 4: dos opciones con el mismo texto.
// ---------------------------------------------------------------------------

test("dos opciones con el mismo texto (aunque difieran en mayúsculas/espacios) generan aviso", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({
                nodeKey: "p1", isRoot: true,
                options: [
                    option({ optionKey: "a", label: "Sí" }),
                    option({ optionKey: "b", label: " sí " }),
                ],
            }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    const found = warnings.find((warning) => warning.id === "duplicate-option-label:p1");
    assert.ok(found);
    assert.match(found.message, /sí/i);
});

// ---------------------------------------------------------------------------
// Aviso 5: captura a una variable que no se persiste.
// ---------------------------------------------------------------------------

test("captura a lead_clasificacion (no persistida) genera aviso", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({
                nodeKey: "p1", isRoot: true,
                options: [option({ optionKey: "a", label: "A", captureVariable: "lead_clasificacion", captureValue: "C" })],
            }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    const found = warnings.find((warning) => warning.id === "capture-not-persisted:p1:lead_clasificacion");
    assert.ok(found);
});

test("captura a producto_interes (sí persistida) no genera ese aviso", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            question({
                nodeKey: "p1", isRoot: true,
                options: [option({ optionKey: "a", label: "A", captureVariable: "producto_interes", captureValue: "SUV" })],
            }),
        ],
    };
    const warnings = collectQualifyingWarnings(tree);
    assert.ok(!warnings.some((warning) => warning.id.startsWith("capture-not-persisted")));
});

// ---------------------------------------------------------------------------
// Casos borde.
// ---------------------------------------------------------------------------

test("árbol desactivado no produce avisos", () => {
    const tree = {
        config: { enabled: false, maxQuestionsPerConversation: 1 },
        questions: [question({ nodeKey: "p1", isRoot: true, isRequired: true })],
    };
    assert.deepEqual(collectQualifyingWarnings(tree), []);
});

test("árbol activado sin preguntas no produce avisos", () => {
    const tree = { config: { enabled: true, maxQuestionsPerConversation: 1 }, questions: [] };
    assert.deepEqual(collectQualifyingWarnings(tree), []);
});

test("sin raíz, collectQualifyingWarnings no revienta (los chequeos de alcance simplemente no aplican)", () => {
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [question({ nodeKey: "p1", isRoot: false, isRequired: true })],
    };
    assert.doesNotThrow(() => collectQualifyingWarnings(tree));
});
