/**
 * Carga masiva de leads, entre quiénes se reparte (migración 20261229190000): la función REAL
 * `lead_import_distribution_pool` en PGlite. Los mismos candidatos que el asistente (`assign_lead_to_advisor`):
 * activos, disponibles, con rol de asesor o con productos; con producto, solo quienes lo tienen; y solo service_role.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const migration = fs.readFileSync(path.join(root, "supabase", "migrations", "20261229190000_lead_import_distribution_pool.sql"), "utf8");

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

const ORG = "00000000-0000-4000-8000-000000000001";
const OTHER_ORG = "00000000-0000-4000-8000-000000000002";
const uuid = (n) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const [OPERATOR_A, OPERATOR_B, SPECIALIST, ADMIN, AWAY, GONE, ADMIN_WITH_PRODUCT] = [1, 2, 3, 4, 5, 6, 7].map(uuid);

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth;
    create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
    create type public.app_role as enum ('company_owner','company_admin','project_admin','marketing','operator','viewer');
    create table public.organization_members (
        organization_id uuid, user_id uuid, status text default 'active', role public.app_role, primary key (organization_id, user_id));
    create table public.organization_member_lead_settings (
        organization_id uuid, user_id uuid, weight numeric, available boolean, primary key (organization_id, user_id));
    create table public.organization_member_products (
        organization_id uuid, user_id uuid, product_value text, primary key (organization_id, user_id, product_value));
    create table public.lead_assignments (
        organization_id uuid, conversation_id text, assigned_user_id uuid, status text);
`;

const fresh = async () => {
    const db = new PGlite();
    await db.exec(STUBS);
    await db.exec(migration);
    await db.exec(`
        insert into public.organization_members (organization_id, user_id, status, role) values
            ('${ORG}', '${OPERATOR_A}', 'active', 'operator'),
            ('${ORG}', '${OPERATOR_B}', 'active', 'operator'),
            ('${ORG}', '${SPECIALIST}', 'active', 'operator'),
            ('${ORG}', '${ADMIN}', 'active', 'company_admin'),
            ('${ORG}', '${AWAY}', 'active', 'operator'),
            ('${ORG}', '${GONE}', 'disabled', 'operator'),
            ('${ORG}', '${ADMIN_WITH_PRODUCT}', 'active', 'project_admin');
        insert into public.organization_member_lead_settings (organization_id, user_id, weight, available) values
            ('${ORG}', '${OPERATOR_B}', 2, true),
            ('${ORG}', '${AWAY}', 1, false);
        insert into public.organization_member_products (organization_id, user_id, product_value) values
            ('${ORG}', '${SPECIALIST}', 'Seguro Vehicular'),
            ('${ORG}', '${SPECIALIST}', 'Plan de Salud'),
            ('${ORG}', '${ADMIN_WITH_PRODUCT}', 'Seguro Vehicular'),
            ('${ORG}', '${AWAY}', 'Seguro Vehicular');
        insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status) values
            ('${ORG}', '1', '${OPERATOR_A}', 'open'),
            ('${ORG}', '2', '${OPERATOR_A}', 'open'),
            ('${ORG}', '3', '${OPERATOR_A}', 'closed'),
            ('${OTHER_ORG}', '4', '${OPERATOR_A}', 'open'),
            ('${ORG}', '5', '${SPECIALIST}', 'open');
    `);
    return db;
};

const pool = async (db, product = null) => (await db.query(
    "select user_id, weight::text as weight, open_leads, products from public.lead_import_distribution_pool($1, $2)",
    [ORG, product],
)).rows;

await test("el equipo: activos, disponibles, con rol de asesor o con productos", async () => {
    const db = await fresh();
    const rows = await pool(db);
    assert.deepEqual(rows.map((row) => row.user_id), [OPERATOR_A, OPERATOR_B, SPECIALIST, ADMIN_WITH_PRODUCT].sort());
    // Fuera: el administrador sin productos, quien está «No disponible» y quien ya no está en el equipo.
    for (const out of [ADMIN, AWAY, GONE]) assert.ok(!rows.some((row) => row.user_id === out), out);
    await db.close();
});

await test("peso (1 si no tiene ajuste), leads abiertos de este negocio y sus productos", async () => {
    const db = await fresh();
    const byId = new Map((await pool(db)).map((row) => [row.user_id, row]));
    assert.equal(Number(byId.get(OPERATOR_A).weight), 1);
    assert.equal(byId.get(OPERATOR_A).open_leads, 2, "los cerrados y los de otro negocio no cuentan");
    assert.equal(Number(byId.get(OPERATOR_B).weight), 2);
    assert.equal(byId.get(OPERATOR_B).open_leads, 0);
    assert.deepEqual(byId.get(SPECIALIST).products, ["Plan de Salud", "Seguro Vehicular"]);
    assert.deepEqual(byId.get(OPERATOR_A).products, []);
    await db.close();
});

await test("por producto: solo quienes lo tienen, sin distinguir mayúsculas ni espacios", async () => {
    const db = await fresh();
    const ids = async (product) => (await pool(db, product)).map((row) => row.user_id);
    assert.deepEqual(await ids("Seguro Vehicular"), [SPECIALIST, ADMIN_WITH_PRODUCT].sort());
    assert.deepEqual(await ids("  seguro vehicular "), [SPECIALIST, ADMIN_WITH_PRODUCT].sort());
    assert.deepEqual(await ids("Plan de Salud"), [SPECIALIST]);
    assert.deepEqual(await ids("Seguro de Hogar"), [], "nadie lo tiene: la pantalla no deja importar");
    // Un producto vacío es el equipo entero.
    assert.equal((await ids("   ")).length, 4);
    await db.close();
});

await test("y lo comprueba adentro: una sesión que no es service_role recibe 42501 (Codex, PR #187)", async () => {
    const db = await fresh();
    await db.exec("select set_config('test.role', 'authenticated', false);");
    await assert.rejects(() => pool(db), (error) => error.code === "42501");
    await db.exec("select set_config('test.role', 'service_role', false);");
    assert.ok((await pool(db)).length > 0);
    await db.close();
});

await test("solo service_role la puede llamar", async () => {
    const db = await fresh();
    const can = async (role) => (await db.query(
        "select has_function_privilege($1, 'public.lead_import_distribution_pool(uuid, text)', 'execute') as ok",
        [role],
    )).rows[0].ok;
    assert.equal(await can("service_role"), true);
    assert.equal(await can("authenticated"), false);
    assert.equal(await can("anon"), false);
    await db.close();
});
