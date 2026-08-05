/**
 * Apunta `settings.errorWorkflow` de los workflows en producción al manejador de
 * errores común (`Technical Support Simplia Leads`).
 *
 * Por qué hace falta: ni `citas` ni `reuniones` tenían `errorWorkflow`, así que
 * cuando el bot fallaba **no se enteraba nadie**. El workflow de soporte existía
 * y estaba activo, pero no lo invocaba nadie.
 *
 * Los dos workflows del bot están EN VIVO (`active: true`), así que se sigue al
 * pie de la letra la receta de N8N_WORKFLOW.md §0:
 *   GET -> respaldo a disco -> PUT solo con { name, nodes, connections, settings }
 *   -> GET y comparar contra el respaldo.
 *
 * `settings` se envía SIN `binaryMode` ni `availableInMCP`: incluirlos da 400
 * ("must NOT have additional properties"), omitirlos los preserva. El script lo
 * comprueba después en vez de fiarse.
 *
 * Uso:
 *   N8N_API_TOKEN=... node scripts/n8n_set_error_workflow.mjs --dry-run
 *   N8N_API_TOKEN=... node scripts/n8n_set_error_workflow.mjs --apply
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { TECHNICAL_SUPPORT_WORKFLOW_ID } from "./n8n_followup_campaigns_workflow.mjs";

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;

const TARGETS = [
    { label: "citas", id: "AxLLw9gXslVlv4Mn" },
    { label: "reuniones", id: "wPpki2jnvFZNInw3" },
];

const api = async (path, init = {}) => {
    const response = await fetch(`${BASE}/api/v1${path}`, {
        ...init,
        headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${init.method || "GET"} ${path} -> ${response.status}: ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : null;
};

/** Huella de lo que NO debe cambiar al tocar solo los settings. */
const fingerprint = (workflow) => ({
    nodes: workflow.nodes.length,
    disabled: workflow.nodes.filter((node) => node.disabled).length,
    connections: JSON.stringify(workflow.connections).length,
    active: workflow.active,
    binaryMode: workflow.settings?.binaryMode ?? null,
    availableInMCP: workflow.settings?.availableInMCP ?? null,
});

const main = async () => {
    if (!TOKEN) throw new Error("Falta N8N_API_TOKEN.");
    const apply = process.argv.includes("--apply");

    for (const target of TARGETS) {
        const before = await api(`/workflows/${target.id}`);
        const current = before.settings?.errorWorkflow ?? "(ninguno)";
        console.log(`\n[${target.label}] errorWorkflow actual: ${current} | active=${before.active} | ${before.nodes.length} nodos`);

        if (before.settings?.errorWorkflow === TECHNICAL_SUPPORT_WORKFLOW_ID) {
            console.log("  ya apunta al manejador común, no se toca.");
            continue;
        }
        if (!apply) {
            console.log(`  [dry-run] pasaría a ${TECHNICAL_SUPPORT_WORKFLOW_ID}.`);
            continue;
        }

        mkdirSync("scripts/.n8n_backups", { recursive: true });
        const backup = `scripts/.n8n_backups/${target.label}_${Date.now()}.json`;
        writeFileSync(backup, JSON.stringify(before, null, 2));
        console.log(`  respaldo en ${backup}`);

        await api(`/workflows/${target.id}`, {
            method: "PUT",
            body: JSON.stringify({
                name: before.name,
                nodes: before.nodes,
                connections: before.connections,
                settings: {
                    ...(before.settings?.timezone ? { timezone: before.settings.timezone } : {}),
                    executionOrder: "v1",
                    errorWorkflow: TECHNICAL_SUPPORT_WORKFLOW_ID,
                },
            }),
        });

        const after = await api(`/workflows/${target.id}`);
        const [a, b] = [fingerprint(before), fingerprint(after)];
        const same = JSON.stringify(a) === JSON.stringify(b);
        console.log(`  errorWorkflow -> ${after.settings?.errorWorkflow}`);
        console.log(`  intacto: ${same ? "SÍ" : "NO"}  ${JSON.stringify(b)}`);
        if (!same) {
            console.error(`  ANTES: ${JSON.stringify(a)}`);
            throw new Error(`[${target.label}] el PUT cambió algo más que los settings. Restaura desde ${backup}.`);
        }
    }
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
