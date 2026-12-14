// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-23). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");
const apiBase = "https://n8n-padre.simpliaconsulting.com/api/v1/workflows";
const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3" },
];
const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");

const api = async (method, id, payload) => {
    const response = await fetch(`${apiBase}/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${text.slice(0, 200)}`);
    return JSON.parse(text);
};

const patchWorkflow = (workflow) => {
    const resolve = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolve, "Resolve Business missing");
    if (!resolve.parameters.query.includes("oca.bot_delivery_mode")) {
        resolve.parameters.query = resolve.parameters.query.replace(
            "  oca.organization_id,\n",
            "  oca.organization_id,\n  oca.bot_delivery_mode,\n",
        );
    }

    let gate = workflow.nodes.find((node) => node.name === "DURABLE_DELIVERY_SOURCE");
    if (!gate) {
        const variables = workflow.nodes.find((node) => node.name === "Variables");
        assert(variables, "Variables missing");
        gate = {
            parameters: {
                conditions: {
                    options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
                    conditions: [{
                        id: "durable-delivery-source",
                        leftValue: "={{ $('Resolve Business').first().json.bot_delivery_mode !== 'durable' || Boolean($('Webhook').first().json.headers?.['x-simplia-delivery-id']) }}",
                        rightValue: "",
                        operator: { type: "boolean", operation: "true", singleValue: true },
                    }],
                    combinator: "and",
                },
                options: {},
            },
            type: "n8n-nodes-base.if",
            typeVersion: 2.2,
            position: [variables.position[0] - 240, variables.position[1]],
            id: crypto.randomUUID(),
            name: "DURABLE_DELIVERY_SOURCE",
        };
        workflow.nodes.push(gate);
    }

    workflow.connections["VERIFY_CHATWOOT_SIGNATURE"] = {
        main: [[{ node: "DURABLE_DELIVERY_SOURCE", type: "main", index: 0 }]],
    };
    workflow.connections["DURABLE_DELIVERY_SOURCE"] = {
        main: [[{ node: "Variables", type: "main", index: 0 }], []],
    };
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
        join("scripts/.n8n_backups", `${target.name}_pre_durable_delivery_gate_${Date.now()}.json`),
        JSON.stringify(remote, null, 2),
    );
    patchWorkflow(remote);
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
    assert(verified.nodes.some((node) => node.name === "DURABLE_DELIVERY_SOURCE"));
    assert(verified.nodes.find((node) => node.name === "Resolve Business").parameters.query.includes("oca.bot_delivery_mode"));
    assert.equal(verified.connections.VERIFY_CHATWOOT_SIGNATURE.main[0][0].node, "DURABLE_DELIVERY_SOURCE");
    console.log(`${target.name}: compuerta durable desplegada y activa`);
}

