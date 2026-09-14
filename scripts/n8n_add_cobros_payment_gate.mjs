// Cobros en el Chat — Servicios (SL-PMO-016), Fase 6, N8N_WORKFLOW.md §13.16
// punto 2: "Compuerta de pago después del nodo que detecta la confirmación:
// si hay cobros activos, crea la intención, reserva el cupo, emite datos o
// link, y NO crea la cita."
//
// Cadena nueva (10 nodos, todos deterministas — CERO llamadas a un modelo):
//
//   TRIAL_PERSIST_GATE (true) -> PAYMENT_GATE
//     false (sin Cobros)            -> create new appointment   [SIN CAMBIOS]
//     true  (Cobros activo)         -> COBROS_CHECK_EXISTING (Postgres)
//                                        -> COBROS_NOT_YET_FULFILLED (IF)
//                                             false (ya se agendó por el pago)
//                                               -> [nada, rama muerta]
//                                             true
//                                               -> COBROS_BUILD_INTENT_BODY (Code)
//                                               -> COBROS_CREATE_INTENT (HTTP, credencial)
//                                               -> COBROS_DECIDE_METHOD (IF)
//                                                    payphone_link -> COBROS_CREATE_PAYPHONE_LINK (HTTP, credencial)
//                                                    si no          -> COBROS_SELECT_BANK_TRANSFER (HTTP, credencial)
//                                                    ambas -> COBROS_BUILD_MESSAGE (Code)
//                                                          -> COBROS_SEND_MESSAGE (HTTP, token del negocio)
//
// Lo que este script NO hace, a propósito: no toca la rama de imagen (eso es
// otro script), no construye la cadena de visión (esa SÍ llama a un modelo,
// así que necesita el "aprobado" de costo de CLAUDE.md antes de existir), y
// no ofrece elegir entre múltiples métodos de pago en la misma conversación
// (v1: si `payphone_link` está entre los métodos activos se prefiere ese,
// si no se usa transferencia — Test 3 solo tiene uno configurado hoy).
//
// LEAD_PAYMENTS_WORKER_SECRET vive en una credencial de n8n (Header Auth,
// "Lead Payments Worker Secret", id s7d9eNWL1e8IyO49) — nunca en texto plano
// dentro de un nodo, que es justo lo que scripts/n8n_export_workflows.mjs ya
// escanea y bloquea.
//
// Uso:
//   N8N_API_TOKEN=... node scripts/n8n_add_cobros_payment_gate.mjs --dry-run
//   N8N_API_TOKEN=... node scripts/n8n_add_cobros_payment_gate.mjs --apply citas
//
// Deliberadamente sin --apply reuniones todavía: reuniones tiene su propio
// punto de inserción (antes de "Create an event", no de un INSERT simple) y
// necesita su propio diseño — no es un copy-paste seguro entre los dos.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOW_ID = "AxLLw9gXslVlv4Mn"; // citas
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");
const LEAD_PAYMENTS_URL = "https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/lead-payments-api";
const WORKER_CREDENTIAL = { id: "s7d9eNWL1e8IyO49", name: "Lead Payments Worker Secret" };
const POSTGRES_CREDENTIAL = { id: "0bbeSrwCut57D5Gb", name: "Simplia Leads SaaS Production" };

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}
const args = process.argv.slice(2);
const apply = args.includes("--apply");

const api = async (method, pathname, body) => {
    const response = await fetch(`${BASE}/api/v1${pathname}`, {
        method,
        headers: { "X-N8N-API-KEY": TOKEN, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} en ${method} ${pathname}: ${text.slice(0, 500)}`);
    return JSON.parse(text);
};

const GATE_NAME = "PAYMENT_GATE";

const findFeeders = (connections, targetName) => {
    const feeders = [];
    for (const [source, conn] of Object.entries(connections)) {
        (conn.main ?? []).forEach((branch, outputIndex) => {
            (branch ?? []).forEach((link, linkIndex) => {
                if (link.node === targetName) feeders.push({ source, outputIndex, linkIndex });
            });
        });
    }
    return feeders;
};

const buildIfNode = ({ id, name, position, leftValue, operation, notes }) => ({
    id,
    name,
    notes,
    parameters: {
        conditions: {
            combinator: "and",
            conditions: [
                {
                    id: randomUUID(),
                    leftValue,
                    operator: { operation, singleValue: true, type: "boolean" },
                    rightValue: "",
                },
            ],
            options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 },
        },
        options: {},
    },
    position,
    type: "n8n-nodes-base.if",
    typeVersion: 2.3,
});

const buildHttpNode = ({ id, name, position, jsonBody, credential, notes }) => ({
    id,
    name,
    notes,
    parameters: {
        method: "POST",
        url: LEAD_PAYMENTS_URL,
        sendBody: true,
        specifyBody: "json",
        jsonBody,
        authentication: "genericCredentialType",
        genericAuthType: "httpHeaderAuth",
        options: {},
    },
    position,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    credentials: { httpHeaderAuth: credential },
});

const buildCodeNode = ({ id, name, position, jsCode, notes }) => ({
    id,
    name,
    notes,
    parameters: { jsCode },
    position,
    type: "n8n-nodes-base.code",
    typeVersion: 2,
});

const buildPostgresNode = ({ id, name, position, query, notes }) => ({
    id,
    name,
    notes,
    parameters: { operation: "executeQuery", query, options: {} },
    position,
    type: "n8n-nodes-base.postgres",
    typeVersion: 2.6,
    credentials: { postgres: POSTGRES_CREDENTIAL },
});

const patch = (workflow) => {
    if (workflow.nodes.some((n) => n.name === GATE_NAME)) {
        return { skip: `ya tiene ${GATE_NAME}` };
    }
    const trialGate = workflow.nodes.find((n) => n.name === "TRIAL_PERSIST_GATE");
    const targetAppointment = workflow.nodes.find((n) => n.name === "create new appointment");
    const extractNode = workflow.nodes.find((n) => n.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    if (!trialGate) throw new Error('falta el nodo "TRIAL_PERSIST_GATE"');
    if (!targetAppointment) throw new Error('falta el nodo "create new appointment"');
    if (!extractNode) throw new Error('falta el nodo "EXTRACT_CONFIRMATION_TEMPLATE"');

    const trueLinks = workflow.connections[trialGate.name]?.main?.[0];
    if (!trueLinks || trueLinks.length !== 1 || trueLinks[0].node !== "create new appointment") {
        throw new Error('TRIAL_PERSIST_GATE(true) no apunta exactamente a "create new appointment" — el workflow cambió de forma.');
    }

    const [ax, ay] = targetAppointment.position;
    const nodes = structuredClone(workflow.nodes);
    const connections = structuredClone(workflow.connections);

    const ids = {
        gate: randomUUID(), check: randomUUID(), notYet: randomUUID(), buildIntent: randomUUID(),
        createIntent: randomUUID(), decideMethod: randomUUID(), payphone: randomUUID(),
        bankTransfer: randomUUID(), buildMessage: randomUUID(), sendMessage: randomUUID(),
    };

    nodes.push(buildIfNode({
        id: ids.gate,
        name: GATE_NAME,
        position: [ax - 176, ay],
        leftValue: "={{ $('Variables').first().json.payment_enabled }}",
        operation: "true",
        notes: "SL-PMO-016 §13.16. Cobros activo -> reservar cupo y cobrar el anticipo en vez de crear la cita directo. Sin Cobros (false, el default para todo negocio sin fila en organization_payment_settings) el flujo sigue exactamente igual que antes de esta fase.",
    }));

    connections[GATE_NAME] = {
        main: [
            [{ node: "COBROS_CHECK_EXISTING", type: "main", index: 0 }],
            [{ node: "create new appointment", type: "main", index: 0 }],
        ],
    };
    connections[trialGate.name].main[0] = [{ node: GATE_NAME, type: "main", index: 0 }];

    nodes.push(buildPostgresNode({
        id: ids.check,
        name: "COBROS_CHECK_EXISTING",
        position: [ax - 176, ay + 160],
        notes: "¿Esta conversación ya tiene una cita 'scheduled' colgando de un cobro? (fulfillLeadPayment ya la creó de forma asíncrona cuando el pago se aprobó). Si sí, no hay nada más que hacer aquí.",
        query: "select exists(\n  select 1 from public.scheduled_appointments\n  where conversation_id = '{{ $(\"Variables\").first().json.conversation_id }}'\n    and status = 'scheduled'\n) as already_fulfilled;",
    }));
    connections["COBROS_CHECK_EXISTING"] = { main: [[{ node: "COBROS_NOT_YET_FULFILLED", type: "main", index: 0 }]] };

    nodes.push(buildIfNode({
        id: ids.notYet,
        name: "COBROS_NOT_YET_FULFILLED",
        position: [ax - 176, ay + 320],
        leftValue: "={{ $json.already_fulfilled }}",
        operation: "false",
        notes: "true (ya se agendó por el pago) => nada que hacer, rama muerta a propósito.",
    }));
    connections["COBROS_NOT_YET_FULFILLED"] = {
        main: [
            [{ node: "COBROS_BUILD_INTENT_BODY", type: "main", index: 0 }],
            [],
        ],
    };

    nodes.push(buildCodeNode({
        id: ids.buildIntent,
        name: "COBROS_BUILD_INTENT_BODY",
        position: [ax - 176, ay + 480],
        notes: "Arma el cuerpo de create_intent con los mismos campos que ya usa 'create new appointment' — mismo EXTRACT_CONFIRMATION_TEMPLATE, ninguna extracción nueva.",
        jsCode: [
            "const v = $('Variables').first().json;",
            "const e = $('EXTRACT_CONFIRMATION_TEMPLATE').first().json;",
            "const snapshot = {",
            "  fullName: e.full_name || null,",
            "  phone: e.phone || null,",
            "  email: e.email || null,",
            "  agency: e.agency || null,",
            "  city: e.city || null,",
            "  age: e.age != null ? String(e.age) : null,",
            "  identification: e.identification || null,",
            "  product: e.product || null,",
            "  appointmentDate: e.appointment_date,",
            "  appointmentTime: e.appointment_time,",
            "  appointmentTimezone: e.appointment_timezone || null,",
            "  businessTimezone: e.appointment_timezone || null,",
            "  requesterTimezone: e.appointment_timezone || null,",
            "  sourceChannel: 'whatsapp',",
            "};",
            "const body = {",
            "  action: 'create_intent',",
            "  organizationId: v.organization_id,",
            "  breProjectId: v.project_id,",
            "  conversationId: String(v.conversation_id),",
            "  contactId: v.contact_id != null ? String(v.contact_id) : null,",
            "  concept: 'Anticipo de cita',",
            "  appointmentSnapshot: snapshot,",
            "};",
            "return [{ json: { intentBody: JSON.stringify(body) } }];",
        ].join("\n"),
    }));
    connections["COBROS_BUILD_INTENT_BODY"] = { main: [[{ node: "COBROS_CREATE_INTENT", type: "main", index: 0 }]] };

    nodes.push(buildHttpNode({
        id: ids.createIntent,
        name: "COBROS_CREATE_INTENT",
        position: [ax - 176, ay + 640],
        notes: "Reserva el cupo en pending_payment (ver lead-payments-api createIntent). Un fallo real aquí (409 de horario ocupado, 500, etc.) detiene esta rama y dispara el workflow de soporte técnico, igual que cualquier otra llamada de integración de este bot.",
        jsonBody: "={{ $json.intentBody }}",
        credential: WORKER_CREDENTIAL,
    }));
    connections["COBROS_CREATE_INTENT"] = { main: [[{ node: "COBROS_DECIDE_METHOD", type: "main", index: 0 }]] };

    nodes.push(buildIfNode({
        id: ids.decideMethod,
        name: "COBROS_DECIDE_METHOD",
        position: [ax - 176, ay + 800],
        leftValue: "={{ String($('Variables').first().json.payment_methods || '').includes('payphone_link') }}",
        operation: "true",
        notes: "v1: si payphone_link está entre los métodos activos se prefiere (es el único probado en vivo end-to-end). Si no, se asume transferencia — el formulario de Cobros ya exige al menos un método.",
    }));
    connections["COBROS_DECIDE_METHOD"] = {
        main: [
            [{ node: "COBROS_CREATE_PAYPHONE_LINK", type: "main", index: 0 }],
            [{ node: "COBROS_SELECT_BANK_TRANSFER", type: "main", index: 0 }],
        ],
    };

    nodes.push(buildHttpNode({
        id: ids.payphone,
        name: "COBROS_CREATE_PAYPHONE_LINK",
        position: [ax - 400, ay + 960],
        notes: "Genera el link real de PayPhone (verificado en vivo el 9-sep-2026 contra Test 3).",
        jsonBody: "={{ JSON.stringify({ action: 'create_payphone_link', leadPaymentIntentId: $('COBROS_CREATE_INTENT').first().json.id }) }}",
        credential: WORKER_CREDENTIAL,
    }));
    nodes.push(buildHttpNode({
        id: ids.bankTransfer,
        name: "COBROS_SELECT_BANK_TRANSFER",
        position: [ax + 48, ay + 960],
        notes: "Entrega la cuenta bancaria configurada por el negocio.",
        jsonBody: "={{ JSON.stringify({ action: 'select_bank_transfer', leadPaymentIntentId: $('COBROS_CREATE_INTENT').first().json.id }) }}",
        credential: WORKER_CREDENTIAL,
    }));
    connections["COBROS_CREATE_PAYPHONE_LINK"] = { main: [[{ node: "COBROS_BUILD_MESSAGE", type: "main", index: 0 }]] };
    connections["COBROS_SELECT_BANK_TRANSFER"] = { main: [[{ node: "COBROS_BUILD_MESSAGE", type: "main", index: 0 }]] };

    nodes.push(buildCodeNode({
        id: ids.buildMessage,
        name: "COBROS_BUILD_MESSAGE",
        position: [ax - 176, ay + 1120],
        notes: "Texto calcado de PLANTILLA_PAGO_LINK / PLANTILLA_PAGO_DATOS_TRANSFERENCIA (docs/business/SL-PMO-016 §5.7-bis), con los datos REALES ya resueltos — nunca placeholders.",
        jsCode: [
            "const r = $json;",
            "let content = null;",
            "if (r.pay_url) {",
            "  content = `Antes de confirmar tu cita necesitamos un anticipo. Aquí tienes tu link de pago seguro: ${r.pay_url}\\n\\nEn cuanto se confirme el pago, seguimos con tu cita.`;",
            "} else if (r.bank_account_snapshot) {",
            "  const b = r.bank_account_snapshot;",
            "  content = `Antes de confirmar tu cita necesitamos un anticipo. Estos son los datos para tu transferencia:\\nBanco: ${b.bankName}\\nTipo: ${b.accountType}\\nCuenta: ${b.accountNumber}\\nTitular: ${b.holderName}\\n\\nCuando la hagas, envíanos la foto o el PDF del comprobante y seguimos.`;",
            "}",
            "return [{ json: { content } }];",
        ].join("\n"),
    }));
    connections["COBROS_BUILD_MESSAGE"] = { main: [[{ node: "COBROS_SEND_MESSAGE", type: "main", index: 0 }]] };

    nodes.push({
        id: ids.sendMessage,
        name: "COBROS_SEND_MESSAGE",
        notes: "Mismo patrón que 'label \"CITA AGENDADA\"'/'Answer 4': mensaje directo a Chatwoot con el token del propio negocio.",
        parameters: {
            headerParameters: { parameters: [{ name: "api_access_token", value: "={{ $('Variables').first().json.chatwoot_api_token }}" }] },
            jsonBody: "={{ JSON.stringify({ content: $json.content, message_type: 'outgoing', private: false }) }}",
            method: "POST",
            options: {},
            sendBody: true,
            sendHeaders: true,
            specifyBody: "json",
            url: "={{ $('Variables').first().json.url_chatwoot }}conversations/{{ $('Variables').first().json.conversation_id }}/messages",
        },
        position: [ax - 176, ay + 1280],
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
    });

    return { nodes, connections };
};

const putBody = (workflow, nodes, connections) => ({
    name: workflow.name,
    nodes,
    connections,
    settings: { executionOrder: "v1" },
});

const before = await api("GET", `/workflows/${WORKFLOW_ID}`);
console.log(`antes: ${before.nodes.length} nodos, activo=${before.active}`);

let result;
try {
    result = patch(before);
} catch (error) {
    console.error(`ABORTADO sin enviar nada: ${error.message}`);
    process.exit(1);
}
if (result.skip) {
    console.log(`sin cambios: ${result.skip}`);
    process.exit(0);
}
console.log(`Se agregarían ${result.nodes.length - before.nodes.length} nodos nuevos.`);

if (!apply) {
    console.log("--dry-run: no se envía nada. Repite con --apply citas");
    process.exit(0);
}

await mkdir(BACKUP_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
const backupPath = path.join(BACKUP_DIR, `citas_pre_payment_gate_${stamp}.json`);
await writeFile(backupPath, JSON.stringify(before, null, 2), "utf8");
console.log(`respaldo: ${backupPath}`);

await api("PUT", `/workflows/${WORKFLOW_ID}`, putBody(before, result.nodes, result.connections));

const after = await api("GET", `/workflows/${WORKFLOW_ID}`);
const checks = [
    [`nodos ${before.nodes.length} -> ${after.nodes.length} (+10)`, after.nodes.length === before.nodes.length + 10],
    ["active sigue igual", after.active === before.active],
    ["binaryMode preservado", after.settings?.binaryMode === before.settings?.binaryMode],
    ["availableInMCP preservado", after.settings?.availableInMCP === before.settings?.availableInMCP],
    ["errorWorkflow preservado", after.settings?.errorWorkflow === before.settings?.errorWorkflow],
    [`${GATE_NAME} presente`, after.nodes.some((n) => n.name === GATE_NAME)],
    ["TRIAL_PERSIST_GATE(true) -> PAYMENT_GATE", after.connections?.TRIAL_PERSIST_GATE?.main?.[0]?.[0]?.node === GATE_NAME],
    ["PAYMENT_GATE(false) -> create new appointment (comportamiento sin Cobros intacto)", after.connections?.[GATE_NAME]?.main?.[1]?.[0]?.node === "create new appointment"],
    ["PAYMENT_GATE(true) -> COBROS_CHECK_EXISTING", after.connections?.[GATE_NAME]?.main?.[0]?.[0]?.node === "COBROS_CHECK_EXISTING"],
    ["solo PAYMENT_GATE alimenta a create new appointment", findFeeders(after.connections, "create new appointment").every((f) => f.source === GATE_NAME)],
];
let failures = 0;
for (const [what, ok] of checks) {
    console.log(`${ok ? "OK    " : "FALLA "} ${what}`);
    if (!ok) failures += 1;
}
if (failures) {
    console.error(`\n${failures} comprobación(es) fallida(s). Revisa el respaldo en ${BACKUP_DIR}.`);
    process.exit(1);
}
console.log("\nListo.");
