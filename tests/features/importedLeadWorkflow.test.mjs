/**
 * Un lead importado (o una venta manual) no tiene conversación en Chatwoot: su id es NEGATIVO y vive solo en la base
 * (`createSyntheticLead`, `cw.conversations_current_v2`). Las acciones de «Leads por atender» («Resuelto», «Enviar a un
 * asesor», la venta…) lo rechazaban con 400 porque exigían un id de Chatwoot, y el ejecutor leía y escribía en Chatwoot
 * (Codex, PR #180). Ahora el ejecutor lee su estado de su fila, no llama a Chatwoot y deja la etiqueta y el estado en
 * esa misma fila; la base (Historial, asignación) se escribe igual que con cualquier lead.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const executor = jiti("../../supabase/functions/_shared/lead-workflow-executor.ts");
const rules = jiti("../../supabase/functions/_shared/lead-workflow-rules.ts");

const ORG = "org-1";
const IMPORTED = "-1234567890";
const access = { baseUrl: "https://chatwoot.invalid", accountId: 1, apiToken: "token-de-prueba" };

/** Una base de mentira que guarda lo que se le pide. La fila del lead importado es la de `cw.conversations_current_v2`. */
const fakeDb = (row) => {
    const calls = { rpc: [], updates: [] };
    const resolve = (state) => {
        if (state.mode === "update") {
            calls.updates.push({ schema: state.schema, table: state.table, patch: state.patch, filters: state.filters });
            if (state.schema === "cw" && state.table === "conversations_current_v2") Object.assign(row, state.patch);
            return { data: null, error: null };
        }
        if (state.schema === "cw" && state.table === "conversations_current_v2") return { data: { ...row }, error: null };
        return { data: null, error: null };
    };
    const builder = (schema, table) => {
        const state = { schema, table, filters: [], patch: null, mode: "select" };
        const api = {
            select() { return api; },
            update(patch) { state.mode = "update"; state.patch = patch; return api; },
            eq(column, value) { state.filters.push([column, value]); return api; },
            is(column, value) { state.filters.push([column, value]); return api; },
            in(column, value) { state.filters.push([column, value]); return api; },
            maybeSingle() { return Promise.resolve(resolve(state)); },
            then(onFulfilled, onRejected) { return Promise.resolve(resolve(state)).then(onFulfilled, onRejected); },
        };
        return api;
    };
    return {
        calls,
        row,
        from: (table) => builder("public", table),
        schema: (schema) => ({ from: (table) => builder(schema, table) }),
        rpc: (name, args) => {
            calls.rpc.push({ name, args });
            return Promise.resolve({ data: name === "lead_workflow_open_history" ? "entrada-1" : null, error: null });
        },
    };
};

const importedRow = () => ({
    labels: ["gestion_humana"],
    status: "open",
    chatwoot_contact_id: -987654321,
    custom_attributes: { responsable: "Operador 1", import_identity: "id-1" },
    conversation_custom_attributes: { responsable: "Operador 1", import_identity: "id-1" },
    contact_custom_attributes: { nombre_completo: "Ana Pérez", celular: "+593999999999" },
    meta: { sender: { id: -987654321, custom_attributes: { nombre_completo: "Ana Pérez" } } },
});

/** Ninguna llamada a Chatwoot: un lead importado no tiene conversación allí. */
const withoutChatwoot = async (fn) => {
    const original = globalThis.fetch;
    const chatwootCalls = [];
    globalThis.fetch = (url) => {
        chatwootCalls.push(String(url));
        return Promise.reject(new Error("un lead importado no se busca en Chatwoot"));
    };
    try {
        await fn();
    } finally {
        globalThis.fetch = original;
    }
    return chatwootCalls;
};

const actor = { actorUserId: "admin-1", creditedUserId: "asesor-1", onBehalfOfUserId: null };

test("el estado de un lead importado se lee de su fila, sin Chatwoot", async () => {
    const db = fakeDb(importedRow());
    let state;
    const chatwootCalls = await withoutChatwoot(async () => {
        state = await executor.readLeadState(db, access, ORG, IMPORTED);
    });
    assert.deepEqual(chatwootCalls, []);
    assert.ok(state, "el lead existe: está en su fila");
    assert.deepEqual(state.live.labels, ["gestion_humana"]);
    assert.equal(state.live.status, "open");
    assert.equal(state.live.enHistorial, false);
    assert.equal(state.live.contactId, -987654321, "el contacto es su fila de cw.contacts_current_v2");
});

test("«Resuelto» de un lead importado escribe el Historial y su fila, sin Chatwoot", async () => {
    const db = fakeDb(importedRow());
    const label = ["venta_perdida", "desinteresado", "solicita_informacion"].find((candidate) => rules.resolvesConversation(candidate)) ?? "desinteresado";
    const chatwootCalls = await withoutChatwoot(async () => {
        const state = await executor.readLeadState(db, access, ORG, IMPORTED);
        const plan = rules.planLeadEffect("resolve", { resolveLabel: label, creditedUserId: "asesor-1", fromHistory: false });
        const result = await executor.executeLeadPlan({ supabase: db, access, organizationId: ORG, conversationId: IMPORTED, state, plan, actor });
        assert.ok(result.labels.includes(plan.label));
        assert.equal(result.historyEntryId, "entrada-1");
    });
    assert.deepEqual(chatwootCalls, []);
    const history = db.calls.rpc.find((call) => call.name === "lead_workflow_open_history");
    assert.ok(history, "el Historial se escribe igual que con cualquier lead");
    assert.equal(history.args.p_conversation_id, IMPORTED);
    assert.ok(db.row.labels.includes(label), "la etiqueta queda en su fila (no hay webhook que la ponga)");
    assert.equal(db.row.custom_attributes.en_historial, true);
    if (rules.resolvesConversation(label)) assert.equal(db.row.status, "resolved");
});

test("«Enviar a un asesor» de un lead importado asigna en la base y deja su fila al día, sin Chatwoot", async () => {
    const db = fakeDb(importedRow());
    const chatwootCalls = await withoutChatwoot(async () => {
        const state = await executor.readLeadState(db, access, ORG, IMPORTED);
        const plan = rules.planLeadEffect("send_to_advisor", { targetUserId: "asesor-2", creditedUserId: "admin-1", fromHistory: false });
        const result = await executor.executeLeadPlan({ supabase: db, access, organizationId: ORG, conversationId: IMPORTED, state, plan, actor });
        assert.equal(result.assignedUserId, "asesor-2");
    });
    assert.deepEqual(chatwootCalls, []);
    const assign = db.calls.rpc.find((call) => call.name === "lead_workflow_assign");
    assert.equal(assign?.args.p_conversation_id, IMPORTED);
    assert.equal(assign?.args.p_user_id, "asesor-2");
    assert.ok(db.calls.updates.some((update) => update.schema === "cw" && update.table === "conversations_current_v2"));
});

test("si la fila de un lead importado no se puede dejar al día, la acción falla (no hay webhook que la arregle)", async () => {
    const db = fakeDb(importedRow());
    const failing = { ...db, schema: () => ({ from: () => { throw new Error("sin conexión"); } }) };
    await withoutChatwoot(async () => {
        const state = await executor.readLeadState(db, access, ORG, IMPORTED);
        const plan = rules.planLeadEffect("send_to_advisor", { targetUserId: "asesor-2", creditedUserId: "admin-1", fromHistory: false });
        await assert.rejects(executor.executeLeadPlan({ supabase: failing, access, organizationId: ORG, conversationId: IMPORTED, state, plan, actor }), /sin conexión/);
    });
});

test("si su fila no se pudo escribir después del Historial, la próxima lectura la repara (Codex, PR #181)", async () => {
    const db = fakeDb(importedRow());
    // Un Historial abierto que no quedó reflejado en la fila (la escritura de la fila falló después de guardarlo).
    const entry = { id: "entrada-1", owner_user_id: "asesor-1", exit_label: "desinteresado", chatwoot_synced_at: null };
    const realFrom = db.from;
    db.from = (table) => {
        const builder = realFrom(table);
        if (table !== "lead_history_entries") return builder;
        const original = builder.maybeSingle;
        builder.maybeSingle = () => original().then(() => ({ data: entry, error: null }));
        return builder;
    };
    let state;
    const chatwootCalls = await withoutChatwoot(async () => {
        state = await executor.readLeadState(db, access, ORG, IMPORTED);
    });
    assert.deepEqual(chatwootCalls, []);
    assert.ok(db.row.labels.includes("desinteresado"), "la fila queda con la etiqueta de salida");
    assert.equal(db.row.custom_attributes.en_historial, true);
    assert.equal(state.live.enHistorial, true);
    assert.ok(db.calls.updates.some((update) => update.table === "lead_history_entries" && update.patch.chatwoot_synced_at), "la entrada queda reflejada");
    // Y al abrir el Historial de un lead importado, la entrada nace sin reflejar: se marca recién con la fila escrita.
    const executorSource = readFileSync(new URL("../../supabase/functions/_shared/lead-workflow-executor.ts", import.meta.url), "utf8");
    assert.match(executorSource, /p_mirror_synced: !imported/);
});

test("un lead importado que salió del Historial (reimportado) no queda marcado en_historial (Codex, PR #180)", async () => {
    // La reimportación cerró su entrada del Historial pero su fila quedó con en_historial: true.
    const row = importedRow();
    row.custom_attributes = { ...row.custom_attributes, en_historial: true };
    row.conversation_custom_attributes = { ...row.conversation_custom_attributes, en_historial: true };
    const db = fakeDb(row);
    let state;
    const chatwootCalls = await withoutChatwoot(async () => {
        state = await executor.readLeadState(db, access, ORG, IMPORTED);
    });
    assert.deepEqual(chatwootCalls, []);
    assert.equal(state.live.enHistorial, false, "sin entrada abierta, no está en el Historial");
    assert.equal(state.snapshot.enHistorial, false);
    assert.equal(db.row.custom_attributes.en_historial, false, "la fila queda reparada");
});

test("si no se pudo leer su Historial, no se toca la fila: la acción falla (Codex, PR #182)", async () => {
    const row = importedRow();
    row.custom_attributes = { ...row.custom_attributes, en_historial: true };
    const db = fakeDb(row);
    const realFrom = db.from;
    db.from = (table) => {
        const builder = realFrom(table);
        if (table !== "lead_history_entries") return builder;
        builder.maybeSingle = () => Promise.resolve({ data: null, error: { message: "statement timeout" } });
        return builder;
    };
    await withoutChatwoot(async () => {
        await assert.rejects(executor.readLeadState(db, access, ORG, IMPORTED), /statement timeout/);
    });
    assert.equal(db.row.custom_attributes.en_historial, true, "una lectura fallida no es «sin entrada»");
});

test("lead-workflow-api acepta el id negativo de un lead importado en sus acciones, aprobaciones y nombres", () => {
    const api = readFileSync(new URL("../../supabase/functions/lead-workflow-api/index.ts", import.meta.url), "utf8");
    assert.doesNotMatch(api, /CHATWOOT_CONVERSATION = \/\^\\d\+\$\//, "ya no exige un id de Chatwoot para un lead");
    assert.match(api, /const LEAD_CONVERSATION = \/\^-\?\\d\+\$\/;/);
    assert.equal((api.match(/LEAD_CONVERSATION\.test\(/g) ?? []).length, 4, "acción, aprobación, seguimiento y nombres");
});
