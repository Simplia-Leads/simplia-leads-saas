// Un lead importado muestra lo que se cargó (pedido del dueño, 2026-12-29): «Test importación» se veía vacío.
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { formatImportedDate, importedDay, importedLeadCopyText, importedLeadDetails, importedLeadFields } = jiti("../../src/domain/lead/importedLead.ts");

// Mediodía UTC: el mismo día en cualquier huso de UTC-11 a UTC+11, así la prueba no depende de la máquina.
const IMPORTED_AT_SECONDS = Date.UTC(2026, 11, 29, 12) / 1000;

// Lo que escribe _shared/lead-bulk-executor.ts (createSyntheticLead) en cw.conversations_current_v2.
const contactAttrs = {
    nombre_completo: "Test importación",
    celular: "+593987654321",
    correo: "test@ejemplo.com",
    cedula: "0912345678",
    canal: "WhatsApp",
    source_system: "lead_import",
    external_lead_id: "import:abc",
};
const synthetic = {
    id: -12345,
    // Como lo entrega ConversationMapper (parseDateToUnix): segundos Unix, no texto.
    created_at: IMPORTED_AT_SECONDS,
    source: "supabase",
    contact_custom_attributes: contactAttrs,
    conversation_custom_attributes: {
        ...contactAttrs,
        responsable: "Operador 1",
        resumen_historial: "Pidió la cotización del seguro vehicular.\nQuedó de confirmar el lunes.",
        ultima_interaccion: "2026-12-10",
    },
    meta: { sender: { additional_attributes: { imported: true, source_system: "lead_import" } } },
};

test("el lead que creó la importación muestra todo lo que se cargó y que todavía no escribe", () => {
    const details = importedLeadDetails(synthetic);
    assert.equal(details.notYetContacted, true);
    assert.equal(details.name, "Test importación");
    assert.equal(details.phone, "+593987654321");
    assert.equal(details.email, "test@ejemplo.com");
    assert.equal(details.idNumber, "0912345678");
    assert.equal(details.channel, "WhatsApp");
    assert.equal(details.advisor, "Operador 1");
    assert.equal(details.lastInteraction, "2026-12-10");
    assert.equal(details.importedAt, "2026-12-29");
    assert.equal(details.summary, "Pidió la cotización del seguro vehicular.\nQuedó de confirmar el lunes.");
    assert.deepEqual(importedLeadFields(details).map((field) => field.label), [
        "Nombre", "Celular", "Correo", "Cédula / RUC", "Canal", "Asesor", "Última interacción",
    ]);
    assert.equal(importedLeadFields(details).at(-1).value, "10/12/2026");
});

test("la marca de importación vale aunque solo esté en additional_attributes", () => {
    const onlyMeta = { id: -1, meta: { sender: { additional_attributes: { imported: true } } }, conversation_custom_attributes: { nombre_completo: "Ana" } };
    assert.equal(importedLeadDetails(onlyMeta)?.notYetContacted, true);
    assert.equal(importedLeadDetails({ id: -2, additional_attributes: { imported: true } })?.notYetContacted, true);
});

test("la conversación real que ya escribió conserva el resumen que trajo la importación", () => {
    const merged = {
        id: 4512,
        source: "supabase",
        conversation_custom_attributes: { resumen_historial: "Venía de una feria.", ultima_interaccion: "2026-11-30", cedula: "0911111111" },
    };
    const details = importedLeadDetails(merged);
    assert.equal(details.notYetContacted, false);
    assert.equal(details.importedAt, null);
    assert.equal(details.summary, "Venía de una feria.");
    assert.equal(details.idNumber, "0911111111");
});

test("una conversación real unida SIN resumen se reconoce por la marca que deja la unión (Codex, PR #188)", () => {
    const merged = {
        id: 4513,
        source: "supabase",
        conversation_custom_attributes: { origen_importacion: "lead_import", ultima_interaccion: "2026-11-30", cedula: "0922222222" },
    };
    const details = importedLeadDetails(merged);
    assert.equal(details?.notYetContacted, false, "ya escribió: el panel va junto a la ficha");
    assert.equal(details.summary, "");
    assert.equal(details.idNumber, "0922222222");
    // Otra marca de origen no cuenta.
    assert.equal(importedLeadDetails({ id: 4514, conversation_custom_attributes: { origen_importacion: "otro" } }), null);
});

test("un lead normal, o una venta manual (id negativo sin marca), no es una importación", () => {
    assert.equal(importedLeadDetails({ id: 77, conversation_custom_attributes: { nombre_completo: "Juan", celular: "+593..." } }), null);
    assert.equal(importedLeadDetails({ id: -9, conversation_custom_attributes: { source_system: "manual_sale", monto_operacion: "100" } }), null);
    assert.equal(importedLeadDetails(null), null);
});

test("la fecha de ingreso sale como AAAA-MM-DD venga en segundos, milisegundos o texto", () => {
    assert.equal(importedDay(IMPORTED_AT_SECONDS), "2026-12-29");
    assert.equal(importedDay(IMPORTED_AT_SECONDS * 1000), "2026-12-29");
    assert.equal(importedDay(String(IMPORTED_AT_SECONDS)), "2026-12-29");
    assert.equal(importedDay("2026-12-29T12:00:00.000Z"), "2026-12-29");
    assert.equal(importedDay("ayer"), null);
    assert.equal(importedDay(0), null);
    assert.equal(importedDay(undefined), null);
});

test("«Copiar datos» copia cada dato en su línea y el resumen completo al final", () => {
    const copied = importedLeadCopyText(importedLeadDetails(synthetic));
    assert.match(copied, /^Nombre: Test importación\nCelular: \+593987654321\n/);
    assert.ok(copied.endsWith("Resumen del historial:\nPidió la cotización del seguro vehicular.\nQuedó de confirmar el lunes."));
});

test("la fecha de la última interacción se lee como en Ecuador", () => {
    assert.equal(formatImportedDate("2026-12-10"), "10/12/2026");
    assert.equal(formatImportedDate(" 10/12/2026 "), "10/12/2026");
});
