/**
 * deleteForeignSimpliaWebhooks (incidente 2026-10-27): borra solo los webhooks
 * de SimpliaLeads con el token de OTRO negocio; nunca los del negocio actual ni
 * los ajenos a SimpliaLeads.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { deleteForeignSimpliaWebhooks } = jiti("../../supabase/functions/_shared/chatwoot-webhooks.ts");

const SYNC = "https://example.supabase.co/functions/v1/chatwoot-label-webhook";
const BOT = "https://n8n.example.com/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be";

const webhooks = [
    { id: 1, url: `${SYNC}?integration=old-token` },
    { id: 2, url: `${BOT}?integration=old-token` },
    { id: 3, url: `${SYNC}?integration=current-token` },
    { id: 4, url: "https://zapier.example.com/hook?integration=old-token" },
    { id: 5, url: SYNC },
];

const run = async () => {
    const deletedIds = [];
    globalThis.fetch = async (url, init = {}) => {
        if (init.method === "DELETE") {
            deletedIds.push(Number(String(url).split("/").pop()));
            return new Response(null, { status: 200 });
        }
        return new Response(JSON.stringify({ payload: { webhooks } }), { status: 200 });
    };
    const deleted = await deleteForeignSimpliaWebhooks("https://cw.example.com", 1, "token", [SYNC, BOT], "current-token");
    assert.equal(deleted, 2);
    assert.deepEqual(deletedIds.sort(), [1, 2]);

    deletedIds.length = 0;
    assert.equal(await deleteForeignSimpliaWebhooks("https://cw.example.com", 1, "token", [SYNC, BOT], ""), 0);
    assert.deepEqual(deletedIds, []);
    console.log("ok - only another business's SimpliaLeads webhooks are removed");
};

run().catch((error) => {
    console.error("not ok - deleteForeignSimpliaWebhooks", error);
    process.exitCode = 1;
});
