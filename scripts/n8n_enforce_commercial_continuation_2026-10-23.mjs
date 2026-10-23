import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const apiBase = "https://n8n-padre.simpliaconsulting.com/api/v1/workflows";
const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn", objective: "appointments" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3", objective: "meetings" },
];
const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");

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

const patchWorkflow = (workflow, fallbackObjective) => {
    const parser = workflow.nodes.find((node) => node.name === "BOT_PARSE_RESPONSE");
    const request = workflow.nodes.find((node) => node.name === "BOT_BUILD_REQUEST");
    assert(parser?.parameters?.jsCode, "BOT_PARSE_RESPONSE missing");
    assert(request?.parameters?.jsCode, "BOT_BUILD_REQUEST missing");

    const marker = "// COMMERCIAL_CONTINUATION_2026_10_23";
    if (!parser.parameters.jsCode.includes(marker)) {
        const anchor = "// QUALIFIED_ANNOUNCE_2026_10_14";
        assert(parser.parameters.jsCode.includes(anchor), "commercial continuation anchor missing");
        const block = `${marker}: una respuesta informativa nunca deja morir el flujo.\n` +
`// Si el runtime tiene pregunta o dato pendiente, las reglas anteriores ya los\n` +
`// añadieron. Si no, se agrega un CTA del objetivo real del workflow.\n` +
`{\n` +
`  const turnText = String(nodeJson('Message & Date').message || '').normalize('NFD')\n` +
`    .replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();\n` +
`  const informationalTurn = /[?¿]/.test(turnText)\n` +
`    || /^(?:que|cual|cuales|como|cuando|donde|por que|para que|quien|cuanto|tienen|ofrecen|venden|hacen)\\b/.test(turnText);\n` +
`  const continuationAction = runtime.stage === 'enforce'\n` +
`    ? ['answer_catalog', 'welcome_answer'].includes(runtime.action)\n` +
`    : informationalTurn && ['answer_catalog', 'welcome_answer', 'disabled'].includes(runtime.action);\n` +
`  const flowAlreadyContinues = Boolean(runtime.question || runtime.field)\n` +
`    || /[?¿][^?¿]*[?]?[\\s\\p{Extended_Pictographic}️]*$/u.test(output);\n` +
`  const terminalTurn = runtime.status === 'handoff' || runtime.status === 'disqualified'\n` +
`    || runtime.reason === 'booked'\n` +
`    || /\\b(?:cancel\\w*|anul\\w*|reprogram\\w*|elimin\\w*|dar de baja)\\b/.test(turnText)\n` +
`    || /(?:ha sido registrad[ao]|ha sido agendad[ao]|qued[oó] (?:agendad|registrad|confirmad))/i.test(output);\n` +
`  if (continuationAction && !flowAlreadyContinues && !terminalTurn) {\n` +
`    const objective = String(runtime.objective || '${fallbackObjective}');\n` +
`    const noun = objective === 'appointments' ? 'cita' : 'reunión';\n` +
`    output = output.replace(/(?:\\\\n|\\s)+$/g, '').trim();\n` +
`    if (!/[\\p{L}\\d]/u.test(output)) output = 'Con gusto le ayudo con eso.';\n` +
`    output += '\\n\\n¿Desea que avancemos para coordinar una ' + noun + '?';\n` +
`  }\n` +
`}\n`;
        parser.parameters.jsCode = parser.parameters.jsCode.replace(anchor, `${block}${anchor}`);
    }

    request.parameters.jsCode = request.parameters.jsCode.replace(
        "el runtime decidirá cuándo mostrar la siguiente pregunta configurada.",
        "el sistema añadirá automáticamente la siguiente pregunta configurada o el CTA de agendamiento.",
    );

    return workflow;
};

for (const target of targets) {
    const file = `n8n/workflows/${target.name}.json`;
    if (writeLocal) {
        const local = patchWorkflow(JSON.parse(await readFile(file, "utf8")), target.objective);
        await writeFile(file, `${JSON.stringify(local, null, 2)}\n`);
        console.log(`${target.name}: inventario local actualizado`);
    }

    if (!apply) continue;
    const remote = await api("GET", target.id);
    assert(remote.active, `${target.name}: workflow inactive`);
    await mkdir("scripts/.n8n_backups", { recursive: true });
    await writeFile(
        join("scripts/.n8n_backups", `${target.name}_pre_commercial_continuation_${Date.now()}.json`),
        JSON.stringify(remote, null, 2),
    );
    patchWorkflow(remote, target.objective);
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, {
        name: remote.name,
        nodes: remote.nodes,
        connections: remote.connections,
        settings,
    });
    const verified = await api("GET", target.id);
    assert(verified.active, `${target.name}: workflow inactive after update`);
    assert(verified.nodes.find((node) => node.name === "BOT_PARSE_RESPONSE")
        ?.parameters?.jsCode?.includes("COMMERCIAL_CONTINUATION_2026_10_23"));
    console.log(`${target.name}: continuidad comercial desplegada y activa`);
}
