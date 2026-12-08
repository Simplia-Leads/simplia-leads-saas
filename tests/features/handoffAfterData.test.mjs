// «Pedir datos antes de pasar al equipo» (2026-11-18): el motor, la etiqueta de n8n y el texto. Decisión del
// dueño: no se cobra como SQL salvo que el cliente pida una persona.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";
import { MARK, patchWorkflow } from "../../scripts/n8n_handoff_after_data_2026-11-18.mjs";

const jiti = createJiti(import.meta.url);
const engine = jiti("../../supabase/functions/_shared/qualifying-runtime.ts");
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const lookup = (values) => (name) => ({ first: () => ({ json: values[name] ?? {} }), all: () => [] });
const load = (flow) => JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), "utf8"));

const tree = (collect) => ({
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [{
        nodeKey: "intencion", question: "¿Qué le gustaría hacer?", isRoot: true, isRequired: true, answerKind: "single_choice",
        options: [
            { optionKey: "cotizar", label: "Quiero una cotización", outcome: "qualify", displayOrder: 0 },
            { optionKey: "asesoria", label: "Quiero asesoría", outcome: "handoff", displayOrder: 1, collectDataBeforeHandoff: collect },
        ],
    }],
});
const choose = (collect, text = "Quiero asesoría") => {
    const start = engine.advanceQualifyingTurn(tree(collect), null, { text: "", intent: "advance" });
    return engine.advanceQualifyingTurn(tree(collect), start.state, { text, intent: "answer" });
};

test("motor: la opción con la casilla pasa a la etapa de datos con la marca; sin ella, deriva como siempre", () => {
    const withData = choose(true);
    assert.equal(withData.action, "qualified");
    assert.equal(withData.state.status, "qualified");
    assert.equal(withData.state.handoffAfterData, true);
    assert.equal(withData.state.handoffReason, "configured_option");
    assert.deepEqual(withData.state.path.map((step) => step.optionKeys), [["asesoria"]], "la salida queda en el camino: sus datos se piden");
    const direct = choose(false);
    assert.equal(direct.action, "handoff");
    assert.equal(direct.state.handoffAfterData, undefined);
});

test("motor: pedir una persona en esa etapa quita la marca y deriva como pedido de persona (SQL)", () => {
    const withData = choose(true);
    const person = engine.advanceQualifyingTurn(tree(true), withData.state, { text: "quiero hablar con un asesor", intent: "human_request" });
    assert.equal(person.action, "handoff");
    assert.equal(person.state.handoffReason, "human_request");
    assert.equal(person.state.handoffAfterData, undefined);
    assert.equal(person.state.handoffFromData, true);
});

test("motor: una opción que agenda nunca hereda la marca", () => {
    const quote = choose(true, "Quiero una cotización");
    assert.equal(quote.action, "qualified");
    assert.equal(quote.state.handoffAfterData, undefined);
});

for (const flow of ["citas", "reuniones"]) {
    const workflow = load(flow);
    const node = (name) => workflow.nodes.find((item) => item.name === name).parameters.jsCode;

    test(`${flow}: el parche está aplicado y es idempotente`, () => {
        assert.ok(node("PIPELINE_STAGE_MATCHER").includes(MARK));
        assert.ok(node("QUALIFICATION_DIRECT_REPLY").includes(MARK));
        assert.equal(JSON.stringify(patchWorkflow(structuredClone(workflow))), JSON.stringify(workflow));
    });

    // Una sola etiqueta (ONE_LABEL_2026_12_08): mientras pide los datos todavía no derivó; al derivar, la opción
    // del árbol deja gestion_humana y pedir una persona deja tiene_dudas. Ninguna cobra (SQL v2 cobra reservas).
    test(`${flow}: la etapa de datos no deriva todavía y la derivación queda en gestion_humana`, async () => {
        const { decideBotLabels } = jiti("../../supabase/functions/_shared/label-policy.ts");
        const run = (runtime, labels) => new AsyncFunction("$input", "$json", "$", "items", node("PIPELINE_STAGE_MATCHER"))(
            {}, {}, lookup({
                "Bring BRE bot version": { matcher_code: "return { pipeline_stage: 'solicita_informacion', matched_template: null };" },
                QUALIFICATION_RUNTIME_ADVANCE: runtime,
                Webhook: { body: { conversation: { labels } } },
            }), [],
        ).then((items) => decideBotLabels({ current: labels, intent: items[0].json.label_intent }).labels);
        assert.deepEqual(await run({ stage: "enforce", action: "ask_field", status: "qualified", handoffAfterData: true }, ["solicita_informacion"]),
            ["solicita_informacion"], "pidiendo los datos: sigue en el Listado");
        assert.deepEqual(await run({ stage: "enforce", action: "handoff", status: "handoff", handoffReason: "configured_option", handoffAfterData: true },
            ["solicita_informacion"]), ["gestion_humana"]);
        assert.deepEqual(await run({ stage: "enforce", action: "handoff", status: "handoff", handoffReason: "human_request" }, ["solicita_informacion"]),
            ["tiene_dudas"], "pedir una persona");
        assert.deepEqual(await run({ stage: "enforce", action: "ask_field", status: "qualified" }, ["solicita_informacion"]),
            ["interesado"], "la etapa de datos de siempre no cambia");
    });

    test(`${flow}: la transición no promete una cita o reunión`, async () => {
        const reply = (runtime) => new AsyncFunction("$input", "$", node("QUALIFICATION_DIRECT_REPLY"))(
            { first: () => ({ json: runtime }) }, lookup({ Variables: { organization_name: "Prodeseg Test" } }),
        ).then((items) => items[0].json.output);
        const toTeam = await reply({ action: "ask_field", transition: true, handoffAfterData: true, objective: "meetings", product: null,
            field: { question: "Para continuar, compártame por favor:\n• Nombre y apellido" } });
        assert.match(toTeam, /^Perfecto\. Para que un asesor de nuestro equipo le contacte, necesito algunos datos\./);
        assert.doesNotMatch(toTeam, /coordinar su (?:cita|reunión)/);
        const booking = await reply({ action: "ask_field", transition: true, objective: "meetings", product: null,
            field: { question: "Para continuar, compártame por favor:\n• Nombre y apellido" } });
        assert.match(booking, /Para coordinar su reunión con un asesor/);
    });
}
