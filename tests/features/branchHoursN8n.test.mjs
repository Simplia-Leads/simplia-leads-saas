// Sede y horario de la sede en n8n (2026-12-21): los nodos de los JSON versionados, compilados y corridos aquí.
//   - los datos de una sede llegan enteros al cliente, sin partirla ni perder una línea en el troceador;
//   - `location_info` se responde directo;
//   - la confirmación lleva la sede que el cliente eligió y no se confirma fuera de su horario;
//   - sin sedes, los nodos producen lo mismo que antes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url);
const { presentQuestion } = jiti("../../supabase/functions/_shared/branch-questions.ts");
const { formatLocationForCustomer } = jiti("../../supabase/functions/_shared/qualifying-locations.ts");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const flows = Object.fromEntries(await Promise.all(["citas", "reuniones"].map(async (name) =>
    [name, JSON.parse(await readFile(path.join(root, `n8n/workflows/${name}.json`), "utf8"))])));
const node = (flow, name) => flows[flow].nodes.find((item) => item.name === name).parameters;

const week = (open, saturday) => ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => ({
    day, enabled: day === "saturday" ? Boolean(saturday) : day !== "sunday",
    startTime: day === "saturday" ? "10:00" : open, endTime: day === "saturday" ? "14:00" : "18:00",
}));
const branch = (name, extra = {}) => ({ name, address: `Av. Inventada 123 y Calle ${name}`, weeklyHours: week("09:00", true),
    mapsUrl: "https://maps.example.com/abc", references: "Frente al parque, segundo piso", ...extra });
const question = (options) => ({ nodeKey: "sedes", question: "¿En cuál de estas sedes desea agendar?", answerKind: "single_choice",
    options: options.map((option, index) => ({ optionKey: `o${index}`, outcome: "qualify", displayOrder: index + 1, ...option })) });

const nodes = (values) => (name) => ({ first: () => ({ json: values[name] ?? {} }), all: () => (values[`${name}[]`] ?? []).map((json) => ({ json })), item: { json: values[name] ?? {} } });
const run = async (flow, name, input, values = {}, self = {}) => (await new AsyncFunction("$input", "$", "$json", node(flow, name).jsCode)
    .call(self, { first: () => ({ json: input }), all: () => [{ json: input }] }, nodes({ Variables: { organization_name: "Negocio de prueba", emoji_mode: "moderate" }, ...values }), input))[0].json;
const reply = async (flow, runtime, message = "Quito") => (await run(flow, "QUALIFICATION_DIRECT_REPLY", runtime, { "Message & Date": { message } })).output;
const chunks = async (flow, output, runtime, emoji = "moderate") => {
    const parts = await run(flow, "RESPONSE_CHUNKER_FINAL", { output }, { QUALIFICATION_RUNTIME_ADVANCE: runtime, Variables: { emoji_mode: emoji } });
    return [1, 2, 3, 4, 5].map((index) => parts[`part_${index}`]).filter(Boolean).map((part) => part.replace(/\\n/g, "\n"));
};

const sedes = [branch("El Condado Shopping"), branch("Quicentro Sur"), branch("San Luis Shopping")];
const branchQuestion = presentQuestion(question([...sedes.map((location) => ({ label: location.name, location })), { label: "Otra ciudad" }]));

test("cada sede llega entera, un dato por línea, y ninguna queda partida entre dos mensajes", async () => {
    const runtime = { action: "ask", question: branchQuestion };
    const output = await reply("citas", runtime);
    assert.ok(output.includes(`• El Condado Shopping\n${formatLocationForCustomer(sedes[0])}`));
    for (const emoji of ["moderate", "none", "commercial_only"]) {
        const parts = await chunks("citas", output, runtime, emoji);
        assert.ok(parts.length >= 1 && parts.length <= 5);
        for (const location of sedes) {
            const holder = parts.filter((part) => part.includes(formatLocationForCustomer(location)));
            assert.equal(holder.length, 1, `${location.name} completa en un solo mensaje (${emoji})`);
        }
        const all = parts.join("\n\n");
        assert.ok(all.includes("• Otra ciudad"));
        assert.ok(all.indexOf("¿En cuál de estas sedes") < all.indexOf("• El Condado Shopping"));
    }
});

test("doce sedes caben en cinco mensajes sin perder ninguna línea", async () => {
    const many = Array.from({ length: 12 }, (_, index) => branch(`Sede de prueba ${index + 1}`, { references: "Referencia larga ".repeat(12).trim() }));
    const runtime = { action: "ask", question: presentQuestion(question(many.map((location) => ({ label: location.name, location })))) };
    const parts = await chunks("citas", await reply("citas", runtime), runtime);
    assert.ok(parts.length <= 5);
    for (const location of many) assert.equal(parts.filter((part) => part.includes(formatLocationForCustomer(location))).length, 1);
});

test("con una pregunta pendiente, la respuesta del modelo va antes y las sedes siguen enteras", async () => {
    const runtime = { stage: "enforce", action: "answer_catalog", status: "active", question: branchQuestion };
    const output = (await run("citas", "BOT_PARSE_RESPONSE", { choices: [{ message: { content: "Sí, contamos con joyas de oro de 18 quilates." } }] },
        { QUALIFICATION_RUNTIME_ADVANCE: runtime, "Message & Date": { message: "¿tiene joyas de oro?" } })).output;
    assert.match(output, /joyas de oro de 18 quilates/);
    const parts = await chunks("citas", output, runtime);
    for (const location of sedes) assert.equal(parts.filter((part) => part.includes(formatLocationForCustomer(location))).length, 1);
});

test("location_info se responde sin modelo, con la pregunta que sigue o el dato pendiente", async () => {
    for (const flow of ["citas", "reuniones"]) {
        assert.match(node(flow, "QUALIFICATION_RUNTIME_ADVANCE").jsCode, /const directActions = \[[^\]]*'location_info'/);
        assert.match(node(flow, "QUALIFICATION_RUNTIME_ADVANCE").jsCode, /lastAssistant: /);
    }
    const text = `Con gusto. Estos son los datos de la sede:\n\n${formatLocationForCustomer(sedes[1])}\n\n¿Desea agendar su cita en esta sede?`;
    const runtime = { action: "location_info", text };
    const output = await reply("citas", runtime, "¿dónde queda Quicentro Sur?");
    assert.equal(output, text);
    const parts = await chunks("citas", output, runtime);
    assert.equal(parts.filter((part) => part.includes(formatLocationForCustomer(sedes[1]))).length, 1);
    assert.match(parts.join("\n"), /¿Desea agendar su cita en esta sede\?/);
    assert.match(await reply("citas", { action: "location_info", text: "En Quito contamos con estas sedes.", question: branchQuestion }), /estas sedes\.\n\n¿En cuál[^]+• El Condado Shopping\nNombre/);
    assert.match(await reply("citas", { action: "location_info", text: "Horario", field: { question: "¿Me comparte su nombre?" } }), /Horario\n\n¿Me comparte su nombre\?$/);
    assert.match(await reply("citas", { action: "location_info", text: "Horario", firstContact: true, firstKind: "intent" }), /^Con gusto le ayudo\.\n\nHorario$/);
});

test("sin sedes, las opciones de una línea van como siempre", async () => {
    const runtime = { action: "ask", question: { text: "¿Qué busca?", options: ["Anillos", "Cadenas"], answerKind: "single_choice" } };
    assert.equal(await reply("citas", runtime), "¿Qué busca?\n\n• Anillos\n• Cadenas");
    assert.equal(await reply("reuniones", runtime), "¿Qué busca?\n\n• Anillos\n• Cadenas");
    const parts = await chunks("citas", await reply("citas", runtime), runtime);
    assert.match(parts.join("\n"), /• (?:\S+ )?Anillos\n• (?:\S+ )?Cadenas/);
});

test("reuniones: una respuesta de varias líneas no pierde texto en su troceador", async () => {
    const runtime = { action: "ask", question: { text: "¿Qué plan le interesa?", options: ["Plan básico\nHasta 5 personas\nSoporte por correo", "Plan completo\nSin límite"], answerKind: "single_choice" } };
    const all = (await chunks("reuniones", await reply("reuniones", runtime), runtime)).join("\n");
    for (const line of ["Plan básico", "Hasta 5 personas", "Soporte por correo", "Plan completo", "Sin límite"]) assert.ok(all.includes(line), line);
});

// ---------------------------------------------------------------------------------------------------------------------
const CONFIRMATION = (when, place) => `✅ Hemos recibido todos sus datos, Ana Pérez, le agradecemos mucho.\n¡Su cita ha sido agendada con éxito!\nLe esperamos el ${when} en ${place}.\n• Zona horaria: America/Guayaquil`;
const runtimeOf = (location, extra = {}) => ({ stage: "enforce", action: "ready_to_book", status: "qualified", lopdPending: false, objective: "appointments", location, durationMinutes: 30,
    freeSlots: { timezone: "America/Guayaquil", days: [], window: { days: 30, list: [
        { date: "2027-01-05", label: "martes 5 de enero", slots: ["09:00", "09:30", "10:00"] }, { date: "2027-01-06", label: "miércoles 6 de enero", slots: ["15:00"] }] } }, ...extra });
const confirm = async (text, runtime, message, extra = {}) => (await run("citas", "BOT_PARSE_RESPONSE", { choices: [{ message: { content: text } }] },
    { QUALIFICATION_RUNTIME_ADVANCE: runtime, "Message & Date": { message }, Variables: { organization_name: "Negocio de prueba", business_timezone: "America/Guayaquil", scheduling_mode: "no_email", conversation_id: 7 }, ...extra })).output;
const extracted = (output) => {
    const source = node("citas", "EXTRACT_CONFIRMATION_TEMPLATE").jsCode;
    const items = [{ json: { message: { type: "ai", data: { content: output } } } }];
    return new Function("$", "$input", "$json", "$items", "$now", source)(nodes({ Variables: { business_timezone: "America/Guayaquil", scheduling_mode: "no_email", conversation_id: 7 } }),
        { all: () => items, first: () => items[0] }, {}, () => [], {})[0].json;
};

test("la cita se guarda en la sede que eligió, aunque el modelo escriba otra o no diga «sede»", async () => {
    for (const place of ["la sede Norte", "la agencia Quicentro", "Centro Comercial El Condado Shopping", "el local del centro"]) {
        const output = await confirm(CONFIRMATION("2027-01-05 a las 10:00", place), runtimeOf(branch("C.C. El Condado Shopping")), "el 5 de enero a las 10:00");
        assert.match(output, /Le esperamos el 2027-01-05 a las 10:00 en la sede CC El Condado Shopping\./, place);
        const saved = extracted(output);
        assert.equal(saved.has_confirmation_block, true);
        assert.equal(saved.agency, "CC El Condado Shopping");
        assert.equal(saved.appointment_date, "2027-01-05");
        assert.equal(saved.appointment_time, "10:00");
    }
});

test("fuera del horario de la sede no se confirma, lo escriba como lo escriba", async () => {
    const runtime = runtimeOf(branch("El Condado Shopping"));
    for (const when of ["2027-01-05 a las 18:00", "05/01/2027 a las 17:45", "martes, 5 de enero de 2027 a las 20:00"]) {
        const output = await confirm(CONFIRMATION(when, "la sede El Condado Shopping"), runtime, "el 5 de enero a las 18:00");
        assert.doesNotMatch(output, /agendada/, when);
        assert.match(output, /Los martes atendemos en El Condado Shopping de 09:00 a 18:00[^]*- martes 5 de enero: 09:00/);
        assert.equal(extracted(output).has_confirmation_block, false);
    }
    const sunday = await confirm(CONFIRMATION("2027-01-03 a las 10:00", "la sede El Condado Shopping"), runtime, "el domingo 3 de enero a las 10:00");
    assert.match(sunday, /^Los domingos no atendemos en El Condado Shopping\./);
    // La última cita del día termina con la sede abierta.
    assert.match(await confirm(CONFIRMATION("2027-01-05 a las 17:30", "la sede El Condado Shopping"), runtime, "el 5 de enero a las 17:30"), /agendada con éxito/);
});

test("al mover una cita ya hecha se respeta el horario de esa sede y no se cambia la sede que pidió", async () => {
    const booked = { stage: "off", action: "disabled", reason: "booked", location: branch("El Condado Shopping"), durationMinutes: 30 };
    assert.match(await confirm(CONFIRMATION("2027-01-05 a las 20:00", "la sede El Condado Shopping"), booked, "muévala al 5 de enero a las 20:00"), /Los martes atendemos/);
    assert.match(await confirm(CONFIRMATION("2027-01-05 a las 20:00", "la sede Sur"), booked, "muévala al 5 de enero a las 20:00 en la Sur"), /en la sede Sur/);
});

test("un negocio de citas sin sedes en sus preguntas confirma igual que antes", async () => {
    const text = CONFIRMATION("2027-01-05 a las 20:00", "la agencia Norte");
    const runtime = runtimeOf(undefined);
    delete runtime.location;
    assert.match(await confirm(text, runtime, "el 5 de enero a las 20:00"), /Le esperamos el 2027-01-05 a las 20:00 en la agencia Norte\./);
});

test("la barrera final manda el día y la hora, y el cliente lee el motivo del rechazo", async () => {
    for (const [flow, gates] of [["citas", ["QUALIFICATION_PREPAY_GATE", "QUALIFICATION_FINAL_BOOKING_GATE"]], ["reuniones", ["QUALIFICATION_FINAL_BOOKING_GATE"]]]) {
        for (const gate of gates) {
            let sent = null;
            const self = { helpers: { httpRequest: async (request) => { sent = JSON.parse(request.body); return { allowed: false, reason: "outside_branch_hours", message: "Fuera de horario." }; } } };
            const result = await run(flow, gate, {}, { QUALIFICATION_RUNTIME_ADVANCE: { stage: "enforce", requestId: "r1" },
                Variables: { bot_runtime_secret: "s", organization_id: "o", project_id: "p", conversation_id: 7 },
                // Cada flujo entrega la confirmación con su forma: citas en la raíz, reuniones dentro de `output`.
                EXTRACT_CONFIRMATION_TEMPLATE: flow === "citas" ? extracted(CONFIRMATION("2027-01-05 a las 20:00", "la sede Norte"))
                    : { output: { appointment_date: "2027-01-05", appointment_time: "20:00:00" } } }, self);
            assert.equal(sent.appointmentDate, "2027-01-05");
            assert.equal(sent.appointmentTime, "20:00");
            assert.equal(result.allowed, false);
            assert.equal(result.message, "Fuera de horario.");
        }
        const expression = node(flow, "QUALIFICATION_BOOKING_BLOCKED").jsonBody.match(/\{\{ ([^]+?) \}\}/)[1];
        const content = (json) => JSON.parse(new Function("$json", `return ${expression}`)(json));
        assert.equal(content({ message: "Fuera de horario." }), "Fuera de horario.");
        assert.equal(content({ missingFields: ["correo"] }), "Antes de reservar, necesito completar la calificación y los datos pendientes: correo. Puedo ayudarte con eso ahora.");
    }
});

test("el parche es idempotente y no toca ninguna nota", async () => {
    const { patchWorkflow } = await import(pathToFileURL(path.join(root, "scripts/n8n_sede_y_horario_2026-12-21.mjs")).href);
    for (const [name, workflow] of Object.entries(flows)) {
        const copy = structuredClone(workflow);
        patchWorkflow(copy);
        assert.deepEqual(copy, workflow, `${name}: aplicado dos veces da lo mismo`);
    }
});
