/**
 * Migraciones repetibles (docs/operacion/ENTORNO_DE_PRUEBAS.md §12).
 *
 * El proyecto de pruebas se arma aplicando todas las migraciones sobre una base
 * vacía. Producción ya las corrió y no las vuelve a correr, así que una guarda
 * aquí no le cambia nada.
 *
 * Hasta el 2026-12-09, tres cosas lo impedían:
 *   - 20260426190000 sembraba en Vault la URL de un proyecto viejo: en un
 *     proyecto nuevo, todos los cron habrían llamado a otro proyecto;
 *   - cuatro migraciones del 2026-09-14 llamaban a `cron.alter_job` con el id
 *     de un job que en un proyecto nuevo puede no existir. Por ejemplo,
 *     `provider-status-chatwoot` solo se agenda si sus secretos ya están en
 *     Vault. `alter_job(null)` aborta la migración;
 *   - 20261026150000 abortaba si no existía el negocio «Prodeseg».
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
const migrations = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, text: readFileSync(join(MIGRATIONS_DIR, name), "utf8") }));

// Sin comentarios: un aviso en un comentario no es código.
const code = (text) => text.replace(/--[^\n]*/g, "");

const offenders = (pattern) => migrations.filter(({ text }) => pattern.test(code(text))).map(({ name }) => name);

const migration = (version) => {
    const found = migrations.find(({ name }) => name.startsWith(`${version}_`));
    assert.ok(found, `no existe la migración ${version}`);
    return code(found.text);
};

test("no hay dos migraciones con la misma versión: `schema_migrations` la usa de llave primaria", () => {
    // El 2026-12-22 dos ramas distintas eligieron `20261221140000` y el choque solo se habría visto al aplicar la
    // segunda, con un error de llave duplicada, o peor: el CLI dando por aplicada una que nunca corrió.
    const versions = new Map();
    for (const migration of migrations) {
        const version = migration.name.slice(0, 14);
        if (versions.has(version)) {
            assert.fail(`Dos migraciones con la versión ${version}: ${versions.get(version)} y ${migration.name}. `
                + "Renombra la más nueva (todavía no aplicada) a la siguiente versión libre.");
        }
        versions.set(version, migration.name);
    }
});

test("ninguna migración trae fija la URL de un proyecto de Supabase: los cron la leen de Vault", () => {
    assert.ok(migrations.length > 250, "el recorrido encontró las migraciones");
    assert.deepEqual(offenders(/https?:\/\/[a-z0-9]{20}\.supabase\.(co|in)\b/i), []);
});

test("cron.alter_job nunca recibe el id de un job que podría no existir", () => {
    assert.deepEqual(offenders(/cron\.alter_job\(\s*\(\s*select\b/i), []);
    for (const version of ["20260914060000", "20260914080000", "20260914090000", "20260914100000"]) {
        const text = migration(version);
        assert.match(text, /for v_jobid in select jobid from cron\.job where jobname = v_job\.jobname loop/, `${version} recorre solo los jobs que existen`);
        assert.match(text, /raise notice/, `${version} avisa del job que falta en vez de abortar`);
    }
});

test("cron.unschedule por nombre siempre va protegido: lanza si el job no existe", () => {
    const unprotected = [];
    for (const { name, text } of migrations) {
        const body = code(text);
        for (const match of body.matchAll(/cron\.unschedule\(\s*'[^']+'\s*\)/g)) {
            const around = body.slice(Math.max(0, match.index - 400), match.index + 400);
            const guarded = /exception\s+when\s+others/i.test(around) || /if\s+exists\s*\(\s*select\s+1\s+from\s+cron\.job\s+where\s+jobname/i.test(around);
            if (!guarded) unprotected.push(`${name}: ${match[0]}`);
        }
    }
    assert.deepEqual(unprotected, []);
});

test("20260426190000 ya no siembra la URL del proyecto: sin ella, solo avisa", () => {
    const text = migration("20260426190000");
    assert.doesNotMatch(text, /vault\.create_secret\(\s*'https?:/i);
    assert.match(text, /if not exists \(select 1 from vault\.secrets where name = 'chatwoot_sync_project_url'\) then\s+raise notice/);
});

// 2026-12-11, primer db push a pruebas: 20260709170000 abortó porque revocaba permisos sobre una
// función que solo creaba 20260708185417, que en el repositorio era un archivo vacío («placeholder»)
// de una migración aplicada en producción fuera del repo. Su SQL se recuperó del historial de
// producción (supabase_migrations.schema_migrations).
test("toda función que una migración revoca, concede o altera la crea una migración anterior o la misma", () => {
    const created = new Set();
    const missing = [];
    for (const { name, text } of migrations) {
        const body = code(text);
        for (const match of body.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z0-9_]+)"?\s*\(/gi)) created.add(match[1].toLowerCase());
        for (const match of body.matchAll(/\brename\s+to\s+([a-z0-9_]+)/gi)) created.add(match[1].toLowerCase());
        for (const match of body.matchAll(/(?:revoke|grant)\s+[a-z, ]+\s+on\s+function\s+public\.([a-z0-9_]+)\s*\(|alter\s+function\s+public\.([a-z0-9_]+)\s*\(/gi)) {
            const fn = (match[1] ?? match[2]).toLowerCase();
            const guarded = new RegExp(`to_regprocedure\\(\\s*'public\\.${fn}\\(`, "i").test(body);
            if (!created.has(fn) && !guarded) missing.push(`${name}: ${fn}`);
        }
    }
    assert.deepEqual(missing, []);
});

test("20260708185417 ya no es un archivo vacío: trae la función y el disparador que corrió producción", () => {
    const text = migration("20260708185417");
    assert.match(text, /create or replace function public\.set_n8n_chat_history_tenant_columns\(\)/);
    assert.match(text, /create trigger n8n_chat_histories_set_tenant_columns/);
    // El relleno de filas viejas solo corre si la tabla ya tiene session_id (en una base nueva, no).
    assert.match(text, /column_name = 'session_id'/);
    const empty = migrations.filter(({ text: sql }) => !code(sql).trim()).map(({ name }) => name);
    // 20260709171217 repite 20260709170000 (mismo nombre en el historial de producción): vacío no rompe nada.
    assert.deepEqual(empty, ["20260709171217_remote_history_placeholder.sql"]);
});

test("20261022162000: si la función ya usa cw.meta_capi_events no hay nada que corregir; sin ninguna de las dos, aborta", () => {
    const text = migration("20261022162000");
    const already = text.indexOf("if position('cw.meta_capi_events' in v_definition) > 0 then");
    const abort = text.indexOf("raise exception 'No se encontró la referencia esperada a public.meta_capi_events'");
    assert.ok(already > 0 && abort > already, "la guarda de base nueva va antes de abortar");
    assert.match(text.slice(already, abort), /return;/);
});

test("20261026150000: en una base sin negocios no hay historial que reescribir; con negocios, Prodeseg sigue siendo obligatorio", () => {
    const text = migration("20261026150000");
    const guard = text.indexOf("if not exists (select 1 from public.organizations) then");
    const prodeseg = text.indexOf("where name = 'Prodeseg'");
    assert.ok(guard > 0, "falta la guarda de base vacía");
    assert.ok(guard < prodeseg, "la guarda va antes de buscar a Prodeseg");
    assert.match(text.slice(guard, prodeseg), /return;/);
    assert.match(text, /raise exception 'No se encontró la organización Prodeseg; se aborta la reescritura\.'/);
});
