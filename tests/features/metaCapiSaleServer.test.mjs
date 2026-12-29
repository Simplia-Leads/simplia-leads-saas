/**
 * El evento «venta» a Meta sale del servidor (2026-12-24, docs/integraciones/META_ADS_Y_CAPI.md §«La venta sale del
 * servidor»). Lo que protege esta prueba:
 *   1. Todos los caminos de una venta en `lead-workflow-api` la mandan: directa, aprobada, venta manual (individual o
 *      por lote) directa y aprobada. Y ninguna pantalla la manda por su cuenta (eso era lo que dejaba fuera a las
 *      aprobadas y al Excel, y mandaba la fecha de la venta anterior).
 *   2. Un lote es UNA llamada a Meta, no una por fila.
 *   3. Prueba gratuita, Meta CAPI apagado o sin token: no sale nada.
 *   4. Lo que ya salió con éxito no se vuelve a mandar (Meta no deduplica los eventos de mensajería).
 *   5. Si Meta RECHAZA el lote entero, se reintenta evento por evento; si contesta 200, nunca se reenvía. Si no hay
 *      respuesta clara (red cortada, 200 sin eventos), tampoco: queda `error_internal`, que el barrido no reencola.
 *   5 bis. La misma persona en dos fechas son dos ventas, y la fila guarda el estado de la última.
 *   6. Nunca lanza: la venta ya quedó guardada.
 *   7. El aviso de la pantalla (`metaSaleNotice.ts`) y cómo se juntan las tandas del Excel.
 * Datos sintéticos: ningún teléfono, correo, token ni id real.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const sale = jiti("../../supabase/functions/_shared/meta-capi-sale.ts");
const bulk = jiti("../../supabase/functions/_shared/lead-bulk-executor.ts");
const notice = jiti("../../src/domain/lead/metaSaleNotice.ts");
const payload = jiti("../../supabase/functions/_shared/meta-capi-payload.ts");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

const test = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const ORG = "00000000-0000-4000-8000-0000000000aa";
const today = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);

/** Fila de una venta manual guardada (id negativo, canal manual), con datos de match sintéticos. */
const manualRow = (id, extra = {}) => ({
    chatwoot_conversation_id: id,
    external_lead_id: null,
    nombre_completo: `Cliente Prueba ${Math.abs(id)}`,
    celular: "+593990000000",
    correo: null,
    ciudad: "Quito",
    canal: "Ingreso Manual",
    channel_type: null,
    contact_source_id: null,
    sale_origin: "physical_store",
    monto_operacion: "150",
    fecha_monto_operacion: today(),
    fecha_visita: null,
    hora_visita: null,
    meta_capi_attempts: 0,
    ...extra,
});

/** Supabase falso: responde lo justo a las consultas de `sendSaleEvents` y anota lo que se escribe. */
const makeDb = ({
    tier = "paid",
    automation = true,
    config = { organization_id: ORG, enabled: true, dataset_id: "111222333", account_id: 7 },
    rows = [],
    alreadySent = [],
    failRpc = false,
} = {}) => {
    const log = { inserts: [], updates: [] };
    const resolve = (state) => {
        const filter = (key) => state.filters.find(([op, column]) => op === "in" && column === key)?.[2] ?? [];
        if (state.table === "meta_capi_configs") return { data: config, error: null };
        if (state.table === "messages_v2") return { data: null, error: null };
        if (state.table === "conversations_current_v2" && state.op === "update") {
            log.updates.push({ id: state.filters.find(([, column]) => column === "chatwoot_conversation_id")?.[2], patch: state.payload });
            return { error: null };
        }
        if (state.table === "conversations_current_v2") {
            const ids = filter("chatwoot_conversation_id").map(Number);
            return { data: rows.filter((row) => ids.includes(Number(row.chatwoot_conversation_id))), error: null };
        }
        if (state.table === "meta_capi_events" && state.op === "insert") {
            log.inserts.push(state.payload);
            return { error: null };
        }
        if (state.table === "meta_capi_events") {
            const ids = filter("event_id");
            return { data: alreadySent.filter((id) => ids.includes(id)).map((event_id) => ({ event_id })), error: null };
        }
        return { data: null, error: null };
    };
    const from = (table) => {
        const state = { table, op: "select", filters: [], payload: null };
        const builder = {
            select: () => builder,
            eq: (column, value) => { state.filters.push(["eq", column, value]); return builder; },
            in: (column, values) => { state.filters.push(["in", column, values]); return builder; },
            not: () => builder,
            order: () => builder,
            limit: () => builder,
            maybeSingle: () => builder,
            insert: (payload) => { state.op = "insert"; state.payload = payload; return builder; },
            update: (payload) => { state.op = "update"; state.payload = payload; return builder; },
            then: (onFulfilled, onRejected) => Promise.resolve().then(() => resolve(state)).then(onFulfilled, onRejected),
        };
        return builder;
    };
    const rpc = async (name) => {
        if (failRpc) throw new Error("base caída");
        if (name === "can_run_organization_automation") return { data: automation, error: null };
        if (name === "organization_plan_tier") return { data: tier, error: null };
        if (name === "get_organization_secret") return { data: "token-sintetico", error: null };
        return { data: null, error: null };
    };
    return { db: { rpc, from, schema: () => ({ from }) }, log };
};

/** `fetch` falso hacia Meta: cada respuesta la decide `reply(body)`; anota cada llamada. */
const withFakeMeta = async (reply, fn) => {
    const calls = [];
    const previous = globalThis.fetch;
    const previousError = console.error;
    globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        calls.push({ url: String(url), body });
        const { status = 200, json, throws } = reply(body, calls.length);
        if (throws) throw new TypeError("fetch failed");
        return { ok: status < 400, status, text: async () => JSON.stringify(json) };
    };
    console.error = () => {};
    try {
        return await fn(calls);
    } finally {
        globalThis.fetch = previous;
        console.error = previousError;
    }
};

const accepted = (body) => ({ json: { events_received: body.data.length, fbtrace_id: "x" } });

// --- 1. Todos los caminos mandan la venta, y ninguna pantalla lo hace -------------------------------------

await test("lead-workflow-api manda la venta en sus cuatro caminos", () => {
    const source = read("supabase/functions/lead-workflow-api/index.ts");
    const calls = source.match(/await reportSalesToMeta\(/g) ?? [];
    assert.equal(calls.length, 4, "directa, aprobada, venta manual directa y venta manual aprobada");
    assert.match(source, /action === "register_sale"\s*\?\s*await reportSalesToMeta\(supabase, caller\.organizationId, \[\{ conversationId, amount, saleDate: eventDate \}\]\)/);
    assert.match(source, /approvalAction === "register_sale"\s*\?\s*await reportSalesToMeta\(/);
    assert.match(source, /isImport \? null : await reportSalesToMeta\(supabase, caller\.organizationId, manualSaleEventInputs\(outcomes, rawRows\)\)/);
    assert.match(source, /type === "manual_sale"\s*\?\s*await reportSalesToMeta\(supabase, caller\.organizationId, manualSaleEventInputs\(outcomes, bulkRows\)\)/);
});

await test("ninguna pantalla manda el evento de venta por su cuenta", () => {
    for (const file of [
        "src/features/conversations/components/ConversationsLayer.tsx",
        "src/features/followup/components/LeadActionQueue.tsx",
        "src/features/manual-sale/components/ManualSaleDialog.tsx",
    ]) {
        assert.doesNotMatch(read(file), /eventKind:\s*["']sale["']/, `${file} vuelve a mandar la venta desde el navegador`);
    }
    // Las cuatro entradas avisan lo que hizo el servidor: el texto lo arma el dominio y `shared/` solo lo muestra.
    for (const file of [
        "src/features/conversations/hooks/useLeadWorkflowActions.ts",
        "src/features/followup/hooks/useFollowupLeadActions.ts",
        "src/features/manual-sale/components/ManualSaleDialog.tsx",
        "src/features/manual-sale/hooks/useManualSaleBulkUpload.ts",
        "src/features/approvals/ui/ApprovalsList.tsx",
    ]) {
        assert.match(read(file), /showToastNotice\(describeMetaSaleOutcome\(/, `${file} ya no avisa qué pasó con Meta`);
    }
    // `shared/` no importa del dominio (regla de capas de CLAUDE.md / AGENTS.md; revisión de Codex en el PR #145).
    assert.doesNotMatch(read("src/shared/ui/toastNotice.ts"), /@\/domain|@\/features/);
    assert.equal(fs.existsSync(path.join(root, "src/shared/meta/announceMetaSale.ts")), false);
});

// --- 2 a 6. El envío ----------------------------------------------------------------------------------------

await test("un lote de 3 ventas manuales es una sola llamada a Meta", async () => {
    const rows = [manualRow(-101), manualRow(-102), manualRow(-103)];
    const { db, log } = makeDb({ rows });
    await withFakeMeta(accepted, async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: rows.map((row) => ({ conversationId: row.chatwoot_conversation_id })) });
        assert.equal(calls.length, 1);
        assert.equal(calls[0].body.data.length, 3);
        assert.deepEqual(calls[0].body.data.map((event) => event.event_name), ["Purchase", "Purchase", "Purchase"]);
        assert.equal(summary.sent, 3);
        assert.equal(summary.failed, 0);
        assert.equal(log.inserts.length, 1, "el registro es una sola inserción");
        assert.equal(log.inserts[0].length, 3);
        assert.ok(log.inserts[0].every((entry) => entry.status === "success" && entry.event_kind === "sale" && entry.test_mode === false));
        assert.equal(log.updates.length, 3);
        assert.ok(log.updates.every((update) => update.patch.meta_capi_sale_status === "sent" && update.patch.meta_capi_sale_event_id));
        assert.deepEqual(sale.metaSaleOutcome(summary), { status: "sent", sent: 3, failed: 0, skipped: 0, reason: null });
    });
});

await test("el monto y la fecha de ESTA venta mandan sobre los de la fila", async () => {
    const rows = [manualRow(-201, { monto_operacion: "10", fecha_monto_operacion: "2020-01-01" })];
    const { db } = makeDb({ rows });
    await withFakeMeta(accepted, async (calls) => {
        await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -201, amount: 980, saleDate: today() }] });
        assert.equal(calls.length, 1);
        const [event] = calls[0].body.data;
        assert.equal(event.custom_data.value, 980);
        assert.equal(event.custom_data.currency, "USD");
        assert.equal(event.event_id, `sale_-201_${today()}`);
    });
});

await test("sin atributos personalizados, el nombre, teléfono y correo del contacto en Chatwoot hacen el match", async () => {
    // Revisión de Codex en el PR #145: la pantalla leía `meta.sender`; el servidor solo leía las columnas de atributos.
    const row = manualRow(651, {
        nombre_completo: null,
        celular: null,
        correo: null,
        meta: { sender: { name: "Contacto Sintetico", phone_number: "+593990000651", email: "contacto651@example.com" } },
    });
    const { db, log } = makeDb({ rows: [row] });
    await withFakeMeta(accepted, async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: 651 }] });
        assert.equal(calls.length, 1, "no queda skipped_no_match");
        const [event] = calls[0].body.data;
        assert.ok(event.user_data.ph?.[0] && event.user_data.em?.[0] && event.user_data.fn?.[0]);
        assert.equal(summary.sent, 1);
        assert.equal(log.updates[0].patch.meta_capi_sale_status, "sent");
    });
});

await test("resolveConversationLeadIdentity: misma precedencia que la pantalla", () => {
    const sender = { name: "Canal", phone_number: "+593990000001", email: "canal@example.com" };
    assert.deepEqual(
        payload.resolveConversationLeadIdentity({ nombre_completo: "Atributo", celular: "+593990000002", correo: "atributo@example.com", meta: { sender } }),
        { fullName: "Canal", email: "atributo@example.com", phone: "+593990000001" },
    );
    assert.deepEqual(
        payload.resolveConversationLeadIdentity({ nombre_completo: "Atributo", celular: "+593990000002", correo: null, meta: null }),
        { fullName: "Atributo", email: "", phone: "+593990000002" },
    );
    assert.deepEqual(payload.resolveConversationLeadIdentity({ meta: [] }), { fullName: "", email: "", phone: "" });
});

await test("el barrido y el servidor leen `meta` y usan la misma regla de identidad", () => {
    for (const file of ["supabase/functions/meta-capi-sweeper/index.ts", "supabase/functions/_shared/meta-capi-sale.ts"]) {
        const source = read(file);
        assert.match(source, /"meta",/, `${file} selecciona la columna meta`);
        assert.match(source, /const identity = resolveConversationLeadIdentity\(row\);/, file);
        assert.doesNotMatch(source, /fullName: (?:cleanText\(sale\.lead\?\.fullName\) \|\| )?row\.nombre_completo/, file);
    }
});

await test("prueba gratuita, Meta CAPI apagado o sin conjunto de datos: no sale nada", async () => {
    for (const options of [
        { tier: "trial" },
        { automation: false },
        { config: { organization_id: ORG, enabled: false, dataset_id: "111222333" } },
        { config: { organization_id: ORG, enabled: true, dataset_id: "" } },
        { config: null },
    ]) {
        const { db, log } = makeDb({ ...options, rows: [manualRow(-301)] });
        await withFakeMeta(accepted, async (calls) => {
            const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -301 }] });
            assert.equal(calls.length, 0, JSON.stringify(options));
            assert.ok(summary.inactiveReason, JSON.stringify(options));
            assert.equal(log.inserts.length, 0);
            assert.equal(sale.metaSaleOutcome(summary).status, "inactive");
        });
    }
});

await test("lo que ya salió con éxito no se vuelve a mandar", async () => {
    const rows = [manualRow(-401), manualRow(-402)];
    const { db } = makeDb({ rows, alreadySent: [`sale_-401_${today()}`] });
    await withFakeMeta(accepted, async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -401 }, { conversationId: -402 }] });
        assert.equal(calls.length, 1);
        assert.deepEqual(calls[0].body.data.map((event) => event.event_id), [`sale_-402_${today()}`]);
        assert.equal(summary.alreadySent, 1);
        assert.equal(summary.sent, 1);
    });
    const only = makeDb({ rows: [manualRow(-401)], alreadySent: [`sale_-401_${today()}`] });
    await withFakeMeta(accepted, async (calls) => {
        const summary = await sale.sendSaleEvents(only.db, { organizationId: ORG, sales: [{ conversationId: -401 }] });
        assert.equal(calls.length, 0);
        assert.equal(sale.metaSaleOutcome(summary).status, "already_sent");
    });
});

await test("Meta rechaza el lote entero: se reintenta uno por uno y solo falla el malo", async () => {
    const rows = [manualRow(-501), manualRow(-502), manualRow(-503)];
    const { db, log } = makeDb({ rows });
    const bad = `sale_-502_${today()}`;
    const reply = (body) => (body.data.some((event) => event.event_id === bad)
        ? { status: 400, json: { error: { message: "Invalid parameter", code: 100, error_subcode: 2804019 } } }
        : accepted(body));
    await withFakeMeta(reply, async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: rows.map((row) => ({ conversationId: row.chatwoot_conversation_id })) });
        assert.equal(calls.length, 4, "el lote y después cada evento");
        assert.equal(summary.sent, 2);
        assert.equal(summary.failed, 1);
        assert.ok(summary.reason);
        const failedMark = log.updates.find((update) => update.id === -502);
        assert.equal(failedMark.patch.meta_capi_sale_status, "error_meta");
        assert.equal(failedMark.patch.meta_capi_attempts, 1);
        assert.equal(sale.metaSaleOutcome(summary).status, "failed");
    });
});

await test("Meta dice que el evento es demasiado viejo: queda omitido, sin gastar un intento", async () => {
    const rows = [manualRow(-551)];
    const { db, log } = makeDb({ rows });
    const reply = () => ({ status: 400, json: { error: { message: "Invalid parameter", code: 100, error_subcode: 2804003 } } });
    await withFakeMeta(reply, async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -551 }] });
        assert.equal(calls.length, 1);
        assert.equal(summary.skipped, 1);
        assert.equal(summary.failed, 0);
        assert.equal(log.updates[0].patch.meta_capi_sale_status, "skipped_too_old");
        assert.equal(log.updates[0].patch.meta_capi_attempts, 0);
    });
});

await test("Meta contesta 200 contando menos: no se reenvía nada (duplicaría)", async () => {
    const rows = [manualRow(-601), manualRow(-602)];
    const { db } = makeDb({ rows });
    await withFakeMeta(() => ({ json: { events_received: 1 } }), async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: rows.map((row) => ({ conversationId: row.chatwoot_conversation_id })) });
        assert.equal(calls.length, 1);
        assert.equal(summary.sent, 2);
    });
});

await test("el lote falla sin respuesta clara (se cortó la red): no se reenvía nada y queda error_internal", async () => {
    const rows = [manualRow(-611), manualRow(-612), manualRow(-613)];
    const { db, log } = makeDb({ rows });
    await withFakeMeta(() => ({ throws: true }), async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: rows.map((row) => ({ conversationId: row.chatwoot_conversation_id })) });
        assert.equal(calls.length, 1, "Meta pudo haber recibido el lote: reenviarlo contaría dos veces");
        assert.equal(summary.failed, 3);
        assert.equal(summary.sent, 0);
        assert.ok(summary.reason.startsWith(sale.UNCONFIRMED_PREFIX));
        assert.equal(log.updates.length, 3);
        assert.ok(log.updates.every((update) => update.patch.meta_capi_sale_status === "error_internal" && update.patch.meta_capi_attempts === 1),
            "error_internal: el barrido solo reencola error_meta");
        assert.ok(log.inserts[0].every((entry) => entry.status === "error"));
    });
});

await test("una venta sola sin respuesta clara, o un 200 sin eventos contados: tampoco se reenvía", async () => {
    for (const reply of [() => ({ throws: true }), () => ({ json: { events_received: 0 } })]) {
        const { db, log } = makeDb({ rows: [manualRow(-621)] });
        await withFakeMeta(reply, async (calls) => {
            const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -621 }] });
            assert.equal(calls.length, 1);
            assert.equal(summary.failed, 1);
            assert.equal(log.updates[0].patch.meta_capi_sale_status, "error_internal");
        });
    }
    // Con dos, el 200 sin eventos también es un lote sin respuesta clara.
    const { db, log } = makeDb({ rows: [manualRow(-622), manualRow(-623)] });
    await withFakeMeta(() => ({ json: { events_received: 0 } }), async (calls) => {
        await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -622 }, { conversationId: -623 }] });
        assert.equal(calls.length, 1);
        assert.ok(log.updates.every((update) => update.patch.meta_capi_sale_status === "error_internal"));
    });
});

await test("el barrido sigue la misma regla: lo que no llegó a enviarse o Meta rechazó se reintenta; lo dudoso no", () => {
    const sweeper = read("supabase/functions/meta-capi-sweeper/index.ts");
    // Antes de enviar nada llegó a Meta: se reintenta. Después, solo un rechazo confirmado.
    assert.match(sweeper, /let submitted = false;/);
    assert.match(sweeper, /submitted = true;\s*const responsePayload = await sendPayloadToMeta\(/);
    assert.match(sweeper, /const retryable = !submitted \|\| detail !== null;/);
    assert.match(sweeper, /tooOld \? "skipped_too_old" : retryable \? "error_meta" : "error_internal"/);
    // Y lo único que reencola es error_meta.
    assert.match(sweeper, /\.eq\(plan\.statusColumn, "error_meta"\)/);
});

await test("la misma persona en dos fechas son dos ventas, y la fila guarda el estado de la última", async () => {
    const yesterday = new Date(Date.now() - 29 * 3600 * 1000).toISOString().slice(0, 10);
    const { db, log } = makeDb({ rows: [manualRow(-631)] });
    await withFakeMeta(accepted, async (calls) => {
        const summary = await sale.sendSaleEvents(db, {
            organizationId: ORG,
            sales: [
                { conversationId: -631, amount: 100, saleDate: yesterday },
                { conversationId: -631, amount: 250, saleDate: today() },
            ],
        });
        assert.equal(calls.length, 1);
        assert.deepEqual(calls[0].body.data.map((event) => event.event_id), [`sale_-631_${yesterday}`, `sale_-631_${today()}`]);
        assert.equal(summary.sent, 2);
        assert.equal(log.updates.length, 1, "un solo estado por conversación");
        assert.equal(log.updates[0].patch.meta_capi_sale_event_id, `sale_-631_${today()}`);
    });
});

await test("nunca lanza: si la base falla, la venta queda como no enviada", async () => {
    const { db } = makeDb({ failRpc: true });
    await withFakeMeta(accepted, async (calls) => {
        const summary = await sale.sendSaleEvents(db, { organizationId: ORG, sales: [{ conversationId: -701 }, { conversationId: -702 }] });
        assert.equal(calls.length, 0);
        assert.equal(summary.failed, 2);
        assert.ok(summary.reason);
    });
});

await test("ids sin valor no se mandan ni se inventan, y una venta repetida (misma conversación y fecha) va una vez", () => {
    const usable = sale.usableSales([{ conversationId: "abc" }, { conversationId: 0 }, { conversationId: "" }, { conversationId: 12 }, { conversationId: "12" }, { conversationId: -5 }]);
    assert.deepEqual(usable.map((entry) => entry.conversationId), ["12", "-5"]);
    const dated = sale.usableSales([
        { conversationId: -5, saleDate: "2026-12-20" },
        { conversationId: -5, saleDate: "2026-12-21" },
        { conversationId: "-5", saleDate: "2026-12-20" },
    ]);
    assert.deepEqual(dated.map((entry) => entry.saleDate), ["2026-12-20", "2026-12-21"]);
});

await test("un lote se parte en llamadas de META_EVENTS_PER_REQUEST como máximo", () => {
    assert.ok(sale.META_EVENTS_PER_REQUEST <= 1000, "Meta acepta hasta 1.000 eventos por llamada");
    assert.deepEqual(sale.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

// --- Venta manual: qué filas salen ---------------------------------------------------------------------------

await test("manualSaleEventInputs: solo las filas guardadas, con su monto, fecha y lugar", () => {
    const rawRows = [
        { fullName: "Uno", phone: "0990000001", amount: 100, saleDate: "2026-12-20", saleOrigin: "chat" },
        { fullName: "Dos", phone: "0990000002", amount: 200, saleDate: "2026-12-21", saleOrigin: "website" },
        { fullName: "Tres", phone: "0990000003", amount: 300, saleDate: "2026-12-22" },
    ];
    const outcomes = [
        { index: 0, status: "created", conversationId: "-1001" },
        { index: 1, status: "invalid", reason: "Falta el monto" },
        { index: 2, status: "updated", conversationId: "-1003" },
    ];
    assert.deepEqual(bulk.manualSaleEventInputs(outcomes, rawRows), [
        { conversationId: "-1001", amount: 100, saleDate: "2026-12-20", saleOrigin: "chat", lead: { fullName: "Uno", phone: "0990000001" } },
        { conversationId: "-1003", amount: 300, saleDate: "2026-12-22", saleOrigin: null, lead: { fullName: "Tres", phone: "0990000003" } },
    ]);
});

// --- 7. El aviso de la pantalla --------------------------------------------------------------------------------

await test("el aviso: nada si no aplica, y textos claros si salió, falló u omitió", () => {
    const outcome = (status, sent = 0, failed = 0, skipped = 0, reason = null) => ({ status, sent, failed, skipped, reason });
    assert.equal(notice.describeMetaSaleOutcome(null), null);
    assert.equal(notice.describeMetaSaleOutcome(outcome("inactive", 0, 0, 0, "Meta CAPI no está activo")), null);
    assert.equal(notice.describeMetaSaleOutcome(outcome("already_sent")), null);
    assert.deepEqual(notice.describeMetaSaleOutcome(outcome("sent", 1)), { tone: "success", text: "Venta enviada a Meta." });
    assert.equal(notice.describeMetaSaleOutcome(outcome("sent", 3)).text, "3 ventas enviadas a Meta.");
    assert.equal(notice.describeMetaSaleOutcome(outcome("sent", 1, 0, 1)).text, "1 venta enviada a Meta. 1 venta no se envió.");
    assert.equal(notice.describeMetaSaleOutcome(outcome("failed", 0, 1, 0, "Token vencido")).text, "La venta se guardó, pero no llegó a Meta. Motivo: Token vencido");
    assert.equal(notice.describeMetaSaleOutcome(outcome("failed", 4, 1)).text, "1 venta de 5 no llegó a Meta.");
    assert.equal(notice.describeMetaSaleOutcome(outcome("skipped", 0, 0, 1, "El evento tiene mas de 7 dias.")).tone, "info");
});

await test("readMetaSaleOutcome acepta solo lo que manda el servidor", () => {
    assert.equal(notice.readMetaSaleOutcome(undefined), null);
    assert.equal(notice.readMetaSaleOutcome({ status: "otro" }), null);
    assert.deepEqual(notice.readMetaSaleOutcome({ status: "sent", sent: "2", failed: -1, reason: "  " }), { status: "sent", sent: 2, failed: 0, skipped: 0, reason: null });
});

await test("las tandas del Excel se juntan en un solo aviso, con la precedencia del servidor", () => {
    assert.equal(notice.mergeMetaSaleOutcomes([]), null);
    assert.equal(notice.mergeMetaSaleOutcomes([null, undefined]), null);
    const merged = notice.mergeMetaSaleOutcomes([
        { status: "sent", sent: 100, failed: 0, skipped: 0, reason: null },
        { status: "failed", sent: 98, failed: 2, skipped: 0, reason: "Meta rechazó el evento." },
    ]);
    assert.deepEqual(merged, { status: "failed", sent: 198, failed: 2, skipped: 0, reason: "Meta rechazó el evento." });
    assert.equal(notice.describeMetaSaleOutcome(merged).text, "2 ventas de 200 no llegaron a Meta. Motivo: Meta rechazó el evento.");
    assert.equal(notice.mergeMetaSaleOutcomes([{ status: "inactive", sent: 0, failed: 0, skipped: 0, reason: "x" }]).status, "inactive");
});
