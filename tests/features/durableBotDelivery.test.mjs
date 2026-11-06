import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("la cola durable cubre citas y reuniones con deduplicación y reintento", async () => {
    const [migration, delivery] = await Promise.all([
        read("supabase/migrations/20261023170000_durable_bot_event_delivery.sql"),
        read("supabase/functions/_shared/bot-event-delivery.ts"),
    ]);
    assert.match(migration, /unique \(organization_id, chatwoot_message_id, workflow_key\)/i);
    assert.match(migration, /for update of d skip locked/i);
    assert.match(migration, /bot-event-delivery-retry/);
    assert.match(delivery, /N8N_BOT_WEBHOOK_BASE_URLS\[row\.workflow_key\]/);
    assert.match(delivery, /status: "pending"/);
    assert.match(delivery, /x-chatwoot-signature/);
});

test("el webhook firmado persiste antes de llamar n8n y excluye privados/salientes", async () => {
    const source = await read("supabase/functions/chatwoot-label-webhook/index.ts");
    assert.match(source, /eventName === "message_created"/);
    assert.match(source, /messageType === "incoming" \|\| messageType === "0"/);
    assert.match(source, /body\.private !== true/);
    const enqueueAt = source.indexOf('.from("bot_event_deliveries")');
    const drainAt = source.indexOf("drainBotEventDeliveries", enqueueAt);
    assert.ok(enqueueAt > 0 && drainAt > enqueueAt, "primero persiste y después intenta entregar");
});

test("las activaciones nuevas eliminan el webhook directo y habilitan durable", async () => {
    const [admin, onboarding] = await Promise.all([
        read("supabase/functions/organization-integrations-api/index.ts"),
        read("supabase/functions/onboarding-bre-api/index.ts"),
    ]);
    for (const source of [admin, onboarding]) {
        assert.match(source, /ensureBotDeliverySigningSecret/);
        assert.match(source, /bot_delivery_mode: "durable"/);
        assert.match(source, /Object\.values\(N8N_BOT_WEBHOOK_BASE_URLS\)/);
    }
});

test("el worker exige service_role del proyecto y no un JWT cualquiera", async () => {
    const worker = await read("supabase/functions/bot-delivery-worker/index.ts");
    assert.match(worker, /claims\.role === "service_role"/);
    assert.match(worker, /claims\.ref === projectRef \|\| issuer\.includes\(projectRef\)/);
});

test("citas y reuniones ignoran el webhook directo cuando el negocio ya usa la cola", async () => {
    for (const name of ["citas", "reuniones"]) {
        const workflow = JSON.parse(await read(`n8n/workflows/${name}.json`));
        assert.ok(workflow.nodes.some((node) => node.name === "DURABLE_DELIVERY_SOURCE"));
        assert.match(
            workflow.nodes.find((node) => node.name === "Resolve Business").parameters.query,
            /oca\.bot_delivery_mode/,
        );
        assert.equal(
            workflow.connections.VERIFY_CHATWOOT_SIGNATURE.main[0][0].node,
            "DURABLE_DELIVERY_SOURCE",
        );
        assert.equal(
            workflow.connections.DURABLE_DELIVERY_SOURCE.main[0][0].node,
            "BOT_DELIVERY_CLAIM",
        );
    }
});

test("un reintento de la cola no procesa dos veces el mismo mensaje", async () => {
    // QA por el chat, 2026-11-05: n8n tardó más de 15 s en aceptar, la cola reintentó y el cliente recibió dos respuestas.
    const migration = await read("supabase/migrations/20261105170000_bot_event_execution_claim.sql");
    assert.match(migration, /execution_claimed_at is null/);
    assert.match(migration, /revoke all on function public\.claim_bot_event_execution\(text\) from public, anon, authenticated/);
    for (const name of ["citas", "reuniones"]) {
        const workflow = JSON.parse(await read(`n8n/workflows/${name}.json`));
        const claim = workflow.nodes.find((node) => node.name === "BOT_DELIVERY_CLAIM");
        assert.match(claim.parameters.query, /public\.claim_bot_event_execution\(\$1::text\)/);
        assert.match(claim.parameters.options.queryReplacement, /x-simplia-delivery-id/);
        // Si la marca falla, el mensaje pasa: un duplicado es mejor que un cliente sin respuesta.
        assert.equal(claim.onError, "continueRegularOutput");
        assert.equal(workflow.connections.BOT_DELIVERY_CLAIM.main[0][0].node, "BOT_DELIVERY_FIRST_TIME");
        assert.equal(workflow.connections.BOT_DELIVERY_FIRST_TIME.main[0][0].node, "Variables");
        assert.equal((workflow.connections.BOT_DELIVERY_FIRST_TIME.main[1] ?? []).length, 0, "un duplicado termina aquí, sin responder");
        const gate = workflow.nodes.find((node) => node.name === "BOT_DELIVERY_FIRST_TIME");
        const condition = gate.parameters.conditions.conditions[0];
        assert.equal(condition.leftValue, "={{ $json.first_time !== false }}");
    }
});

