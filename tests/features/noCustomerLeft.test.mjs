// Que ningún cliente se quede sin respuesta (docs/qualification/MAPA_DE_LA_CONVERSACION.md, fase 4). Corre el código
// real de los nodos de n8n, con la red simulada: qué se le escribe al cliente, qué se registra y si el error sigue.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const { summarizeAssistantIncidents, describeLeadToAttend, LEAD_ATTEND_REASON_LABEL } = createJiti(import.meta.url)("../../src/domain/lead/leadCard.ts");

const VARIABLES = { url_chatwoot: "https://chat.test/api/v1/accounts/1/", conversation_id: 7, chatwoot_api_token: "tok",
    bot_runtime_secret: "secret", organization_id: "org", project_id: "proj", organization_name: "Negocio" };

const run = async (flow, name, { input = {}, values = {}, runtimeReply = { ok: true, notify: true }, chatwootFails = false } = {}) => {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));
    const code = workflow.nodes.find((node) => node.name === name).parameters.jsCode;
    const calls = { messages: [], incidents: [] };
    const httpRequest = async ({ url, body }) => {
        const parsed = JSON.parse(body);
        if (url.includes("qualification-runtime-api")) {
            calls.incidents.push(parsed);
            return runtimeReply;
        }
        if (chatwootFails) throw new Error("Chatwoot caído");
        calls.messages.push({ url, ...parsed });
        return {};
    };
    const lookup = (nodeName) => ({ first: () => ({ json: ({ Variables: VARIABLES, ...values })[nodeName] ?? {} }), all: () => [] });
    let error = null;
    let result;
    try {
        result = await new AsyncFunction("$input", "$", code).call({ helpers: { httpRequest } }, { first: () => ({ json: input }) }, lookup);
    } catch (thrown) {
        error = thrown;
    }
    return { calls, error, result };
};

for (const flow of ["citas", "reuniones"]) {
    test(`${flow}: si OpenAI rechaza la petición, el cliente recibe una respuesta y Simplia sigue recibiendo el aviso`, async () => {
        const { calls, error } = await run(flow, "BOT_PARSE_RESPONSE", { input: { error: { message: "You exceeded your current quota" } } });
        assert.match(error.message, /OpenAI rechazó la petición: You exceeded/, "el error sigue su curso: de ahí sale el aviso a Simplia");
        assert.equal(calls.messages.length, 1);
        assert.match(calls.messages[0].content, /tuve un inconveniente para responderle/);
        assert.equal(calls.messages[0].private, false);
        assert.equal(calls.messages[0].url, "https://chat.test/api/v1/accounts/1/conversations/7/messages");
        assert.deepEqual(calls.incidents.map((item) => item.kind), ["model_failed"]);
        assert.match(calls.incidents[0].detail, /quota/);
    });

    test(`${flow}: una respuesta vacía del modelo tampoco deja al cliente sin nada`, async () => {
        const { calls, error } = await run(flow, "BOT_PARSE_RESPONSE", { input: { choices: [{ message: { content: "" }, finish_reason: "length" }] } });
        assert.match(error.message, /respuesta vacía/);
        assert.equal(calls.messages.length, 1);
        assert.deepEqual(calls.incidents.map((item) => item.kind), ["model_failed"]);
    });

    test(`${flow}: si la llamada no llega a responder, igual`, async () => {
        const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", { input: { error: { message: "timeout" } } });
        assert.match(error.message, /No se pudo llamar a OpenAI: timeout/);
        assert.match(calls.messages[0].content, /tuve un inconveniente/);
        assert.deepEqual(calls.incidents.map((item) => item.kind), ["model_failed"]);
    });

    test(`${flow}: si Chatwoot también falla, el error original sigue siendo el que se reporta`, async () => {
        const { error, calls } = await run(flow, "ASSISTANT_FAILURE_NOTICE", { input: { error: { message: "timeout" } }, chatwootFails: true });
        assert.match(error.message, /timeout/);
        assert.equal(calls.incidents.length, 1, "el registro no depende de Chatwoot");
    });

    test(`${flow}: un audio que no se puede transcribir pide que lo escriba`, async () => {
        const { calls, error } = await run(flow, "AUDIO_FAILURE_NOTICE", { input: { error: { message: "Invalid file" } } });
        assert.match(error.message, /No se pudo procesar el audio/);
        assert.match(calls.messages[0].content, /no pude escuchar su audio/);
        assert.deepEqual(calls.incidents.map((item) => item.kind), ["audio_failed"]);
    });

    const hours = {
        monday: { enabled: true, start: "09:00", end: "18:00" }, tuesday: { enabled: true, start: "09:00", end: "18:00" },
        wednesday: { enabled: true, start: "09:00", end: "18:00" }, thursday: { enabled: true, start: "09:00", end: "18:00" },
        friday: { enabled: true, start: "09:00", end: "18:00" }, saturday: { enabled: false }, sunday: { enabled: false },
    };
    const outOfHours = (schedule, extra = {}) => run(flow, "OUT_OF_HOURS_NOTICE", {
        values: { "activation schedule": { debug_schedule: { serviceHours: hours, ...schedule } }, "Incoming Message?": { body: { sender: { custom_attributes: {} } } }, ...extra.values },
        runtimeReply: extra.runtimeReply,
    });

    test(`${flow}: fuera de horario le dice cuándo le responderán`, async () => {
        const before = await outOfHours({ day: 1, minutes: 7 * 60 });
        assert.match(before.calls.messages[0].content, /fuera de horario\. Le responderemos a partir de hoy a las 09:00\.$/);
        const after = await outOfHours({ day: 1, minutes: 20 * 60 });
        assert.match(after.calls.messages[0].content, /a partir de mañana a las 09:00\.$/);
        const friday = await outOfHours({ day: 5, minutes: 20 * 60 });
        assert.match(friday.calls.messages[0].content, /a partir de el lunes a las 09:00\.$/);
        assert.deepEqual(before.calls.incidents.map((item) => item.kind), ["out_of_hours"]);
    });

    test(`${flow}: fuera de horario, un solo aviso por conversación`, async () => {
        const repeated = await outOfHours({ day: 1, minutes: 20 * 60 }, { runtimeReply: { ok: true, notify: false } });
        assert.equal(repeated.calls.messages.length, 0);
    });

    test(`${flow}: sin aviso con el asistente apagado o con una persona atendiendo`, async () => {
        const off = await outOfHours({ reason: "bot_disabled" });
        assert.equal(off.calls.messages.length + off.calls.incidents.length, 0);
        const person = await outOfHours({ day: 1, minutes: 20 * 60 }, { values: { "Incoming Message?": { body: { sender: { custom_attributes: { agente: true } } } } } });
        assert.equal(person.calls.messages.length + person.calls.incidents.length, 0);
    });

    test(`${flow}: si no hay ningún día abierto, no inventa una hora`, async () => {
        const closed = await run(flow, "OUT_OF_HOURS_NOTICE", {
            values: { "activation schedule": { debug_schedule: { serviceHours: {}, day: 1, minutes: 600 } }, "Incoming Message?": { body: { sender: { custom_attributes: {} } } } },
        });
        assert.match(closed.calls.messages[0].content, /en cuanto estemos disponibles\.$/);
    });
}

test("el aviso en la app le dice al dueño qué hacer, según la causa", () => {
    const incident = (detail, kind = "model_failed") => ({ kind, detail, createdAt: "2026-11-05T10:00:00Z" });
    assert.equal(summarizeAssistantIncidents([]), null);
    assert.equal(summarizeAssistantIncidents([incident("x", "out_of_hours")]), null, "fuera de horario no es un fallo");
    const noCredit = summarizeAssistantIncidents([incident("You exceeded your current quota"), incident("You exceeded your current quota")]);
    assert.equal(noCredit.cause, "no_credit");
    assert.match(noCredit.message, /^El asistente no pudo responder 2 mensajes en las últimas 24 horas\. Tu cuenta de OpenAI se quedó sin saldo/);
    const badKey = summarizeAssistantIncidents([incident("Incorrect API key provided: [clave]")]);
    assert.equal(badKey.cause, "invalid_key");
    assert.match(badKey.message, /^El asistente no pudo responder 1 mensaje en/);
    assert.match(badKey.message, /Tu clave de OpenAI no es válida/);
    assert.equal(summarizeAssistantIncidents([incident("timeout")]).cause, "other");
});

test("el aviso manda a la pestaña donde de verdad está la clave de OpenAI", () => {
    const page = readFileSync(new URL("../../src/features/sales-assistant/ui/SalesAssistantPage.tsx", import.meta.url), "utf8");
    const tab = page.slice(page.indexOf('<TabsContent value="cuenta"'), page.indexOf('<TabsContent value="asistente"'));
    assert.match(tab, /<OpenAiBotKeyCard/, "la tarjeta se movió de pestaña: hay que actualizar el aviso");
    assert.match(page, /Cuenta y objetivo/);
    const message = summarizeAssistantIncidents([{ kind: "model_failed", detail: "Incorrect API key", createdAt: "2026-11-05T10:00:00Z" }]).message;
    assert.match(message, /Asistente de Ventas → Cuenta y objetivo/);
});

test("«Leads para atender» suelta el incidente en cuanto alguien le responde al cliente", () => {
    // Antes solo miraba qualification_turns, y la etapa de datos no escribe ahí: quedaba marcado hasta 3 días.
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    const latest = readdirSync(dir).filter((file) => file.endsWith(".sql")).sort().reverse()
        .map((file) => readFileSync(new URL(file, dir), "utf8"))
        .find((sql) => sql.includes("create or replace function public.leads_to_attend"));
    assert.match(latest, /m\.message_direction = 'outgoing'/);
    assert.match(latest, /m\.created_at_chatwoot > i\.created_at \+ interval '30 seconds'/, "el margen deja fuera el aviso del propio incidente");
});

test("la lista explica los dos motivos nuevos", () => {
    const lead = { conversationId: "1", waitingSince: "2026-11-05T10:00:00Z", product: null, leadName: null, contact: null, missingFields: [], appointmentDate: null, appointmentTime: null };
    assert.equal(LEAD_ATTEND_REASON_LABEL.assistant_failed, "El asistente no pudo responder");
    assert.equal(LEAD_ATTEND_REASON_LABEL.out_of_hours, "Escribió fuera de horario");
    assert.match(describeLeadToAttend({ ...lead, reason: "assistant_failed" }), /escríbale/i);
    assert.match(describeLeadToAttend({ ...lead, reason: "out_of_hours" }), /cuando abran/);
});
