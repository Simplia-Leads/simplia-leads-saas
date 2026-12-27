/**
 * «Enviar plantilla» desde la conversación (migración 20261226150000) contra una base real (PGlite), con las tablas
 * `campaigns` y `campaign_recipients` tomadas de su migración original (sus CHECK reales). Lo que se comprueba:
 *   1. Se aplica sobre una base vacía y es repetible.
 *   2. `start_conversation_template_send` crea una campaña `completed` de origen `conversation` y su destinatario
 *      ya `claimed`: el worker nunca lo toma, y `release_campaign_recipient` (la real) congela su costo.
 *   3. La misma solicitud dos veces no crea otra campaña (`duplicate`) y dice cómo quedó el intento anterior
 *      (`previousStatus`: claimed, sent o failed), para que la pantalla solo reintente lo que no salió.
 *   4. Una plantilla no aprobada, borrada o de otro negocio se rechaza sin escribir nada.
 *   5. Ni `anon` ni `authenticated` la ejecutan; `service_role` sí.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, "..", "..", "supabase", "migrations");
const read = (name) => fs.readFileSync(path.join(migrations, name), "utf8");
const MIGRATION = read("20261226150000_plantilla_desde_la_conversacion.sql");
const ORIGINAL = read("20261109190000_campaigns_window_and_templates.sql");
const PRICING = read("20261109210000_whatsapp_message_pricing.sql");

const extract = (source, pattern, label) => {
    const match = source.match(pattern);
    assert.ok(match, `no encontré ${label}`);
    return match[0];
};
const CAMPAIGNS_TABLE = extract(ORIGINAL, /create table if not exists public\.campaigns \([\s\S]*?\n\);/, "public.campaigns");
const RECIPIENTS_TABLE = extract(ORIGINAL, /create table if not exists public\.campaign_recipients \([\s\S]*?\n\);/, "public.campaign_recipients");
const RELEASE = extract(PRICING, /create or replace function public\.release_campaign_recipient\([\s\S]*?\n\$\$;/, "release_campaign_recipient");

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
const USER = "bbbbbbbb-0000-4000-8000-000000000001";
const APPROVED = "dddddddd-0000-4000-8000-000000000001";
const PENDING = "dddddddd-0000-4000-8000-000000000002";
const DELETED = "dddddddd-0000-4000-8000-000000000003";
const FOREIGN = "dddddddd-0000-4000-8000-000000000004";
const REQUEST = "eeeeeeee-0000-4000-8000-000000000001";

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
    create table public.organizations (id uuid primary key);
    create table public.campaign_imports (id uuid primary key default gen_random_uuid());
    create table public.whatsapp_templates (
        id uuid primary key, organization_id uuid not null, name text not null, status text not null,
        category text, category_requested text, deleted_at timestamptz);
    create function public.update_updated_at_column() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
    create function public.campaign_cost_category(p_kind text, p_channel text, p_category text) returns text
        language sql as $$ select case when p_kind = 'template' and p_channel = 'whatsapp' then lower(p_category) end $$;
    create function public.whatsapp_message_price(p_phone text, p_category text)
        returns table (country_code text, price_usd numeric, price_id uuid)
        language sql as $$ select 'EC'::text, 0.0250::numeric, null::uuid where p_phone like '+593%' $$;
`;

const fresh = async () => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    await db.exec(CAMPAIGNS_TABLE);
    await db.exec(RECIPIENTS_TABLE);
    await db.exec(`
        alter table public.campaign_recipients
            add column if not exists email text,
            add column if not exists cost_country_code text,
            add column if not exists cost_category text,
            add column if not exists cost_usd numeric(10, 6),
            add column if not exists cost_price_id uuid;
        insert into auth.users values ('${USER}');
        insert into public.organizations values ('${ORG}'), ('${OTHER_ORG}');
        insert into public.whatsapp_templates (id, organization_id, name, status, category, deleted_at) values
            ('${APPROVED}', '${ORG}', 'retomar_contacto', 'APPROVED', 'MARKETING', null),
            ('${PENDING}', '${ORG}', 'en_revision', 'PENDING', 'MARKETING', null),
            ('${DELETED}', '${ORG}', 'borrada', 'APPROVED', 'MARKETING', now()),
            ('${FOREIGN}', '${OTHER_ORG}', 'ajena', 'APPROVED', 'MARKETING', null);
    `);
    await db.exec(MIGRATION);
    await db.exec(RELEASE);
    return db;
};

const start = (db, { request = REQUEST, template = APPROVED, phone = "+593991234567", conversation = 115 } = {}) =>
    db.query(
        "select public.start_conversation_template_send($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) as r",
        [ORG, USER, request, template, conversation, 77, phone, "Ana Pérez", JSON.stringify({ nombre: "Ana" })],
    ).then((result) => result.rows[0].r);

const counts = async (db) => (await db.query(
    "select (select count(*)::int from public.campaigns) as campaigns, (select count(*)::int from public.campaign_recipients) as recipients",
)).rows[0];

await test("se aplica sobre una base vacía y es repetible", async () => {
    const db = await fresh();
    await db.exec(MIGRATION);
    const cols = (await db.query(
        "select column_name, column_default from information_schema.columns where table_name = 'campaigns' and column_name in ('origin', 'conversation_request_id') order by 1",
    )).rows;
    assert.deepEqual(cols.map((c) => c.column_name), ["conversation_request_id", "origin"]);
    assert.match(String(cols.find((c) => c.column_name === "origin").column_default), /'campaign'/);
    await db.close();
});

await test("crea una campaña terminada de origen conversación y un destinatario ya reclamado", async () => {
    const db = await fresh();
    const result = await start(db);
    assert.equal(result.duplicate, false);
    const campaign = (await db.query("select * from public.campaigns where id = $1", [result.campaignId])).rows[0];
    assert.equal(campaign.origin, "conversation");
    assert.equal(campaign.status, "completed");
    assert.equal(campaign.kind, "template");
    assert.equal(campaign.template_id, APPROVED);
    assert.equal(campaign.batch_size, 1);
    assert.equal(campaign.conversation_request_id, REQUEST);
    assert.equal(campaign.name, "Conversación #115 · retomar_contacto");
    const recipient = (await db.query("select * from public.campaign_recipients where id = $1", [result.recipientId])).rows[0];
    assert.equal(recipient.status, "claimed");
    assert.equal(recipient.channel, "whatsapp");
    assert.equal(Number(recipient.chatwoot_conversation_id), 115);
    assert.deepEqual(recipient.source_data, { __values: { nombre: "Ana" } });
    await db.close();
});

await test("release_campaign_recipient congela el costo del envío", async () => {
    const db = await fresh();
    await db.exec("select set_config('test.role', 'service_role', false);");
    const result = await start(db);
    await db.query("select public.release_campaign_recipient($1, 'sent', null, 'wamid.1', 'Hola Ana', null)", [result.recipientId]);
    const recipient = (await db.query("select status, cost_category, cost_country_code, cost_usd::float as cost, provider_message_id from public.campaign_recipients where id = $1", [result.recipientId])).rows[0];
    assert.deepEqual(recipient, { status: "sent", cost_category: "marketing", cost_country_code: "EC", cost: 0.025, provider_message_id: "wamid.1" });
    await db.close();
});

await test("la misma solicitud dos veces no crea otra campaña y dice cómo quedó la anterior", async () => {
    const db = await fresh();
    const first = await start(db);
    assert.deepEqual(await start(db), { duplicate: true, previousStatus: "claimed" });
    assert.deepEqual(await counts(db), { campaigns: 1, recipients: 1 });
    await db.query("select public.release_campaign_recipient($1, 'failed', null, null, null, 'Graph 400')", [first.recipientId]);
    assert.deepEqual(await start(db), { duplicate: true, previousStatus: "failed" });
    assert.deepEqual(await counts(db), { campaigns: 1, recipients: 1 });
    const other = await start(db, { request: "eeeeeeee-0000-4000-8000-000000000002" });
    assert.equal(other.duplicate, false);
    assert.deepEqual(await counts(db), { campaigns: 2, recipients: 2 });
    await db.close();
});

await test("rechaza una plantilla no aprobada, borrada o de otro negocio, sin escribir nada", async () => {
    const db = await fresh();
    await assert.rejects(start(db, { template: PENDING }), /no está aprobada/);
    await assert.rejects(start(db, { template: DELETED }), /no existe/);
    await assert.rejects(start(db, { template: FOREIGN }), /no existe/);
    await assert.rejects(start(db, { phone: "  " }), /Faltan datos/);
    assert.deepEqual(await counts(db), { campaigns: 0, recipients: 0 });
    await db.close();
});

await test("el origen solo admite campaign o conversation", async () => {
    const db = await fresh();
    await assert.rejects(
        db.exec(`insert into public.campaigns (organization_id, kind, audience_source, name, origin) values ('${ORG}', 'template', 'conversations', 'x', 'otro')`),
        /campaigns_origin_check/,
    );
    await db.close();
});

await test("anon y authenticated no la ejecutan; service_role sí", async () => {
    const db = await fresh();
    await db.exec("grant usage on schema public, auth to anon, authenticated, service_role; grant all on all tables in schema public to service_role;");
    const call = `select public.start_conversation_template_send('${ORG}', '${USER}', '${REQUEST}', '${APPROVED}', 115, 77, '+593991234567', 'Ana', '{}'::jsonb)`;
    for (const role of ["anon", "authenticated"]) {
        await db.exec(`set role ${role};`);
        await assert.rejects(db.query(call), /permission denied/, role);
        await db.exec("reset role;");
    }
    await db.exec("select set_config('test.role', 'service_role', false); set role service_role;");
    await db.query(call);
    await db.exec("reset role;");
    await db.close();
});
