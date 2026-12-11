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
    assert.match(delivery, /n8nBotWebhookBaseUrls\(\)\[row\.workflow_key\]/);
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
        assert.match(source, /Object\.values\(n8nBotWebhookBaseUrls\(\)\)/);
    }
});

test("el worker exige la llave de servicio comprobada, no un JWT que solo diga service_role", async () => {
    const worker = await read("supabase/functions/bot-delivery-worker/index.ts");
    // Fase 4 (2026-12-11): la llave exacta del entorno (también la sb_secret_… nueva) o una que Auth confirma.
    assert.match(worker, /\(await verifyServiceCaller\(req\)\)\.trusted/);
    assert.doesNotMatch(worker, /claims\.role|decodeJwtPayload|readJwtRole/);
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


// 2026-12-07: n8n perdió dos veces su propia base por ~2 minutos (sábado 12:32 UTC y domingo 00:02 UTC). Su cola
// descartó el trabajo antes del primer nodo. Un mensaje de cliente en ese momento quedaba `delivered` y sin respuesta.
test("un evento que n8n aceptó y nunca ejecutó se reentrega, sin responder dos veces", async () => {
    const [migration, delivery] = await Promise.all([
        read("supabase/migrations/20261207120000_bot_delivery_redeliver_unstarted.sql"),
        read("supabase/functions/_shared/bot-event-delivery.ts"),
    ]);
    const rescue = migration.slice(migration.indexOf("d.status = 'delivered'"), migration.indexOf("order by d.created_at"));
    assert.match(rescue, /d\.execution_claimed_at is null/, "BOT_DELIVERY_CLAIM nunca corrió");
    // BOT_DELIVERY_CLAIM sigue aunque falle: sin esta condición, un reclamo fallido con el mensaje respondido daría
    // una segunda respuesta.
    assert.match(rescue, /not exists \([\s\S]*cw\.messages_v2[\s\S]*message_direction = 'outgoing'[\s\S]*created_at_chatwoot > d\.delivered_at/);
    const minutes = Number(/delivered_at < now\(\) - interval '(\d+) minutes'/.exec(rescue)?.[1]);
    assert.ok(minutes >= 6, "más que la espera del asistente y su proceso");
    assert.match(rescue, /d\.created_at > now\(\) - interval '45 minutes'/, "una respuesta de horas después no sirve");
    assert.match(rescue, /d\.attempts < 4/, "como máximo 3 reentregas");
    // Lo de antes no se toca.
    assert.match(migration, /\(d\.status = 'pending' and d\.next_attempt_at <= now\(\)\)/);
    assert.match(migration, /\(d\.status = 'processing' and d\.lease_until < now\(\)\)/);
    assert.match(migration, /for update of d skip locked/);
    // El rastro sobrevive a la entrega: es la única señal de que n8n perdió una ejecución.
    const mark = /export const REDELIVERY_MARK = "([^"]+)"/.exec(delivery)?.[1];
    assert.ok(mark && migration.includes(`'${mark}'`), "la migración y el worker usan el mismo texto");
    assert.match(delivery, /last_error: row\.last_error === REDELIVERY_MARK \? REDELIVERY_MARK : null/);
    // Los nodos que la reentrega da por hecho siguen así en los dos flujos.
    for (const flow of ["citas", "reuniones"]) {
        const workflow = JSON.parse(await read(`n8n/workflows/${flow}.json`));
        const node = (name) => workflow.nodes.find((item) => item.name === name);
        assert.equal(node("Webhook").parameters.responseMode ?? "onReceived", "onReceived");
        assert.match(node("BOT_DELIVERY_CLAIM").parameters.query, /claim_bot_event_execution/);
        assert.equal(node("BOT_DELIVERY_CLAIM").onError, "continueRegularOutput", "si esto cambia, revisar la condición del mensaje saliente");
    }
});
