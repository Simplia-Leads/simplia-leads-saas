/**
 * SQL calificado v3 (SL-LEGAL-002): la misma regla en el dominio, en Deno y en Postgres, y el registro de la
 * evidencia contra una base real (PGlite) con las tablas y las funciones de turno de la migración 20261011130000.
 *
 * Lo que se protege:
 *   1. `sqlRuleForExit` y `qualification_sql_rule` dicen lo mismo en cada salida posible.
 *   2. Cada fila de la tabla de la definición, con el mensaje y el dato que la produjo.
 *   3. Un SQL por solicitud, en cualquier orden de dato y salida, y un cambio de ruta no crea otro.
 *   4. Un caso abierto no vuelve a contar (reagendar, cita por delante, cancelada sin resolver) y uno cerrado sí.
 *   5. Un fallo al registrar nunca deshace el turno del cliente.
 *   6. La evidencia no se edita ni la lee el navegador.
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
const domain = jiti("../../src/domain/bre/qualifiedSqlRule.ts");
const mirror = jiti("../../supabase/functions/_shared/qualified-sql-rule.ts");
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
const VERSION = "cccccccc-0000-4000-8000-0000000000c1";
const MEMBER = "dddddddd-0000-4000-8000-0000000000d1";

const STUBS = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema bre; create schema cw;
    create table auth.users (id uuid primary key);
    create function auth.role() returns text language sql as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'service_role') $$;
    create table public.organizations (id uuid primary key);
    create table bre.projects (id uuid primary key, organization_id uuid);
    create table bre.prompt_versions (id uuid primary key, project_id uuid, status text, version_number int,
        qualifying_tree_snapshot jsonb, lead_fields_snapshot jsonb);
    create table bre.operational_objectives (project_id uuid, objective text);
    create table bre.agenda_configs (project_id uuid, timezone text);
    create table public.organization_chatwoot_accounts (organization_id uuid, chatwoot_account_id bigint);
    create table public.scheduled_appointments (id uuid primary key default gen_random_uuid(), organization_id uuid,
        conversation_id text, contact_id text, appointment_date date, appointment_time time, business_timezone text,
        appointment_timezone text, status text not null default 'scheduled', created_at timestamptz not null default now());
    create table public.lead_history_entries (id uuid primary key default gen_random_uuid(), organization_id uuid,
        conversation_id text, chatwoot_contact_id bigint, exit_label text, event_date date, closed_at timestamptz default now(),
        returned_at timestamptz, returned_by uuid, origin text not null default 'resolved');
    create table public.lead_attend_outcomes (organization_id uuid, conversation_id text, created_at timestamptz default now());
    create table public.lead_assignments (organization_id uuid, conversation_id text, status text, assigned_at timestamptz);
    create table cw.conversations_current_v2 (organization_id uuid, chatwoot_conversation_id bigint, chatwoot_contact_id bigint,
        chatwoot_account_id bigint, nombre_completo text, canal text, channel_type text, contact_custom_attributes jsonb default '{}');
    create function public.billing_safe_timezone(p text) returns text language sql stable as $$
        select coalesce((select name from pg_timezone_names where name = nullif(btrim(p), '') limit 1), 'UTC') $$;
`;

/** Solo `qualification_sql_case_open`, tal como la reemplaza la migración del reparto por producto. */
const caseOpenFrom = (sql) => {
    const start = sql.indexOf("create or replace function public.qualification_sql_case_open(");
    const end = sql.indexOf("revoke all on function public.qualification_sql_case_open", start);
    assert.ok(start > 0 && end > start, "la migración del reparto reemplaza qualification_sql_case_open");
    return sql.slice(start, end);
};

const TREE = {
    config: { enabled: true },
    questions: [{ nodeKey: "accion", question: "¿Qué te gustaría hacer ahora?", isRoot: true, answerKind: "single_choice", options: [] }],
};

const base = await (async () => {
    const db = new PGlite();
    await db.exec(STUBS);
    await db.exec(migration("20261011130000_qualification_request_state.sql"));
    await db.exec(migration("20261220130000_qualification_sql_v3_events.sql"));
    // «Cambió de producto» no cierra el caso (reparto por producto, 2026-12-21): la misma función con dos condiciones más.
    await db.exec(caseOpenFrom(migration("20261221150000_product_routing_and_change.sql")));
    await db.exec(`
        insert into public.organizations values ('${ORG}'), ('${OTHER_ORG}');
        insert into bre.projects values ('${PROJECT}', '${ORG}');
        insert into bre.agenda_configs values ('${PROJECT}', 'America/Guayaquil');
        insert into bre.operational_objectives values ('${PROJECT}', 'appointments');
        insert into public.organization_chatwoot_accounts values ('${ORG}', 7);
    `);
    await db.query("insert into bre.prompt_versions values ($1, $2, 'published', 1, $3, '[]')", [VERSION, PROJECT, JSON.stringify(TREE)]);
    return db;
})();

let nextConversation = 100;
const conversation = async ({ contact = null, attributes = {}, name = "Ana Prueba" } = {}) => {
    const id = nextConversation += 1;
    await base.query(`insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id,
        chatwoot_account_id, nombre_completo, canal, contact_custom_attributes) values ($1, $2, $3, 7, $4, 'whatsapp', $5)`,
    [ORG, id, contact ?? id + 5000, name, JSON.stringify(attributes)]);
    return String(id);
};
const open = async (conv, fresh = true) => (await base.query(
    "select public.open_qualification_request($1, $2, $3, $4) as r", [ORG, PROJECT, conv, fresh])).rows[0].r.request;
const exitOf = (over = {}) => ({
    kind: "option", nodeKey: "accion", optionKeys: ["agendar"], answer: "Agendar una cita", outcome: "qualify",
    collectData: false, source: "code", relatedProductName: null, location: null, messageId: "m-exit", ...over,
});
const status = { qualify: "qualified", handoff: "handoff", disqualify: "disqualified" };
let turnNumber = 0;
const commit = async (request, state, messageId = `turno-${turnNumber += 1}`) => (await base.query(
    "select public.commit_qualification_turn($1, $2, (select revision from public.qualification_requests where id = $1), $3, 'ask') as r",
    [request.id, messageId, JSON.stringify(state)])).rows[0].r;
const finish = (request, exit, at = new Date().toISOString()) => commit(request, {
    status: exit.collectData ? "qualified" : status[exit.outcome], nodeKey: null, attempts: 0, pendingOptionKeys: [], captures: {},
    exit: { ...exit, at },
});
const datum = (request, key = "full_name", value = "Ana Prueba", messageId = "m-dato#full_name", source = "chat", at = null) => base.query(
    `insert into public.lead_request_values (request_id, field_key, field_value, source_message_id, source, prompt_version_id, received_at)
     values ($1, $2, $3, $4, $5, $6, coalesce($7::timestamptz, clock_timestamp()))`,
    [request.id, key, JSON.stringify(value), messageId, source, VERSION, at]);
const events = async (conv) => (await base.query(
    "select * from public.qualification_sql_events where conversation_id = $1 order by created_at, qualified_at", [conv])).rows;
const eventOf = async (request) => (await base.query(
    "select * from public.qualification_sql_events where request_id = $1", [request.id])).rows[0];
const alerts = async (conv) => (await base.query(
    "select count(*)::int as n from public.qualification_runtime_alerts where conversation_id = $1 and code = 'sql_register_failed'", [conv])).rows[0].n;
/** Mueve el SQL y sus citas al pasado, sin pasar por la protección de la evidencia. */
const age = async (conv, interval) => {
    await base.exec("alter table public.qualification_sql_events disable trigger protect_qualification_sql_event");
    await base.query(`update public.qualification_sql_events set qualified_at = qualified_at - $2::interval where conversation_id = $1`, [conv, interval]);
    await base.exec("alter table public.qualification_sql_events enable trigger protect_qualification_sql_event");
};
const book = (conv, startsIn, bookedAgo = "0 seconds", state = "scheduled") => base.query(
    `insert into public.scheduled_appointments (organization_id, conversation_id, appointment_date, appointment_time, business_timezone, status, created_at)
     select $1, $2, l::date, l::time, 'America/Guayaquil', $5, now() - $4::interval
       from (select (now() + $3::interval) at time zone 'America/Guayaquil' as l) x`, [ORG, conv, startsIn, bookedAgo, state]);

// --- 1. La regla ------------------------------------------------------------------------------------------------------

await test("la regla es la misma en el dominio, en Deno y en Postgres", async () => {
    let compared = 0;
    for (const kind of ["option", "completion", "fallback", "human_request", null]) {
        for (const outcome of ["qualify", "handoff", "disqualify", "continue", null]) {
            for (const collectData of [true, false]) {
                for (const hasDatum of [true, false]) {
                    const exit = { kind, outcome, collectData };
                    const expected = domain.sqlRuleForExit(exit, hasDatum);
                    assert.equal(mirror.sqlRuleForExit(exit, hasDatum), expected);
                    const { rows } = await base.query("select public.qualification_sql_rule($1, $2) as r", [JSON.stringify(exit), hasDatum]);
                    assert.equal(rows[0].r, expected, JSON.stringify({ exit, hasDatum }));
                    compared += 1;
                }
            }
        }
    }
    assert.equal(compared, 100);
    assert.equal(domain.sqlRuleForExit(null, true), null);
    assert.equal((await base.query("select public.qualification_sql_rule(null, true) as r")).rows[0].r, null);
    const code = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\/\*\*[\s\S]*?\*\/|import [^\n]*\n/g, "");
    assert.equal(code("src/domain/bre/qualifiedSqlRule.ts").replace(/\r/g, ""),
        code("supabase/functions/_shared/qualified-sql-rule.ts").replace(/\r/g, ""));
});

await test("qué es un dato: ni las claves internas, ni el número del canal, ni lo que anota el equipo", () => {
    for (const countsAsLeadDatum of [domain.countsAsLeadDatum, mirror.countsAsLeadDatum]) {
        assert.equal(countsAsLeadDatum({ fieldKey: "full_name", value: "Ana", source: "chat" }), true);
        assert.equal(countsAsLeadDatum({ fieldKey: "full_name_partial", value: "Ana", source: "chat" }), true);
        assert.equal(countsAsLeadDatum({ fieldKey: "_lopd_notified", value: "x", source: "chat" }), false);
        assert.equal(countsAsLeadDatum({ fieldKey: "phone", value: "0990000000", source: "integration" }), false);
        assert.equal(countsAsLeadDatum({ fieldKey: "email", value: "a@example.test", source: "human" }), false);
        assert.equal(countsAsLeadDatum({ fieldKey: "email", value: "  ", source: "chat" }), false);
    }
});

// --- 2. Cada fila de la tabla ---------------------------------------------------------------------------------------------

const ROWS = [
    { name: "opción hacia la cita", exit: { outcome: "qualify" }, needsDatum: true, rule: "option_to_booking" },
    { name: "opción hacia el equipo con «Pedir datos»", exit: { outcome: "handoff", collectData: true }, needsDatum: true, rule: "option_to_team_with_data" },
    { name: "opción hacia el equipo sin «Pedir datos»", exit: { outcome: "handoff" }, needsDatum: false, rule: "option_to_team" },
    { name: "respuesta libre hacia la cita", exit: { kind: "completion", optionKeys: [], outcome: "qualify" }, needsDatum: true, rule: "free_text_to_booking" },
    { name: "respuesta libre hacia el equipo con datos", exit: { kind: "completion", optionKeys: [], outcome: "handoff", collectData: true }, needsDatum: true, rule: "free_text_to_team_with_data" },
    { name: "respuesta libre hacia el equipo", exit: { kind: "completion", optionKeys: [], outcome: "handoff" }, needsDatum: false, rule: "free_text_to_team" },
    { name: "«No aplica»", exit: { outcome: "disqualify" }, rule: null },
    { name: "sin respuesta clara hacia la cita", exit: { kind: "fallback", optionKeys: [], outcome: "qualify" }, rule: null },
    { name: "sin respuesta clara hacia el equipo con datos", exit: { kind: "fallback", optionKeys: [], outcome: "handoff", collectData: true }, rule: null },
    { name: "sin respuesta clara hacia el equipo", exit: { kind: "fallback", optionKeys: [], outcome: "handoff" }, rule: null },
];
for (const row of ROWS) {
    await test(`${row.name}: ${row.rule ? "SQL" : "no es SQL"}`, async () => {
        const conv = await conversation();
        const request = await open(conv);
        await finish(request, exitOf(row.exit));
        assert.equal((await events(conv)).length, row.rule && !row.needsDatum ? 1 : 0, "al responder");
        await datum(request, "email", "ana@example.test", "m-dato#email");
        const found = await events(conv);
        if (!row.rule) return assert.equal(found.length, 0, "aunque después dé datos");
        assert.equal(found.length, 1);
        const [event] = found;
        assert.equal(event.rule_code, row.rule);
        assert.equal(event.counts, true);
        assert.equal(event.lead_sequence, 1);
        assert.equal(event.exit_message_id, "m-exit");
        assert.equal(event.first_data_message_id, row.needsDatum ? "m-dato" : null);
        assert.equal(event.first_data_field, row.needsDatum ? "email" : null);
        assert.equal(event.destination, row.exit.outcome === "qualify" ? "booking" : "team");
        assert.equal(event.question_text, TREE.questions[0].question);
        assert.equal(event.answer_text, "Agendar una cita");
        assert.equal(event.lead_name, "Ana Prueba");
        assert.equal(event.channel, "whatsapp");
        assert.equal(Number(event.chatwoot_account_id), 7);
    });
}

await test("sin salida del árbol no hay SQL: pedir una persona, `exit` nulo o ausente", async () => {
    for (const state of [{ status: "handoff", handoffReason: "human_request" }, { status: "handoff", exit: null }, { status: "qualified", exit: "texto" }, null]) {
        const conv = await conversation();
        const request = await open(conv);
        await datum(request);
        assert.equal((await commit(request, state)).status, "ok");
        assert.equal((await events(conv)).length, 0, JSON.stringify(state));
        assert.equal(await alerts(conv), 0, "tampoco es un fallo");
    }
});

await test("el número del canal no completa la regla; el dato del cliente sí", async () => {
    const conv = await conversation();
    const request = await open(conv);
    await datum(request, "phone", "0990000000", null, "integration");
    await datum(request, "_lopd_notified", "2026-12-21", "m-1");
    await finish(request, exitOf());
    assert.equal((await events(conv)).length, 0);
    await datum(request, "full_name_partial", "Ana", "m-2:start");
    const [event] = await events(conv);
    assert.equal(event.first_data_field, "full_name_partial");
    assert.equal(event.first_data_message_id, "m-2");
});

// --- 3. Un SQL por solicitud ---------------------------------------------------------------------------------------------

await test("en cualquier orden de dato y salida queda un solo SQL con la hora en que se cumplió", async () => {
    const early = await conversation();
    const first = await open(early);
    const exitAt = new Date(Date.now() - 60_000).toISOString();
    await datum(first, "full_name", "Ana Prueba", "m-antes", "chat", new Date(Date.now() - 600_000).toISOString());
    await finish(first, exitOf(), exitAt);
    const [before] = await events(early);
    assert.equal(before.qualified_at.toISOString(), exitAt, "el dato ya estaba: la hora es la de la respuesta");
    assert.equal(before.first_data_message_id, "m-antes");

    const late = await conversation();
    const second = await open(late);
    const datumAt = new Date(Date.now() - 1_000).toISOString();
    await finish(second, exitOf(), new Date(Date.now() - 300_000).toISOString());
    await datum(second, "full_name", "Ana Prueba", "m-despues", "chat", datumAt);
    const [after] = await events(late);
    assert.equal(after.qualified_at.toISOString(), datumAt, "la hora es la del primer dato");

    for (const request of [first, second]) {
        await datum(request, "email", "ana@example.test", "m-otro");
        await base.query("select public.register_qualification_sql($1)", [request.id]);
        await base.query("update public.lead_request_values set field_value = '\"Otro\"' where request_id = $1 and field_key = 'email'", [request.id]);
    }
    assert.equal((await events(early)).length, 1);
    assert.equal((await events(late)).length, 1);
    assert.equal((await eventOf(second)).first_data_field, "full_name", "la evidencia no cambia con datos posteriores");
});

await test("un cambio de ruta antes del primer dato registra la salida nueva; después del SQL no crea otro", async () => {
    const conv = await conversation();
    const request = await open(conv);
    await finish(request, exitOf({ answer: "Cotizar", optionKeys: ["cotizar"], messageId: "m-vieja" }));
    await commit(request, { status: "active", nodeKey: "accion", attempts: 0, pendingOptionKeys: [], captures: {} });
    assert.equal((await events(conv)).length, 0);
    await finish(request, exitOf({ outcome: "handoff", collectData: true, answer: "Asesoría", optionKeys: ["asesoria"], messageId: "m-nueva" }));
    await datum(request);
    const [event] = await events(conv);
    assert.equal(event.answer_text, "Asesoría");
    assert.equal(event.exit_message_id, "m-nueva");
    assert.equal(event.rule_code, "option_to_team_with_data");
    await finish(request, exitOf({ answer: "Cotizar", messageId: "m-tercera" }));
    const again = await events(conv);
    assert.equal(again.length, 1);
    assert.equal(again[0].exit_message_id, "m-nueva");
});

// --- 4. El caso -----------------------------------------------------------------------------------------------------------

const qualify = async (conv) => {
    const request = await open(conv);
    await datum(request);
    await finish(request, exitOf());
    return eventOf(request);
};

await test("reagendar no cuenta: con la cita por delante es el mismo caso", async () => {
    const conv = await conversation();
    assert.equal((await qualify(conv)).counts, true);
    await book(conv, "3 days");
    const again = await qualify(conv);
    assert.equal(again.counts, false);
    assert.equal(again.skip_reason, "same_open_case");
    assert.equal(again.lead_sequence, 1, "pertenece al primer SQL");
});

await test("una cita futura reservada antes de la v3 también es el mismo caso", async () => {
    const conv = await conversation();
    await book(conv, "3 days", "5 days");
    const event = await qualify(conv);
    assert.equal(event.counts, false);
    assert.equal(event.skip_reason, "same_open_case");
    assert.equal(event.lead_sequence, null);
});

await test("la cita ya pasó y vuelve a agendar: segundo SQL, y el tercero también", async () => {
    const conv = await conversation();
    await qualify(conv);
    await age(conv, "30 days");
    await book(conv, "-20 days", "29 days");
    const second = await qualify(conv);
    assert.equal(second.counts, true);
    assert.equal(second.lead_sequence, 2);
    // La movió de fecha: la primera pasó, la segunda no ha llegado.
    await book(conv, "2 days", "0 seconds");
    assert.equal((await qualify(conv)).counts, false);
});

await test("la cita cancelada sin que el equipo resuelva deja el caso abierto", async () => {
    const conv = await conversation();
    await qualify(conv);
    await age(conv, "30 days");
    await book(conv, "-20 days", "29 days", "cancelled");
    const event = await qualify(conv);
    assert.equal(event.counts, false);
    assert.equal(event.skip_reason, "same_open_case");
    await base.query("insert into public.lead_history_entries (organization_id, conversation_id, exit_label, closed_at) values ($1, $2, 'solicita_informacion', now())", [ORG, conv]);
    assert.equal((await qualify(conv)).counts, true, "resuelto por el equipo, ahora sí");
});

await test("resuelto por el equipo: cuenta de nuevo, salvo que una persona lo haya devuelto o tenga cita humana por delante", async () => {
    const cases = [
        { name: "sigue en el Historial", entry: "null, null", counts: true },
        { name: "volvió porque el cliente escribió", entry: "now() - interval '1 minute', null", counts: true },
        { name: "lo devolvió una persona", entry: `now() - interval '1 minute', '${MEMBER}'`, counts: false },
    ];
    for (const item of cases) {
        const conv = await conversation();
        await qualify(conv);
        await age(conv, "10 days");
        await base.query(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, closed_at, returned_at, returned_by)
            values ($1, $2, 'interesado', now() - interval '5 days', ${item.entry})`, [ORG, conv]);
        assert.equal((await qualify(conv)).counts, item.counts, item.name);
    }
    for (const [days, counts] of [[4, false], [-2, true]]) {
        const conv = await conversation();
        await qualify(conv);
        await age(conv, "10 days");
        await base.query(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, event_date, closed_at)
            values ($1, $2, 'cita_agendada_humano', current_date + $3::int, now() - interval '5 days')`, [ORG, conv, days]);
        assert.equal((await qualify(conv)).counts, counts, `cita humana en ${days} días`);
    }
});

await test("un cambio de producto no cierra el caso: el lead sigue en manos del equipo", async () => {
    // Con la fila de un cierre real SÍ cuenta (arriba); con la de «Cambió de producto» (nace devuelta, a nombre del
    // asesor nuevo, o sin quien la devuelve) el caso sigue abierto, y no cobra otro SQL.
    for (const [name, entry] of [
        ["devuelta al asesor nuevo", `now() - interval '1 minute', '${MEMBER}'`],
        ["devuelta sin nombre (null): igual no cierra", "now() - interval '1 minute', null"],
    ]) {
        const conv = await conversation();
        await qualify(conv);
        await age(conv, "10 days");
        await base.query(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, origin, closed_at, returned_at, returned_by)
            values ($1, $2, 'cambio_de_producto', 'product_change', now() - interval '5 days', ${entry})`, [ORG, conv]);
        const event = await qualify(conv);
        assert.equal(event.counts, false, name);
        assert.equal(event.skip_reason, "same_open_case", name);
    }
    // Y el cierre real que viene después sí cuenta, aunque ya hubiera un cambio de producto.
    const conv = await conversation();
    await qualify(conv);
    await age(conv, "10 days");
    await base.query(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, origin, closed_at, returned_at, returned_by)
        values ($1, $2, 'cambio_de_producto', 'product_change', now() - interval '6 days', now() - interval '6 days', '${MEMBER}')`, [ORG, conv]);
    await base.query(`insert into public.lead_history_entries (organization_id, conversation_id, exit_label, closed_at)
        values ($1, $2, 'interesado', now() - interval '5 days')`, [ORG, conv]);
    assert.equal((await qualify(conv)).counts, true, "resuelto de verdad después del cambio");
});

await test("«Leads por atender» de la pantalla anterior: cerrado cuenta, reasignado después no", async () => {
    for (const [reassigned, counts] of [[false, true], [true, false]]) {
        const conv = await conversation();
        await qualify(conv);
        await age(conv, "10 days");
        await base.query("insert into public.lead_attend_outcomes values ($1, $2, now() - interval '5 days')", [ORG, conv]);
        if (reassigned) await base.query("insert into public.lead_assignments values ($1, $2, 'open', now() - interval '1 day')", [ORG, conv]);
        assert.equal((await qualify(conv)).counts, counts);
    }
});

await test("el lead es el mismo contacto aunque escriba en otra conversación, nunca el de otro negocio", async () => {
    const first = await conversation({ contact: 91 });
    await qualify(first);
    const second = await conversation({ contact: 91 });
    const event = await qualify(second);
    assert.equal(event.counts, false);
    assert.equal(event.lead_sequence, 1);
    assert.equal((await qualify(await conversation({ contact: 92 }))).counts, true);
});

await test("una conversación de prueba silenciosa queda registrada y no cuenta; `qa` sí", async () => {
    const silent = await qualify(await conversation({ attributes: { simplia_prueba: " Silenciosa " } }));
    assert.equal(silent.counts, false);
    assert.equal(silent.skip_reason, "silent_test");
    assert.equal(silent.lead_sequence, null);
    assert.equal((await qualify(await conversation({ attributes: { simplia_prueba: "qa" } }))).counts, true);
});

// --- 5. Nunca rompe el turno ------------------------------------------------------------------------------------------------

await test("un error al registrar no deshace el turno del cliente ni su dato, y deja la alerta", async () => {
    const conv = await conversation();
    const request = await open(conv);
    await base.exec("alter table cw.conversations_current_v2 rename column chatwoot_conversation_id to roto");
    try {
        await datum(request);
        const result = await finish(request, exitOf());
        assert.equal(result.status, "ok");
        const row = (await base.query("select status, revision, state->'exit'->>'messageId' as m from public.qualification_requests where id = $1", [request.id])).rows[0];
        assert.deepEqual(row, { status: "qualified", revision: 1, m: "m-exit" });
        assert.equal((await base.query("select count(*)::int as n from public.qualification_turns where request_id = $1", [request.id])).rows[0].n, 1);
        assert.equal((await base.query("select count(*)::int as n from public.lead_request_values where request_id = $1", [request.id])).rows[0].n, 1);
        assert.equal((await events(conv)).length, 0);
        assert.equal(await alerts(conv), 1);
    } finally {
        await base.exec("alter table cw.conversations_current_v2 rename column roto to chatwoot_conversation_id");
    }
    await base.query("select public.register_qualification_sql($1)", [request.id]);
    assert.equal((await events(conv)).length, 1, "se puede volver a registrar después");

    const badDate = await conversation();
    const second = await open(badDate);
    await datum(second);
    assert.equal((await finish(second, exitOf(), "no es una fecha")).status, "ok");
    assert.equal(await alerts(badDate), 1);
});

// --- 6. La evidencia ----------------------------------------------------------------------------------------------------------

await test("la evidencia no se edita, y al borrar la solicitud pierde los datos personales", async () => {
    const conv = await conversation();
    const event = await qualify(conv);
    await assert.rejects(base.query("update public.qualification_sql_events set counts = false, skip_reason = 'same_open_case' where id = $1", [event.id]), /no se modifica/);
    await base.query("delete from public.qualification_requests where id = $1", [event.request_id]);
    const [kept] = await events(conv);
    assert.equal(kept.request_id, null);
    assert.equal(kept.lead_name, null);
    assert.equal(kept.answer_text, null);
    assert.equal("answer" in kept.exit_snapshot, false);
    assert.equal(kept.rule_code, "option_to_booking");
    assert.equal(kept.counts, true);
});

await test("solo service_role registra y lee; nadie escribe la tabla directamente", async () => {
    const { rows } = await base.query(`select r.role,
            has_table_privilege(r.role, 'public.qualification_sql_events', 'SELECT') as reads,
            has_table_privilege(r.role, 'public.qualification_sql_events', 'INSERT, UPDATE, DELETE, TRUNCATE') as writes,
            has_function_privilege(r.role, 'public.register_qualification_sql(uuid)', 'EXECUTE') as registers
        from unnest(array['anon','authenticated','service_role']) as r(role)`);
    assert.deepEqual(rows, [
        { role: "anon", reads: false, writes: false, registers: false },
        { role: "authenticated", reads: false, writes: false, registers: false },
        { role: "service_role", reads: true, writes: false, registers: true },
    ]);
    const rls = await base.query("select relrowsecurity as on from pg_class where oid = 'public.qualification_sql_events'::regclass");
    assert.equal(rls.rows[0].on, true);
    await base.exec("select set_config('test.role', 'authenticated', false)");
    await assert.rejects(base.query("select public.register_qualification_sql(gen_random_uuid())"), /No autorizado/);
    await base.exec("select set_config('test.role', '', false)");
});


// --- Hacia el equipo, correo y ciudad no frenan a nadie -------------------------------------------------------------------

await test("reuniones: correo y ciudad se omiten hacia el equipo y siguen obligatorios hacia la reunión", async () => {
    const conditions = jiti("../../supabase/functions/_shared/lead-field-conditions.ts");
    const conditionsDomain = jiti("../../src/domain/bre/leadFieldConditions.ts");
    const matches = migration("20261119150000_handoff_exit_field_keys.sql")
        .match(/create or replace function public\.qualification_field_condition_matches[\s\S]*?\$function\$;/)[0];
    await base.exec(matches);
    const fields = ["full_name", "email", "city"].map((fieldKey) => ({ fieldKey, label: fieldKey, enabled: true, required: true, captureTiming: "when_scheduling" }));
    const skip = async (objective, handoffAfterData, key) => {
        const request = await open(await conversation());
        await finish(request, exitOf({ outcome: handoffAfterData ? "handoff" : "qualify", collectData: handoffAfterData }));
        await base.query(`update public.qualification_requests set objective = $2, lead_fields_snapshot = $3,
            state = state || jsonb_build_object('handoffAfterData', $4::boolean) where id = $1`, [request.id, objective, JSON.stringify(fields), handoffAfterData]);
        return (await base.query("select public.skip_qualification_lead_field($1, $2, $3) as r", [request.id, `omite-${key}`, key])).rows[0].r.status;
    };
    await base.exec(migration("20261013190000_qualification_optional_lead_fields.sql"));
    await base.exec(migration("20261022140000_conditional_lead_fields.sql").match(/create or replace function public\.skip_qualification_lead_field[\s\S]*?end \$\$;/)[0]);
    assert.equal(await skip("meetings", true, "email"), "field_not_skippable", "así quedaba trabado el cliente");
    await base.exec(migration("20261220140000_handoff_contact_fields_optional.sql"));
    for (const objective of ["meetings", "appointments"]) {
        for (const toTeam of [true, false]) {
            for (const field of fields) {
                const required = conditions.leadFieldIsRequired(field, objective, toTeam);
                assert.equal(conditionsDomain.leadFieldIsRequired(field, objective, toTeam), required);
                assert.equal(await skip(objective, toTeam, field.fieldKey), required ? "field_not_skippable" : "skipped", JSON.stringify({ objective, toTeam, field: field.fieldKey }));
                assert.equal(required, !(objective === "meetings" && toTeam && field.fieldKey !== "full_name"));
            }
        }
    }
    assert.equal(conditions.leadFieldIsRequired({ fieldKey: "phone", required: false }, "meetings", true), false);
});

await base.close();
