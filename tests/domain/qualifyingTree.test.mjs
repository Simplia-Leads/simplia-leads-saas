/**
 * Árbol de preguntas filtro: validación y render del bloque de prompt.
 *
 * Lo que se protege aquí es sobre todo el CONTRATO DEL PROMPT, porque es lo que
 * un modelo tiene que recorrer sin equivocarse:
 * - desactivado ⇒ el bloque NO existe (es lo que hace posible "sin preguntas
 *   filtro" en los dos objetivos; un bloque que diga "no hay filtros" gastaría
 *   tokens y ensuciaría el diff de publicación),
 * - todo nodo con opciones tiene salida SIN COINCIDENCIA (sin escape explícito
 *   los modelos entran en bucle repitiendo la pregunta),
 * - las capturas se escriben como literales cerrados, para que el extractor de
 *   n8n tenga una cadena exacta que buscar.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    buildQualifyingTreeBlock,
    validateQualifyingTree,
    orderQualifyingQuestions,
    qualifyingTreeDepth,
    findQualifyingCycles,
    emptyQualifyingTree,
    slugifyNodeKey,
} = jiti("../../src/domain/bre/qualifyingTree.ts");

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
    outcome: "handoff",
    ...overrides,
});

/** Árbol realista: concesionaria con dos ramas y una descalificación. */
const arbolConcesionaria = () => ({
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [
        {
            nodeKey: "tipo_vehiculo",
            question: "¿Qué tipo de vehículo estás buscando?",
            isRoot: true,
            isRequired: true,
            answerKind: "single_choice",
            displayOrder: 0,
            options: [
                option({
                    optionKey: "suv", label: "SUV", outcome: "continue", nextQuestionKey: "presupuesto",
                    captureVariable: "producto_interes", captureValue: "SUV",
                }),
                option({
                    optionKey: "sedan", label: "Sedán", outcome: "continue", nextQuestionKey: "presupuesto",
                    captureVariable: "producto_interes", captureValue: "Sedán",
                }),
            ],
        },
        {
            nodeKey: "presupuesto",
            question: "¿Cuál es tu presupuesto aproximado?",
            isRoot: false,
            isRequired: false,
            fallbackOutcome: "handoff",
            answerKind: "single_choice",
            displayOrder: 1,
            options: [
                option({ optionKey: "alto", label: "Más de 30.000", outcome: "qualify" }),
                option({ optionKey: "bajo", label: "Menos de 5.000", outcome: "disqualify" }),
            ],
        },
    ],
});

test("desactivado no produce bloque de prompt", () => {
    assert.equal(buildQualifyingTreeBlock(emptyQualifyingTree()), null);
});

test("activado pero sin preguntas tampoco produce bloque", () => {
    const tree = { config: { enabled: true, maxQuestionsPerConversation: 3 }, questions: [] };
    assert.equal(buildQualifyingTreeBlock(tree), null);
});

test("activado sin preguntas es un error de configuración", () => {
    const tree = { config: { enabled: true, maxQuestionsPerConversation: 3 }, questions: [] };
    const errors = validateQualifyingTree(tree);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /al menos una pregunta/);
});

test("desactivado no valida el árbol: es una respuesta completa", () => {
    const tree = arbolConcesionaria();
    tree.config.enabled = false;
    tree.questions = [];
    assert.deepEqual(validateQualifyingTree(tree), []);
});

test("un árbol válido no reporta errores", () => {
    assert.deepEqual(validateQualifyingTree(arbolConcesionaria()), []);
});

test("el bloque numera desde la raíz y conserva el orden configurado", () => {
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /P1\. ¿Qué tipo de vehículo/);
    assert.match(block, /P2\. ¿Cuál es tu presupuesto/);
    assert.match(block, /-> ir a P2/);
});

test("toda pregunta con opciones ofrece salida SIN COINCIDENCIA", () => {
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    const preguntas = (block.match(/^P\d+\./gm) || []).length;
    // Solo los brazos de cada nodo: el preámbulo también nombra SIN COINCIDENCIA
    // al explicar cómo se usa el árbol, y eso no es una salida.
    const salidas = (block.match(/^ {4}- SIN COINCIDENCIA/gm) || []).length;
    assert.equal(preguntas, 2);
    assert.equal(salidas, 2, "sin escape explícito el modelo repite la pregunta en bucle");
});

test("el arbol va después de la captura inicial y antes de los datos para agendar", () => {
    // MEDIDO (2026-08-16, Dentalgreen): con la MISMA entrada, en una corrida el
    // bot pregunto "¿Que tratamiento le interesa?" y en otra se salto el arbol y
    // pidio correo, fecha y hora. El `ORDEN FINAL OBLIGATORIO DEL FLUJO` ya
    // ponia el arbol antes de los datos, pero este bloque —el que explica como
    // usarlo— no decia nada sobre precedencia, asi que la plantilla de "faltan
    // datos" competia de tu a tu con la pregunta filtro.
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /PRIORIDAD/);
    assert.match(block, /datos configurados AL INICIO/);
    assert.match(block, /ANTES de ofrecer horarios o reservar/);
});

test("solo CALIFICA permite avanzar a agenda", () => {
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /PLANTILLA_LEAD_CALIFICADO/);
    // Sin objetivo explícito, cae al genérico — no asume citas ni reuniones.
    assert.match(block, /coordinar la cita o reunión/);
    assert.match(block, /no apliques una etiqueta SQL solo por mostrar esa plantilla/);
    assert.match(block, /Si responde «1» o «Más de 30.000» -> CALIFICA/);
});

test("el objetivo cambia cita/reunión en la instrucción de PLANTILLA_LEAD_CALIFICADO", () => {
    const bloqueCitas = buildQualifyingTreeBlock(arbolConcesionaria(), "appointments");
    const bloqueReuniones = buildQualifyingTreeBlock(arbolConcesionaria(), "meetings");
    assert.match(bloqueCitas, /propone coordinar la cita/);
    assert.match(bloqueReuniones, /propone coordinar la reunión/);
});

test("la captura se escribe como literal exacto y se resume al final", () => {
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /producto_interes = "SUV"/);
    assert.match(block, /producto_interes = "Sedán"/);
    assert.match(block, /VARIABLES QUE CAPTURA ESTE ÁRBOL/);
    assert.match(block, /Solo puede tomar estos valores: "SUV", "Sedán"/);
    // La redacción anterior ("el valor debe viajar en la confirmación como
    // [producto]") era ambigua y el modelo la cumplía adornando: en Ciudaris
    // guardó "Reunión virtual para conocer detalles sobre el proyecto Proyecto
    // Vista Alameda - Surco" en vez del valor canónico, dejando la columna
    // inservible para filtrar. Ahora se le exige copiarlo tal cual.
    assert.match(block, /\[producto\] debe ser EXACTAMENTE el valor de producto_interes/);
    assert.match(block, /copiado tal cual/);
});

test("la descalificación apunta a la plantilla que el negocio sí puede editar", () => {
    // Con texto libre ("explica con amabilidad que no aplica") el modelo
    // improvisaba una despedida distinta en cada corrida y se saltaba
    // PLANTILLA_NO_APLICA, que es la que el negocio edita en Ajustes.
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /DESCALIFICA: responde con PLANTILLA_NO_APLICA/);
});

test("bloqueante detiene el agendamiento solo si la conversación llegó al nodo", () => {
    // Si bloqueara siempre, un nodo bloqueante en una rama muerta dejaría
    // colgada a toda conversación que tomó la otra rama.
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /detienen el agendamiento SOLO si llegaste a ellas/);
});

test("las opciones se presentan sin números y se aceptan números escritos espontáneamente", () => {
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /Preséntalas en una frase o con viñetas SIN números/);
    assert.match(block, /Nunca digas «responde con el número o el nombre de la opción»/);
    assert.match(block, /^ {6}1\. SUV$/m);
    assert.match(block, /^ {6}2\. Sedán$/m);
    assert.match(block, /- Si responde «1» o «SUV»/);
    assert.doesNotMatch(block, /lista de opciones NUMERADA/);
});

test("una pregunta de varias opciones se lo dice al cliente", () => {
    const tree = arbolConcesionaria();
    tree.questions[0].answerKind = "multi_choice";
    const block = buildQualifyingTreeBlock(tree);
    assert.match(block, /VARIAS opciones a la vez/);
    assert.match(block, /puede mencionar más de una/);
    // Una respuesta múltiple puede activar transiciones incompatibles: sin
    // regla explícita el modelo elegía una al azar.
    assert.match(block, /Si las opciones elegidas llevan a destinos distintos, pregunta cuál atender primero/);
});

test("un no-bloqueante da la pregunta por perdida de inmediato; un bloqueante insiste", () => {
    // Un no-bloqueante que reformula una vez antes de rendirse es
    // indistinguible de uno bloqueante para el cliente: la diferencia real
    // entre los dos modos es justo que el no-bloqueante NO insiste nada.
    const tree = arbolConcesionaria();
    tree.questions[0].isRequired = true;
    tree.questions[1].isRequired = false;
    const block = buildQualifyingTreeBlock(tree);
    assert.match(block, /Tras el segundo intento sin respuesta clara, DERIVA A HUMANO/);
    assert.match(block, /no insistas: sigue la flecha explícita/);
    assert.match(block, /sigue la flecha explícita «sin respuesta»: DERIVA A HUMANO/);
    assert.doesNotMatch(block, /reformulando.*UNA sola vez/);
});

test("un segundo agendamiento vuelve a recorrer el árbol", () => {
    // Tras confirmar una cita el modelo daba por hechas las respuestas de la
    // anterior y agendaba la segunda a ciegas.
    const block = buildQualifyingTreeBlock(arbolConcesionaria());
    assert.match(block, /OTRO AGENDAMIENTO EN LA MISMA CONVERSACIÓN/);
    assert.match(block, /vuelve a recorrer el árbol desde P1/);
});

test("el tope legacy no corta una rama antes de su fin", () => {
    const tree = arbolConcesionaria();
    tree.config.maxQuestionsPerConversation = 1;
    tree.config.askAllQuestions = false;
    assert.match(buildQualifyingTreeBlock(tree), /Sin tope de preguntas por conversación/);
    assert.doesNotMatch(buildQualifyingTreeBlock(tree), /Máximo 1 pregunta/);
});

test("responder todas quita el tope en vez de fijar un número", () => {
    // Guardar el conteo del momento dejaría el tope desfasado en silencio en
    // cuanto el negocio añadiera otra pregunta.
    const tree = arbolConcesionaria();
    tree.config.askAllQuestions = true;
    tree.config.maxQuestionsPerConversation = 1;
    const block = buildQualifyingTreeBlock(tree);
    assert.match(block, /Sin tope de preguntas por conversación/);
    assert.doesNotMatch(block, /Máximo 1 pregunta/);
});

test("responder todas no exige que el número guardado siga siendo válido", () => {
    const tree = arbolConcesionaria();
    tree.config.askAllQuestions = true;
    tree.config.maxQuestionsPerConversation = 99;
    assert.deepEqual(validateQualifyingTree(tree), []);
});

test("detecta ciclos", () => {
    const tree = arbolConcesionaria();
    tree.questions[1].options[0] = option({
        optionKey: "alto", label: "Más de 30.000", outcome: "continue", nextQuestionKey: "tipo_vehiculo",
    });
    assert.deepEqual(findQualifyingCycles(tree.questions), ["tipo_vehiculo"]);
    assert.ok(validateQualifyingTree(tree).some((error) => /ciclo/.test(error)));
});

test("detecta preguntas huérfanas", () => {
    const tree = arbolConcesionaria();
    tree.questions.push({
        nodeKey: "suelta", question: "¿Pregunta sin conectar?", isRoot: false, isRequired: false,
        answerKind: "single_choice", displayOrder: 9,
        options: [option({ optionKey: "a", label: "A" }), option({ optionKey: "b", label: "B" })],
    });
    assert.ok(validateQualifyingTree(tree).some((error) => /no se alcanzan/.test(error)));
});

test("detecta referencias a preguntas inexistentes", () => {
    const tree = arbolConcesionaria();
    tree.questions[0].options[0].nextQuestionKey = "no_existe";
    assert.ok(validateQualifyingTree(tree).some((error) => /"no_existe", que no existe/.test(error)));
});

test("exige una sola raíz", () => {
    const sinRaiz = arbolConcesionaria();
    sinRaiz.questions[0].isRoot = false;
    assert.ok(validateQualifyingTree(sinRaiz).some((error) => /Marca cuál es la primera/.test(error)));

    const dosRaices = arbolConcesionaria();
    dosRaices.questions[1].isRoot = true;
    assert.ok(validateQualifyingTree(dosRaices).some((error) => /una primera pregunta/.test(error)));
});

test("exige entre 2 y 8 opciones en preguntas de opción", () => {
    const tree = arbolConcesionaria();
    tree.questions[1].options = [option({ optionKey: "solo", label: "Única" })];
    assert.ok(validateQualifyingTree(tree).some((error) => /entre 2 y 8 opciones/.test(error)));
});

test("una opción que continúa necesita destino", () => {
    const tree = arbolConcesionaria();
    tree.questions[0].options[0] = option({ optionKey: "suv", label: "SUV", outcome: "continue" });
    assert.ok(validateQualifyingTree(tree).some((error) => /elige a qué pregunta continúa/.test(error)));
});

test("capturar exige un valor concreto", () => {
    const tree = arbolConcesionaria();
    tree.questions[0].options[0].captureValue = "";
    assert.ok(validateQualifyingTree(tree).some((error) => /indica qué valor se guarda/.test(error)));
});

test("acepta una rama de siete preguntas consecutivas", () => {
    const questions = [];
    for (let i = 0; i < 7; i += 1) {
        questions.push({
            nodeKey: `n${i}`, question: `¿Pregunta número ${i}?`, isRoot: i === 0, isRequired: false,
            answerKind: "free_text", displayOrder: i,
            nextQuestionKey: i < 6 ? `n${i + 1}` : null,
            completionOutcome: i === 6 ? "qualify" : null,
            fallbackOutcome: "handoff",
            options: [],
        });
    }
    assert.equal(qualifyingTreeDepth(questions), 7);
    const errors = validateQualifyingTree({ config: { enabled: true, maxQuestionsPerConversation: 3 }, questions });
    assert.deepEqual(errors, []);
});

test("una pregunta abierta puede encadenar con la siguiente", () => {
    // Al escribir el dominio se vio que sin esto un nodo abierto era siempre una
    // hoja: se podía preguntar y guardar, pero no seguir. Lo arregla la
    // migración 20260813190000.
    const tree = {
        config: { enabled: true, maxQuestionsPerConversation: 3 },
        questions: [
            {
                nodeKey: "necesidad", question: "¿Qué necesitas resolver?", isRoot: true, isRequired: true,
                answerKind: "free_text", captureVariable: "necesidad_principal", nextQuestionKey: "urgencia",
                displayOrder: 0, options: [],
            },
            {
                nodeKey: "urgencia", question: "¿Para cuándo lo necesitas?", isRoot: false, isRequired: false,
                answerKind: "single_choice", displayOrder: 1,
                fallbackOutcome: "handoff",
                options: [
                    option({ optionKey: "ya", label: "Cuanto antes" }),
                    option({ optionKey: "mes", label: "Este mes" }),
                ],
            },
        ],
    };
    assert.deepEqual(validateQualifyingTree(tree), []);
    const block = buildQualifyingTreeBlock(tree);
    assert.match(block, /Guarda la respuesta del usuario en: necesidad_principal/);
    assert.match(block, /continúa en P2/);
});

test("una pregunta abierta no admite opciones", () => {
    const tree = arbolConcesionaria();
    tree.questions[1].answerKind = "free_text";
    assert.ok(validateQualifyingTree(tree).some((error) => /no lleva opciones/.test(error)));
});

test("orderQualifyingQuestions no pierde nodos inalcanzables", () => {
    const tree = arbolConcesionaria();
    tree.questions.push({
        nodeKey: "suelta", question: "¿Pregunta sin conectar?", isRoot: false, isRequired: false,
        answerKind: "free_text", displayOrder: 9, options: [],
    });
    assert.equal(orderQualifyingQuestions(tree.questions).length, 3);
});

test("slugifyNodeKey produce claves válidas", () => {
    assert.equal(slugifyNodeKey("¿Qué tipo de crédito le interesa?"), "que_tipo_de_credito_le_interesa");
    assert.equal(slugifyNodeKey("   "), "pregunta");
});

// Sedes, producto y árbol obligatorio (2026-12-20): sus pruebas viven aparte y se registran aquí.
await import("./qualifyingLocations.test.mjs");
