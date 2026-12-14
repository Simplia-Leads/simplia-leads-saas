// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-28). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Reuniones sin correo/calendario: la reunión confirmada al cliente SÍ se guarda (2026-10-28).
//
// Visto en vivo (QA por el widget, VISIT360 / 360world, negocio de pago sin Google ni Microsoft
// conectados): el asistente confirmó «Su reunión ha sido registrada correctamente» y la tabla
// `scheduled_appointments` quedó vacía. El negocio no tenía NINGUNA reserva desde que existe el
// modo sin correo (§66, 2026-10-26).
//
// Causa: `EXTRACT_CONFIRMATION_TEMPLATE` de reuniones solo reconocía la confirmación si, además del
// ancla «su reunión ha sido registrada correctamente», traía «Plataforma: Google Meet» o «Invitación
// enviada a». En el modo `no_email`/`demo`, `BOT_PARSE_RESPONSE` quita justo esas dos líneas antes de
// guardar la respuesta en la memoria, así que el extractor leía una confirmación sin segunda marca,
// devolvía «plantilla no detectada» y `If6` cerraba la rama: la reunión se perdía en silencio después
// de habérsela confirmado al cliente (la misma clase del 2026-08-17, ejecución 11742).
//
// Arreglo: la línea estructurada «Reunión agendada: <aaaa-mm-dd> a las <hh:mm>» cuenta como segunda
// marca. El ancla se sigue exigiendo (una frase sola no basta: se puede hablar DE la confirmación sin
// estar confirmando) y la fecha con hora no aparece en una conversación normal. `is_template_valid`
// no se toca: ningún nodo lo lee (solo `If6`, que usa `has_confirmation_block`).
//
// Solo reuniones: citas no tiene esta exigencia (su ancla es otra y no pide Meet ni invitación).
// Uso: node scripts/n8n_meeting_no_email_extractor_2026-10-28.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const target = { name: "reuniones", id: "wPpki2jnvFZNInw3" };
export const MARKER = "MEETING_NO_EMAIL_BLOCK_2026_10_28";
export const OLD = `const hasConfirmationBlock =
  hasMeetingAnchor && (hasMeetPlatform || hasInvitationLabel);`;
export const NEW = `// ${MARKER}: sin correo ni calendario (§66) se quitan «Plataforma» e «Invitación enviada a», así que
// la fecha con hora de la plantilla es la segunda marca. Sin esto la reunión confirmada no se guardaba.
// normalizeText ya cambió los «:» por espacios: «reunion agendada 2026-10-29 a las 10 00».
const hasMeetingDateLine = /reunion agendada\\s+\\d{4}-\\d{2}-\\d{2} a las \\d{1,2}\\s\\d{2}/.test(normalizedLatestMessage);
const hasConfirmationBlock =
  hasMeetingAnchor && (hasMeetPlatform || hasInvitationLabel || hasMeetingDateLine);`;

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

export const patchWorkflow = (workflow) => {
    const node = workflow.nodes.find((n) => n.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    assert(node?.parameters?.jsCode, "EXTRACT_CONFIRMATION_TEMPLATE missing");
    const code = node.parameters.jsCode;
    if (code.includes(MARKER)) return workflow;
    assert.equal(code.split(OLD).length, 2, "la regla de detección cambió: revisar antes de parchear");
    node.parameters.jsCode = code.replace(OLD, () => NEW);
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_meeting_no_email_extractor_2026-10-28.mjs")) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
        console.log("reuniones: inventario local actualizado");
    }
    if (apply) {
        const remote = await api("GET", target.id);
        assert(remote.active, "reuniones: workflow inactive");
        await mkdir("scripts/.n8n_backups", { recursive: true });
        await writeFile(join("scripts/.n8n_backups", `reuniones_pre_meeting_no_email_extractor_${Date.now()}.json`), JSON.stringify(remote, null, 2));
        patchWorkflow(remote);
        const settings = { ...remote.settings };
        delete settings.binaryMode;
        delete settings.availableInMCP;
        await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
        const verified = await api("GET", target.id);
        assert(verified.active && verified.nodes.find((n) => n.name === "EXTRACT_CONFIRMATION_TEMPLATE")?.parameters?.jsCode?.includes(MARKER));
        console.log("reuniones: la reunión confirmada sin correo ya se guarda, desplegado y activo");
    }
}
