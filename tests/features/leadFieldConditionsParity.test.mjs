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

const runtime = readFileSync(path.join(root, "supabase/functions/qualification-runtime-api/index.ts"), "utf8");
assert.match(runtime, /leadFieldConditionMatches\(field, request\.state\?\.captures\)/);
assert.match(runtime, /leadFieldConditionMatches\(item, request\.state\?\.captures\)/);
const migration = readFileSync(path.join(root, "supabase/migrations/20261022140000_conditional_lead_fields.sql"), "utf8");
assert.match(migration, /qualification_field_condition_matches\(v_field, v_request\.state\)/);
assert.match(migration, /authorize_qualification_booking/);

console.log("ok - condiciones de datos del lead tienen paridad y defensa runtime");
