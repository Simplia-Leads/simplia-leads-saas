// Calidad como el Listado de conversaciones (pedido del dueño, 2026-12-29): las columnas en su orden, las celdas
// compartidas, la campaña del anuncio y solo para ver.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const table = read("src/features/scoring/components/ScoringLeadsTable.tsx");
const data = read("src/features/scoring/hooks/useScoringData.ts");

test("las columnas de Calidad van en el orden que pidió el dueño", () => {
    const block = table.match(/const SCORING_TABLE_COLUMNS = \[([\s\S]*?)\] as const;/);
    assert.ok(block, "SCORING_TABLE_COLUMNS");
    const columns = [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(columns, [
        "Nombre del lead", "Canal", "Campaña", "Producto", "Estado", "Nivel", "Puntaje",
        "Historial de mensajes", "URL", "Fecha de ingreso", "Última interacción",
    ]);
    assert.match(table, /SCORING_TABLE_COLUMNS\.map\(\(column\) => \(\s*<th/);
    assert.doesNotMatch(table, /<th[^>]*>Número<\/th>/, "el teléfono va bajo el nombre, como en el Listado");
});

test("usa las mismas celdas que el Listado: nombre con ID y teléfono, logo, etiqueta con color, historial y URL", () => {
    for (const piece of ["LeadNameCell", "LeadChannelCell", "LeadHistoryCell", "LeadUrlCell", "describeLeadChannel", "labelBadgeClass"]) {
        assert.match(table, new RegExp(`\\b${piece}\\b`), piece);
    }
});

test("la campaña es la del anuncio y el producto el del lead, igual que en el Listado", () => {
    assert.match(data, /useLeadAdCampaigns\(conversations\)/);
    assert.match(data, /campaign: resolveLeadCampaign\(campaignOf\(lead\.id\)\)/);
    assert.match(data, /product: typeof product === "string"/);
    assert.doesNotMatch(read("src/features/scoring/model/leadScoringModel.ts"), /resolvedAttrs\??\.(?:utm_campaign|campana|origen)/);
});

test("solo para ver: la tabla no trae acciones, solo abrir el historial (que tampoco deja escribir)", () => {
    assert.doesNotMatch(table, /Cambiar etiqueta|Enviar plantilla|Seguimiento manual|<Button/);
    const handlers = [...table.matchAll(/onClick=\{([^}]+)\}/g)].map((match) => match[1].trim());
    assert.deepEqual(handlers, []);
    assert.match(table, /onOpen=\{\(\) => openHistory\(item\.lead\)\}/);
});
