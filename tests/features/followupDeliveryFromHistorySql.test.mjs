/**
 * Seguimiento automático desde el Historial: la migración 20261221180000 (`claim_due_followups` que también reclama a los
 * leads inscritos, SIN APLICAR en ningún entorno) contra una base real (PGlite), con las tablas de las que depende en stub
 * y la inscripción real (`followup_enrollments`, migración 20261217210000). Lo que se comprueba:
 *   1. Se aplica sobre una base vacía (con el `claim_due_followups` anterior ya creado, como en producción) y dos veces.
 *   2. Con la llave `billing_settings.followup_enrollment.delivery_enabled` apagada (o sin fila) ninguna inscripción entra
 *      y el resultado es el de siempre: `enrolled = false`, el traspaso sigue funcionando para un lead normal.
 *   3. Con la llave encendida, un lead inscrito del Historial recibe `step_1` con `enrolled = true`, con el canal que sale
 *      de su inbox; repetir el reclamo no lo duplica.
 *   4. Un lead inscrito NUNCA recibe el traspaso (`handoff`), aunque además aparezca en `n8n_chat_histories`; uno normal sí.
 *   5. No reclama una inscripción vencida, una conversación borrada en Chatwoot (lápida), un canal con el asistente apagado
 *      ni a quien no está inscrito.
 *   6. Solo `service_role` ejecuta la función.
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
const HISTORY = read("20261216100000_lead_history_and_approvals.sql");
const ENROLL = read("20261217210000_followup_enrollments.sql");
const CAMPAIGNS = read("20261109190000_campaigns_window_and_templates.sql");
const CLAIM_OLD = read("20261209150000_chatwoot_test_instances.sql");
const CLAIM_NEW = read("20261221180000_followup_delivery_from_history.sql");

// Las piezas que las migraciones dan por existentes: las de la prueba de la inscripción (una sola definición).
const enrollTest = fs.readFileSync(path.join(here, "followupEnrollmentsSql.test.mjs"), "utf8");
const channelKindFunction = CAMPAIGNS.match(/create or replace function public\.campaign_channel_kind[\s\S]*?\$\$;/)?.[0];
assert.ok(channelKindFunction, "campaign_channel_kind existe en la migración de campañas");
const ENROLL_STUBS = enrollTest.match(/const STUBS = `([\s\S]*?)`;\r?\n/)?.[1]?.replace("${channelKindFunction}", () => channelKindFunction);
assert.ok(ENROLL_STUBS, "no se pudo leer la base de la inscripción: ¿cambió followupEnrollmentsSql.test.mjs?");
// El `claim_due_followups` anterior, tal como lo deja la migración que lo definió por última vez.
const oldClaim = CLAIM_OLD.match(/create or replace function public\.claim_due_followups[\s\S]*?\$function\$;/)?.[0];
assert.ok(oldClaim, "no se pudo leer claim_due_followups de 20261209150000");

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
const PROJECT = "cccccccc-0000-4000-8000-000000000001";
const OWNER = "bbbbbbbb-0000-4000-8000-000000000001";
const ADV1 = "bbbbbbbb-0000-4000-8000-000000000002";

const EXTRA = `
    create schema bre;
    create table bre.projects (id uuid primary key, organization_id uuid, bot_enabled boolean default true, created_at timestamptz default now());
    create table public.organization_chatwoot_accounts (organization_id uuid, chatwoot_account_id bigint, chatwoot_base_url text);
    alter table public.organization_campaign_settings
        add column eligible_stages text[] default '{interesado}', add column handoff_enabled boolean default true,
        add column handoff_delay_minutes integer default 360;
    alter table public.n8n_followups_sent
        add column id uuid default gen_random_uuid(), add column bre_project_id uuid, add column channel text,
        add column sent_at timestamptz, add column metadata jsonb default '{}'::jsonb;
    create unique index n8n_followups_sent_key on public.n8n_followups_sent (organization_id, bre_project_id, conversation_id, followup_key);
    create table public.n8n_chat_histories (
        session_id text, bre_project_id uuid, conversation_id text, channel text, pipeline_stage text, message jsonb, created_at timestamptz);
    create table cw.conversation_source_tombstones (organization_id uuid, chatwoot_conversation_id bigint);
    create function public.get_organization_secret(p_org uuid, p_name text) returns text language sql as $$ select 'token-de-prueba' $$;
    create function public.can_run_organization_automation(p_org uuid) returns boolean language sql as $$ select true $$;
    create function public.organization_chatwoot_available(p_org uuid) returns boolean language sql as $$ select true $$;
    create function public.organization_plan_tier(p_org uuid) returns text language sql as $$ select 'paid' $$;
    create function public.service_hours_open_at(p_project uuid, p_at timestamptz) returns boolean language sql as $$ select true $$;
`;

const fresh = async ({ withNew = true } = {}) => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(ENROLL_STUBS);
    await db.exec(EXTRA);
    await db.exec(HISTORY);
    await db.exec(ENROLL);
    await db.exec(oldClaim);
    if (withNew) await db.exec(CLAIM_NEW);
    await db.exec(`
        insert into auth.users values ('${OWNER}'), ('${ADV1}');
        insert into public.organizations values ('${ORG}');
        insert into bre.projects (id, organization_id) values ('${PROJECT}', '${ORG}');
        insert into public.organization_chatwoot_accounts values ('${ORG}', 1, 'https://chatwoot.example.test');
        insert into public.organization_campaign_settings (organization_id, enabled, enabled_at, step_1_message, step_2_message)
        values ('${ORG}', true, now() - interval '10 days', 'Hola, ¿sigue interesado?', 'Seguimos a su disposición.');
        insert into cw.inboxes_v2 values ('${ORG}', 7, 'Channel::Whatsapp'), ('${ORG}', 8, 'Channel::Telegram');
    `);
    return db;
};

/** Una conversación del Historial: su fila en Chatwoot, su último mensaje del cliente y (opcional) su inscripción. */
const historyLead = async (db, id, { minutesAgo = 25, inbox = 7, enrolled = true, expiresInHours = 20 } = {}) => {
    await db.exec(`
        insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, chatwoot_inbox_id, labels)
        values ('${ORG}', ${id}, ${id}, ${inbox}, array['interesado']::text[]);
        insert into cw.messages_v2 values ('${ORG}', ${id}, 'incoming', false, now() - interval '${minutesAgo} minutes');
        insert into cw.messages_v2 values ('${ORG}', ${id}, 'outgoing', false, now() - interval '${minutesAgo - 1} minutes');
    `);
    if (enrolled) {
        await db.exec(`
            insert into public.followup_enrollments (organization_id, conversation_id, exit_label, status, last_incoming_at, expires_at)
            values ('${ORG}', '${id}', 'interesado', 'active', now() - interval '${minutesAgo} minutes', now() + interval '${expiresInHours} hours');
        `);
    }
};
/** Un lead normal: el asistente habló con él (`n8n_chat_histories`). */
const chatLead = (db, id, { minutesAgo = 25, stage = "interesado" } = {}) => db.exec(`
    insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, chatwoot_inbox_id, labels)
    values ('${ORG}', ${id}, ${id}, 7, array['interesado']::text[]);
    insert into public.n8n_chat_histories values ('s${id}', '${PROJECT}', '${id}', 'whatsapp', '${stage}', '{"type":"human","content":"hola"}'::jsonb, now() - interval '${minutesAgo} minutes');
`);
const setDelivery = (db, enabled) => db.exec(
    `insert into public.billing_settings (key, value, is_public) values ('followup_enrollment', '{"delivery_enabled": ${enabled}}'::jsonb, false)
     on conflict (key) do update set value = excluded.value;`,
);
const claim = async (db) => (await db.query("select followup_id, conversation_id, followup_key, message, channel, enrolled from public.claim_due_followups(200) order by conversation_id, followup_key")).rows;

await test("la migración se aplica sobre una base vacía y se puede aplicar dos veces", async () => {
    const db = await fresh();
    await db.exec(CLAIM_NEW);
    await db.close();
});

await test("con la llave apagada ninguna inscripción entra, y un lead normal sale como siempre", async () => {
    const db = await fresh();
    await historyLead(db, 900);
    await chatLead(db, 901);
    // Sin fila en billing_settings (la migración de la inscripción no corre aquí) y, después, con la fila apagada.
    let rows = await claim(db);
    assert.deepEqual(rows.map((row) => `${row.conversation_id}:${row.followup_key}:${row.enrolled}`), ["901:step_1:false"]);
    await db.exec("delete from public.n8n_followups_sent;");
    await setDelivery(db, false);
    rows = await claim(db);
    assert.deepEqual(rows.map((row) => `${row.conversation_id}:${row.followup_key}:${row.enrolled}`), ["901:step_1:false"]);
    await db.close();
});

await test("con la llave encendida, un lead inscrito del Historial recibe step_1 con enrolled = true y no se repite", async () => {
    const db = await fresh();
    await setDelivery(db, true);
    await historyLead(db, 900);
    const rows = await claim(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].conversation_id, "900");
    assert.equal(rows[0].followup_key, "step_1");
    assert.equal(rows[0].message, "Hola, ¿sigue interesado?");
    assert.equal(rows[0].enrolled, true);
    assert.equal(rows[0].channel, "whatsapp", "el canal sale de su inbox");
    const sent = (await db.query("select metadata from public.n8n_followups_sent where conversation_id = '900'")).rows[0].metadata;
    assert.equal(sent.enrolled, true);
    assert.deepEqual(await claim(db), [], "el reclamo es de una sola vez");
    await db.close();
});

await test("un lead normal no lleva la marca en su bitácora (con la llave apagada el reclamo es idéntico al de antes)", async () => {
    const db = await fresh();
    await chatLead(db, 901);
    await claim(db);
    const sent = (await db.query("select metadata from public.n8n_followups_sent where conversation_id = '901'")).rows[0].metadata;
    assert.deepEqual(Object.keys(sent).sort(), ["claimed_at", "due_at"]);
    await db.close();
});

await test("un lead inscrito NUNCA recibe el traspaso; uno normal sí", async () => {
    const db = await fresh();
    await setDelivery(db, true);
    // 7 h desde su último mensaje: pasaron los dos recordatorios y corre la ventana del traspaso (6 h a 24 h).
    await historyLead(db, 900, { minutesAgo: 420 });
    await chatLead(db, 901, { minutesAgo: 420 });
    // Además de inscrito, aparece en el historial del asistente de las últimas 24 h.
    await historyLead(db, 902, { minutesAgo: 420 });
    await db.exec(`insert into public.n8n_chat_histories values ('s902', '${PROJECT}', '902', 'whatsapp', 'interesado', '{"type":"human"}'::jsonb, now() - interval '420 minutes');`);
    const rows = await claim(db);
    assert.deepEqual(rows.map((row) => `${row.conversation_id}:${row.followup_key}:${row.enrolled}`), ["901:handoff:false"]);
    await db.close();
});

await test("no reclama una inscripción vencida, una conversación borrada, un canal apagado ni a quien no está inscrito", async () => {
    const db = await fresh();
    await setDelivery(db, true);
    await historyLead(db, 910, { expiresInHours: -1 });
    await historyLead(db, 911);
    await db.exec("insert into cw.conversation_source_tombstones values ('" + ORG + "', 911);");
    await historyLead(db, 912, { inbox: 8 });
    await db.exec(`insert into public.organization_channel_bot_settings (organization_id, chatwoot_account_id, chatwoot_inbox_id, bot_enabled) values ('${ORG}', 1, 8, false);`);
    await historyLead(db, 913, { enrolled: false });
    await historyLead(db, 914, { minutesAgo: 5 });
    assert.deepEqual(await claim(db), [], "vencida, borrada, canal apagado, sin inscripción y demasiado reciente: ninguna");
    await historyLead(db, 915);
    assert.deepEqual((await claim(db)).map((row) => row.conversation_id), ["915"]);
    await db.close();
});

await test("una inscripción cerrada (respondió o se canceló) deja de reclamarse", async () => {
    const db = await fresh();
    await setDelivery(db, true);
    await historyLead(db, 920);
    await db.exec("update public.followup_enrollments set status = 'replied' where conversation_id = '920';");
    assert.deepEqual(await claim(db), []);
    await db.close();
});

await test("solo service_role ejecuta la función", async () => {
    const db = await fresh();
    for (const role of ["anon", "authenticated"]) {
        await db.exec(`set role ${role};`);
        await assert.rejects(() => db.query("select * from public.claim_due_followups(10)"), /permission denied/);
        await db.exec("reset role;");
    }
    await db.exec("select set_config('test.role', 'authenticated', false);");
    await assert.rejects(() => db.query("select * from public.claim_due_followups(10)"), /not callable/);
    await db.close();
});

await test("la migración no cambia lo que el flujo de n8n lee: las columnas de siempre siguen, más enrolled al final", async () => {
    const db = await fresh();
    const result = await db.query("select * from public.claim_due_followups(1)");
    assert.deepEqual(result.fields.map((field) => field.name), [
        "followup_id", "organization_id", "bre_project_id", "conversation_id", "followup_key",
        "message", "channel", "url_chatwoot", "chatwoot_api_token", "enrolled",
    ]);
    await db.close();
});

if (process.exitCode) process.exit(process.exitCode);
