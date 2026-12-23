/**
 * SQL calificado v3: el cobro, la frontera del documento y la evidencia (migración 20261221140000, SL-LEGAL-002,
 * docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md). Corre contra una base real (PGlite) con las tablas y funciones de
 * turno, porque lo que se protege aquí es SQL y ningún otro gate lo lee.
 *
 * Lo que se protege (una por decisión del dueño):
 *   1. La frontera es por negocio: antes de aceptar SL-LEGAL-002 cobra la cita del asistente (v2); desde la aceptación
 *      cobra la salida de las preguntas (v3) y la cita deja de cobrar.
 *   2. Nunca el mismo caso dos veces al cruzar la frontera (`already_counted`).
 *   3. En prueba gratuita el SQL se registra y NO se cobra, tampoco después de convertir.
 *   4. Un SQL repetido del mismo lead cobra otra vez solo cuando el caso anterior cerró, y la evidencia lo numera.
 *   5. Las filas de la evidencia suman exactamente lo que se cobra.
 *   6. Cada SQL se decide una sola vez: lo que no cobró no cobra al cambiar de período.
 *   7. Todo `on conflict` apunta a su índice parcial con el predicado (la trampa del 42P10).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const migrationsDir = path.join(root, "supabase", "migrations");
const migration = (name) => fs.readFileSync(path.join(migrationsDir, name), "utf8");
const evidence = jiti("../../src/domain/billing/sqlEvidence.ts");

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

const ORG = "aaaaaaaa-0000-4000-8000-0000000000a1";
const PROJECT = "bbbbbbbb-0000-4000-8000-0000000000b1";
const DOCUMENT = "dddddddd-0000-4000-8000-0000000000d2";
const CUTOVER = "2026-12-08T00:00:00Z";

/**
 * `billing_qualified_leads` se crea SIN la llave única vieja (organization_id, chatwoot_conversation_id): la
 * migración 20261208110000 la borra por nombre, y Postgres trunca ese nombre autogenerado de otra forma según la
 * versión, así que recrearla aquí solo serviría para que el `drop constraint if exists` no la encontrara.
 */
const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema bre; create schema cw;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'service_role') $$;
    create type public.app_role as enum ('company_owner', 'company_admin', 'project_admin', 'marketing', 'operator', 'viewer', 'platform_admin');
    create function public.check_is_platform_admin() returns boolean language sql stable as $$ select false $$;
    create function public.has_organization_role(p uuid, r public.app_role[]) returns boolean language sql stable as $$ select false $$;
    create function public.is_organization_member(p uuid) returns boolean language sql stable as $$ select false $$;
    create table public.organizations (id uuid primary key);
    create table bre.projects (id uuid primary key, organization_id uuid);
    create table bre.agenda_configs (project_id uuid, timezone text);
    create table public.organization_chatwoot_accounts (organization_id uuid, chatwoot_account_id bigint);
    create table public.organization_subscriptions (organization_id uuid, current_period_start timestamptz, next_renewal_at timestamptz);
    create table public.organization_trials (organization_id uuid primary key, converted_at timestamptz);
    create table public.terms_documents (id uuid primary key, code text, version text);
    create table public.legal_acceptances (id uuid primary key default gen_random_uuid(), terms_document_id uuid,
        organization_id uuid, source text, purpose text, accepted_at timestamptz not null default now());
    create table public.billing_settings (key text primary key, value jsonb, is_public boolean default false, updated_at timestamptz default now());
    create table public.billing_qualified_leads (
        id bigint generated always as identity primary key,
        organization_id uuid not null references public.organizations(id) on delete cascade,
        chatwoot_account_id bigint not null, chatwoot_conversation_id bigint not null,
        first_qualified_at timestamptz not null, rule_source text not null default 'legacy_label',
        qualification_event_id uuid, created_at timestamptz not null default now());
    create table public.qualification_requests (id uuid primary key, organization_id uuid, project_id uuid,
        conversation_id text, status text, state jsonb, tree_snapshot jsonb);
    create table public.lead_request_values (request_id uuid, field_key text, field_value jsonb, source text,
        source_message_id text, received_at timestamptz default now());
    create table public.qualification_runtime_alerts (organization_id uuid, project_id uuid, conversation_id text, code text);
    create table public.lead_sql_classifications (organization_id uuid, conversation_id text, sql_status boolean,
        sql_reason text, qualified_at timestamptz);
    create table public.lead_history_entries (id uuid primary key default gen_random_uuid(), organization_id uuid,
        conversation_id text, chatwoot_contact_id bigint, exit_label text, event_date date, closed_at timestamptz default now(),
        returned_at timestamptz, returned_by uuid);
    create table public.lead_attend_outcomes (organization_id uuid, conversation_id text, created_at timestamptz default now());
    create table public.lead_assignments (organization_id uuid, conversation_id text, status text, assigned_at timestamptz);
    create table public.scheduled_appointments (id uuid primary key default gen_random_uuid(), organization_id uuid,
        conversation_id text, contact_id text, full_name text, appointment_date date, appointment_time time,
        business_timezone text, appointment_timezone text, status text not null default 'scheduled',
        product text, agency text, bre_project_id uuid, created_at timestamptz not null default now());
    create table cw.dashboard_tag_settings (organization_id uuid, settings jsonb);
    create table cw.conversations_current_v2 (organization_id uuid, chatwoot_conversation_id bigint, chatwoot_contact_id bigint,
        chatwoot_account_id bigint, nombre_completo text, canal text, channel_type text, contact_custom_attributes jsonb default '{}');
    create table cw.contacts_current_v2 (organization_id uuid, chatwoot_contact_id bigint, name text);
    create table cw.messages_v2 (organization_id uuid, chatwoot_conversation_id bigint, content text,
        message_direction text, is_private boolean, created_at_chatwoot timestamptz);
    create table cw.conversation_label_events_v2 (organization_id uuid, chatwoot_conversation_id bigint,
        occurred_at timestamptz, previous_labels text[], next_labels text[], added_labels text[], event_source text);
`;

/** Secciones 2 a 4 de la migración del SQL v2: el libro por cita, las decisiones y billing_safe_timezone. */
const v2Tables = (() => {
    const sql = migration("20261208110000_sql_billing_v2_bot_bookings.sql");
    const start = sql.indexOf("-- 2. El libro de SQL");
    const end = sql.indexOf("-- 5. La medición");
    assert.ok(start > 0 && end > start, "la migración del SQL v2 cambió de secciones");
    return sql.slice(start, end);
})();

const db = new PGlite();
await db.exec(STUBS);
await db.exec(v2Tables);
await db.exec(migration("20261220130000_qualification_sql_v3_events.sql"));
await db.exec(migration("20261221140000_sql_billing_v3_qualified.sql"));
await db.exec(`insert into public.organizations values ('${ORG}');
    insert into bre.projects values ('${PROJECT}', '${ORG}');
    insert into public.organization_chatwoot_accounts values ('${ORG}', 7);`);
await db.query("insert into public.terms_documents values ($1, 'simplialeads-sql-calificado', '1.0')", [DOCUMENT]);
await db.query(`insert into public.billing_settings (key, value) values ('sql_rule', jsonb_build_object('version', 2, 'effective_at', $1::text))`, [CUTOVER]);

const reset = async () => {
    await db.exec(`delete from public.billing_sql_decisions; delete from public.billing_appointment_decisions;
        delete from public.billing_qualified_leads; delete from public.scheduled_appointments;
        delete from public.organization_trials;
        delete from public.organization_subscriptions; delete from cw.conversations_current_v2;
        delete from cw.conversation_label_events_v2;
        alter table public.qualification_sql_events disable trigger protect_qualification_sql_event;
        delete from public.qualification_sql_events;
        alter table public.qualification_sql_events enable trigger protect_qualification_sql_event;`);
};

/** La frontera v2 → v3: UNA fecha global en billing_settings, igual para todos los negocios. */
const frontierAt = (at) => db.query(
    `update public.billing_settings
        set value = value || jsonb_build_object('v3',
            coalesce(value -> 'v3', '{}'::jsonb) || jsonb_build_object('effective_at', to_jsonb($1::timestamptz)))
      where key = 'sql_rule'`,
    [at]);
const subscription = (start) => db.query(
    "insert into public.organization_subscriptions values ($1, $2, $2::timestamptz + interval '30 days')", [ORG, start]);
const conversationRow = (id, contact = null) => db.query(
    `insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, chatwoot_account_id, nombre_completo, canal)
     values ($1, $2, $3, 7, 'Ana Prueba', 'whatsapp')`, [ORG, id, contact ?? id + 5000]);
const booking = (conversationId, { createdAt, startsAt }) => db.query(
    `insert into public.scheduled_appointments (organization_id, conversation_id, appointment_date, appointment_time,
        business_timezone, created_at) values ($1, $2, $3::timestamptz::date, $3::timestamptz::time, 'UTC', $4)`,
    [ORG, String(conversationId), startsAt, createdAt]);
/** Un SQL calificado tal como lo deja el motor (migración 20261220130000). */
const sqlEvent = (conversationId, { at, counts = true, rule = "option_to_booking", sequence = 1, exitMessage = "m-exit", dataMessage = "m-dato" } = {}) => db.query(
    `insert into public.qualification_sql_events (organization_id, project_id, chatwoot_account_id, conversation_id,
        chatwoot_contact_id, rule_code, question_key, question_text, answer_text, destination, exit_snapshot,
        exit_message_id, first_data_message_id, first_data_field, qualified_at, lead_name, channel, counts, skip_reason, lead_sequence)
     values ($1, $2, 7, $3, null, $4, 'accion', '¿Qué te gustaría hacer ahora?', 'Agendar una cita',
        case when $4 like '%booking%' then 'booking' else 'team' end, '{}'::jsonb, $5, $6, 'full_name', $7,
        'Ana Prueba', 'whatsapp', $8, case when $8 then null else 'same_open_case' end, $9)
     returning id`,
    [ORG, PROJECT, String(conversationId), rule, exitMessage, dataMessage, at, counts, sequence]);

const meter = async () => (await db.query("select public.run_qualified_leads_metering() as n")).rows[0].n;
const billed = async () => (await db.query(
    "select rule_source, chatwoot_conversation_id, first_qualified_at, appointment_id, sql_event_id from public.billing_qualified_leads order by first_qualified_at, id")).rows;
const sqlDecisions = async () => (await db.query(
    "select chatwoot_conversation_id, decision, related_billing_id from public.billing_sql_decisions order by qualified_at")).rows;
/** PGlite devuelve `timestamptz` como Date; PostgREST lo manda como texto ISO, que es lo que ve el dominio. */
const asJson = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key, value instanceof Date ? value.toISOString() : value]));
const evidenceRows = async (from, to) => (await db.query(
    "select * from public.qualified_leads_evidence($1, $2, $3)", [ORG, from, to])).rows.map(asJson);

// --- 1. La frontera del documento ------------------------------------------------------------------------------------

await test("antes de la fecha global cobra la cita; desde ella cobra la salida de las preguntas", async () => {
    await reset();
    await subscription("2026-12-10T00:00:00Z");
    await conversationRow(201);
    await conversationRow(202);
    // Sin aceptar: la cita cobra y el SQL calificado no.
    await booking(201, { createdAt: "2026-12-11T10:00:00Z", startsAt: "2026-12-30T10:00:00Z" });
    await sqlEvent(201, { at: "2026-12-11T09:00:00Z" });
    await meter();
    assert.deepEqual((await billed()).map((row) => row.rule_source), ["bot_booking"], "sin aceptar manda la v2");
    assert.deepEqual(await sqlDecisions(), [], "el SQL calificado todavía no se decide");

    await frontierAt("2026-12-12T00:00:00Z");
    // Desde la aceptación: el SQL cobra y la cita posterior ya no.
    await sqlEvent(202, { at: "2026-12-13T09:00:00Z" });
    await booking(202, { createdAt: "2026-12-13T10:00:00Z", startsAt: "2026-12-31T10:00:00Z" });
    await meter();
    const rows = await billed();
    assert.deepEqual(rows.map((row) => row.rule_source), ["bot_booking", "qualified_sql"]);
    assert.equal(Number(rows[1].chatwoot_conversation_id), 202);
    assert.ok(rows[1].sql_event_id, "la fila de cobro apunta a su SQL calificado");
    assert.deepEqual((await db.query(
        "select count(*)::int as n from public.billing_appointment_decisions where chatwoot_conversation_id = 202")).rows[0].n, 0,
    "una cita posterior a la aceptación ni siquiera se evalúa: lo que cobra es la salida de las preguntas");
});

await test("el SQL calificado anterior a la aceptación nunca cobra, aunque se mida después", async () => {
    await reset();
    await conversationRow(203);
    await sqlEvent(203, { at: "2026-12-11T09:00:00Z" });
    await frontierAt("2026-12-12T00:00:00Z");
    await meter();
    assert.deepEqual(await billed(), [], "antes de aceptar regía la regla anterior");
    assert.deepEqual(await sqlDecisions(), []);
});

await test("la frontera es una sola fecha global: no depende del negocio ni de ninguna aceptación", async () => {
    await reset();
    await frontierAt("2026-12-12T00:00:00Z");
    const { rows } = await db.query("select public.qualified_sql_v3_effective_at() as at");
    assert.equal(new Date(rows[0].at).toISOString(), "2026-12-12T00:00:00.000Z");
    // Mover la fecha la mueve para TODOS a la vez: ningún negocio se queda en la regla vieja por no haber
    // aceptado nada (decisión del dueño, 2026-12-22).
    await frontierAt("2027-01-20T00:00:00Z");
    assert.equal(new Date((await db.query("select public.qualified_sql_v3_effective_at() as at")).rows[0].at).toISOString(),
        "2027-01-20T00:00:00.000Z");
    // Sin `v3.effective_at` todavía cobra la regla v2.
    await db.exec("update public.billing_settings set value = value - 'v3' where key = 'sql_rule'");
    assert.equal((await db.query("select public.qualified_sql_v3_effective_at() as at")).rows[0].at, null);
});

// --- 2. Nunca el mismo caso dos veces al cruzar la frontera -------------------------------------------------------------

await test("el mismo caso no se cobra dos veces al cruzar la frontera", async () => {
    await reset();
    await subscription("2026-12-10T00:00:00Z");
    await conversationRow(210);
    await booking(210, { createdAt: "2026-12-11T10:00:00Z", startsAt: "2026-12-30T10:00:00Z" });
    await meter();
    assert.equal((await billed()).length, 1, "la cita cobró con la regla anterior");

    await frontierAt("2026-12-12T00:00:00Z");
    await sqlEvent(210, { at: "2026-12-13T09:00:00Z", sequence: 2 });
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["already_counted"]);
    assert.equal((await billed()).length, 1, "sigue habiendo un solo cobro de ese caso");

    // El crédito se usa una sola vez: un SQL calificado posterior de la misma conversación sí cobra.
    await sqlEvent(210, { at: "2026-12-14T09:00:00Z", sequence: 3 });
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["already_counted", "billed"]);
    assert.equal((await billed()).length, 2);
});

await test("un cobro de otro período no bloquea el SQL calificado del período abierto", async () => {
    await reset();
    await subscription("2027-01-10T00:00:00Z");
    await frontierAt("2026-12-12T00:00:00Z");
    await conversationRow(211);
    await booking(211, { createdAt: "2026-12-11T10:00:00Z", startsAt: "2026-12-30T10:00:00Z" });
    await meter();
    await sqlEvent(211, { at: "2027-01-15T09:00:00Z", sequence: 2 });
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["billed"]);
});

// --- 3. Prueba gratuita ---------------------------------------------------------------------------------------------------

await test("en prueba gratuita el SQL se registra y no se cobra, tampoco después de convertir", async () => {
    await reset();
    await frontierAt("2026-12-12T00:00:00Z");
    await db.query("insert into public.organization_trials values ($1, null)", [ORG]);
    await conversationRow(220);
    await sqlEvent(220, { at: "2026-12-13T09:00:00Z" });
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["trial"]);
    assert.deepEqual(await billed(), [], "en prueba no se cobra");
    assert.equal((await db.query("select count(*)::int as n from public.qualification_sql_events where counts")).rows[0].n, 1,
        "pero el SQL sí queda registrado con su evidencia");

    // Convierte: el SQL de la prueba no se arrastra a la factura, y el siguiente sí cobra.
    await db.query("update public.organization_trials set converted_at = $2 where organization_id = $1", [ORG, "2026-12-20T00:00:00Z"]);
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["trial"], "la decisión ya estaba tomada");
    await conversationRow(221);
    await sqlEvent(221, { at: "2026-12-21T09:00:00Z" });
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["trial", "billed"]);
});

// --- 4. SQL repetido del mismo lead -----------------------------------------------------------------------------------------

await test("un SQL que el motor marcó como caso abierto nunca llega al cobro; el cerrado cobra y queda numerado", async () => {
    await reset();
    await frontierAt("2026-12-12T00:00:00Z");
    await conversationRow(230);
    await sqlEvent(230, { at: "2026-12-13T09:00:00Z", sequence: 1 });
    await sqlEvent(230, { at: "2026-12-14T09:00:00Z", counts: false, sequence: 1 });
    await sqlEvent(230, { at: "2027-02-01T09:00:00Z", sequence: 2 });
    await meter();
    assert.deepEqual((await sqlDecisions()).map((row) => row.decision), ["billed", "billed"],
        "el caso abierto ni se evalúa: el motor ya lo descartó");
    const rows = await evidenceRows("2026-12-01T00:00:00Z", "2027-03-01T00:00:00Z");
    const sequences = rows.filter((row) => row.billed).map((row) => row.lead_sequence).sort();
    assert.deepEqual(sequences, [1, 2], "la evidencia numera el 2.º SQL de ese lead");
});

// --- 5. La evidencia suma lo que se cobra ------------------------------------------------------------------------------------

await test("las filas de la evidencia suman exactamente lo cobrado, y lo no cobrado dice por qué", async () => {
    await reset();
    await subscription("2026-12-10T00:00:00Z");
    await frontierAt("2026-12-12T00:00:00Z");
    await db.query("insert into public.organization_trials values ($1, $2)", [ORG, "2026-12-12T12:00:00Z"]);
    await conversationRow(240);
    await conversationRow(241);
    await db.query(`insert into cw.messages_v2 values ($1, 240, 'Listo, ¿para cuándo la agendamos?', 'outgoing', false, $2)`,
        [ORG, "2026-12-13T09:01:00Z"]);
    // Uno en prueba (no cobra), uno ya convertido (cobra).
    await sqlEvent(240, { at: "2026-12-12T09:00:00Z" });
    await sqlEvent(241, { at: "2026-12-13T09:00:00Z", rule: "option_to_team" });
    await meter();

    const rows = await evidenceRows("2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z");
    const parsed = rows.map((row) => evidence.parseSqlEvidenceRow(row));
    assert.equal(parsed.filter((row) => row === null).length, 0, "el dominio entiende cada fila que devuelve el SQL");
    const summary = evidence.summarizeSqlEvidence(parsed);
    assert.equal(summary.counted, (await billed()).length, "la evidencia suma lo que se cobra");
    assert.equal(summary.counted, 1);
    assert.equal(summary.notCounted, 1);
    const [notCounted] = parsed.filter((row) => !row.billed);
    assert.equal(notCounted.decision, "sql_trial");
    assert.match(evidence.sqlEvidenceExplanation(notCounted), /prueba gratuita/i);
    const [counted] = parsed.filter((row) => row.billed);
    assert.equal(counted.decision, "qualified_sql");
    assert.equal(counted.ruleCode, "option_to_team");
    assert.equal(counted.leadName, "Ana Prueba");
    assert.equal(counted.answerText, "Agendar una cita");
    assert.deepEqual(counted.highlightMessageIds.sort(), ["m-dato", "m-exit"]);
    assert.match(evidence.sqlEvidenceRuleText(counted.ruleCode), /equipo/);
});

// --- 6 y 7. Una decisión por SQL y los `on conflict` con su predicado -------------------------------------------------------

await test("cada SQL se decide una sola vez y volver a medir no duplica nada", async () => {
    await reset();
    await frontierAt("2026-12-12T00:00:00Z");
    await conversationRow(250);
    await sqlEvent(250, { at: "2026-12-13T09:00:00Z" });
    assert.equal(await meter(), 1);
    assert.equal(await meter(), 0, "la segunda medición no cobra otra vez");
    assert.equal((await billed()).length, 1);
    assert.equal((await sqlDecisions()).length, 1);
    await assert.rejects(
        db.query("insert into public.billing_sql_decisions (sql_event_id, organization_id, chatwoot_conversation_id, qualified_at, rule_code, decision) select sql_event_id, $1, 250, now(), 'option_to_booking', 'billed' from public.billing_sql_decisions limit 1", [ORG]),
        /duplicate key/, "la llave primaria garantiza una decisión por SQL");
});

await test("el libro de SQL acepta la tercera regla y sus llaves parciales no chocan (42P10)", async () => {
    const body = (() => {
        const sql = migration("20261221140000_sql_billing_v3_qualified.sql").replace(/--[^\n]*/g, "");
        const start = sql.indexOf("create or replace function public.run_qualified_leads_metering()");
        return sql.slice(start, sql.indexOf("$$;", start));
    })();
    assert.match(body, /on conflict \(organization_id, chatwoot_conversation_id\) where rule_source = 'legacy_label' do nothing/);
    assert.match(body, /on conflict \(appointment_id\) where appointment_id is not null do nothing/);
    assert.match(body, /on conflict \(sql_event_id\) where sql_event_id is not null do nothing/);
    const { rows } = await db.query(`select indexdef from pg_indexes
        where tablename = 'billing_qualified_leads' and indexname = 'billing_qualified_leads_sql_event_key'`);
    assert.match(rows[0].indexdef, /UNIQUE.*\(sql_event_id\).*WHERE \(sql_event_id IS NOT NULL\)/);
    // Dos SQL distintos de la misma conversación conviven: la llave vieja por conversación habría chocado.
    await reset();
    await frontierAt("2026-12-12T00:00:00Z");
    await conversationRow(260);
    await sqlEvent(260, { at: "2026-12-13T09:00:00Z" });
    await sqlEvent(260, { at: "2027-02-13T09:00:00Z", sequence: 2 });
    assert.equal(await meter(), 2);
});

await test("las tres reglas conviven en el mismo período y se cuentan juntas", async () => {
    await reset();
    await subscription("2026-12-01T00:00:00Z");
    await frontierAt("2026-12-12T00:00:00Z");
    await conversationRow(270);
    await conversationRow(271);
    await conversationRow(272);
    await db.query(`insert into cw.conversation_label_events_v2 values ($1, 270, $2, '{}', '{interesado}', '{interesado}', 'webhook')`,
        [ORG, "2026-12-02T09:00:00Z"]);
    await booking(271, { createdAt: "2026-12-11T10:00:00Z", startsAt: "2026-12-30T10:00:00Z" });
    await sqlEvent(272, { at: "2026-12-13T09:00:00Z" });
    await meter();
    const { rows } = await db.query("select rule_source, count(*)::int as n from public.billing_qualified_leads group by 1 order by 1");
    assert.deepEqual(rows, [
        { rule_source: "bot_booking", n: 1 },
        { rule_source: "legacy_label", n: 1 },
        { rule_source: "qualified_sql", n: 1 },
    ]);
    // Es exactamente lo que cuenta close_due_billing_periods: filas del libro dentro del período.
    const count = await db.query(`select count(*)::int as n from public.billing_qualified_leads
        where organization_id = $1 and first_qualified_at >= $2 and first_qualified_at < $3`,
    [ORG, "2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"]);
    assert.equal(count.rows[0].n, 3);
});

// --- 8. El documento se lee, no se acepta: la frontera es global --------------------------------------------------------

await test("la app enseña el documento sin pedir aceptación, y guardar preguntas y datos no depende de él", () => {
    const api = fs.readFileSync(path.join(root, "supabase", "functions", "onboarding-bre-api", "index.ts"), "utf8");
    assert.doesNotMatch(api, /accept_sql_terms/, "no hay aceptación por negocio: la frontera es una fecha global");
    assert.match(api, /action === "get_sql_terms"/);
    assert.match(api, /effectiveAt: await sqlV3EffectiveAt\(admin\)/);

    const step = fs.readFileSync(path.join(root, "src", "features", "onboarding-bre", "ui", "steps", "QualifyingStep.tsx"), "utf8");
    assert.doesNotMatch(step, /acceptSqlTerms|setTermsOpen\("accept"\)/,
        "guardar las preguntas no se detiene en ningún cuadro legal");
    // Al final de «Qué preguntar antes», en el onboarding y en Configuración del asistente: dónde está y que ya está
    // aceptado (decisión del dueño, 2026-12-22). El aviso lo dice; nunca pide una casilla.
    const appForm = fs.readFileSync(path.join(root, "src", "features", "sales-assistant", "ui", "BotCatalogForms.tsx"), "utf8");
    for (const [name, source] of [["onboarding", step], ["app", appForm]]) {
        assert.match(source, /<SqlTermsNotice/, `${name}: el documento se ve al final de «Qué preguntar antes»`);
        assert.match(source, /useSqlTerms\(\)/, `${name}: el mismo dato en los dos lados`);
    }
    const notice = fs.readFileSync(path.join(root, "src", "shared", "ui", "legal", "SqlTermsNotice.tsx"), "utf8");
    assert.match(notice, /Aceptados\./);
    assert.match(notice, /<SqlTermsDialog/);
    assert.doesNotMatch(notice, /Checkbox|checked=/, "no hay casilla: estar en la app ya es haber aceptado");

    // La frontera se lee igual en la Edge Function y en SQL: billing_settings.sql_rule.v3.effective_at.
    const shared = fs.readFileSync(path.join(root, "supabase", "functions", "_shared", "sql-terms.ts"), "utf8");
    assert.match(shared, /eq\("key", "sql_rule"\)/);
    assert.match(shared, /value\?\.v3\?\.effective_at/);
    const frontier = (() => {
        const sql = migration("20261221140000_sql_billing_v3_qualified.sql").replace(/--[^\n]*/g, "");
        const start = sql.indexOf("create or replace function public.qualified_sql_v3_effective_at");
        return sql.slice(start, sql.indexOf("$$;", start));
    })();
    assert.match(frontier, /value -> 'v3' ->> 'effective_at'/);
    assert.match(frontier, /where key = 'sql_rule'/);
});

await test("la evidencia y la frontera no las lee el navegador sin rol", async () => {
    const { rows } = await db.query(`select r.role,
            has_function_privilege(r.role, 'public.qualified_sql_v3_effective_at()', 'EXECUTE') as frontier,
            has_table_privilege(r.role, 'public.billing_sql_decisions', 'SELECT') as decisions
        from unnest(array['anon','authenticated','service_role']) as r(role)`);
    assert.deepEqual(rows, [
        { role: "anon", frontier: false, decisions: false },
        { role: "authenticated", frontier: false, decisions: false },
        { role: "service_role", frontier: true, decisions: true },
    ]);
    await db.exec("select set_config('test.role', 'authenticated', false)");
    await assert.rejects(db.query("select * from public.qualified_leads_evidence($1, now() - interval '1 day', now())", [ORG]), /No autorizado/);
    await db.exec("select set_config('test.role', '', false)");
});

await db.close();
