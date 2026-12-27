/**
 * Bandejas, parte 2 (2026-12-26): la migración 20261226130000 contra una base real (PGlite), sobre la de la fase 4.
 *   1. Se aplica sobre una base vacía y el relleno no inserta nada.
 *   2. El punto verde es por persona: lo que abre un asesor no se lo apaga a otro, y un mensaje nuevo lo enciende.
 *   3. `leads_to_attend` v5 trae el último mensaje del cliente y el canal, sin cambiar sus reglas.
 *   4. La atribución se queda con el primer anuncio y solo mejora su nombre; solo `service_role` la escribe.
 *   5. El relleno lee el `referral` de cw.messages_v2 con las reglas de `readAdReferral`.
 *   6. Conteos por campaña de Meta, productos del catálogo para el filtro, y la cascada al borrar la conversación.
 *   7. `anon`/`authenticated` no leen las tablas.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, "..", "..", "supabase", "migrations");
const read = (name) => fs.readFileSync(path.join(migrations, name), "utf8");
const PHASE4 = read("20261216100000_lead_history_and_approvals.sql");
const PART2 = read("20261226130000_bandejas_no_leidos_y_campana_del_anuncio.sql");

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
const PROJECT = "cccccccc-0000-4000-8000-000000000001";

// Lo mismo que leadWorkflowSql.test.mjs, más lo que lee esta migración: mensajes, canal, catálogo y la llave de
// cw.conversations_current_v2 de la que cuelgan las dos tablas nuevas.
const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema cw; create schema bre;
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
        conversation_custom_attributes jsonb, contact_custom_attributes jsonb, custom_attributes jsonb, channel_type text,
        primary key (organization_id, chatwoot_conversation_id));
    create table cw.messages_v2 (
        organization_id uuid, chatwoot_message_id bigint, chatwoot_conversation_id bigint, message_direction text,
        is_private boolean default false, created_at_chatwoot timestamptz, content_attributes jsonb not null default '{}',
        primary key (organization_id, chatwoot_message_id));
    create table bre.projects (id uuid primary key, organization_id uuid, created_at timestamptz default now());
    create table bre.catalog_items (project_id uuid, name text, category text, is_active boolean not null default true);
    create table bre.qualifying_options (project_id uuid, capture_variable text, capture_value text);
    create function public.campaign_channel_kind(p text) returns text language sql immutable as $$
        select case coalesce(p, '') when 'Channel::Whatsapp' then 'whatsapp' when 'Channel::Instagram' then 'instagram'
            when 'Channel::FacebookPage' then 'facebook' else 'other' end $$;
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
    returns uuid language sql as $$ select null::uuid $$;
`;

const SEED = `
    insert into auth.users values ('${OWNER}'), ('${ADV1}');
    insert into public.organizations values ('${ORG}');
    insert into public.organization_members values ('${ORG}', '${OWNER}', 'active', 'company_owner'), ('${ORG}', '${ADV1}', 'active', 'operator');
    insert into public.user_profiles values ('${OWNER}', 'Dueña', 'duena@example.test'), ('${ADV1}', 'Asesor Uno', 'uno@example.test');
`;

const fresh = async ({ beforePart2 = "" } = {}) => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    await db.exec(PHASE4);
    await db.exec(SEED);
    if (beforePart2) await db.exec(beforePart2);
    await db.exec(PART2);
    return db;
};
const as = async (db, role, uid = null) => {
    await db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid ?? ""}', false);`);
};
const conv = (id, labels, channel = "Channel::Whatsapp") => {
    const list = labels.map((label) => `'${label}'`).join(",");
    return `insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo, last_message_at, channel_type)
        values ('${ORG}', ${id}, ${1000 + id}, array[${list}]::text[], 'Lead ${id}', now(), '${channel}');`;
};
let messageId = 1;
const incoming = (convId, minutesAgo) =>
    `insert into cw.messages_v2 (organization_id, chatwoot_message_id, chatwoot_conversation_id, message_direction, created_at_chatwoot)
        values ('${ORG}', ${messageId++}, ${convId}, 'incoming', now() - interval '${minutesAgo} minutes');`;
const rows = async (db, sql) => (await db.query(sql)).rows;

await test("se aplica sobre una base vacía y el relleno no inserta nada", async () => {
    const db = await fresh();
    assert.equal((await rows(db, "select count(*)::int as n from public.lead_ad_attributions"))[0].n, 0);
    assert.equal((await rows(db, "select count(*)::int as n from public.lead_inbox_reads"))[0].n, 0);
    await db.close();
});

await test("el punto verde es por persona y un mensaje nuevo lo vuelve a encender", async () => {
    const db = await fresh();
    await db.exec(conv(50, ["gestion_humana"]));
    await db.exec(`insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by)
        values ('${ORG}', '50', '${ADV1}', 'open', 'admin');`);
    await db.exec(incoming(50, 30) + incoming(50, 20));
    // Un mensaje saliente o una nota privada no cuentan.
    await db.exec(`insert into cw.messages_v2 (organization_id, chatwoot_message_id, chatwoot_conversation_id, message_direction, created_at_chatwoot)
        values ('${ORG}', ${messageId++}, 50, 'outgoing', now() - interval '10 minutes');`);
    await db.exec(`insert into cw.messages_v2 (organization_id, chatwoot_message_id, chatwoot_conversation_id, message_direction, is_private, created_at_chatwoot)
        values ('${ORG}', ${messageId++}, 50, 'incoming', true, now() - interval '5 minutes');`);

    await as(db, "authenticated", ADV1);
    let [lead] = await rows(db, `select unread_count, last_incoming_at, channel_type from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 2);
    assert.equal(lead.channel_type, "Channel::Whatsapp");
    assert.ok(lead.last_incoming_at, "trae el último mensaje del cliente");

    await db.query(`select public.mark_lead_read('${ORG}', 50)`);
    [lead] = await rows(db, `select unread_count from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 0, "abrirla lo apaga para el asesor");

    await as(db, "authenticated", OWNER);
    [lead] = await rows(db, `select unread_count from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 2, "la dueña no la abrió: para ella sigue encendido");

    await db.exec(`insert into cw.messages_v2 (organization_id, chatwoot_message_id, chatwoot_conversation_id, message_direction, created_at_chatwoot)
        values ('${ORG}', ${messageId++}, 50, 'incoming', now() + interval '1 minute');`);
    await as(db, "authenticated", ADV1);
    [lead] = await rows(db, `select unread_count from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 1, "un mensaje nuevo lo vuelve a encender");

    // Hasta donde vio (Codex, PR #151): lo que llegó con la ventana abierta sigue sin leer, y marcar un punto más
    // viejo nunca retrocede la marca.
    await as(db, "authenticated", OWNER);
    await db.query(`select public.mark_lead_read('${ORG}', 50, now() - interval '25 minutes')`);
    [lead] = await rows(db, `select unread_count from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 2, "vio el de hace 30 min; quedan el de hace 20 y el nuevo");
    await db.query(`select public.mark_lead_read('${ORG}', 50, now() - interval '60 minutes')`);
    [lead] = await rows(db, `select unread_count from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 2, "una marca más vieja no enciende lo que ya vio");
    await db.query(`select public.mark_lead_read('${ORG}', 50, now() + interval '1 day')`);
    [lead] = await rows(db, `select unread_count from public.leads_to_attend('${ORG}')`);
    assert.equal(lead.unread_count, 1, "nunca más tarde que ahora: el mensaje de dentro de 1 min sigue sin leer");

    // Sin sesión no se marca nada.
    await as(db, "service_role");
    await assert.rejects(db.query(`select public.mark_lead_read('${ORG}', 50)`), /No autorizado/);
    // Una conversación que no está en la base no se marca y no falla.
    await as(db, "authenticated", ADV1);
    await db.query(`select public.mark_lead_read('${ORG}', 999)`);
    assert.equal((await rows(db, "select count(*)::int as n from public.lead_inbox_reads"))[0].n, 2, "una fila por persona");
    await db.close();
});

await test("v5 conserva las reglas de la v4: el asesor solo ve lo suyo y lo que no es de la bandeja no entra", async () => {
    const db = await fresh();
    await db.exec(conv(60, ["tiene_dudas"]) + conv(61, ["gestion_humana"]) + conv(62, ["interesado"]));
    await db.exec(`insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by)
        values ('${ORG}', '61', '${ADV1}', 'open', 'auto');`);
    await as(db, "authenticated", OWNER);
    assert.deepEqual((await rows(db, `select conversation_id from public.leads_to_attend('${ORG}')`)).map((r) => r.conversation_id), ["60", "61"]);
    await as(db, "authenticated", ADV1);
    assert.deepEqual((await rows(db, `select conversation_id from public.leads_to_attend('${ORG}')`)).map((r) => r.conversation_id), ["61"]);
    await db.close();
});

await test("la atribución se queda con el primer anuncio y solo mejora su nombre; solo service_role la escribe", async () => {
    const db = await fresh();
    await db.exec(conv(70, ["bienvenida"]));
    const record = (adId, campaignId, name, source) =>
        db.query(`select public.record_lead_ad_attribution('${ORG}', 70, 'whatsapp', ${adId ? `'${adId}'` : "null"}, ${campaignId ? `'${campaignId}'` : "null"}, '${name}', '${source}') as ok`);
    const current = async () => (await rows(db, `select ad_id, campaign_id, campaign_name, name_source from public.lead_ad_attributions where chatwoot_conversation_id = 70`))[0];

    await as(db, "authenticated", OWNER);
    await assert.rejects(record("120000000001", null, "Anuncio", "headline"), /No autorizado|permission denied/);

    await as(db, "service_role");
    assert.equal((await record("120000000001", null, "Título del anuncio", "headline")).rows[0].ok, true);
    assert.deepEqual(await current(), { ad_id: "120000000001", campaign_id: null, campaign_name: "Título del anuncio", name_source: "headline" });

    await record("120000000001", "238000000001", "Campaña Seguros Vida", "graph");
    assert.deepEqual(await current(), { ad_id: "120000000001", campaign_id: "238000000001", campaign_name: "Campaña Seguros Vida", name_source: "graph" });

    // Otro anuncio después no le quita el primero.
    await record("120000000002", "238000000002", "Otra campaña", "graph");
    assert.equal((await current()).campaign_id, "238000000001");

    // Una conversación que no está en la base no se inserta.
    assert.equal((await db.query(`select public.record_lead_ad_attribution('${ORG}', 999, 'whatsapp', null, null, 'X', 'headline') as ok`)).rows[0].ok, false);
    await db.close();
});

await test("el relleno lee el referral de los mensajes con las reglas de readAdReferral", async () => {
    let id = 1000;
    const msg = (convId, minutesAgo, referral) =>
        `insert into cw.messages_v2 (organization_id, chatwoot_message_id, chatwoot_conversation_id, message_direction, created_at_chatwoot, content_attributes)
            values ('${ORG}', ${id++}, ${convId}, 'incoming', now() - interval '${minutesAgo} minutes', '${JSON.stringify({ referral })}'::jsonb);`;
    const before = [
        conv(80, ["bienvenida"]), conv(81, ["bienvenida"], "Channel::Instagram"), conv(82, ["bienvenida"], "Channel::FacebookPage"),
        conv(83, ["bienvenida"]), conv(84, ["bienvenida"]),
        // WhatsApp: se queda el primero.
        msg(80, 60, { source_id: "120000000080", source_type: "ad", headline: "Seguro   de vida", ctwa_clid: "x" }),
        msg(80, 10, { source_id: "120000000099", source_type: "ad", headline: "Otro" }),
        // Instagram con anuncio.
        msg(81, 30, { source: "ADS", ad_id: "120000000081", ads_context_data: { ad_title: "Promo IG" } }),
        // Facebook con enlace corto: no es un anuncio.
        msg(82, 30, { source: "SHORTLINK", ref: "abc" }),
        // Una publicación: sin id de anuncio, con su título.
        msg(83, 30, { source_id: "999", source_type: "post", headline: "Post orgánico" }),
        // Sin título: el id como nombre.
        msg(84, 30, { source_id: "120000000084", source_type: "ad" }),
    ].join("\n");
    const db = await fresh({ beforePart2: before });
    const found = await rows(db, `select chatwoot_conversation_id::int as conv, channel, ad_id, campaign_name, name_source
        from public.lead_ad_attributions order by chatwoot_conversation_id`);
    assert.deepEqual(found, [
        { conv: 80, channel: "whatsapp", ad_id: "120000000080", campaign_name: "Seguro de vida", name_source: "headline" },
        { conv: 81, channel: "instagram", ad_id: "120000000081", campaign_name: "Promo IG", name_source: "headline" },
        { conv: 83, channel: "whatsapp", ad_id: null, campaign_name: "Post orgánico", name_source: "headline" },
        { conv: 84, channel: "whatsapp", ad_id: "120000000084", campaign_name: "120000000084", name_source: "source_id" },
    ]);
    await db.close();
});

await test("conteos por campaña, productos para el filtro y cascada al borrar la conversación", async () => {
    const db = await fresh();
    await db.exec(conv(90, ["cita_agendada"]) + conv(91, ["venta_exitosa"]) + conv(92, ["interesado"]) + conv(93, ["interesado"]));
    await as(db, "service_role");
    for (const id of [90, 91, 92]) {
        await db.query(`select public.record_lead_ad_attribution('${ORG}', ${id}, 'whatsapp', '1200000000${id}', '238000000001', 'Campaña A', 'graph')`);
    }
    await db.query(`select public.record_lead_ad_attribution('${ORG}', 93, 'whatsapp', null, null, 'Solo título', 'headline')`);
    const outcomes = await rows(db, `select campaign_id, campaign_name, leads, appointments, sales from public.lead_ad_campaign_outcomes('${ORG}')`);
    assert.deepEqual(outcomes, [{ campaign_id: "238000000001", campaign_name: "Campaña A", leads: 3, appointments: 2, sales: 1 }],
        "sin id de campaña no se cruza con Meta");

    await db.exec(`insert into bre.projects values ('${PROJECT}', '${ORG}', now());
        insert into bre.catalog_items values ('${PROJECT}', 'Seguro de vida', 'Vida', true), ('${PROJECT}', 'Plan viejo', null, false);
        insert into bre.qualifying_options values ('${PROJECT}', 'producto_interes', 'Seguro vehicular'), ('${PROJECT}', 'ciudad', 'Quito');`);
    await as(db, "authenticated", ADV1);
    const products = await rows(db, `select product, source from public.organization_catalog_products('${ORG}') order by product`);
    assert.deepEqual(products, [{ product: "Seguro de vida", source: "catalog" }, { product: "Seguro vehicular", source: "qualifying" }]);
    assert.equal((await rows(db, `select count(*)::int as n from public.lead_ad_attribution_list('${ORG}')`))[0].n, 4);

    await db.query(`select public.mark_lead_read('${ORG}', 90)`);
    await as(db, "service_role");
    await db.exec(`delete from cw.conversations_current_v2 where chatwoot_conversation_id = 90`);
    assert.equal((await rows(db, "select count(*)::int as n from public.lead_ad_attributions where chatwoot_conversation_id = 90"))[0].n, 0);
    assert.equal((await rows(db, "select count(*)::int as n from public.lead_inbox_reads where chatwoot_conversation_id = 90"))[0].n, 0);
    await db.close();
});

await test("anon y authenticated no leen las tablas nuevas", async () => {
    const db = await fresh();
    for (const role of ["anon", "authenticated"]) {
        for (const table of ["lead_inbox_reads", "lead_ad_attributions"]) {
            await db.exec(`set role ${role};`);
            await assert.rejects(db.query(`select * from public.${table}`), /permission denied/, `${role} ${table}`);
            await db.exec("reset role;");
        }
    }
    await db.close();
});
