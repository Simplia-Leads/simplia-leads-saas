/**
 * «Qué llega aquí» en cada lista de leads (decisión del dueño, 2026-12-22).
 *
 * Fija que cada pestaña de Aprobaciones y cada vista de Conversaciones tenga su texto (una categoría nueva sin texto
 * dejaría la pestaña muda), que los textos hablen el idioma del negocio (sin etiquetas técnicas ni «Chatwoot») y que
 * las pantallas los lean de la fuente única en vez de repetirlos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");

const descriptions = jiti(path.join(root, "src", "domain", "lead", "inboxDescriptions.ts"));
const { APPROVAL_CATEGORIES } = jiti(path.join(root, "src", "domain", "lead", "leadWorkflowRules.ts"));
const { CONVERSATIONS_VIEWS } = jiti(path.join(root, "src", "shared", "conversation", "conversationsView.ts"));

const allTexts = () => [
    descriptions.APPROVALS_INTRO,
    ...APPROVAL_CATEGORIES.map((category) => descriptions.approvalCategoryDescription(category)),
    ...Object.values(descriptions.CONVERSATIONS_VIEW_DESCRIPTION).flatMap((text) => [text.admin, text.advisor]),
    ...Object.values(descriptions.FOLLOWUP_SECTION_DESCRIPTION).flatMap((text) => [text.admin, text.advisor]),
];

test("cada pestaña de Aprobaciones y cada vista de Conversaciones tiene su texto", () => {
    for (const category of APPROVAL_CATEGORIES) {
        const text = descriptions.approvalCategoryDescription(category);
        assert.ok(typeof text === "string" && text.length > 40, `falta el texto de ${category}`);
    }
    assert.deepEqual(Object.keys(descriptions.CONVERSATIONS_VIEW_DESCRIPTION).sort(), [...CONVERSATIONS_VIEWS].sort());
    for (const view of CONVERSATIONS_VIEWS) {
        assert.notEqual(descriptions.conversationsViewDescription(view, true), "");
        assert.notEqual(descriptions.conversationsViewDescription(view, false), "");
    }
});

test("los textos hablan el idioma del negocio: sin etiquetas técnicas, sin Chatwoot, sin «bot»", () => {
    for (const text of allTexts()) {
        assert.doesNotMatch(text, /Chatwoot/i, text);
        assert.doesNotMatch(text, /\b[a-z]+_[a-z_]+\b/, `nombre técnico en: ${text}`);
        assert.doesNotMatch(text, /\bbot\b/i, text);
    }
});

test("«Leads por atender» no promete lo que la v4 ya no trae (fuera de horario, fallas del modelo)", () => {
    for (const audience of ["admin", "advisor"]) {
        const text = descriptions.CONVERSATIONS_VIEW_DESCRIPTION.atender[audience];
        assert.doesNotMatch(text, /no pudo responder|fuera de horario|faltan datos/i, text);
    }
    // Una cita o una venta del Historial no se reabre (newMessageBehavior): el texto no puede decir lo contrario.
    assert.match(descriptions.CONVERSATIONS_VIEW_DESCRIPTION.historial.admin, /no se reabren/);
});

test("las pantallas leen los textos de la fuente única", () => {
    const approvals = read("src", "features", "approvals", "ui", "ApprovalsPage.tsx");
    assert.match(approvals, /\{APPROVALS_INTRO\}/);
    assert.match(approvals, /approvalCategoryDescription\(tab\)/);

    const conversations = read("src", "features", "conversations", "components", "ConversationsLayer.tsx");
    for (const view of CONVERSATIONS_VIEWS) {
        assert.match(conversations, new RegExp(`conversationsViewDescription\\('${view}', seesEverything\\)`), view);
    }

    const followup = read("src", "features", "followup", "components", "LeadActionQueue.tsx");
    assert.match(followup, /followupSectionDescription\("cola", isLeadAdmin\)/);
    assert.match(followup, /followupSectionDescription\("citas", isLeadAdmin\)/);
    assert.match(read("src", "features", "followup", "components", "SalesReportPanel.tsx"), /followupSectionDescription\("ventas", true\)/);
});
