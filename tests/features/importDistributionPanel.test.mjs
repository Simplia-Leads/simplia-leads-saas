// La pantalla de la carga masiva (decisión del dueño, 2026-12-29): primero a quién van los leads, y cada carga se reparte
// con el equipo de ese momento. Codex (PR #187): tras una importación, «Subir otro archivo» repartía con los leads
// abiertos de la consulta anterior y podía seguir eligiendo a alguien que ya estaba «No disponible».
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const hook = read("src/features/import/hooks/useImportDistribution.ts");
const panel = read("src/features/import/components/LeadImportBulkPanel.tsx");

test("cada carga se reparte con el equipo de ese momento: se vuelve a leer al leer el archivo y al terminar", () => {
    assert.match(hook, /invalidateQueries\(\{ queryKey: importDistributionPoolKey\(organizationId\) \}\)/, "invalida todas las variantes de producto");
    assert.match(hook, /queryKey: \[\.\.\.importDistributionPoolKey\(organizationId\), poolProduct \|\| null\]/);
    assert.match(panel, /bulk\.step === "preview" \|\| bulk\.step === "done"\) void refresh\(\)/);
    // Mientras se vuelve a leer no se reparte ni se importa con los números viejos.
    assert.match(hook, /pool\.isLoading \|\| pool\.isFetching/);
    assert.match(hook, /ready: !loading && problem === null/);
    assert.match(panel, /disabled=\{!canImport\}/);
    assert.match(panel, /const canImport = validCount > 0 && plan\.length === validCount && distribution\.ready;/);
});

test("primero a quién van los leads: las tres formas, en orden, y sin elegir no se sube el archivo", () => {
    const titles = [...panel.matchAll(/value: "(advisor|team|product)", title: "([^"]+)"/g)].map((match) => [match[1], match[2]]);
    assert.deepEqual(titles, [["advisor", "A un asesor"], ["team", "Repartir entre el equipo"], ["product", "Por producto"]]);
    assert.match(panel, /disabled=\{bulk\.loadingFile \|\| !distribution\.ready\}/);
    assert.match(panel, /title="¿A quién van estos leads\?"/);
    assert.match(panel, /title="Descarga la plantilla y llénala"/);
    assert.match(panel, /title="Sube el archivo"/);
});

test("antes de importar se ve y se confirma el reparto exacto, y se importa ese mismo plan", () => {
    assert.match(panel, /Se repartirán así: \$\{planText\}/);
    assert.match(panel, /<AlertDialogTitle>¿Importar \{validCount\} leads\?<\/AlertDialogTitle>/);
    assert.match(panel, /assignees: plan,/, "lo que se manda es el plan que se mostró");
    assert.match(panel, /product: distribution\.mode\.kind === "product" \? distribution\.mode\.product : undefined/);
});
