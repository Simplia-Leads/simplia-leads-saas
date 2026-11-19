import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/bre/leadFieldConditions.ts");
const backend = jiti("../../supabase/functions/_shared/lead-field-conditions.ts");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tree = {
    config: { enabled: true, maxQuestionsPerConversation: 3 },
    questions: [{
        nodeKey: "producto", question: "¿Qué seguro necesita?", isRoot: true, isRequired: true,
        answerKind: "single_choice", options: [
            { optionKey: "vehicular", label: "Seguro Vehicular", outcome: "qualify", captureVariable: "producto_interes", captureValue: "Seguro Vehicular" },
            { optionKey: "medico", label: "Seguro Médico", outcome: "qualify", captureVariable: "producto_interes", captureValue: "Seguro Médico" },
        ],
    }],
};

assert.deepEqual(frontend.leadFieldConditionOptions(tree), backend.leadFieldConditionOptions(tree));
const field = { conditionCaptureVariable: "producto_interes", conditionValues: ["Seguro Vehicular"] };
for (const captures of [
    { producto_interes: "Seguro Vehicular" },
    { producto_interes: "Seguro Médico" },
    { producto_interes: "Seguro Médico, Seguro Vehicular" },
    {},
]) {
    assert.equal(frontend.leadFieldConditionMatches(field, captures), backend.leadFieldConditionMatches(field, captures));
}
assert.equal(frontend.leadFieldConditionMatches(field, { producto_interes: "Seguro Vehicular" }), true);
assert.equal(frontend.leadFieldConditionMatches(field, { producto_interes: "Seguro Médico" }), false);
assert.match(frontend.leadFieldConditionSummary(field, frontend.leadFieldConditionOptions(tree)), /Seguro Vehicular/);

// Datos de ruta (2026-10-26): la condición apunta a una salida estable y se evalúa contra el camino real.
const exitField = { conditionExitRefs: [{ questionKey: "producto", exit: "option", optionKey: "vehicular" }] };
for (const [captures, path] of [
    [{}, [{ nodeKey: "producto", exit: "option", optionKeys: ["vehicular"] }]],
    [{}, [{ nodeKey: "producto", exit: "option", optionKeys: ["medico"] }]],
    [{ producto_interes: "Seguro Vehicular" }, undefined],
    [{}, [{ nodeKey: "producto", exit: "fallback", optionKeys: [] }]],
]) {
    assert.equal(frontend.leadFieldConditionMatches(exitField, captures, path),
        backend.leadFieldConditionMatches(exitField, captures, path));
}
assert.equal(frontend.leadFieldConditionMatches(exitField, {}, [{ nodeKey: "producto", exit: "option", optionKeys: ["vehicular"] }]), true);
assert.equal(frontend.leadFieldConditionMatches(exitField, { producto_interes: "Seguro Vehicular" }), false,
    "sin camino registrado (solicitud antigua) un dato de ruta no se pide");
assert.deepEqual(frontend.listQualifyingExitRefs(tree), backend.listQualifyingExitRefs(tree));
const staleRefs = [{ questionKey: "producto", exit: "option", optionKey: "vehicular" }, { questionKey: "borrada", exit: "option", optionKey: "x" }];
assert.deepEqual(frontend.pruneLeadFieldExitRefs(staleRefs, tree), backend.pruneLeadFieldExitRefs(staleRefs, tree));
assert.deepEqual(frontend.pruneLeadFieldExitRefs(staleRefs, tree), [staleRefs[0]]);
assert.deepEqual(frontend.normalizeLeadFieldExitRefs([...staleRefs, staleRefs[0], { exit: "option" }]),
    backend.normalizeLeadFieldExitRefs([...staleRefs, staleRefs[0], { exit: "option" }]));
assert.equal(frontend.leadFieldConditionSummary(exitField, [], tree), backend.leadFieldConditionSummary(exitField, [], tree));
assert.equal(frontend.leadFieldConditionSummary(exitField, [], tree), "el cliente eligió «Seguro Vehicular» en P1");

const runtime = readFileSync(path.join(root, "supabase/functions/qualification-runtime-api/index.ts"), "utf8");
// El runtime evalúa con el camino registrado: sin él, un dato de ruta nunca se pediría.
assert.doesNotMatch(runtime, /leadField(ConditionMatches|Applies)\((field|item), request\.state\?\.captures\)/);
assert.match(runtime, /leadFieldConditionMatches\(field, request\.state\?\.captures, request\.state\?\.path\)/);
// Desde el 2026-11-19 pedir un dato también mira la etapa (leadFieldApplies), siempre con el camino.
assert.match(runtime, /leadFieldApplies\(item, request\.state\?\.captures, request\.state\?\.path, request\.state\?\.handoffAfterData === true, request\.state\?\.handoffFieldKeys\)/);
const exitMigration = readFileSync(path.join(root, "supabase/migrations/20261026120000_lead_field_exit_conditions.sql"), "utf8");
assert.match(exitMigration, /p_field->'conditionExitRefs'/);
assert.match(exitMigration, /p_state->'path'/);
assert.match(exitMigration, /p_state->'captures'->>\(p_field->>'conditionCaptureVariable'\)/, "la rama legacy se conserva");
const migration = readFileSync(path.join(root, "supabase/migrations/20261022140000_conditional_lead_fields.sql"), "utf8");
assert.match(migration, /qualification_field_condition_matches\(v_field, v_request\.state\)/);
assert.match(migration, /authorize_qualification_booking/);

const settingsForm = readFileSync(path.join(root, "src/features/sales-assistant/ui/BotStructuredForms.tsx"), "utf8");
// Desde 2026-10-26 las reglas de edición del onboarding viven en el modelo
// (`applyLeadFieldPatch`, hoy en src/domain/bre/leadCaptureFields.ts) y la condición se elige por ruta en el editor de preguntas.
const onboardingModel = readFileSync(path.join(root, "src/domain/bre/leadCaptureFields.ts"), "utf8");
const onboardingStep = readFileSync(path.join(root, "src/features/onboarding-bre/ui/steps/LeadFieldsStep.tsx"), "utf8");
for (const source of [settingsForm, onboardingModel]) {
    assert.match(source, /captureTiming === ['"]conversation_start['"]/);
    assert.match(source, /conditionCaptureVariable\s*=|conditionCaptureVariable:/);
    assert.match(source, /conditionValues\s*=|conditionValues:/);
    assert.match(source, /conditionExitRefs\s*=|conditionExitRefs:/, "un dato al inicio también pierde su condición por ruta");
}
assert.match(settingsForm, /captureTiming === ['"]when_scheduling['"] && /);
assert.doesNotMatch(onboardingStep, /LeadFieldConditionControl/, "el onboarding ya no ofrece «¿Cuándo debe pedir este dato?»");
assert.doesNotMatch(settingsForm, /Este dato opcional no se preguntará automáticamente al agendar/);

const publishApi = readFileSync(path.join(root, "supabase/functions/onboarding-bre-api/index.ts"), "utf8");
const refreshMigration = readFileSync(path.join(root, "supabase/migrations/20261022170000_refresh_open_qualification_lead_fields.sql"), "utf8");
assert.match(publishApi, /refresh_open_qualification_lead_fields/);
assert.match(refreshMigration, /request\.closed_at is null/);
assert.match(refreshMigration, /set lead_fields_snapshot = v_fields/);
assert.doesNotMatch(refreshMigration, /set tree_snapshot/);

console.log("ok - condiciones de datos del lead tienen paridad y defensa runtime");
