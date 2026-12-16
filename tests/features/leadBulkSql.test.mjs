/**
 * Bandejas y aprobaciones, fase 7: la migración 20261217140000 contra una base real (PGlite), sobre las tablas de la
 * fase 4 (las mismas piezas de `leadWorkflowSql.test.mjs`) más los contactos de `cw`. Lo que se comprueba:
 *   1. Se aplica sobre una base vacía (el entorno de pruebas se arma así) y dos veces seguidas (`create or replace`).
 *   2. `lead_workflow_match_candidates` cruza por los últimos 8 dígitos del teléfono o por el correo (sin
 *      mayúsculas), solo dentro del negocio, y sin criterios no devuelve nada.
 *   3. Solo `service_role` ejecuta esa función; `anon` y `authenticated` no.
 *   4. `lead_history` muestra el nombre y el contacto de una venta manual (conversación de id NEGATIVO), que antes
 *      salía sin nombre porque la unión solo aceptaba ids positivos.
 * Datos sintéticos: ningún correo, teléfono ni id real.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, "..", "..", "supabase", "migrations");
const read = (name) => fs.readFileSync(path.join(migrations, name), "utf8");
const SCHEMA = read("20261216100000_lead_history_and_approvals.sql");
const BULK = read("20261217140000_bulk_leads_import_and_manual_sale.sql");

// Las piezas que las migraciones dan por existentes, tal como las arma la prueba de la fase 4 (una sola definición).
const phase4 = fs.readFileSync(path.join(here, "leadWorkflowSql.test.mjs"), "utf8");
const STUBS = phase4.match(/const STUBS = `([\s\S]*?)`;\r?\n/)?.[1];
assert.ok(STUBS, "no se pudo leer la base de la fase 4: ¿cambió leadWorkflowSql.test.mjs?");
const EXTRA = `
    create table cw.contacts_current_v2 (
        organization_id uuid, chatwoot_contact_id bigint, name text, phone_number text, email text, lead_identity_key text,
        last_seen_at timestamptz default now());
`;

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
const ADVISOR = "bbbbbbbb-0000-4000-8000-000000000002";

const fresh = async () => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    await db.exec(EXTRA);
    await db.exec(SCHEMA);
    await db.exec(BULK);
    return db;
};
const as = async (db, role, uid = null) => {
    await db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid ?? ""}', false);`);
};
const insertConv = (org, id, phone, email, name = "Lead") =>
    `insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo, celular, correo, last_message_at)
     values ('${org}', ${id}, ${id}, array['interesado']::text[], '${name}', ${phone ? `'${phone}'` : "null"}, ${email ? `'${email}'` : "null"}, now());`;
const match = async (db, org, tails, emails) =>
    (await db.query("select conversation_id::text as id from public.lead_workflow_match_candidates($1, $2::text[], $3::text[]) order by 1", [org, tails, emails]))
        .rows.map((row) => row.id);

await test("la migración se aplica sobre una base vacía y se puede aplicar dos veces", async () => {
    const db = await fresh();
    await db.exec(BULK);
    await db.close();
});

await test("el cruce por teléfono usa los últimos 8 dígitos, sin importar cómo se escribió", async () => {
    const db = await fresh();
    await db.exec(insertConv(ORG, 11, "+593 99 111 2233", null));
    await db.exec(insertConv(ORG, 12, "0991112233", null));
    await db.exec(insertConv(ORG, 13, "+593981119999", null));
    await as(db, "service_role");
    assert.deepEqual(await match(db, ORG, ["91112233"], []), ["11", "12"]);
    await db.close();
});

await test("el cruce por correo ignora mayúsculas y espacios", async () => {
    const db = await fresh();
    await db.exec(insertConv(ORG, 21, null, "  Ana@Example.test "));
    await db.exec(insertConv(ORG, 22, null, "otra@example.test"));
    await as(db, "service_role");
    assert.deepEqual(await match(db, ORG, [], ["ana@example.test"]), ["21"]);
    await db.close();
});

await test("también cruza con el teléfono y el correo del contacto, y con conversaciones de id negativo", async () => {
    const db = await fresh();
    await db.exec(`insert into cw.contacts_current_v2 (organization_id, chatwoot_contact_id, phone_number, email) values ('${ORG}', -31, '+593991112233', 'ana@example.test');`);
    await db.exec(`insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels) values ('${ORG}', -31, -31, array['gestion_humana']::text[]);`);
    await as(db, "service_role");
    assert.deepEqual(await match(db, ORG, ["91112233"], []), ["-31"]);
    assert.deepEqual(await match(db, ORG, [], ["ana@example.test"]), ["-31"]);
    await db.close();
});

await test("nunca cruza con leads de otro negocio y, sin criterios, no devuelve nada", async () => {
    const db = await fresh();
    await db.exec(insertConv(OTHER_ORG, 41, "0991112233", "ana@example.test"));
    await db.exec(insertConv(ORG, 42, "0991112233", null));
    await as(db, "service_role");
    assert.deepEqual(await match(db, ORG, ["91112233"], ["ana@example.test"]), ["42"]);
    assert.deepEqual(await match(db, ORG, [], []), []);
    await db.close();
});

await test("solo service_role ejecuta el cruce: anon y authenticated no", async () => {
    const db = await fresh();
    await as(db, "service_role");
    await db.exec("set role service_role");
    await db.query("select * from public.lead_workflow_match_candidates($1, '{}'::text[], '{}'::text[])", [ORG]);
    for (const role of ["anon", "authenticated"]) {
        await db.exec(`set role ${role}`);
        await assert.rejects(
            () => db.query("select * from public.lead_workflow_match_candidates($1, '{}'::text[], '{}'::text[])", [ORG]),
            /permission denied/,
            role,
        );
    }
    await db.exec("reset role");
    await db.close();
});

await test("el Historial muestra el nombre y el contacto de una venta manual (conversación de id negativo)", async () => {
    const db = await fresh();
    await db.exec(`insert into auth.users values ('${ADVISOR}');
        insert into public.organizations values ('${ORG}');
        insert into public.user_profiles values ('${ADVISOR}', 'Asesor Uno', 'uno@example.test');`);
    await db.exec(`insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo, celular)
        values ('${ORG}', -77, -77, array['venta_exitosa']::text[], 'Juan Pérez', '0991112233');`);
    await db.exec(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, origin, owner_user_id, closed_at, amount, event_date)
        values ('${ORG}', '-77', 'venta_exitosa', 'sale', '${ADVISOR}', now(), 1500, '2026-12-05');`);
    await as(db, "service_role");
    const { rows } = await db.query("select * from public.lead_history($1)", [ORG]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].lead_name, "Juan Pérez");
    assert.equal(rows[0].contact, "0991112233");
    assert.equal(rows[0].credited_user_name, "Asesor Uno");
    assert.equal(rows[0].outcome, "sale");
    assert.equal(Number(rows[0].amount), 1500);
    await db.close();
});
