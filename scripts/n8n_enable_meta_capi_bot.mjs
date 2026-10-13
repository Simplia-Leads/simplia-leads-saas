// Convierte el envío directo a Graph en un envío interno por negocio.
// Uso: N8N_API_TOKEN=... node scripts/n8n_enable_meta_capi_bot.mjs --dry-run
//      N8N_API_TOKEN=... node scripts/n8n_enable_meta_capi_bot.mjs --apply citas
//      N8N_API_TOKEN=... node scripts/n8n_enable_meta_capi_bot.mjs --apply reuniones
import fs from "node:fs/promises";
import path from "node:path";

const token = process.env.N8N_API_TOKEN;
if (!token) throw new Error("Falta N8N_API_TOKEN.");
const base = process.env.N8N_BASE_URL || "https://n8n-padre.simpliaconsulting.com";
const workflows = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const apply = process.argv.includes("--apply");
const target = process.argv.find((arg) => arg in workflows);
if (apply && !target) throw new Error("Indica citas o reuniones para aplicar de uno en uno.");

const api = async (method, id, body) => {
    const result = await fetch(`${base}/api/v1/workflows/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!result.ok) throw new Error(`n8n ${method} ${id}: HTTP ${result.status}`);
    return result.json();
};

const payloadCode = `const v = $('Variables').first().json;
const booking = $('create new appointment').first().json;
const webhook = $('Webhook').first().json;
let conversation = {};
try { conversation = $('retrieve values ​​from custom attributes').first().json; } catch (_) {}
const referralCandidates = [
  webhook?.body?.content_attributes?.referral,
  webhook?.body?.message?.content_attributes?.referral,
  webhook?.body?.conversation?.messages?.[0]?.content_attributes?.referral,
  conversation?.content_attributes?.referral,
  conversation?.meta?.sender?.custom_attributes?.referral,
];
const referral = referralCandidates.find((value) => value && typeof value === 'object' && value.ctwa_clid) || {};
const channel = conversation?.meta?.sender?.custom_attributes?.canal || webhook?.body?.conversation?.meta?.sender?.custom_attributes?.canal || '';
return [{ json: {
  organizationId: String(v.organization_id || ''),
  conversationId: String(booking.conversation_id || v.conversation_id || ''),
  meetingId: String(booking.meeting_id || booking.id || v.conversation_id || ''),
  lead: { fullName: booking.full_name || '', email: booking.email || '', phone: booking.phone || '' },
  appointmentDate: booking.appointment_date || '',
  appointmentTime: booking.appointment_time || '',
  occurredAt: booking.created_at || new Date().toISOString(),
  channel: String(channel),
  referral,
} }];`;

const node = (workflow, name) => {
    const found = workflow.nodes.find((entry) => entry.name === name);
    if (!found) throw new Error(`Falta el nodo ${name}.`);
    return found;
};

const patch = (workflow) => {
    const resolve = node(workflow, "Resolve Business");
    const query = resolve.parameters.query || "";
    if (!query.includes("mcc.dataset_id as meta_capi_dataset_id")) throw new Error("El query Meta CAPI cambió.");
    resolve.parameters.query = query
        .replace(/\s*public\.get_organization_secret\(oca\.organization_id, 'meta_capi_access_token'\) as meta_capi_access_token,/, "")
        .replace("mcc.dataset_id as meta_capi_dataset_id,", "mcc.dataset_id as meta_capi_dataset_id,\n  coalesce(mcc.enabled, false) as meta_capi_enabled,");
    const variables = node(workflow, "Variables").parameters.assignments.assignments;
    const oldIndex = variables.findIndex((item) => item.name === "meta_capi_access_token");
    if (oldIndex >= 0) variables.splice(oldIndex, 1);
    if (!variables.some((item) => item.name === "meta_capi_enabled")) variables.push({
        id: "meta-capi-enabled-per-organization", name: "meta_capi_enabled", type: "boolean",
        value: "={{ $('Resolve Business').first().json.meta_capi_enabled === true }}",
    });
    const gate = node(workflow, "META_CAPI_GATE");
    const conditions = gate.parameters.conditions.conditions;
    if (conditions.length !== 2) throw new Error("El gate Meta CAPI ya no tiene dos condiciones.");
    conditions[1] = {
        ...conditions[1], id: "meta-capi-enabled-check",
        leftValue: "={{ $('Variables').first().json.meta_capi_enabled === true ? 'active' : '' }}",
        rightValue: "",
        operator: { type: "string", operation: "notEmpty", singleValue: true },
    };
    gate.notes = "Envía solo si este negocio activó Meta CAPI y tiene un conjunto principal. El servidor vuelve a verificar el plan, el estado, el token y el origen del anuncio.";
    node(workflow, "payload Meta CAPI").parameters.jsCode = payloadCode;
    const send = node(workflow, "CAPI meta");
    send.disabled = false;
    // La reserva y los correos ya tienen su propia rama. Un rechazo de Meta
    // queda registrado en cw.meta_capi_events y no debe cancelar esa rama.
    send.onError = "continueRegularOutput";
    send.parameters.url = "https://imfgvtcqisknzuyzhsur.supabase.co/functions/v1/meta-capi-bot";
    send.parameters.sendQuery = false;
    delete send.parameters.queryParameters;
    send.parameters.sendHeaders = true;
    send.parameters.headerParameters = { parameters: [
        { name: "Content-Type", value: "application/json" },
        { name: "x-bot-runtime-secret", value: "={{ $('Variables').first().json.bot_runtime_secret }}" },
    ] };
    send.parameters.sendBody = true;
    send.parameters.specifyBody = "json";
    send.parameters.jsonBody = "={{ $json }}";
    if (workflow.connections?.META_CAPI_GATE?.main?.[0]?.[0]?.node !== "payload Meta CAPI"
        || workflow.connections?.["payload Meta CAPI"]?.main?.[0]?.[0]?.node !== "CAPI meta") {
        throw new Error("Cambió el cableado de Meta CAPI; no se aplicó.");
    }
    return workflow;
};

for (const label of target ? [target] : Object.keys(workflows)) {
    const id = workflows[label];
    const original = await api("GET", id);
    const changed = patch(structuredClone(original));
    console.log(`${label}: ${original.nodes.length} nodos; CAPI meta ${node(original, "CAPI meta").disabled ? "apagado" : "encendido"} → encendido, por negocio`);
    if (!apply) continue;
    const backupDir = path.join(import.meta.dirname, ".n8n_backups");
    await fs.mkdir(backupDir, { recursive: true });
    const backup = path.join(backupDir, `${label}_pre_meta_capi_bot_${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    await fs.writeFile(backup, JSON.stringify(original, null, 2));
    const body = { name: changed.name, nodes: changed.nodes, connections: changed.connections, settings: { executionOrder: "v1" } };
    await api("PUT", id, body);
    const after = await api("GET", id);
    if (node(after, "CAPI meta").disabled || node(after, "CAPI meta").parameters.url !== node(changed, "CAPI meta").parameters.url
        || after.active !== original.active || after.nodes.length !== original.nodes.length) {
        throw new Error(`${label}: la verificación posterior falló; restaura ${backup}`);
    }
    const localPath = path.join(import.meta.dirname, "..", "n8n", "workflows", `${label}.json`);
    const local = JSON.parse(await fs.readFile(localPath, "utf8"));
    await fs.writeFile(localPath, `${JSON.stringify(patch(local), null, 2)}\n`);
    console.log(`${label}: aplicado y verificado; respaldo local ${backup}`);
}
