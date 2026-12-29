/**
 * Reglas puras de la pantalla «Qué preguntar antes» (2026-12-21): texto de varias líneas, «Varias opciones» convertida,
 * casilla de sede, «Puede continuar hacia la cita», producto relacionado, estado vacío por objetivo y vista previa.
 * Datos inventados.
 */
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const editor = jiti("../../src/domain/bre/qualifyingEditor.ts");
const flow = jiti("../../src/domain/bre/qualifyingFlow.ts");
const locations = jiti("../../src/domain/bre/qualifyingLocations.ts");
const treeLib = jiti("../../src/domain/bre/qualifyingTree.ts");
const routes = jiti("../../src/domain/bre/qualifyingRoutes.ts");

const opt = (optionKey, label, outcome, extra = {}) => ({ optionKey, label, outcome, displayOrder: 0, ...extra });
const goodLocation = (name = "Sede Norte") => ({
    ...editor.newLocationForAnswer(name),
    address: "Av. Principal 123",
});

// Ciudad → sedes. «Otra ciudad» pasa al equipo.
const venueTree = ({ marked = true } = {}) => ({
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [
        {
            nodeKey: "pregunta_1", question: "¿De qué ciudad eres?", isRoot: true, isRequired: false, answerKind: "single_choice",
            fallbackOutcome: "handoff", displayOrder: 0, options: [
                opt("opcion_1", "Quito", "continue", { nextQuestionKey: "pregunta_2" }),
                opt("opcion_2", "Otra ciudad", "handoff", { displayOrder: 1 }),
            ],
        },
        {
            nodeKey: "pregunta_2", question: "¿En cuál de estas sedes deseas agendar?", isRoot: false, isRequired: false, answerKind: "single_choice",
            fallbackOutcome: "handoff", displayOrder: 1, options: [
                opt("opcion_1", "Sede Norte", "qualify", { location: marked ? goodLocation("Sede Norte") : null }),
                opt("opcion_2", "Sede Sur", "qualify", { displayOrder: 1, location: marked ? goodLocation("Sede Sur") : null }),
            ],
        },
    ],
});

const ref = (questionKey, optionKey) => ({ questionKey, exit: "option", optionKey });

test("la primera línea de la respuesta es su nombre y las demás son detalles", () => {
    assert.equal(editor.answerName("Sede Norte\nAv. Principal 123\nPiso 2"), "Sede Norte");
    assert.deepEqual(editor.answerDetails("Sede Norte\nAv. Principal 123\n\n Piso 2 "), ["Av. Principal 123", "Piso 2"]);
    assert.equal(editor.answerName("  Hola  "), "Hola");
    assert.deepEqual(editor.answerDetails("Hola"), []);
    assert.equal(editor.answerName(null), "");
});

test("una pregunta vieja con «Varias opciones» se muestra como «Opciones» y se convierte al guardar", () => {
    const tree = venueTree();
    tree.questions[0].answerKind = "multi_choice";
    assert.equal(editor.isLegacyMultiChoice(tree.questions[0]), true);
    assert.equal(editor.displayedAnswerKind(tree.questions[0]), "single_choice");
    assert.equal(editor.displayedAnswerKind({ answerKind: "free_text" }), "free_text");
    assert.deepEqual(editor.legacyMultiChoiceQuestionKeys(tree), ["pregunta_1"]);
    const prepared = editor.prepareQualifyingTreeForSave(tree);
    assert.equal(prepared.questions[0].answerKind, "single_choice");
    assert.equal(tree.questions[0].answerKind, "multi_choice", "no muta el borrador");
    // Sin convertir, el servidor la rechaza; convertida, ya no.
    assert.ok(treeLib.validateQualifyingTreeForSave(tree, { objective: "meetings" }).some((error) => /Varias opciones/.test(error)));
    assert.ok(!treeLib.validateQualifyingTreeForSave(prepared, { objective: "meetings" }).some((error) => /Varias opciones/.test(error)));
});

test("guardar activa las preguntas y no pierde lo que ya estaba guardado en la ficha", () => {
    const tree = venueTree();
    tree.config.enabled = false;
    tree.questions[0].options[0].captureVariable = "producto_interes";
    tree.questions[0].options[0].captureValue = "Quito";
    const prepared = editor.prepareQualifyingTreeForSave(tree);
    assert.equal(prepared.config.enabled, true);
    assert.equal(prepared.questions[0].options[0].captureVariable, "producto_interes");
    assert.equal(prepared.questions[0].options[0].captureValue, "Quito");
});

test("la sede nace con el nombre de la respuesta y lo sigue mientras no se edite aparte", () => {
    const option = opt("opcion_1", "Sede Norte", "qualify");
    const marked = editor.setOptionIsLocation(option, true);
    assert.equal(marked.location.name, "Sede Norte");
    assert.equal(marked.location.weeklyHours.filter((day) => day.enabled).length, 5, "lunes a viernes de partida");
    const renamed = editor.applyAnswerText(marked, "Sede Norte Plaza");
    assert.equal(renamed.location.name, "Sede Norte Plaza");
    const detached = editor.applyLocationPatch(renamed, { name: "Matriz" });
    assert.equal(editor.applyAnswerText(detached, "Otro texto").location.name, "Matriz", "ya no sigue a la respuesta");
    assert.equal(editor.applyAnswerText(option, "X").location, undefined, "una respuesta sin sede no se toca");
});

test("si la respuesta no tiene texto, el nombre de la sede pasa a ser el de la respuesta", () => {
    const empty = editor.setOptionIsLocation(opt("opcion_1", "", "qualify"), true);
    const named = editor.applyLocationPatch(empty, { name: "Agencia Centro" });
    assert.equal(named.label, "Agencia Centro");
    const withAnswer = editor.applyLocationPatch(editor.setOptionIsLocation(opt("opcion_1", "Centro", "qualify"), true), { name: "Otra" });
    assert.equal(withAnswer.label, "Centro", "con texto propio no se pisa");
});

test("desmarcar la sede pide confirmar solo si ya había datos del negocio", () => {
    const option = editor.setOptionIsLocation(opt("opcion_1", "Sede Norte", "qualify"), true);
    assert.equal(editor.locationHasUserData(option.location, option.label), false, "recién marcada no hay nada que perder");
    assert.equal(editor.locationHasUserData(editor.applyLocationPatch(option, { address: "Calle 1" }).location, option.label), true);
    assert.equal(editor.locationHasUserData(editor.applyLocationPatch(option, { mapsUrl: "https://maps.example.com/a" }).location, option.label), true);
    const hoursChanged = editor.applyLocationPatch(option, { weeklyHours: option.location.weeklyHours.map((day) => ({ ...day, endTime: "20:00" })) });
    assert.equal(editor.locationHasUserData(hoursChanged.location, option.label), true);
    assert.equal(editor.locationHasUserData(null, ""), false);
    assert.equal(editor.setOptionIsLocation(hoursChanged, false).location, null);
});

test("las sedes que encontramos se ofrecen una vez y solo si todavía no están en las respuestas", () => {
    const tree = venueTree();
    const found = [
        { name: "Sede Norte", address: "Calle vieja" },
        { name: "sede  centro", address: "Av. Centro 5", googleMapsUrl: "https://maps.example.com/c" },
        { name: "Sede Centro" },
    ];
    const unused = editor.unusedLocationSuggestions(found, tree);
    assert.deepEqual(unused.map((item) => item.name), ["sede  centro"]);
    const applied = editor.applyLocationSuggestion(opt("opcion_3", "", "qualify"), unused[0]);
    assert.equal(applied.label, "sede  centro", "la respuesta vacía toma el nombre");
    assert.equal(applied.location.address, "Av. Centro 5");
    assert.equal(applied.location.mapsUrl, "https://maps.example.com/c");
    assert.equal(applied.location.references, null, "las referencias las escribe el negocio, no el scraper");
    assert.ok(applied.location.weeklyHours.some((day) => day.enabled), "sin horario encontrado, lunes a viernes");
    const keepsText = editor.applyLocationSuggestion(opt("opcion_3", "Mi texto", "qualify"), unused[0]);
    assert.equal(keepsText.label, "Mi texto");
    // El scraper sin horario devuelve los siete días cerrados: eso es «no encontré horario», no «cerrada siempre».
    const allClosed = applied.location.weeklyHours.map((day) => ({ ...day, enabled: false }));
    const noHours = editor.applyLocationSuggestion(opt("opcion_4", "", "qualify"), { name: "Sede Sur", weeklyHours: allClosed });
    assert.ok(noHours.location.weeklyHours.some((day) => day.enabled), "un horario sin días abiertos parte del estándar");
    const foundHours = editor.applyLocationSuggestion(opt("opcion_4", "", "qualify"),
        { name: "Sede Sur", weeklyHours: allClosed.map((day, index) => index === 5 ? { ...day, enabled: true } : day) });
    assert.deepEqual(foundHours.location.weeklyHours.filter((day) => day.enabled).length, 1, "un horario encontrado se respeta");
});

test("en citas, «Puede continuar hacia la cita» solo se ofrece si el cliente pasa antes por una sede", () => {
    const withoutVenues = venueTree({ marked: false });
    // «Otra ciudad» pasa al equipo; la sede 1 nunca fue sede: bloqueada.
    const states = editor.qualifyExitStates(withoutVenues, "appointments");
    const blocked = editor.qualifyExitState(states, ref("pregunta_2", "opcion_1"));
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.message, editor.QUALIFY_BLOCKED_MESSAGE);
    assert.match(blocked.path, /¿De qué ciudad eres\?.*Quito/, "dice por qué camino falla");
    const ok = editor.qualifyExitState(editor.qualifyExitStates(venueTree(), "appointments"), ref("pregunta_2", "opcion_1"));
    assert.deepEqual(ok, { allowed: true, message: "", path: "" });
    // En reuniones no hay sedes: nada se bloquea.
    assert.equal(editor.qualifyExitStates(withoutVenues, "meetings").size, 0);
    assert.equal(editor.qualifyExitState(editor.qualifyExitStates(withoutVenues, "meetings"), ref("pregunta_2", "opcion_1")).allowed, true);
});

test("«Después de su respuesta» y «Sin respuesta clara» también se bloquean sin sede", () => {
    const tree = venueTree({ marked: false });
    tree.questions.push({
        nodeKey: "pregunta_3", question: "Cuéntanos cuál sede prefieres", isRoot: false, isRequired: false, answerKind: "free_text",
        completionOutcome: "qualify", fallbackOutcome: "qualify", displayOrder: 2, options: [],
    });
    tree.questions[0].options[1] = opt("opcion_2", "Otra ciudad", "continue", { nextQuestionKey: "pregunta_3", displayOrder: 1 });
    const states = editor.qualifyExitStates(tree, "appointments");
    assert.equal(editor.qualifyExitState(states, { questionKey: "pregunta_3", exit: "completion" }).allowed, false);
    assert.equal(editor.qualifyExitState(states, { questionKey: "pregunta_3", exit: "fallback" }).allowed, false);
});

test("al desmarcar una sede, las salidas que ya no pueden continuar se avisan y NO se cambian solas", () => {
    const tree = venueTree();
    assert.deepEqual(editor.invalidQualifyExits(tree, "appointments"), []);
    const unmarked = {
        ...tree,
        questions: tree.questions.map((question) => question.nodeKey !== "pregunta_2" ? question : {
            ...question,
            options: question.options.map((option) => option.optionKey === "opcion_1" ? editor.setOptionIsLocation(option, false) : option),
        }),
    };
    const invalid = editor.invalidQualifyExits(unmarked, "appointments");
    assert.deepEqual(invalid.map((item) => item.id), ["pregunta_2:option:opcion_1"]);
    assert.equal(invalid.length, 1);
    assert.equal(invalid[0].ref.optionKey, "opcion_1");
    // El destino sigue siendo el mismo: solo se avisa.
    assert.equal(unmarked.questions[1].options[0].outcome, "qualify");
    assert.deepEqual(editor.invalidQualifyExits(unmarked, "meetings"), []);
});

test("producto relacionado: apagado, sin elegir, elegido y producto que ya no existe", () => {
    const catalog = ["Seguro Vehicular", "Seguro Médico"];
    assert.deepEqual(editor.relatedProductState(null, catalog), { kind: "off" });
    assert.deepEqual(editor.relatedProductState(undefined, catalog), { kind: "off" });
    assert.deepEqual(editor.relatedProductState("", catalog), { kind: "pending" });
    assert.deepEqual(editor.relatedProductState("seguro   vehicular", catalog).kind, "ok");
    assert.deepEqual(editor.relatedProductState("Seguro de Vida", catalog), { kind: "missing", name: "Seguro de Vida" });
    assert.match(editor.missingProductMessage("Seguro de Vida"), /ya no está en tu catálogo/);
    assert.match(editor.PRODUCT_NO_CATALOG_MESSAGE, /Agrégalos en Productos/);
    assert.match(editor.PRODUCT_HELP_RELATED, /solo a los asesores que atienden ese producto/);
    assert.match(editor.PRODUCT_HELP_UNRELATED, /no tienen productos asignados/);
});

test("el producto se guarda en la salida correcta y solo viaja si la salida pasa al equipo", () => {
    let tree = venueTree();
    const handoff = ref("pregunta_1", "opcion_2");
    tree = editor.setExitRelatedProduct(tree, handoff, "Seguro Vehicular");
    assert.equal(editor.exitRelatedProduct(tree, handoff), "Seguro Vehicular");
    assert.equal(editor.exitRelatedProduct(tree, ref("pregunta_1", "opcion_1")), undefined);
    const fallback = { questionKey: "pregunta_2", exit: "fallback" };
    tree = editor.setExitRelatedProduct(tree, fallback, "Seguro Médico");
    assert.equal(tree.questions[1].fallbackRelatedProductName, "Seguro Médico");
    // Cambiar el destino de «Otra ciudad» a «No aplica» limpia el producto (no queda un dato huérfano).
    const changed = flow.setExitDestination(tree, handoff, { kind: "disqualify" });
    assert.ok(!changed.questions[0].options[1].relatedProductName, "el producto no sobrevive a otro destino");
    const toAgenda = flow.setExitDestination(tree, fallback, { kind: "qualify" });
    assert.ok(!toAgenda.questions[1].fallbackRelatedProductName);
});

test("guardar avisa del producto sin elegir y del que ya no existe, y convierte «» en sin producto", () => {
    const catalog = ["Seguro Vehicular"];
    let tree = venueTree();
    tree = editor.setExitRelatedProduct(tree, ref("pregunta_1", "opcion_2"), "");
    const errors = editor.qualifyingSaveErrors(tree, { objective: "appointments", catalogProductNames: catalog });
    assert.ok(errors.some((error) => error.includes(editor.PRODUCT_CHOOSE_MESSAGE)), errors.join("|"));
    assert.equal(editor.prepareQualifyingTreeForSave(tree).questions[0].options[1].relatedProductName, null);
    tree = editor.setExitRelatedProduct(tree, ref("pregunta_1", "opcion_2"), "Seguro de Vida");
    const missing = editor.qualifyingSaveErrors(tree, { objective: "appointments", catalogProductNames: catalog });
    assert.ok(missing.some((error) => /ya no está en tu catálogo/.test(error)), missing.join("|"));
    tree = editor.setExitRelatedProduct(tree, ref("pregunta_1", "opcion_2"), "seguro vehicular");
    assert.deepEqual(editor.qualifyingSaveErrors(tree, { objective: "appointments", catalogProductNames: catalog }), []);
});

test("qué datos pide cada salida según el objetivo y el destino", () => {
    assert.equal(editor.exitDataRule("meetings", { kind: "qualify" }, false), "meeting_required");
    assert.equal(editor.exitDataRule("appointments", { kind: "qualify" }, false), "chosen");
    assert.equal(editor.exitDataRule("meetings", { kind: "handoff" }, true), "chosen");
    assert.equal(editor.exitDataRule("meetings", { kind: "handoff" }, false), "none");
    assert.equal(editor.exitDataRule("appointments", { kind: "disqualify" }, true), "none");
    assert.match(editor.DISQUALIFY_NOTE, /desinteresado/);
    assert.match(editor.MEETING_REQUIRED_REASON, /invitación/);
});

test("estado vacío: un ejemplo útil distinto para citas y para reuniones", () => {
    const citas = editor.qualifyingExampleFor("appointments");
    assert.deepEqual(citas.questions.map((item) => item.question), ["¿De qué ciudad eres?", "¿En cuál de estas sedes deseas agendar una cita?"]);
    const reuniones = editor.qualifyingExampleFor("meetings");
    assert.deepEqual(reuniones.questions.map((item) => item.question), ["¿Qué te gustaría hacer ahora?"]);
    assert.match(editor.QUALIFYING_PURPOSE, /antes de pasar a la cita o a tu equipo/);
    const empty = treeLib.emptyQualifyingTree();

    const exampleCitas = editor.addQualifyingExample(empty, "appointments");
    assert.equal(exampleCitas.questions.length, 2);
    assert.equal(exampleCitas.config.enabled, true);
    assert.equal(exampleCitas.questions[0].isRoot, true);
    assert.equal(exampleCitas.questions[1].options.every((option) => option.location), true, "cada sede ya viene marcada");
    const venueKey = exampleCitas.questions[1].nodeKey;
    assert.equal(exampleCitas.questions[0].options[0].nextQuestionKey, venueKey);
    // El ejemplo es válido salvo lo que el negocio debe escribir: la ubicación de cada sede (y, hasta entonces, la sede no está completa).
    const errors = editor.qualifyingSaveErrors(exampleCitas, { objective: "appointments", catalogProductNames: [] });
    assert.ok(errors.length > 0 && errors.every((error) => /ubicación|sede completa/.test(error)), errors.join("|"));
    assert.ok(errors.some((error) => /Escribe la ubicación/.test(error)), "lo que falta es la ubicación de cada sede");

    const exampleReunion = editor.addQualifyingExample(empty, "meetings");
    assert.equal(exampleReunion.questions.length, 1);
    assert.deepEqual(editor.qualifyingSaveErrors(exampleReunion, { objective: "meetings", catalogProductNames: [] }), []);
    // Nunca pisa preguntas que ya existen.
    assert.equal(editor.addQualifyingExample(venueTree(), "appointments").questions.length, 2);
    assert.equal(editor.addQualifyingExample(venueTree(), "appointments").questions[0].question, "¿De qué ciudad eres?");
});

test("vista previa: cada pregunta con sus respuestas con viñetas, la sede completa y las líneas respetadas", () => {
    const tree = venueTree();
    tree.questions[1].options[0].label = "Sede Norte\nA dos cuadras del metro";
    tree.questions[1].options[0].location = { ...goodLocation("Sede Norte"), mapsUrl: "https://maps.example.com/n", references: "Junto al banco" };
    const route = routes.enumerateQualifyingRoutes(tree).routes.find((item) => item.steps.length === 2 && item.result === "qualify");
    assert.ok(route, "hay una ruta que pasa por las sedes");
    const steps = editor.previewStepsForRoute(tree, route.steps);
    assert.equal(steps.length, 2);
    assert.equal(steps[0].question, treeLib.renderQualifyingQuestionForCustomer(tree.questions[0], "bullets"), "usa la misma función que el resto");
    assert.match(steps[0].question, /• Quito\n• Otra ciudad/);
    assert.match(steps[1].question, /• Sede Norte\nA dos cuadras del metro\nNombre: Sede Norte\nUbicación: Av\. Principal 123\nHorario de atención: Lunes - Viernes 09:00am - 06:00pm\nSábado - Domingo no atendemos\nGoogle maps: https:\/\/maps\.example\.com\/n\nReferencias: Junto al banco/);
    assert.ok(!/\n1\. /.test(steps[1].question), "sin números: así lo manda el asistente hoy");
    assert.equal(steps[0].answer, "Quito");
    assert.equal(steps[1].answer, "Sede Norte", "el cliente elige por el nombre, no por todo el texto");
    // Una respuesta sin sede completa no inventa datos.
    const incomplete = venueTree({ marked: false });
    incomplete.questions[1].options[0].location = { ...goodLocation(), address: "" };
    assert.doesNotMatch(editor.previewStepsForRoute(incomplete, [{ nodeKey: "pregunta_2", question: "", answer: "x" }])[0].question, /Nombre:/);
});

test("el nombre de la respuesta es la primera línea también para las salidas del flujo", () => {
    const tree = venueTree();
    tree.questions[1].options[0].label = "Sede Norte\nDetalle";
    const exits = flow.listQualifyingExits(tree).filter((exit) => exit.questionKey === "pregunta_2");
    assert.equal(exits[0].label, "Sede Norte");
});

test("el tope del nombre (120) y del total (600) se valida en el guardado, no en la lectura vieja", () => {
    const tree = venueTree();
    tree.questions[0].options[0].label = `${"a".repeat(121)}\nx`;
    assert.ok(treeLib.validateQualifyingTreeForSave(tree, { objective: "meetings" }).some((error) => /primera línea/.test(error)));
    tree.questions[0].options[0].label = `Plan\n${"b".repeat(600)}`;
    assert.ok(treeLib.validateQualifyingTreeForSave(tree, { objective: "meetings" }).some((error) => /600 caracteres/.test(error)));
    tree.questions[0].options[0].label = `Plan\n${"b".repeat(400)}`;
    assert.ok(!treeLib.validateQualifyingTreeForSave(tree, { objective: "meetings" }).some((error) => /primera línea|600/.test(error)));
    assert.deepEqual(treeLib.validateQualifyingTree(tree).filter((error) => /primera línea|600/.test(error)), [], "la validación estructural no cambia");
});
