/**
 * Reparto por producto, bloque 5 (migración 20261221150000): la función REAL `assign_lead_to_advisor` v4 contra una
 * base (PGlite), caso por caso contra su espejo puro (`selectAdvisor`, `planOpenLeadProduct`), y lo que ve cada
 * persona después de un cambio de producto.
 *
 * Lo que se protege:
 *   1. La escalera: con producto, quienes lo cubren; si nadie (o están ausentes), los sin productos; si no hay, todos.
 *      Sin producto, los sin productos; si todos tienen uno, todos los disponibles. El producto gana al turno.
 *   2. Un lead abierto con asesor se respeta salvo que llegue con OTRO producto: entonces pasa al asesor del producto
 *      nuevo (el reloj se reinicia) o, si el reparto elige al mismo o a nadie, solo cambia el producto.
 *   3. El asesor anterior lo ve en su Historial como «Cambió de producto» con el producto que tenía; el nuevo lo ve en
 *      «Leads por atender»; el cierre posterior no borra el rastro; si el lead vuelve al mismo asesor, la fila se oculta.
 *   4. Borrar un producto del catálogo no cambia ni el historial ni los leads abiertos.
 *   5. Un negocio que no vuelve a publicar conserva el reparto de hoy (la regla que lo decide, `resolveHandoffProduct`).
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
const { selectAdvisor, planOpenLeadProduct } = jiti("../../src/domain/assignment/leadRouting.ts");
const { WEEK_DAYS } = jiti("../../src/domain/assignment/weeklyShift.ts");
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

const TZ = "America/Bogota";
const NEVER = Object.fromEntries(WEEK_DAYS.map((day) => [day, { enabled: false, start: "09:00", end: "18:00" }]));
const VEH = "Seguro de Vehículo Todo Riesgo";
const SALUD = "Plan de Salud Prepagada";
const HOGAR = "Seguro de Hogar";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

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
    create table public.user_profiles (id uuid primary key, display_name text, email text);
    create table public.organization_notification_settings (organization_id uuid primary key);
    create table public.organization_member_products (
        organization_id uuid not null references public.organizations(id) on delete cascade,
        user_id uuid not null references auth.users(id) on delete cascade,
        product_value text not null, primary key (organization_id, user_id, product_value));
    create function public.update_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
    create table bre.projects (id uuid primary key, organization_id uuid, created_at timestamptz default now());
    create table bre.agenda_configs (project_id uuid, timezone text);
    create table bre.catalog_items (id uuid primary key default gen_random_uuid(), project_id uuid, name text);
    create table public.lead_assignments (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null, bre_project_id uuid,
        conversation_id text not null, product_value text, assigned_user_id uuid, status text not null default 'open',
        assigned_at timestamptz not null default now(), closed_at timestamptz,
        assigned_by text not null default 'auto' check (assigned_by in ('auto','admin','transfer','claim')),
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
        conversation_custom_attributes jsonb, contact_custom_attributes jsonb, custom_attributes jsonb);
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
`;

// Las tres migraciones reales, en su orden: el reparto con su turno (20261130110000), las bandejas y el Historial
// (20261216100000) y la del bloque 5.
const db = new PGlite();
await db.exec("set check_function_bodies = off;");
await db.exec(STUBS);
await db.exec(migration("20261130110000_advisor_routing.sql"));
await db.exec(migration("20261216100000_lead_history_and_approvals.sql"));
await db.exec(migration("20261221150000_product_routing_and_change.sql"));

const as = (role, uid = null) => db.exec(`select set_config('test.role', '${role}', false), set_config('test.uid', '${uid ?? ""}', false);`);

let nextBusiness = 0;
let nextConversation = 500;
let nextUser = 1000;

/**
 * Un negocio nuevo por caso: sus asesores, productos, ajustes y la carga que ya tienen (leads abiertos de otras
 * conversaciones). Devuelve ids por clave corta para leer los casos.
 */
const business = async (members) => {
    nextBusiness += 1;
    const org = uuid(100 + nextBusiness);
    const project = uuid(200 + nextBusiness);
    await db.exec(`insert into public.organizations values ('${org}');
        insert into bre.projects (id, organization_id) values ('${project}', '${org}');
        insert into bre.agenda_configs values ('${project}', '${TZ}');`);
    const ids = {};
    for (const member of members) {
        const id = uuid(nextUser += 1);
        ids[member.key] = id;
        await db.exec(`insert into auth.users values ('${id}');
            insert into public.organization_members values ('${org}', '${id}', 'active', '${member.role ?? "operator"}');
            insert into public.user_profiles values ('${id}', '${member.key}', '${member.key}@example.test');`);
        for (const product of member.products ?? []) {
            await db.query("insert into public.organization_member_products values ($1, $2, $3)", [org, id, product]);
        }
        const never = member.shift === "never";
        await db.exec(`insert into public.organization_member_lead_settings
            (organization_id, user_id, weight, available, has_schedule${never ? ", " + WEEK_DAYS.map((d) => `${d}_enabled`).join(", ") : ""})
            values ('${org}', '${id}', ${member.weight ?? 1}, ${member.available !== false}, ${never}${never ? ", " + WEEK_DAYS.map(() => "false").join(", ") : ""});`);
        for (let n = 0; n < (member.open ?? 0); n += 1) {
            nextConversation += 1;
            await db.exec(`insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by)
                values ('${org}', '${nextConversation}', '${id}', 'open', 'auto');`);
        }
    }
    const keyOf = Object.fromEntries(Object.entries(ids).map(([key, id]) => [id, key]));
    return { org, project, ids, keyOf, members };
};

const candidatesOf = (biz, extraOpen = {}) => biz.members.map((member) => ({
    userId: member.key,
    weight: member.weight ?? 1,
    available: member.available !== false,
    products: member.products ?? [],
    schedule: member.shift === "never" ? NEVER : null,
    openLeads: (member.open ?? 0) + (extraOpen[member.key] ?? 0),
}));

const assign = async (biz, product, conversation = null, project = biz.project) => {
    const conv = conversation ?? String(nextConversation += 1);
    const { rows } = await db.query("select public.assign_lead_to_advisor($1, $2, $3, $4) as id", [biz.org, conv, product, project]);
    return { conv, userKey: rows[0].id ? biz.keyOf[rows[0].id] : null };
};
const assignmentOf = async (biz, conv) => (await db.query(
    "select assigned_user_id, product_value, status, assigned_by, assigned_at, routing_pool, routing_off_shift from public.lead_assignments where organization_id = $1 and conversation_id = $2",
    [biz.org, conv])).rows[0];
const entriesOf = async (biz, conv) => (await db.query(
    "select owner_user_id, exit_label, origin, product_value, returned_at, returned_by from public.lead_history_entries where organization_id = $1 and conversation_id = $2 order by closed_at, id",
    [biz.org, conv])).rows;

// --- 1. La escalera, caso por caso contra el espejo ---------------------------------------------------------------

const TEAM = () => [
    { key: "veh", products: [VEH], open: 1 },
    { key: "sal", products: [SALUD], open: 2 },
    { key: "ga", open: 3 },
    { key: "gb", open: 4 },
];

const LADDER = [
    { name: "con producto cubierto: solo quien lo cubre", team: TEAM, product: VEH, expect: "veh", pool: "product" },
    { name: "con producto que nadie cubre: los sin productos", team: TEAM, product: HOGAR, expect: "ga", pool: "generalist" },
    { name: "sin producto: los sin productos, nunca un especialista", team: TEAM, product: null, expect: "ga", pool: "generalist" },
    {
        name: "con producto cubierto solo por un ausente: los sin productos",
        team: () => TEAM().map((m) => (m.key === "veh" ? { ...m, available: false } : m)),
        product: VEH, expect: "ga", pool: "generalist",
    },
    {
        name: "todos los que lo cubren ausentes y los sin productos también: todos los disponibles",
        team: () => TEAM().map((m) => (["veh", "ga", "gb"].includes(m.key) ? { ...m, available: false } : m)),
        product: VEH, expect: "sal", pool: "all",
    },
    {
        name: "sin producto y todos con producto: todos los disponibles",
        team: () => [{ key: "veh", products: [VEH], open: 2 }, { key: "sal", products: [SALUD], open: 0 }],
        product: null, expect: "sal", pool: "all",
    },
    {
        name: "el producto gana al turno: el especialista fuera de turno igual lo recibe",
        team: () => TEAM().map((m) => (m.key === "veh" ? { ...m, shift: "never" } : m)),
        product: VEH, expect: "veh", pool: "product",
    },
    {
        name: "dentro del grupo se prefiere a quien está en turno, aunque tenga más carga",
        team: () => [{ key: "ga", shift: "never", open: 0 }, { key: "gb", open: 7 }],
        product: null, expect: "gb", pool: "generalist",
    },
    {
        name: "peso: el doble de peso rinde la mitad de carga relativa",
        team: () => [{ key: "ga", weight: 2, open: 3 }, { key: "gb", open: 2 }],
        product: null, expect: "ga", pool: "generalist",
    },
    { name: "todos ausentes: nadie", team: () => TEAM().map((m) => ({ ...m, available: false })), product: VEH, expect: null, pool: null },
];

for (const scenario of LADDER) {
    await test(`escalera: ${scenario.name}`, async () => {
        const biz = await business(scenario.team());
        const mirror = selectAdvisor(candidatesOf(biz), scenario.product, TZ);
        assert.equal(mirror.userId, scenario.expect, "el espejo dice lo que escribió el dueño");
        assert.equal(mirror.pool, scenario.pool);

        const result = await assign(biz, scenario.product);
        assert.equal(result.userKey, scenario.expect, "la base dice lo mismo que el espejo");
        const row = await assignmentOf(biz, result.conv);
        assert.equal(row.routing_pool, scenario.pool);
        assert.equal(row.assigned_user_id ? biz.keyOf[row.assigned_user_id] : null, scenario.expect);
    });
}

// --- 2. Un lead abierto que vuelve a pasar con otro producto ----------------------------------------------------------

/** Deja el lead abierto con `holder` y con `product`, y lo deja contado como carga de `holder`. */
const openLead = async (biz, holderKey, product) => {
    nextConversation += 1;
    const conv = String(nextConversation);
    await db.query(
        `insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, product_value, status, assigned_by, assigned_at)
         values ($1, $2, $3, $4, 'open', 'auto', now() - interval '2 hours')`,
        [biz.org, conv, biz.ids[holderKey], product]);
    return conv;
};

const OPEN_CASES = [
    {
        name: "otro producto cubierto por otro asesor: el lead pasa a él",
        team: TEAM, holder: "ga", product: VEH, incoming: SALUD, expectKind: "move", expectTo: "sal",
    },
    {
        name: "sin producto en la llamada: nadie le quita el lead a quien lo trabaja",
        team: TEAM, holder: "ga", product: VEH, incoming: null, expectKind: "keep",
    },
    {
        name: "el mismo producto con otras mayúsculas: se respeta",
        team: TEAM, holder: "veh", product: VEH, incoming: VEH.toUpperCase(), expectKind: "keep",
    },
    {
        name: "el lead no tenía producto y llega con uno cubierto: pasa al especialista",
        team: TEAM, holder: "ga", product: null, incoming: VEH, expectKind: "move", expectTo: "veh",
    },
    {
        name: "el producto nuevo no lo cubre nadie: pasa al generalista con menos carga",
        team: TEAM, holder: "sal", product: SALUD, incoming: HOGAR, expectKind: "move", expectTo: "ga",
    },
    {
        name: "el reparto elige al mismo asesor: solo cambia el producto y el reloj no se mueve",
        team: () => [{ key: "ga", open: 0 }, { key: "gb", open: 5 }], holder: "ga", product: null, incoming: HOGAR,
        expectKind: "replace_product", expectTo: "ga",
    },
    {
        name: "todos ausentes: se queda con quien lo tiene y solo cambia el producto",
        team: () => TEAM().map((m) => ({ ...m, available: false })),
        holder: "ga", product: null, incoming: VEH, expectKind: "replace_product", expectTo: "ga",
    },
    {
        name: "el especialista del producto nuevo está ausente: pasa a un generalista",
        team: () => TEAM().map((m) => (m.key === "sal" ? { ...m, available: false } : m)), holder: "veh", product: VEH, incoming: SALUD,
        expectKind: "move", expectTo: "ga",
    },
];

for (const scenario of OPEN_CASES) {
    await test(`lead abierto: ${scenario.name}`, async () => {
        const biz = await business(scenario.team());
        const conv = await openLead(biz, scenario.holder, scenario.product);
        const before = await assignmentOf(biz, conv);

        const plan = planOpenLeadProduct(
            { userId: scenario.holder, product: scenario.product },
            scenario.incoming,
            candidatesOf(biz, { [scenario.holder]: 1 }),
            TZ,
        );
        assert.equal(plan.kind, scenario.expectKind, "el espejo");
        if (scenario.expectTo) assert.equal(plan.kind === "move" ? plan.toUserId : plan.userId, scenario.expectTo);

        const result = await assign(biz, scenario.incoming, conv);
        const after = await assignmentOf(biz, conv);
        const entries = await entriesOf(biz, conv);

        if (scenario.expectKind === "keep") {
            assert.equal(result.userKey, scenario.holder);
            assert.equal(after.product_value, scenario.product, "el producto no cambia");
            assert.equal(entries.length, 0);
            assert.equal(after.assigned_at.getTime(), before.assigned_at.getTime());
            return;
        }
        if (scenario.expectKind === "replace_product") {
            assert.equal(result.userKey, scenario.holder);
            assert.equal(after.product_value, scenario.incoming, "el producto se reemplaza");
            assert.equal(after.assigned_at.getTime(), before.assigned_at.getTime(), "el reloj del tiempo de respuesta no se mueve");
            assert.equal(entries.length, 0, "no se movió: no hay rastro que dejar");
            return;
        }
        assert.equal(result.userKey, scenario.expectTo, "la base elige al mismo que el espejo");
        assert.equal(after.assigned_user_id, biz.ids[scenario.expectTo]);
        assert.equal(after.product_value, scenario.incoming);
        assert.equal(after.status, "open");
        assert.equal(after.assigned_by, "auto");
        assert.ok(after.assigned_at.getTime() > before.assigned_at.getTime(), "el reloj del asesor nuevo empieza ahora");
        assert.equal(entries.length, 1, "el asesor anterior conserva una entrada");
        assert.deepEqual(
            [entries[0].owner_user_id, entries[0].exit_label, entries[0].origin, entries[0].product_value, entries[0].returned_by],
            [biz.ids[scenario.holder], "cambio_de_producto", "product_change", scenario.product, biz.ids[scenario.expectTo]],
        );
        assert.ok(entries[0].returned_at, "nace devuelta: el lead no está en el Historial");
    });
}

await test("un lead cerrado o sin asesor se reevalúa como siempre (lead duplicado o regreso), sin entrada de cambio", async () => {
    const biz = await business(TEAM());
    const conv = await openLead(biz, "ga", VEH);
    await db.query("update public.lead_assignments set status = 'closed', closed_at = now() where organization_id = $1 and conversation_id = $2", [biz.org, conv]);
    const result = await assign(biz, SALUD, conv);
    assert.equal(result.userKey, "sal", "cerrado: el reparto de siempre, con el producto nuevo");
    assert.equal((await entriesOf(biz, conv)).length, 0);
    assert.equal((await assignmentOf(biz, conv)).status, "open");

    // Sin asesor: se reevalúa y no deja rastro de cambio.
    const orphan = String(nextConversation += 1);
    await db.query("insert into public.lead_assignments (organization_id, conversation_id, status) values ($1, $2, 'open')", [biz.org, orphan]);
    assert.equal((await assign(biz, VEH, orphan)).userKey, "veh");
    assert.equal((await entriesOf(biz, orphan)).length, 0);
});

await test("la carga cuenta sin el lead que se reevalúa: el que lo tiene no se penaliza a sí mismo", async () => {
    // ga tiene 3 abiertos (uno es este lead); gb tiene 3. Con el lead descontado ga queda en 2 y gana el desempate.
    const biz = await business([{ key: "ga", open: 2 }, { key: "gb", open: 3 }]);
    const conv = await openLead(biz, "ga", null);
    const result = await assign(biz, HOGAR, conv);
    assert.equal(result.userKey, "ga");
    assert.equal((await assignmentOf(biz, conv)).product_value, HOGAR);
});

// --- 3. Lo que ve cada persona ----------------------------------------------------------------------------------------

const historyFor = async (biz, userKey) => {
    await as("authenticated", biz.ids[userKey]);
    const rows = (await db.query("select * from public.lead_history($1)", [biz.org])).rows;
    await as("service_role");
    return rows;
};
const attendFor = async (biz, userKey) => {
    await as("authenticated", biz.ids[userKey]);
    const rows = (await db.query("select conversation_id, assigned_user_id, product from public.leads_to_attend($1)", [biz.org])).rows;
    await as("service_role");
    return rows;
};
const labelled = (biz, conv) => db.query(
    `insert into cw.conversations_current_v2 (organization_id, chatwoot_conversation_id, chatwoot_contact_id, labels, nombre_completo, last_message_at)
     values ($1, $2, $3, array['gestion_humana'], 'Lead de prueba', now())`, [biz.org, conv, 9000 + Number(conv)]);

await test("el asesor anterior lo ve en su Historial como «Cambió de producto» y el nuevo lo ve en «Leads por atender»", async () => {
    const biz = await business([...TEAM(), { key: "owner", role: "company_owner" }]);
    const conv = await openLead(biz, "ga", VEH);
    await labelled(biz, conv);
    assert.deepEqual((await attendFor(biz, "ga")).map((row) => row.conversation_id), [conv], "antes lo tenía ga");

    assert.equal((await assign(biz, SALUD, conv)).userKey, "sal");

    const old = await historyFor(biz, "ga");
    assert.equal(old.length, 1);
    assert.deepEqual(
        [old[0].conversation_id, old[0].outcome, old[0].exit_label, old[0].origin, old[0].product, old[0].credited_user_id],
        [conv, "product_change", "cambio_de_producto", "product_change", VEH, biz.ids.ga],
        "con el producto que tenía, no con el nuevo",
    );
    assert.deepEqual((await attendFor(biz, "ga")).map((row) => row.conversation_id), [], "ya no es suyo");
    const mine = await attendFor(biz, "sal");
    assert.deepEqual(mine.map((row) => [row.conversation_id, row.assigned_user_id, row.product]), [[conv, biz.ids.sal, SALUD]]);
    assert.deepEqual(await historyFor(biz, "sal"), [], "el asesor nuevo no tiene Historial por esto: el lead sigue abierto");
    assert.deepEqual(await historyFor(biz, "gb"), [], "nadie más lo ve");
    assert.equal((await historyFor(biz, "owner")).length, 1, "el administrador ve el rastro");
});

await test("lo que pasa por varios productos deja un rastro por asesor anterior, y el cierre posterior no lo borra", async () => {
    const biz = await business([...TEAM(), { key: "owner", role: "company_owner" }]);
    const conv = await openLead(biz, "ga", null);
    await labelled(biz, conv);
    assert.equal((await assign(biz, VEH, conv)).userKey, "veh");
    assert.equal((await assign(biz, SALUD, conv)).userKey, "sal");

    assert.equal((await historyFor(biz, "ga")).length, 1);
    assert.equal((await historyFor(biz, "veh")).length, 1, "veh también lo tuvo");
    assert.equal((await historyFor(biz, "veh"))[0].product, VEH);
    assert.equal((await historyFor(biz, "sal")).length, 0);

    // sal lo resuelve: entra al Historial de verdad, y los rastros de ga y veh siguen.
    await db.query("select public.lead_workflow_open_history($1, $2, 'cita_agendada_humano', 'resolved', $3, $3)", [biz.org, conv, biz.ids.sal]);
    assert.equal((await historyFor(biz, "sal")).length, 1);
    assert.equal((await historyFor(biz, "sal"))[0].outcome, "appointment");
    assert.equal((await historyFor(biz, "ga"))[0].outcome, "product_change", "ga conserva su rastro");
    assert.equal((await historyFor(biz, "veh"))[0].outcome, "product_change");
    const admin = await historyFor(biz, "owner");
    assert.deepEqual(admin.map((row) => row.outcome).sort(), ["appointment", "product_change", "product_change"]);
});

await test("si el lead vuelve al mismo asesor, su fila de «Cambió de producto» se oculta", async () => {
    const biz = await business(TEAM());
    const conv = await openLead(biz, "ga", null);
    assert.equal((await assign(biz, VEH, conv)).userKey, "veh");
    assert.equal((await historyFor(biz, "ga")).length, 1);
    // Vuelve a no tener producto cubierto y le toca otra vez a ga: lo tiene de nuevo, ya no es historia.
    assert.equal((await assign(biz, HOGAR, conv)).userKey, "ga");
    assert.equal((await historyFor(biz, "ga")).length, 0);
    assert.equal((await historyFor(biz, "veh")).length, 1, "veh sí lo perdió");
});

await test("el rastro de un cambio de producto no cuenta como lead en el Historial: la bandeja lo sigue mostrando", async () => {
    const biz = await business(TEAM());
    const conv = await openLead(biz, "ga", VEH);
    await labelled(biz, conv);
    await assign(biz, SALUD, conv);
    const open = (await db.query(
        "select count(*)::int as n from public.lead_history_entries where organization_id = $1 and conversation_id = $2 and returned_at is null",
        [biz.org, conv])).rows[0].n;
    assert.equal(open, 0, "ninguna entrada abierta: los lectores de «lead en el Historial» no lo ven");
    // El índice único de «una abierta por lead» no estorba a un cambio posterior ni a un cierre.
    await assign(biz, VEH, conv);
    await db.query("select public.lead_workflow_open_history($1, $2, 'interesado', 'resolved', $3, $3)", [biz.org, conv, biz.ids.veh]);
    assert.equal((await entriesOf(biz, conv)).length, 3);
});

// --- 4. Borrar un producto del catálogo --------------------------------------------------------------------------------

await test("borrar un producto del catálogo no cambia el historial ni los leads abiertos", async () => {
    const biz = await business(TEAM());
    await db.query("insert into bre.catalog_items (project_id, name) values ($1, $2)", [biz.project, SALUD]);
    const open = await openLead(biz, "sal", SALUD);
    const moved = await openLead(biz, "ga", VEH);
    await assign(biz, SALUD, moved);
    const snapshot = async () => ({
        assignments: (await db.query("select conversation_id, assigned_user_id, product_value, status, assigned_at from public.lead_assignments where organization_id = $1 order by conversation_id", [biz.org])).rows,
        entries: (await db.query("select conversation_id, owner_user_id, exit_label, product_value from public.lead_history_entries where organization_id = $1 order by conversation_id", [biz.org])).rows,
        advisors: (await db.query("select user_id, product_value from public.organization_member_products where organization_id = $1 order by user_id", [biz.org])).rows,
    });
    const before = await snapshot();

    // El onboarding guarda el catálogo con delete-then-insert: la ficha desaparece.
    await db.query("delete from bre.catalog_items where project_id = $1", [biz.project]);

    assert.deepEqual(await snapshot(), before, "ni los leads abiertos, ni el historial, ni lo que cubre cada asesor");
    // Y una nueva llamada con ese producto, ya sin ficha, respeta al asesor que lo tiene.
    assert.equal((await assign(biz, SALUD, open)).userKey, "sal");
    assert.deepEqual((await snapshot()).assignments, before.assignments);
});

await test("ninguna tabla del reparto ni del Historial depende del catálogo: borrarlo no puede arrastrarlas", () => {
    const dir = path.join(root, "supabase", "migrations");
    const protectedTables = ["lead_assignments", "lead_history_entries", "lead_attend_outcomes", "organization_member_products"];
    for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql"))) {
        const sql = fs.readFileSync(path.join(dir, file), "utf8");
        for (const match of sql.matchAll(/references\s+bre\.catalog_items/gi)) {
            const before = sql.slice(0, match.index);
            const created = [...before.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi)].pop()?.[1] ?? "";
            const alter = [...before.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?([\w."]+)/gi)].pop()?.[1] ?? "";
            for (const table of protectedTables) {
                assert.ok(!created.includes(table) && !alter.includes(table), `${file}: ${table} no puede apuntar al catálogo`);
            }
        }
        assert.ok(
            !/create\s+(?:or\s+replace\s+)?trigger[^;]*\bon\s+bre\.catalog_items[^;]*\b(?:lead_assignments|lead_history_entries)/i.test(sql),
            `${file}: un disparador del catálogo no toca el reparto`,
        );
    }
});

// --- 5. Permisos ------------------------------------------------------------------------------------------------------

await test("solo service_role ejecuta el reparto, y el rastro lo escribe únicamente esa función", async () => {
    const acl = (await db.query(
        `select has_function_privilege('authenticated', 'public.assign_lead_to_advisor(uuid, text, text, uuid)', 'execute') as authed,
                has_function_privilege('anon', 'public.assign_lead_to_advisor(uuid, text, text, uuid)', 'execute') as anon,
                has_function_privilege('service_role', 'public.assign_lead_to_advisor(uuid, text, text, uuid)', 'execute') as service,
                has_table_privilege('authenticated', 'public.lead_history_entries', 'insert') as can_insert`)).rows[0];
    assert.deepEqual(acl, { authed: false, anon: false, service: true, can_insert: false });
});

// --- 6. La ficha del lead ----------------------------------------------------------------------------------------------

await test("lead_card dice el producto relacionado: el del reparto, o el de la salida del árbol, o ninguno", async () => {
    const sql = migration("20261221150000_product_routing_and_change.sql");
    const start = sql.indexOf("create or replace function public.lead_card(");
    const end = sql.indexOf("revoke all on function public.lead_card", start);
    assert.ok(start > 0 && end > start);
    const card = new PGlite();
    await card.exec("set check_function_bodies = off;");
    await card.exec(`
        create role anon nologin; create role authenticated nologin; create role service_role nologin;
        create schema auth;
        create function auth.role() returns text language sql as $$ select 'service_role' $$;
        create function public.is_organization_member(uuid) returns boolean language sql as $$ select true $$;
        create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;
        create function public.qualification_field_condition_matches(jsonb, jsonb) returns boolean language sql as $$ select true $$;
        create function public.qualification_missing_fields(uuid) returns text[] language sql as $$ select '{}'::text[] $$;
        create table public.qualification_requests (
            id uuid primary key default gen_random_uuid(), organization_id uuid, project_id uuid, conversation_id text,
            objective text default 'appointments', status text default 'handoff', state jsonb, tree_snapshot jsonb default '{}',
            lead_fields_snapshot jsonb default '[]', skipped_fields text[], early_skipped_fields text[],
            opened_at timestamptz default now(), closed_at timestamptz, booked_at timestamptz);
        create table public.lead_request_values (request_id uuid, field_key text, field_value jsonb, source text, received_at timestamptz);
        create table public.qualification_turns (id bigint generated always as identity, request_id uuid, action text, node_key_before text,
            node_key_after text, selected_option_keys text[], response_value text, created_at timestamptz default now());
        create table public.qualification_handoff_notifications (request_id uuid, status text, created_at timestamptz, sent_at timestamptz);
        create table public.scheduled_appointments (bre_project_id uuid, conversation_id text, appointment_date date, appointment_time time,
            status text, product text, created_at timestamptz, updated_at timestamptz);
        create table public.lead_assignments (organization_id uuid, conversation_id text, product_value text);
    `);
    await card.exec(sql.slice(start, end));
    const ORG = uuid(1);
    const read = async (conv) => (await card.query("select public.lead_card($1, $2) as card", [ORG, conv])).rows[0].card;
    const request = (conv, exit) => card.query("insert into public.qualification_requests (organization_id, conversation_id, state) values ($1, $2, $3)",
        [ORG, conv, JSON.stringify(exit ? { exit } : {})]);

    await request("1", { relatedProductName: SALUD });
    assert.equal((await read("1")).relatedProduct, SALUD, "sin asignación, el de la salida del árbol");

    await request("2", null);
    assert.equal((await read("2")).relatedProduct, null, "sin salida ni asignación: ninguno");

    await request("3", { relatedProductName: SALUD });
    await card.query("insert into public.lead_assignments values ($1, '3', $2)", [ORG, VEH]);
    assert.equal((await read("3")).relatedProduct, VEH, "con asignación, el producto con el que se repartió");

    await request("4", { relatedProductName: null });
    await card.query("insert into public.lead_assignments values ($1, '4', '  ')", [ORG]);
    assert.equal((await read("4")).relatedProduct, null, "un producto en blanco no cuenta");
    await card.close();
});

await db.close();
