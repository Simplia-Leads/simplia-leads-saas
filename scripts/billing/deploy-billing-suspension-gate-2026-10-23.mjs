// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-23). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");
const base = "https://n8n-padre.simpliaconsulting.com/api/v1/workflows";
const targets = [
    { name: "citas", id: "AxLLw9gXslVlv4Mn" },
    { name: "reuniones", id: "wPpki2jnvFZNInw3" },
];

const api = async (method, id, payload) => {
    const response = await fetch(`${base}/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "content-type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const value = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${value.slice(0, 180)}`);
    return JSON.parse(value);
};

for (const target of targets) {
    const file = `n8n/workflows/${target.name}.json`;
    const local = JSON.parse(await readFile(file, "utf8"));
    const committed = JSON.parse(execFileSync("git", ["show", `HEAD:${file}`], { encoding: "utf8", maxBuffer: 1e8 }));
    const remote = await api("GET", target.id);
    assert(remote.active, `${target.name}: workflow inactive`);
    assert.equal(remote.nodes.length, committed.nodes.length, `${target.name}: live node count drifted from HEAD`);
    assert.equal(JSON.stringify(remote.connections), JSON.stringify(committed.connections), `${target.name}: live connections drifted from HEAD`);
    assert.equal(
        remote.nodes.find((node) => node.name === "Resolve Business")?.parameters?.query,
        committed.nodes.find((node) => node.name === "Resolve Business")?.parameters?.query,
        `${target.name}: live Resolve Business drifted from HEAD`,
    );
    console.log(`${target.name}: live workflow matches HEAD; patch is safe`);
    if (!process.argv.includes("--apply")) continue;

    await mkdir("scripts/.n8n_backups", { recursive: true });
    await writeFile(
        join("scripts/.n8n_backups", `${target.name}_pre_billing_suspension_gate_${Date.now()}.json`),
        JSON.stringify(remote, null, 2),
    );
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, {
        name: remote.name,
        nodes: local.nodes,
        connections: local.connections,
        settings,
    });

    const verified = await api("GET", target.id);
    assert.equal(verified.active, true, `${target.name}: workflow became inactive`);
    assert.equal(verified.nodes.length, local.nodes.length, `${target.name}: node count mismatch`);
    assert.equal(JSON.stringify(verified.connections), JSON.stringify(local.connections), `${target.name}: connections mismatch`);
    assert.match(
        verified.nodes.find((node) => node.name === "Resolve Business")?.parameters?.query ?? "",
        /can_run_organization_automation/,
    );
    assert(verified.nodes.some((node) => node.name === "BILLING_AUTOMATION_ALLOWED"));
    assert(verified.nodes.some((node) => node.name === "SUBSCRIPTION_AUTOMATION_BLOCKED"));
    console.log(`${target.name}: billing suspension gate applied and verified active`);
}
