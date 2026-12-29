/**
 * Bandejas y aprobaciones, fase 7: la orquestación de «Venta manual» e «Importar leads» (`lead-bulk-executor.ts`)
 * sobre puertos falsos, sin base ni Chatwoot. Lo que protege esta prueba:
 *   1. Una venta manual válida se guarda, fija su origen y se abre en el Historial de su responsable; repetirla
 *      es «actualizada», no «nueva» (idempotente: así aprobar dos veces no duplica).
 *   2. Una fila inválida nunca toca nada; las demás de la carga siguen.
 *   3. Un lead importado nuevo se crea sintético; uno que ya existe se cruza (teléfono, luego correo) y se mueve a
 *      Leads por atender del asesor SIN duplicarlo ni quitárselo a otro.
 *   4. Qué se hace según dónde estaba el lead que ya existía (`decideImportMove`).
 *   5. Una fila repetida dentro del archivo se queda con la primera.
 *   6. Un fallo técnico de una fila se reporta como `error` y no frena el resto; solo ese caso es reintentable.
 * Datos sintéticos: ningún correo, teléfono ni id real.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const exec = jiti("../../supabase/functions/_shared/lead-bulk-executor.ts");
const rules = jiti("../../supabase/functions/_shared/lead-bulk-rules.ts");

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

const ADVISOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

/** Puertos falsos: guardan en memoria lo que el ejecutor pide y dejan fallar a pedido. */
const makePorts = ({ existing = [], snapshots = new Map(), failOn = () => false } = {}) => {
    const log = { sales: [], origins: [], history: [], created: [], moved: [], inspected: [] };
    const savedConversations = new Set(existing);
    const ports = {
        team: async () => new Map([[ADVISOR, "Asesor Uno"], [OTHER, "Asesor Dos"]]),
        existingConversationIds: async (ids) => new Set(ids.filter((id) => savedConversations.has(id))),
        saveManualSale: async (args) => {
            if (failOn("sale", args)) throw new Error("PostgREST 504");
            log.sales.push(args);
            savedConversations.add(args.conversationId);
            return { conversationId: args.conversationId, contactId: args.contactId };
        },
        setSaleOrigin: async (conversationId, origin) => { log.origins.push({ conversationId, origin }); },
        openSaleHistory: async (args) => { log.history.push(args); },
        findCandidates: async () => ports.candidates,
        inspectLead: async (candidate) => {
            log.inspected.push(candidate.conversationId);
            return snapshots.get(candidate.conversationId) ?? null;
        },
        createSyntheticLead: async (args) => {
            if (failOn("create", args)) throw new Error("PostgREST 504");
            log.created.push(args);
        },
        moveToAttend: async (args) => { log.moved.push(args); },
        candidates: [],
    };
    return { ports, log };
};

const saleRow = (overrides = {}) => ({
    fullName: "Juan Pérez",
    amount: 15000,
    saleDate: "2026-11-20",
    saleOrigin: "chat",
    responsibleUserId: ADVISOR,
    ...overrides,
});

await test("una venta válida se guarda, fija su origen y se abre en el Historial de su responsable", async () => {
    const { ports, log } = makePorts();
    const outcomes = await exec.executeManualSaleRows(ports, [saleRow()]);
    assert.equal(outcomes[0].status, "created");
    assert.equal(log.sales.length, 1);
    assert.equal(log.sales[0].responsibleName, "Asesor Uno");
    assert.deepEqual(log.origins, [{ conversationId: log.sales[0].conversationId, origin: "chat" }]);
    assert.equal(log.history[0].row.responsibleUserId, ADVISOR);
});

await test("repetir la misma venta es «actualizada»: no duplica (aprobar dos veces es seguro)", async () => {
    const { ports, log } = makePorts();
    const first = await exec.executeManualSaleRows(ports, [saleRow()]);
    const second = await exec.executeManualSaleRows(ports, [saleRow()]);
    assert.equal(first[0].status, "created");
    assert.equal(second[0].status, "updated");
    assert.equal(log.sales[0].conversationId, log.sales[1].conversationId, "cae sobre la misma conversación");
});

await test("una venta sin responsable del equipo es inválida y no toca nada; las otras filas siguen", async () => {
    const { ports, log } = makePorts();
    const outcomes = await exec.executeManualSaleRows(ports, [
        saleRow({ responsibleUserId: "" }),
        saleRow({ responsibleUserId: "44444444-4444-4444-8444-444444444444" }),
        saleRow({ fullName: "Ana Ruiz" }),
    ]);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["invalid", "invalid", "created"]);
    assert.equal(log.sales.length, 1);
    assert.equal(log.history.length, 1);
});

await test("el fallo técnico de una venta es `error` (reintentable) y no frena las demás", async () => {
    const { ports } = makePorts({ failOn: (kind, args) => kind === "sale" && args.row.fullName === "Falla Técnica" });
    const outcomes = await exec.executeManualSaleRows(ports, [saleRow({ fullName: "Falla Técnica" }), saleRow({ fullName: "Ana Ruiz" })]);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["error", "created"]);
    assert.equal(exec.hasRetryableFailure(outcomes), true);
    assert.equal(exec.hasRetryableFailure(outcomes.filter((outcome) => outcome.status !== "error")), false);
});

await test("el monto de una venta llega como número; un texto no estricto no se acepta", () => {
    assert.equal(exec.coerceManualSaleRow({ amount: 1250.5 }).amount, 1250.5);
    assert.equal(exec.coerceManualSaleRow({ amount: "12abc" }).amount, undefined);
    assert.equal(exec.coerceManualSaleRow(null).fullName, "");
});

const importRow = (overrides = {}) => ({
    fullName: "Ana Ruiz",
    channel: "whatsapp",
    phone: "0991112233",
    responsibleUserId: ADVISOR,
    lastInteraction: "2026-12-10",
    ...overrides,
});
const OPTIONS = { defaultCallingCode: "593" };
const snapshot = (overrides = {}) => ({ labels: [], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null, ...overrides });

await test("un lead nuevo se crea sintético, con id negativo, asignado al asesor elegido", async () => {
    const { ports, log } = makePorts();
    const outcomes = await exec.executeImportRows(ports, [importRow()], OPTIONS);
    assert.equal(outcomes[0].status, "created");
    assert.ok(outcomes[0].conversationId < 0);
    assert.equal(log.created[0].lead.phoneE164, "+593991112233");
    assert.equal(log.created[0].responsibleName, "Asesor Uno");
    assert.equal(log.moved.length, 0);
});

await test("un lead que ya existe en el Listado no se duplica: pasa a Leads por atender del asesor", async () => {
    const { ports, log } = makePorts({ snapshots: new Map([[500, snapshot({ labels: ["interesado"] })]]) });
    ports.candidates = [{ conversationId: 500, contactId: 900, phone: "+593991112233", email: null, labels: ["interesado"] }];
    const outcomes = await exec.executeImportRows(ports, [importRow()], OPTIONS);
    assert.equal(outcomes[0].status, "moved");
    assert.equal(outcomes[0].conversationId, 500);
    assert.equal(log.created.length, 0, "no se crea un lead nuevo");
    assert.equal(log.moved[0].fromHistory, false);
    assert.equal(log.moved[0].lead.responsibleUserId, ADVISOR);
});

await test("se cruza primero por teléfono y, si no hay, por correo", async () => {
    const { ports, log } = makePorts({ snapshots: new Map([[600, snapshot()], [700, snapshot()]]) });
    ports.candidates = [
        { conversationId: 600, contactId: 1, phone: "+593991112233", email: "otro@example.test", labels: [] },
        { conversationId: 700, contactId: 2, phone: null, email: "ana@example.test", labels: [] },
    ];
    const byPhone = await exec.executeImportRows(ports, [importRow({ email: "ana@example.test" })], OPTIONS);
    assert.equal(byPhone[0].conversationId, 600, "el teléfono gana aunque el correo apunte a otro lead");
    const byEmail = await exec.executeImportRows(ports, [importRow({ phone: "", email: "ANA@example.test" })], OPTIONS);
    assert.equal(byEmail[0].conversationId, 700);
    assert.equal(log.created.length, 0);
});

await test("decideImportMove: qué se hace según dónde estaba el lead que ya existía", () => {
    const move = (snap, advisor = ADVISOR) => exec.decideImportMove(snap, advisor);
    // Listado y Cola pasan a Leads por atender.
    assert.deepEqual(move(snapshot({ labels: ["interesado"] })), { move: true, fromHistory: false });
    assert.deepEqual(move(snapshot({ labels: ["seguimiento_humano"] })), { move: true, fromHistory: false });
    // Leads por atender sin dueño se le da al asesor; con dueño no se le quita a nadie.
    assert.deepEqual(move(snapshot({ labels: ["gestion_humana"] })), { move: true, fromHistory: false });
    const owned = move(snapshot({ labels: ["gestion_humana"], ownerUserId: OTHER }));
    assert.equal(owned.move, false);
    assert.match(owned.reason, /otra persona/);
    const mine = move(snapshot({ labels: ["gestion_humana"], ownerUserId: ADVISOR }));
    assert.equal(mine.move, false);
    assert.match(mine.reason, /de ese asesor/);
    // Citas Agendadas no se toca.
    assert.equal(move(snapshot({ labels: ["cita_agendada"] })).move, false);
    // Historial: con cita, venta o venta perdida no se reabre; si lo sacaron sin resolver, vuelve.
    for (const exit of ["cita_agendada_humano", "venta_exitosa", "venta_perdida"]) {
        assert.equal(move(snapshot({ historyOpen: true, historyExitLabel: exit })).move, false, exit);
    }
    assert.deepEqual(move(snapshot({ historyOpen: true, historyExitLabel: "gestion_humana" })), { move: true, fromHistory: true });
});

await test("un lead de otra persona o con cita no se mueve y se informa como «sin cambios»", async () => {
    const { ports, log } = makePorts({ snapshots: new Map([
        [800, snapshot({ labels: ["gestion_humana"], ownerUserId: OTHER })],
        [801, snapshot({ labels: ["cita_agendada"] })],
    ]) });
    ports.candidates = [
        { conversationId: 800, contactId: 1, phone: "+593991112233", email: null, labels: ["gestion_humana"] },
        { conversationId: 801, contactId: 2, phone: "+593982223344", email: null, labels: ["cita_agendada"] },
    ];
    const outcomes = await exec.executeImportRows(ports, [importRow(), importRow({ fullName: "Luis Mora", phone: "0982223344" })], OPTIONS);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["skipped", "skipped"]);
    assert.equal(log.moved.length, 0);
    assert.equal(log.created.length, 0);
});

await test("si la conversación del lead que ya existía ya no está disponible, es un error reintentable (no se crea otro)", async () => {
    const { ports, log } = makePorts();
    ports.candidates = [{ conversationId: 900, contactId: 1, phone: "+593991112233", email: null, labels: [] }];
    const outcomes = await exec.executeImportRows(ports, [importRow()], OPTIONS);
    assert.equal(outcomes[0].status, "error");
    assert.equal(log.created.length, 0);
});

await test("una fila repetida dentro del archivo se queda con la primera", async () => {
    const { ports, log } = makePorts();
    const outcomes = await exec.executeImportRows(ports, [importRow(), importRow({ fullName: "Ana R." }), importRow({ phone: "", email: "ana@example.test" })], OPTIONS);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["created", "skipped", "created"]);
    assert.match(outcomes[1].reason, /Repetida/);
    assert.equal(log.created.length, 2);
});

await test("filas inválidas (sin teléfono ni correo, sin asesor, teléfono ilegible) se descartan y el resto sigue", async () => {
    const { ports, log } = makePorts();
    const outcomes = await exec.executeImportRows(ports, [
        importRow({ phone: "", email: "" }),
        importRow({ responsibleUserId: "" }),
        importRow({ phone: "12" }),
        importRow({ fullName: "Luis Mora", phone: "0982223344" }),
    ], OPTIONS);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["invalid", "invalid", "invalid", "created"]);
    assert.equal(log.created.length, 1);
});

await test("repetir la carga completa no duplica: el lead sintético cae sobre su misma conversación", async () => {
    const { ports, log } = makePorts();
    const first = await exec.executeImportRows(ports, [importRow()], OPTIONS);
    const second = await exec.executeImportRows(ports, [importRow()], OPTIONS);
    assert.equal(first[0].conversationId, second[0].conversationId);
    assert.equal(log.created[0].conversationId, log.created[1].conversationId);
});

await test("el fallo técnico al crear un lead es `error` y no frena el resto", async () => {
    const { ports } = makePorts({ failOn: (kind, args) => kind === "create" && args.lead.fullName === "Falla Técnica" });
    const outcomes = await exec.executeImportRows(ports, [importRow({ fullName: "Falla Técnica" }), importRow({ fullName: "Luis Mora", phone: "0982223344" })], OPTIONS);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["error", "created"]);
    assert.equal(exec.hasRetryableFailure(outcomes), true);
});

await test("el resultado guardado en la solicitud trae el resumen y solo las filas con problema", () => {
    const record = exec.buildBulkResultRecord([
        { index: 0, status: "created" },
        { index: 1, status: "skipped", reason: "Ya tiene una cita agendada: no se mueve." },
        { index: 2, status: "invalid", reason: "Falta el responsable o asesor." },
    ]);
    assert.deepEqual(record.summary, { created: 1, updated: 0, moved: 0, skipped: 1, invalid: 1, error: 0 });
    assert.deepEqual(record.problems.map((problem) => problem.row), [2, 3]);
});

await test("una carga demasiado grande se rechaza antes de tocar nada", () => {
    assert.equal(exec.assertBulkSize(new Array(rules.LEAD_BULK_MAX_ROWS_PER_REQUEST)), null);
    assert.match(exec.assertBulkSize(new Array(rules.LEAD_BULK_MAX_ROWS_PER_REQUEST + 1)), /máximo/i);
    assert.match(exec.assertBulkSize([]), /./);
});

await test("mapWithLimit conserva el orden y no pasa del límite de concurrencia", async () => {
    let running = 0;
    let peak = 0;
    const results = await exec.mapWithLimit([1, 2, 3, 4, 5, 6, 7, 8], 3, async (value) => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running -= 1;
        return value * 2;
    });
    assert.deepEqual(results, [2, 4, 6, 8, 10, 12, 14, 16]);
    assert.ok(peak <= 3);
});
