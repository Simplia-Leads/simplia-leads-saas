/**
 * Negocios de demostración del entorno de pruebas (2026-12-26): las especificaciones de
 * scripts/pruebas/negocios-demo/ pasan las mismas reglas con las que el servidor guarda, y cada escenario que el dueño
 * va a probar está de verdad en la configuración (sedes con su propio horario, un asesor por producto).
 * Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md §«Negocios de prueba y escenarios». Datos inventados.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { loadSpecs, relatedProducts, validateSpec } from "../../scripts/pruebas/configurar-negocios-demo.mjs";
import { createConversation, models } from "../conversation/simulator.mjs";

const results = [];
const test = (name, fn) => results.push(Promise.resolve().then(fn).then(
    () => console.log(`ok - ${name}`),
    (error) => {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    },
));

const specs = new Map(loadSpecs().map((spec) => [spec.key, spec]));
const test100 = specs.get("test100");
const prodeseg = specs.get("prodeseg-test");
const clone = (value) => JSON.parse(JSON.stringify(value));
const fold = (value) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

test("hay una especificación por negocio de demostración, una de citas y otra de reuniones", () => {
    assert.equal(test100?.objective, "appointments");
    assert.equal(prodeseg?.objective, "meetings");
});

test("las dos especificaciones pasan las reglas del servidor", () => {
    for (const spec of specs.values()) assert.deepEqual(validateSpec(spec), [], spec.key);
});

test("Test 100: toda salida hacia la cita es una sede con su propio horario, dentro de la agenda", () => {
    const sede = test100.qualifying.questions.find((question) => question.nodeKey === "sede");
    const qualifies = test100.qualifying.questions.flatMap((question) => question.options.filter((option) => option.outcome === "qualify"));
    assert.equal(qualifies.length, 3);
    for (const option of qualifies) assert.ok(sede.options.includes(option) && option.location, option.label);

    const hours = (option) => Object.fromEntries(option.location.weeklyHours.filter((day) => day.enabled).map((day) => [day.day, day]));
    const [norte, cumbaya, guayaquil] = sede.options.map(hours);
    assert.equal(cumbaya.saturday?.startTime, "09:00", "Cumbayá atiende el sábado");
    assert.equal(norte.saturday, undefined, "la Sede Norte no atiende el sábado");
    assert.equal(guayaquil.monday.endTime, "13:00", "Guayaquil cierra a la 1 de la tarde");

    const agenda = Object.fromEntries(test100.agenda.weeklyHours.filter((day) => day.enabled).map((day) => [day.day, day]));
    for (const option of sede.options) {
        for (const day of option.location.weeklyHours.filter((item) => item.enabled)) {
            const window = agenda[day.day];
            assert.ok(window && window.startTime <= day.startTime && day.endTime <= window.endTime,
                `${option.label}, ${day.day}: la agenda general debe cubrir el horario de la sede`);
        }
    }
});

test("Test 100: la placa se pide solo en la ruta vehicular y la moto se descalifica", () => {
    const placa = test100.leadFields.find((field) => field.customKey === "placa_vehiculo");
    assert.deepEqual(placa.conditionExitRefs.map((ref) => ref.optionKey).sort(), ["inspeccion", "particular"]);
    const uso = test100.qualifying.questions.find((question) => question.nodeKey === "uso_vehiculo");
    assert.equal(uso.options.find((option) => option.optionKey === "moto").outcome, "disqualify");
});

test("Prodeseg Test: cada salida al equipo con producto le llega a un asesor que lo atiende", () => {
    const owners = new Map();
    for (const advisor of prodeseg.advisors) for (const product of advisor.products) owners.set(fold(product), advisor.group);
    const related = relatedProducts(prodeseg.qualifying);
    assert.ok(related.length >= 6);
    for (const product of related) assert.ok(owners.has(fold(product)), product);
    const generalist = prodeseg.advisors.filter((advisor) => !advisor.products.length);
    assert.equal(generalist.length, 1, "un generalista para lo que no tiene producto");
    assert.ok(generalist[0].schedule?.monday?.enabled && !generalist[0].schedule.saturday.enabled, "con turno de lunes a viernes");
});

test("Prodeseg Test: reuniones de 30 minutos con 3 cupos, y correo y ciudad obligatorios", () => {
    assert.equal(prodeseg.agenda.durationMinutes, 30);
    assert.equal(prodeseg.agenda.capacityPerSlot, 3);
    for (const key of ["email", "city"]) {
        const field = prodeseg.leadFields.find((item) => item.fieldKey === key);
        assert.ok(field.enabled && field.required, key);
    }
});

test("los validadores rechazan de verdad: sin sede no hay cita en citas", () => {
    const broken = clone(test100);
    delete broken.qualifying.questions.find((question) => question.nodeKey === "sede").options[0].location;
    assert.ok(validateSpec(broken).some((error) => /sede/i.test(error)));
});

test("los validadores rechazan de verdad: un producto relacionado que no está en el catálogo", () => {
    const broken = clone(prodeseg);
    broken.qualifying.questions.find((question) => question.nodeKey === "seguro_asesoria").options[0].relatedProductName = "Seguro Inventado";
    assert.ok(validateSpec(broken).some((error) => error.includes("Seguro Inventado")));
});

// Codex, PR #148: «ciudad» sin etiqueta pasaba el ensayo y el servidor lo rechazaba a mitad del guardado.
test("un dato activo sin etiqueta se rechaza en el ensayo, salvo los cuatro que el servidor rellena", () => {
    const broken = clone(test100);
    delete broken.leadFields.find((field) => field.fieldKey === "city").label;
    assert.ok(validateSpec(broken).some((error) => error.includes("«city» necesita etiqueta")));
    const defaults = clone(test100);
    for (const field of defaults.leadFields) if (["full_name", "phone", "email", "national_id"].includes(field.fieldKey)) delete field.label;
    assert.deepEqual(validateSpec(defaults), []);
});

test("el ensayo rechaza horarios al revés y una agenda sin zona horaria", () => {
    const broken = clone(prodeseg);
    broken.serviceHours.tuesday = { enabled: true, start: "23:00", end: "12:00" };
    delete broken.agenda.timezone;
    const errors = validateSpec(broken);
    assert.ok(errors.some((error) => /tuesday: debe terminar/.test(error)));
    assert.ok(errors.some((error) => /agenda necesita una zona horaria/.test(error)));
});

test("una especificación con un correo no se acepta (el repositorio es público)", () => {
    const broken = clone(test100);
    broken.summary = "Contacto: alguien@example.com";
    assert.ok(validateSpec(broken).some((error) => /correos/.test(error)));
});

test("el horario del asistente cubre todo el día, todos los días, para probar a cualquier hora", () => {
    for (const spec of specs.values()) {
        for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]) {
            assert.deepEqual(spec.serviceHours[day], { enabled: true, start: "00:00", end: "23:59" }, `${spec.key} ${day}`);
        }
    }
});

// The real engine and n8n nodes, no model (tests/conversation/simulator.mjs): the scenarios in the doc happen.
const talk = async (spec, messages, model = models.none) => {
    const conversation = createConversation({
        fixture: { business: spec.name, objective: spec.objective, tree: spec.qualifying, leadFields: spec.leadFields, country: "EC" },
        flow: spec.objective === "appointments" ? "citas" : "reuniones",
        model,
    });
    for (const message of messages) await conversation.send(message);
    return conversation.request;
};

test("Test 100: «mi carro particular» va directo a la pregunta de la sede", async () => {
    const request = await talk(test100, ["Quiero cotizar el seguro de mi carro particular"]);
    assert.equal(request.state.nodeKey, "sede");
});

test("Test 100: el cliente cambia de sede después de elegirla", async () => {
    const request = await talk(test100, ["Hola", "Cotizar un seguro", "Seguro de hogar", "Sede Guayaquil", "Mejor en la sede de Cumbayá"], models.undecided);
    assert.equal(request.state.location?.name, "Sede Cumbayá");
});

test("Test 100: una motocicleta se descalifica y un siniestro pasa al equipo con su producto", async () => {
    assert.equal((await talk(test100, ["Hola", "Cotizar un seguro", "Seguro vehicular", "Es una motocicleta"])).status, "disqualified");
    const siniestro = await talk(test100, ["Hola", "Quiero reportar un siniestro"]);
    assert.equal(siniestro.state.exit.relatedProductName, "Gestión de siniestros");
});

test("Prodeseg Test: cada respuesta que pasa al equipo lleva el producto de un asesor distinto", async () => {
    const ownerOf = (product) => prodeseg.advisors.find((advisor) => advisor.products.map(fold).includes(fold(product)))?.group;
    const cases = [
        [["Quiero asesoría", "Seguro Vehicular"], "Operador 1"],
        [["Quiero asesoría", "Seguro Médico"], "Operador 2"],
        [["Quiero asesoría", "Seguro de Vida"], "Operador 3"],
        [["Quiero asesoría", "Seguro de Hogar"], "Operador 4"],
        [["Quiero una cotización", "Seguro para mi empresa"], "Operador 4"],
    ];
    for (const [messages, group] of cases) {
        const request = await talk(prodeseg, ["Hola", ...messages]);
        assert.equal(ownerOf(request.state.exit.relatedProductName), group, messages.join(" → "));
    }
    const unsure = await talk(prodeseg, ["Hola", "Quiero asesoría", "No estoy seguro"]);
    assert.equal(unsure.state.exit.relatedProductName ?? null, null, "sin producto: le toca al generalista");
});

test("Prodeseg Test: quien ya tiene seguro médico y no busca cambiarlo se descalifica", async () => {
    const request = await talk(prodeseg, ["Hola", "Quiero una cotización", "Seguro Médico", "Ya tengo un seguro médico y no busco cambiarlo"]);
    assert.equal(request.status, "disqualified");
});

test("el script se niega a escribir en producción antes de tocar nada", () => {
    const run = spawnSync(process.execPath, [
        "scripts/pruebas/configurar-negocios-demo.mjs", "--env=produccion", "--confirmar-produccion", "--apply",
    ], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /solo existen en pruebas/);
});

await Promise.all(results);
