/**
 * «Consultar citas agendadas de otro asesor» (migración 20261216125000, docs/operacion/BANDEJAS_Y_APROBACIONES.md §5),
 * contra una base real (PGlite) con las tablas de las que depende, en stub. Lo que se comprueba:
 *   1. La migración se aplica sobre la fase 4 y sobre una base sin datos.
 *   2. Hace falta escribir al menos 3 caracteres: sin texto no sirve para listar los leads ajenos.
 *   3. Busca por nombre, celular (dígitos), id de conversación (también `#12` / `id 12`) y fecha de la cita.
 *   4. Solo citas agendadas por una persona que siguen en el Historial: ni ventas, ni lo que ya volvió a la bandeja.
 *   5. Un asesor no recibe sus propias citas; un administrador recibe todas. Como mucho 20 resultados.
 *   6. Lo que escribe la persona nunca es un comodín (`%`, `_`).
 *   7. Un usuario fuera del negocio recibe «No autorizado».
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.join(here, "..", "..", "supabase", "migrations");
const read = (name) => fs.readFileSync(path.join(migrations, name), "utf8");
const SCHEMA = read("20261216100000_lead_history_and_approvals.sql");
const SEARCH = read("20261216125000_search_human_appointments.sql");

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
const ADV2 = "bbbbbbbb-0000-4000-8000-000000000003";
const STRANGER = "bbbbbbbb-0000-4000-8000-000000000009";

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
    create table public.user_profiles (id uuid primary key, display_name text, email text);
    create table public.lead_assignments (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null, conversation_id text not null,
        product_value text, assigned_user_id uuid, status text not null default 'open', unique (organization_id, conversation_id));
    create table public.qualification_requests (
        id uuid primary key default gen_random_uuid(), organization_id uuid, conversation_id text, status text,
        revision integer default 1, state jsonb, closed_at timestamptz, opened_at timestamptz default now());
    create table public.lead_request_values (request_id uuid, field_key text, field_value jsonb);
    create table cw.conversations_current_v2 (
        organization_id uuid, chatwoot_conversation_id bigint, chatwoot_contact_id bigint, labels text[] default '{}',
        nombre_completo text, celular text, correo text);
    create function public.is_organization_member(p_org uuid) returns boolean language sql as $$
        select exists (select 1 from public.organization_members m where m.organization_id = p_org and m.user_id = auth.uid()) $$;
    create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;
    create function public.lead_attend_sees_everything(p_org uuid) returns boolean language sql as $$
        select not exists (select 1 from public.organization_members m
            where m.organization_id = p_org and m.user_id = auth.uid() and m.role = 'operator') $$;
`;

const fresh = async () => {
    const db = new PGlite();
    await db.exec("set check_function_bodies = off;");
    await db.exec(STUBS);
    await db.exec(SCHEMA);
    await db.exec(SEARCH);
    await db.exec(`
        insert into auth.users values ('${OWNER}'), ('${ADV1}'), ('${ADV2}'), ('${STRANGER}');
        insert into public.organizations values ('${ORG}');
        insert into public.organization_members values
            ('${ORG}', '${OWNER}', 'active', 'company_owner'),
            ('${ORG}', '${ADV1}', 'active', 'operator'),
            ('${ORG}', '${ADV2}', 'active', 'operator');
        insert into public.user_profiles values
            ('${OWNER}', 'Dueña Prueba', 'duena@example.test'),
            ('${ADV1}', 'Asesor Uno', 'uno@example.test'),
            ('${ADV2}', 'Asesor Dos', 'dos@example.test');
    `);
    return db;
};
const as = async (db, role, uid = null) => {
    await db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid ?? ""}', false);`);
};
const lead = async (db, id, { name, phone, owner, label = "cita_agendada_humano", origin = "resolved", date = "2026-12-20" }) => {
    await db.exec(`insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, nombre_completo, celular)
        values ('${ORG}', ${id}, ${1000 + id}, '${name}', '${phone}');`);
    await db.exec(`insert into public.lead_history_entries (organization_id, conversation_id, owner_user_id, exit_label, origin, event_date, event_time)
        values ('${ORG}', '${id}', '${owner}', '${label}', '${origin}', '${date}', '10:30');`);
};
const search = async (db, query) =>
    (await db.query(`select conversation_id, lead_name, owner_name, event_date::text as event_date from public.search_human_appointments('${ORG}', $1)`, [query])).rows;
const ids = (rows) => rows.map((row) => row.conversation_id).sort();

await test("la migración se aplica sobre la fase 4 y una base sin datos no devuelve nada", async () => {
    const db = await fresh();
    await as(db, "authenticated", ADV1);
    assert.deepEqual(await search(db, "cualquiera"), []);
    await db.close();
});

await test("hace falta escribir al menos 3 caracteres: sin texto no hay lista", async () => {
    const db = await fresh();
    await lead(db, 11, { name: "Ana Pérez", phone: "+593 99 111 2233", owner: ADV2 });
    await as(db, "authenticated", ADV1);
    assert.deepEqual(await search(db, ""), []);
    assert.deepEqual(await search(db, "  "), []);
    assert.deepEqual(await search(db, "an"), []);
    assert.deepEqual(ids(await search(db, "ana")), ["11"]);
    await db.close();
});

await test("busca por nombre, celular, id y fecha, y nombra a quien lo lleva", async () => {
    const db = await fresh();
    await lead(db, 11, { name: "Ana Pérez", phone: "+593 99 111 2233", owner: ADV2, date: "2026-12-20" });
    await lead(db, 12, { name: "Luis Mora", phone: "0988776655", owner: ADV2, date: "2026-12-21" });
    await as(db, "authenticated", ADV1);
    assert.deepEqual(ids(await search(db, "pérez")), ["11"]);
    assert.deepEqual(ids(await search(db, "LUIS")), ["12"], "sin importar mayúsculas");
    assert.deepEqual(ids(await search(db, "99 111")), ["11"], "con espacios o sin ellos: se comparan los dígitos");
    assert.deepEqual(ids(await search(db, "5939911")), ["11"], "el celular se busca por sus dígitos");
    assert.deepEqual(ids(await search(db, "0988776655")), ["12"]);
    assert.deepEqual(ids(await search(db, "#12 ")), ["12"], "con el # de la tabla");
    assert.deepEqual(ids(await search(db, "id 12")), ["12"]);
    assert.deepEqual(ids(await search(db, "#123")), [], "otro id");
    assert.deepEqual(ids(await search(db, "2026-12-21")), ["12"], "por fecha de la cita");
    const row = (await search(db, "ana"))[0];
    assert.equal(row.owner_name, "Asesor Dos");
    assert.equal(row.event_date, "2026-12-20");
    await db.close();
});

await test("solo citas agendadas por una persona que siguen en el Historial", async () => {
    const db = await fresh();
    await lead(db, 21, { name: "Cita Abierta", phone: "0991110001", owner: ADV2 });
    await lead(db, 22, { name: "Cita Vendida", phone: "0991110002", owner: ADV2, label: "venta_exitosa", origin: "sale" });
    await lead(db, 23, { name: "Cita Perdida", phone: "0991110003", owner: ADV2, label: "venta_perdida", origin: "lost" });
    await lead(db, 24, { name: "Cita Interesado", phone: "0991110004", owner: ADV2, label: "interesado" });
    await lead(db, 25, { name: "Cita Que Volvió", phone: "0991110005", owner: ADV2 });
    await db.exec(`update public.lead_history_entries set returned_at = now() where conversation_id = '25'`);
    await as(db, "authenticated", ADV1);
    assert.deepEqual(ids(await search(db, "cita")), ["21"]);
    await db.close();
});

await test("un asesor no recibe sus propias citas; un administrador recibe todas", async () => {
    const db = await fresh();
    await lead(db, 31, { name: "Cliente Uno", phone: "0992220001", owner: ADV1 });
    await lead(db, 32, { name: "Cliente Dos", phone: "0992220002", owner: ADV2 });
    await as(db, "authenticated", ADV1);
    assert.deepEqual(ids(await search(db, "cliente")), ["32"], "las suyas ya están en su Historial");
    await as(db, "authenticated", ADV2);
    assert.deepEqual(ids(await search(db, "cliente")), ["31"]);
    await as(db, "authenticated", OWNER);
    assert.deepEqual(ids(await search(db, "cliente")), ["31", "32"]);
    await as(db, "service_role");
    assert.deepEqual(ids(await search(db, "cliente")), ["31", "32"]);
    await db.close();
});

await test("como mucho 20 resultados, y lo escrito nunca es un comodín", async () => {
    const db = await fresh();
    for (let i = 0; i < 25; i += 1) {
        await lead(db, 100 + i, { name: `Prospecto ${i}`, phone: `09930000${String(i).padStart(2, "0")}`, owner: ADV2 });
    }
    await lead(db, 200, { name: "Marta_Gómez", phone: "0994440001", owner: ADV2 });
    await as(db, "authenticated", ADV1);
    assert.equal((await search(db, "prospecto")).length, 20);
    assert.deepEqual(await search(db, "%%%"), [], "«%» no es un comodín");
    assert.deepEqual(await search(db, "___"), [], "«_» tampoco");
    assert.deepEqual(ids(await search(db, "marta_g")), ["200"], "pero sí vale como carácter");
    await db.close();
});

await test("quien no es del negocio recibe «No autorizado», y los permisos no abren la función a anon", async () => {
    const db = await fresh();
    await lead(db, 41, { name: "Cliente Reservado", phone: "0995550001", owner: ADV2 });
    await as(db, "authenticated", STRANGER);
    await assert.rejects(search(db, "reservado"), /No autorizado/);
    const grants = (await db.query(`select grantee from information_schema.routine_privileges
        where routine_name = 'search_human_appointments' and privilege_type = 'EXECUTE' order by grantee`)).rows.map((row) => row.grantee);
    assert.ok(grants.includes("authenticated") && grants.includes("service_role"));
    assert.ok(!grants.includes("anon"), "anon no la ejecuta");
    await db.close();
});
