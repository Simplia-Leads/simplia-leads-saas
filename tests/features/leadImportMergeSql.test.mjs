/**
 * Unir un lead importado con su conversación real: la migración 20261221170000 contra una base real (PGlite), sobre las
 * tablas de la fase 4 (las mismas piezas de `leadWorkflowSql.test.mjs`) más los contactos y los eventos de `cw`.
 *   1. Se aplica sobre una base vacía y dos veces seguidas (`create or replace`).
 *   2. EL FALLO: con lo que había antes, la importación y la conversación real de la misma persona quedaban como dos
 *      conversaciones (`leads_to_attend` lista la sintética y el Listado la real, ninguna sabe de la otra).
 *   3. `lead_import_merge_candidates` encuentra solo importaciones sintéticas (id negativo y `lead_import`): cruza por
 *      los últimos 8 dígitos o por correo, trae el asesor y lo del Excel, y NO trae una venta manual ni otro negocio.
 *   4. `lead_import_retire_synthetic` retira la asignación, la conversación, sus eventos y su contacto; deja la real; es
 *      idempotente; no retira si la real todavía no está guardada ni si la sintética sigue en el Historial.
 *   5. Solo `service_role` ejecuta las dos funciones.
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
const MERGE = read("20261221170000_lead_import_merge.sql");
// La misma candidata con el producto de una carga «por producto» (Codex, PR #187).
const MERGE_PRODUCT = read("20261229191000_lead_import_merge_product.sql");

// Las piezas que las migraciones dan por existentes, tal como las arma la prueba de la fase 4 (una sola definición).
const phase4 = fs.readFileSync(path.join(here, "leadWorkflowSql.test.mjs"), "utf8");
const STUBS = phase4.match(/const STUBS = `([\s\S]*?)`;\r?\n/)?.[1];
assert.ok(STUBS, "no se pudo leer la base de la fase 4: ¿cambió leadWorkflowSql.test.mjs?");
const EXTRA = `
    alter table cw.conversations_current_v2 add column source_system text;
    alter table cw.conversations_current_v2 add primary key (organization_id, chatwoot_conversation_id);
    create table cw.contacts_current_v2 (
        organization_id uuid, chatwoot_contact_id bigint, name text, phone_number text, email text, lead_identity_key text,
        primary key (organization_id, chatwoot_contact_id));
    create table cw.conversation_label_events_v2 (
        organization_id uuid, id bigserial, chatwoot_conversation_id bigint, event_key text,
        primary key (organization_id, id),
        foreign key (organization_id, chatwoot_conversation_id)
            references cw.conversations_current_v2 (organization_id, chatwoot_conversation_id) on delete cascade);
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
    await db.exec(MERGE);
    await db.exec(MERGE_PRODUCT);
    await db.exec(`
        insert into auth.users values ('${ADVISOR}');
        insert into public.organizations values ('${ORG}'), ('${OTHER_ORG}');
        insert into public.organization_members values ('${ORG}', '${ADVISOR}', 'active', 'operator');
    `);
    return db;
};
const as = async (db, role, uid = null) => {
    await db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid ?? ""}', false);`);
};

/** Lo que `createSyntheticLead` deja: contacto y conversación negativos, `gestion_humana`, la asignación y un evento. */
const importedLead = (org, id, phone, email, source = "lead_import") => `
    insert into cw.contacts_current_v2 (organization_id, chatwoot_contact_id, name, phone_number, email, lead_identity_key)
    values ('${org}', ${id - 5000}, 'Lead Importado', ${phone ? `'${phone}'` : "null"}, ${email ? `'${email}'` : "null"}, 'lead_import:${id}');
    insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo,
        celular, correo, source_system, conversation_custom_attributes, last_message_at)
    values ('${org}', ${id}, ${id - 5000}, array['gestion_humana']::text[], 'Lead Importado',
        ${phone ? `'${phone}'` : "null"}, ${email ? `'${email}'` : "null"}, '${source}',
        '{"resumen_historial":"Pidió cotización","ultima_interaccion":"2026-12-01","cedula":"0000000001"}'::jsonb, now());
    insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by)
    values ('${org}', '${id}', '${ADVISOR}', 'open', 'admin');
    insert into cw.conversation_label_events_v2 (organization_id, chatwoot_conversation_id, event_key) values ('${org}', ${id}, 'e${id}');
`;
const realLead = (org, id, phone, email) => `
    insert into cw.contacts_current_v2 (organization_id, chatwoot_contact_id, name, phone_number, email, lead_identity_key)
    values ('${org}', ${id}, 'Lead Real', ${phone ? `'${phone}'` : "null"}, ${email ? `'${email}'` : "null"}, 'real:${id}');
    insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo,
        celular, correo, last_message_at)
    values ('${org}', ${id}, ${id}, array['interesado']::text[], 'Lead Real',
        ${phone ? `'${phone}'` : "null"}, ${email ? `'${email}'` : "null"}, now());
`;
const candidates = async (db, org, tails, emails) =>
    (await db.query(
        "select conversation_id::text as id, owner_user_id, history_open, summary, last_interaction, cedula, product from public.lead_import_merge_candidates($1, $2::text[], $3::text[]) order by 1",
        [org, tails, emails],
    )).rows;
const retire = async (db, org, synthetic, real) =>
    (await db.query("select public.lead_import_retire_synthetic($1, $2::bigint, $3::bigint) as done", [org, synthetic, real])).rows[0].done;
const count = async (db, sql) => Number((await db.query(sql)).rows[0].n);

await test("la migración se aplica sobre una base vacía y se puede aplicar dos veces", async () => {
    // `fresh` ya aplicó las dos, en orden. La vigente (20261229191000) se puede repetir: borra y crea. La anterior no
    // se repite encima de ella (cambia las columnas, 42P13), y no hace falta: las migraciones corren una vez y en orden.
    const db = await fresh();
    await db.exec(MERGE_PRODUCT);
    await db.close();
    const onlyFirst = new PGlite();
    await onlyFirst.exec("set check_function_bodies = off;");
    await onlyFirst.exec(STUBS);
    await onlyFirst.exec(EXTRA);
    await onlyFirst.exec(SCHEMA);
    await onlyFirst.exec(MERGE);
    await onlyFirst.exec(MERGE);
    await onlyFirst.exec(MERGE_PRODUCT);
    await onlyFirst.close();
});

await test("la candidata trae el producto de la carga «por producto»: el atributo o, sin él, el de su asignación", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(importedLead(ORG, -1002, "+593990000002", null));
    await db.exec(importedLead(ORG, -1003, "+593990000003", null));
    await db.exec(`
        update cw.conversations_current_v2
           set conversation_custom_attributes = conversation_custom_attributes || '{"producto":"Seguro Vehicular"}'::jsonb
         where chatwoot_conversation_id = -1001;
        update public.lead_assignments set product_value = 'Plan de Salud' where conversation_id = '-1002';
    `);
    await as(db, "service_role");
    const rows = await candidates(db, ORG, ["90000001", "90000002", "90000003"], []);
    assert.deepEqual(rows.map((row) => [row.id, row.product]), [["-1001", "Seguro Vehicular"], ["-1002", "Plan de Salud"], ["-1003", null]]);
    await db.close();
});

await test("EL FALLO: sin la unión, la importación y la conversación real de la misma persona son dos leads", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(realLead(ORG, 501, "+593990000001", null));
    await as(db, "service_role");
    // Dos conversaciones para un mismo teléfono: la sintética con asesor y la real sin nadie.
    assert.equal(await count(db, `select count(*) as n from cw.conversations_current_v2 where organization_id = '${ORG}' and right(celular, 8) = '90000001'`), 2);
    assert.equal(await count(db, `select count(*) as n from public.lead_assignments where organization_id = '${ORG}' and status = 'open'`), 1);
    assert.equal(await count(db, `select count(*) as n from public.lead_assignments where organization_id = '${ORG}' and conversation_id = '501'`), 0);
    await db.close();
});

await test("los candidatos son solo importaciones sintéticas y traen el asesor y lo del Excel", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(importedLead(ORG, -1002, null, "ana@example.test"));
    await db.exec(importedLead(ORG, -1003, "+593990000003", null, "dashboard_manual"));
    await db.exec(importedLead(OTHER_ORG, -1004, "+593990000001", null));
    await db.exec(realLead(ORG, 501, "+593990000001", null));
    await as(db, "service_role");

    const byPhone = await candidates(db, ORG, ["90000001"], []);
    assert.deepEqual(byPhone.map((row) => row.id), ["-1001"], "la real (501) y el otro negocio no cuentan");
    assert.equal(byPhone[0].owner_user_id, ADVISOR);
    assert.equal(byPhone[0].history_open, false);
    assert.equal(byPhone[0].summary, "Pidió cotización");
    assert.equal(byPhone[0].last_interaction, "2026-12-01");
    assert.equal(byPhone[0].cedula, "0000000001");

    assert.deepEqual((await candidates(db, ORG, [], ["ana@example.test"])).map((row) => row.id), ["-1002"]);
    assert.deepEqual(await candidates(db, ORG, ["90000003"], []), [], "una venta manual no se une");
    assert.deepEqual(await candidates(db, ORG, [], []), [], "sin criterios no devuelve nada");
    await db.close();
});

await test("una importación que ya está en el Historial lo dice", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(`insert into public.lead_history_entries (organization_id, conversation_id, owner_user_id, exit_label, origin)
        values ('${ORG}', '-1001', '${ADVISOR}', 'cita_agendada_humano', 'resolved');`);
    await as(db, "service_role");
    assert.equal((await candidates(db, ORG, ["90000001"], []))[0].history_open, true);
    await db.close();
});

await test("retirar la sintética deja una sola conversación, sin asignación ni eventos ni contacto huérfanos", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(realLead(ORG, 501, "+593990000001", null));
    await as(db, "service_role");

    assert.equal(await retire(db, ORG, -1001, 501), true);
    assert.equal(await count(db, `select count(*) as n from cw.conversations_current_v2 where organization_id = '${ORG}'`), 1);
    assert.equal(await count(db, `select count(*) as n from cw.conversations_current_v2 where organization_id = '${ORG}' and chatwoot_conversation_id = 501`), 1);
    assert.equal(await count(db, `select count(*) as n from public.lead_assignments where conversation_id = '-1001'`), 0);
    assert.equal(await count(db, `select count(*) as n from cw.conversation_label_events_v2 where chatwoot_conversation_id = -1001`), 0);
    assert.equal(await count(db, `select count(*) as n from cw.contacts_current_v2 where chatwoot_contact_id = -6001`), 0);
    assert.equal(await count(db, `select count(*) as n from cw.contacts_current_v2 where chatwoot_contact_id = 501`), 1, "el contacto real se conserva");
    await db.close();
});

await test("retirar es idempotente y no toca el negocio de al lado", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(importedLead(OTHER_ORG, -1001, "+593990000001", null));
    await db.exec(realLead(ORG, 501, "+593990000001", null));
    await as(db, "service_role");
    assert.equal(await retire(db, ORG, -1001, 501), true);
    assert.equal(await retire(db, ORG, -1001, 501), false, "la segunda vez no hay nada que retirar");
    assert.equal(await count(db, `select count(*) as n from cw.conversations_current_v2 where organization_id = '${OTHER_ORG}'`), 1);
    await db.close();
});

await test("no retira si la conversación real todavía no está guardada: sería perder lo único que queda del lead", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await as(db, "service_role");
    assert.equal(await retire(db, ORG, -1001, 501), false);
    assert.equal(await count(db, `select count(*) as n from cw.conversations_current_v2 where chatwoot_conversation_id = -1001`), 1);
    await db.close();
});

await test("no retira una importación que sigue en el Historial, ni una venta manual", async () => {
    const db = await fresh();
    await db.exec(importedLead(ORG, -1001, "+593990000001", null));
    await db.exec(importedLead(ORG, -1003, "+593990000003", null, "dashboard_manual"));
    await db.exec(realLead(ORG, 501, "+593990000001", null));
    await db.exec(`insert into public.lead_history_entries (organization_id, conversation_id, owner_user_id, exit_label, origin)
        values ('${ORG}', '-1001', '${ADVISOR}', 'venta_exitosa', 'sale');`);
    await as(db, "service_role");
    assert.equal(await retire(db, ORG, -1001, 501), false);
    assert.equal(await retire(db, ORG, -1003, 501), false);
    assert.equal(await count(db, `select count(*) as n from cw.conversations_current_v2 where chatwoot_conversation_id < 0`), 2);
    await db.close();
});

await test("los ids deben ser (sintético negativo, real positivo)", async () => {
    const db = await fresh();
    await as(db, "service_role");
    await assert.rejects(() => retire(db, ORG, 501, 502), /Conversación inválida/);
    await assert.rejects(() => retire(db, ORG, -1001, -1002), /Conversación inválida/);
    await db.close();
});

await test("solo service_role ejecuta las dos funciones", async () => {
    const db = await fresh();
    for (const role of ["anon", "authenticated"]) {
        await db.exec(`set role ${role};`);
        await assert.rejects(() => db.query("select * from public.lead_import_merge_candidates($1, '{}'::text[], '{}'::text[])", [ORG]), /permission denied/);
        await assert.rejects(() => db.query("select public.lead_import_retire_synthetic($1, -1, 1)", [ORG]), /permission denied/);
        await db.exec("reset role;");
    }
    await as(db, "authenticated", ADVISOR);
    await assert.rejects(() => db.query("select * from public.lead_import_merge_candidates($1, '{}'::text[], '{}'::text[])", [ORG]), /No autorizado/);
    await db.close();
});

if (process.exitCode) process.exit(process.exitCode);
