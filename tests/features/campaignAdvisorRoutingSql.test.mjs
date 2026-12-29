/**
 * Campaña de asesor (migración 20261217200000) contra una base real (PGlite) con las tablas de las que depende en
 * stub. Lo que se comprueba:
 *   1. Se aplica sobre una base vacía, es repetible y NO crea tablas nuevas.
 *   2. `reconcile_campaign_replies` deja la respuesta en `pending` solo si la campaña tiene asesor, y una campaña
 *      normal queda como siempre (estado nulo). Cruza por conversación, por celular y por correo del contacto.
 *   3. `claim_campaign_advisor_routes` reclama una sola vez, devuelve el asesor, vuelve a ofrecer un reclamo viejo
 *      y no toca las campañas normales.
 *   4. `finish_campaign_advisor_route`: `assigned` → routed, otro resultado → skipped, sin resultado vuelve a la
 *      cola y tras 5 intentos queda `failed`.
 *   5. Ni `anon` ni `authenticated` ejecutan las funciones; `service_role` sí.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION = fs.readFileSync(
    path.join(here, "..", "..", "supabase", "migrations", "20261217200000_campaign_advisor_routing.sql"),
    "utf8",
);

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
const ADVISOR = "bbbbbbbb-0000-4000-8000-000000000002";
const CAMP_ADV = "cccccccc-0000-4000-8000-000000000001";
const CAMP_NORMAL = "cccccccc-0000-4000-8000-000000000002";

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema cw;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
    create table public.campaigns (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null, name text, deleted_at timestamptz);
    create table public.campaign_recipients (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null, campaign_id uuid not null references public.campaigns(id),
        status text not null default 'sent', sent_at timestamptz, phone_e164 text, email text, chatwoot_conversation_id bigint,
        replied_at timestamptz, reply_conversation_id bigint, first_reply_preview text);
    create table cw.messages_v2 (
        organization_id uuid, chatwoot_conversation_id bigint, message_direction text, is_private boolean,
        created_at_chatwoot timestamptz, content text);
    create table cw.contacts_current_v2 (organization_id uuid, chatwoot_contact_id bigint, phone_number text, email text);
    create table cw.conversations_current_v2 (organization_id uuid, chatwoot_conversation_id bigint, chatwoot_contact_id bigint);
`;

const tableNames = async (db) =>
    (await db.query("select table_schema || '.' || table_name as t from information_schema.tables where table_schema in ('public','cw') order by 1")).rows.map((r) => r.t);

const fresh = async () => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    await db.exec(`
        insert into auth.users values ('${ADVISOR}');
        insert into public.campaigns (id, organization_id, name) values ('${CAMP_ADV}', '${ORG}', 'Para asesor'), ('${CAMP_NORMAL}', '${ORG}', 'Normal');
    `);
    await db.exec(MIGRATION);
    await db.exec(`update public.campaigns set advisor_user_id = '${ADVISOR}' where id = '${CAMP_ADV}';`);
    return db;
};

const recipient = (db, { campaign = CAMP_ADV, conversation = "null", phone = "null", email = "null" } = {}) => db.query(
    `insert into public.campaign_recipients (organization_id, campaign_id, sent_at, chatwoot_conversation_id, phone_e164, email)
     values ('${ORG}', '${campaign}', now() - interval '2 hours', ${conversation}, ${phone === "null" ? "null" : `'${phone}'`}, ${email === "null" ? "null" : `'${email}'`})
     returning id`,
);
const incoming = (db, conversation, { isPrivate = false, minutesAgo = 60 } = {}) => db.exec(
    `insert into cw.messages_v2 values ('${ORG}', ${conversation}, 'incoming', ${isPrivate}, now() - interval '${minutesAgo} minutes', 'Hola, me interesa');`,
);
const stateOf = async (db, id) =>
    (await db.query(`select advisor_route_state as state, advisor_route_outcome as outcome, advisor_route_attempts as attempts, replied_at is not null as replied from public.campaign_recipients where id = '${id}'`)).rows[0];

await test("la migración se aplica sobre una base vacía, se repite sin error y no crea tablas", async () => {
    const before = new PGlite();
    await before.exec("set check_function_bodies = off;");
    await before.exec(STUBS);
    const tablesBefore = await tableNames(before);
    await before.close();
    const db = await fresh();
    await db.exec(MIGRATION);
    assert.deepEqual(await tableNames(db), tablesBefore, "solo columnas, índices y funciones");
    const cols = (await db.query("select column_name from information_schema.columns where table_name = 'campaign_recipients' and column_name like 'advisor_%'")).rows.map((r) => r.column_name).sort();
    assert.deepEqual(cols, ["advisor_route_attempts", "advisor_route_claimed_at", "advisor_route_outcome", "advisor_route_state", "advisor_routed_at"]);
    await db.close();
});

await test("la respuesta de una campaña de asesor queda pendiente; la de una campaña normal no", async () => {
    const db = await fresh();
    await db.exec(`insert into cw.conversations_current_v2 values ('${ORG}', 201, 1), ('${ORG}', 202, 2)`);
    const adv = (await recipient(db, { conversation: "201" })).rows[0].id;
    const normal = (await recipient(db, { campaign: CAMP_NORMAL, conversation: "202" })).rows[0].id;
    await incoming(db, 201);
    await incoming(db, 202);
    const { rows } = await db.query("select public.reconcile_campaign_replies() as n");
    assert.equal(rows[0].n, 2);
    assert.deepEqual(await stateOf(db, adv), { state: "pending", outcome: null, attempts: 0, replied: true });
    assert.deepEqual(await stateOf(db, normal), { state: null, outcome: null, attempts: 0, replied: true });
    await db.close();
});

await test("cruza por celular y por correo del contacto e ignora lo privado", async () => {
    const db = await fresh();
    await db.exec(`
        insert into cw.contacts_current_v2 values ('${ORG}', 11, '+593 99 111 2222', null), ('${ORG}', 12, null, 'Cliente@Ejemplo.test');
        insert into cw.conversations_current_v2 values ('${ORG}', 301, 11), ('${ORG}', 302, 12), ('${ORG}', 303, 13);
    `);
    const byPhone = (await recipient(db, { phone: "+593991112222" })).rows[0].id;
    const byEmail = (await recipient(db, { email: "cliente@ejemplo.test" })).rows[0].id;
    const privateOnly = (await recipient(db, { conversation: "303" })).rows[0].id;
    await incoming(db, 301);
    await incoming(db, 302);
    await incoming(db, 303, { isPrivate: true });
    await db.query("select public.reconcile_campaign_replies()");
    assert.equal((await stateOf(db, byPhone)).state, "pending");
    assert.equal((await stateOf(db, byEmail)).state, "pending");
    assert.equal((await stateOf(db, privateOnly)).replied, false, "una nota privada no es una respuesta");
    const reply = (await db.query(`select reply_conversation_id from public.campaign_recipients where id = '${byEmail}'`)).rows[0];
    assert.equal(String(reply.reply_conversation_id), "302");
    await db.close();
});

await test("un mensaje anterior al envío no cuenta como respuesta", async () => {
    const db = await fresh();
    await db.exec(`insert into cw.conversations_current_v2 values ('${ORG}', 311, 1)`);
    const id = (await recipient(db, { conversation: "311" })).rows[0].id;
    await incoming(db, 311, { minutesAgo: 600 });
    await db.query("select public.reconcile_campaign_replies()");
    assert.equal((await stateOf(db, id)).replied, false);
    await db.close();
});

await test("reclamar: una sola vez, con el asesor, y nunca una campaña normal", async () => {
    const db = await fresh();
    await db.exec(`insert into cw.conversations_current_v2 values ('${ORG}', 401, 1), ('${ORG}', 402, 2)`);
    const adv = (await recipient(db, { conversation: "401" })).rows[0].id;
    await recipient(db, { campaign: CAMP_NORMAL, conversation: "402" });
    await incoming(db, 401);
    await incoming(db, 402);
    await db.query("select public.reconcile_campaign_replies()");
    const first = (await db.query("select * from public.claim_campaign_advisor_routes(10)")).rows;
    assert.equal(first.length, 1);
    assert.equal(first[0].recipient_id, adv);
    assert.equal(first[0].advisor_user_id, ADVISOR);
    assert.equal(first[0].conversation_id, "401");
    assert.equal((await db.query("select * from public.claim_campaign_advisor_routes(10)")).rows.length, 0, "ya reclamada");
    // Un reclamo que murió a medias (más de 15 minutos) vuelve a ofrecerse.
    await db.exec(`update public.campaign_recipients set advisor_route_claimed_at = now() - interval '16 minutes' where id = '${adv}'`);
    const again = (await db.query("select * from public.claim_campaign_advisor_routes(10)")).rows;
    assert.equal(again.length, 1);
    assert.equal((await stateOf(db, adv)).attempts, 2);
    await db.close();
});

await test("cerrar: assigned → routed, otro resultado → skipped, sin resultado vuelve a la cola y a los 5 intentos queda failed", async () => {
    const db = await fresh();
    await db.exec(`insert into cw.conversations_current_v2 values ('${ORG}', 501, 1)`);
    const ids = [];
    for (let i = 0; i < 3; i += 1) ids.push((await recipient(db, { conversation: "501" })).rows[0].id);
    await incoming(db, 501);
    await db.query("select public.reconcile_campaign_replies()");
    await db.query("select * from public.claim_campaign_advisor_routes(10)");
    await db.query(`select public.finish_campaign_advisor_route('${ids[0]}', 'assigned')`);
    await db.query(`select public.finish_campaign_advisor_route('${ids[1]}', 'in_history')`);
    assert.equal((await stateOf(db, ids[0])).state, "routed");
    assert.deepEqual(await stateOf(db, ids[1]), { state: "skipped", outcome: "in_history", attempts: 1, replied: true });
    // Sin resultado: vuelve a la cola.
    await db.query(`select public.finish_campaign_advisor_route('${ids[2]}', null)`);
    assert.equal((await stateOf(db, ids[2])).state, "pending");
    // Cerrar algo que no está reclamado no cambia nada.
    await db.query(`select public.finish_campaign_advisor_route('${ids[0]}', 'failed')`);
    assert.equal((await stateOf(db, ids[0])).outcome, "assigned");
    // Cuatro intentos más sin resultado: el quinto lo deja failed.
    for (let i = 0; i < 4; i += 1) {
        await db.query("select * from public.claim_campaign_advisor_routes(10)");
        await db.query(`select public.finish_campaign_advisor_route('${ids[2]}', null)`);
    }
    assert.deepEqual(await stateOf(db, ids[2]), { state: "skipped", outcome: "failed", attempts: 5, replied: true });
    assert.equal((await db.query("select * from public.claim_campaign_advisor_routes(10)")).rows.length, 0);
    await db.close();
});

await test("un resultado o estado desconocido no entra: el CHECK lo rechaza", async () => {
    const db = await fresh();
    const id = (await recipient(db)).rows[0].id;
    await assert.rejects(db.query(`update public.campaign_recipients set advisor_route_outcome = 'otro' where id = '${id}'`), /check/);
    await assert.rejects(db.query(`update public.campaign_recipients set advisor_route_state = 'otro' where id = '${id}'`), /check/);
    await db.close();
});

await test("anon y authenticated no ejecutan las funciones; service_role sí", async () => {
    const db = await fresh();
    await db.exec("grant usage on schema public, cw, auth to anon, authenticated, service_role; grant all on all tables in schema public to service_role; grant select on all tables in schema cw to service_role;");
    const calls = [
        "public.reconcile_campaign_replies()",
        "public.claim_campaign_advisor_routes(5)",
        `public.finish_campaign_advisor_route('${CAMP_ADV}', null)`,
    ];
    for (const role of ["anon", "authenticated"]) {
        for (const call of calls) {
            await db.exec(`set role ${role};`);
            await assert.rejects(db.query(`select ${call}`), /permission denied/, `${role} ${call}`);
            await db.exec("reset role;");
        }
    }
    await db.exec("select set_config('test.role', 'service_role', false); set role service_role;");
    for (const call of calls) await db.query(`select ${call}`);
    await db.exec("reset role;");
    await db.close();
});
