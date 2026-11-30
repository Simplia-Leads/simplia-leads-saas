/**
 * TEAM_HANDOFF_GUARD (n8n, citas y reuniones, 2026-11-30): si el asistente prometió una persona, el aviso
 * tiene que llegar al asesor y al negocio, aunque esa promesa no la haya decidido el motor.
 *
 * Se compila el código real del nodo (el mismo texto que despliega scripts/n8n_team_handoff_guard_2026-11-30.mjs)
 * con `AsyncFunction` y se simulan `$` y `this.helpers`: sin n8n, sin red, sin modelo.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GUARD_CODE, GUARD_NAME, MARK, patchWorkflow } from "../../scripts/n8n_team_handoff_guard_2026-11-30.mjs";

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const guard = new AsyncFunction("$input", "$", GUARD_CODE);

const VARIABLES = { bot_runtime_secret: "s3cr3t", organization_id: "org-1", project_id: "proj-1", conversation_id: 77 };

const run = async ({ matcher, runtime = {}, webhook = {}, early = null, runtimeReply = {}, failRuntime = false }) => {
    const calls = [];
    const nodes = {
        Variables: VARIABLES,
        PIPELINE_STAGE_MATCHER: matcher,
        QUALIFICATION_RUNTIME_ADVANCE: runtime,
        Webhook: webhook,
    };
    if (early) nodes.EXTRAER_DATOS_TEMPRANO = early;
    const $ = (name) => {
        if (!(name in nodes)) throw new Error(`node ${name} did not run`);
        return { first: () => ({ json: nodes[name] }) };
    };
    const ctx = {
        helpers: {
            httpRequest: async (request) => {
                const body = JSON.parse(request.body);
                calls.push({ url: request.url, body, secret: request.headers["x-bot-runtime-secret"] });
                if (failRuntime) throw new Error("runtime down");
                return request.url.endsWith("qualification-runtime-api") ? runtimeReply : { ok: true };
            },
        },
    };
    const output = await guard.call(ctx, { first: () => ({ json: { saved: true } }) }, $);
    return { calls, output: output[0].json };
};

test("motor apagado y tiene_dudas: aviso handoff_no_engine al despachador (antes: Gmail del negocio, nunca en prueba)", async () => {
    const { calls, output } = await run({
        matcher: { runtime_override: false, pipeline_stage: "tiene_dudas" },
        webhook: { body: { conversation: { meta: { sender: { custom_attributes: { producto: "Seguro Vehicular" } } } } } },
        runtimeReply: { ok: true, queued: true, teamNoticeId: "notice-1" },
    });
    assert.equal(output.team_handoff_guard, "handoff_no_engine");
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].body, {
        action: "notify_team", kind: "handoff_no_engine",
        organizationId: "org-1", projectId: "proj-1", conversationId: "77", productHint: "Seguro Vehicular",
    });
    assert.ok(calls[1].url.endsWith("qualification-handoff-dispatcher"));
    assert.deepEqual(calls[1].body, { teamNoticeId: "notice-1", productHint: "Seguro Vehicular" });
    assert.ok(calls.every((call) => call.secret === "s3cr3t"));
});

test("motor encendido y el modelo prometió una persona sin derivar: derivación model_promised", async () => {
    const { calls, output } = await run({
        matcher: { runtime_override: true, pipeline_stage: "solicita_informacion", matcher_stage: "tiene_dudas" },
        runtime: { stage: "enforce", action: "answer_catalog", status: "active" },
        webhook: { body: { conversation: { messages: [{ id: 9901 }] } } },
        early: { custom_attributes: { producto: "Plan de Salud Prepagada" } },
        runtimeReply: { stage: "enforce", action: "handoff", requestId: "req-1", notifyHuman: true },
    });
    assert.equal(output.team_handoff_guard, "model_promised");
    assert.equal(calls[0].body.action, "record_promised_handoff");
    assert.equal(calls[0].body.messageId, "9901");
    assert.equal(calls[0].body.productHint, "Plan de Salud Prepagada", "el producto de ESTE turno gana");
    assert.deepEqual(calls[1].body, { requestId: "req-1", productHint: "Plan de Salud Prepagada" });
});

test("si el motor ya derivó, ofreció o está esperando, no se registra nada más (un solo aviso)", async () => {
    for (const runtime of [
        { stage: "enforce", action: "handoff", status: "handoff" },
        { stage: "enforce", action: "handoff_pending", status: "handoff" },
        { stage: "enforce", action: "offer_handoff" },
        { stage: "enforce", action: "answer_catalog", status: "handoff" },
    ]) {
        const { calls, output } = await run({
            matcher: { runtime_override: true, matcher_stage: "tiene_dudas" }, runtime,
        });
        assert.equal(calls.length, 0, JSON.stringify(runtime));
        assert.equal(output.team_handoff_guard, "nada");
    }
});

test("una respuesta normal no avisa a nadie", async () => {
    for (const matcher of [
        { runtime_override: true, matcher_stage: "interesado" },
        { runtime_override: false, pipeline_stage: "solicita_informacion" },
    ]) {
        const { calls } = await run({ matcher, runtime: { stage: "enforce", action: "answer_catalog" } });
        assert.equal(calls.length, 0, JSON.stringify(matcher));
    }
});

test("nunca lanza: corre después de responder al cliente", async () => {
    const { output } = await run({
        matcher: { runtime_override: false, pipeline_stage: "tiene_dudas" },
        failRuntime: true,
    });
    assert.equal(output.team_handoff_guard, "error");
    assert.equal(output.saved, true, "deja pasar lo que recibió");
});

test("el registro sin envío inmediato (ya avisado hace poco) no llama al despachador", async () => {
    const { calls } = await run({
        matcher: { runtime_override: false, pipeline_stage: "tiene_dudas" },
        runtimeReply: { ok: true, queued: false, teamNoticeId: null, reason: "already_notified" },
    });
    assert.equal(calls.length, 1);
});

for (const flow of ["citas", "reuniones"]) {
    test(`${flow}: el inventario versionado tiene el guardia y ya no la cadena vieja`, () => {
        const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), "utf8"));
        const names = new Set(workflow.nodes.map((node) => node.name));
        assert.ok(names.has(GUARD_NAME));
        for (const gone of ["link id2", "Send a message2 Fields", "Send a message2", "No Operation, do nothing2"]) {
            assert.ok(!names.has(gone), `${gone} sigue en ${flow}`);
        }
        // have doubts? se queda (lo vigilan verify-n8n y conversationIdentityLabels) y sus dos salidas van al guardia.
        const doubts = workflow.connections["have doubts?"].main;
        assert.deepEqual(doubts.map((out) => out.map((link) => link.node)), [[GUARD_NAME], [GUARD_NAME]]);
        assert.equal(workflow.nodes.find((node) => node.name === GUARD_NAME).parameters.jsCode, GUARD_CODE);
        // Ninguna conexión apunta a un nodo que ya no existe.
        for (const [source, connection] of Object.entries(workflow.connections)) {
            assert.ok(names.has(source), `conexión desde ${source}, que no existe`);
            for (const link of (connection.main || []).flat()) assert.ok(names.has(link.node), `${source} → ${link.node}`);
        }
        const email = workflow.nodes.find((node) => node.name === "QUALIFICATION_HANDOFF_EMAIL").parameters.jsCode;
        assert.match(email, /productHint/);
        const booking = workflow.nodes.find((node) => node.name === "QUALIFICATION_BOOKING_INSERT_FAILURE");
        if (booking) assert.match(booking.parameters.jsCode, new RegExp(MARK));
        assert.deepEqual(patchWorkflow(structuredClone(workflow)), workflow, "volver a aplicarlo no cambia nada");
    });
}
