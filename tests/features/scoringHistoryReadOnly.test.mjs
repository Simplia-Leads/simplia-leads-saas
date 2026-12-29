// Calidad → «Ver historial de conversación» es solo para ver (decisión del dueño, 2026-12-29): Calidad sirve para
// mirar lo que hizo el asistente, así que esa ventana no deja responder, marcar «Seguimiento manual», cambiar la
// etiqueta ni enviar una plantilla. Al lead se le escribe en Conversaciones → «Leads por atender». Seguimiento
// conserva su panel: el cambio fue solo de Calidad.
import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const dialog = read("src/features/scoring/components/ScoringHistoryDialog.tsx");
const layer = read("src/features/scoring/components/LeadScoringLayer.tsx");

test("la ventana de Calidad no deja escribir, marcar «Seguimiento manual», cambiar la etiqueta ni enviar plantilla", () => {
    for (const forbidden of [
        /ConversationComposer/,
        /SendTemplateDialog|useConversationTemplateSend|onOpenTemplateSend/,
        /onSend\b|sending\b/,
        /AgentHandoff|agentHandoff/,
        /onChangeLabel|Cambiar estado/,
        /Textarea|<textarea|Checkbox/,
    ]) {
        assert.doesNotMatch(dialog, forbidden);
    }
    assert.match(dialog, /Solo para ver: los mensajes del lead, su ficha y lo que hizo el asistente\./);
});

test("la ventana de Calidad muestra los mensajes, la ficha del lead y la auditoría", () => {
    assert.match(dialog, /<ConversationMessageList messages=\{historyMessages\} loading=\{loadingHistory\} \/>/);
    assert.match(dialog, /<LeadCardPanel card=\{leadCard\.card\} loading=\{leadCard\.loading\} \/>/);
    assert.match(dialog, /<LeadAuditTrailPanel/);
});

test("Calidad ya no carga las acciones de la conversación y abre la ventana solo con lo que se ve", () => {
    assert.doesNotMatch(layer, /useLeadConversationActions|useLeadWorkflowUpdate|sendMessage|toggleAgentHandoff/);
    const call = layer.slice(layer.indexOf("<ScoringHistoryDialog"), layer.indexOf("/>", layer.indexOf("<ScoringHistoryDialog")));
    const props = [...call.matchAll(/^\s+(\w+)=/gm)].map((match) => match[1]);
    assert.deepEqual(props, ["viewingLead", "historyMessages", "loadingHistory", "closeHistory"]);
});

test("Seguimiento conserva su panel: el cambio fue solo de Calidad", () => {
    const followup = read("src/features/followup/components/LeadMessageHistoryDialog.tsx");
    assert.match(followup, /<ConversationComposer/);
    assert.match(followup, /onToggleAgentHandoff=\{onToggleAgentHandoff\}/);
});

test("marketing solo ve Calidad, así que no tiene dónde escribir a un lead y el servidor no le deja enviar plantillas", () => {
    const jiti = createJiti(import.meta.url);
    const { getVisibleTabs } = jiti("../../src/domain/auth/permissions.ts");
    const tabs = getVisibleTabs("marketing");
    assert.ok(tabs.includes("scoring"));
    assert.ok(!tabs.includes("chats") && !tabs.includes("followup"));
    const roles = read("supabase/functions/campaigns-api/conversation-template.ts");
    assert.match(roles, /CONVERSATION_TEMPLATE_ROLES = new Set\(\["company_owner", "company_admin", "project_admin", "operator"\]\);/);
});
