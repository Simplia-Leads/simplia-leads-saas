// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-27). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// El CTA «¿Desea que avancemos para coordinar una cita/reunión?» solo cuando la
// conversación no tiene otro siguiente paso (2026-10-27).
//
// Problema visto en vivo (VISIT360 Ecuador, reuniones, sin versión publicada):
// el modelo hacía las preguntas filtro («¿a qué región…? Puede ser la Costa…»)
// y como la respuesta no TERMINABA en «?», la red de seguridad del 2026-10-23
// creía que no preguntaba nada y añadía el CTA en cada turno.
//
// Ahora:
// - cualquier pregunta en la respuesta cuenta como siguiente paso (no solo la final);
// - si en la memoria hay una cita/reunión confirmada más reciente que su
//   cancelación, no se ofrece agendar otra vez.
//
// Uso: node scripts/n8n_continuity_only_when_idle_2026-10-27.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const apiBase = "https://n8n-padre.simpliaconsulting.com/api/v1/workflows";
const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3" },
];
const MARKER = "CONTINUITY_ONLY_WHEN_IDLE_2026_10_27";

const api = async (method, id, payload) => {
    const response = await fetch(`${apiBase}/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

const OLD_REQUESTS = "  const outputRequestsReply = lastQuestionAt >= 0 && (!afterLastQuestion || optionTail)\n";
const NEW_REQUESTS = `  // ${MARKER}: cualquier pregunta de la respuesta ya es un siguiente paso, aunque
  // después venga una aclaración («¿…? Esto nos ayudará…»).
  const outputRequestsReply = lastQuestionAt >= 0
`;
const OLD_TERMINAL = "    || runtime.reason === 'booked'\n";
const NEW_TERMINAL = "    || runtime.reason === 'booked'\n    || bookingOnRecord\n";
const SCAN_ANCHOR = "  const terminalTurn = runtime.status === 'handoff'";
const BOOKING_SCAN = `  // ${MARKER}: con una cita/reunión ya confirmada no se ofrece agendar otra.
  // La memoria llega de la más reciente a la más antigua; manda lo último que pasó.
  let bookingOnRecord = false;
  try {
    for (const item of $('BOT_LOAD_MEMORY').all()) {
      const memory = item.json?.message || {};
      if (memory.type !== 'ai') continue;
      const text = String(memory.data?.content || memory.content || '');
      if (/(?:marcad[ao] para cancelaci[oó]n|ha sido cancelad[ao]|fue cancelad[ao])/i.test(text)) break;
      if (/(?:ha sido agendad[ao]|ha sido registrad[ao] correctamente|se mantiene como estaba agendad[ao])/i.test(text)) {
        bookingOnRecord = true;
        break;
      }
    }
  } catch (_) { bookingOnRecord = false; }
`;

const patchParseResponse = (code) => {
    if (code.includes(MARKER)) return code;
    assert(code.includes("CONVERSATION_CONTINUITY_INVARIANT_2026_10_23"), "continuity block missing");
    assert.equal(code.split(OLD_REQUESTS).length, 2, "outputRequestsReply line not found exactly once");
    assert.equal(code.split(OLD_TERMINAL).length, 2, "booked terminal line not found exactly once");
    assert.equal(code.split(SCAN_ANCHOR).length, 2, "terminalTurn anchor not found exactly once");
    return code
        .replace(OLD_REQUESTS, NEW_REQUESTS)
        .replace(SCAN_ANCHOR, `${BOOKING_SCAN}${SCAN_ANCHOR}`)
        .replace(OLD_TERMINAL, NEW_TERMINAL);
};

const patchWorkflow = (workflow) => {
    const parser = workflow.nodes.find((node) => node.name === "BOT_PARSE_RESPONSE");
    assert(parser?.parameters?.jsCode, "BOT_PARSE_RESPONSE missing");
    parser.parameters.jsCode = patchParseResponse(parser.parameters.jsCode);
    return workflow;
};

for (const target of targets) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        const local = patchWorkflow(JSON.parse(await readFile(file, "utf8")));
        await writeFile(file, `${JSON.stringify(local, null, 2)}\n`);
        console.log(`${target.name}: inventario local actualizado`);
    }
    if (!apply) continue;
    const remote = await api("GET", target.id);
    assert(remote.active, `${target.name}: workflow inactive`);
    await mkdir("scripts/.n8n_backups", { recursive: true });
    await writeFile(
        join("scripts/.n8n_backups", `${target.name}_pre_continuity_idle_${Date.now()}.json`),
        JSON.stringify(remote, null, 2),
    );
    patchWorkflow(remote);
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
    const verified = await api("GET", target.id);
    assert(verified.active, `${target.name}: workflow inactive after update`);
    assert(verified.nodes.find((node) => node.name === "BOT_PARSE_RESPONSE")?.parameters?.jsCode?.includes(MARKER));
    console.log(`${target.name}: CTA solo cuando la conversación no tiene otro paso, desplegado y activo`);
}
