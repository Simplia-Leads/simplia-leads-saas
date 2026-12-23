/**
 * «Qué preguntar antes» con sedes y producto (2026-12-20): horarios agrupados, texto de la sede, qué respuestas
 * pueden llevar a la cita, validación al guardar, advertencia de la 4.ª pregunta y salida idéntica sin sedes.
 * Doc: docs/onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md. Los datos son inventados.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const loc = jiti("../../src/domain/bre/qualifyingLocations.ts");
const tree = jiti("../../src/domain/bre/qualifyingTree.ts");
const warnings = jiti("../../src/domain/bre/qualifyingWarnings.ts");
const summary = jiti("../../supabase/functions/_shared/runtime-rules-summary.ts");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

const hours = (spec) => loc.WEEKDAYS.map((day) => {
    const value = spec[day];
    return value
        ? { day, enabled: true, startTime: value[0], endTime: value[1] }
        : { day, enabled: false, startTime: "09:00", endTime: "18:00" };
});
const DAY = ["09:00", "19:00"];
const sede = (name, overrides = {}) => ({
    name,
    address: `Calle Falsa 123, ${name}`,
    weeklyHours: hours({ monday: DAY, tuesday: DAY, wednesday: DAY, thursday: DAY, friday: DAY, saturday: DAY }),
    mapsUrl: null,
    references: null,
    ...overrides,
});
const opt = (optionKey, label, overrides = {}) => ({ optionKey, label, outcome: "end_branch", ...overrides });
const q = (nodeKey, question, options, overrides = {}) => ({
    nodeKey, question, isRoot: false, isRequired: true, answerKind: "single_choice", displayOrder: 0, options, ...overrides,
});
const mk = (questions) => ({
    config: { enabled: true, maxQuestionsPerConversation: 5 },
    questions: questions.map((question, index) => ({ ...question, isRoot: index === 0, displayOrder: index })),
});

// ---------------------------------------------------------------------------
// Horario agrupado (ejemplos del dueño)
// ---------------------------------------------------------------------------
test("horario: lunes a sábado igual y domingo cerrado", () => {
    assert.deepEqual(
        loc.groupWeeklyHoursForCustomer(hours({ monday: DAY, tuesday: DAY, wednesday: DAY, thursday: DAY, friday: DAY, saturday: DAY })),
        ["Lunes - Sábado 09:00am - 07:00pm", "Domingo no atendemos"],
    );
});

test("horario: un día distinto va solo y los cerrados al final", () => {
    assert.deepEqual(
        loc.groupWeeklyHoursForCustomer(hours({
            monday: DAY, tuesday: DAY, wednesday: DAY, thursday: ["09:00", "14:00"], friday: DAY, saturday: DAY,
        })),
        [
            "Lunes - Miércoles 09:00am - 07:00pm",
            "Jueves 09:00am - 02:00pm",
            "Viernes - Sábado 09:00am - 07:00pm",
            "Domingo no atendemos",
        ],
    );
});

test("horario: fin de semana cerrado en una sola línea", () => {
    assert.deepEqual(
        loc.groupWeeklyHoursForCustomer(hours({ monday: DAY, tuesday: DAY, wednesday: DAY, thursday: DAY, friday: DAY })),
        ["Lunes - Viernes 09:00am - 07:00pm", "Sábado - Domingo no atendemos"],
    );
});

test("horario: todo abierto e igual es una sola línea", () => {
    const all = Object.fromEntries(loc.WEEKDAYS.map((day) => [day, DAY]));
    assert.deepEqual(loc.groupWeeklyHoursForCustomer(hours(all)), ["Lunes - Domingo 09:00am - 07:00pm"]);
    assert.equal(loc.formatWeeklyHoursForCustomer(hours(all)), "Lunes - Domingo 09:00am - 07:00pm");
});

test("horario: formato de 12 horas", () => {
    assert.equal(loc.formatClockTime12h("00:30"), "12:30am");
    assert.equal(loc.formatClockTime12h("12:00"), "12:00pm");
    assert.equal(loc.formatClockTime12h("13:05"), "01:05pm");
});

test("horario: se exige un día abierto y fin mayor que inicio", () => {
    assert.deepEqual(loc.validateWeeklyHours(hours({})), ["Marca al menos un día de atención."]);
    assert.equal(loc.validateWeeklyHours(hours({ monday: ["10:00", "09:00"] })).length, 1);
    assert.equal(loc.validateWeeklyHours(hours({ monday: ["09:00", "09:00"] })).length, 1);
    assert.deepEqual(loc.validateWeeklyHours(hours({ monday: DAY })), []);
});

// ---------------------------------------------------------------------------
// Texto de la sede
// ---------------------------------------------------------------------------
test("sede: un dato por línea y sin líneas opcionales vacías", () => {
    assert.equal(
        loc.formatLocationForCustomer(sede("Centro")),
        "Nombre: Centro\nUbicación: Calle Falsa 123, Centro\nHorario de atención: Lunes - Sábado 09:00am - 07:00pm\nDomingo no atendemos",
    );
    const full = loc.formatLocationForCustomer(sede("Norte", { mapsUrl: "https://maps.example.com/norte", references: "Frente al parque" }));
    assert.ok(full.endsWith("Google maps: https://maps.example.com/norte\nReferencias: Frente al parque"));
});

test("sede: nombre, ubicación y horario son obligatorios; el enlace debe ser https", () => {
    assert.equal(loc.isCompleteQualifyingLocation(sede("Centro")), true);
    assert.equal(loc.isCompleteQualifyingLocation(sede("")), false);
    assert.equal(loc.isCompleteQualifyingLocation(sede("Centro", { address: "  " })), false);
    assert.equal(loc.isCompleteQualifyingLocation(sede("Centro", { mapsUrl: "maps.example.com" })), false);
    assert.equal(loc.isCompleteQualifyingLocation(sede("Centro", { weeklyHours: hours({}) })), false);
    assert.equal(loc.isCompleteQualifyingLocation(null), false);
});

test("sede: normalizeQualifyingLocation limpia lo que llega del navegador", () => {
    assert.equal(loc.normalizeQualifyingLocation(null), null);
    const normalized = loc.normalizeQualifyingLocation({
        name: "  Centro ", address: " Calle 1 ", mapsUrl: " ", references: "",
        weeklyHours: [{ day: "tuesday", enabled: true, startTime: "09:00", endTime: "10:00" }, { day: "bogus" }, { day: "monday", enabled: false }, { day: "monday", enabled: true }],
    });
    assert.equal(normalized.name, "Centro");
    assert.equal(normalized.mapsUrl, null);
    assert.deepEqual(normalized.weeklyHours.map((item) => item.day), ["monday", "tuesday"], "ordenado, sin duplicados ni días inválidos");
});

// ---------------------------------------------------------------------------
// Qué respuestas pueden llevar a la cita
// ---------------------------------------------------------------------------
const availability = (t, questionKey, optionKey) =>
    loc.listQualifyExitAvailability(t).find((item) => item.questionKey === questionKey && item.optionKey === optionKey);

test("ciudad -> sede -> cita: la respuesta de la sede lleva a la cita", () => {
    const t = mk([
        q("ciudad", "¿En qué ciudad estás?", [
            opt("quito", "Quito", { outcome: "continue", nextQuestionKey: "sede" }),
            opt("guayaquil", "Guayaquil", { outcome: "continue", nextQuestionKey: "sede" }),
        ]),
        q("sede", "¿Cuál sede te queda mejor?", [
            opt("centro", "Centro", { outcome: "qualify", location: sede("Centro") }),
            opt("norte", "Norte", { outcome: "qualify", location: sede("Norte") }),
        ]),
    ]);
    assert.equal(availability(t, "sede", "centro").allowed, true);
    assert.equal(availability(t, "sede", "centro").reason, "is_location");
    assert.equal(availability(t, "ciudad", "quito").allowed, false, "una ciudad sola no lleva a la cita");
    assert.deepEqual(tree.validateQualifyingTreeForSave(t, { objective: "appointments" }), []);
});

test("sede -> «¿Tiene joyas de oro?» -> cita es válido", () => {
    const t = mk([
        q("sede", "¿Cuál sede te queda mejor?", [
            opt("centro", "Centro", { outcome: "continue", nextQuestionKey: "joyas", location: sede("Centro") }),
            opt("norte", "Norte", { outcome: "continue", nextQuestionKey: "joyas", location: sede("Norte") }),
        ]),
        q("joyas", "¿Tiene joyas de oro?", [
            opt("si", "Sí", { outcome: "qualify" }),
            opt("no", "No", { outcome: "disqualify" }),
        ]),
    ]);
    const item = availability(t, "joyas", "si");
    assert.equal(item.allowed, true);
    assert.equal(item.reason, "after_location");
    assert.deepEqual(tree.validateQualifyingTreeForSave(t, { objective: "appointments" }), []);
});

test("«¿Tiene joyas de oro?» -> cita sin sede es inválido y explica el camino", () => {
    const t = mk([
        q("joyas", "¿Tiene joyas de oro?", [
            opt("si", "Sí", { outcome: "qualify" }),
            opt("no", "No", { outcome: "disqualify" }),
        ]),
    ]);
    const item = availability(t, "joyas", "si");
    assert.equal(item.allowed, false);
    assert.equal(item.reason, "no_location");
    assert.deepEqual(item.failingPath.map((step) => step.answer), ["Sí"]);
    const errors = tree.validateQualifyingTreeForSave(t, { objective: "appointments" });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /sede/i);
});

test("dos caminos, uno con sede y otro sin: es inválido y nombra el camino sin sede", () => {
    const t = mk([
        q("tipo", "¿Qué necesitas?", [
            opt("con", "Empeñar joyas", { outcome: "continue", nextQuestionKey: "sede" }),
            opt("sin", "Consultar precios", { outcome: "continue", nextQuestionKey: "final" }),
        ]),
        q("sede", "¿Cuál sede?", [
            opt("centro", "Centro", { outcome: "continue", nextQuestionKey: "final", location: sede("Centro") }),
            opt("norte", "Norte", { outcome: "continue", nextQuestionKey: "final", location: sede("Norte") }),
        ]),
        q("final", "¿Quieres agendar?", [
            opt("si", "Sí", { outcome: "qualify" }),
            opt("no", "No", { outcome: "disqualify" }),
        ]),
    ]);
    const item = availability(t, "final", "si");
    assert.equal(item.allowed, false, "uno de los dos caminos llega sin pasar por una sede");
    assert.deepEqual(item.failingPath.map((step) => step.answer), ["Consultar precios", "Sí"]);
    assert.match(loc.describeLocationPath(item.failingPath), /Consultar precios/);
    const errors = tree.validateQualifyingTreeForSave(t, { objective: "appointments" });
    assert.ok(errors.some((message) => message.includes("Consultar precios")), errors.join("\n"));
});

test("una respuesta libre o «sin respuesta clara» solo valen después de una sede", () => {
    const t = mk([
        q("nota", "Cuéntanos qué necesitas", [], {
            answerKind: "free_text", completionOutcome: "qualify",
        }),
    ]);
    const item = loc.listQualifyExitAvailability(t).find((entry) => entry.exit === "completion");
    assert.equal(item.allowed, false);
    assert.ok(tree.validateQualifyingTreeForSave(t, { objective: "appointments" }).length > 0);
});

test("reuniones: no hay sedes", () => {
    const t = mk([
        q("sede", "¿Cuál sede?", [
            opt("centro", "Centro", { outcome: "qualify", location: sede("Centro") }),
            opt("norte", "Norte", { outcome: "qualify" }),
        ]),
    ]);
    const errors = tree.validateQualifyingTreeForSave(t, { objective: "meetings" });
    assert.ok(errors.some((message) => message.includes("solo se usan en citas")), errors.join("\n"));
});

test("sedes: dos respuestas con el mismo nombre y distintos datos chocan; con los mismos datos cuentan una vez", () => {
    const same = mk([
        q("a", "¿Ciudad?", [
            opt("x", "Centro", { outcome: "continue", nextQuestionKey: "b", location: sede("Centro") }),
            opt("y", "Otra", { outcome: "continue", nextQuestionKey: "b", location: sede("Centro") }),
        ]),
        q("b", "¿Joyas?", [opt("si", "Sí", { outcome: "qualify" }), opt("no", "No", { outcome: "disqualify" })]),
    ]);
    assert.equal(loc.collectQualifyingLocations(same).length, 1, "sin duplicados para la misma sede");
    assert.deepEqual(loc.locationConflicts(same), []);
    const different = mk([
        q("a", "¿Ciudad?", [
            opt("x", "Centro", { outcome: "qualify", location: sede("Centro") }),
            opt("y", "Otra", { outcome: "qualify", location: sede("Centro", { address: "Otra calle 9" }) }),
        ]),
    ]);
    assert.ok(loc.locationConflicts(different).length > 0);
});

// ---------------------------------------------------------------------------
// Guardado: obligatorio, multi_choice, producto
// ---------------------------------------------------------------------------
const simple = () => mk([
    q("tipo", "¿Qué te interesa?", [
        opt("a", "Plan básico", { outcome: "handoff" }),
        opt("b", "Plan premium", { outcome: "qualify" }),
    ]),
]);

test("el árbol es obligatorio: sin activar o sin preguntas solo sale el mensaje del plan", () => {
    const message = "Agrega al menos una pregunta en «Qué preguntar antes» para continuar.";
    assert.equal(tree.QUALIFYING_REQUIRED_MESSAGE, message);
    assert.deepEqual(tree.validateQualifyingTreeForSave(tree.emptyQualifyingTree(), { objective: "meetings" }), [message]);
    const disabled = simple();
    disabled.config.enabled = false;
    assert.deepEqual(tree.validateQualifyingTreeForSave(disabled, { objective: "appointments" }), [message]);
    assert.deepEqual(tree.validateQualifyingTreeForSave(tree.emptyQualifyingTree(), { requireQuestions: false }), [], "con requireQuestions:false se acepta vacío");
});

test("«Varias opciones» ya no se puede guardar", () => {
    const t = simple();
    t.questions[0].answerKind = "multi_choice";
    const errors = tree.validateQualifyingTreeForSave(t, { objective: "meetings" });
    assert.ok(errors.some((message) => message.includes("Elige «Opciones» o «Respuesta libre»")), errors.join("\n"));
    assert.equal(tree.validateQualifyingTree(t).some((message) => message.includes("Elige «Opciones»")), false, "el validador estructural (snapshots viejos) sigue leyéndolo");
});

test("producto: solo con salida a un asesor y que exista en el catálogo", () => {
    const withProduct = simple();
    withProduct.questions[0].options[0].relatedProductName = "Plan Básico";
    const ok = tree.validateQualifyingTreeForSave(withProduct, { objective: "meetings", catalogProductNames: ["plan basico", "Otro"] });
    assert.deepEqual(ok, [], "compara sin mayúsculas ni tildes");
    const missing = tree.validateQualifyingTreeForSave(withProduct, { objective: "meetings", catalogProductNames: ["Otro"] });
    assert.equal(missing.length, 1);
    assert.match(missing[0], /ya no está en tu catálogo/);
    assert.match(missing[0], /Plan básico/, "dice qué respuesta corregir");
    const notHandoff = simple();
    notHandoff.questions[0].options[1].relatedProductName = "Plan premium";
    assert.ok(tree.validateQualifyingTreeForSave(notHandoff, { objective: "meetings", catalogProductNames: ["Plan premium"] }).length > 0, "con salida a la cita no se relaciona producto");
    assert.deepEqual(
        tree.validateQualifyingTreeForSave(withProduct, { objective: "meetings" }),
        [],
        "sin lista de catálogo (publicar, revertir) no se juzga el catálogo",
    );
});

test("capture_variable / capture_value se conservan y no se exigen", () => {
    const t = simple();
    t.questions[0].options[0].captureVariable = "producto_interes";
    t.questions[0].options[0].captureValue = "Plan básico";
    assert.deepEqual(tree.validateQualifyingTreeForSave(t, { objective: "meetings" }), []);
    assert.deepEqual(tree.validateQualifyingTreeForSave(simple(), { objective: "meetings" }), []);
});

// ---------------------------------------------------------------------------
// Advertencia de la 4.ª pregunta
// ---------------------------------------------------------------------------
test("advertencia: a la 4.ª pregunta seguida, una sola y con el texto exacto", () => {
    const chain = (count) => mk(Array.from({ length: count }, (_, index) => q(
        `p${index + 1}`, `Pregunta ${index + 1}`,
        index + 1 === count
            ? [opt("si", "Sí", { outcome: "handoff" }), opt("no", "No", { outcome: "disqualify" })]
            : [opt("si", "Sí", { outcome: "continue", nextQuestionKey: `p${index + 2}` }), opt("no", "No", { outcome: "disqualify" })],
    )));
    const exact = "Tu recorrido ya va por la 4.ª pregunta seguida. Con cada pregunta extra, más clientes dejan de responder antes de agendar o de hablar con tu equipo. Deja solo las que cambian el camino. Los demás detalles pídelos en «Datos del lead» o déjalos para tu asesor.";
    assert.equal(warnings.DEEP_QUESTION_WARNING_MESSAGE, exact);
    const idsOf = (t) => warnings.collectQualifyingWarnings(t).filter((warning) => warning.id === "deep-question");
    assert.equal(idsOf(chain(3)).length, 0);
    const four = idsOf(chain(4));
    assert.equal(four.length, 1);
    assert.equal(idsOf(chain(6)).length, 1, "una sola por árbol");
    assert.equal(warnings.firstDeepQuestion(chain(6).questions).nodeKey, "p4");
});

// ---------------------------------------------------------------------------
// Texto de la pregunta con opciones numeradas
// ---------------------------------------------------------------------------
test("sin sedes la salida del bloque del árbol es idéntica a la de antes", () => {
    // El archivo anterior a este cambio (sin imports) se carga desde la historia de git: n8n y los tests dependen
    // de que, sin sedes, el texto no cambie ni un byte.
    let oldSource;
    try {
        oldSource = execFileSync("git", ["show", "e342397a:src/domain/bre/qualifyingTree.ts"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
    } catch {
        console.log("  (sin esa revisión en este clon: se omite la comparación con el archivo anterior)");
        return;
    }
    const dir = mkdtempSync(path.join(tmpdir(), "qualifying-baseline-"));
    const file = path.join(dir, "qualifyingTree.ts");
    writeFileSync(file, oldSource);
    const baseline = createJiti(import.meta.url)(file);
    const withAliases = simple();
    withAliases.questions[0].options[0].aliases = ["básico"];
    const multiline = mk([q("tipo", "¿Qué te interesa?", [
        opt("a", "Plan básico", { outcome: "handoff" }),
        opt("b", "Plan premium", { outcome: "continue", nextQuestionKey: "otra" }),
    ]), q("otra", "¿Cuándo?", [opt("x", "Hoy", { outcome: "qualify" }), opt("y", "Mañana", { outcome: "qualify" })])]);
    for (const objective of ["appointments", "meetings", undefined]) {
        for (const t of [simple(), withAliases, multiline]) {
            assert.equal(tree.buildQualifyingTreeBlock(t, objective), baseline.buildQualifyingTreeBlock(t, objective));
        }
    }
});

test("las sedes salen bajo su opción y se respetan los saltos de línea de una respuesta", () => {
    const t = mk([
        q("sede", "¿Cuál sede te queda mejor?", [
            opt("centro", "Centro", { outcome: "qualify", location: sede("Centro") }),
            opt("dos", "Línea uno\nlínea dos", { outcome: "qualify", location: sede("Norte") }),
        ]),
    ]);
    const rendered = tree.renderQualifyingQuestionForCustomer(t.questions[0]);
    assert.ok(rendered.startsWith("¿Cuál sede te queda mejor?\n\n1. Centro\nNombre: Centro\nUbicación:"), rendered);
    assert.ok(rendered.includes("2. Línea uno\nlínea dos\nNombre: Norte"), rendered);
    const plain = tree.renderQualifyingQuestionForCustomer(simple().questions[0]);
    assert.equal(plain, "¿Qué te interesa?\n\n1. Plan básico\n2. Plan premium", "sin sedes ni saltos, una opción por línea como siempre");
    const block = tree.buildQualifyingTreeBlock(t, "appointments");
    assert.match(block, /Nombre: Centro/);
});

// «Referencias» es opcional y por eso es lo primero que se cae sin que nadie lo note: el dueño pidió expresamente
// (2026-12-22) que lo que la persona escribe ahí llegue al asistente. Se comprueba el camino entero, no solo que se
// guarde: lo que ve el cliente, el bloque del prompt publicado y la respuesta determinista de «¿dónde están?».
test("lo escrito en «Referencias» de una sede llega al cliente y al prompt publicado", () => {
    const REFERENCIA = "Frente al parque, junto a la farmacia";
    const conReferencia = sede("Centro", { references: REFERENCIA });
    assert.match(loc.formatLocationForCustomer(conReferencia), /Referencias: Frente al parque, junto a la farmacia/);

    const t = mk([q("sede", "¿Cuál sede te queda mejor?", [{ ...opt("centro", "Centro"), location: conReferencia }])]);
    assert.match(tree.buildQualifyingTreeBlock(t, "appointments"), /Referencias: Frente al parque/,
        "sin esto el asistente no puede decirle al cliente cómo llegar");
    assert.match(tree.renderQualifyingQuestionForCustomer(t.questions[0]), /Referencias: Frente al parque/);

    // Vacío no inventa una línea en blanco en medio de los datos de la sede.
    assert.doesNotMatch(loc.formatLocationForCustomer(sede("Norte")), /Referencias/);
});

// ---------------------------------------------------------------------------
// Resumen de reglas del motor: lo nuevo anuncia el cambio
// ---------------------------------------------------------------------------
test("el resumen de reglas del motor anuncia sede, horario y producto", () => {
    const before = simple();
    const withSede = mk([
        q("tipo", "¿Qué te interesa?", [
            opt("a", "Plan básico", { outcome: "qualify", location: sede("Centro") }),
            opt("b", "Plan premium", { outcome: "qualify" }),
        ]),
    ]);
    const withOtherHours = JSON.parse(JSON.stringify(withSede));
    withOtherHours.questions[0].options[0].location.weeklyHours = hours({ monday: ["10:00", "12:00"] });
    const withProduct = JSON.parse(JSON.stringify(before));
    withProduct.questions[0].options[0].relatedProductName = "Plan Básico";
    const lines = (t) => summary.describeRuntimeRules(t);
    assert.notEqual(lines(before), lines(withSede));
    assert.notEqual(lines(withSede), lines(withOtherHours));
    assert.notEqual(lines(before), lines(withProduct));
});
