// La plantilla de «Importar leads» y su lector (pedido del dueño, 2026-12-29): sin columna de asesor (a quién van los
// leads se elige en la pantalla), con una hoja que explica cada dato «para que lo entienda cualquiera» y una fila de
// EJEMPLO que no se importa aunque la persona la deje.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";
import * as XLSX from "xlsx";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { buildLeadImportDataRows, buildLeadImportInstructionsRows, LEAD_IMPORT_SHEET_NOTE } = jiti("../../src/features/import/model/leadImportTemplate.ts");
const { readLeadImportFile } = jiti("../../src/features/import/model/leadImportParser.ts");
const { LEAD_IMPORT_EXAMPLE_PREFIX, LEAD_IMPORT_TEMPLATE_COLUMNS } = jiti("../../src/features/import/domain/leadImportTypes.ts");
const { IMPORT_CHANNELS, RESPONSIBLE_PROBLEM } = jiti("../../src/domain/lead/leadBulkRules.ts");

const members = [
    { userId: "11111111-1111-4111-8111-111111111111", displayName: "Lukas", email: "lukas@example.test", groupName: "Operador 1" },
];
const HEADERS = LEAD_IMPORT_TEMPLATE_COLUMNS.map((column) => column.header);
const row = (values) => HEADERS.map((header) => values[header] ?? "");

const fileFrom = (rows, fileName = "leads.xlsx") => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Leads");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    return new File([buffer], fileName);
};

test("la hoja «Leads» trae qué hacer, los títulos sin «Asesor» y una fila de EJEMPLO", () => {
    const [note, headers, example, ...rest] = buildLeadImportDataRows();
    assert.deepEqual(note, [LEAD_IMPORT_SHEET_NOTE]);
    assert.match(LEAD_IMPORT_SHEET_NOTE, /EJEMPLO no se importa/);
    assert.deepEqual(headers, ["Nombre", "Canal", "Teléfono", "Correo", "Cédula / RUC", "Última interacción", "Resumen del historial"]);
    assert.ok(!headers.includes("Asesor"), "el asesor no va en el archivo");
    assert.equal(example.length, headers.length, "la fila de ejemplo llena cada columna");
    assert.ok(String(example[0]).startsWith(LEAD_IMPORT_EXAMPLE_PREFIX));
    assert.equal(rest.length, 0);
});

test("«Cómo llenarla» explica cada columna, el teléfono con o sin 0, la fecha y que el asesor no se escribe", () => {
    const sheet = buildLeadImportInstructionsRows().map((cells) => cells.join(" | ")).join("\n");
    for (const column of LEAD_IMPORT_TEMPLATE_COLUMNS) {
        assert.ok(sheet.includes(column.header), `explica la columna ${column.header}`);
        assert.ok(column.hint && column.example && column.avoid, `${column.header} trae qué escribir, ejemplo y qué evitar`);
    }
    assert.match(sheet, /Aquí NO se escribe el asesor/);
    assert.match(sheet, /con o sin el 0 del inicio/);
    assert.match(sheet, /AAAA-MM-DD/);
    assert.match(sheet, /No sirve «ayer»/);
    for (const channel of IMPORT_CHANNELS) assert.ok(sheet.includes(channel.label), `lista el canal ${channel.label}`);
    // Habrá clientes fuera de Ecuador: la plantilla no da por hecho un código de país.
    assert.doesNotMatch(sheet, /\+593/);
});

test("el lector salta la fila de EJEMPLO, no pide asesor y numera las filas como las ve Excel", async () => {
    const parsed = await readLeadImportFile(fileFrom([
        ...buildLeadImportDataRows(),
        row({ Nombre: "Ana Ruiz", Canal: "WhatsApp", "Teléfono": "0987654321", "Última interacción": "2026-12-10", "Resumen del historial": "Pidió cotización." }),
        row({ Nombre: "Pedro Vera", Canal: "Sitio web", Correo: "pedro@example.test", "Última interacción": "2026-12-11" }),
    ]), members, "593");
    assert.equal(parsed.exampleRowsSkipped, 1);
    assert.deepEqual(parsed.ignoredColumns, []);
    assert.equal(parsed.totalRows, 2);
    assert.deepEqual(parsed.rows.map((item) => item.errors), [[], []], "sin asesor en la fila no hay error: lo pone el reparto");
    // Fila 1: la línea de qué hacer; 2: títulos; 3: ejemplo; 4: el primer lead.
    assert.deepEqual(parsed.rows.map((item) => item.rowNumber), [4, 5]);
    assert.equal(parsed.rows[0].values.asesor, "");
});

test("un archivo de la plantilla vieja (con «Asesor») se lee igual y avisa que esa columna ya no se usa", async () => {
    const oldHeaders = ["Nombre", "Canal", "Asesor", "Teléfono", "Correo", "Cédula / RUC", "Última interacción", "Resumen del historial"];
    const parsed = await readLeadImportFile(fileFrom([
        oldHeaders,
        ["Ana Ruiz", "WhatsApp", "Operador 9", "0987654321", "", "", "2026-12-10", ""],
    ]), members, "593");
    assert.deepEqual(parsed.ignoredColumns, ["Asesor"]);
    assert.equal(parsed.rows.length, 1);
    assert.deepEqual(parsed.rows[0].errors, [], "un asesor que no existe en la columna vieja no bloquea: manda el reparto");
    assert.equal(parsed.rows[0].values.asesor, "");
});

test("las demás reglas siguen: sin canal, o sin teléfono ni correo, la fila no se carga", async () => {
    const parsed = await readLeadImportFile(fileFrom([
        HEADERS,
        row({ Nombre: "Sin canal", "Teléfono": "0987654321", "Última interacción": "2026-12-10" }),
        row({ Nombre: "Sin contacto", Canal: "Instagram", "Última interacción": "2026-12-10" }),
    ]), members, "593");
    assert.equal(parsed.rows.length, 2);
    for (const item of parsed.rows) {
        assert.ok(item.errors.length > 0, `${item.values.nombre} tiene un error`);
        for (const message of Object.values(RESPONSIBLE_PROBLEM)) assert.ok(!item.errors.includes(message), "nunca un error de asesor");
    }
});
