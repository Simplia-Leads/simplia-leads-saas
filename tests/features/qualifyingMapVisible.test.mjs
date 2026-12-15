/**
 * El mapa de preguntas filtro se pinta directo en el resumen (antes solo un botón fantasma «Ver mapa»), con un
 * botón visible «Ampliar mapa» que abre el diálogo a pantalla amplia (2026-12-15).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const overview = read("src/shared/ui/qualifying-flow/QualifyingFlowOverview.tsx");
const diagram = read("src/shared/ui/qualifying/QualifyingMapDiagram.tsx");
const inline = overview.slice(overview.indexOf('data-testid="qualifying-map-inline"'));

test("el mapa va en línea dentro de la rama con preguntas, con botón «Ampliar mapa»", () => {
    const withQuestions = overview.slice(overview.indexOf("tree.questions.length === 0 ?"));
    assert.ok(withQuestions.indexOf('data-testid="qualifying-map-inline"') > withQuestions.indexOf(") : ("), "solo con al menos una pregunta");
    assert.match(inline, /^[^]{0,200}<QualifyingMapDiagram questions=\{tree\.questions\} numbering=\{numbering\} \/>/);
    assert.match(overview, /Ampliar mapa<\/Button>/);
    assert.ok(!overview.includes("Ver mapa"), "ya no queda el botón fantasma");
});

test("el botón abre el diálogo ampliado, que reutiliza el mismo diagrama en modo expanded", () => {
    assert.match(overview, /onClick=\{\(\) => setMapOpen\(true\)\}/);
    assert.match(overview, /<QualifyingMapDiagram questions=\{tree\.questions\} numbering=\{numbering\} expanded \/>/);
});

test("sin preguntas se mantiene el estado vacío y no se pinta mapa", () => {
    const empty = overview.slice(overview.indexOf("tree.questions.length === 0 ?"), overview.indexOf(") : ("));
    assert.ok(!empty.includes("QualifyingMapDiagram"));
    assert.match(empty, /Poner mi primera pregunta/);
});

test("el diagrama en línea acota su altura y los controles de zoom no chocan con «Ampliar mapa»", () => {
    assert.match(diagram, /max-h-\[650px\]/);
    assert.ok(!diagram.includes('aria-label="Ampliar mapa"'));
    assert.match(diagram, /aria-label="Acercar mapa"/);
});
