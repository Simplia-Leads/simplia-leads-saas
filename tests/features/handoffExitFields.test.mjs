// «Pedir datos antes de pasar al equipo», por salida (2026-11-19, pedido del dueño sobre PRODESEG).
// Cada salida que pasa al equipo —una opción, «Si no responde ninguna opción clara» o una respuesta libre— elige si
// pide datos y cuáles. La lista viaja del árbol al estado (state.handoffFieldKeys) y manda sobre la ruta y el alcance
// en el runtime (leadFieldApplies) y en SQL (qualification_field_condition_matches). Una salida sin lista (guardada
// antes) sigue con la regla de antes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const engine = jiti("../../supabase/functions/_shared/qualifying-runtime.ts");
const engineTs = jiti("../../src/domain/bre/qualifyingRuntime.ts");
const backend = jiti("../../supabase/functions/_shared/lead-field-conditions.ts");
const frontend = jiti("../../src/domain/bre/leadFieldConditions.ts");
const flow = jiti("../../src/domain/bre/qualifyingFlow.ts");
const capture = jiti("../../src/domain/bre/leadCaptureFields.ts");
const { collectQualifyingWarnings } = jiti("../../src/domain/bre/qualifyingWarnings.ts");
const { previewRoutes, buildConversationPreview } = jiti("../../src/domain/bre/conversationPreview.ts");
const { describeRuntimeRules } = jiti("../../supabase/functions/_shared/runtime-rules-summary.ts");
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

// P1 «¿Qué le gustaría hacer?»: cotizar (agenda), otro (al equipo pidiendo solo el nombre), sin respuesta clara
// (al equipo pidiendo solo el celular). P2 de texto libre que pasa al equipo pidiendo el correo.
const tree = () => ({
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [
        { nodeKey: "p1", question: "¿Qué le gustaría hacer?", isRoot: true, isRequired: false, answerKind: "single_choice",
            fallbackOutcome: "handoff", fallbackCollectDataBeforeHandoff: true, fallbackHandoffFieldKeys: ["phone"],
            options: [
                { optionKey: "cotizar", label: "Quiero una cotización", outcome: "qualify", displayOrder: 0 },
                { optionKey: "otro", label: "Otro seguro", outcome: "handoff", displayOrder: 1, collectDataBeforeHandoff: true, handoffFieldKeys: ["full_name"] },
                { optionKey: "viejo", label: "Asesoría", outcome: "handoff", displayOrder: 2, collectDataBeforeHandoff: true },
                { optionKey: "texto", label: "Contarle mi caso", outcome: "continue", nextQuestionKey: "p2", displayOrder: 3 },
            ] },
        { nodeKey: "p2", question: "Cuéntenos su caso", isRoot: false, isRequired: true, answerKind: "free_text",
            captureVariable: "necesidad_principal", completionOutcome: "handoff", completionCollectDataBeforeHandoff: true,
            completionHandoffFieldKeys: ["email"], options: [] },
    ],
});
// Sin la salida vieja: ella sí usa los datos «solo del equipo» con la regla de antes.
const withoutLegacy = () => { const t = tree(); t.questions[0].options = t.questions[0].options.filter((o) => o.optionKey !== "viejo"); return t; };
const field = (key, extra = {}) => ({ fieldKey: key, label: key, enabled: true, required: false, captureTiming: "when_scheduling",
    conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [], ...extra });
const FIELDS = [field("full_name", { label: "Nombre" }), field("phone", { label: "Celular" }), field("email", { label: "Correo" })];
const keys = (fields) => fields.map((item) => item.fieldKey === "custom" ? item.customKey : item.fieldKey);

const start = (machine) => machine.advanceQualifyingTurn(tree(), null, { text: "", intent: "advance" });
const answer = (machine, state, text) => machine.advanceQualifyingTurn(tree(), state, { text, intent: "answer" });

test("motor: cada salida lleva su lista al estado, en los dos espejos", () => {
    for (const machine of [engine, engineTs]) {
        const otro = answer(machine, start(machine).state, "Otro seguro");
        assert.equal(otro.action, "qualified");
        assert.equal(otro.state.handoffAfterData, true);
        assert.deepEqual(otro.state.handoffFieldKeys, ["full_name"]);
        assert.equal(otro.state.handoffReason, "configured_option");
        // Sin lista propia (guardada antes): la marca sin lista, como hasta hoy.
        const viejo = answer(machine, start(machine).state, "Asesoría");
        assert.equal(viejo.state.handoffAfterData, true);
        assert.equal(viejo.state.handoffFieldKeys, undefined);
        // «Si no responde ninguna opción clara»: dos respuestas que no encajan, y pide solo el celular.
        const first = answer(machine, start(machine).state, "azul marino");
        assert.equal(first.action, "clarify");
        const fallback = answer(machine, first.state, "la luna es grande");
        assert.equal(fallback.action, "qualified");
        assert.equal(fallback.state.handoffReason, "no_match");
        assert.deepEqual(fallback.state.handoffFieldKeys, ["phone"]);
        assert.deepEqual(fallback.state.path.at(-1), { nodeKey: "p1", exit: "fallback", optionKeys: [] });
        // Respuesta libre que pasa al equipo pidiendo el correo.
        const free = answer(machine, answer(machine, start(machine).state, "Contarle mi caso").state, "Necesito asegurar mi bodega");
        assert.equal(free.state.handoffAfterData, true);
        assert.deepEqual(free.state.handoffFieldKeys, ["email"]);
        // Pedir una persona nunca espera datos, y una decisión nueva suelta la lista.
        const person = machine.advanceQualifyingTurn(tree(), otro.state, { text: "quiero hablar con alguien", intent: "human_request" });
        assert.equal(person.state.status, "handoff");
        assert.equal(person.state.handoffFieldKeys, undefined);
    }
});

test("leadFieldApplies: la lista de la salida manda sobre la ruta y el alcance, solo antes de pasar al equipo", () => {
    const route = field("custom", { customKey: "placa", conditionExitRefs: [{ questionKey: "p1", exit: "option", optionKey: "cotizar" }] });
    const booking = field("email", { generalScope: "booking" });
    for (const side of [backend, frontend]) {
        assert.equal(side.leadFieldApplies(field("phone"), {}, [], true, ["phone"]), true);
        assert.equal(side.leadFieldApplies(field("full_name"), {}, [], true, ["phone"]), false, "un general no listado no se pide");
        assert.equal(side.leadFieldApplies(route, {}, [], true, ["placa"]), true, "un dato de ruta listado sí");
        assert.equal(side.leadFieldApplies(booking, {}, [], true, ["email"]), true, "la lista manda sobre el alcance");
        assert.equal(side.leadFieldApplies(field("full_name"), {}, [], false, ["phone"]), true, "en la agenda la lista no cuenta");
        assert.equal(side.leadFieldApplies(field("full_name"), {}, [], true, null), true, "sin lista, la regla de antes");
        assert.equal(side.leadFieldStorageKey(route), "placa");
    }
});

test("SQL, runtime y servidor llevan la lista de punta a punta", () => {
    const sql = read("supabase/migrations/20261119150000_handoff_exit_field_keys.sql");
    const keysBranch = sql.indexOf("jsonb_typeof(p_state->'handoffFieldKeys') = 'array'");
    assert(keysBranch > 0 && keysBranch < sql.indexOf("jsonb_typeof(p_field->'conditionExitRefs') = 'array'"), "la lista va antes que la ruta");
    assert.match(sql, /'No respondió con una opción clara del filtro y dejó sus datos\.'/);
    const runtime = read("supabase/functions/qualification-runtime-api/index.ts");
    assert.equal((runtime.match(/request\.state\?\.handoffFieldKeys\)/g) || []).length, 5);
    assert.match(runtime, /handoffReason: request\.state\?\.handoffReason === "no_match" \? "no_match" : "configured_option"/);
    const api = read("supabase/functions/onboarding-bre-api/index.ts");
    assert.match(api, /const fallbackCollect = !isRequired && question\?\.fallbackOutcome === "handoff"\s+&& question\?\.fallbackCollectDataBeforeHandoff === true;/);
    assert.match(api, /fallback_outcome: null,\s+fallback_collect_data: false, fallback_handoff_field_keys: null \}/, "el borrado ordenado suelta la casilla junto con el destino");
    assert.equal((api.match(/saveQualifyingTree\(project\.id, pruneHandoffFieldKeys\(tree, fields\), user\.id\)/g) || []).length, 2);
    assert.match(api, /handoffFieldKeys: normalizeHandoffFieldKeys\(row\.handoff_field_keys\)/);
});

test("editor: marcar la casilla arranca con los generales y cada salida quita o suma los suyos", () => {
    const base = withoutLegacy();
    base.questions[0].options[1] = { ...base.questions[0].options[1], collectDataBeforeHandoff: false, handoffFieldKeys: null };
    const otro = { questionKey: "p1", exit: "option", optionKey: "otro" };
    const on = flow.setExitCollectsData(base, FIELDS, otro, true);
    assert.equal(flow.collectsDataBeforeHandoff(on, otro), true);
    assert.deepEqual(flow.handoffFieldKeysOfExit(on, otro), ["full_name", "phone", "email"]);
    const onlyName = ["phone", "email"].reduce((acc, key) => flow.setHandoffExitField(acc.tree, acc.fields, otro, key, false), { tree: on, fields: FIELDS });
    assert.deepEqual(flow.handoffFieldKeysOfExit(onlyName.tree, otro), ["full_name"]);
    // Un dato apagado entra solo para el equipo; cuando ninguna salida lo pide, se apaga otra vez.
    const extra = [...FIELDS, field("custom", { customKey: "horario", label: "Horario", enabled: false })];
    const added = flow.setHandoffExitField(onlyName.tree, extra, otro, "custom:horario", true);
    const horario = added.fields.find((item) => item.customKey === "horario");
    assert.equal(horario.enabled, true);
    assert.equal(horario.generalScope, "handoff");
    const removed = flow.setHandoffExitField(added.tree, added.fields, otro, "custom:horario", false);
    assert.equal(removed.fields.find((item) => item.customKey === "horario").enabled, false);
    // Desmarcar la casilla borra la lista.
    assert.equal(flow.handoffFieldKeysOfExit(flow.setExitCollectsData(on, FIELDS, otro, false), otro), null);
    // «Sin respuesta clara» y la respuesta libre también son salidas con datos.
    const fallback = { questionKey: "p1", exit: "fallback", optionKey: null };
    assert.equal(flow.collectsDataBeforeHandoff(tree(), fallback), true);
    assert.deepEqual(keys(flow.teamFieldsForExit(tree(), FIELDS, fallback)), ["phone"]);
    assert(flow.dataExitsOfQuestion(tree(), "p1").some((exit) => exit.ref.exit === "fallback"));
    assert.deepEqual([...flow.teamFieldKeysInUse(tree(), FIELDS)].sort(), ["email", "full_name", "phone"]);
});

test("avisos: una salida al equipo sin ningún dato", () => {
    const empty = tree();
    empty.questions[0].fallbackHandoffFieldKeys = [];
    const warnings = collectQualifyingWarnings(empty, FIELDS);
    assert(warnings.some((warning) => warning.id === "handoff-data-empty:p1" && warning.message.includes("«Si no responde ninguna opción clara»")));
    assert(!collectQualifyingWarnings(tree(), FIELDS).some((warning) => warning.id.startsWith("handoff-data-empty")));
});

test("vista previa y guardado: la ruta «sin respuesta clara» pide solo su lista", () => {
    const routes = previewRoutes(tree());
    const fallback = routes.find((route) => route.label.startsWith("Sin respuesta clara"));
    assert(fallback && fallback.toTeam);
    assert.deepEqual(fallback.handoffFieldKeys, ["phone"]);
    const bot = buildConversationPreview({ objective: "meetings", ...fallback, fields: FIELDS, splitLeadRequest: false })
        .filter((message) => message.from === "bot").map((message) => message.text);
    assert(bot.some((text) => text.includes("¿A qué número le podemos contactar?")));
    assert(!bot.some((text) => text.includes("Correo electrónico") || text.includes("nombre y apellido")));
    // Un dato solo del equipo que ninguna salida pide se apaga al guardar; uno que alguna pide se queda.
    const used = [...FIELDS.map((item) => item.fieldKey === "phone" ? { ...item, generalScope: "handoff" } : item),
        field("custom", { customKey: "nadie", label: "Nadie", generalScope: "handoff" })];
    const normalized = capture.normalizeLeadFieldScopesForTree(used, withoutLegacy());
    assert.equal(capture.normalizeLeadFieldScopesForTree(used, tree()).find((item) => item.customKey === "nadie").enabled, true, "la salida vieja lo sigue usando");
    assert.equal(normalized.find((item) => item.fieldKey === "phone").enabled, true);
    assert.equal(normalized.find((item) => item.customKey === "nadie").enabled, false);
});

test("runtime_rules: cada salida dice qué pide; una salida vieja conserva su línea", () => {
    const summary = describeRuntimeRules(tree(), FIELDS);
    assert.match(summary, /^«Otro seguro» \(en «¿Qué le gustaría hacer\?»\) pide antes de pasar al equipo: Nombre$/m);
    assert.match(summary, /^«Asesoría» \(en «¿Qué le gustaría hacer\?»\) pide los datos antes de pasar al equipo$/m);
    assert.match(summary, /^Sin respuesta clara \(en «¿Qué le gustaría hacer\?»\) pide antes de pasar al equipo: Celular$/m);
    assert.match(summary, /^Su respuesta \(en «Cuéntenos su caso»\) pide antes de pasar al equipo: Correo$/m);
});
