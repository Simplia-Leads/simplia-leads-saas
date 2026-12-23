// «Seguimiento manual» (el atributo de contacto `agente`): de dónde lo leen los flujos de citas y reuniones.
//
// Incidente del 2026-12-23 (Metrovalores, N8N_WORKFLOW.md §18): con la casilla marcada, el asistente seguía
// respondiendo. El IF `Agent?` y `OUT_OF_HOURS_NOTICE` leían
// `$('Incoming Message?').first().json.body.sender.custom_attributes.agente`, pero desde el 2026-11-05 entre el
// Webhook e `Incoming Message?` está `BOT_DELIVERY_CLAIM`, un nodo de Postgres cuya salida es solo `{ first_time }`.
// Desde ahí ningún ítem trae `body`: la expresión daba `undefined`, n8n lo lee como «falso» y el asistente nunca
// callaba. No había error ni aviso. La fuente buena es siempre el Webhook.
//
// Lo usan el parche (scripts/n8n_agent_gate_from_webhook.mjs), verify-n8n y tests/features/agentHandoffGate.test.mjs.

/** Lo que pone la app al marcar la casilla: el contacto del mensaje. La conversación lo repite en `meta.sender`. */
const AGENTE_FROM_WEBHOOK = "$('Webhook').first().json.body?.sender?.custom_attributes?.agente"
    + " ?? $('Webhook').first().json.body?.conversation?.meta?.sender?.custom_attributes?.agente";

/** IF `Agent?`: sigue (salida 0) solo si es falso. Siempre devuelve un booleano: la validación estricta no ve vacíos. */
export const AGENT_GATE_LEFT_VALUE = `={{ [true, 'true'].includes(${AGENTE_FROM_WEBHOOK}) }}`;

/** La misma lectura dentro de `OUT_OF_HOURS_NOTICE` (Code): fuera de horario, a quien atiende una persona no se le avisa. */
export const OUT_OF_HOURS_PERSON_ATTENDING = "try { const webhookBody = $('Webhook').first().json.body || {};"
    + " personAttending = [true, 'true'].includes(webhookBody.sender?.custom_attributes?.agente"
    + " ?? webhookBody.conversation?.meta?.sender?.custom_attributes?.agente); }"
    + " catch (e) { personAttending = false; }";

const outgoing = (workflow) => {
    const out = {};
    for (const [from, connection] of Object.entries(workflow.connections ?? {})) {
        for (const branches of Object.values(connection)) {
            for (const branch of branches ?? []) for (const link of branch ?? []) (out[from] ||= []).push(link.node);
        }
    }
    return out;
};

/** Nodos que corren después de `BOT_DELIVERY_CLAIM` (incluido): sus ítems salen de esa consulta, no del Webhook. */
export const nodesAfterDeliveryClaim = (workflow) => {
    const out = outgoing(workflow);
    const seen = new Set();
    const stack = ["BOT_DELIVERY_CLAIM"];
    while (stack.length) {
        const name = stack.pop();
        if (seen.has(name)) continue;
        seen.add(name);
        for (const next of out[name] ?? []) stack.push(next);
    }
    return seen;
};

/**
 * Lecturas de `.json.body` sobre un nodo que corre después de `BOT_DELIVERY_CLAIM`: siempre dan `undefined`.
 * Devuelve `["<nodo que lee> ← <nodo leído>", …]`; vacío es lo correcto.
 */
export const bodyReadsAfterDeliveryClaim = (workflow) => {
    const after = nodesAfterDeliveryClaim(workflow);
    const problems = [];
    const pattern = /\$\(\s*['"]([^'"]+)['"]\s*\)\s*\.\s*(?:first\(\)|last\(\)|item|all\(\)\[\d+\])\s*\.\s*json\s*\.\s*body\b/g;
    for (const node of workflow.nodes ?? []) {
        if (String(node.type).includes("stickyNote")) continue;
        const text = JSON.stringify(node.parameters ?? {}).replace(/\\(["'])/g, "$1");
        for (const match of text.matchAll(pattern)) {
            if (after.has(match[1])) problems.push(`${node.name} ← ${match[1]}`);
        }
    }
    return [...new Set(problems)];
};
