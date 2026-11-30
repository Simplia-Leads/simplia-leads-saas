#!/usr/bin/env node
/**
 * Agendamiento sin correo + datos en un solo mensaje (2026-10-26, N8N_WORKFLOW.md §66).
 *
 * Aplica a citas y reuniones, directo sobre lo vivo (con respaldo previo):
 * 1. Resolve Business calcula `scheduling_mode` con la misma regla que
 *    src/domain/scheduling/schedulingMode.ts: `demo` en prueba, `no_email` si el
 *    proveedor de correo activo (y, en reuniones, el de calendario) no está
 *    conectado, `real` si sí. Variables lo expone (por defecto `real`).
 * 2. Los nodos Code que envían correo no envían si el modo no es `real`.
 * 3. Reuniones: `Create an event` devuelve un evento vacío (sin crearlo) si el
 *    modo no es `real`; el mensaje del enlace dice que un asesor lo compartirá.
 *    Se bifurca DENTRO del nodo porque otros nodos lo leen por nombre.
 * 4. La confirmación nunca promete correo ni enlace cuando no los hay
 *    (BOT_PARSE_RESPONSE) y el troceador de reuniones conserva la línea nueva.
 * 5. `create new appointment` guarda `metadata.scheduling_mode`.
 * 6. El troceador ya no separa una lista de su introducción («…por favor:»),
 *    para que los datos pedidos juntos salgan en UN solo mensaje.
 *
 * Uso: N8N_API_TOKEN=... node scripts/n8n_scheduling_mode.mjs [--apply] [citas|reuniones]
 * Sin --apply solo informa qué cambiaría.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://n8n-padre.simpliaconsulting.com";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");
const MARK = "SCHEDULING_MODE_2026_10_26";

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}
const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const only = args.find((a) => Object.keys(WORKFLOWS).includes(a));

const api = async (method, route, body) => {
    const response = await fetch(`${BASE}/api/v1${route}`, {
        method,
        headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${route} -> HTTP ${response.status}: ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : null;
};

const node = (nodes, name) => {
    const found = nodes.find((n) => n.name === name);
    if (!found) throw new Error(`No existe el nodo: ${name}`);
    return found;
};

const emailGuard = String.raw`// ${MARK}: sin correo conectado (o en prueba) no se envía nada.
if ((String($('Variables').first().json.scheduling_mode || 'real')) !== 'real') {
  return [{ json: { sent: false, reason: 'agendamiento sin correo conectado' } }];
}
`;

const eventGuard = String.raw`// ${MARK}: sin correo/calendario conectado (o en prueba) no se crea el evento.
// Devuelve un evento vacío con la misma forma para que los nodos que leen
// $('Create an event') por nombre sigan funcionando.
if ((String($('Variables').first().json.scheduling_mode || 'real')) !== 'real') {
  return [{ json: { simulated: true, id: null, hangoutLink: '', htmlLink: '', organizer: { email: '' } } }];
}
`;

const confirmationPatch = String.raw`  // ${MARK}: sin correo ni calendario la confirmación no promete invitación ni enlace.
  let schedulingReal = true;
  try { schedulingReal = String($('Variables').first().json.scheduling_mode || 'real') === 'real'; } catch (e) { schedulingReal = true; }
  if (!schedulingReal) {
    output = output.replace(/(?:^|\\n|\n)[^\n\\]*(?:Invitaci[oó]n enviada a|Plataforma:)[^\n\\]*/gi, '');
    if (/reuni[oó]n/i.test(output) && !/un asesor le compartir/i.test(output)) {
      output += '\n\nUn asesor le compartirá el enlace de la reunión antes de la hora.';
    }
  }
  if (schedulingReal && /@|correo|invitaci/i.test(output) && !/spam/i.test(output)) {`;

const SPAM_IF = "  if (/@|correo|invitaci/i.test(output) && !/spam/i.test(output)) {";

const schedulingSql = (objective) => `,
  -- ${MARK}: misma regla que src/domain/scheduling/schedulingMode.ts.
  case
    when public.organization_plan_tier(oca.organization_id) = 'trial' then 'demo'
    when not exists (
      select 1 from public.integration_project_ids ipi
       where ipi.organization_id = oca.organization_id
         and ipi.integration = case coalesce(oip.email_provider, 'google') when 'microsoft' then 'microsoft_graph_oauth' else 'google_calendar_oauth' end
         and ipi.metadata->>'status' = 'connected'
    ) then 'no_email'${objective === "meetings" ? `
    when not exists (
      select 1 from public.integration_project_ids ipi
       where ipi.organization_id = oca.organization_id
         and ipi.integration = case coalesce(oip.calendar_provider, 'google') when 'microsoft' then 'microsoft_graph_oauth' else 'google_calendar_oauth' end
         and ipi.metadata->>'status' = 'connected'
    ) then 'no_email'` : ""}
    else 'real'
  end as scheduling_mode`;

const patch = (label, nodes) => {
    const changes = [];
    const objective = label === "reuniones" ? "meetings" : "appointments";

    const resolve = node(nodes, "Resolve Business");
    const anchor = "'enforce') as qualification_stage\nfrom public.organization_chatwoot_accounts oca";
    if (!resolve.parameters.query.includes(MARK)) {
        if (!resolve.parameters.query.includes(anchor)) throw new Error(`${label}: Resolve Business cambió, no encuentro el ancla.`);
        resolve.parameters.query = resolve.parameters.query.replace(anchor,
            `'enforce') as qualification_stage${schedulingSql(objective)}\nfrom public.organization_chatwoot_accounts oca`);
        changes.push("Resolve Business: scheduling_mode");
    }

    const variables = node(nodes, "Variables");
    const assignments = variables.parameters.assignments.assignments;
    if (!assignments.some((a) => a.name === "scheduling_mode")) {
        assignments.push({ id: crypto.randomUUID(), name: "scheduling_mode", type: "string",
            value: "={{ $('Resolve Business').first().json.scheduling_mode || 'real' }}" });
        changes.push("Variables: scheduling_mode");
    }

    const emailNodes = label === "reuniones"
        ? ["Send a message", "Send a message1", "Send a message2", "Send meeting link", "Send business notification"]
        : ["Send a message", "Send a message1", "Send a message2", "Send appointment confirmation", "Send business appointment notification"];
    for (const name of emailNodes) {
        // `Send a message2` se borró el 2026-11-30 (TEAM_HANDOFF_GUARD): el aviso de «tiene dudas» lo manda el
        // despachador por SES, también en prueba y sin correo conectado. No hay nada que proteger ahí.
        if (name === "Send a message2" && !nodes.some((item) => item.name === name)) continue;
        const code = node(nodes, name);
        if (!code.parameters.jsCode.includes(MARK)) {
            code.parameters.jsCode = emailGuard + code.parameters.jsCode;
            changes.push(`${name}: no envía sin correo`);
        }
    }

    if (label === "reuniones") {
        const event = node(nodes, "Create an event");
        if (!event.parameters.jsCode.includes(MARK)) {
            const head = "const v = $('Variables').first().json;\n";
            if (!event.parameters.jsCode.includes(head)) throw new Error("reuniones: Create an event cambió.");
            event.parameters.jsCode = event.parameters.jsCode.replace(head, head + eventGuard);
            changes.push("Create an event: evento vacío sin correo");
        }
        const link = node(nodes, "send link meeting id");
        const oldContent = "\"content\": \"🎥 Link de la reunión: {{ $('Create an event').first().json.hangoutLink || $('Create an event').first().json.htmlLink }}\"";
        if (link.parameters.jsonBody.includes(oldContent)) {
            link.parameters.jsonBody = link.parameters.jsonBody.replace(oldContent,
                "\"content\": \"{{ ($('Create an event').first().json.hangoutLink || $('Create an event').first().json.htmlLink) ? '🎥 Link de la reunión: ' + ($('Create an event').first().json.hangoutLink || $('Create an event').first().json.htmlLink) : 'Un asesor le compartirá el enlace de la reunión antes de la hora.' }}\"");
            changes.push("send link meeting id: sin enlace avisa del asesor");
        } else if (!link.parameters.jsonBody.includes("Un asesor le compartirá")) {
            throw new Error("reuniones: send link meeting id cambió.");
        }
        const chunker = node(nodes, "RESPONSE_CHUNKER_FINAL");
        const platformBlock = "    if (normalized.includes(\"plataforma\")) {";
        if (!chunker.parameters.jsCode.includes(`${MARK}: línea del asesor`)) {
            if (!chunker.parameters.jsCode.includes(platformBlock)) throw new Error("reuniones: el troceador cambió.");
            chunker.parameters.jsCode = chunker.parameters.jsCode.replace(platformBlock,
                `    // ${MARK}: línea del asesor cuando no hay enlace (agendamiento sin correo).\n    if (normalized.includes("un asesor le compartira")) {\n      publicLines.push(line);\n      continue;\n    }\n\n` + platformBlock);
            changes.push("RESPONSE_CHUNKER_FINAL: conserva la línea del asesor");
        }
    }

    const parse = node(nodes, "BOT_PARSE_RESPONSE");
    if (!parse.parameters.jsCode.includes(MARK)) {
        if (parse.parameters.jsCode.split(SPAM_IF).length !== 2) throw new Error(`${label}: BOT_PARSE_RESPONSE cambió.`);
        parse.parameters.jsCode = parse.parameters.jsCode.replace(SPAM_IF, confirmationPatch);
        changes.push("BOT_PARSE_RESPONSE: confirmación sin promesas de correo");
    }

    const chunker = node(nodes, "RESPONSE_CHUNKER_FINAL");
    const orphan = "    if (salida.length && cabe && esSoloVinietas(actual)) {";
    if (!chunker.parameters.jsCode.includes(`${MARK}: lista con su introducción`)) {
        if (!chunker.parameters.jsCode.includes(orphan)) throw new Error(`${label}: pegarVinietasHuerfanas cambió.`);
        chunker.parameters.jsCode = chunker.parameters.jsCode.replace(orphan,
            `    // ${MARK}: lista con su introducción. Una lista que sigue a «…por favor:» va\n    // siempre en el mismo mensaje, mida lo que mida (datos pedidos juntos).\n    const previa = salida.length ? String(salida[salida.length - 1]).trim() : "";\n    if (salida.length && (cabe || previa.slice(-1) === ":") && esSoloVinietas(actual)) {`);
        changes.push("RESPONSE_CHUNKER_FINAL: lista con su introducción");
    }

    const appointment = node(nodes, "create new appointment");
    const metadata = appointment.parameters.fieldsUi.fieldValues.find((f) => f.fieldId === "metadata");
    if (!metadata) throw new Error(`${label}: create new appointment sin metadata.`);
    if (!metadata.fieldValue.includes("scheduling_mode")) {
        const source = label === "reuniones"
            ? "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.qualifying_metadata"
            : "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.qualifying_metadata";
        if (metadata.fieldValue !== `={{ ${source} }}`) throw new Error(`${label}: metadata cambió: ${metadata.fieldValue}`);
        metadata.fieldValue = `={{ Object.assign({}, ${source} || {}, { scheduling_mode: $('Variables').first().json.scheduling_mode || 'real' }) }}`;
        changes.push("create new appointment: metadata.scheduling_mode");
    }
    return changes;
};

const run = async (label) => {
    const id = WORKFLOWS[label];
    const before = await api("GET", `/workflows/${id}`);
    const nodes = structuredClone(before.nodes);
    const changes = patch(label, nodes);
    if (!changes.length) {
        console.log(`sin cambios: ${label}`);
        return;
    }
    console.log(`${label}: ${changes.length} cambio(s)\n  - ${changes.join("\n  - ")}`);
    if (!APPLY) return;
    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    await writeFile(path.join(BACKUP_DIR, `${label}_pre_scheduling_mode_${stamp}.json`), JSON.stringify(before, null, 2), "utf8");
    // PUT sin binaryMode/availableInMCP (incluirlos da 400; omitirlos los preserva, N8N_WORKFLOW.md §0).
    await api("PUT", `/workflows/${id}`, {
        name: before.name,
        nodes,
        connections: before.connections,
        settings: {
            ...(before.settings?.timezone ? { timezone: before.settings.timezone } : {}),
            executionOrder: "v1",
            errorWorkflow: before.settings?.errorWorkflow ?? TECHNICAL_SUPPORT_ID,
        },
    });
    let after = await api("GET", `/workflows/${id}`);
    const activeHasMark = (wf) => JSON.stringify((wf.activeVersion?.nodes) ?? wf.nodes).includes(MARK);
    if (after.active && !activeHasMark(after)) {
        await api("POST", `/workflows/${id}/activate`);
        after = await api("GET", `/workflows/${id}`);
    }
    const ok = JSON.stringify(after.nodes).includes(MARK) && activeHasMark(after) && after.active === before.active;
    console.log(ok ? `OK ${label}: aplicado y activo` : `FALLA ${label}: revisa el respaldo en ${BACKUP_DIR}`);
    if (!ok) process.exitCode = 1;
};

for (const label of only ? [only] : Object.keys(WORKFLOWS)) {
    await run(label);
}
