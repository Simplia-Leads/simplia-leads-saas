// Inyecta el catálogo real (testCatalog.mjs) en la plantilla del Artifact
// war-room.html, generando el archivo final listo para publicar.
//
// Uso: node scripts/qa/war-room/build-artifact.mjs <plantilla.html> <salida.html>
import { readFileSync, writeFileSync } from "node:fs";
import { TEST_CATALOG, AREAS } from "./testCatalog.mjs";

const [, , templatePath, outPath] = process.argv;
if (!templatePath || !outPath) {
    console.error("Uso: node build-artifact.mjs <plantilla.html> <salida.html>");
    process.exit(1);
}

const initialState = { catalog: TEST_CATALOG, areas: AREAS, disputes: {} };
const template = readFileSync(templatePath, "utf8");
const output = template.replace("__STATE_JSON__", JSON.stringify(initialState));
writeFileSync(outPath, output, "utf8");
console.log(`Artifact generado: ${outPath} (${TEST_CATALOG.length} casos, ${AREAS.length} áreas)`);
