/**
 * Historia del nombre y el correo del equipo (migración 20261223120000), probada en PGlite.
 *
 * Qué protege (decisión del dueño, 2026-12-22: lo histórico conserva el nombre de su momento):
 *   - se aplica sobre una base vacía y dos veces seguidas;
 *   - el relleno deja una versión abierta «desde siempre» por persona y arregla los correos que ya diferían de Auth;
 *   - cambiar el nombre cierra la versión abierta y abre otra; guardar el mismo nombre no crea nada;
 *   - un cambio de correo en Auth llega al perfil y a la historia (el bug de `user_profiles.email` viejo);
 *   - `set_my_display_name` solo toca el nombre propio y deja su fila en Actividad;
 *   - `set_member_display_name_as` solo la usa el servidor y dice quién lo cambió;
 *   - las dos tablas nuevas no se leen ni se escriben desde el navegador (sin permisos, sin TRUNCATE).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
const MIGRATION = read("../../supabase/migrations/20261223120000_member_identity_history.sql");

const ORG = "00000000-0000-0000-0000-0000000000a1";
const OTHER_ORG = "00000000-0000-0000-0000-0000000000a2";
const ADMIN = "00000000-0000-0000-0000-000000000001";
const ADVISOR = "00000000-0000-0000-0000-000000000002";
const OUTSIDER = "00000000-0000-0000-0000-000000000003";

const SCAFFOLD = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
create table public.organizations (id uuid primary key, name text);
create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  role text not null default 'operator',
  current_organization_id uuid,
  updated_at timestamptz not null default now());
create table public.organization_members (
  organization_id uuid, user_id uuid, role text, status text default 'active');
create table public.organization_action_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, actor_user_id uuid, actor_role text, on_behalf_of_user_id uuid,
  source text not null, action text not null, resource_type text, resource_id text,
  previous_value jsonb, new_value jsonb, result text not null default 'success',
  created_at timestamptz not null default now());
create function public.check_is_platform_admin() returns boolean language sql stable as $$ select false $$;
create function public.is_organization_member(p_organization_id uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.organization_members m where m.organization_id = p_organization_id and m.user_id = auth.uid()) $$;
`;

const seedPeople = async (db) => {
    await db.exec(`
        insert into public.organizations values ('${ORG}', 'Negocio'), ('${OTHER_ORG}', 'Otro');
        insert into auth.users values
          ('${ADMIN}', 'dueno@ejemplo.test'),
          ('${ADVISOR}', 'asesor.nuevo@ejemplo.test'),
          ('${OUTSIDER}', 'otra@ejemplo.test');
        insert into public.user_profiles (id, email, display_name, current_organization_id) values
          ('${ADMIN}', 'dueno@ejemplo.test', 'Dueña', '${ORG}'),
          ('${ADVISOR}', 'asesor.viejo@ejemplo.test', 'Operador Dos', '${ORG}'),
          ('${OUTSIDER}', 'otra@ejemplo.test', 'Otra', '${OTHER_ORG}');
        insert into public.organization_members values
          ('${ORG}', '${ADMIN}', 'company_owner', 'active'),
          ('${ORG}', '${ADVISOR}', 'operator', 'active'),
          ('${OTHER_ORG}', '${OUTSIDER}', 'operator', 'active');
    `);
};

const as = async (db, { uid = "", role = "" } = {}) => {
    await db.exec(`select set_config('test.uid', '${uid}', false), set_config('test.role', '${role}', false);`);
};

const versionsOf = async (db, userId) => (await db.query(
    `select display_name, email, valid_from, valid_to, source, changed_by::text as changed_by
       from public.user_identity_history where user_id = $1 order by valid_from`,
    [userId],
)).rows;

const freshDb = async () => {
    const db = new PGlite();
    await db.exec(SCAFFOLD);
    return db;
};

test("se aplica sobre una base vacía y otra vez encima", async () => {
    const db = await freshDb();
    await db.exec(MIGRATION);
    await db.exec(MIGRATION);
    const { rows } = await db.query("select count(*)::int as n from public.user_identity_history");
    assert.equal(rows[0].n, 0);
});

test("el relleno deja una versión «desde siempre» por persona y arregla el correo que difería de Auth", async () => {
    const db = await freshDb();
    await seedPeople(db);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION); // repetirla no duplica versiones

    const advisor = await versionsOf(db, ADVISOR);
    assert.equal(advisor.length, 1);
    assert.equal(advisor[0].display_name, "Operador Dos");
    assert.equal(advisor[0].email, "asesor.nuevo@ejemplo.test", "el perfil ya trae el correo de Auth");
    assert.equal(advisor[0].valid_to, null);
    assert.equal(advisor[0].source, "backfill");
    const { rows } = await db.query(
        "select valid_from = '-infinity'::timestamptz as forever from public.user_identity_history where user_id = $1",
        [ADVISOR],
    );
    assert.equal(rows[0].forever, true);
    const profile = await db.query("select email from public.user_profiles where id = $1", [ADVISOR]);
    assert.equal(profile.rows[0].email, "asesor.nuevo@ejemplo.test");
});

test("cambiar el nombre cierra la versión y abre otra; el mismo nombre no crea nada", async () => {
    const db = await freshDb();
    await seedPeople(db);
    await db.exec(MIGRATION);

    await as(db, { uid: ADVISOR, role: "authenticated" });
    const renamed = await db.query("select public.set_my_display_name('  Lukas Pérez ') as name");
    assert.equal(renamed.rows[0].name, "Lukas Pérez");
    await db.query("select public.set_my_display_name('Lukas Pérez')");

    const versions = await versionsOf(db, ADVISOR);
    assert.equal(versions.length, 2);
    assert.equal(versions[0].display_name, "Operador Dos");
    assert.ok(versions[0].valid_to instanceof Date, "la versión vieja quedó cerrada");
    assert.equal(versions[1].display_name, "Lukas Pérez");
    assert.equal(versions[1].valid_to, null);
    assert.equal(versions[1].source, "self");
    assert.equal(versions[1].changed_by, ADVISOR);

    const log = await db.query("select action, previous_value, new_value from public.organization_action_log");
    assert.equal(log.rows.length, 1, "un solo registro: el segundo guardado no cambió nada");
    assert.equal(log.rows[0].action, "update_own_display_name");
    assert.deepEqual(log.rows[0].previous_value, { display_name: "Operador Dos" });

    await assert.rejects(db.query("select public.set_my_display_name('   ')"), /Escribe tu nombre/);
    await assert.rejects(db.query(`select public.set_my_display_name('${"x".repeat(121)}')`), /120 caracteres/);
    await as(db);
    await assert.rejects(db.query("select public.set_my_display_name('Nadie')"), /No autorizado/);
});

test("un cambio de correo en Auth llega al perfil y a la historia", async () => {
    const db = await freshDb();
    await seedPeople(db);
    await db.exec(MIGRATION);

    await db.exec(`update auth.users set email = 'nuevo@ejemplo.test' where id = '${ADMIN}'`);
    await db.exec(`update auth.users set email = 'nuevo@ejemplo.test' where id = '${ADMIN}'`); // sin cambio real

    const profile = await db.query("select email from public.user_profiles where id = $1", [ADMIN]);
    assert.equal(profile.rows[0].email, "nuevo@ejemplo.test");
    const versions = await versionsOf(db, ADMIN);
    assert.deepEqual(versions.map((v) => [v.email, v.source]), [
        ["dueno@ejemplo.test", "backfill"],
        ["nuevo@ejemplo.test", "email_change"],
    ]);
});

test("una persona nueva nace con su versión", async () => {
    const db = await freshDb();
    await db.exec(MIGRATION);
    await db.exec(`insert into auth.users values ('${ADVISOR}', 'recien@ejemplo.test')`);
    await db.exec(`insert into public.user_profiles (id, email, display_name) values ('${ADVISOR}', 'recien@ejemplo.test', 'Recién')`);
    const versions = await versionsOf(db, ADVISOR);
    assert.equal(versions.length, 1);
    assert.equal(versions[0].source, "created");
    assert.equal(versions[0].valid_to, null);
});

test("el administrador renombra por el servidor y la historia dice quién", async () => {
    const db = await freshDb();
    await seedPeople(db);
    await db.exec(MIGRATION);

    await as(db, { uid: ADMIN, role: "authenticated" });
    await assert.rejects(db.query(`select public.set_member_display_name_as('${ADVISOR}', 'X', '${ADMIN}')`), /No autorizado/);

    await as(db, { role: "service_role" });
    await db.query(`select public.set_member_display_name_as('${ADVISOR}', 'Paola', '${ADMIN}')`);
    const versions = await versionsOf(db, ADVISOR);
    assert.equal(versions.at(-1).display_name, "Paola");
    assert.equal(versions.at(-1).source, "admin");
    assert.equal(versions.at(-1).changed_by, ADMIN);
    await assert.rejects(
        db.query("select public.set_member_display_name_as('00000000-0000-0000-0000-0000000000ff', 'X', null)"),
        /No encontramos/,
    );
});

test("la lectura es solo para el negocio y dice «desde siempre» con null", async () => {
    const db = await freshDb();
    await seedPeople(db);
    await db.exec(MIGRATION);

    await as(db, { uid: OUTSIDER, role: "authenticated" });
    await assert.rejects(db.query(`select * from public.organization_member_identity_history('${ORG}')`), /No autorizado/);

    await as(db, { uid: ADVISOR, role: "authenticated" });
    const { rows } = await db.query(
        `select user_id::text as user_id, display_name, valid_from from public.organization_member_identity_history('${ORG}')`,
    );
    assert.deepEqual(rows.map((row) => row.user_id).sort(), [ADMIN, ADVISOR]);
    assert.ok(rows.every((row) => row.valid_from === null));
});

test("las tablas nuevas no se tocan desde el navegador y la migración no concede TRUNCATE", async () => {
    const db = await freshDb();
    await db.exec(MIGRATION);
    for (const table of ["public.user_identity_history", "public.organization_member_email_changes"]) {
        for (const role of ["anon", "authenticated"]) {
            for (const privilege of ["select", "insert", "update", "delete", "truncate"]) {
                const { rows } = await db.query(`select has_table_privilege('${role}', '${table}', '${privilege}') as ok`);
                assert.equal(rows[0].ok, false, `${role} ${privilege} ${table}`);
            }
        }
        const rls = await db.query(`select relrowsecurity from pg_class where oid = '${table}'::regclass`);
        assert.equal(rls.rows[0].relrowsecurity, true, `${table} con RLS`);
    }
    assert.doesNotMatch(MIGRATION, /grant\s+(all|truncate)/i);
});

test("una sola solicitud de cambio de correo pendiente por persona", async () => {
    const db = await freshDb();
    await seedPeople(db);
    await db.exec(MIGRATION);
    const insert = (hash) => db.query(
        `insert into public.organization_member_email_changes (organization_id, user_id, old_email, new_email, token_hash, expires_at)
         values ($1, $2, 'a@ejemplo.test', 'b@ejemplo.test', $3, now() + interval '48 hours')`,
        [ORG, ADVISOR, hash],
    );
    await insert("hash-1");
    await assert.rejects(insert("hash-2"), /one_pending|duplicate/);
    await db.exec("update public.organization_member_email_changes set status = 'cancelled'");
    await insert("hash-2");
    await assert.rejects(insert("hash-2"), /duplicate/, "el mismo token no se guarda dos veces");
    await assert.rejects(db.query("update public.organization_member_email_changes set status = 'otra'"), /check/i);
});
