// «Datos generales para pasar al equipo» (Plan 7, paso 3, 2026-11-19).
// Un dato general dice dónde se pide (general_scope): agenda y equipo (all), solo agenda (booking) o solo antes
// de pasar al equipo (handoff). La regla vive en leadFieldApplies (TS ↔ Deno) y en
// qualification_field_condition_matches (SQL); el editor la usa con setBookingGeneral/setHandoffGeneral.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/bre/leadFieldConditions.ts");
const backend = jiti("../../supabase/functions/_shared/lead-field-conditions.ts");
const flow = jiti("../../src/domain/bre/qualifyingFlow.ts");
const capture = jiti("../../src/domain/bre/leadCaptureFields.ts");
const { collectQualifyingWarnings } = jiti("../../src/domain/bre/qualifyingWarnings.ts");
const { describeRuntimeRules } = jiti("../../supabase/functions/_shared/runtime-rules-summary.ts");
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const ROUTE = [{ questionKey: "p1", exit: "option", optionKey: "cotizar" }];
const tree = (collect = true) => ({
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [{
        nodeKey: "p1", question: "¿Qué necesita?", isRoot: true, isRequired: true, answerKind: "single_choice",
        options: [
            { optionKey: "cotizar", label: "Cotizar", outcome: "qualify", displayOrder: 0 },
            { optionKey: "asesor", label: "Hablar con un asesor", outcome: "handoff", displayOrder: 1, collectDataBeforeHandoff: collect },
        ],
    }],
});
const field = (key, extra = {}) => ({
    fieldKey: key, label: key, enabled: true, required: false, captureTiming: "when_scheduling",
    conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [], ...extra,
});
const keys = (fields) => fields.map((item) => item.fieldKey === "custom" ? item.customKey : item.fieldKey);

test("leadFieldApplies: el alcance decide la etapa de un dato general; un dato de ruta sigue su ruta", () => {
    const cases = [
        [{}, false, true], [{}, true, true],
        [{ generalScope: "all" }, false, true], [{ generalScope: "all" }, true, true],
        [{ generalScope: "booking" }, false, true], [{ generalScope: "booking" }, true, false],
        [{ generalScope: "handoff" }, false, false], [{ generalScope: "handoff" }, true, true],
        [{ generalScope: "otro" }, true, true], [{ generalScope: null }, true, true],
        [{ generalScope: "handoff", conditionExitRefs: ROUTE }, false, true],
        [{ generalScope: "handoff", conditionExitRefs: ROUTE }, true, false],
    ];
    const path = [{ nodeKey: "p1", exit: "option", optionKeys: ["cotizar"] }];
    for (const [condition, toTeam, expected] of cases) {
        const label = `${JSON.stringify(condition)} toTeam=${toTeam}`;
        assert.equal(frontend.leadFieldApplies(condition, {}, toTeam && condition.conditionExitRefs ? [] : path, toTeam), expected, label);
        assert.equal(backend.leadFieldApplies(condition, {}, toTeam && condition.conditionExitRefs ? [] : path, toTeam), expected, label);
    }
    // El olvido de la ruta abandonada y el traspaso a una segunda reserva no dependen de la etapa.
    assert.equal(frontend.leadFieldConditionMatches({ generalScope: "booking" }, {}, []), true);
    assert.equal(frontend.leadFieldConditionMatches({ generalScope: "handoff" }, {}, []), true);
});

test("el SQL compara la etapa como jsonb, igual que `=== true`, y no exige correo y ciudad antes de pasar al equipo", () => {
    const sql = read("supabase/migrations/20261119130000_lead_field_general_scope.sql");
    assert.match(sql, /add column if not exists general_scope text not null default 'all'/);
    assert.match(sql, /case coalesce\(p_field->>'generalScope', 'all'\)/);
    assert.match(sql, /when 'booking' then not coalesce\(p_state->'handoffAfterData' = 'true'::jsonb, false\)/);
    assert.match(sql, /when 'handoff' then coalesce\(p_state->'handoffAfterData' = 'true'::jsonb, false\)/);
    assert.match(sql, /v_request\.objective = 'meetings'\s+and not coalesce\(v_request\.state->'handoffAfterData' = 'true'::jsonb, false\)/);
    assert.doesNotMatch(sql, /handoffAfterData'\)::boolean/);
});

test("el runtime usa la etapa al pedir datos y no al olvidar una ruta", () => {
    const runtime = read("supabase/functions/qualification-runtime-api/index.ts");
    assert.match(runtime, /const toTeam = request\.state\?\.handoffAfterData === true;\s+const enabled = fields\.filter\(\(field\) => field\.enabled === true\s+&& leadFieldApplies\(field, request\.state\?\.captures, request\.state\?\.path, toTeam\)\);/);
    assert.match(runtime, /if \(request\.objective === "meetings" && !toTeam\) \{/);
    assert.match(runtime, /const forgetAbandonedRouteValues = async[\s\S]{0,200}!leadFieldConditionMatches\(field, request\.state\?\.captures, request\.state\?\.path\)/);
    assert.match(runtime, /\.filter\(\(field\) => !leadFieldConditionMatches\(field, \{\}, \[\]\)\)/);
    assert.equal((runtime.match(/leadFieldApplies\(/g) || []).length, 5);
});

test("onboarding-bre-api guarda el alcance en los cuatro guardados y lo conserva si una pestaña vieja no lo manda", () => {
    const api = read("supabase/functions/onboarding-bre-api/index.ts");
    assert.equal((api.match(/await loadStoredLeadFieldScopes\(bre, project\.id\)\)/g) || []).length, 4);
    assert.match(api, /general_scope: leadFieldGeneralScope\(field\),/);
    assert.match(api, /rawScope === undefined\s+\? storedScopes\?\.get\(leadFieldScopeIdentity\(fieldKey, customKey\)\) \?\? "all"/);
    assert.match(api, /!\(isMeetingRequired && requestedScope === "handoff"\)/);
    // Sin preguntas no hay a quién derivar pidiendo datos: el archivo guarda el alcance para restaurarlo.
    assert.match(api, /fieldConditions: \[\.\.\.conditional, \.\.\.scoped\]/);
    // Un dato solo del equipo no se lista en la parte de la agenda.
    assert.match(api, /!hasLeadFieldCondition\(field\)\s+&& leadFieldGeneralScope\(field\) !== "handoff"\);/);
});

test("editor: la agenda y el equipo se eligen por separado sobre los mismos datos", () => {
    const fields = [field("full_name"), field("email"), field("phone", { enabled: false }), field("custom", { customKey: "placa", conditionExitRefs: ROUTE })];
    const teamOff = flow.setHandoffGeneral(fields, "email", false);
    assert.equal(teamOff[1].generalScope, "booking", "sale del equipo y sigue en la agenda");
    assert.deepEqual(keys(flow.generalLeadFields(teamOff, "booking")), ["full_name", "email"]);
    assert.deepEqual(keys(flow.generalLeadFields(teamOff, "handoff")), ["full_name"]);
    const phoneTeam = flow.setHandoffGeneral(teamOff, "phone", true);
    assert.equal(phoneTeam[2].enabled, true);
    assert.equal(phoneTeam[2].generalScope, "handoff", "un dato apagado entra solo al equipo");
    assert.deepEqual(keys(flow.generalLeadFields(phoneTeam, "booking")), ["full_name", "email"]);
    assert.equal(flow.setHandoffGeneral(phoneTeam, "custom:placa", true)[3], phoneTeam[3], "un dato de ruta no se toca");
    // Apagar en la agenda un dato que también usa el equipo lo deja solo del equipo, y al revés.
    const bookingOff = flow.setBookingGeneral(phoneTeam, "full_name", false, true);
    assert.equal(bookingOff[0].generalScope, "handoff");
    assert.equal(flow.setBookingGeneral(bookingOff, "full_name", true, true)[0].generalScope, "all");
    assert.equal(flow.setHandoffGeneral(bookingOff, "full_name", false)[0].enabled, false);
    // Sin una segunda selección, apagar es lo de siempre.
    assert.equal(flow.setBookingGeneral(fields, "email", false, false)[1].enabled, false);
    // Las salidas leen su propia selección.
    const data = flow.leadFieldsForExit(tree(), teamOff, { questionKey: "p1", exit: "option", optionKey: "asesor" });
    assert.deepEqual(keys(data.general), ["full_name"]);
    assert.deepEqual(keys(flow.leadFieldsForExit(tree(), teamOff, ROUTE[0]).general), ["full_name", "email"]);
    assert.equal(flow.treeCollectsDataBeforeHandoff(tree()), true);
    assert.equal(flow.treeCollectsDataBeforeHandoff(tree(false)), false);
});

test("normalización: solo un dato general al agendar tiene alcance; correo y ciudad nunca dejan la agenda", () => {
    assert.equal(capture.normalizeLeadCaptureFieldLabel(field("phone", { enabled: false, generalScope: "handoff" })).generalScope, "all");
    assert.equal(capture.normalizeLeadCaptureFieldLabel(field("custom", { customKey: "x", label: "X", generalScope: "booking", conditionExitRefs: ROUTE })).generalScope, "all");
    assert.equal(capture.normalizeLeadCaptureFieldLabel(field("full_name", { generalScope: "handoff", captureTiming: "conversation_start" })).generalScope, "all");
    assert.equal(capture.normalizeLeadCaptureFieldLabel(field("phone", { generalScope: "handoff" })).generalScope, "handoff");
    const [email, city] = capture.enforceMeetingRequiredLeadFields([field("email", { generalScope: "handoff" }), field("city", { generalScope: "booking" })], "meetings");
    assert.equal(email.generalScope, "all");
    assert.equal(city.generalScope, "booking");
    // Sin ninguna opción que pida datos antes de pasar al equipo, el alcance desaparece al guardar.
    const normalized = capture.normalizeLeadFieldScopesForTree([field("phone", { generalScope: "handoff" }), field("email", { generalScope: "booking" })], tree(false));
    assert.deepEqual(normalized.map((item) => [item.enabled, item.generalScope]), [[false, "all"], [true, "all"]]);
    const kept = [field("phone", { generalScope: "handoff" })];
    assert.equal(capture.normalizeLeadFieldScopesForTree(kept, tree()), kept);
});

test("al restaurar las preguntas archivadas vuelve el alcance, si nadie cambió el dato", () => {
    const archive = {
        archivedAt: "2026-11-19T00:00:00Z", tree: tree(),
        fieldConditions: [
            { fieldKey: "phone", customKey: null, required: true, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [], generalScope: "handoff" },
            { fieldKey: "email", customKey: null, required: true, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [], generalScope: "booking" },
        ],
    };
    const restored = capture.restoreArchivedLeadFieldConditions([field("phone", { enabled: false }), field("email", { required: true })], archive);
    assert.deepEqual(restored.map((item) => [item.enabled, item.required, item.generalScope]), [[true, true, "handoff"], [true, true, "booking"]]);
    const reused = capture.restoreArchivedLeadFieldConditions([field("phone", { generalScope: "all" })], archive);
    assert.equal(reused[0].generalScope, "all", "si volvió a pedirse en la agenda, se queda para todos");
});

test("avisos: equipo sin ningún dato y datos del equipo que nadie usa", () => {
    const empty = collectQualifyingWarnings(tree(), [field("email", { generalScope: "booking" })]);
    assert(empty.some((warning) => warning.id === "handoff-data-empty:p1"));
    assert(!collectQualifyingWarnings(tree(), [field("email")]).some((warning) => warning.id.startsWith("handoff-data-empty")));
    const unused = collectQualifyingWarnings(tree(false), [field("phone", { label: "Celular", generalScope: "handoff" })]);
    assert(unused.some((warning) => warning.id === "handoff-fields-unused" && warning.message.includes("Celular")));
});

test("el resumen runtime_rules muestra lo que se pide antes de pasar al equipo", () => {
    const fields = [field("full_name", { label: "Nombre completo", required: true }), field("email", { label: "Correo", generalScope: "booking" }),
        field("phone", { label: "Celular", generalScope: "handoff" }), field("custom", { customKey: "placa", label: "Placa", conditionExitRefs: ROUTE })];
    const summary = describeRuntimeRules(tree(), fields);
    assert.match(summary, /Antes de pasar al equipo pide: Nombre completo \(obligatorio\), Celular$/m);
    assert.doesNotMatch(describeRuntimeRules(tree(false), fields), /Antes de pasar al equipo/);
    // Una versión publicada sin la clave equivale a una con todo en «all».
    const legacy = fields.map(({ generalScope: _scope, ...rest }) => rest);
    const allScopes = fields.map((item) => ({ ...item, generalScope: "all" }));
    assert.equal(describeRuntimeRules(tree(), legacy), describeRuntimeRules(tree(), allScopes));
});
