import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";
import * as XLSX from "xlsx";

const here = path.dirname(fileURLToPath(import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(here, "..", "..", "src") } });
const { readManualSaleBulkFile, ManualSaleBulkFileError } = jiti("../../src/features/manual-sale/model/manualSaleBulkParser.ts");
const { MANUAL_SALE_TEMPLATE_COLUMNS, MANUAL_SALE_BULK_MAX_ROWS } = jiti("../../src/features/manual-sale/domain/manualSaleBulkTypes.ts");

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

// Equipo sintético (fase 7): la columna «Responsable» es obligatoria y se lee contra el equipo.
const members = [
    { userId: "11111111-1111-4111-8111-111111111111", displayName: "Asesor Uno", email: "uno@example.test", groupName: "Operador 1" },
];
const RESP = "uno@example.test";

const HEADER = MANUAL_SALE_TEMPLATE_COLUMNS.map((column) => column.header);

const buildXlsxFile = (rows, fileName = "test.xlsx") => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([HEADER, ...rows]);
    XLSX.utils.book_append_sheet(workbook, sheet, "Ventas");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    return new File([buffer], fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
};

await test("fila completa y válida se parsea sin errores", async () => {
    const file = buildXlsxFile([
        ["Juan Pérez", "15000", "2026-11-20", "chat", "", "", "", RESP],
    ]);
    const result = await readManualSaleBulkFile(file, members);
    assert.equal(result.totalRows, 1);
    assert.deepEqual(result.rows[0].errors, []);
    assert.equal(result.rows[0].values.nombre_completo, "Juan Pérez");
    assert.equal(result.rows[0].values.sale_origin, "chat");
});

await test("fila con monto en 0 queda marcada con error, sin bloquear el resto", async () => {
    const file = buildXlsxFile([
        ["Juan Pérez", "15000", "2026-11-20", "chat", "", "", "", RESP],
        ["Ana Ruiz", "0", "2026-11-21", "website", "", "", "", RESP],
    ]);
    const result = await readManualSaleBulkFile(file, members);
    assert.equal(result.totalRows, 2);
    assert.deepEqual(result.rows[0].errors, []);
    assert.ok(result.rows[1].errors.length > 0);
});

await test("archivo sin una columna obligatoria se rechaza antes de parsear filas", async () => {
    const workbook = XLSX.utils.book_new();
    const headerWithoutAmount = HEADER.filter((header) => header !== "Monto de la operación");
    const sheet = XLSX.utils.aoa_to_sheet([headerWithoutAmount, ["Juan Pérez", "2026-11-20", "chat"]]);
    XLSX.utils.book_append_sheet(workbook, sheet, "Ventas");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const file = new File([buffer], "sin_columna.xlsx");

    await assert.rejects(() => readManualSaleBulkFile(file, members), ManualSaleBulkFileError);
});

await test("archivo con más filas que el máximo se rechaza", async () => {
    const rows = Array.from({ length: MANUAL_SALE_BULK_MAX_ROWS + 1 }, (_, index) => [
        `Cliente ${index}`, "100", "2026-11-20", "chat", "", "", "", RESP,
    ]);
    const file = buildXlsxFile(rows, "demasiadas_filas.xlsx");
    await assert.rejects(() => readManualSaleBulkFile(file, members), ManualSaleBulkFileError);
});

await test("sin responsable la fila queda con error; con uno que no es del equipo también", async () => {
    const file = buildXlsxFile([
        ["Juan Pérez", "15000", "2026-11-20", "chat", "", "", "", ""],
        ["Ana Ruiz", "100", "2026-11-21", "website", "", "", "", "Persona Inventada"],
        ["Luis Mora", "100", "2026-11-21", "website", "", "", "", "Asesor Uno"],
    ]);
    const result = await readManualSaleBulkFile(file, members);
    assert.match(result.rows[0].errors.join(" "), /Falta el responsable/);
    assert.match(result.rows[1].errors.join(" "), /no existe en el equipo/);
    assert.deepEqual(result.rows[2].errors, []);
});

await test("un archivo sin la columna Responsable se rechaza: ya es obligatoria", async () => {
    const workbook = XLSX.utils.book_new();
    const header = HEADER.filter((name) => name !== "Responsable");
    const sheet = XLSX.utils.aoa_to_sheet([header, ["Juan Pérez", "15000", "2026-11-20", "chat", "", "", ""]]);
    XLSX.utils.book_append_sheet(workbook, sheet, "Ventas");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    await assert.rejects(() => readManualSaleBulkFile(new File([buffer], "sin_responsable.xlsx"), members), /Responsable/);
});

await test("la plantilla trae la hoja Equipo con las personas, y la columna Responsable es obligatoria", async () => {
    const { buildTeamSheetRows } = jiti("../../src/features/manual-sale/model/manualSaleBulkTemplate.ts");
    const rows = buildTeamSheetRows(members);
    assert.ok(rows.some((row) => row.includes("uno@example.test")));
    const responsable = MANUAL_SALE_TEMPLATE_COLUMNS.find((column) => column.key === "responsable");
    assert.equal(responsable.required, true);
});
