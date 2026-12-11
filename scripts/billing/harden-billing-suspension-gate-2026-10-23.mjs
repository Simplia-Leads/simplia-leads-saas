// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-23). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

const workflowFiles = [
    "n8n/workflows/citas.json",
    "n8n/workflows/reuniones.json",
];

const statusProjection = `  (select s.status
     from public.organization_subscriptions s
    where s.organization_id = oca.organization_id
    order by s.updated_at desc
    limit 1) as subscription_status,
  public.can_run_organization_automation(oca.organization_id) as billing_automation_allowed,`;

const gateNode = (workflowName) => ({
    id: `billing-automation-gate-${workflowName}`,
    name: "BILLING_AUTOMATION_ALLOWED",
    notes: "Corta el bot antes de cualquier respuesta o integración cuando la suscripción está suspendida/cancelada. SL-PMO-007.",
    parameters: {
        conditions: {
            combinator: "and",
            conditions: [{
                id: `billing-automation-allowed-${workflowName}`,
                leftValue: "={{ $json.billing_automation_allowed }}",
                operator: { operation: "true", singleValue: true, type: "boolean" },
                rightValue: "",
            }],
            options: {
                caseSensitive: true,
                leftValue: "",
                typeValidation: "strict",
                version: 2,
            },
        },
        options: {},
    },
    position: [656, workflowName === "citas" ? 2800 : 3152],
    type: "n8n-nodes-base.if",
    typeVersion: 2.3,
});

const blockedNode = (workflowName) => ({
    id: `billing-automation-blocked-${workflowName}`,
    name: "SUBSCRIPTION_AUTOMATION_BLOCKED",
    notes: "Fin deliberado y auditable. No responde, no marca la conversación y no llama OpenAI, correo, calendario ni Meta.",
    parameters: {
        jsCode: `// SL-PMO-007: una suscripción suspendida/cancelada conserva el historial\n// en Chatwoot, pero no ejecuta ninguna automatización del negocio.\nreturn [{ json: {\n  blocked: true,\n  reason: 'subscription_suspended',\n  organization_id: String($json.organization_id || ''),\n  project_id: String($json.project_id || ''),\n  subscription_status: String($json.subscription_status || 'missing'),\n  stopped_at: new Date().toISOString(),\n} }];`,
    },
    position: [880, workflowName === "citas" ? 2992 : 3344],
    type: "n8n-nodes-base.code",
    typeVersion: 2,
});

for (const file of workflowFiles) {
    const workflowName = file.includes("citas") ? "citas" : "reuniones";
    const workflow = JSON.parse(await readFile(file, "utf8"));
    const resolveNode = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolveNode, `${workflowName}: falta Resolve Business`);
    assert(!workflow.nodes.some((node) => node.name === "BILLING_AUTOMATION_ALLOWED"), `${workflowName}: gate ya existe`);
    assert(!resolveNode.parameters.query.includes("billing_automation_allowed"), `${workflowName}: proyección ya existe`);

    const planTierLine = "  public.organization_plan_tier(oca.organization_id) as plan_tier,";
    assert(resolveNode.parameters.query.includes(planTierLine), `${workflowName}: no se encontró el ancla SQL`);
    resolveNode.parameters.query = resolveNode.parameters.query.replace(
        planTierLine,
        `${planTierLine}\n${statusProjection}`,
    );

    const resolvedConnection = workflow.connections.BUSINESS_RESOLVED_GATE?.main?.[0]?.[0];
    assert.equal(resolvedConnection?.node, "VERIFY_CHATWOOT_SIGNATURE", `${workflowName}: conexión inicial inesperada`);
    resolvedConnection.node = "BILLING_AUTOMATION_ALLOWED";

    workflow.nodes.push(gateNode(workflowName), blockedNode(workflowName));
    workflow.connections.BILLING_AUTOMATION_ALLOWED = {
        main: [
            [{ index: 0, node: "VERIFY_CHATWOOT_SIGNATURE", type: "main" }],
            [{ index: 0, node: "SUBSCRIPTION_AUTOMATION_BLOCKED", type: "main" }],
        ],
    };
    workflow.connections.SUBSCRIPTION_AUTOMATION_BLOCKED = { main: [[]] };

    await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
    console.log(`${workflowName}: billing automation gate added`);
}
