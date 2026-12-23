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

const load = (flow) => JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url)));

const run = async (flow, name, { input = {}, values = {}, runtimeReply = { ok: true, notify: true }, chatwootFails = false, prevNode } = {}) => {
    const workflow = load(flow);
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
        result = await new AsyncFunction("$input", "$", "$prevNode", code).call({ helpers: { httpRequest } }, { first: () => ({ json: input }) }, lookup, prevNode);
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

    // Las tres formas son las reales de n8n, leídas con un flujo desechable el 2026-11-05: cada tipo de nodo trae el
    // error en un sitio distinto, y Code le agrega « [line N]».
    test(`${flow}: si falla el motor, el cliente recibe una respuesta y Simplia sabe qué nodo fue`, async () => {
        const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
            prevNode: { name: "QUALIFICATION_RUNTIME_ADVANCE" },
            input: { error: "Qualification runtime returned an invalid response. [line 30]" },
        });
        assert.equal(error.message, "Falló QUALIFICATION_RUNTIME_ADVANCE: Qualification runtime returned an invalid response.");
        assert.match(calls.messages[0].content, /tuve un inconveniente/);
        assert.deepEqual(calls.incidents.map((item) => item.kind), ["model_failed"]);
        assert.match(calls.incidents[0].detail, /^QUALIFICATION_RUNTIME_ADVANCE: /);
    });

    test(`${flow}: un fallo de base de datos se lee bien, no como [object Object]`, async () => {
        const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
            prevNode: { name: "BOT_LOAD_MEMORY" },
            input: { message: "division by zero", error: { level: "warning", description: "Failed query: select 1/0" } },
        });
        assert.equal(error.message, "Falló BOT_LOAD_MEMORY: division by zero");
        assert.equal(calls.incidents[0].detail, "BOT_LOAD_MEMORY: division by zero");
        assert.equal(calls.messages.length, 1);
    });

    test(`${flow}: un error de HTTP también`, async () => {
        const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
            prevNode: { name: "CHANNEL" },
            input: { headers: {}, body: {}, error: { message: "500 - \"\"", name: "AxiosError" } },
        });
        assert.equal(error.message, "Falló CHANNEL: 500 - \"\"");
        assert.equal(calls.messages.length, 1);
    });

    test(`${flow}: si BOT_PARSE_RESPONSE ya le avisó al cliente, no hay una segunda disculpa`, async () => {
        for (const text of ["OpenAI rechazó la petición: quota [line 30]", "OpenAI devolvió una respuesta vacía (finish_reason: length). [line 41]"]) {
            const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", { prevNode: { name: "BOT_PARSE_RESPONSE" }, input: { error: text } });
            assert.equal(calls.messages.length, 0);
            assert.equal(calls.incidents.length, 0);
            assert.ok(text.startsWith(error.message), "el error sigue su curso, sin cambiar");
        }
    });

    test(`${flow}: una falla inesperada dentro de BOT_PARSE_RESPONSE sí avisa`, async () => {
        const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
            prevNode: { name: "BOT_PARSE_RESPONSE" }, input: { error: "Cannot read properties of undefined [line 90]" },
        });
        assert.match(error.message, /^Falló BOT_PARSE_RESPONSE: /);
        assert.equal(calls.messages.length, 1);
    });

    const clean = (name) => name.replace(/[​-‍﻿]/g, "");
    // Ya tienen su propio camino, o corren cuando el cliente ya recibió su respuesta.
    const OWN_PATH = new Set(["BOT_OPENAI_CHAT", "ASSISTANT_FAILURE_NOTICE", "AUDIO_FAILURE_NOTICE", "Download Audio1", "BOT_WHISPER_TRANSCRIBE", "RAG_EMBED_QUERY"]);
    const AFTER_REPLY = new Set(["Send a message", "log appointment status cancelled"]);
    const REPLY = /^(Answer \d|message The number|Message successfully)/;
    const spine = (workflow) => {
        const out = (name) => (workflow.connections[name]?.main ?? []).flat().map((item) => item.node);
        const seen = new Set();
        const pending = (workflow.connections["Agent?"].main[0] ?? []).map((item) => item.node);
        while (pending.length) {
            const name = pending.shift();
            if (seen.has(name)) continue;
            seen.add(name);
            // Get Chat History1 abre la rama que corre después de responder.
            if (REPLY.test(name) || name === "Get Chat History1") continue;
            pending.push(...out(name));
        }
        return workflow.nodes.filter((node) => seen.has(node.name) && /\.(code|postgres|httpRequest|redis)$/.test(node.type)
            && !REPLY.test(node.name) && node.name !== "Get Chat History1" && !OWN_PATH.has(node.name) && !AFTER_REPLY.has(node.name));
    };

    test(`${flow}: todo lo que puede fallar antes de la primera respuesta avisa al cliente`, () => {
        const workflow = load(flow);
        const nodes = spine(workflow);
        assert.ok(nodes.length >= 30, `se esperaban al menos 30 nodos, hay ${nodes.length}`);
        for (const node of nodes) {
            assert.equal(node.onError, "continueErrorOutput", `${clean(node.name)} deja al cliente sin respuesta si falla`);
            assert.ok((workflow.connections[node.name].main[1] ?? []).some((item) => item.node === "ASSISTANT_FAILURE_NOTICE"), `${clean(node.name)} no llega al aviso`);
        }
    });

    test(`${flow}: el aviso corre antes que la rama normal`, () => {
        // Un nodo con alwaysOutputData activa las DOS salidas al fallar, y n8n corre primero la rama de más arriba del
        // lienzo. Con el aviso abajo, el cliente recibe una respuesta sin memoria y después la disculpa.
        const workflow = load(flow);
        const notice = workflow.nodes.find((node) => node.name === "ASSISTANT_FAILURE_NOTICE");
        const position = (name) => workflow.nodes.find((node) => node.name === name).position;
        const withBothOutputs = spine(workflow).filter((node) => node.alwaysOutputData);
        assert.ok(withBothOutputs.length >= 5, "los nodos con alwaysOutputData son justo los que hacen falta aquí");
        for (const node of spine(workflow)) {
            for (const next of workflow.connections[node.name].main[0] ?? []) {
                assert.ok(notice.position[1] < position(next.node)[1], `${next.node} queda arriba del aviso`);
            }
        }
    });

    // OPENAI_ACCOUNT_FAILURE_2026_12_02 (Metrovalores, ejecuciones 231213 y 231237): la cuenta de OpenAI DEL NEGOCIO sin
    // saldo o con la clave inválida la arregla el negocio. El cliente recibe su disculpa, queda el incidente y el
    // negocio recibe el aviso y el correo; lo único que cambia es que el error ya no sigue hacia Simplia.
    const NO_CREDITS = "You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.";
    const businessOwned = { ok: true, notify: true, accountFailure: "no_credit", alertSimplia: false };

    test(`${flow}: sin saldo en la cuenta del negocio, el cliente recibe su disculpa y Simplia no recibe la alerta`, async () => {
        const { calls, error, result } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
            prevNode: { name: "BOT_OPENAI_CHAT" }, input: { error: { message: NO_CREDITS } }, runtimeReply: businessOwned,
        });
        assert.equal(error, null, "no lanza: n8n no avisa a Simplia");
        assert.deepEqual(result, [], "y no sigue con nada");
        assert.match(calls.messages[0].content, /tuve un inconveniente para responderle/);
        assert.equal(calls.incidents[0].source, "openai");
        assert.match(calls.incidents[0].detail, /^BOT_OPENAI_CHAT: You have no credits remaining/);
    });

    test(`${flow}: si la función no dice que es del negocio (clave de Simplia o sin respuesta), Simplia sí se entera`, async () => {
        for (const runtimeReply of [{ ok: true, notify: true, accountFailure: null, alertSimplia: true }, { ok: true, notify: true }, null]) {
            const { error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
                prevNode: { name: "BOT_OPENAI_CHAT" }, input: { error: { message: NO_CREDITS } }, runtimeReply,
            });
            assert.match(error.message, /^No se pudo llamar a OpenAI: You have no credits remaining/);
        }
    });

    test(`${flow}: solo BOT_OPENAI_CHAT puede callar la alerta en el aviso general`, async () => {
        const { calls, error } = await run(flow, "ASSISTANT_FAILURE_NOTICE", {
            prevNode: { name: "CHANNEL" }, input: { error: { message: "401 - unauthorized" } }, runtimeReply: businessOwned,
        });
        assert.match(error.message, /^Falló CHANNEL: /, "otro nodo con alwaysOutputData seguiría con datos vacíos si no lanzara");
        assert.equal(calls.incidents[0].source, "other");
    });

    test(`${flow}: la respuesta de error de OpenAI tampoco alerta a Simplia si la cuenta es del negocio`, async () => {
        const quiet = await run(flow, "BOT_PARSE_RESPONSE", {
            input: { error: { message: "You exceeded your current quota", code: "insufficient_quota" } }, runtimeReply: businessOwned,
        });
        assert.equal(quiet.error, null);
        assert.deepEqual(quiet.result, []);
        assert.equal(quiet.calls.messages.length, 1);
        assert.equal(quiet.calls.incidents[0].source, "openai");
        const loud = await run(flow, "BOT_PARSE_RESPONSE", { input: { error: { message: "The server had an error" } } });
        assert.match(loud.error.message, /^OpenAI rechazó la petición: /);
    });

    test(`${flow}: un audio sin saldo en la cuenta del negocio pide que lo escriba, sin alerta a Simplia`, async () => {
        const quiet = await run(flow, "AUDIO_FAILURE_NOTICE", {
            prevNode: { name: "BOT_WHISPER_TRANSCRIBE" }, input: { error: { message: "429 - insufficient_quota" } }, runtimeReply: businessOwned,
        });
        assert.equal(quiet.error, null);
        assert.match(quiet.calls.messages[0].content, /no pude escuchar su audio/);
        assert.equal(quiet.calls.incidents[0].source, "openai");
        const download = await run(flow, "AUDIO_FAILURE_NOTICE", {
            prevNode: { name: "Download Audio1" }, input: { error: { message: "404" } }, runtimeReply: businessOwned,
        });
        assert.match(download.error.message, /No se pudo procesar el audio/, "descargar de Chatwoot no es la cuenta de OpenAI");
    });

    test(`${flow}: callar la alerta solo es seguro sin alwaysOutputData en los nodos que fallan`, () => {
        const workflow = load(flow);
        for (const name of ["BOT_OPENAI_CHAT", "BOT_PARSE_RESPONSE", "BOT_WHISPER_TRANSCRIBE"]) {
            assert.ok(!workflow.nodes.find((node) => node.name === name).alwaysOutputData, `${name}: su salida normal correría con datos vacíos`);
        }
    });

    test(`${flow}: un audio que no se puede transcribir pide que lo escriba`, async () => {
        const { calls, error } = await run(flow, "AUDIO_FAILURE_NOTICE", { input: { error: { message: "Invalid file" } } });
        assert.match(error.message, /No se pudo procesar el audio/);
        assert.match(calls.messages[0].content, /no pude escuchar su audio/);
        assert.deepEqual(calls.incidents.map((item) => item.kind), ["audio_failed"]);
    });

    // Lo que de verdad tiene `Incoming Message?`: la fila de BOT_DELIVERY_CLAIM, sin `body`. El mensaje (y `agente`, la
    // casilla «Seguimiento manual») se lee del Webhook: N8N_WORKFLOW.md §18, incidente del 2026-12-23.
    const CLAIM_ROW = { first_time: true };
    const hours = {
        monday: { enabled: true, start: "09:00", end: "18:00" }, tuesday: { enabled: true, start: "09:00", end: "18:00" },
        wednesday: { enabled: true, start: "09:00", end: "18:00" }, thursday: { enabled: true, start: "09:00", end: "18:00" },
        friday: { enabled: true, start: "09:00", end: "18:00" }, saturday: { enabled: false }, sunday: { enabled: false },
    };
    const outOfHours = (schedule, extra = {}) => run(flow, "OUT_OF_HOURS_NOTICE", {
        values: { "activation schedule": { debug_schedule: { serviceHours: hours, ...schedule } }, "Webhook": { body: { sender: { custom_attributes: {} } } }, "Incoming Message?": CLAIM_ROW, ...extra.values },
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
        const person = await outOfHours({ day: 1, minutes: 20 * 60 }, { values: { "Webhook": { body: { sender: { custom_attributes: { agente: true } } } } } });
        assert.equal(person.calls.messages.length + person.calls.incidents.length, 0);
    });

    test(`${flow}: si no hay ningún día abierto, no inventa una hora`, async () => {
        const closed = await run(flow, "OUT_OF_HOURS_NOTICE", {
            values: { "activation schedule": { debug_schedule: { serviceHours: {}, day: 1, minutes: 600 } }, "Webhook": { body: { sender: { custom_attributes: {} } } }, "Incoming Message?": CLAIM_ROW },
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
    const other = summarizeAssistantIncidents([incident("timeout")]);
    assert.equal(other.cause, "other");
    // 2026-12-02: sin saldo o clave inválida Simplia ya no recibe la alerta, así que el aviso es urgente y lo dice.
    assert.equal(noCredit.urgent, true);
    assert.equal(noCredit.title, "Urgente: tu asistente no está respondiendo");
    assert.match(noCredit.message, /no responderá a ningún cliente/);
    assert.equal(badKey.urgent, true);
    assert.equal(other.urgent, false);
    assert.equal(other.title, null);
    assert.match(other.message, /Simplia ya recibió el aviso/);
    // Un fallo de la cuenta pesa más que otros del mismo día: es el que deja mudo al asistente.
    assert.equal(summarizeAssistantIncidents([incident("timeout"), incident("You have no credits remaining.")]).cause, "no_credit");
});

test("el aviso urgente lleva a resolverlo: recargar saldo o cambiar la clave", () => {
    const banner = readFileSync(new URL("../../src/features/followup/components/AssistantIncidentBanner.tsx", import.meta.url), "utf8");
    assert.match(banner, /summary\.cause === "no_credit"[\s\S]*OPENAI_BILLING_URL[\s\S]*Recargar saldo en OpenAI/);
    assert.match(banner, /summary\.cause === "invalid_key"[\s\S]*\/asistente-de-ventas\?tab=cuenta/);
    const page = readFileSync(new URL("../../src/features/sales-assistant/ui/SalesAssistantPage.tsx", import.meta.url), "utf8");
    assert.match(page, /SALES_ASSISTANT_TABS = \['disponibilidad', 'cuenta', 'asistente'\]/, "?tab=cuenta abre Cuenta y objetivo");
    assert.match(page, /useState\(initialTab\)/);
    assert.match(page, /<Tabs value=\{topTab\}/);
});

test("el aviso reconoce la clave rechazada con el texto literal que guardó la prueba en vivo", () => {
    // Clave rechazada por OpenAI, 2026-11-05: Test 100 y testpayhone. El audio llega envuelto por el nodo HTTP de n8n.
    const model = "Incorrect API key provided: [clave] You can find your API key at https://platform.openai.com/account/api-keys.";
    const audio = "401 - \"{\\n  \\\"error\\\": {\\n    \\\"message\\\": \\\"Incorrect API key provided: [clave] You can find your API key at https://platform.openai.com/account/api-keys.\\\",\\n    \\\"type\\\": \\\"invalid_request_error\\\",\\n    \\\"code\\\": \\\"invalid_api_key\\\",\\n    \\\"param\\\": nul";
    const incident = (detail, kind) => ({ kind, detail, createdAt: "2026-11-06T02:03:41Z" });
    assert.equal(summarizeAssistantIncidents([incident(model, "model_failed")]).cause, "invalid_key");
    assert.equal(summarizeAssistantIncidents([incident(audio, "audio_failed")]).cause, "invalid_key");
    const both = summarizeAssistantIncidents([incident(model, "model_failed"), incident(audio, "audio_failed")]);
    assert.equal(both.count, 2);
    assert.doesNotMatch(both.message, /Incorrect API key|invalid_api_key|platform\.openai/, "el dueño no lee el error técnico");
});

test("el aviso manda a la pestaña donde de verdad está la clave de OpenAI", () => {
    const page = readFileSync(new URL("../../src/features/sales-assistant/ui/SalesAssistantPage.tsx", import.meta.url), "utf8");
    const tab = page.slice(page.indexOf('<TabsContent value="cuenta"'), page.indexOf('<TabsContent value="asistente"'));
    assert.match(tab, /<OpenAiBotKeyCard/, "la tarjeta se movió de pestaña: hay que actualizar el aviso");
    assert.match(page, /Cuenta y objetivo/);
    const message = summarizeAssistantIncidents([{ kind: "model_failed", detail: "Incorrect API key", createdAt: "2026-11-05T10:00:00Z" }]).message;
    assert.match(message, /Asistente de Ventas → Cuenta y objetivo/);
});

test("«Leads para atender» (v3) soltaba el incidente en cuanto alguien le respondía al cliente", () => {
    // Antes solo miraba qualification_turns, y la etapa de datos no escribe ahí: quedaba marcado hasta 3 días.
    // La v4 (20261216100000, P-3 de BANDEJAS_Y_APROBACIONES.md) ya no lista incidentes: van al Listado. La regla de la
    // v3 queda comprobada en su migración, que es lo que sigue vivo para quien aún no aplicó la v4.
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    const v3 = readFileSync(new URL("20261201150000_lead_history_and_attend_scope.sql", dir), "utf8");
    assert.match(v3, /m\.message_direction = 'outgoing'/);
    assert.match(v3, /m\.created_at_chatwoot > i\.created_at \+ interval '30 seconds'/, "el margen deja fuera el aviso del propio incidente");
});

test("«Leads por atender» v4 no lista fallas del asistente ni mensajes fuera de horario (van al Listado)", () => {
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    const v4 = readFileSync(new URL("20261216100000_lead_history_and_approvals.sql", dir), "utf8");
    const body = v4.slice(v4.indexOf("create or replace function public.leads_to_attend"), v4.indexOf("-- 5 ----"));
    assert.ok(body.length > 500, "se encontró el cuerpo de la v4");
    assert.doesNotMatch(body, /assistant_incidents/);
    assert.doesNotMatch(body, /fuera_de_horario|out_of_hours/);
    assert.match(body, /cv\.labels && array\['tiene_dudas', 'gestion_humana'\]/);
});

test("la lista explica los dos motivos nuevos", () => {
    const lead = { conversationId: "1", waitingSince: "2026-11-05T10:00:00Z", product: null, leadName: null, contact: null, missingFields: [], appointmentDate: null, appointmentTime: null };
    assert.equal(LEAD_ATTEND_REASON_LABEL.assistant_failed, "El asistente no pudo responder");
    assert.equal(LEAD_ATTEND_REASON_LABEL.out_of_hours, "Escribió fuera de horario");
    assert.match(describeLeadToAttend({ ...lead, reason: "assistant_failed" }), /escríbale/i);
    assert.match(describeLeadToAttend({ ...lead, reason: "out_of_hours" }), /cuando abran/);
});
