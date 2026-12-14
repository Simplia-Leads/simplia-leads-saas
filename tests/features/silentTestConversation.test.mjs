/**
 * Conversaciones de prueba silenciosas (2026-12-10, pedido del dueño): una prueba en vivo en un negocio real no le
 * avisa nada a ese negocio. Lo que se protege:
 *   - la marca `simplia_prueba = silenciosa` del contacto se lee bien, y sin marca o con error la conversación es real;
 *   - el despachador no asigna asesor ni manda correo en derivaciones ni en avisos al equipo, y lo decide ANTES de
 *     asignar;
 *   - el incidente del asistente no se registra (sin aviso en la app ni correo);
 *   - la base acepta el estado `test_silenced`.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url);
const silent = jiti("../../supabase/functions/_shared/silent-test-conversation.ts");
const read = (file) => readFile(path.join(root, file), "utf8");

const fakeDb = (result) => {
    const calls = [];
    const builder = {
        select: () => builder,
        eq: (column, value) => { calls.push([column, value]); return builder; },
        maybeSingle: async () => result,
    };
    return { calls, client: { schema: (name) => { calls.push(["schema", name]); return { from: (table) => { calls.push(["from", table]); return builder; } }; } } };
};

test("la marca del contacto se lee sin importar mayúsculas, y sin marca no es prueba", () => {
    assert.equal(silent.isSilentTestContact({ simplia_prueba: "silenciosa" }), true);
    assert.equal(silent.isSilentTestContact({ simplia_prueba: " Silenciosa " }), true);
    assert.equal(silent.isSilentTestContact({ simplia_prueba: "si" }), false);
    assert.equal(silent.isSilentTestContact({}), false);
    assert.equal(silent.isSilentTestContact(null), false);
    assert.equal(silent.SILENT_TEST_STATUS, "test_silenced");
    // La marca de QA de un negocio de prueba (2026-12-14) cambia QUIÉN PAGA, no a quién se le avisa: una corrida
    // sobre un negocio de prueba tiene que seguir derivando, mandando el correo al asesor y asignando el lead.
    assert.equal(silent.isSilentTestContact({ simplia_prueba: silent.QA_TEST_VALUE }), false);
    assert.deepEqual([...silent.QA_TEST_VALUES], [silent.SILENT_TEST_VALUE, silent.QA_TEST_VALUE]);
});

test("la conversación se lee de la copia; con error o sin id válido es real", async () => {
    const marked = fakeDb({ data: { contact_custom_attributes: { simplia_prueba: "silenciosa" } }, error: null });
    assert.equal(await silent.isSilentTestConversation(marked.client, "org-1", "42"), true);
    assert.deepEqual(marked.calls, [["schema", "cw"], ["from", "conversations_current_v2"],
        ["organization_id", "org-1"], ["chatwoot_conversation_id", 42]]);

    const real = fakeDb({ data: { contact_custom_attributes: { producto: "Acciones" } }, error: null });
    assert.equal(await silent.isSilentTestConversation(real.client, "org-1", 42), false);

    const missing = fakeDb({ data: null, error: null });
    assert.equal(await silent.isSilentTestConversation(missing.client, "org-1", 42), false);

    const originalWarn = console.warn;
    console.warn = () => {};
    try {
        const failing = fakeDb({ data: null, error: { message: "timeout" } });
        assert.equal(await silent.isSilentTestConversation(failing.client, "org-1", 42), false);
    } finally {
        console.warn = originalWarn;
    }

    const invalid = fakeDb({ data: null, error: null });
    assert.equal(await silent.isSilentTestConversation(invalid.client, "org-1", "abc"), false);
    assert.equal(invalid.calls.length, 0, "sin id válido no se consulta nada");
});

test("el despachador frena la prueba antes de asignar asesor, en derivaciones y en avisos al equipo", async () => {
    const source = await read("supabase/functions/qualification-handoff-dispatcher/index.ts");
    const handoffGate = source.indexOf("isSilentTestContact(conversation?.contact_custom_attributes)");
    const handoffAssign = source.indexOf("assignAndFindAdvisor(db, {", handoffGate);
    assert.ok(handoffGate > 0 && handoffAssign > handoffGate, "derivación: el freno va antes de asignar");
    const noticeGate = source.indexOf("isSilentTestContact(conversation?.contact_custom_attributes)", handoffGate + 10);
    const noticeAssign = source.indexOf("assignAndFindAdvisor(db, {", noticeGate);
    assert.ok(noticeGate > handoffGate && noticeAssign > noticeGate, "aviso al equipo: el freno va antes de asignar");
    assert.match(source, /from\("qualification_handoff_notifications"\)\.update\(\{\s*status: SILENT_TEST_STATUS/);
    assert.match(source, /from\("lead_team_notices"\)\.update\(\{\s*status: SILENT_TEST_STATUS/);
});

test("el incidente de una prueba no se registra ni encola correo, pero n8n recibe la respuesta de siempre", async () => {
    const source = await read("supabase/functions/qualification-runtime-api/index.ts");
    const start = source.indexOf('if (action === "record_assistant_incident")');
    const gate = source.indexOf("isSilentTestConversation(db, organizationId, conversationId)", start);
    const insert = source.indexOf('.from("assistant_incidents").insert', start);
    assert.ok(start > 0 && gate > start && insert > gate, "el freno va antes de guardar el incidente");
    assert.match(source.slice(gate, insert), /notify: true/);
});

test("la base acepta el estado test_silenced en las dos colas de avisos", async () => {
    const sql = await read("supabase/migrations/20261208200000_silent_test_conversations.sql");
    for (const table of ["qualification_handoff_notifications", "lead_team_notices"]) {
        assert.match(sql, new RegExp(`alter table public\\.${table}\\s+add constraint ${table}_status_check[\\s\\S]*?'test_silenced'`));
    }
});

test("el arnés en vivo pone la misma marca que lee el freno y no corre un negocio real sin bandeja temporal", async () => {
    const harness = await read("scripts/qa/widget-multi-business-suite.mjs");
    assert.match(harness, new RegExp(`const SILENT_ATTRIBUTE = '${silent.SILENT_TEST_ATTRIBUTE}';`));
    assert.match(harness, new RegExp(`const SILENT_VALUE = '${silent.SILENT_TEST_VALUE}';`));
    assert.match(harness, new RegExp(`const QA_VALUE = '${silent.QA_TEST_VALUE}';`));
    assert.match(harness, /if \(suite\.silentTest && !TEMP_INBOX\) throw/);
    // La marca se comprueba por la API de administración antes del primer mensaje.
    const visitor = harness.slice(harness.indexOf("const startVisitor"), harness.indexOf("const runScenario"));
    assert.match(visitor, /admin\(`contacts\/\$\{contactId\}`\)/);
    assert.match(visitor, /stopAll = true;\s*throw/);
    // Sin agentes en la bandeja temporal: Chatwoot no avisa ni asigna a nadie del negocio.
    assert.match(harness, /user_ids: \[\]/);
    const { SUITES } = await import("../../scripts/qa/widget-multi-business-scenarios.mjs");
    for (const key of ["metrovalores", "metrovalores_sinonimos"]) {
        assert.equal(SUITES[key].silentTest, true, key);
        assert.equal(SUITES[key].stopOnEffect, true, key);
    }
});
