// Chequeo de integridad de los secretos por organización (solo lectura).
// Detecta secretos de Vault con nombre org:<id>:<clave> sin fila de mapeo (huérfanos)
// y filas de mapeo cuyo secreto de Vault tiene el nombre de OTRA organización.
// Uso: SUPABASE_MGMT_TOKEN=... node scripts/check_organization_secrets_integrity.mjs
// Sale con código 1 si encuentra algo, para usarlo en revisiones antes de desplegar.
// No imprime valores de secretos, solo nombres e ids.

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || "imfgvtcqisknzuyzhsur";
const MGMT_TOKEN = process.env.SUPABASE_MGMT_TOKEN;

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

const orphans = await runSql(`
    select v.name, v.created_at
    from vault.secrets v
    where v.name like 'org:%'
      and not exists (select 1 from public.organization_integration_secrets s where s.vault_secret_id = v.id)
    order by v.created_at
`);

const mismatches = await runSql(`
    select s.organization_id, s.secret_key, v.name
    from public.organization_integration_secrets s
    join vault.secrets v on v.id = s.vault_secret_id
    where v.name not like 'org:' || s.organization_id::text || ':%'
`);

for (const row of orphans) console.log(`HUERFANO  ${row.name}  (creado ${row.created_at})`);
for (const row of mismatches) console.log(`DESAJUSTE org ${row.organization_id} clave ${row.secret_key} -> secreto llamado "${row.name}"`);

const total = orphans.length + mismatches.length;
console.log(total === 0 ? "OK: sin huérfanos ni desajustes" : `${total} problema(s) de integridad`);
if (total > 0) process.exitCode = 1;
