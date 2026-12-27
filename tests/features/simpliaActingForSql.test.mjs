/**
 * Simplia actúa como el administrador que elige (migración 20261227120000, decisión del dueño 2026-12-27), contra una
 * base real (PGlite):
 *   1. Se aplica sobre una base vacía (con lo mínimo de las tablas que toca) y es repetible.
 *   2. `lead_acting_for_member()` acepta a un Propietario, Administrador o Administrador de proyecto activos.
 *   3. Rechaza (42501) a un asesor, a alguien inactivo o de otro negocio; sin encabezado o sin ser Simplia, nulo.
 *   4. `lead_approval_requests.decided_actor_user_id` existe para guardar quién pulsó cuando decide Simplia.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION = fs.readFileSync(path.join(here, "..", "..", "supabase", "migrations", "20261227120000_simplia_como_administrador.sql"), "utf8");

const test = async (name, fn) => {
    try {
        await fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_ORG = "aaaaaaaa-0000-4000-8000-000000000002";
const OWNER = "bbbbbbbb-0000-4000-8000-000000000001";
const ADMIN = "bbbbbbbb-0000-4000-8000-000000000002";
const PROJECT_ADMIN = "bbbbbbbb-0000-4000-8000-000000000003";
const ADVISOR = "bbbbbbbb-0000-4000-8000-000000000004";
const GONE = "bbbbbbbb-0000-4000-8000-000000000005";
const OUTSIDER = "bbbbbbbb-0000-4000-8000-000000000006";

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function public.check_is_platform_admin() returns boolean language sql
        as $$ select coalesce(nullif(current_setting('test.platform_admin', true), ''), 'false')::boolean $$;
    create table public.organization_members (
        organization_id uuid not null, user_id uuid not null, role text not null, status text not null default 'active');
    create table public.lead_approval_requests (
        id uuid primary key default gen_random_uuid(), decided_by uuid references auth.users(id) on delete set null);
`;

const fresh = async () => {
    const db = new PGlite();
    await db.exec(STUBS);
    await db.exec(`
        insert into auth.users (id) values ('${OWNER}'), ('${ADMIN}'), ('${PROJECT_ADMIN}'), ('${ADVISOR}'), ('${GONE}'), ('${OUTSIDER}');
        insert into public.organization_members (organization_id, user_id, role, status) values
            ('${ORG}', '${OWNER}', 'company_owner', 'active'),
            ('${ORG}', '${ADMIN}', 'company_admin', 'active'),
            ('${ORG}', '${PROJECT_ADMIN}', 'project_admin', 'active'),
            ('${ORG}', '${ADVISOR}', 'operator', 'active'),
            ('${ORG}', '${GONE}', 'company_admin', 'inactive'),
            ('${OTHER_ORG}', '${OUTSIDER}', 'company_owner', 'active');
    `);
    await db.exec(MIGRATION);
    return db;
};

const actingFor = async (db, header, { simplia = true, organizationId = ORG } = {}) => {
    await db.exec(`set test.platform_admin = '${simplia}';`);
    const headers = header ? JSON.stringify({ "x-acting-for-user": header }) : "{}";
    await db.query("select set_config('request.headers', $1, false)", [headers]);
    const { rows } = await db.query("select public.lead_acting_for_member($1::uuid) as member", [organizationId]);
    return rows[0].member;
};

await test("se aplica sobre una base vacía y es repetible", async () => {
    const db = await fresh();
    await db.exec(MIGRATION);
    const { rows } = await db.query(`select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'lead_approval_requests' and column_name = 'decided_actor_user_id'`);
    assert.equal(rows.length, 1);
});

await test("Simplia puede registrar a nombre del Propietario, un Administrador o un Administrador de proyecto", async () => {
    const db = await fresh();
    for (const user of [OWNER, ADMIN, PROJECT_ADMIN]) assert.equal(await actingFor(db, user), user);
});

await test("a nombre de un asesor, de alguien inactivo o de otro negocio: 42501", async () => {
    const db = await fresh();
    for (const user of [ADVISOR, GONE, OUTSIDER]) {
        await assert.rejects(actingFor(db, user), (error) => {
            assert.match(String(error.message), /administrador activo/);
            return true;
        }, user);
    }
});

await test("sin encabezado, con un encabezado inválido o sin ser Simplia: nulo (actúa a su propio nombre)", async () => {
    const db = await fresh();
    assert.equal(await actingFor(db, null), null);
    assert.equal(await actingFor(db, "no-es-un-uuid"), null);
    assert.equal(await actingFor(db, OWNER, { simplia: false }), null);
});

await test("solo service_role puede ejecutarla", async () => {
    const db = await fresh();
    const { rows } = await db.query(`select
        has_function_privilege('anon', 'public.lead_acting_for_member(uuid)', 'execute') as anon,
        has_function_privilege('authenticated', 'public.lead_acting_for_member(uuid)', 'execute') as authenticated,
        has_function_privilege('service_role', 'public.lead_acting_for_member(uuid)', 'execute') as service`);
    assert.deepEqual(rows[0], { anon: false, authenticated: false, service: true });
});
