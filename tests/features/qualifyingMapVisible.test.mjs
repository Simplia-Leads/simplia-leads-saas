/**
 * «Mapa de tus preguntas» (2026-12-21): un botón que lo abre y lo cierra, cerrado al empezar, siempre al FINAL de la
 * sección (después de las preguntas, de la conversación simulada y de los botones de guardar), con «Ampliar mapa» para
 * verlo a pantalla amplia. Antes se pintaba en línea dentro del resumen.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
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
const section = read("src/shared/ui/qualifying-flow/QualifyingMapSection.tsx");
const workspace = read("src/shared/ui/qualifying-flow/QualifyingWorkspace.tsx");
const diagram = read("src/shared/ui/qualifying/QualifyingMapDiagram.tsx");

test("el mapa ya no vive dentro del resumen de preguntas", () => {
    assert.ok(!overview.includes("QualifyingMapDiagram"));
    assert.ok(!overview.includes("qualifying-map-inline"));
    assert.ok(!overview.includes("Ampliar mapa"));
});

test("el mapa empieza cerrado y un botón lo abre y lo cierra", () => {
    assert.match(section, /useState\(false\)/);
    assert.match(section, /aria-expanded=\{open\}/);
    assert.match(section, /aria-controls=\{panelId\}/);
    assert.match(section, /Ver el mapa de tus preguntas/);
    assert.match(section, /Ocultar el mapa de tus preguntas/);
    // El diagrama solo se monta abierto: cerrado no cuesta nada.
    assert.match(section, /\{open && \([^]*data-testid="qualifying-map-inline"[^]*<QualifyingMapDiagram questions=\{tree\.questions\} numbering=\{numbering\} \/>/);
});

test("«Ampliar mapa» abre el mismo diagrama en modo expanded", () => {
    assert.match(section, /Ampliar mapa/);
    assert.match(section, /<QualifyingMapDiagram questions=\{tree\.questions\} numbering=\{numbering\} expanded \/>/);
    assert.ok(!section.includes("Ver mapa<"), "no queda el botón fantasma de antes");
});

test("sin preguntas no se pinta mapa", () => {
    assert.match(section, /if \(tree\.questions\.length === 0\) return null;/);
});

test("el mapa es lo ÚLTIMO de la sección, después del editor, los botones de guardar y la conversación simulada", () => {
    const at = (needle) => {
        const index = workspace.indexOf(needle);
        assert.ok(index >= 0, `no está: ${needle}`);
        return index;
    };
    const map = at("<QualifyingMapSection tree={tree} />");
    assert.ok(map > at("<QualifyingFlowEditor"));
    assert.ok(map > at("{actions(editingKey)}"));
    assert.ok(map > at("<QualifyingConversationPreview"));
    assert.equal(workspace.slice(map).includes("<Qualifying", 1), false, "nada después del mapa");
});

test("el onboarding y Ajustes usan la misma sección, así que el mapa va igual en los dos", () => {
    for (const file of [
        "src/features/onboarding-bre/ui/steps/QualifyingStep.tsx",
        "src/features/sales-assistant/ui/BotCatalogForms.tsx",
    ]) {
        const source = read(file);
        assert.match(source, /<QualifyingWorkspace/, file);
        assert.ok(!source.includes("QualifyingMapDiagram"), `${file} no pinta su propio mapa`);
    }
});

test("el diagrama acota su altura y los controles de zoom no chocan con «Ampliar mapa»", () => {
    assert.match(diagram, /max-h-\[650px\]/);
    assert.ok(!diagram.includes('aria-label="Ampliar mapa"'));
    assert.match(diagram, /aria-label="Acercar mapa"/);
});
