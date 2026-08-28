// Genera el Excel de casos de prueba del War Room a partir de testCatalog.mjs
// (fuente única — nunca mantener esta lista a mano en dos sitios).
//
// Uso: node scripts/qa/war-room/generate-excel.mjs [ruta-salida.xlsx]
import { writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { TEST_CATALOG, AREAS } from "./testCatalog.mjs";

const outPath = process.argv[2] || "docs/qa/CASOS_DE_PRUEBA_WAR_ROOM_2026-08-28.xlsx";

const headers = ["ID", "Área", "Título", "Rol", "Prioridad", "Pasos", "Resultado esperado", "Automatizado", "Notas"];

const rows = TEST_CATALOG.map((tc) => [
    tc.id,
    tc.area,
    tc.title,
    tc.role,
    tc.priority,
    tc.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
    tc.expected,
    tc.automated ? "Sí" : "No",
    tc.notes || "",
]);

const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
sheet["!cols"] = [
    { wch: 10 }, { wch: 20 }, { wch: 38 }, { wch: 24 }, { wch: 10 },
    { wch: 50 }, { wch: 50 }, { wch: 13 }, { wch: 40 },
];
sheet["!autofilter"] = { ref: `A1:I${rows.length + 1}` };

const summaryRows = [
    ["Resumen War Room QA — SimpliaLeads"],
    ["Generado", new Date().toISOString()],
    ["Total de casos", TEST_CATALOG.length],
    ["Automatizados (Playwright)", TEST_CATALOG.filter((t) => t.automated).length],
    ["Manuales", TEST_CATALOG.filter((t) => !t.automated).length],
    [],
    ["Por prioridad"],
    ["P0 (crítico)", TEST_CATALOG.filter((t) => t.priority === "P0").length],
    ["P1 (importante)", TEST_CATALOG.filter((t) => t.priority === "P1").length],
    ["P2 (deseable)", TEST_CATALOG.filter((t) => t.priority === "P2").length],
    [],
    ["Por área"],
    ...AREAS.map((area) => [area, TEST_CATALOG.filter((t) => t.area === area).length]),
];
const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
summarySheet["!cols"] = [{ wch: 32 }, { wch: 40 }];

const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, summarySheet, "Resumen");
XLSX.utils.book_append_sheet(workbook, sheet, "Casos de prueba");

// El build de xlsx-0.20.3 empaquetado desde el CDN de SheetJS no trae el
// helper de escritura a disco de Node (writeFile lanza "cannot save file");
// se genera el buffer en memoria y se escribe con fs directamente.
const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
writeFileSync(outPath, buffer);
console.log(`Excel generado: ${outPath} (${TEST_CATALOG.length} casos)`);
