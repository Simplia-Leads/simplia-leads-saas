/**
 * Bandejas y aprobaciones, fase 4: las dos migraciones (20261216100000 y 20261216110000) contra una base real
 * (PGlite) con las tablas de las que dependen, en stub. Lo que se comprueba:
 *   1. Se aplican sobre una base vacía y la migración de datos no hace nada ahí (reproducible en pruebas).
 *   2. Un lead está una sola vez en el Historial a la vez, y volver deja espacio para otra entrada.
 *   3. `leads_to_attend` v4 sale de la etiqueta viva y de la asignación; un asesor solo ve lo suyo; lo que ya
 *      está en el Historial (o salió por la pantalla vieja) no aparece.
 *   4. `lead_history` v2 lee las entradas con su etiqueta, su origen, el monto y la fecha.
 *   5. La migración de datos es idempotente, reparte sin asesor, manda lo viejo al Historial y no toca lo demás.
 *   6. Solo `service_role` ejecuta las funciones internas, y `anon`/`authenticated` no leen las tablas.
 *   7. Una sola solicitud pendiente por lead y tipo.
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
const DATA = read("20261216110000_lead_history_data_migration.sql");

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
const OWNER = "bbbbbbbb-0000-4000-8000-000000000001";
const ADV1 = "bbbbbbbb-0000-4000-8000-000000000002";
const ADV2 = "bbbbbbbb-0000-4000-8000-000000000003";

// Lo que las migraciones dan por existente. La escalera de reparto (`assign_lead_to_advisor`) tiene su propia
// prueba: aquí el stub elige al asesor `operator` con menos leads abiertos.
const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema cw;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create type public.app_role as enum ('company_owner','company_admin','project_admin','marketing','operator','viewer');
    create table public.organizations (id uuid primary key);
    create table public.organization_members (
        organization_id uuid, user_id uuid, status text default 'active', role public.app_role, primary key (organization_id, user_id));
    create table public.organization_member_lead_settings (organization_id uuid, user_id uuid, available boolean default true);
    create table public.user_profiles (id uuid primary key, display_name text, email text);
    create table public.lead_assignments (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null, conversation_id text not null,
        product_value text, assigned_user_id uuid, status text not null default 'open', assigned_at timestamptz not null default now(),
        closed_at timestamptz, assigned_by text not null default 'auto' check (assigned_by in ('auto','admin','transfer','claim')),
        created_at timestamptz default now(), updated_at timestamptz default now(), unique (organization_id, conversation_id));
    create table public.lead_attend_outcomes (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null, conversation_id text not null,
        outcome text not null, credited_user_id uuid, actor_user_id uuid, on_behalf_of_user_id uuid, assigned_user_id uuid,
        created_at timestamptz not null default now());
    create table public.qualification_requests (
        id uuid primary key default gen_random_uuid(), organization_id uuid, conversation_id text, status text,
        revision integer default 1, state jsonb, closed_at timestamptz, opened_at timestamptz default now());
    create table public.lead_request_values (request_id uuid, field_key text, field_value jsonb);
    create table public.lead_human_replies (organization_id uuid, conversation_id text, replied_at timestamptz);
    create table cw.conversations_current_v2 (
        organization_id uuid, chatwoot_conversation_id bigint, chatwoot_contact_id bigint, labels text[] default '{}',
        nombre_completo text, celular text, correo text, last_message_at timestamptz, last_activity_at_chatwoot timestamptz,
        created_at_chatwoot timestamptz, created_at timestamptz default now(), monto_operacion text, fecha_monto_operacion text,
        conversation_custom_attributes jsonb, contact_custom_attributes jsonb, custom_attributes jsonb);
    create function public.is_organization_member(uuid) returns boolean language sql as $$ select true $$;
    create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;
    create function public.lead_attend_sees_everything(p_org uuid) returns boolean language sql as $$
        select not exists (select 1 from public.organization_members m
            where m.organization_id = p_org and m.user_id = auth.uid() and m.role = 'operator') $$;
    create function public.close_lead_assignment(p_org uuid, p_conv text) returns integer language plpgsql as $$
        declare n integer; begin
            update public.lead_assignments set status = 'closed', closed_at = now()
             where organization_id = p_org and conversation_id = p_conv and status = 'open';
            get diagnostics n = row_count; return n; end $$;
    create function public.assign_lead_to_advisor(p_org uuid, p_conv text, p_product text default null, p_project uuid default null)
    returns uuid language plpgsql as $$
        declare v uuid; begin
            select m.user_id into v from public.organization_members m
             where m.organization_id = p_org and m.status = 'active' and m.role = 'operator'
             order by (select count(*) from public.lead_assignments la where la.organization_id = p_org and la.assigned_user_id = m.user_id and la.status = 'open'), m.user_id
             limit 1;
            if v is not null then
                insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by, product_value)
                values (p_org, p_conv, v, 'open', 'auto', p_product)
                on conflict (organization_id, conversation_id) do update set assigned_user_id = v, status = 'open', assigned_at = now(), closed_at = null;
            end if;
            return v; end $$;
`;

const seedBusiness = `
    insert into auth.users values ('${OWNER}'), ('${ADV1}'), ('${ADV2}');
    insert into public.organizations values ('${ORG}');
    insert into public.organization_members values
        ('${ORG}', '${OWNER}', 'active', 'company_owner'),
        ('${ORG}', '${ADV1}', 'active', 'operator'),
        ('${ORG}', '${ADV2}', 'active', 'operator');
    insert into public.user_profiles values
        ('${OWNER}', 'Dueña Prueba', 'duena@example.test'),
        ('${ADV1}', 'Asesor Uno', 'uno@example.test'),
        ('${ADV2}', 'Asesor Dos', 'dos@example.test');
`;

const fresh = async (withMigrations = true) => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    if (withMigrations) await db.exec(SCHEMA);
    return db;
};
const as = async (db, role, uid = null) => {
    await db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid ?? ""}', false);`);
};
const conv = (id, labels, extra = null) => {
    const list = labels.map((label) => `'${label}'`).join(",");
    return `insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo, last_message_at${extra ? `, ${extra.cols}` : ""})
        values ('${ORG}', ${id}, ${1000 + id}, array[${list}]::text[], 'Lead ${id}', now()${extra ? `, ${extra.vals}` : ""});`;
};
const count = async (db, sql) => (await db.query(sql)).rows[0].n;

await test("las dos migraciones se aplican sobre una base vacía y la de datos no hace nada ahí", async () => {
    const db = await fresh();
    await db.exec(DATA);
    for (const table of ["lead_history_entries", "lead_approval_requests"]) {
        assert.equal(await count(db, `select count(*)::int as n from public.${table}`), 0, table);
    }
    await db.close();
});

await test("la migración de datos es idempotente: correrla dos veces deja lo mismo", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(conv(1, ["venta_exitosa"], { cols: "monto_operacion, fecha_monto_operacion", vals: "'1.250,50x', '2026-11-30'" }));
    await db.exec(conv(2, ["venta_exitosa"], {
        cols: "monto_operacion, fecha_monto_operacion, conversation_custom_attributes",
        vals: "'980.5', '2026-12-01T10:00:00Z', '{\"responsable\":\"asesor uno\"}'::jsonb",
    }));
    await db.exec(conv(3, ["tiene_dudas"]));
    await db.exec(`insert into public.lead_attend_outcomes (organization_id, conversation_id, outcome, credited_user_id) values ('${ORG}', '5', 'appointment', '${ADV1}');`);
    const snapshot = "select conversation_id, exit_label, origin, owner_user_id, amount::text as amount, event_date::text as event_date from public.lead_history_entries order by conversation_id";
    await db.exec(DATA);
    const first = (await db.query(snapshot)).rows;
    await db.exec(DATA);
    const second = (await db.query(snapshot)).rows;
    assert.deepEqual(second, first);
    const byConv = Object.fromEntries(first.map((row) => [row.conversation_id, row]));
    // Una venta con un monto que no se puede leer entra igual, sin monto.
    assert.equal(byConv["1"].exit_label, "venta_exitosa");
    assert.equal(byConv["1"].amount, null);
    assert.equal(byConv["1"].event_date, "2026-11-30");
    // El responsable que coincide con UN miembro es el dueño; el monto y la fecha se leen.
    assert.equal(byConv["2"].owner_user_id, ADV1);
    assert.equal(byConv["2"].amount, "980.5");
    assert.equal(byConv["2"].event_date, "2026-12-01");
    // La cita de la pantalla vieja pasa con su etiqueta humana.
    assert.equal(byConv["5"].exit_label, "cita_agendada_humano");
    assert.equal(byConv["5"].origin, "resolved");
    // El lead reciente con la etiqueta de dudas NO pasa al Historial: se reparte.
    assert.equal(byConv["3"], undefined);
    await db.close();
});

await test("lo reciente sin asesor se reparte y lo de más de 30 días pasa al Historial como migración", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(conv(10, ["tiene_dudas"]));
    await db.exec(conv(11, ["gestion_humana"]));
    await db.exec(`insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, labels, last_message_at, created_at)
        values ('${ORG}', 12, array['gestion_humana'], now() - interval '40 days', now() - interval '41 days');`);
    await db.exec(`insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by)
        values ('${ORG}', '12', null, 'open', 'auto');`);
    await db.exec(conv(13, ["interesado"]));
    await db.exec(DATA);
    const assigned = (await db.query("select conversation_id, assigned_user_id, status from public.lead_assignments order by conversation_id")).rows;
    const open = assigned.filter((row) => row.status === "open" && row.assigned_user_id);
    assert.deepEqual(open.map((row) => row.conversation_id).sort(), ["10", "11"]);
    assert.notEqual(open[0].assigned_user_id, open[1].assigned_user_id, "cada uno ve la carga que dejó el anterior");
    const old = (await db.query("select origin, exit_label, owner_user_id from public.lead_history_entries where conversation_id = '12'")).rows;
    assert.deepEqual(old, [{ origin: "migration", exit_label: "solicita_informacion", owner_user_id: null }]);
    assert.equal(assigned.find((row) => row.conversation_id === "12").status, "closed");
    // Un lead que no estaba en las bandejas no se toca.
    assert.equal(await count(db, "select count(*)::int as n from public.lead_history_entries where conversation_id = '13'"), 0);
    await db.close();
});

await test("un lead está una sola vez en el Historial; volver deja espacio para otra entrada", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(conv(20, ["gestion_humana"]));
    await db.exec(`insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by) values ('${ORG}', '20', '${ADV1}', 'open', 'admin');`);
    const first = (await db.query(`select public.lead_workflow_open_history('${ORG}', '20', 'cita_agendada_humano', 'resolved', '${ADV1}', '${ADV1}') as id`)).rows[0].id;
    // La cita pasa a venta: la MISMA entrada, con su monto, no una segunda.
    const second = (await db.query(`select public.lead_workflow_open_history('${ORG}', '20', 'venta_exitosa', 'sale', '${ADV1}', '${ADV1}', null, 500, '2026-12-20', null) as id`)).rows[0].id;
    assert.equal(second, first);
    const rows = (await db.query("select exit_label, origin, amount::text as amount, event_date::text as event_date from public.lead_history_entries where conversation_id = '20'")).rows;
    assert.deepEqual(rows, [{ exit_label: "venta_exitosa", origin: "sale", amount: "500", event_date: "2026-12-20" }]);
    assert.equal((await db.query("select status from public.lead_assignments where conversation_id = '20'")).rows[0].status, "closed", "cerrar la asignación libera al asesor");
    // Volver: la entrada se marca y otra puede abrirse.
    const back = (await db.query(`select public.lead_workflow_return_history('${ORG}', '20', '${OWNER}') as r`)).rows[0].r;
    assert.equal(back.owner_user_id, ADV1);
    assert.equal(back.exit_label, "venta_exitosa");
    assert.equal((await db.query(`select public.lead_workflow_return_history('${ORG}', '20', '${OWNER}') as r`)).rows[0].r, null, "ya no estaba");
    const again = (await db.query(`select public.lead_workflow_open_history('${ORG}', '20', 'interesado', 'resolved', '${ADV1}') as id`)).rows[0].id;
    assert.notEqual(again, first);
    assert.equal(await count(db, "select count(*)::int as n from public.lead_history_entries where conversation_id = '20'"), 2);
    // Una etiqueta de salida vacía, un origen inválido o una conversación inválida se rechazan.
    await assert.rejects(db.query(`select public.lead_workflow_open_history('${ORG}', '21', '  ', 'resolved')`), /etiqueta/);
    await assert.rejects(db.query(`select public.lead_workflow_open_history('${ORG}', '21', 'interesado', 'inventado')`), /Origen/);
    await assert.rejects(db.query(`select public.lead_workflow_open_history('${ORG}', 'abc', 'interesado', 'resolved')`), /Conversación/);
    await db.close();
});

await test("el lead extra enlaza a la conversación anterior de la misma persona, solo si salió con cita o venta", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(`insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels) values
        ('${ORG}', 30, 77, array['venta_exitosa']), ('${ORG}', 31, 77, array['gestion_humana']), ('${ORG}', 32, 88, array['gestion_humana']);`);
    await db.query(`select public.lead_workflow_open_history('${ORG}', '30', 'venta_exitosa', 'sale', '${ADV1}')`);
    await db.query(`select public.lead_workflow_open_history('${ORG}', '31', 'interesado', 'resolved', '${ADV1}')`);
    await db.query(`select public.lead_workflow_open_history('${ORG}', '32', 'interesado', 'resolved', '${ADV1}')`);
    const previous = Object.fromEntries((await db.query("select conversation_id, previous_conversation_id from public.lead_history_entries")).rows.map((r) => [r.conversation_id, r.previous_conversation_id]));
    assert.equal(previous["31"], "30");
    assert.equal(previous["32"], null, "otra persona");
    await as(db, "service_role");
    const link = (await db.query(`select previous_conversation_id, exit_label from public.lead_previous_lead('${ORG}', '31')`)).rows;
    assert.deepEqual(link, [{ previous_conversation_id: "30", exit_label: "venta_exitosa" }]);
    await db.close();
});

await test("Leads por atender v4: sale de la etiqueta y la asignación, el asesor ve solo lo suyo y el Historial no aparece", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(conv(40, ["tiene_dudas"]));
    await db.exec(conv(41, ["gestion_humana"]));
    await db.exec(conv(42, ["gestion_humana"]));
    await db.exec(conv(43, ["gestion_humana"]));
    await db.exec(conv(44, ["fuera_de_horario"]));
    await db.exec(conv(45, ["interesado"]));
    await db.exec(`insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by) values
        ('${ORG}', '41', '${ADV1}', 'open', 'admin'),
        ('${ORG}', '42', '${ADV2}', 'open', 'auto'),
        ('${ORG}', '43', '${ADV1}', 'open', 'auto');`);
    // El 43 ya salió al Historial.
    await db.query(`select public.lead_workflow_open_history('${ORG}', '43', 'interesado', 'resolved', '${ADV1}')`);

    await as(db, "authenticated", OWNER);
    const all = (await db.query(`select conversation_id, reason, assigned_user_id from public.leads_to_attend('${ORG}')`)).rows;
    assert.deepEqual(all.map((row) => row.conversation_id), ["40", "41", "42"], "dudas primero; fuera de horario, interesado e Historial no entran");
    assert.deepEqual(all.map((row) => row.reason), ["asked_for_person", "assigned", "handed_off"]);
    assert.equal(all[0].assigned_user_id, null, "sin asesor = sin asignar");

    await as(db, "authenticated", ADV1);
    const mine = (await db.query(`select conversation_id from public.leads_to_attend('${ORG}')`)).rows.map((row) => row.conversation_id);
    assert.deepEqual(mine, ["41"], "el asesor solo ve lo asignado a él");

    // Lo que la pantalla vieja todavía escribe (lead_attend_outcomes más nuevo que la asignación) también lo saca.
    await as(db, "service_role");
    await db.exec(`insert into public.lead_attend_outcomes (organization_id, conversation_id, outcome, credited_user_id, created_at)
        values ('${ORG}', '41', 'sent_to_history', '${ADV1}', now() + interval '1 minute');`);
    const after = (await db.query(`select conversation_id from public.leads_to_attend('${ORG}')`)).rows.map((row) => row.conversation_id);
    assert.deepEqual(after, ["40", "42"]);
    await db.close();
});

await test("Historial v2: lee las entradas con etiqueta, origen, monto y fecha; el asesor solo las suyas; lo viejo no se repite", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(conv(50, ["venta_exitosa"]));
    await db.exec(conv(51, ["interesado"]));
    await db.exec(conv(52, ["cita_agendada_humano"]));
    await db.query(`select public.lead_workflow_open_history('${ORG}', '50', 'venta_exitosa', 'sale', '${ADV1}', '${ADV1}', null, 1200, '2026-12-10', null)`);
    await db.query(`select public.lead_workflow_open_history('${ORG}', '51', 'interesado', 'resolved', '${ADV2}')`);
    await db.query(`select public.lead_workflow_open_history('${ORG}', '52', 'cita_agendada_humano', 'resolved', '${ADV1}', null, null, null, '2026-12-22', '15:30')`);
    await db.exec(`insert into public.lead_attend_outcomes (organization_id, conversation_id, outcome, credited_user_id, created_at)
        values ('${ORG}', '53', 'sale', '${ADV1}', now() - interval '1 hour'),
               ('${ORG}', '50', 'sale', '${ADV1}', now() - interval '2 hours');`);
    await as(db, "authenticated", OWNER);
    const rows = (await db.query(`select conversation_id, outcome, exit_label, origin, amount::text as amount, event_date::text as event_date, event_time::text as event_time, credited_user_name from public.lead_history('${ORG}')`)).rows;
    const byConv = Object.fromEntries(rows.map((row) => [row.conversation_id, row]));
    assert.deepEqual(Object.keys(byConv).sort(), ["50", "51", "52", "53"], "el 50 no se repite por su fila vieja");
    assert.equal(byConv["50"].outcome, "sale");
    assert.equal(byConv["50"].amount, "1200");
    assert.equal(byConv["50"].event_date, "2026-12-10");
    assert.equal(byConv["50"].credited_user_name, "Asesor Uno");
    assert.equal(byConv["51"].outcome, "resolved");
    assert.equal(byConv["52"].outcome, "appointment");
    assert.equal(byConv["52"].event_time, "15:30:00");
    assert.equal(byConv["53"].outcome, "sale");
    assert.equal(byConv["53"].origin, "sale");

    await as(db, "authenticated", ADV1);
    const mine = (await db.query(`select conversation_id from public.lead_history('${ORG}')`)).rows.map((row) => row.conversation_id).sort();
    assert.deepEqual(mine, ["50", "52", "53"]);
    // Un lead que volvió a Leads por atender ya no está en el Historial.
    await as(db, "service_role");
    await db.query(`select public.lead_workflow_return_history('${ORG}', '51', '${OWNER}')`);
    const left = (await db.query(`select conversation_id from public.lead_history('${ORG}')`)).rows.map((row) => row.conversation_id);
    assert.ok(!left.includes("51"));
    await db.close();
});

await test("liberar el traspaso saca la solicitud de `handoff` y sube la revisión", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(`insert into public.qualification_requests (organization_id, conversation_id, status, revision, state) values
        ('${ORG}', '60', 'handoff', 3, '{"status":"handoff","handoffReason":"human_request","handoffNodeKey":"n1","handoffFromData":true,"path":[1]}'),
        ('${ORG}', '61', 'qualified', 1, '{"status":"qualified"}');`);
    assert.equal((await db.query(`select public.lead_workflow_release_handoff('${ORG}', '60') as n`)).rows[0].n, 1);
    assert.equal((await db.query(`select public.lead_workflow_release_handoff('${ORG}', '61') as n`)).rows[0].n, 0);
    const row = (await db.query("select status, revision, state from public.qualification_requests where conversation_id = '60'")).rows[0];
    assert.equal(row.status, "qualified");
    assert.equal(row.revision, 4);
    assert.deepEqual(row.state, { status: "qualified", path: [1] });
    await db.close();
});

await test("una sola solicitud pendiente por lead y tipo; una resuelta no estorba", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    const insert = (status, type = "sale_won") =>
        db.query(`insert into public.lead_approval_requests (organization_id, type, status, conversation_id, requester_user_id) values ('${ORG}', '${type}', '${status}', '70', '${ADV1}')`);
    await insert("pending");
    await assert.rejects(insert("pending"), /lead_approval_requests_one_pending|duplicate key/);
    await insert("pending", "sale_lost");
    await insert("approved");
    await insert("obsolete");
    await assert.rejects(db.query(`insert into public.lead_approval_requests (organization_id, type, conversation_id) values ('${ORG}', 'inventado', '71')`), /check/);
    await assert.rejects(db.query(`insert into public.lead_approval_requests (organization_id, type, status, conversation_id) values ('${ORG}', 'sale_won', 'quizas', '72')`), /check/);
    await db.close();
});

await test("anon y authenticated no leen las tablas ni ejecutan las funciones internas; service_role sí", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, origin) values ('${ORG}', '80', 'interesado', 'resolved');`);
    await db.exec("grant usage on schema public, cw, auth to anon, authenticated, service_role;");
    for (const role of ["anon", "authenticated"]) {
        for (const table of ["lead_history_entries", "lead_approval_requests"]) {
            await db.exec(`set role ${role};`);
            await assert.rejects(db.query(`select * from public.${table}`), /permission denied/, `${role} ${table}`);
            await db.exec("reset role;");
        }
        for (const fn of [
            `public.lead_workflow_assign('${ORG}', '80', '${ADV1}')`,
            `public.lead_workflow_assign_auto('${ORG}', '80')`,
            `public.lead_workflow_open_history('${ORG}', '80', 'interesado', 'resolved')`,
            `public.lead_workflow_return_history('${ORG}', '80')`,
            `public.lead_workflow_release_handoff('${ORG}', '80')`,
        ]) {
            await db.exec(`set role ${role};`);
            await assert.rejects(db.query(`select ${fn}`), /permission denied/, `${role} ${fn}`);
            await db.exec("reset role;");
        }
    }
    // service_role ejecuta (las tablas de los stubs son del superusuario de la prueba: se le da lo mínimo).
    await db.exec("grant all on all tables in schema public to service_role; grant select on all tables in schema cw to service_role;");
    await db.exec("set role service_role;");
    const { rows } = await db.query(`select public.lead_workflow_return_history('${ORG}', '80') as r`);
    assert.equal(rows[0].r.exit_label, "interesado");
    await db.exec("reset role;");
    await db.close();
});

await test("la asignación directa exige un miembro activo y respeta el origen permitido", async () => {
    const db = await fresh();
    await db.exec(seedBusiness);
    await db.exec(`update public.organization_members set status = 'inactive' where user_id = '${ADV2}';`);
    await assert.rejects(db.query(`select public.lead_workflow_assign('${ORG}', '90', '${ADV2}')`), /miembro activo/);
    await assert.rejects(db.query(`select public.lead_workflow_assign('${ORG}', '90', '${ADV1}', 'inventado')`), /Origen/);
    await db.query(`select public.lead_workflow_assign('${ORG}', '90', '${ADV1}', 'transfer')`);
    const prev = (await db.query(`select public.lead_workflow_assign('${ORG}', '90', '${OWNER}', 'admin') as r`)).rows[0].r;
    assert.equal(prev.previous_user_id, ADV1);
    const row = (await db.query("select assigned_user_id, assigned_by, status from public.lead_assignments where conversation_id = '90'")).rows[0];
    assert.deepEqual(row, { assigned_user_id: OWNER, assigned_by: "admin", status: "open" });
    await db.close();
});
