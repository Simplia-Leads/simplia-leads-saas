/**
 * Un lead importado de Excel que después escribe de verdad por un canal se une con su conversación real
 * (`_shared/lead-import-merge.ts`, enganchado en `chatwoot-label-webhook`; docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
 *
 * El fallo que protege: la importación crea el lead SINTÉTICO (ids negativos) y, cuando la persona escribía, Chatwoot
 * abría su conversación real sin saber de la importación: el lead aparecía dos veces (la sintética en «Leads por
 * atender» del asesor, la real en el Listado). Lo que se comprueba, sobre puertos falsos, sin base ni Chatwoot:
 *   1. Cruza primero por teléfono (aunque venga escrito distinto) y después por correo; sin identidad o sin
 *      coincidencia no toca nada.
 *   2. La conversación real recibe al asesor, `gestion_humana` y lo que trajo el Excel; solo entonces se retira la
 *      sintética (nunca antes: si el traspaso falla, no se pierde nada).
 *   3. Una conversación real que ya tiene dueño o cita no se toca, y la sintética se retira igual.
 *   4. Una sintética que ya está en el Historial no se toca.
 *   5. Un asesor que ya no está activo no recibe el lead: se reparte con la escalera de siempre.
 *   6. Un fallo técnico lanza (el siguiente evento reintenta) y deja la sintética; el enganche del webhook no lanza.
 *   7. El webhook llama a la unión después de guardar la conversación real y solo con eventos que pueden traer el dato.
 * Datos sintéticos: ningún correo, teléfono ni id real.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const merge = jiti("../../supabase/functions/_shared/lead-import-merge.ts");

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

const synthetic = (overrides = {}) => ({
    conversationId: -1001,
    contactId: -2001,
    phone: "+593990000001",
    email: "ana@example.test",
    ownerUserId: ADVISOR,
    historyOpen: false,
    summary: "Pidió cotización en una feria.",
    lastInteraction: "2026-12-01",
    cedula: "0000000001",
    ...overrides,
});

const listado = { labels: ["interesado"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null };

const makePorts = ({ candidates = [synthetic()], snapshot = listado, active = true, failOn = null, realProduct = null } = {}) => {
    const log = { found: [], moved: [], retired: [], order: [] };
    const ports = {
        findSynthetic: async (phoneTails, emails) => {
            log.found.push({ phoneTails, emails });
            return candidates;
        },
        inspectReal: async () => snapshot,
        realProduct: () => realProduct,
        isActiveMember: async () => active,
        moveReal: async (plan, owner, productHint) => {
            if (failOn === "move") throw new Error("Chatwoot 502");
            log.order.push("move");
            log.moved.push({ plan, owner, productHint });
        },
        retireSynthetic: async (id) => {
            if (failOn === "retire") throw new Error("PostgREST 504");
            log.order.push("retire");
            log.retired.push(id);
            return true;
        },
        callingCode: async () => "593",
    };
    return { ports, log };
};

await test("sin teléfono ni correo no busca nada", async () => {
    const { ports, log } = makePorts();
    const outcome = await merge.mergeImportedLead(ports, { phones: [], emails: [] });
    assert.deepEqual(outcome, { action: "none", reason: "no_identity" });
    assert.equal(log.found.length, 0);
});

await test("un número demasiado corto no acota nada", async () => {
    const { ports, log } = makePorts();
    const outcome = await merge.mergeImportedLead(ports, { phones: ["12345"], emails: [] });
    assert.equal(outcome.action, "none");
    assert.equal(log.found.length, 0);
});

await test("sin coincidencia no toca la conversación ni retira nada", async () => {
    const { ports, log } = makePorts({ candidates: [] });
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.deepEqual(outcome, { action: "none", reason: "no_match" });
    assert.equal(log.moved.length + log.retired.length, 0);
});

await test("el cruce por teléfono ignora cómo se escribió y confirma el número completo", async () => {
    const { ports, log } = makePorts();
    const local = await merge.mergeImportedLead(ports, { phones: ["099 000 0001"], emails: [] });
    assert.equal(local.action, "merged");
    assert.equal(local.by, "phone");
    assert.deepEqual(log.found[0].phoneTails, ["90000001"]);

    // Los mismos 8 dígitos finales de OTRO número (otro país) no son la misma persona.
    const other = makePorts();
    const outcome = await merge.mergeImportedLead(other.ports, { phones: ["+5410990000001"], emails: [] });
    assert.deepEqual(outcome, { action: "none", reason: "no_match" });
    assert.equal(other.log.moved.length, 0);
});

await test("sin teléfono coincidente cruza por correo, sin importar mayúsculas", async () => {
    const { ports } = makePorts({ candidates: [synthetic({ phone: null })] });
    const outcome = await merge.mergeImportedLead(ports, { phones: [], emails: ["Ana@Example.test".toLowerCase()] });
    assert.equal(outcome.action, "merged");
    assert.equal(outcome.by, "email");
});

await test("el teléfono gana al correo cuando hay dos importaciones", async () => {
    const byPhone = synthetic({ conversationId: -1, phone: "+593990000001", email: null });
    const byEmail = synthetic({ conversationId: -2, phone: null, email: "ana@example.test" });
    const { ports } = makePorts({ candidates: [byEmail, byPhone] });
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: ["ana@example.test"] });
    assert.equal(outcome.syntheticConversationId, -1);
    assert.equal(outcome.by, "phone");
});

await test("la conversación real recibe al asesor, la etiqueta y lo del Excel; la sintética se retira DESPUÉS", async () => {
    const { ports, log } = makePorts();
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.deepEqual(outcome, { action: "merged", syntheticConversationId: -1001, by: "phone", result: "moved", retired: true });
    assert.deepEqual(log.order, ["move", "retire"]);
    const { plan, owner } = log.moved[0];
    assert.equal(owner, ADVISOR);
    assert.equal(plan.label, "gestion_humana");
    assert.deepEqual(plan.assignment, { kind: "assign", userId: ADVISOR, assignedBy: "admin" });
    assert.deepEqual(plan.attributes, {
        origen_importacion: "lead_import",
        resumen_historial: "Pidió cotización en una feria.",
        ultima_interaccion: "2026-12-01",
        cedula: "0000000001",
    });
    assert.deepEqual(log.retired, [-1001]);
});

await test("el producto de una carga «por producto» pasa a la conversación real si no tiene uno (Codex, PR #187)", async () => {
    const { ports, log } = makePorts({ candidates: [synthetic({ product: "Seguro Vehicular" })] });
    await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.equal(log.moved[0].plan.attributes.producto, "Seguro Vehicular");
    assert.deepEqual(log.order, ["move", "retire"], "se escribe antes de retirar la sintética, que se lleva su asignación");
});

await test("si la conversación real ya tiene producto, el de la importación no lo pisa", async () => {
    const { ports, log } = makePorts({ candidates: [synthetic({ product: "Seguro Vehicular" })], realProduct: "Plan de Salud" });
    await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.equal("producto" in log.moved[0].plan.attributes, false);
    assert.deepEqual(merge.carriedAttributes({ summary: null, lastInteraction: null, cedula: null, product: "Hogar" }), { origen_importacion: "lead_import", producto: "Hogar" });
    assert.deepEqual(merge.carriedAttributes({ summary: null, lastInteraction: null, cedula: null, product: "Hogar" }, "Hogar"), { origen_importacion: "lead_import" });
});

await test("sin el asesor de la importación, el reparto automático recibe el producto importado (Codex, PR #187)", async () => {
    const { ports, log } = makePorts({ candidates: [synthetic({ product: "Seguro Vehicular" })], active: false });
    await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    const { plan, owner, productHint } = log.moved[0];
    assert.deepEqual(plan.assignment, { kind: "assign_auto" });
    assert.equal(owner, null);
    assert.equal(productHint, "Seguro Vehicular", "elige entre quienes tienen el producto, no entre los generalistas");
});

await test("el producto que va al reparto es el de la conversación real si ya tiene uno; sin ninguno, nulo", async () => {
    const withReal = makePorts({ candidates: [synthetic({ product: "Seguro Vehicular" })], realProduct: "Plan de Salud", active: false });
    await merge.mergeImportedLead(withReal.ports, { phones: ["+593990000001"], emails: [] });
    assert.equal(withReal.log.moved[0].productHint, "Plan de Salud");
    const none = makePorts({ candidates: [synthetic({ product: null })] });
    await merge.mergeImportedLead(none.ports, { phones: ["+593990000001"], emails: [] });
    assert.equal(none.log.moved[0].productHint, null);
});

await test("lo que el Excel no trajo no se escribe vacío", async () => {
    const { ports, log } = makePorts({ candidates: [synthetic({ summary: null, cedula: null })] });
    await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    // Sin resumen la marca de origen va igual: es lo que deja reconocer la importación después (Codex, PR #188).
    assert.deepEqual(log.moved[0].plan.attributes, { origen_importacion: "lead_import", ultima_interaccion: "2026-12-01" });
});

await test("una conversación real que ya tiene dueño no se le quita, y la sintética se retira igual", async () => {
    const owned = { labels: ["gestion_humana"], enHistorial: false, ownerUserId: OTHER, historyOpen: false, historyExitLabel: null };
    const { ports, log } = makePorts({ snapshot: owned });
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.equal(outcome.result, "real_owned");
    assert.equal(log.moved.length, 0);
    assert.deepEqual(log.retired, [-1001]);
});

await test("una conversación real con cita agendada no se mueve", async () => {
    const booked = { labels: ["cita_agendada"], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null };
    const { ports, log } = makePorts({ snapshot: booked });
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.equal(outcome.result, "real_owned");
    assert.equal(log.moved.length, 0);
});

await test("una sintética que ya está en el Historial no se toca", async () => {
    const { ports, log } = makePorts({ candidates: [synthetic({ historyOpen: true })] });
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.deepEqual(outcome, { action: "kept", reason: "history", syntheticConversationId: -1001 });
    assert.equal(log.moved.length + log.retired.length, 0);
});

await test("un asesor que ya no está activo no recibe el lead: se reparte con la escalera de siempre", async () => {
    const { ports, log } = makePorts({ active: false });
    await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.deepEqual(log.moved[0].plan.assignment, { kind: "assign_auto" });
    assert.equal(log.moved[0].owner, null);
});

await test("una sintética sin asesor también se reparte", async () => {
    const { ports, log } = makePorts({ candidates: [synthetic({ ownerUserId: null })] });
    await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.deepEqual(log.moved[0].plan.assignment, { kind: "assign_auto" });
});

await test("si Chatwoot no devuelve la conversación real no se retira nada: el siguiente evento reintenta", async () => {
    const { ports, log } = makePorts({ snapshot: null });
    const outcome = await merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] });
    assert.deepEqual(outcome, { action: "none", reason: "real_unavailable" });
    assert.equal(log.moved.length + log.retired.length, 0);
});

await test("si el traspaso falla lanza y conserva la sintética (no se pierde el lead)", async () => {
    const { ports, log } = makePorts({ failOn: "move" });
    await assert.rejects(() => merge.mergeImportedLead(ports, { phones: ["+593990000001"], emails: [] }), /Chatwoot 502/);
    assert.equal(log.retired.length, 0);
});

await test("el enganche del webhook nunca lanza", async () => {
    const calls = [];
    const supabase = {
        rpc: async (name) => {
            calls.push(name);
            return { data: null, error: { message: "boom" } };
        },
    };
    const outcome = await merge.mergeImportedLeadOnRealConversation({
        supabase,
        organizationId: "aaaaaaaa-0000-4000-8000-000000000001",
        conversationId: 501,
        getAccess: async () => null,
        identity: { phones: ["+593990000001"], emails: [] },
    });
    assert.equal(outcome, null);
    assert.deepEqual(calls, ["lead_import_merge_candidates"]);

    // Una conversación sintética (id no positivo) nunca se une consigo misma.
    const skipped = await merge.mergeImportedLeadOnRealConversation({
        supabase,
        organizationId: "aaaaaaaa-0000-4000-8000-000000000001",
        conversationId: -5,
        getAccess: async () => null,
        identity: { phones: ["+593990000001"], emails: [] },
    });
    assert.equal(skipped, null);
    assert.equal(calls.length, 1);
});

await test("la identidad real sale del contacto y de lo que el asistente capturó, sin repetir", () => {
    const identity = merge.realLeadIdentity(
        { phone_number: "+593990000001", email: "Ana@Example.test" },
        { celular: "+593990000001", correo: "otro@example.test" },
    );
    assert.deepEqual(identity.phones, ["+593990000001"]);
    assert.deepEqual(identity.emails, ["ana@example.test", "otro@example.test"]);
    assert.deepEqual(merge.realLeadIdentity(null, undefined), { phones: [], emails: [] });
});

await test("el webhook une después de guardar la conversación real y solo con eventos que pueden traer el dato", () => {
    const source = fs.readFileSync(path.join(here, "..", "..", "supabase", "functions", "chatwoot-label-webhook", "index.ts"), "utf8");
    const upsertAt = source.indexOf('await dualUpsertCw(supabase, "conversations_current", conversationUpsertRow');
    const mergeAt = source.indexOf("mergeImportedLeadOnRealConversation({");
    assert.ok(upsertAt > 0, "no se encontró el guardado de la conversación");
    assert.ok(mergeAt > upsertAt, "la unión debe ir DESPUÉS de guardar la conversación real: la sintética solo se retira si la real ya está en la base");
    const window = source.slice(mergeAt - 700, mergeAt);
    for (const guard of ["isIncomingMessage", "conversation_created", "contact_updated", "conversationId > 0"]) {
        assert.ok(window.includes(guard), `la unión debe estar guardada por ${guard}`);
    }
    assert.ok(source.includes('from "../_shared/lead-import-merge.ts"'));
});

if (process.exitCode) process.exit(process.exitCode);
