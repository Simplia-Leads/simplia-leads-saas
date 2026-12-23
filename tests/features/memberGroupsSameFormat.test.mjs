/**
 * Todos los grupos del equipo con el mismo formato (decisión del dueño, 2026-12-23).
 *
 * La migración 20261215120500 da un grupo «<Rol> N» a toda membresía que no tenía (activa o desactivada) y renombra
 * los grupos cuyo nombre no sigue el formato (por ejemplo, el nombre de una persona). Se corre en PGlite sobre las
 * columnas que usa, con datos sintéticos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
    fileURLToPath(new URL("../../supabase/migrations/20261215120500_member_groups_same_format.sql", import.meta.url)),
    "utf8",
);

const ORG_A = "00000000-0000-0000-0000-00000000000a";
const ORG_B = "00000000-0000-0000-0000-00000000000b";
const ORG_C = "00000000-0000-0000-0000-00000000000c";
const user = (n) => `00000000-0000-0000-0001-${String(n).padStart(12, "0")}`;
const group = (n) => `00000000-0000-0000-0002-${String(n).padStart(12, "0")}`;

async function database() {
    const db = new PGlite();
    await db.exec(`
        create table public.organization_member_groups (
            id uuid primary key default gen_random_uuid(),
            organization_id uuid not null,
            name text not null,
            created_at timestamptz not null default now()
        );
        create unique index organization_member_groups_name_key
            on public.organization_member_groups (organization_id, lower(btrim(name)));
        create table public.organization_members (
            organization_id uuid not null, user_id uuid not null, role text not null, status text not null,
            group_id uuid, created_at timestamptz not null
        );
        create unique index organization_members_active_group_key
            on public.organization_members (group_id) where status = 'active' and group_id is not null;
        create table public.organization_invitations (group_id uuid, role text, status text);
        create table public.organization_action_log (
            organization_id uuid, actor_user_id uuid, actor_role text, source text, action text,
            resource_type text, resource_id text, previous_value jsonb, new_value jsonb, result text
        );
    `);
    return db;
}

async function seed(db) {
    // Negocio A: cinco operadores con grupo y uno desactivado, de los primeros, que nunca tuvo.
    for (let n = 1; n <= 5; n += 1) {
        await db.query("insert into organization_member_groups (id, organization_id, name, created_at) values ($1, $2, $3, '2026-12-08')", [group(n), ORG_A, `Operador ${n}`]);
        await db.query("insert into organization_members values ($1, $2, 'operator', 'active', $3, $4)", [ORG_A, user(n), group(n), `2026-08-25T10:0${n}:00Z`]);
    }
    await db.query("insert into organization_members values ($1, $2, 'operator', 'disabled', null, '2026-08-25T09:00:00Z')", [ORG_A, user(6)]);

    // Negocio B: un grupo con el nombre de una persona, uno con formato pero de otro rol y uno en minúsculas.
    await db.query("insert into organization_member_groups (id, organization_id, name, created_at) values ($1, $2, 'Propietario', '2026-11-27')", [group(10), ORG_B]);
    await db.query("insert into organization_members values ($1, $2, 'company_owner', 'active', $3, '2026-11-27')", [ORG_B, user(10), group(10)]);
    await db.query("insert into organization_member_groups (id, organization_id, name, created_at) values ($1, $2, 'Juana Pérez', '2026-12-22T10:00:00Z')", [group(11), ORG_B]);
    await db.query("insert into organization_members values ($1, $2, 'marketing', 'active', $3, '2026-12-22')", [ORG_B, user(11), group(11)]);
    await db.query("insert into organization_member_groups (id, organization_id, name, created_at) values ($1, $2, 'Administrador 1', '2026-12-22T10:01:00Z')", [group(12), ORG_B]);
    await db.query("insert into organization_members values ($1, $2, 'marketing', 'active', $3, '2026-12-22')", [ORG_B, user(12), group(12)]);
    await db.query("insert into organization_member_groups (id, organization_id, name, created_at) values ($1, $2, 'operador 2', '2026-12-22T10:02:00Z')", [group(13), ORG_B]);
    await db.query("insert into organization_members values ($1, $2, 'operator', 'active', $3, '2026-12-22')", [ORG_B, user(13), group(13)]);
    // Un grupo vacío con un nombre libre, esperando una invitación de asesor.
    await db.query("insert into organization_member_groups (id, organization_id, name, created_at) values ($1, $2, 'Ventas Quito', '2026-12-22T10:03:00Z')", [group(14), ORG_B]);
    await db.query("insert into organization_invitations values ($1, 'operator', 'pending')", [group(14)]);

    // Negocio C: el dueño sin grupo y dos operadores sin grupo, en orden de llegada.
    await db.query("insert into organization_members values ($1, $2, 'company_owner', 'active', null, '2026-10-01')", [ORG_C, user(20)]);
    await db.query("insert into organization_members values ($1, $2, 'operator', 'active', null, '2026-10-03')", [ORG_C, user(22)]);
    await db.query("insert into organization_members values ($1, $2, 'operator', 'active', null, '2026-10-02')", [ORG_C, user(21)]);
}

const groupOf = async (db, organizationId, userId) =>
    (await db.query(
        "select g.name from organization_members m join organization_member_groups g on g.id = m.group_id where m.organization_id = $1 and m.user_id = $2",
        [organizationId, userId],
    )).rows[0]?.name ?? null;

const nameOf = async (db, groupId) =>
    (await db.query("select name from organization_member_groups where id = $1", [groupId])).rows[0].name;

test("sobre una base vacía no hace nada", async () => {
    const db = await database();
    await db.exec(migration);
    assert.equal((await db.query("select count(*)::int as n from organization_action_log")).rows[0].n, 0);
});

test("toda membresía sin grupo recibe «<Rol> N» con el siguiente número libre, aunque esté desactivada", async () => {
    const db = await database();
    await seed(db);
    await db.exec(migration);
    assert.equal(await groupOf(db, ORG_A, user(6)), "Operador 6", "el desactivado sigue después de los cinco");
    assert.equal(await groupOf(db, ORG_C, user(20)), "Propietario", "el dueño sin número si el nombre está libre");
    assert.equal(await groupOf(db, ORG_C, user(21)), "Operador 1", "por orden de llegada");
    assert.equal(await groupOf(db, ORG_C, user(22)), "Operador 2");
    const sinGrupo = (await db.query("select count(*)::int as n from organization_members where group_id is null")).rows[0].n;
    assert.equal(sinGrupo, 0);
});

test("un grupo fuera del formato toma el rol de quien lo ocupa; uno con formato no se toca", async () => {
    const db = await database();
    await seed(db);
    await db.exec(migration);
    assert.equal(await nameOf(db, group(11)), "Marketing 1", "el nombre de una persona deja de ser el grupo");
    assert.equal(await nameOf(db, group(12)), "Administrador 1", "un puesto con formato se respeta aunque el rol sea otro");
    assert.equal(await nameOf(db, group(13)), "operador 2", "las mayúsculas no cuentan: no se renumera");
    assert.equal(await nameOf(db, group(14)), "Operador 3", "un grupo vacío toma el rol de su invitación pendiente");
    assert.equal(await nameOf(db, group(10)), "Propietario");
});

test("cada cambio queda en Actividad a nombre de Simplia, y correrla otra vez no cambia nada", async () => {
    const db = await database();
    await seed(db);
    await db.exec(migration);
    const rows = (await db.query("select organization_id, actor_user_id, actor_role, source, action, previous_value, new_value from organization_action_log order by action")).rows;
    assert.equal(rows.length, 6, "4 membresías sin grupo + 2 grupos renombrados");
    for (const row of rows) {
        assert.equal(row.actor_user_id, null);
        assert.equal(row.actor_role, "platform_admin", "Actividad lo muestra como «Simplia»");
        assert.equal(row.source, "migration");
    }
    const renamed = rows.filter((row) => row.action === "rename_member_group");
    assert.deepEqual(renamed.map((row) => row.previous_value.name).sort(), ["Juana Pérez", "Ventas Quito"]);
    await db.exec(migration);
    assert.equal((await db.query("select count(*)::int as n from organization_action_log")).rows[0].n, 6);
});
