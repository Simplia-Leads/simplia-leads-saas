// Una sola etiqueta por conversación (2026-12-08). Guarda la política que usan el asistente (n8n),
// el despachador de derivaciones y el webhook de Chatwoot. Doc: docs/operacion/BANDEJAS_Y_APROBACIONES.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const policy = jiti("../../supabase/functions/_shared/label-policy.ts");
const { decideBotLabels, handoffLabelFor, inboxForLabels, dominantLabel, POLICY_LABELS } = policy;

const decide = (current, intent, enHistorial = false) => decideBotLabels({ current, intent, enHistorial });
const turn = (stage) => ({ kind: "turn", stage });
const handoff = (reason) => ({ kind: "handoff", reason });

test("la app y el servidor usan la misma política, copia exacta", () => {
    assert.equal(read("../../src/domain/lead/labelPolicy.ts"), read("../../supabase/functions/_shared/label-policy.ts"));
});

test("derivación: lo pidió el cliente → tiene_dudas; lo decidió el árbol → gestion_humana", () => {
    assert.equal(handoffLabelFor("human_request"), "tiene_dudas");
    assert.equal(handoffLabelFor("model_promised"), "tiene_dudas");
    assert.equal(handoffLabelFor("configured_option"), "gestion_humana");
    assert.equal(handoffLabelFor("no_match"), "gestion_humana");
    assert.equal(handoffLabelFor(undefined), "tiene_dudas", "sin motivo registrado (antes del 2026-11-04): como antes");
    assert.deepEqual(decide(["interesado"], handoff("configured_option")).labels, ["gestion_humana"]);
    assert.deepEqual(decide([], handoff("human_request")).labels, ["tiene_dudas"], "ya no suma interesado: no es SQL");
});

test("la escalera del asistente sube y no baja", () => {
    assert.deepEqual(decide([], turn("bienvenida")).labels, ["bienvenida"]);
    assert.deepEqual(decide(["bienvenida"], turn("solicita_informacion")).labels, ["solicita_informacion"]);
    assert.deepEqual(decide(["interesado"], turn("solicita_informacion")), { labels: ["interesado"], changed: false, reason: "turn" });
    assert.deepEqual(decide(["interesado"], turn("desinteresado")).labels, ["desinteresado"], "desinteresado reemplaza hasta interesado");
    assert.deepEqual(decide(["desinteresado"], turn("solicita_informacion")).changed, false);
    assert.deepEqual(decide(["desinteresado"], turn("interesado")).labels, ["interesado"], "si vuelve y califica, avanza");
});

test("en manos del equipo: solo una reserva del asistente la cambia", () => {
    for (const frozen of ["tiene_dudas", "gestion_humana", "seguimiento_humano"]) {
        for (const intent of [turn("interesado"), turn("desinteresado"), { kind: "out_of_hours" }, { kind: "cancelled" }]) {
            assert.equal(decide([frozen], intent).changed, false, `${frozen} + ${intent.kind}`);
        }
        assert.deepEqual(decide([frozen], { kind: "booked" }).labels, ["cita_agendada"]);
    }
    assert.equal(decide(["tiene_dudas"], handoff("configured_option")).changed, false, "una derivación nueva no la cambia");
    assert.deepEqual(decide(["seguimiento_humano"], handoff("no_match")).labels, ["gestion_humana"],
        "una derivación sí saca al lead de la Cola: pasa a tener asesor");
});

test("lo que cerró una persona y lo que está en el Historial no se toca", () => {
    for (const closed of ["cita_agendada_humano", "venta_exitosa", "venta_perdida"]) {
        for (const intent of [turn("interesado"), handoff("human_request"), { kind: "booked" }, { kind: "out_of_hours" }, { kind: "ensure" }]) {
            assert.equal(decide([closed, "interesado"], intent).changed, false, `${closed} + ${intent.kind}`);
        }
    }
    assert.equal(decide(["interesado"], { kind: "booked" }, true).changed, false);
    assert.equal(decide(["interesado"], { kind: "booked" }, true).reason, "en_historial");
});

test("cancelar baja la cita del asistente a interesado (o solicita_informacion si nunca calificó)", () => {
    assert.deepEqual(decide(["cita_agendada"], { kind: "cancelled" }).labels, ["interesado"]);
    assert.deepEqual(decide(["cita_agendada"], { kind: "cancelled", qualified: false }).labels, ["solicita_informacion"]);
    assert.equal(decide(["interesado"], { kind: "cancelled" }).changed, false, "sin cita no hay nada que bajar");
    assert.equal(decide(["cita_agendada"], turn("solicita_informacion")).changed, false, "un turno no baja una cita");
});

test("fuera de horario: se marca en el Listado y el asistente lo reemplaza al volver a responder", () => {
    assert.deepEqual(decide([], { kind: "out_of_hours" }).labels, ["fuera_de_horario"]);
    assert.deepEqual(decide(["interesado"], { kind: "out_of_hours" }).labels, ["fuera_de_horario"]);
    assert.equal(decide(["cita_agendada"], { kind: "out_of_hours" }).changed, false, "una cita vive en Seguimiento");
    assert.deepEqual(decide(["fuera_de_horario"], turn("bienvenida")).labels, ["bienvenida"], "rango 0: cualquier etiqueta gana");
    assert.deepEqual(decide(["fuera_de_horario"], handoff("human_request")).labels, ["tiene_dudas"]);
    assert.equal(inboxForLabels(["fuera_de_horario"]), "listado");
});

test("las parejas que hay en producción quedan en una sola etiqueta", () => {
    // 54 cita_agendada+interesado y 19 interesado+tiene_dudas el 2026-12-07.
    assert.deepEqual(decide(["cita_agendada", "interesado"], { kind: "ensure" }).labels, ["cita_agendada"]);
    assert.deepEqual(decide(["interesado", "tiene_dudas"], { kind: "ensure" }).labels, ["tiene_dudas"]);
    assert.deepEqual(decide(["interesado", "tiene_dudas"], turn("interesado")).labels, ["tiene_dudas"]);
    assert.equal(dominantLabel(["venta_exitosa", "cita_agendada_humano", "interesado"]), "venta_exitosa");
    assert.equal(dominantLabel(["otra_del_negocio"]), null);
    assert.equal(decide(["otra_del_negocio"], { kind: "ensure" }).changed, false, "sin etiqueta de la política no escribe");
});

test("una etiqueta que el negocio creó en Chatwoot se conserva (POST /labels reemplaza todas)", () => {
    assert.deepEqual(decide(["vip", "bienvenida"], turn("interesado")).labels, ["interesado", "vip"]);
    assert.deepEqual(decide(["cita_agendada", "interesado", "vip"], { kind: "ensure" }).labels, ["cita_agendada", "vip"]);
    assert.deepEqual(decide(["vip"], handoff("no_match")).labels, ["gestion_humana", "vip"]);
    assert.deepEqual(decide(["interesado", "vip"], turn("interesado")), { labels: ["interesado", "vip"], changed: false, reason: "turn" },
        "una sola de la política y ya es la que toca: no escribe");
});

test("siempre una sola etiqueta: todas las combinaciones de dos etiquetas por todas las intenciones", () => {
    const intents = [
        turn("bienvenida"), turn("solicita_informacion"), turn("interesado"), turn("desinteresado"),
        handoff("human_request"), handoff("model_promised"), handoff("configured_option"), handoff("no_match"), handoff(null),
        { kind: "booked" }, { kind: "cancelled" }, { kind: "cancelled", qualified: false }, { kind: "out_of_hours" }, { kind: "ensure" },
    ];
    const pool = [...POLICY_LABELS, "otra_del_negocio"];
    const sets = [[]];
    for (const a of pool) {
        sets.push([a]);
        for (const b of pool) if (a < b) sets.push([a, b]);
    }
    for (const current of sets) {
        for (const intent of intents) {
            for (const enHistorial of [false, true]) {
                const result = decide(current, intent, enHistorial);
                if (result.changed) {
                    const own = result.labels.filter((label) => POLICY_LABELS.includes(label));
                    assert.equal(own.length, 1, JSON.stringify({ current, intent, result }));
                    assert.equal(result.labels[0], own[0], "la de la política va primero");
                    assert.ok(!["cita_agendada_humano", "venta_exitosa", "venta_perdida"].includes(own[0]),
                        "un escritor automático nunca cierra un lead");
                    assert.deepEqual(result.labels.slice(1), current.filter((label) => !POLICY_LABELS.includes(label)),
                        "las del negocio se conservan");
                }
                if (result.labels.includes("cita_agendada") && result.changed) {
                    assert.ok(intent.kind === "booked" || current.includes("cita_agendada"), "cita_agendada solo la pone una reserva");
                }
            }
        }
    }
});

test("cada etiqueta vive en una bandeja", () => {
    assert.equal(inboxForLabels([]), "listado");
    assert.equal(inboxForLabels(["interesado"]), "listado");
    assert.equal(inboxForLabels(["tiene_dudas"]), "leads_por_atender");
    assert.equal(inboxForLabels(["gestion_humana"]), "leads_por_atender");
    assert.equal(inboxForLabels(["seguimiento_humano"]), "cola");
    assert.equal(inboxForLabels(["cita_agendada"]), "citas_agendadas");
    for (const closed of ["cita_agendada_humano", "venta_exitosa", "venta_perdida"]) assert.equal(inboxForLabels([closed]), "historial");
    assert.equal(inboxForLabels(["interesado"], true), "historial", "cerrado por una persona con una etiqueta del asistente");
});

test("n8n solo puede mandar intenciones válidas", () => {
    const { parseLabelIntent } = policy;
    assert.deepEqual(parseLabelIntent({ kind: "turn", stage: "interesado" }), { kind: "turn", stage: "interesado" });
    assert.equal(parseLabelIntent({ kind: "turn", stage: "cita_agendada" }), null, "un turno nunca reserva");
    assert.equal(parseLabelIntent({ kind: "turn", stage: "venta_exitosa" }), null);
    assert.deepEqual(parseLabelIntent({ kind: "handoff", reason: "no_match" }), { kind: "handoff", reason: "no_match" });
    assert.deepEqual(parseLabelIntent({ kind: "handoff", reason: "otra" }), { kind: "handoff", reason: null });
    assert.deepEqual(parseLabelIntent({ kind: "cancelled" }), { kind: "cancelled", qualified: true });
    assert.deepEqual(parseLabelIntent({ kind: "cancelled", qualified: false }), { kind: "cancelled", qualified: false });
    for (const bad of [null, "turn", [], {}, { kind: "close" }]) assert.equal(parseLabelIntent(bad), null);
});

test("la asignación sigue a la etiqueta: entrar a la Cola o reservar la cierra; ninguna etiqueta reparte", async () => {
    const { assignmentEffectForLabels, syncLeadAssignment } = jiti("../../supabase/functions/_shared/lead-assignment.ts");
    assert.equal(assignmentEffectForLabels(["seguimiento_humano"]), "close", "la Cola no tiene dueño");
    assert.equal(assignmentEffectForLabels(["cita_agendada"]), "close", "sale de Leads por atender a Citas Agendadas");
    assert.equal(assignmentEffectForLabels(["gestion_humana"]), null, "lo asigna quien lo mueve, no el webhook");
    assert.equal(assignmentEffectForLabels([]), null, "salir de la Cola ya no cierra: borraría la asignación recién creada");
    const calls = [];
    const supabase = { rpc: async (name, args) => { calls.push([name, args]); return { data: 1, error: null }; } };
    assert.deepEqual(await syncLeadAssignment({ supabase, organizationId: "o", conversationId: "7", addedLabels: ["tiene_dudas"] }), { action: "noop" });
    assert.equal(calls.length, 0);
    assert.deepEqual(await syncLeadAssignment({ supabase, organizationId: "o", conversationId: "7", addedLabels: ["cita_agendada"] }), { action: "closed" });
    assert.deepEqual(calls, [["close_lead_assignment", { p_organization_id: "o", p_conversation_id: "7" }]]);
});

test("el seguimiento automático es solo para el Listado: excluye toda etiqueta de otra bandeja y en_historial", async () => {
    const { TERMINAL_LABELS, buildWorkflow } = await import("../../scripts/n8n_followup_campaigns_workflow.mjs");
    for (const label of POLICY_LABELS) {
        if (inboxForLabels([label]) !== "listado") assert.ok(TERMINAL_LABELS.includes(label), `${label} no puede recibir seguimiento`);
    }
    const eligible = JSON.stringify(buildWorkflow().nodes.find((node) => node.name === "Lead Still Eligible?")?.parameters ?? {});
    assert.match(eligible, /en_historial/);
});
