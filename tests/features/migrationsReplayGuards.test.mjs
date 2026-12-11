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

test("20261026150000: en una base sin negocios no hay historial que reescribir; con negocios, Prodeseg sigue siendo obligatorio", () => {
    const text = migration("20261026150000");
    const guard = text.indexOf("if not exists (select 1 from public.organizations) then");
    const prodeseg = text.indexOf("where name = 'Prodeseg'");
    assert.ok(guard > 0, "falta la guarda de base vacía");
    assert.ok(guard < prodeseg, "la guarda va antes de buscar a Prodeseg");
    assert.match(text.slice(guard, prodeseg), /return;/);
    assert.match(text, /raise exception 'No se encontró la organización Prodeseg; se aborta la reescritura\.'/);
});
