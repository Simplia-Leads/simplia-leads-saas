/**
 * «Avisarle por correo» (2026-12-26): la migración 20261226140000 contra una base real (PGlite).
 *   1. Se aplica sobre una base vacía y la columna nace encendida.
 *   2. Actividad registra solo un cambio real del ajuste (y una fila nueva ya apagada), con quién lo hizo.
 *   3. `lead_notice_context` arma lo que necesita el correo: el ajuste, el negocio, el asesor SOLO si está activo, y
 *      por lead su nombre, producto, marca de prueba y la ventana con la regla de Campañas, en el orden pedido.
 *   4. Solo `service_role` la llama.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, "..", "..", "supabase", "migrations");
const MIGRATION = fs.readFileSync(path.join(migrations, "20261226140000_aviso_al_asesor_al_enviarle_un_lead.sql"), "utf8");
// Las reglas de canal y ventana son las de Campañas: se copian de su migración, no se inventan aquí.
const CAMPAIGNS = fs.readFileSync(path.join(migrations, "20261109190000_campaigns_window_and_templates.sql"), "utf8");
const channelFunction = (name) => {
    const start = CAMPAIGNS.indexOf(`create or replace function public.${name}(`);
    assert.ok(start >= 0, name);
    return CAMPAIGNS.slice(start, CAMPAIGNS.indexOf("$$;", CAMPAIGNS.indexOf("as $$", start)) + 3);
};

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
const ADV1 = "bbbbbbbb-0000-4000-8000-000000000002";
const GONE = "bbbbbbbb-0000-4000-8000-000000000003";

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema cw;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create type public.app_role as enum ('company_owner','company_admin','project_admin','marketing','operator','viewer');
    create table public.organizations (id uuid primary key, name text);
    create table public.organization_members (
        organization_id uuid, user_id uuid, status text default 'active', role public.app_role, primary key (organization_id, user_id));
    create table public.user_profiles (id uuid primary key, display_name text, email text);
    create table public.organization_notification_settings (
        organization_id uuid primary key references public.organizations(id) on delete cascade,
        bot_events_email text, notify_doubts boolean not null default true,
        updated_at timestamptz not null default now());
    create table public.organization_action_log (
        id bigserial primary key, organization_id uuid, actor_user_id uuid, actor_role text, source text, action text,
        resource_type text, resource_id text, previous_value jsonb, new_value jsonb, result text,
        created_at timestamptz default now());
    create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;
    create table public.lead_assignments (
        organization_id uuid, conversation_id text, product_value text, status text default 'open',
        assigned_at timestamptz default now());
    create table public.qualification_requests (
        id uuid primary key default gen_random_uuid(), organization_id uuid, conversation_id text, state jsonb,
        opened_at timestamptz default now());
    create table public.lead_request_values (request_id uuid, field_key text, field_value jsonb);
    create table cw.conversations_current_v2 (
        organization_id uuid, chatwoot_conversation_id bigint, nombre_completo text, contact_custom_attributes jsonb,
        channel_type text, primary key (organization_id, chatwoot_conversation_id));
    create table cw.messages_v2 (
        organization_id uuid, chatwoot_message_id bigint, chatwoot_conversation_id bigint, message_direction text,
        is_private boolean default false, created_at_chatwoot timestamptz, primary key (organization_id, chatwoot_message_id));
    ${channelFunction("campaign_channel_kind")}
    ${channelFunction("campaign_channel_window_hours")}
`;

const rows = async (db, sql) => (await db.query(sql)).rows;
const as = async (db, role, uid = "") => {
    await db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid}', false)`);
};
const context = async (db, advisor, ids) => (await rows(db,
    `select public.lead_notice_context('${ORG}', '${advisor}', array[${ids.map((id) => `'${id}'`).join(",")}]::text[]) as c`))[0].c;

const db = new PGlite();
await db.exec(STUBS);
await db.exec(MIGRATION);
await db.exec(`
    insert into public.organizations values ('${ORG}', 'Prodeseg Test'), ('${OTHER_ORG}', 'Otro');
    insert into public.organization_members (organization_id, user_id, status, role) values
        ('${ORG}', '${OWNER}', 'active', 'company_owner'),
        ('${ORG}', '${ADV1}', 'active', 'operator'),
        ('${ORG}', '${GONE}', 'inactive', 'operator');
    insert into public.user_profiles values
        ('${OWNER}', 'Dueña', 'duena@example.com'), ('${ADV1}', '  ', 'ana@example.com'), ('${GONE}', 'Ido', 'ido@example.com');
`);

await test("la migración se aplica sobre una base vacía y el ajuste nace encendido", async () => {
    await db.exec(`insert into public.organization_notification_settings (organization_id) values ('${OTHER_ORG}')`);
    const [row] = await rows(db, `select notify_advisor_on_assignment as v from public.organization_notification_settings where organization_id = '${OTHER_ORG}'`);
    assert.equal(row.v, true);
    // Una fila nueva con el valor por defecto no es un cambio: Actividad queda vacía.
    assert.equal((await rows(db, "select count(*)::int as n from public.organization_action_log"))[0].n, 0);
});

await test("Actividad registra solo un cambio real, con quién lo hizo y el valor anterior", async () => {
    await as(db, "authenticated", OWNER);
    await db.exec(`insert into public.organization_notification_settings (organization_id, notify_advisor_on_assignment) values ('${ORG}', false)`);
    await db.exec(`update public.organization_notification_settings set notify_doubts = false where organization_id = '${ORG}'`);
    await db.exec(`update public.organization_notification_settings set notify_advisor_on_assignment = false where organization_id = '${ORG}'`);
    await db.exec(`update public.organization_notification_settings set notify_advisor_on_assignment = true where organization_id = '${ORG}'`);
    const log = await rows(db, `select actor_user_id, actor_role, action, resource_type, previous_value, new_value, result
        from public.organization_action_log where organization_id = '${ORG}' order by id`);
    assert.equal(log.length, 2, "la fila nueva apagada y el cambio a encendido; nada por otras columnas ni por repetir");
    assert.deepEqual(log.map((entry) => [entry.previous_value, entry.new_value]), [
        [null, { marcada: false }],
        [{ marcada: false }, { marcada: true }],
    ]);
    for (const entry of log) {
        assert.equal(entry.actor_user_id, OWNER);
        assert.equal(entry.actor_role, "company_owner");
        assert.equal(entry.action, "set_advisor_assignment_notice");
        assert.equal(entry.resource_type, "notification_settings");
        assert.equal(entry.result, "success");
    }
});

await test("el contexto del correo: ajuste, negocio, asesor activo, y cada lead en el orden pedido", async () => {
    await as(db, "service_role");
    await db.exec(`
        update public.organization_notification_settings set notify_advisor_on_assignment = false where organization_id = '${ORG}';
        insert into cw.conversations_current_v2 values
            ('${ORG}', 115, 'Pepe Pérez', '{"simplia_prueba":"silenciosa"}', 'Channel::Whatsapp'),
            ('${ORG}', 116, null, null, 'Channel::Telegram'),
            ('${ORG}', 117, ' ', '{}', 'Channel::Instagram'),
            ('${OTHER_ORG}', 118, 'De otro negocio', '{}', 'Channel::Whatsapp');
        insert into cw.messages_v2 values
            ('${ORG}', 1, 115, 'incoming', false, '2026-12-26T10:00:00Z'),
            ('${ORG}', 2, 115, 'incoming', true, '2026-12-26T12:00:00Z'),
            ('${ORG}', 3, 115, 'outgoing', false, '2026-12-26T13:00:00Z'),
            ('${ORG}', 4, 117, 'incoming', false, '2026-12-20T08:00:00Z');
        insert into public.lead_assignments (organization_id, conversation_id, product_value, status, assigned_at) values
            ('${ORG}', '115', 'Seguro vehicular', 'open', now()),
            ('${ORG}', '117', 'Viejo', 'closed', now() - interval '1 day');
        insert into public.qualification_requests (id, organization_id, conversation_id, state, opened_at) values
            ('dddddddd-0000-4000-8000-000000000001', '${ORG}', '117', '{"captures":{"producto_interes":"Seguro de vida"}}', now()),
            ('dddddddd-0000-4000-8000-000000000002', '${ORG}', '116', '{}', now());
        insert into public.lead_request_values values ('dddddddd-0000-4000-8000-000000000002', 'full_name', '"María Gómez"');
    `);
    const result = await context(db, ADV1, ["117", "abc", "115", "118", "116"]);
    assert.equal(result.notifyDefault, false);
    assert.equal(result.organizationName, "Prodeseg Test");
    assert.deepEqual(result.advisor, { userId: ADV1, email: "ana@example.com", name: "ana@example.com" }, "sin nombre, el correo");
    assert.deepEqual(result.leads.map((lead) => lead.conversationId), ["117", "115", "116"], "orden pedido; nada ajeno ni roto");
    const [instagram, whatsapp, telegram] = result.leads;
    assert.deepEqual(
        { name: instagram.leadName, product: instagram.product, kind: instagram.channelKind, hours: instagram.windowHours },
        { name: null, product: "Seguro de vida", kind: "instagram", hours: 24 },
        "una asignación cerrada no da el producto: sale de lo que respondió",
    );
    assert.deepEqual(
        { name: whatsapp.leadName, product: whatsapp.product, kind: whatsapp.channelKind, hours: whatsapp.windowHours },
        { name: "Pepe Pérez", product: "Seguro vehicular", kind: "whatsapp", hours: 24 },
    );
    assert.equal(Date.parse(whatsapp.lastIncomingAt), Date.parse("2026-12-26T10:00:00Z"), "solo mensajes del cliente, no privados");
    assert.deepEqual(whatsapp.contactAttributes, { simplia_prueba: "silenciosa" });
    assert.deepEqual(
        { name: telegram.leadName, kind: telegram.channelKind, hours: telegram.windowHours, last: telegram.lastIncomingAt },
        { name: "María Gómez", kind: "telegram", hours: null, last: null },
    );
});

await test("un asesor inactivo o ajeno no recibe nada, y sin fila de ajustes manda el valor por defecto", async () => {
    assert.equal((await context(db, GONE, ["115"])).advisor, null);
    assert.equal((await context(db, "bbbbbbbb-0000-4000-8000-000000000099", ["115"])).advisor, null);
    const fresh = new PGlite();
    await fresh.exec(STUBS);
    await fresh.exec(MIGRATION);
    await fresh.exec(`select set_config('test.role', 'service_role', false)`);
    const [row] = await rows(fresh, `select public.lead_notice_context('${ORG}', '${ADV1}', array[]::text[]) as c`);
    assert.equal(row.c.notifyDefault, true);
    assert.deepEqual(row.c.leads, []);
    assert.equal(row.c.advisor, null);
    await fresh.close();
});

await test("solo service_role la llama: el navegador recibe 42501", async () => {
    await as(db, "authenticated", OWNER);
    await assert.rejects(() => context(db, ADV1, ["115"]), /No autorizado/);
    await as(db, "service_role");
    const grants = await rows(db, `select grantee from information_schema.routine_privileges
        where routine_name = 'lead_notice_context' and privilege_type = 'EXECUTE' order by grantee`);
    const grantees = grants.map((grant) => grant.grantee);
    assert.ok(grantees.includes("service_role"));
    assert.ok(!grantees.includes("anon") && !grantees.includes("authenticated") && !grantees.includes("PUBLIC"));
});

await db.close();
