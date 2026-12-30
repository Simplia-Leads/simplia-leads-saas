// Un lead importado se lee en las tres ventanas de historial (pedido del dueño, 2026-12-29): «Test importación» se abría
// vacío en Conversaciones, Seguimiento y Calidad. Guarda de que cada ventana muestra lo que se cargó.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

const DIALOGS = [
    "src/features/conversations/components/LeadConversationDialog.tsx",
    "src/features/followup/components/LeadMessageHistoryDialog.tsx",
    "src/features/scoring/components/ScoringHistoryDialog.tsx",
];

test("las tres ventanas muestran lo que se cargó al importar, también sin mensajes", () => {
    for (const file of DIALOGS) {
        const source = read(file);
        assert.match(source, /importedLeadDetails\(/, `${file} reconoce un lead importado`);
        assert.match(source, /<ImportedLeadPanel details=\{imported\} showNotYetContacted \/>/, `${file}: sin mensajes, explica por qué y muestra los datos`);
        assert.match(source, /<ImportedLeadPanel details=\{imported\} \/>/, `${file}: el panel también va junto a la ficha`);
        assert.match(source, /notYetContacted\) && !loading\w* && \w*[mM]essages\.length === 0/, `${file}: solo reemplaza la conversación si de verdad no hay mensajes`);
    }
});

test("Conversaciones recibe la conversación viva y ya no dice «sin ficha» a un lead importado", () => {
    const layer = read("src/features/conversations/components/ConversationsLayer.tsx");
    assert.match(layer, /lead=\{viewingLead\}/, "la conversación leída de la lista viva, con sus atributos");
    const dialog = read("src/features/conversations/components/LeadConversationDialog.tsx");
    assert.match(dialog, /\{!imported && <p[^>]*>Este lead no tiene ficha del asistente\.<\/p>\}/);
});

test("el panel es solo presentación: datos por props, sin cliente ni hooks de datos", () => {
    const panel = read("src/shared/ui/lead-card/ImportedLeadPanel.tsx");
    assert.match(panel, /details: ImportedLeadDetails/);
    assert.match(panel, /Datos cargados al importar/);
    assert.match(panel, /Resumen del historial/);
    assert.match(panel, /todavía no escribe por su canal/);
    assert.doesNotMatch(panel, /from "@\/(?:hooks|context|infrastructure|lib\/supabase)/);
    assert.match(panel, /whitespace-pre-wrap/, "el resumen conserva sus saltos de línea");
});
