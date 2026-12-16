/**
 * Inscribir un lead del Historial en el seguimiento automático (migración 20261217210000) contra una base real
 * (PGlite) con las tablas de las que depende, en stub. Lo que se comprueba:
 *   1. Se aplica sobre una base vacía (con la migración del Historial antes) y es idempotente.
 *   2. Una sola inscripción vigente por lead; la repetida devuelve la misma, y una vencida no estorba a la nueva.
 *   3. Solo «solicita información» e «interesado» se inscriben, y solo con el lead abierto en el Historial.
 *   4. El disparador cierra la inscripción al salir del Historial: `replied` si lo sacó el sistema al responder,
 *      `cancelled` si lo sacó una persona, `expired` si ya vencía.
 *   5. `followup_enrollment_context` reúne canal, último mensaje del cliente, la campaña y lo ya enviado, y trae el
 *      envío apagado de fábrica (`billing_settings.followup_enrollment`).
 *   6. Ni `anon` ni `authenticated` leen la tabla ni ejecutan las funciones; `service_role` sí.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, "..", "..", "supabase", "migrations");
const read = (name) => fs.readFileSync(path.join(migrations, name), "utf8");
const HISTORY = read("20261216100000_lead_history_and_approvals.sql");
const ENROLL = read("20261217210000_followup_enrollments.sql");
const CAMPAIGNS = read("20261109190000_campaigns_window_and_templates.sql");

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

// `campaign_channel_kind` sale de la migración real (no se copia a mano): si cambia, esta prueba lo ve.
const channelKindFunction = CAMPAIGNS.match(/create or replace function public\.campaign_channel_kind[\s\S]*?\$\$;/)?.[0];
assert.ok(channelKindFunction, "campaign_channel_kind existe en la migración de campañas");

const ORG = "aaaaaaaa-0000-4000-8000-000000000001";
const OWNER = "bbbbbbbb-0000-4000-8000-000000000001";
const ADV1 = "bbbbbbbb-0000-4000-8000-000000000002";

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
        organization_id uuid, chatwoot_conversation_id bigint, chatwoot_contact_id bigint, chatwoot_inbox_id bigint, labels text[] default '{}',
        nombre_completo text, celular text, correo text, last_message_at timestamptz, last_activity_at_chatwoot timestamptz,
        created_at_chatwoot timestamptz, created_at timestamptz default now(), monto_operacion text, fecha_monto_operacion text,
        conversation_custom_attributes jsonb, contact_custom_attributes jsonb, custom_attributes jsonb);
    create table cw.inboxes_v2 (organization_id uuid, chatwoot_inbox_id bigint, channel_type text);
    create table cw.messages_v2 (organization_id uuid, chatwoot_conversation_id bigint, message_direction text, is_private boolean, created_at_chatwoot timestamptz);
    create table public.organization_channel_bot_settings (
        organization_id uuid, chatwoot_account_id bigint default 1, chatwoot_inbox_id bigint, bot_enabled boolean default true);
    create table public.organization_campaign_settings (
        organization_id uuid primary key, enabled boolean default false, enabled_at timestamptz,
        step_1_delay_minutes integer default 20, step_1_message text, step_2_delay_minutes integer default 180, step_2_message text,
        grace_minutes integer default 10, quiet_recent_minutes integer default 15);
    create table public.n8n_followups_sent (organization_id uuid, conversation_id text, followup_key text, status text);
    create table public.billing_settings (key text primary key, value jsonb not null, is_public boolean not null default false);
    create function public.is_organization_member(uuid) returns boolean language sql as $$ select true $$;
    create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;
    create function public.lead_attend_sees_everything(p_org uuid) returns boolean language sql as $$ select true $$;
    create function public.close_lead_assignment(p_org uuid, p_conv text) returns integer language plpgsql as $$
        begin return 0; end $$;
    create function public.assign_lead_to_advisor(p_org uuid, p_conv text, p_product text default null, p_project uuid default null)
    returns uuid language sql as $$ select null::uuid $$;
    ${channelKindFunction}
`;

const fresh = async () => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    await db.exec(HISTORY);
    await db.exec(ENROLL);
    await db.exec(`
        insert into auth.users values ('${OWNER}'), ('${ADV1}');
        insert into public.organizations values ('${ORG}');
        insert into public.organization_members values ('${ORG}', '${OWNER}', 'active', 'company_owner'), ('${ORG}', '${ADV1}', 'active', 'operator');
    `);
    return db;
};

const inHistory = (db, conversation, label = "interesado", owner = ADV1) => db.exec(
    `insert into public.lead_history_entries (organization_id, conversation_id, exit_label, origin, owner_user_id)
     values ('${ORG}', '${conversation}', '${label}', 'resolved', '${owner}');`,
);
const enroll = (db, conversation, { label = "interesado", expiresInHours = 20, by = ADV1 } = {}) => db.query(
    `select public.lead_workflow_enroll_followup('${ORG}', '${conversation}', '${label}', ${by ? `'${by}'` : "null"}, '${ADV1}', null, 'whatsapp',
        now() - interval '1 hour', now() + interval '${expiresInHours} hours', '{"headline":"x"}'::jsonb) as id`,
);
const statusOf = async (db, conversation) =>
    (await db.query(`select status, end_reason from public.followup_enrollments where conversation_id = '${conversation}' order by created_at desc, id limit 1`)).rows[0];

await test("la migración se aplica sobre una base vacía y se puede repetir", async () => {
    const db = await fresh();
    await db.exec(ENROLL);
    assert.equal((await db.query("select count(*)::int as n from public.followup_enrollments")).rows[0].n, 0);
    // La llave del envío nace apagada y repetir la migración no la pisa.
    await db.exec(`update public.billing_settings set value = '{"delivery_enabled": true}' where key = 'followup_enrollment'`);
    await db.exec(ENROLL);
    assert.equal((await db.query("select value->>'delivery_enabled' as v from public.billing_settings where key = 'followup_enrollment'")).rows[0].v, "true");
    await db.close();
});

await test("la llave de envío desde el Historial nace apagada", async () => {
    const db = await fresh();
    assert.equal((await db.query("select value->>'delivery_enabled' as v from public.billing_settings where key = 'followup_enrollment'")).rows[0].v, "false");
    await db.close();
});

await test("inscribe a un lead del Historial; repetir devuelve la misma inscripción vigente", async () => {
    const db = await fresh();
    await inHistory(db, "101");
    const first = (await enroll(db, "101")).rows[0].id;
    const second = (await enroll(db, "101")).rows[0].id;
    assert.ok(first);
    assert.equal(second, first);
    assert.equal((await db.query("select count(*)::int as n from public.followup_enrollments where status = 'active'")).rows[0].n, 1);
    const row = (await db.query("select history_entry_id is not null as linked, owner_user_id, enrolled_by, channel_kind from public.followup_enrollments")).rows[0];
    assert.deepEqual(row, { linked: true, owner_user_id: ADV1, enrolled_by: ADV1, channel_kind: "whatsapp" });
    await db.close();
});

await test("solo se inscribe lo que está abierto en el Historial y con las dos etiquetas permitidas", async () => {
    const db = await fresh();
    await assert.rejects(enroll(db, "102"), /no está en el Historial/);
    await inHistory(db, "103", "desinteresado");
    await assert.rejects(enroll(db, "103", { label: "desinteresado" }), /no se inscribe/);
    await inHistory(db, "104", "cita_agendada_humano");
    await assert.rejects(enroll(db, "104", { label: "cita_agendada_humano" }), /no se inscribe/);
    await assert.rejects(db.query(
        `insert into public.followup_enrollments (organization_id, conversation_id, exit_label, last_incoming_at, expires_at)
         values ('${ORG}', '105', 'venta_exitosa', now(), now())`), /check/);
    await db.close();
});

await test("una inscripción vencida no estorba a la nueva y queda `expired`", async () => {
    const db = await fresh();
    await inHistory(db, "110");
    const old = (await enroll(db, "110", { expiresInHours: -1 })).rows[0].id;
    const fresh2 = (await enroll(db, "110")).rows[0].id;
    assert.notEqual(fresh2, old);
    const states = (await db.query("select status from public.followup_enrollments where conversation_id = '110' order by status")).rows.map((r) => r.status);
    assert.deepEqual(states, ["active", "expired"]);
    await db.close();
});

await test("el disparador cierra la inscripción al salir del Historial: replied, cancelled o expired", async () => {
    const db = await fresh();
    // El sistema lo saca porque el lead respondió (sin persona): replied.
    await inHistory(db, "120");
    await enroll(db, "120");
    await db.query(`select public.lead_workflow_return_history('${ORG}', '120', null)`);
    assert.deepEqual(await statusOf(db, "120"), { status: "replied", end_reason: "lead_replied" });

    // Una persona lo regresa: cancelled.
    await inHistory(db, "121");
    await enroll(db, "121");
    await db.query(`select public.lead_workflow_return_history('${ORG}', '121', '${OWNER}')`);
    assert.deepEqual(await statusOf(db, "121"), { status: "cancelled", end_reason: "returned_by_person" });

    // Responde cuando la inscripción ya había vencido: expired, no replied.
    await inHistory(db, "122");
    await enroll(db, "122", { expiresInHours: -1 });
    await db.query(`select public.lead_workflow_return_history('${ORG}', '122', null)`);
    assert.deepEqual(await statusOf(db, "122"), { status: "expired", end_reason: "expired" });

    // Un lead sin inscripción sale del Historial sin tocar nada.
    await inHistory(db, "123");
    await db.query(`select public.lead_workflow_return_history('${ORG}', '123', null)`);
    assert.equal((await db.query("select count(*)::int as n from public.followup_enrollments where conversation_id = '123'")).rows[0].n, 0);
    await db.close();
});

await test("el contexto reúne canal, último mensaje del cliente, la campaña y lo ya enviado", async () => {
    const db = await fresh();
    await db.exec(`
        insert into cw.inboxes_v2 values ('${ORG}', 7, 'Channel::Whatsapp'), ('${ORG}', 8, 'Channel::WebWidget');
        insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, chatwoot_inbox_id)
            values ('${ORG}', 130, 1, 7), ('${ORG}', 131, 2, 8);
        insert into cw.messages_v2 values
            ('${ORG}', 130, 'incoming', false, now() - interval '3 hours'),
            ('${ORG}', 130, 'incoming', false, now() - interval '2 hours'),
            ('${ORG}', 130, 'incoming', true, now() - interval '1 hours'),
            ('${ORG}', 130, 'outgoing', false, now() - interval '30 minutes');
        insert into public.organization_campaign_settings (organization_id, enabled, enabled_at, step_1_message, step_2_message)
            values ('${ORG}', true, now() - interval '10 days', 'Hola', '  ');
        insert into public.n8n_followups_sent values ('${ORG}', '130', 'step_1', 'sent'), ('${ORG}', '999', 'step_2', 'sent');
        insert into public.organization_channel_bot_settings (organization_id, chatwoot_inbox_id, bot_enabled) values ('${ORG}', 8, false);
    `);
    const ctx = async (conversation) => (await db.query(`select * from public.followup_enrollment_context('${ORG}', '${conversation}')`)).rows[0];
    const one = await ctx("130");
    assert.equal(one.channel_kind, "whatsapp");
    assert.equal(one.channel_bot_enabled, true);
    // Cuenta solo lo entrante y no privado: el último fue hace 2 horas.
    const hours = (Date.now() - new Date(one.last_incoming_at).getTime()) / 3_600_000;
    assert.ok(hours > 1.9 && hours < 2.1, `último mensaje hace ${hours} h`);
    assert.equal(one.campaign_enabled, true);
    assert.equal(one.has_step_1_message, true);
    assert.equal(one.has_step_2_message, false, "un texto solo con espacios no cuenta");
    assert.deepEqual(one.sent_keys, ["step_1"]);
    assert.equal(one.already_enrolled, false);
    assert.equal(one.delivery_available, false);
    const web = await ctx("131");
    assert.equal(web.channel_kind, "web");
    assert.equal(web.channel_bot_enabled, false, "el asistente apagado en el canal se ve");
    // Una conversación que no existe devuelve una fila con nulos, no un error.
    const missing = await ctx("555");
    assert.equal(missing.channel_kind, "other");
    assert.equal(missing.last_incoming_at, null);
    // Con la llave encendida y una inscripción vigente.
    await db.exec(`update public.billing_settings set value = '{"delivery_enabled": true}' where key = 'followup_enrollment'`);
    await inHistory(db, "130");
    await enroll(db, "130");
    const enrolled = await ctx("130");
    assert.equal(enrolled.delivery_available, true);
    assert.equal(enrolled.already_enrolled, true);
    await db.close();
});

await test("anon y authenticated no leen la tabla ni ejecutan las funciones; service_role sí", async () => {
    const db = await fresh();
    await inHistory(db, "140");
    await db.exec("grant usage on schema public, cw, auth to anon, authenticated, service_role;");
    for (const role of ["anon", "authenticated"]) {
        await db.exec(`set role ${role};`);
        await assert.rejects(db.query("select * from public.followup_enrollments"), /permission denied/, `${role} tabla`);
        await db.exec("reset role;");
        for (const fn of [
            `public.lead_workflow_enroll_followup('${ORG}', '140', 'interesado', null, null, null, 'whatsapp', now(), now() + interval '1 hour', '{}'::jsonb)`,
            `public.followup_enrollment_context('${ORG}', '140')`,
        ]) {
            await db.exec(`set role ${role};`);
            await assert.rejects(db.query(`select ${fn}`), /permission denied/, `${role} ${fn}`);
            await db.exec("reset role;");
        }
    }
    await db.exec("grant all on all tables in schema public to service_role; grant select on all tables in schema cw to service_role;");
    await db.exec("select set_config('test.role', 'service_role', false);");
    await db.exec("set role service_role;");
    const { rows } = await db.query(`select public.lead_workflow_enroll_followup('${ORG}', '140', 'interesado', null, null, null, 'whatsapp', now(), now() + interval '1 hour', '{}'::jsonb) as id`);
    assert.ok(rows[0].id);
    await db.exec("reset role;");
    await db.close();
});
