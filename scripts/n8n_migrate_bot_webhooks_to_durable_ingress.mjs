// Migrates every configured business from fire-and-forget Chatwoot -> n8n
// webhooks to the signed Supabase outbox. Dry-run by default; pass --apply.
// No URL containing an integration token and no secret is ever printed.
import crypto from "node:crypto";

const apply = process.argv.includes("--apply");
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRole) throw new Error("Faltan VITE_SUPABASE_URL/SUPABASE_SERVICE_ROLE");

const REST = `${supabaseUrl.replace(/\/$/, "")}/rest/v1`;
const headers = {
    apikey: serviceRole,
    Authorization: `Bearer ${serviceRole}`,
    "Content-Type": "application/json",
};
const directPaths = new Set([
    "/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be",
    "/webhook/d0a94982-0199-4cf8-9a10-fc517a470caa",
]);

const json = async (response, label) => {
    const text = await response.text();
    if (!response.ok) throw new Error(`${label}: HTTP ${response.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
};

const getSecret = async (organizationId, key) => json(await fetch(`${REST}/rpc/get_organization_secret`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_organization_id: organizationId, p_secret_key: key }),
}), `get secret ${key}`);

const setSecret = async (organizationId, key, value) => json(await fetch(`${REST}/rpc/set_organization_secret`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_organization_id: organizationId, p_secret_key: key, p_secret_value: value }),
}), `set secret ${key}`);

const accounts = await json(await fetch(
    `${REST}/organization_chatwoot_accounts?select=organization_id,chatwoot_base_url,chatwoot_account_id,webhook_route_token,bot_delivery_mode`,
    { headers },
), "list accounts");
const integrations = await json(await fetch(
    `${REST}/integration_project_ids?integration=eq.n8n&select=organization_id,metadata,updated_at&order=updated_at.desc`,
    { headers },
), "list n8n mappings");
const byOrganization = new Map();
for (const row of integrations || []) if (!byOrganization.has(row.organization_id)) byOrganization.set(row.organization_id, row);

let eligible = 0;
let migrated = 0;
const failures = [];
for (const account of accounts || []) {
    const mapping = byOrganization.get(account.organization_id);
    const objective = String(mapping?.metadata?.objective || "");
    if (!['appointments', 'meetings'].includes(objective)) continue;
    eligible += 1;

    try {

    const token = await getSecret(account.organization_id, "chatwoot_api_token");
    if (!token) throw new Error(`La organización ${account.organization_id} no tiene token de Chatwoot`);
    const base = String(account.chatwoot_base_url || "https://app.chatwoot.com").replace(/\/$/, "");
    const cwHeaders = { api_access_token: String(token), "Content-Type": "application/json" };
    const hooksPayload = await json(await fetch(
        `${base}/api/v1/accounts/${account.chatwoot_account_id}/webhooks`,
        { headers: cwHeaders },
    ), `list Chatwoot webhooks ${account.organization_id}`);
    const hooks = hooksPayload?.payload?.webhooks || [];
    const syncHook = hooks.find((hook) => {
        try {
            const url = new URL(hook.url);
            return url.hostname.endsWith(".supabase.co")
                && url.pathname.endsWith("/functions/v1/chatwoot-label-webhook")
                && url.searchParams.get("integration") === account.webhook_route_token;
        } catch { return false; }
    });
    if (!syncHook) throw new Error(`La organización ${account.organization_id} no tiene webhook de sincronización tenant-safe`);

    const direct = hooks.filter((hook) => {
        try {
            const url = new URL(hook.url);
            return url.hostname === "n8n-padre.simpliaconsulting.com" && directPaths.has(url.pathname);
        } catch { return false; }
    });
    console.log(`org ${account.organization_id}: objetivo=${objective}, directos=${direct.length}, modo=${account.bot_delivery_mode}${apply ? "" : " (dry-run)"}`);
    if (!apply) continue;

    let signingSecret = await getSecret(account.organization_id, "chatwoot_bot_webhook_secret");
    if (!signingSecret) {
        signingSecret = crypto.randomBytes(32).toString("hex");
        await setSecret(account.organization_id, "chatwoot_bot_webhook_secret", signingSecret);
    }
    for (const hook of direct) {
        await json(await fetch(
            `${base}/api/v1/accounts/${account.chatwoot_account_id}/webhooks/${hook.id}`,
            { method: "DELETE", headers: cwHeaders },
        ), `delete direct webhook ${hook.id}`);
    }

    await json(await fetch(
        `${REST}/organization_chatwoot_accounts?organization_id=eq.${encodeURIComponent(account.organization_id)}`,
        {
            method: "PATCH",
            headers: { ...headers, Prefer: "return=minimal" },
            body: JSON.stringify({ bot_delivery_mode: "durable" }),
        },
    ), `enable durable mode ${account.organization_id}`);
    migrated += 1;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Once both n8n workflows have DURABLE_DELIVERY_SOURCE, enabling the
        // mode is safe even while an old self-hosted Chatwoot is down: if it
        // returns later, its direct webhook lacks x-simplia-delivery-id and is
        // ignored; the signed sync webhook feeds the outbox. Physical cleanup
        // happens on the next reconnect.
        if (apply && /list Chatwoot webhooks .* HTTP 5\d\d/.test(message)) {
            let signingSecret = await getSecret(account.organization_id, "chatwoot_bot_webhook_secret");
            if (!signingSecret) {
                signingSecret = crypto.randomBytes(32).toString("hex");
                await setSecret(account.organization_id, "chatwoot_bot_webhook_secret", signingSecret);
            }
            await json(await fetch(
                `${REST}/organization_chatwoot_accounts?organization_id=eq.${encodeURIComponent(account.organization_id)}`,
                {
                    method: "PATCH",
                    headers: { ...headers, Prefer: "return=minimal" },
                    body: JSON.stringify({ bot_delivery_mode: "durable" }),
                },
            ), `enable durable mode while offline ${account.organization_id}`);
            migrated += 1;
            console.warn(`org ${account.organization_id}: modo durable activado; Chatwoot está offline y el webhook directo se retirará al reconectar.`);
            continue;
        }
        failures.push({ organizationId: account.organization_id, error: message });
        console.error(`org ${account.organization_id}: NO MIGRADA (${failures.at(-1).error})`);
    }
}

console.log(`${eligible} organización(es) elegibles; ${migrated} migrada(s)${apply ? "" : " (sin cambios)"}.`);
if (failures.length) {
    console.error(`${failures.length} organización(es) no accesibles; una reconexión futura las migra automáticamente.`);
    if (apply) process.exitCode = 2;
}

