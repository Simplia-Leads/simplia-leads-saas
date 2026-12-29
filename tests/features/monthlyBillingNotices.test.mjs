/**
 * Avisos del cobro mensual (Fase 3 del plan de Metrovalores, 2026-12-28), sobre la migración real en PGlite:
 *   - «Tu mensualidad ya se puede pagar» (COB-04) sale en la primera corrida después del cierre y ocupa el lugar de
 *     «1 día pendiente» (COB-05), que antes era el primer correo del cobro;
 *   - los días de aviso previo salen de billing_settings.recurring_dunning;
 *   - «Servicio suspendido» (COB-08) sale solo con la suspensión real, nunca por la fecha (Codex, PR #169);
 *   - count_whatsapp_messages cuenta cuando lo llama pg_cron (auth.role() nulo), que es como cierra el mes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
const DUNNING_MIGRATION = read("../../supabase/migrations/20260725160000_recurring_dunning_v2.sql");
const MIGRATION = read("../../supabase/migrations/20261228150000_cobro_mensual_claro.sql");
// «Servicio suspendido» (COB-08) solo con la suspensión real (Codex, PR #169): redefine enqueue_billing_dunning_events.
const SUSPENDED_NOTICE_MIGRATION = read("../../supabase/migrations/20261229090000_aviso_de_suspension_solo_si_se_suspendio.sql");

const extractFunction = (sql, signaturePrefix) => {
    const start = sql.indexOf(signaturePrefix);
    assert.ok(start >= 0, `no encontré ${signaturePrefix}`);
    const end = sql.indexOf("\n$$;", start);
    return sql.slice(start, end + 4);
};

const SCAFFOLD = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema cw;
create function auth.role() returns text language sql as $$ select nullif(current_setting('test.role', true), '') $$;
create type public.app_role as enum ('company_owner','company_admin','project_admin','marketing','operator','viewer');
create function public.is_organization_member(o uuid) returns boolean language sql as $$ select false $$;
create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;

create table public.organizations (id uuid primary key default gen_random_uuid(), name text);
create table public.user_profiles (id uuid primary key default gen_random_uuid(), email text);
create table public.organization_members (
  organization_id uuid, user_id uuid, role public.app_role, status text default 'active', created_at timestamptz default now());
create table public.organization_billing_profiles (organization_id uuid primary key, billing_email text);
create table public.billing_settings (key text primary key, value jsonb not null);
create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(), code text, monthly_price_usd numeric default 149,
  included_qualified_leads integer default 30, extra_lead_price_usd numeric default 2.5,
  included_whatsapp_messages integer default 200, extra_whatsapp_message_price_usd numeric default 0);
create table public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(), organization_id uuid unique, plan_id uuid,
  status text not null default 'active', current_period_start timestamptz, next_renewal_at timestamptz);
create table public.organization_billing_periods (
  id uuid primary key default gen_random_uuid(), organization_id uuid,
  period_start timestamptz, period_end timestamptz not null, plan_code text default 'starter',
  total_amount_usd numeric(10,2) default 126.65, payment_status text not null default 'pending',
  dunning_policy_version integer not null default 2);
create table public.billing_dunning_holds (
  id uuid primary key default gen_random_uuid(), organization_id uuid, billing_period_id uuid,
  hold_type text, status text default 'active', starts_at timestamptz default now(), expires_at timestamptz);
create table public.billing_collection_cases (
  id uuid primary key default gen_random_uuid(), organization_id uuid, billing_period_id uuid, stage text,
  priority text, next_action_at timestamptz, metadata jsonb, unique (billing_period_id, stage));
create table public.billing_qualified_leads (id uuid primary key default gen_random_uuid(), organization_id uuid, first_qualified_at timestamptz);
create table public.billing_notification_deliveries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, billing_period_id uuid,
  cycle_due_at timestamptz not null, event_code text not null, template_code text not null,
  recipient_email text not null, fallback_email text, recipient_source text not null default 'billing_profile',
  status text not null default 'queued', scheduled_for timestamptz not null default now(),
  idempotency_key text not null unique, payload jsonb not null default '{}'::jsonb);
create table cw.conversations_current_v2 (organization_id uuid, chatwoot_conversation_id integer, canal text);
create table cw.messages_v2 (
  organization_id uuid, chatwoot_conversation_id integer, message_direction text, is_private boolean,
  created_at_chatwoot timestamptz, created_at timestamptz default now());
`;

const POLICY = {
    timezone: "America/Guayaquil",
    past_due_after_days: 1,
    suspend_after_days: 8,
    preventive_days_before: [7, 3, 1],
    collection_days_after: [1, 3, 5],
};

const buildDatabase = async ({ policy = POLICY, notifications = true, suspendedNoticeFix = true } = {}) => {
    const db = new PGlite();
    await db.exec(SCAFFOLD);
    await db.exec(extractFunction(DUNNING_MIGRATION, "create or replace function public.billing_has_active_hold("));
    await db.query("insert into public.billing_settings (key, value) values ('recurring_dunning', $1), ('billing_collection_features', $2)", [
        JSON.stringify(policy),
        JSON.stringify({ notifications_enabled: notifications }),
    ]);
    await db.exec(MIGRATION);
    if (suspendedNoticeFix) await db.exec(SUSPENDED_NOTICE_MIGRATION);
    await db.query("select set_config('test.role', 'service_role', false)");
    return db;
};

/** Lo que hace suspend_overdue_subscriptions a las 00:25 cuando corre: la suscripción queda suspendida. */
const suspend = (db) => db.query("update public.organization_subscriptions set status = 'suspended'");

// Metrovalores: el mes terminó el 27 de diciembre a las 14:06 de Ecuador (19:06 UTC).
const PERIOD_END = "2026-12-27T19:06:26Z";
/** Las 08:00 de Ecuador (13:00 UTC) del día `day` de diciembre o enero: la hora del barrido diario. */
const morning = (isoDate) => `${isoDate}T13:00:00Z`;

const makeOrg = async (db, { period = true, renewal = "2027-01-27T19:06:26Z" } = {}) => {
    const org = (await db.query("insert into public.organizations (name) values ('Negocio') returning id")).rows[0].id;
    const plan = (await db.query("insert into public.subscription_plans (code) values ('starter') returning id")).rows[0].id;
    await db.query("insert into public.organization_billing_profiles (organization_id, billing_email) values ($1, 'pagos@negocio.test')", [org]);
    await db.query(
        "insert into public.organization_subscriptions (organization_id, plan_id, status, current_period_start, next_renewal_at) values ($1, $2, $3, $4, $5)",
        [org, plan, period ? "past_due" : "active", period ? PERIOD_END : "2026-12-27T19:06:26Z", renewal],
    );
    if (period) {
        await db.query(
            "insert into public.organization_billing_periods (organization_id, period_start, period_end) values ($1, '2026-11-27T19:06:26Z', $2)",
            [org, PERIOD_END],
        );
    }
    return org;
};

const run = (db, at) => db.query("select public.enqueue_billing_dunning_events($1::timestamptz) as r", [at]);
const templates = async (db) => (await db.query("select template_code from public.billing_notification_deliveries order by template_code")).rows.map((row) => row.template_code);

test("la primera corrida después del cierre manda «ya puedes pagar», no «1 día pendiente»", async () => {
    const db = await buildDatabase();
    await makeOrg(db);
    await run(db, morning("2026-12-28"));
    assert.deepEqual(await templates(db), ["COB-04"]);
    const row = (await db.query("select event_code, cycle_due_at from public.billing_notification_deliveries")).rows[0];
    assert.equal(row.event_code, "due_d0");
    assert.equal(new Date(row.cycle_due_at).toISOString(), new Date(PERIOD_END).toISOString());
});

test("después: nada el día 2, recordatorios los días 3 y 5 y la suspensión el día 8, una vez cada uno", async () => {
    const db = await buildDatabase();
    await makeOrg(db);
    const calendar = [
        ["2026-12-28", ["COB-04"]],
        ["2026-12-29", ["COB-04"]],
        ["2026-12-30", ["COB-04", "COB-06"]],
        ["2026-12-31", ["COB-04", "COB-06"]],
        ["2027-01-01", ["COB-04", "COB-06", "COB-07"]],
        ["2027-01-03", ["COB-04", "COB-06", "COB-07"]],
        ["2027-01-04", ["COB-04", "COB-06", "COB-07", "COB-08"]],
        ["2027-01-05", ["COB-04", "COB-06", "COB-07", "COB-08"]],
    ];
    for (const [day, expected] of calendar) {
        // El día 8, a las 00:25, el barrido de suspensión ya corrió cuando sale el de avisos (08:00).
        if (day === "2027-01-04") await suspend(db);
        await run(db, morning(day));
        assert.deepEqual(await templates(db), expected, day);
    }
});

test("«Servicio suspendido» solo sale si el servicio está suspendido de verdad (Codex, PR #169)", async () => {
    // Antes salía el día 8 por la fecha, aunque la suspensión no hubiera corrido (o usara los días de la política
    // anterior): el correo decía «Tu servicio está suspendido» a un negocio con el servicio activo.
    const before = await buildDatabase({ suspendedNoticeFix: false });
    await makeOrg(before);
    await run(before, morning("2027-01-04"));
    assert.deepEqual(await templates(before), ["COB-08"], "así fallaba: COB-08 sin suspensión");

    const db = await buildDatabase();
    await makeOrg(db);
    for (const day of ["2026-12-28", "2026-12-30", "2027-01-01"]) await run(db, morning(day));
    assert.deepEqual(await templates(db), ["COB-04", "COB-06", "COB-07"]);
    for (const day of ["2027-01-04", "2027-01-05"]) {
        await run(db, morning(day));
        assert.deepEqual(await templates(db), ["COB-04", "COB-06", "COB-07"], `${day}: sin suspensión, nada más`);
    }
    await suspend(db);
    await run(db, morning("2027-01-06"));
    await run(db, morning("2027-01-07"));
    assert.deepEqual(await templates(db), ["COB-04", "COB-06", "COB-07", "COB-08"], "en cuanto se suspende, una sola vez");
});

test("un cobro que ya recibió «1 día pendiente» (antes del cambio) no recibe además «ya puedes pagar»", async () => {
    const db = await buildDatabase();
    const org = await makeOrg(db);
    await db.query(
        `insert into public.billing_notification_deliveries (organization_id, cycle_due_at, event_code, template_code, recipient_email, idempotency_key)
         values ($1, $2, 'overdue_d1', 'COB-05', 'pagos@negocio.test', 'viejo')`,
        [org, PERIOD_END],
    );
    await run(db, morning("2026-12-29"));
    assert.deepEqual(await templates(db), ["COB-05"]);
    await run(db, morning("2026-12-30"));
    assert.deepEqual(await templates(db), ["COB-05", "COB-06"]);
});

test("si el barrido no corrió hasta el día 3, salta directo al recordatorio de ese día", async () => {
    const db = await buildDatabase();
    await makeOrg(db);
    await run(db, morning("2026-12-30"));
    assert.deepEqual(await templates(db), ["COB-06"]);
});

test("los avisos previos salen los días de la configuración y dicen cuántos faltan", async () => {
    const db = await buildDatabase({ policy: { ...POLICY, preventive_days_before: [10, 2] } });
    await makeOrg(db, { period: false, renewal: "2027-01-27T19:06:26Z" });
    await run(db, morning("2027-01-17"));
    await run(db, morning("2027-01-20"));
    await run(db, morning("2027-01-25"));
    const rows = (await db.query("select template_code, event_code, payload from public.billing_notification_deliveries order by template_code")).rows;
    assert.deepEqual(rows.map((row) => [row.template_code, row.event_code, row.payload.days_before]), [
        ["COB-01", "upcoming_d10", 10],
        ["COB-02", "upcoming_d2", 2],
    ]);
});

test("con la configuración de siempre, los avisos previos son los de siempre", async () => {
    const db = await buildDatabase();
    await makeOrg(db, { period: false });
    for (const day of ["2027-01-20", "2027-01-24", "2027-01-26"]) await run(db, morning(day));
    assert.deepEqual(await templates(db), ["COB-01", "COB-02", "COB-03"]);
});

test("solo el servidor encola avisos de cobro", async () => {
    const db = await buildDatabase();
    await makeOrg(db);
    for (const role of ["authenticated", "anon"]) {
        await db.query("select set_config('test.role', $1, false)", [role]);
        await assert.rejects(() => run(db, morning("2026-12-28")), (error) => error.code === "42501", role);
    }
    await db.query("select set_config('test.role', 'service_role', false)");
    await run(db, morning("2026-12-28"));
    assert.deepEqual(await templates(db), ["COB-04"]);
});

test("WhatsApp: el cierre del mes (pg_cron, sin rol) cuenta los mensajes; un usuario ajeno sigue viendo 0", async () => {
    const db = await buildDatabase();
    const org = await makeOrg(db);
    await db.query("insert into cw.conversations_current_v2 values ($1, 1, 'Channel::Whatsapp'), ($1, 2, 'Channel::WebWidget')", [org]);
    await db.query(
        `insert into cw.messages_v2 (organization_id, chatwoot_conversation_id, message_direction, is_private, created_at_chatwoot) values
         ($1, 1, 'outgoing', false, '2026-12-20T10:00:00Z'),
         ($1, 1, 'outgoing', false, '2026-12-21T10:00:00Z'),
         ($1, 1, 'outgoing', true,  '2026-12-21T11:00:00Z'),
         ($1, 1, 'incoming', false, '2026-12-21T12:00:00Z'),
         ($1, 2, 'outgoing', false, '2026-12-21T13:00:00Z')`,
        [org],
    );
    const count = async () => (await db.query(
        "select public.count_whatsapp_messages($1, '2026-11-27T19:06:26Z', $2) as n", [org, PERIOD_END],
    )).rows[0].n;
    await db.query("select set_config('test.role', '', false)");
    assert.equal(await count(), 2, "pg_cron (rol nulo) cuenta");
    await db.query("select set_config('test.role', 'service_role', false)");
    assert.equal(await count(), 2);
    await db.query("select set_config('test.role', 'authenticated', false)");
    assert.equal(await count(), 0, "un usuario que no es del negocio no ve el conteo");
});
