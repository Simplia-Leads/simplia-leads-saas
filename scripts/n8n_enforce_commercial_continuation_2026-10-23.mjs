// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-23). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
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

    const marker = "// CONVERSATION_CONTINUITY_INVARIANT_2026_10_23";
    if (!parser.parameters.jsCode.includes(marker)) {
        const legacyMarker = "// COMMERCIAL_CONTINUATION_2026_10_23";
        const anchor = "// QUALIFIED_ANNOUNCE_2026_10_14";
        const source = parser.parameters.jsCode;
        const anchorAt = source.indexOf(anchor);
        assert(anchorAt >= 0, "commercial continuation anchor missing");
        const replaceAt = source.indexOf(legacyMarker);
        const block = `${marker}: ningún turno conversacional no terminal queda sin siguiente paso.\n` +
`// La prioridad es: pregunta/dato exacto del runtime, pregunta interactiva ya\n` +
`// producida por el flujo y, solo como red de seguridad, CTA del objetivo real.\n` +
`{\n` +
`  const turnText = String(nodeJson('Message & Date').message || '').normalize('NFD')\n` +
`    .replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();\n` +
`  const lastQuestionAt = output.lastIndexOf('?');\n` +
`  const afterLastQuestion = lastQuestionAt >= 0 ? output.slice(lastQuestionAt + 1).trim() : '';\n` +
`  const optionTail = Boolean(afterLastQuestion) && afterLastQuestion.split(/\\n/)\n` +
`    .filter(Boolean).every((line) => /^[•\\-*·✅🔹🔸\\d.)\\s]+\\p{L}/u.test(line.trim()));\n` +
`  const outputRequestsReply = lastQuestionAt >= 0 && (!afterLastQuestion || optionTail)\n` +
`    || /\\b(?:responda|indique|indíqueme|comparta|seleccione|elija|escriba)\\b[^.!?]{0,180}[.!]?[\\s\\p{Extended_Pictographic}️]*$/iu.test(output);\n` +
`  const flowAlreadyContinues = Boolean(runtime.question || runtime.field) || outputRequestsReply;\n` +
`  const terminalTurn = runtime.status === 'handoff' || runtime.status === 'disqualified'\n` +
`    || ['handoff', 'handoff_pending', 'disqualified'].includes(String(runtime.action || ''))\n` +
`    || runtime.reason === 'booked'\n` +
`    || /\\b(?:cancel\\w*|anul\\w*|reprogram\\w*|elimin\\w*|dar de baja)\\b/.test(turnText)\n` +
`    || /^(?:no|no gracias|ahora no|despues|después|prefiero no)\\b/.test(turnText)\n` +
`    || /(?:ha sido registrad[ao]|ha sido agendad[ao]|qued[oó] (?:agendad|registrad|confirmad))/i.test(output);\n` +
`  const conversationalTurn = runtime.stage === 'enforce' || runtime.stage === 'off';\n` +
`  if (conversationalTurn && !flowAlreadyContinues && !terminalTurn) {\n` +
`    const objective = String(runtime.objective || '${fallbackObjective}');\n` +
`    const noun = objective === 'appointments' ? 'cita' : 'reunión';\n` +
`    output = output.replace(/(?:\\\\n|\\s)+$/g, '').trim();\n` +
`    if (!/[\\p{L}\\d]/u.test(output)) output = 'Con gusto le ayudo con eso.';\n` +
`    output += runtime.action === 'ready_to_book'\n` +
`      ? '\\n\\n¿Desea que revisemos los horarios disponibles para coordinar una ' + noun + '?'\n` +
`      : '\\n\\n¿Desea que avancemos para coordinar una ' + noun + '?';\n` +
`  }\n` +
`}\n`;
        parser.parameters.jsCode = replaceAt >= 0
            ? `${source.slice(0, replaceAt)}${block}${source.slice(anchorAt)}`
            : source.replace(anchor, `${block}${anchor}`);
    }
    parser.parameters.jsCode = parser.parameters.jsCode.replace(
        "const flowAlreadyContinues = Boolean(runtime.question || runtime.field) || outputRequestsReply;",
        "const flowAlreadyContinues = Boolean(runtime.question || runtime.field)\n"
        + "    || Boolean(runtime.action === 'welcome_answer' && welcomePartsNow.request) || outputRequestsReply;",
    );

    request.parameters.jsCode = request.parameters.jsCode.replace(
        "el runtime decidirá cuándo mostrar la siguiente pregunta configurada.",
        "el sistema añadirá automáticamente la siguiente pregunta configurada o el CTA de agendamiento.",
    );

    const promptMarker = "CONTINUITY_PROMPT_2026_10_23";
    if (!request.parameters.jsCode.includes(promptMarker)) {
        const ctaPattern = /const ctaLine = runtime\.reason !== 'booked'[\s\S]*?\? 'Después de responder,[\s\S]*?\.' : '';/;
        assert(ctaPattern.test(request.parameters.jsCode), "commercial continuation prompt missing");
        const noun = fallbackObjective === "appointments" ? "cita" : "reunión";
        request.parameters.jsCode = request.parameters.jsCode.replace(ctaPattern,
            `// ${promptMarker}: el modelo ayuda a continuar, pero BOT_PARSE_RESPONSE garantiza el contrato.\n` +
            `const ctaLine = runtime.reason !== 'booked' && runtime.status !== 'handoff'\n` +
            `  && runtime.status !== 'disqualified' && !runtime.question && !runtime.field\n` +
            `  ? 'Toda respuesta no terminal debe dejar una continuación útil hacia el objetivo comercial. ` +
            `Si no hay una pregunta o dato controlado por el sistema, cierre con una sola pregunta natural para avanzar hacia una ${noun}. ` +
            `No insista si el cliente ya lo rechazó.' : '';`,
        );
    }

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
        ?.parameters?.jsCode?.includes("CONVERSATION_CONTINUITY_INVARIANT_2026_10_23"));
    console.log(`${target.name}: continuidad comercial desplegada y activa`);
}
