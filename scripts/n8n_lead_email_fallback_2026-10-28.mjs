// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// La reserva guarda el correo que el cliente dio aunque la confirmación no lo traiga (2026-10-28).
//
// Visto en el QA por el widget (VISIT360, sin Google ni Microsoft conectados): el cliente dio su correo,
// el motor lo guardó en `lead_request_values`, pero la fila de `scheduled_appointments` quedó con
// `email = NULL`. El extractor lee el correo de la CONFIRMACIÓN, y la plantilla de ese negocio no lleva
// la línea «Correo electrónico». No tener correo conectado no es motivo para perder el dato del lead:
// sirve para contactarlo, exportarlo y, si el negocio conecta su correo después, para notificarle.
//
// Arreglo: `Does that appointment already exist?` (la consulta que ya corre justo antes de crear la
// reserva) devuelve también `lead_email`, el último correo guardado por el motor para esa conversación,
// y `create new appointment` lo usa cuando la confirmación no trae uno. Si la confirmación sí lo trae,
// manda la confirmación (comportamiento de siempre).
//
// Citas y reuniones. Uso: node scripts/n8n_lead_email_fallback_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

// `conversationParam`: posición de la conversación en `queryReplacement` de cada workflow.
export const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn", conversationParam: 6, emailExpression: "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.email" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3", conversationParam: 5, emailExpression: "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output.email" },
];
export const MARKER = "lead_email";
const QUERY_TAIL = "  ) as ya_tiene_cita\nfrom slot_capacity, slot_count;";
const queryTail = (conversationParam) => `  ) as ya_tiene_cita,
  -- 2026-10-28: el correo que el motor guardó del lead (la confirmación puede no traerlo).
  (select nullif(trim(v.field_value #>> '{}'), '')
     from public.lead_request_values v
     join public.qualification_requests r on r.id = v.request_id
    where r.project_id = $2::text::uuid
      and r.conversation_id = nullif($${conversationParam}::text, '')
      and v.field_key = 'email'
    order by r.opened_at desc
    limit 1) as lead_email
from slot_capacity, slot_count;`;

const api = async (method, id, payload) => {
    const response = await fetch(`https://n8n-padre.simpliaconsulting.com/api/v1/workflows/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

export const patchWorkflow = (workflow, target) => {
    const query = workflow.nodes.find((n) => n.name === "Does that appointment already exist?");
    const create = workflow.nodes.find((n) => n.name === "create new appointment");
    assert(query?.parameters?.query && create?.parameters?.fieldsUi?.fieldValues, "nodos de la reserva no encontrados");
    if (query.parameters.query.includes(MARKER)) return workflow;
    assert.equal(query.parameters.query.split(QUERY_TAIL).length, 2, "cola de la consulta no encontrada exactamente una vez");
    query.parameters.query = query.parameters.query.replace(QUERY_TAIL, () => queryTail(target.conversationParam));
    const field = create.parameters.fieldsUi.fieldValues.find((item) => item.fieldId === "email");
    assert.equal(field?.fieldValue, `={{ ${target.emailExpression} }}`, "el campo email cambió: revisar antes de parchear");
    field.fieldValue = `={{ ${target.emailExpression} || $('Does that appointment already exist?').first().json.lead_email || null }}`;
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_lead_email_fallback_2026-10-28.mjs")) {
    for (const target of targets) {
        const file = `n8n/workflows/${target.name}.json`;
        if (writeLocal) {
            await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8")), target), null, 2)}\n`);
            console.log(`${target.name}: inventario local actualizado`);
        }
        if (apply) {
            const remote = await api("GET", target.id);
            assert(remote.active, `${target.name}: workflow inactive`);
            await mkdir("scripts/.n8n_backups", { recursive: true });
            await writeFile(join("scripts/.n8n_backups", `${target.name}_pre_lead_email_fallback_${Date.now()}.json`), JSON.stringify(remote, null, 2));
            patchWorkflow(remote, target);
            const settings = { ...remote.settings };
            delete settings.binaryMode;
            delete settings.availableInMCP;
            await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
            const verified = await api("GET", target.id);
            assert(verified.active && verified.nodes.find((n) => n.name === "Does that appointment already exist?")?.parameters?.query?.includes(MARKER));
            console.log(`${target.name}: correo del lead como respaldo, desplegado y activo`);
        }
    }
}
