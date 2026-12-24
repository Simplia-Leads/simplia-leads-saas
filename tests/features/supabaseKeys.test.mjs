// Llaves nuevas de Supabase (Fase 4 del entorno de pruebas, 2026-12-11).
//
// Supabase retira las llaves antiguas (`anon` y `service_role`, que son JWT) y las reemplaza por
// `sb_publishable_…` y `sb_secret_…`, que no son JWT: van solo en `apikey`. Esta prueba cuida que:
//   - las funciones tomen su llave de _shared/supabase-keys.ts (la nueva si existe, si no la antigua) y nunca
//     lean SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY directo;
//   - los cron manden Vault `cron_service_key` (la llave nueva, en `apikey`) sin tocar horario ni encendido de
//     ningún job, y sin ella fallen con el motivo: desde el paso 9 de la Fase 4 no hay llave antigua de respaldo.
// Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md, «Fase 4 — Llaves nuevas de Supabase».
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

import { supabaseKeyHeaders as scriptKeyHeaders } from "../../scripts/lib/environment.mjs";

const jiti = createJiti(import.meta.url);
const {
    preferredNewKey,
    supabaseKeyHeaders,
    supabasePublicKey,
    supabaseServiceKey,
} = jiti("../../supabase/functions/_shared/supabase-keys.ts");

const envOf = (values) => ({ get: (name) => values[name] });
const LEGACY_SERVICE = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.firma";
const LEGACY_ANON = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.firma";
const SB_SECRET = "sb_secret_abcdefghijklmnopqrstuv";
const SB_PUBLISHABLE = "sb_publishable_abcdefghijklmnopqrstuv";

// ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────

test("preferredNewKey: «default», si no la primera; lo inválido o antiguo no cuenta", () => {
    assert.equal(preferredNewKey(JSON.stringify({ default: SB_SECRET, otra: "sb_secret_otra" })), SB_SECRET);
    assert.equal(preferredNewKey(JSON.stringify({ cron: "sb_secret_cron", web: "sb_secret_web" })), "sb_secret_cron");
    assert.equal(preferredNewKey(JSON.stringify({ default: "  ", web: ` ${SB_SECRET} ` })), SB_SECRET);
    assert.equal(preferredNewKey(SB_SECRET), SB_SECRET, "una llave suelta");
    assert.equal(preferredNewKey(LEGACY_SERVICE), "", "un JWT suelto no es una llave nueva");
    for (const raw of ["", undefined, null, "{roto", "[]", JSON.stringify(["sb_secret_x"]), "{}", JSON.stringify({ a: 1 })]) {
        assert.equal(preferredNewKey(raw), "", String(raw));
    }
});

test("la nueva gana si existe; sin ella, la antigua de siempre", () => {
    const both = envOf({
        SUPABASE_SERVICE_ROLE_KEY: LEGACY_SERVICE,
        SUPABASE_SECRET_KEYS: JSON.stringify({ default: SB_SECRET }),
        SUPABASE_ANON_KEY: LEGACY_ANON,
        SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: SB_PUBLISHABLE }),
    });
    assert.equal(supabaseServiceKey(both), SB_SECRET);
    assert.equal(supabasePublicKey(both), SB_PUBLISHABLE);

    const legacyOnly = envOf({ SUPABASE_SERVICE_ROLE_KEY: ` ${LEGACY_SERVICE} `, SUPABASE_ANON_KEY: LEGACY_ANON });
    assert.equal(supabaseServiceKey(legacyOnly), LEGACY_SERVICE);
    assert.equal(supabasePublicKey(legacyOnly), LEGACY_ANON);

    const newOnly = envOf({ SUPABASE_SECRET_KEYS: JSON.stringify({ default: SB_SECRET }), SUPABASE_PUBLISHABLE_KEYS: SB_PUBLISHABLE });
    assert.equal(supabaseServiceKey(newOnly), SB_SECRET);
    assert.equal(supabasePublicKey(newOnly), SB_PUBLISHABLE);

    assert.equal(supabaseServiceKey(envOf({})), "");
    assert.equal(supabasePublicKey(envOf({})), "");
});

test("encabezados: una llave nueva solo en apikey; una antigua en apikey y Authorization (función y scripts iguales)", () => {
    for (const helper of [supabaseKeyHeaders, scriptKeyHeaders]) {
        assert.deepEqual(helper(SB_SECRET), { apikey: SB_SECRET });
        assert.deepEqual(helper(SB_PUBLISHABLE), { apikey: SB_PUBLISHABLE });
        assert.deepEqual(helper(LEGACY_SERVICE), { apikey: LEGACY_SERVICE, Authorization: `Bearer ${LEGACY_SERVICE}` });
    }
});

// ── Guardas estáticas ────────────────────────────────────────────────────────────────────────────────

const functionsRoot = fileURLToPath(new URL("../../supabase/functions/", import.meta.url));
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : []);
const sources = walk(functionsRoot).map((file) => ({
    rel: relative(functionsRoot, file).split(sep).join("/"),
    code: readFileSync(file, "utf8"),
}));
// Leen las llaves del entorno por diseño: el helper de llaves y el que reconoce al cron.
const KEY_READERS = new Set(["_shared/supabase-keys.ts", "_shared/service-caller.ts"]);

test("ninguna función lee SUPABASE_SERVICE_ROLE_KEY ni SUPABASE_ANON_KEY directo: usa _shared/supabase-keys.ts", () => {
    const offenders = sources
        .filter(({ rel, code }) => !KEY_READERS.has(rel) && /\b(?:Deno\.env|env)\.get\(\s*["'`]SUPABASE_(?:SERVICE_ROLE_KEY|ANON_KEY|SECRET_KEYS|PUBLISHABLE_KEYS)["'`]/.test(code))
        .map(({ rel }) => rel);
    assert.deepEqual(offenders, [], "con las llaves antiguas apagadas, esa lectura queda vacía o no abre nada");
});

test("una función que se llama a otra a mano manda la llave con supabaseKeyHeaders", () => {
    const offenders = [];
    for (const { rel, code } of sources) {
        for (const match of code.matchAll(/fetch\(`\$\{supabaseUrl\}\/functions\/v1\/[a-z-]+`,\s*\{[\s\S]{0,400}?\}\s*\)/g)) {
            if (!match[0].includes("supabaseKeyHeaders(")) offenders.push(`${rel}: ${match[0].slice(0, 80)}`);
        }
    }
    assert.deepEqual(offenders, []);
});

// ── Los cron, en PGlite ──────────────────────────────────────────────────────────────────────────────

const readMigration = (name) => readFileSync(fileURLToPath(new URL(`../../supabase/migrations/${name}`, import.meta.url)), "utf8");
const MIGRATION = readMigration("20261211120000_cron_service_key.sql");
// Paso 9 de la Fase 4: cron_service_headers() sin la llave antigua de respaldo.
const NO_FALLBACK_MIGRATION = readMigration("20261224130000_cron_service_headers_sin_respaldo.sql");
const JOBS = [...MIGRATION.matchAll(/^\s*\('([a-z0-9-]+)', '([a-z0-9-]+)', '([^']*)'::jsonb, (\d+), '([a-z_]+)'\)/gm)]
    .map(([, jobname, slug, body, timeout, legacySecret]) => ({ jobname, slug, body: JSON.parse(body), timeout: Number(timeout), legacySecret }));

const PROJECT_URL = "https://stagingfakeref000000.supabase.co";
const CRON_VAULT_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.cron";
const PROVIDER_VAULT_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.proveedores";
const NO_KEY = /Falta Vault secret cron_service_key/;

const STUBS = `
create role anon; create role authenticated; create role service_role;
create schema vault;
create table vault.decrypted_secrets (name text not null, decrypted_secret text, created_at timestamptz not null default now());
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text not null, schedule text not null, command text not null,
    active boolean not null default true, username text not null default 'postgres');
-- Las mismas firmas que pg_cron.
create function cron.alter_job(job_id bigint, schedule text default null, command text default null,
    database text default null, username text default null, active boolean default null)
returns void language sql as $$
    update cron.job set schedule = coalesce(alter_job.schedule, cron.job.schedule),
        command = coalesce(alter_job.command, cron.job.command), active = coalesce(alter_job.active, cron.job.active)
     where jobid = alter_job.job_id
$$;
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values (job_name, schedule, command) returning jobid
$$;
create function cron.unschedule(job_id bigint) returns boolean language sql as $$
    delete from cron.job where jobid = job_id returning true
$$;
create schema net;
create table net.calls (id bigserial primary key, url text, headers jsonb, body jsonb, timeout_milliseconds integer);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
    timeout_milliseconds integer default 5000)
returns bigint language sql as $$
    insert into net.calls (url, headers, body, timeout_milliseconds) values (url, headers, body, timeout_milliseconds) returning id
$$;`;

const MISSING_JOB = "provider-status-chatwoot";

const freshDatabase = async () => {
    const db = new PGlite();
    await db.exec(STUBS);
    for (const [index, job] of JOBS.entries()) {
        if (job.jobname === MISSING_JOB) continue;
        await db.query(
            "insert into cron.job (jobname, schedule, command, active) values ($1, $2, $3, $4)",
            [job.jobname, `${index} * * * *`, `select 'comando viejo de ${job.jobname}'`, index % 3 !== 0],
        );
    }
    return db;
};

/** Una base vacía con las dos migraciones, en orden: lo que queda vivo en los dos entornos. */
const migratedDatabase = async () => {
    const db = await freshDatabase();
    await db.exec(MIGRATION);
    await db.exec(NO_FALLBACK_MIGRATION);
    return db;
};

const setSecret = (db, name, value) => db.query("insert into vault.decrypted_secrets (name, decrypted_secret) values ($1, $2)", [name, value]);

/** Corre el comando de cada job y devuelve lo que habría mandado pg_net, por job. */
const fire = async (db) => {
    await db.exec("truncate net.calls");
    const jobs = (await db.query("select jobname, command from cron.job order by jobid")).rows;
    const calls = {};
    for (const { jobname, command } of jobs) {
        await db.exec(command);
        calls[jobname] = (await db.query("select url, headers, body, timeout_milliseconds from net.calls order by id desc limit 1")).rows[0];
    }
    return calls;
};

const jobRows = async (db) => (await db.query("select jobid, jobname, schedule, active, command from cron.job order by jobid")).rows;

test("la migración lee los 19 jobs HTTP vivos y cambia solo el comando: horario y encendido intactos", async () => {
    assert.equal(JOBS.length, 19);
    const db = await freshDatabase();
    try {
        const before = (await db.query("select jobid, jobname, schedule, active from cron.job order by jobid")).rows;
        await db.exec(MIGRATION);
        const after = await jobRows(db);
        assert.deepEqual(after.map(({ command: _command, ...rest }) => rest), before);
        assert.ok(!after.some((job) => job.jobname === MISSING_JOB), "un job que no existe no se crea aquí");
        for (const job of after) {
            const expected = JOBS.find((item) => item.jobname === job.jobname);
            assert.match(job.command, new RegExp(`/functions/v1/${expected.slug}'`), job.jobname);
            assert.match(job.command, new RegExp(`public\\.cron_service_headers\\('${expected.legacySecret}'\\)`), job.jobname);
        }
        // Repetirla no cambia nada (en pruebas se aplica sobre una base vacía y puede repetirse).
        await db.exec(MIGRATION);
        assert.deepEqual(await jobRows(db), after);
        // La de sin respaldo no toca ningún job: los comandos vivos siguen llamando a la misma firma.
        await db.exec(NO_FALLBACK_MIGRATION);
        assert.deepEqual(await jobRows(db), after);
    } finally {
        await db.close();
    }
});

test("con cron_service_key = sb_secret_…, todos la mandan solo en apikey; con un JWT, en Authorization", async () => {
    const db = await migratedDatabase();
    try {
        await setSecret(db, "chatwoot_sync_project_url", PROJECT_URL);
        await setSecret(db, "cron_service_key", SB_SECRET);
        await db.query("select public.schedule_provider_status_cron()");
        let calls = await fire(db);
        assert.equal(Object.keys(calls).length, 19);
        for (const job of JOBS) {
            const call = calls[job.jobname];
            assert.equal(call.url, `${PROJECT_URL}/functions/v1/${job.slug}`, job.jobname);
            assert.deepEqual(call.headers, { "Content-Type": "application/json", apikey: SB_SECRET }, job.jobname);
            assert.deepEqual(call.body, job.body, job.jobname);
            assert.equal(call.timeout_milliseconds, job.timeout, job.jobname);
        }

        // La más reciente manda; una llave antigua en cron_service_key también sirve (va en Authorization).
        await db.query(
            "insert into vault.decrypted_secrets (name, decrypted_secret, created_at) values ('cron_service_key', $1, now() + interval '1 minute')",
            [CRON_VAULT_JWT],
        );
        calls = await fire(db);
        for (const job of JOBS) {
            assert.deepEqual(calls[job.jobname].headers, { "Content-Type": "application/json", Authorization: `Bearer ${CRON_VAULT_JWT}` }, job.jobname);
        }
    } finally {
        await db.close();
    }
});

test("sin cron_service_key cada cron falla con el motivo y no manda nada, aunque Vault tenga las llaves antiguas", async () => {
    const db = await migratedDatabase();
    try {
        await setSecret(db, "chatwoot_sync_project_url", PROJECT_URL);
        await setSecret(db, "chatwoot_sync_jwt", CRON_VAULT_JWT);
        await setSecret(db, "provider_status_cron_jwt", PROVIDER_VAULT_JWT);
        await assert.rejects(db.query("select public.schedule_provider_status_cron()"), /cron_service_key/);
        const jobs = (await db.query("select jobname, command from cron.job order by jobid")).rows;
        assert.equal(jobs.length, 18);
        for (const { jobname, command } of jobs) {
            await assert.rejects(db.exec(command), NO_KEY, jobname);
        }
        // Un valor en blanco cuenta como nada.
        await setSecret(db, "cron_service_key", "   ");
        await assert.rejects(db.query("select public.cron_service_headers()"), NO_KEY);
        await assert.rejects(db.query("select public.cron_service_headers('chatwoot_sync_jwt')"), NO_KEY);
        assert.equal((await db.query("select count(*)::int as n from net.calls")).rows[0].n, 0);
    } finally {
        await db.close();
    }
});

test("schedule_provider_status_cron: exige URL y cron_service_key, agenda '1-59/5' sin argumento y nunca deja dos jobs", async () => {
    const db = await migratedDatabase();
    try {
        await assert.rejects(db.query("select public.schedule_provider_status_cron()"), /chatwoot_sync_project_url/);
        await setSecret(db, "chatwoot_sync_project_url", PROJECT_URL);
        await assert.rejects(db.query("select public.schedule_provider_status_cron()"), /cron_service_key/);
        // La llave antigua del monitor ya no basta.
        await setSecret(db, "provider_status_cron_jwt", PROVIDER_VAULT_JWT);
        await assert.rejects(db.query("select public.schedule_provider_status_cron()"), /cron_service_key/);
        await setSecret(db, "cron_service_key", SB_SECRET);
        await db.query("select public.schedule_provider_status_cron()");
        await db.query("select public.schedule_provider_status_cron()");
        const jobs = (await db.query("select schedule, command from cron.job where jobname = $1", [MISSING_JOB])).rows;
        assert.equal(jobs.length, 1);
        assert.equal(jobs[0].schedule, "1-59/5 * * * *");
        assert.match(jobs[0].command, /headers := public\.cron_service_headers\(\),/);
        assert.match(jobs[0].command, /\/functions\/v1\/provider-status-api'/);
    } finally {
        await db.close();
    }
});

test("sin respaldo: en un proyecto con Vault cargado y sin cron_service_key, la migración aborta sin cambiar nada", async () => {
    const db = await freshDatabase();
    try {
        await db.exec(MIGRATION);
        await setSecret(db, "chatwoot_sync_project_url", PROJECT_URL);
        await setSecret(db, "chatwoot_sync_jwt", CRON_VAULT_JWT);
        const definition = async () => (await db.query("select prosrc from pg_proc where proname = 'cron_service_headers'")).rows[0].prosrc;
        const before = await definition();
        await assert.rejects(db.exec(NO_FALLBACK_MIGRATION), /cárgalo antes de esta migración/);
        assert.equal(await definition(), before, "la función vieja sigue igual");
        assert.deepEqual((await fire(db))["meta-capi-sweeper"].headers, { "Content-Type": "application/json", Authorization: `Bearer ${CRON_VAULT_JWT}` });

        // Con la llave cargada, entra.
        await setSecret(db, "cron_service_key", SB_SECRET);
        await db.exec(NO_FALLBACK_MIGRATION);
        assert.notEqual(await definition(), before);
        assert.deepEqual((await fire(db))["meta-capi-sweeper"].headers, { "Content-Type": "application/json", apikey: SB_SECRET });
    } finally {
        await db.close();
    }
});

test("cron_service_headers devuelve una llave: nadie fuera de postgres puede ejecutarla", async () => {
    for (const text of [MIGRATION, NO_FALLBACK_MIGRATION]) {
        assert.match(text, /revoke all on function public\.cron_service_headers\(text\) from public, anon, authenticated, service_role;/);
        assert.match(text, /revoke all on function public\.schedule_provider_status_cron\(\) from public, anon, authenticated;/);
    }
    const db = await migratedDatabase();
    try {
        const canExecute = async (role, fn) =>
            (await db.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok;
        for (const role of ["anon", "authenticated", "service_role"]) {
            assert.equal(await canExecute(role, "public.cron_service_headers(text)"), false, role);
        }
        for (const role of ["anon", "authenticated"]) {
            assert.equal(await canExecute(role, "public.schedule_provider_status_cron()"), false, role);
        }
    } finally {
        await db.close();
    }
});
