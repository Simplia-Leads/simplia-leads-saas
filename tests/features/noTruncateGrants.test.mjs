/**
 * Ninguna migración nueva le da TRUNCATE (ni ALL, que lo incluye) a `anon` o `authenticated`.
 *
 * Por qué existe: los privilegios por defecto de `public` daban ALL a esos dos roles, y la RLS no frena un TRUNCATE.
 * `20261201140000_revoke_truncate_from_api_roles.sql` lo quitó de las 70/78 tablas que lo tenían y del privilegio
 * por defecto de `postgres`. Lo único que puede volver a abrirlo es una migración que lo conceda a mano, como
 * hacía `20260504190000_flexible_lead_import.sql` (`grant all on cw.import_batches to authenticated`).
 *
 * Las migraciones anteriores a la corrección no se revisan: ya se aplicaron y su efecto lo deshizo la corrección.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");
const FIX_MIGRATION = "20261201140000_revoke_truncate_from_api_roles.sql";
const API_ROLES = /\b(anon|authenticated|public)\b/i;

const stripComments = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");

/** Cada `grant <privilegios> on … to <roles>` que da ALL o TRUNCATE a un rol de la API. */
const findTruncateGrants = (sql) => {
    const offenders = [];
    const grant = /\bgrant\s+([a-z_,\s()]+?)\s+on\s+[^;]*?\bto\s+([^;]+?)(?:\s+with\s+grant\s+option)?\s*;/gi;
    for (const match of stripComments(sql).matchAll(grant)) {
        const privileges = match[1].toLowerCase().split(",").map((item) => item.trim().replace(/\s*\(.*\)$/, ""));
        const givesTruncate = privileges.some((item) => item === "all" || item === "all privileges" || item === "truncate");
        if (givesTruncate && API_ROLES.test(match[2])) offenders.push(match[0].replace(/\s+/g, " ").trim());
    }
    return offenders;
};

test("el detector reconoce lo que abre TRUNCATE y deja pasar lo demás", () => {
    assert.equal(findTruncateGrants("grant all on public.x to anon, authenticated;").length, 1);
    assert.equal(findTruncateGrants("grant select, truncate on table public.x to authenticated;").length, 1);
    assert.equal(findTruncateGrants("grant all privileges on public.x to authenticated with grant option;").length, 1);
    assert.equal(
        findTruncateGrants("alter default privileges in schema public grant all on tables to anon;").length,
        1,
    );
    assert.equal(findTruncateGrants("grant select on all tables in schema public to authenticated;").length, 0);
    assert.equal(findTruncateGrants("grant select, insert, update on public.x to authenticated;").length, 0);
    assert.equal(findTruncateGrants("grant all on public.x to service_role;").length, 0);
    assert.equal(findTruncateGrants("grant execute on function public.f(uuid) to authenticated;").length, 0);
    assert.equal(findTruncateGrants("-- grant all on public.x to anon;\nselect 1;").length, 0);
});

test("la migración vieja que abría TRUNCATE en cw la habría detectado", () => {
    const old = readFileSync(path.join(migrationsDir, "20260504190000_flexible_lead_import.sql"), "utf8");
    assert.equal(findTruncateGrants(old).length, 2);
});

test("ninguna migración desde la corrección da TRUNCATE a anon o authenticated", () => {
    const files = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort();
    assert.ok(files.includes(FIX_MIGRATION), `falta ${FIX_MIGRATION}`);
    const offenders = files
        .filter((file) => file > FIX_MIGRATION)
        .flatMap((file) => findTruncateGrants(readFileSync(path.join(migrationsDir, file), "utf8")).map((grant) => `${file}: ${grant}`));
    assert.deepEqual(offenders, [], "concede solo lo justo (select/insert/update/delete), nunca ALL ni TRUNCATE");
});

test("la corrección revoca TRUNCATE en public y cw, y en el privilegio por defecto", () => {
    const sql = stripComments(readFileSync(path.join(migrationsDir, FIX_MIGRATION), "utf8"));
    assert.match(sql, /revoke truncate on all tables in schema public from anon, authenticated;/);
    assert.match(sql, /revoke truncate on all tables in schema cw from anon, authenticated;/);
    assert.match(sql, /alter default privileges for role postgres in schema public revoke truncate on tables from anon, authenticated;/);
});
