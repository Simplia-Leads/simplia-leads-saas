// Objetar un SQL calificado: ida y vuelta, una sola vez (SL-LEGAL-002 §9, migración 20261222120000).
//
// Corre la migración REAL sobre PGlite, con los mismos stubs que sqlBillingV3: lo que se comprueba es que aceptar una
// objeción saca el SQL del cobro **y** deja su decisión en `objected`, que es lo único que impide que la medición lo
// vuelva a crear en la siguiente pasada. Sin esa segunda mitad el SQL reaparecería a los 15 minutos.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const migration = (name) => fs.readFileSync(path.join(root, "supabase", "migrations", name), "utf8");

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
const OTHER_ORG = "aaaaaaaa-0000-4000-8000-0000000000a2";
const PROJECT = "bbbbbbbb-0000-4000-8000-0000000000b1";
const USER = "cccccccc-0000-4000-8000-0000000000c1";
const CUTOVER = "2026-12-08T00:00:00Z";
const FRONTIER = "2026-12-12T00:00:00Z";

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema bre; create schema cw;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'service_role') $$;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create type public.app_role as enum ('company_owner', 'company_admin', 'project_admin', 'marketing', 'operator', 'viewer', 'platform_admin');
    create function public.check_is_platform_admin() returns boolean language sql stable as $$ select coalesce(nullif(current_setting('test.platform_admin', true), ''), 'false')::boolean $$;
    create function public.has_organization_role(p uuid, r public.app_role[]) returns boolean language sql stable as $$ select coalesce(nullif(current_setting('test.org_role', true), ''), 'false')::boolean $$;
    create function public.is_organization_member(p uuid) returns boolean language sql stable as $$ select false $$;
    create table public.organizations (id uuid primary key, name text not null default 'Negocio');
    create table bre.projects (id uuid primary key, organization_id uuid);
    create table bre.agenda_configs (project_id uuid, timezone text);
    create table public.organization_chatwoot_accounts (organization_id uuid, chatwoot_account_id bigint);
    create table public.organization_subscriptions (organization_id uuid, current_period_start timestamptz, next_renewal_at timestamptz);
    create table public.organization_trials (organization_id uuid primary key, converted_at timestamptz);
    create table public.support_tickets (id uuid primary key default gen_random_uuid(), ticket_number text, organization_id uuid, status text default 'new');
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
await db.exec(migration("20261222120000_qualified_sql_objections.sql"));
await db.query("insert into auth.users values ($1)", [USER]);
await db.exec(`insert into public.organizations values ('${ORG}', 'Prodeseg Prueba');
    insert into public.organizations values ('${OTHER_ORG}', 'Otro negocio');
    insert into bre.projects values ('${PROJECT}', '${ORG}');
    insert into public.organization_chatwoot_accounts values ('${ORG}', 7);`);
await db.query(
    `insert into public.billing_settings (key, value) values ('sql_rule',
        jsonb_build_object('version', 2, 'effective_at', $1::text, 'v3', jsonb_build_object('effective_at', $2::text)))`,
    [CUTOVER, FRONTIER]);

const asRole = (role, { uid = null, platformAdmin = false, orgRole = false } = {}) => db.exec(`
    select set_config('test.role', '${role}', false),
           set_config('test.uid', '${uid ?? ""}', false),
           set_config('test.platform_admin', '${platformAdmin}', false),
           set_config('test.org_role', '${orgRole}', false)`);

const reset = async () => {
    await asRole("service_role");
    await db.exec(`delete from public.qualified_sql_objections; delete from public.billing_sql_decisions;
        delete from public.billing_appointment_decisions; delete from public.billing_qualified_leads;
        delete from cw.conversations_current_v2;`);
};

/** Un SQL ya cobrado, como lo deja la medición. Devuelve el id del cobro, que es lo que se objeta. */
const billedSql = async ({ conversationId = 101, ruleSource = "qualified_sql" } = {}) => {
    await db.query(
        `insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id,
            chatwoot_account_id, nombre_completo, canal) values ($1, $2, $2, 7, 'Ana Prueba', 'whatsapp')`,
        [ORG, conversationId]);
    const suffix = String(conversationId).padStart(3, "0").slice(-3);
    const sqlEventId = ruleSource === "qualified_sql" ? `eeeeeeee-0000-4000-8000-00000000e${suffix}` : null;
    const appointmentId = ruleSource === "bot_booking" ? `ffffffff-0000-4000-8000-00000000f${suffix}` : null;
    const { rows } = await db.query(
        `insert into public.billing_qualified_leads (organization_id, chatwoot_account_id, chatwoot_conversation_id,
            first_qualified_at, rule_source, sql_event_id, appointment_id)
         values ($1, 7, $2, '2026-12-15T10:00:00Z', $3, $4, $5) returning id`,
        [ORG, conversationId, ruleSource, sqlEventId, appointmentId]);
    const billingId = rows[0].id;
    if (sqlEventId) {
        await db.query(
            `insert into public.billing_sql_decisions (sql_event_id, organization_id, chatwoot_conversation_id,
                qualified_at, rule_code, decision, related_billing_id)
             values ($1, $2, $3, '2026-12-15T10:00:00Z', 'option_to_booking', 'billed', $4)`,
            [sqlEventId, ORG, conversationId, billingId]);
    }
    if (appointmentId) {
        await db.query(
            `insert into public.billing_appointment_decisions (appointment_id, organization_id, chatwoot_conversation_id,
                booked_at, decision, related_billing_id)
             values ($1, $2, $3, '2026-12-15T10:00:00Z', 'billed', $4)`,
            [appointmentId, ORG, conversationId, billingId]);
    }
    return { billingId, sqlEventId, appointmentId };
};

const objections = async () => (await db.query(
    "select status, reason, resolution_note, resolved_at from public.qualified_sql_objections order by created_at")).rows;
const billedRows = async () => (await db.query(
    "select id from public.billing_qualified_leads where organization_id = $1", [ORG])).rows.length;

// --- 1. Objetar ---------------------------------------------------------------------------------------------------

await test("el negocio objeta un SQL cobrado, con su motivo, y el cobro no cambia todavía", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Este lead solo preguntó el horario, nunca eligió una opción."]);
    assert.equal(rows[0].status, "pending");
    assert.equal(rows[0].created_by, USER);
    assert.equal(rows[0].rule_source, "qualified_sql");
    await asRole("service_role");
    assert.equal(await billedRows(), 1, "objetar no quita el cobro: eso lo decide Simplia");
});

await test("un mismo SQL no se objeta dos veces: es ida y vuelta, no una conversación", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    await db.query("select public.submit_qualified_sql_objection($1, $2, $3)", [ORG, billingId, "Primera objeción con motivo."]);
    await assert.rejects(
        db.query("select public.submit_qualified_sql_objection($1, $2, $3)", [ORG, billingId, "Segunda objeción con motivo."]),
        /ya tiene una objecion/);
});

await test("el motivo es obligatorio y no vale cualquier cosa", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    await assert.rejects(db.query("select public.submit_qualified_sql_objection($1, $2, $3)", [ORG, billingId, "no"]),
        /reason/);
});

await test("quien no es dueño ni administrador del negocio no puede objetar, ni objetar un SQL ajeno", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: false });
    await assert.rejects(db.query("select public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Motivo suficientemente largo."]), /No autorizado/);
    await asRole("authenticated", { uid: USER, orgRole: true });
    await assert.rejects(db.query("select public.submit_qualified_sql_objection($1, $2, $3)",
        [OTHER_ORG, billingId, "Motivo suficientemente largo."]), /no existe o ya no se esta cobrando/);
});

await test("un SQL de la regla v1 no se objeta desde la app: su evento de etiqueta es evidencia de otro período", async () => {
    await reset();
    const { billingId } = await billedSql({ conversationId: 109, ruleSource: "legacy_label" });
    await asRole("authenticated", { uid: USER, orgRole: true });
    await assert.rejects(db.query("select public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Motivo suficientemente largo."]), /regla anterior/);
});

// --- 2. Responder, una sola vez -------------------------------------------------------------------------------------

await test("aceptar la objeción quita el SQL del cobro Y deja su decisión en objected", async () => {
    await reset();
    const { billingId, sqlEventId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Este lead solo preguntó el horario."]);
    await asRole("authenticated", { uid: USER, platformAdmin: true });
    const { rows } = await db.query("select * from public.resolve_qualified_sql_objection($1, true, $2, $3)",
        [created[0].id, "Revisamos la conversación y tienes razón: no eligió ninguna opción.", USER]);
    assert.equal(rows[0].status, "accepted");
    assert.ok(rows[0].resolved_at);
    await asRole("service_role");
    assert.equal(await billedRows(), 0, "el SQL sale de «SQLs calificados»");
    const { rows: decision } = await db.query(
        "select decision, related_billing_id, evidence from public.billing_sql_decisions where sql_event_id = $1", [sqlEventId]);
    assert.equal(decision[0].decision, "objected",
        "sin esto la medición volvería a crear el cobro en la siguiente pasada");
    assert.equal(decision[0].related_billing_id, null);
    assert.equal(decision[0].evidence.objection_id, created[0].id);
});

await test("aceptar la objeción de una cita del asistente deja su decisión en objected", async () => {
    await reset();
    const { billingId, appointmentId } = await billedSql({ conversationId: 102, ruleSource: "bot_booking" });
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "La cita la agendó nuestra asesora, no el asistente."]);
    await asRole("authenticated", { uid: USER, platformAdmin: true });
    await db.query("select public.resolve_qualified_sql_objection($1, true, $2, $3)",
        [created[0].id, "Confirmado con el registro: la agendó una persona.", USER]);
    await asRole("service_role");
    assert.equal(await billedRows(), 0);
    const { rows: decision } = await db.query(
        "select decision from public.billing_appointment_decisions where appointment_id = $1", [appointmentId]);
    assert.equal(decision[0].decision, "objected");
});

await test("no aceptar la objeción deja el motivo y NO toca el cobro", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Creemos que no debió cobrarse."]);
    await asRole("authenticated", { uid: USER, platformAdmin: true });
    await db.query("select public.resolve_qualified_sql_objection($1, false, $2, $3)",
        [created[0].id, "El lead eligió «Seguro vehicular» y dejó su teléfono: cumple la regla 2.", USER]);
    await asRole("service_role");
    assert.equal(await billedRows(), 1, "no aceptar no quita nada");
    const rows = await objections();
    assert.equal(rows[0].status, "rejected");
    assert.match(rows[0].resolution_note, /Seguro vehicular/);
});

await test("responder exige motivo, y una objeción respondida no se vuelve a abrir", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Creemos que no debió cobrarse."]);
    await asRole("authenticated", { uid: USER, platformAdmin: true });
    await assert.rejects(db.query("select public.resolve_qualified_sql_objection($1, false, $2, $3)", [created[0].id, "corto", USER]),
        /Escribe el motivo/);
    await db.query("select public.resolve_qualified_sql_objection($1, false, $2, $3)",
        [created[0].id, "Cumple la regla 2 del documento.", USER]);
    await assert.rejects(db.query("select public.resolve_qualified_sql_objection($1, true, $2, $3)",
        [created[0].id, "Me arrepentí de la respuesta anterior.", USER]), /ya fue respondida/);
});

await test("solo Simplia responde una objeción", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Creemos que no debió cobrarse."]);
    await assert.rejects(db.query("select public.resolve_qualified_sql_objection($1, true, $2, $3)",
        [created[0].id, "Me la acepto yo mismo, que para eso pago.", USER]), /No autorizado/);
});

// --- 3. Lo que ve cada quien ------------------------------------------------------------------------------------------

await test("la evidencia trae el id del cobro y el estado de su objeción con la respuesta", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Solo preguntó el horario."]);
    await asRole("service_role");
    let { rows } = await db.query(
        "select qualified_lead_id, objection_status, objection_reason, objection_note from public.qualified_leads_evidence($1, $2, $3)",
        [ORG, "2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"]);
    const billed = rows.find((row) => row.qualified_lead_id !== null);
    assert.equal(billed.qualified_lead_id, billingId, "sin el id la pantalla no sabría qué fila objetar");
    assert.equal(billed.objection_status, "pending");
    assert.match(billed.objection_reason, /horario/);
    assert.equal(billed.objection_note, null);

    await asRole("authenticated", { uid: USER, platformAdmin: true });
    await db.query("select public.resolve_qualified_sql_objection($1, false, $2, $3)",
        [created[0].id, "Eligió una opción válida y dejó su correo.", USER]);
    await asRole("service_role");
    ({ rows } = await db.query(
        "select objection_status, objection_note from public.qualified_leads_evidence($1, $2, $3)",
        [ORG, "2026-12-01T00:00:00Z", "2026-12-31T00:00:00Z"]));
    const answered = rows.find((row) => row.objection_status !== null);
    assert.equal(answered.objection_status, "rejected");
    assert.match(answered.objection_note, /dejó su correo/, "el negocio lee ahí por qué no se aceptó");
});

await test("la bandeja de Simplia lista lo pendiente con el negocio y el lead, y está vacía para quien no es Simplia", async () => {
    await reset();
    const { billingId } = await billedSql();
    await asRole("authenticated", { uid: USER, orgRole: true });
    const { rows: created } = await db.query("select * from public.submit_qualified_sql_objection($1, $2, $3)",
        [ORG, billingId, "Solo preguntó el horario."]);
    const mine = await db.query("select * from public.pending_qualified_sql_objections()");
    assert.deepEqual(mine.rows, [], "un negocio no ve la bandeja interna");

    await asRole("authenticated", { uid: USER, platformAdmin: true });
    const { rows } = await db.query("select * from public.pending_qualified_sql_objections()");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].organization_name, "Prodeseg Prueba");
    assert.equal(rows[0].lead_name, "Ana Prueba");
    assert.equal(rows[0].qualified_lead_id, billingId);

    await db.query("select public.resolve_qualified_sql_objection($1, true, $2, $3)", [created[0].id, "Aceptada, tienes razón.", USER]);
    assert.equal((await db.query("select * from public.pending_qualified_sql_objections()")).rows.length, 0,
        "respondida sale de la bandeja");
});

await test("el navegador no lee ni escribe la tabla por PostgREST", async () => {
    const { rows } = await db.query(`select r.role,
            has_table_privilege(r.role, 'public.qualified_sql_objections', 'SELECT') as can_read,
            has_table_privilege(r.role, 'public.qualified_sql_objections', 'INSERT') as can_write,
            has_function_privilege(r.role, 'public.resolve_qualified_sql_objection(uuid, boolean, text, uuid)', 'EXECUTE') as can_resolve
        from unnest(array['anon','authenticated','service_role']) as r(role)`);
    assert.deepEqual(rows, [
        { role: "anon", can_read: false, can_write: false, can_resolve: false },
        { role: "authenticated", can_read: false, can_write: false, can_resolve: false },
        { role: "service_role", can_read: true, can_write: true, can_resolve: true },
    ]);
});

await db.close();
