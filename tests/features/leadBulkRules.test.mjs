/**
 * Bandejas y aprobaciones, fase 7 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): las reglas de «Importar leads» y
 * de «Venta manual» con responsable obligatorio. Lo que protege esta prueba:
 *   1. Las reglas puras tienen UNA copia en el navegador y otra en Deno, byte a byte iguales.
 *   2. Los orígenes de venta de la regla son los mismos que ofrece Meta CAPI (no se desfasan).
 *   3. El responsable se resuelve por nombre, correo o «grupo · nombre · correo»; el repetido es ambiguo y el
 *      desconocido no se inventa.
 *   4. Una fila de importación exige nombre, canal, asesor, última interacción y teléfono O correo; un teléfono
 *      ilegible descarta la fila.
 *   5. El cruce con un lead que ya existe es PRIMERO por teléfono y después por correo.
 *   6. Las tandas: el asesor manda lo más grande que acepta el servidor y el administrador, tandas pequeñas.
 *   7. Quién va a aprobación en pantalla es la misma regla que aplica el servidor.
 * Datos sintéticos: ningún correo, teléfono ni id real.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const web = jiti("../../src/domain/lead/leadBulkRules.ts");
const deno = jiti("../../supabase/functions/_shared/lead-bulk-rules.ts");
const submit = jiti("../../src/domain/lead/leadBulkSubmit.ts");
const { META_CAPI_SALE_ORIGIN_OPTIONS } = jiti("../../src/domain/meta/metaCapiConfig.ts");
const { normalizePhoneE164 } = jiti("../../src/domain/phone/phoneNormalization.ts");
const { canRegisterLeadWork, showsLockedLeadWork } = jiti("../../src/domain/auth/permissions.ts");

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

const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n");

const ADVISOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const members = [
    { userId: ADVISOR, displayName: "Asesor Uno", email: "uno@example.test", groupName: "Operador 1" },
    { userId: OTHER, displayName: "Asesor Dos", email: "dos@example.test", groupName: "Operador 2" },
];
const team = { activeMemberIds: new Set([ADVISOR, OTHER]) };
const toE164 = (raw) => {
    const phone = normalizePhoneE164(raw, "593");
    return phone.ok ? phone.e164 : null;
};
const importContext = { ...team, normalizePhone: toE164 };

await test("las dos copias de las reglas (navegador y Deno) son idénticas", () => {
    assert.equal(read("src/domain/lead/leadBulkRules.ts"), read("supabase/functions/_shared/lead-bulk-rules.ts"));
});

await test("los orígenes de venta de la regla son los de Meta CAPI", () => {
    assert.deepEqual([...web.SALE_ORIGINS].sort(), META_CAPI_SALE_ORIGIN_OPTIONS.map((option) => option.value).sort());
});

await test("el canal se reconoce por nombre o por clave, sin mayúsculas ni tildes", () => {
    assert.equal(web.parseImportChannel("WhatsApp"), "whatsapp");
    assert.equal(web.parseImportChannel("  SITIO WEB "), "website");
    assert.equal(web.parseImportChannel("instagram"), "instagram");
    assert.equal(web.parseImportChannel("Telegrám"), "telegram");
    assert.equal(web.parseImportChannel("correo"), null);
    assert.equal(web.parseImportChannel(""), null);
    for (const channel of web.IMPORT_CHANNELS) assert.equal(web.parseImportChannel(web.importChannelLabel(channel.value)), channel.value);
});

await test("el responsable se resuelve por nombre, correo, «grupo · nombre · correo» o user_id", () => {
    for (const written of ["Asesor Uno", "UNO@EXAMPLE.TEST", "operador 1 · asesor uno · uno@example.test", ADVISOR, "  asesor   uno "]) {
        assert.deepEqual(web.resolveResponsible(written, members), { ok: true, userId: ADVISOR }, written);
    }
    assert.deepEqual(web.resolveResponsible("", members), { ok: false, reason: "empty" });
    assert.deepEqual(web.resolveResponsible("Nadie Conocido", members), { ok: false, reason: "unknown" });
});

await test("un nombre que comparten dos personas es ambiguo; el correo lo desambigua", () => {
    const twins = [...members, { userId: "33333333-3333-4333-8333-333333333333", displayName: "Asesor Uno", email: "otro@example.test" }];
    assert.deepEqual(web.resolveResponsible("Asesor Uno", twins), { ok: false, reason: "ambiguous" });
    assert.deepEqual(web.resolveResponsible("otro@example.test", twins), { ok: true, userId: "33333333-3333-4333-8333-333333333333" });
});

const sale = {
    fullName: "Juan Pérez",
    amount: 15000,
    saleDate: "2026-11-20",
    saleOrigin: "chat",
    responsibleUserId: ADVISOR,
};

await test("una venta manual válida no da errores", () => {
    assert.deepEqual(web.validateManualSaleInput(sale, team), []);
});

await test("una venta manual exige responsable ACTIVO del equipo", () => {
    assert.deepEqual(web.validateManualSaleInput({ ...sale, responsibleUserId: "" }, team), [web.RESPONSIBLE_PROBLEM.empty]);
    assert.deepEqual(
        web.validateManualSaleInput({ ...sale, responsibleUserId: "44444444-4444-4444-8444-444444444444" }, team),
        [web.RESPONSIBLE_PROBLEM.unknown],
    );
});

await test("una venta manual exige nombre, monto, fecha y origen válidos", () => {
    assert.equal(web.validateManualSaleInput({ ...sale, fullName: "Jo" }, team).length, 1);
    assert.equal(web.validateManualSaleInput({ ...sale, amount: 0 }, team).length, 1);
    assert.equal(web.validateManualSaleInput({ ...sale, amount: "abc" }, team).length, 1);
    assert.equal(web.validateManualSaleInput({ ...sale, saleDate: "20/11/2026" }, team).length, 1);
    assert.equal(web.validateManualSaleInput({ ...sale, saleDate: "2026-02-31" }, team).length, 1);
    assert.equal(web.validateManualSaleInput({ ...sale, saleOrigin: "" }, team).length, 1);
    assert.match(web.validateManualSaleInput({ ...sale, saleOrigin: "telepatia" }, team)[0], /no es un origen de venta válido/);
});

await test("la identidad de una venta es determinista: cédula, si no teléfono, si no nombre y fecha", () => {
    const byCedula = web.manualSaleIdentity({ ...sale, cedula: "0900000001", phone: "" });
    assert.match(byCedula.identityKey, /^dashboard_manual:/);
    assert.equal(web.manualSaleIdentity({ ...sale, cedula: "0900000001", phone: "999" }).conversationId, byCedula.conversationId);
    assert.ok(byCedula.conversationId < 0 && byCedula.contactId < 0, "los ids de una venta manual son negativos");
    const otherDay = web.manualSaleIdentity({ ...sale, saleDate: "2026-11-21" });
    const sameDay = web.manualSaleIdentity({ ...sale });
    assert.notEqual(otherDay.conversationId, sameDay.conversationId);
});

const importRow = {
    fullName: "Ana Ruiz",
    channel: "whatsapp",
    phone: "0991112233",
    responsibleUserId: ADVISOR,
    lastInteraction: "2026-12-10",
};

await test("un lead a importar válido sale normalizado, con el teléfono en E.164", () => {
    const result = web.validateImportLeadInput({ ...importRow, email: "ANA@Example.test", summary: "Pidió cotización" }, importContext);
    assert.equal(result.ok, true);
    assert.equal(result.lead.phoneE164, "+593991112233");
    assert.equal(result.lead.email, "ana@example.test");
    assert.equal(result.lead.channelLabel, "WhatsApp");
});

await test("importar exige teléfono o correo: con uno basta, sin ninguno se descarta", () => {
    assert.equal(web.validateImportLeadInput({ ...importRow, phone: "", email: "ana@example.test" }, importContext).ok, true);
    const none = web.validateImportLeadInput({ ...importRow, phone: "", email: "" }, importContext);
    assert.equal(none.ok, false);
    assert.match(none.errors.join(" "), /Falta el teléfono o el correo/);
});

await test("un teléfono ilegible o un correo inválido descartan la fila en vez de cruzarla mal", () => {
    const badPhone = web.validateImportLeadInput({ ...importRow, phone: "12" }, importContext);
    assert.equal(badPhone.ok, false);
    assert.match(badPhone.errors.join(" "), /teléfono no se pudo leer/);
    const badEmail = web.validateImportLeadInput({ ...importRow, email: "no-es-correo" }, importContext);
    assert.equal(badEmail.ok, false);
    assert.match(badEmail.errors.join(" "), /correo no es válido/);
});

await test("importar exige nombre, canal, asesor del equipo y última interacción", () => {
    const empty = web.validateImportLeadInput({ phone: "0991112233" }, importContext);
    assert.equal(empty.ok, false);
    assert.equal(empty.errors.length, 4);
    const unknownAdvisor = web.validateImportLeadInput({ ...importRow, responsibleUserId: "44444444-4444-4444-8444-444444444444" }, importContext);
    assert.deepEqual(unknownAdvisor.errors, [web.RESPONSIBLE_PROBLEM.unknown]);
    const longSummary = web.validateImportLeadInput({ ...importRow, summary: "x".repeat(web.IMPORT_SUMMARY_MAX + 1) }, importContext);
    assert.equal(longSummary.ok, false);
});

await test("la identidad de un lead importado es el teléfono y, sin teléfono, el correo", () => {
    const byPhone = web.importLeadIdentity({ phoneE164: "+593991112233", email: "ana@example.test" });
    assert.equal(byPhone.identityKey, "lead_import:phone:+593991112233");
    const byEmail = web.importLeadIdentity({ phoneE164: null, email: "ana@example.test" });
    assert.equal(byEmail.identityKey, "lead_import:email:ana@example.test");
    assert.ok(byEmail.conversationId < 0);
    assert.equal(web.importLeadIdentity({ phoneE164: null, email: "ana@example.test" }).conversationId, byEmail.conversationId);
});

const candidate = (conversationId, phone, email) => ({ conversationId, contactId: conversationId, phone, email });

await test("el cruce es primero por teléfono y solo después por correo", () => {
    const lead = { phoneE164: "+593991112233", email: "ana@example.test" };
    const candidates = [
        candidate(10, "+593990000000", "ana@example.test"),
        candidate(20, "0991112233", "otra@example.test"),
    ];
    const match = web.matchExistingLead(lead, candidates, toE164);
    assert.equal(match.by, "phone");
    assert.equal(match.candidate.conversationId, 20, "el teléfono gana aunque el correo apunte a otro lead");
    const byEmail = web.matchExistingLead(lead, [candidate(10, "+593990000000", "ANA@example.test")], toE164);
    assert.equal(byEmail.by, "email");
    assert.equal(byEmail.candidate.conversationId, 10);
    assert.equal(web.matchExistingLead(lead, [candidate(30, "+593981111111", "x@example.test")], toE164), null);
});

await test("con varios del mismo teléfono gana el más reciente, sin depender del orden", () => {
    const lead = { phoneE164: "+593991112233", email: null };
    const list = [candidate(-5, "0991112233", null), candidate(7, "+593991112233", null), candidate(-9, "0991112233", null)];
    assert.equal(web.matchExistingLead(lead, list, toE164).candidate.conversationId, 7);
    assert.equal(web.matchExistingLead(lead, [...list].reverse(), toE164).candidate.conversationId, 7);
});

await test("un lead sin teléfono ni correo en la base no cruza con nadie", () => {
    const lead = { phoneE164: "+593991112233", email: "ana@example.test" };
    assert.equal(web.matchExistingLead(lead, [candidate(1, "", ""), candidate(2, null, null)], toE164), null);
});

await test("el resumen de una carga se lee en una frase", () => {
    const summary = web.summarizeBulkOutcomes([
        { index: 0, status: "created" },
        { index: 1, status: "created" },
        { index: 2, status: "moved" },
        { index: 3, status: "skipped" },
        { index: 4, status: "invalid" },
    ]);
    assert.deepEqual(summary, { created: 2, updated: 0, moved: 1, skipped: 1, invalid: 1, error: 0 });
    assert.equal(
        web.describeBulkSummary(summary, { one: "lead", many: "leads" }),
        "5 leads: 2 nuevas, 1 pasó a Leads por atender, 1 sin cambios, 1 descartada.",
    );
    assert.equal(web.describeBulkSummary(web.summarizeBulkOutcomes([]), { one: "lead", many: "leads" }), "0 leads: nada que guardar.");
});

await test("el administrador guarda en tandas pequeñas, por debajo de lo que acepta el servidor", () => {
    assert.ok(submit.DIRECT_BULK_CHUNK_SIZE < web.LEAD_BULK_MAX_ROWS_PER_REQUEST);
    const rows = Array.from({ length: 230 }, (_, index) => index);
    const chunks = submit.chunkBulkRows(rows, 100);
    assert.deepEqual(chunks.map((chunk) => chunk.length), [100, 100, 30]);
    assert.deepEqual(chunks.flat(), rows, "las tandas conservan el orden y no pierden filas");
    assert.deepEqual(submit.chunkBulkRows([], 25), []);
    assert.equal(submit.chunkBulkRows([1, 2, 3], 0).length, 3, "un tamaño inválido no se queda en un bucle");
});

await test("ya no hay camino de aprobación en pantalla para importar ni para la venta manual (2026-12-27)", () => {
    assert.equal("bulkGoesToApproval" in submit, false);
    assert.equal("bulkChunkSize" in submit, false);
    for (const file of [
        "src/features/import/components/LeadImportDialog.tsx",
        "src/features/import/components/LeadImportBulkPanel.tsx",
        "src/features/import/hooks/useLeadImportBulkUpload.ts",
        "src/features/manual-sale/components/ManualSaleDialog.tsx",
        "src/features/manual-sale/components/ManualSaleBulkPanel.tsx",
        "src/features/manual-sale/hooks/useManualSaleBulkUpload.ts",
    ]) {
        const source = fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
        assert.doesNotMatch(source, /goesToApproval|Enviar a aprobación|enviad[oa]s? a aprobación/, file);
    }
});

await test("importar y la venta manual son solo de los administradores; el asesor los ve con candado (2026-12-26)", () => {
    for (const role of ["company_owner", "company_admin", "project_admin"]) assert.equal(canRegisterLeadWork(role), true, role);
    for (const role of ["operator", "marketing", "viewer", null]) assert.equal(canRegisterLeadWork(role), false, String(role));
    assert.equal(canRegisterLeadWork("platform_admin", true), true);
    assert.equal(canRegisterLeadWork("platform_admin", false), false);
    // El asesor sabe que existen: los ve desactivados, con el texto de a quién pedírselo. Marketing y el lector no.
    assert.equal(showsLockedLeadWork("operator"), true);
    for (const role of ["company_owner", "company_admin", "project_admin", "marketing", "viewer", null]) {
        assert.equal(showsLockedLeadWork(role), false, String(role));
    }
    assert.equal(showsLockedLeadWork("operator", true), false, "Simplia en view-as tiene los botones de verdad");
});
