// Repunta los webhooks del bot en Chatwoot de cada negocio del dominio n8n de Railway al dominio nuevo.
// Uso: SUPABASE_MGMT_TOKEN=... node scripts/n8n_repoint_chatwoot_bot_webhooks.mjs [--apply]
// Sin --apply solo lista los cambios. La URL completa (con ?integration=) no se imprime.

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || "imfgvtcqisknzuyzhsur";
const MGMT_TOKEN = process.env.SUPABASE_MGMT_TOKEN;
const OLD_HOST = "primary-production-407f7.up.railway.app";
const NEW_HOST = "n8n-padre.simpliaconsulting.com";
const apply = process.argv.includes("--apply");

if (!MGMT_TOKEN) throw new Error("Falta SUPABASE_MGMT_TOKEN en el entorno");

async function runSql(query) {
    const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
        method: "POST",
        headers: { Authorization: `Bearer ${MGMT_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
    });
    if (!res.ok) throw new Error(`SQL HTTP ${res.status}`);
    return res.json();
}

const orgs = await runSql(`
    select oca.organization_id, oca.chatwoot_base_url, oca.chatwoot_account_id, ds.decrypted_secret as token
    from public.organization_chatwoot_accounts oca
    join public.organization_integration_secrets s
      on s.organization_id = oca.organization_id and s.secret_key = 'chatwoot_api_token'
    join vault.decrypted_secrets ds on ds.id = s.vault_secret_id
`);

async function chatwoot(org, path, init = {}) {
    const res = await fetch(`${org.chatwoot_base_url}/api/v1/accounts/${org.chatwoot_account_id}${path}`, {
        ...init,
        headers: { api_access_token: org.token, "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`Chatwoot HTTP ${res.status} en ${path} (org ${org.organization_id})`);
    return res.json();
}

let changed = 0;
const failures = [];
for (const org of orgs) {
    try {
        const list = await chatwoot(org, "/webhooks");
        const hooks = list.payload?.webhooks ?? [];
        for (const hook of hooks) {
            if (!String(hook.url ?? "").includes(OLD_HOST)) continue;
            const url = hook.url.replace(OLD_HOST, NEW_HOST);
            console.log(`org ${org.organization_id} webhook ${hook.id}: ${OLD_HOST} -> ${NEW_HOST}${apply ? "" : " (dry-run)"}`);
            if (apply) {
                await chatwoot(org, `/webhooks/${hook.id}`, { method: "PATCH", body: JSON.stringify({ webhook: { url } }) });
            }
            changed += 1;
        }
    } catch (error) {
        failures.push(error.message);
    }
}
console.log(`${changed} webhook(s) ${apply ? "actualizados" : "por actualizar"}`);
for (const message of failures) console.error(`FALLO: ${message}`);
if (failures.length) process.exitCode = 1;
