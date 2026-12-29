/**
 * Cobro único de la segunda cuota del onboarding (migración 20261215121000), probado en PGlite.
 *
 * Qué protege:
 *   - emitir dos veces deja UN solo cobro vivo;
 *   - aprobar es idempotente: un solo comprobante de cobro, una sola revisión, un solo pago aprobado;
 *   - un pago ya no puede colgar de dos orígenes a la vez ni de ninguno (CHECK de tres orígenes);
 *   - un cobro vencido cuenta como una mensualidad (día 0 activa, 1 y 7 en mora, 8 suspendida), `in_review` o
 *     pausado no escala, y se reactiva solo cuando no queda ninguna deuda;
 *   - un negocio SIN cobros recibe exactamente lo mismo que con `suspend_overdue_subscriptions()` de antes;
 *   - los recordatorios salen los días 1, 3 y 5, una vez cada uno, y no salen si está en revisión, pausado, pagado o anulado.
 *
 * La base se arma con las tablas mínimas que la migración toca; las funciones heredadas (`billing_has_active_hold` y la
 * `suspend_overdue_subscriptions` anterior) se extraen del SQL real, así que la comparación es contra la verdadera.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
const DUNNING_MIGRATION = read("../../supabase/migrations/20260725160000_recurring_dunning_v2.sql");
const MIGRATION = read("../../supabase/migrations/20261215121000_onboarding_second_installment_charge.sql");
const APPROVE_GUARD_MIGRATION = read("../../supabase/migrations/20261228140000_cobro_unico_aprobar_solo_servicio.sql");
const REOPEN_CARD_MIGRATION = read("../../supabase/migrations/20261228141000_reabrir_pago_con_tarjeta_apartado.sql");

/** Extrae una función completa (de `create or replace function <name>(` hasta su `$$;`). */
const extractFunction = (sql, signaturePrefix) => {
    const start = sql.indexOf(signaturePrefix);
    assert.ok(start >= 0, `no encontré ${signaturePrefix}`);
    const end = sql.indexOf("\n$$;", start);
    assert.ok(end > start, `no encontré el final de ${signaturePrefix}`);
    return sql.slice(start, end + 4);
};

const SCAFFOLD = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.role() returns text language sql as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'service_role') $$;
create type public.app_role as enum ('company_owner','company_admin','project_admin','marketing','operator','viewer');
create function public.update_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;
create function public.has_organization_role(o uuid, r public.app_role[]) returns boolean language sql as $$ select false $$;
create function public.check_is_platform_admin() returns boolean language sql as $$ select false $$;

create table public.organizations (id uuid primary key default gen_random_uuid(), name text);
create table public.user_profiles (id uuid primary key, email text);
create table public.organization_members (
  organization_id uuid, user_id uuid, role public.app_role, status text default 'active', created_at timestamptz default now());
create table public.organization_billing_profiles (
  organization_id uuid primary key, billing_email text, tax_id text, tax_id_country text, razon_social text, direccion text);
create table public.billing_settings (key text primary key, value jsonb not null, is_public boolean default false, updated_at timestamptz default now());
create table public.checkout_intents (id uuid primary key default gen_random_uuid());
create table public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid unique references public.organizations(id) on delete cascade,
  status text not null default 'active', metadata jsonb not null default '{}'::jsonb,
  next_renewal_at timestamptz, updated_at timestamptz default now());
create table public.organization_billing_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  period_start timestamptz, period_end timestamptz not null, plan_code text default 'starter',
  total_amount_usd numeric(10,2) default 0, payment_status text not null default 'pending',
  dunning_policy_version integer not null default 2);
create table public.billing_dunning_holds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid, billing_period_id uuid not null references public.organization_billing_periods(id) on delete cascade,
  hold_type text not null, status text not null default 'active', reason text default 'x',
  starts_at timestamptz default now(), expires_at timestamptz, released_at timestamptz, release_reason text, created_by uuid, released_by uuid,
  metadata jsonb default '{}'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.billing_collection_cases (
  id uuid primary key default gen_random_uuid(), organization_id uuid, billing_period_id uuid, stage text,
  status text default 'open', resolution text, resolved_at timestamptz);
create table public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  checkout_intent_id uuid references public.checkout_intents(id) on delete cascade,
  billing_period_id uuid references public.organization_billing_periods(id) on delete cascade,
  organization_id uuid, provider text not null default 'manual_bank',
  status text not null default 'created', provider_reference text not null unique default gen_random_uuid()::text,
  external_transaction_id text, currency text default 'USD',
  amount_subtotal_usd numeric(10,2) not null default 0, tax_usd numeric(10,2) not null default 0,
  total_amount_usd numeric(10,2) not null default 0, approved_at timestamptz, rejected_at timestamptz, due_at timestamptz,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.payment_proofs (id uuid primary key default gen_random_uuid(), payment_intent_id uuid references public.payment_intents(id) on delete cascade, status text default 'uploaded');
create table public.payment_reviews (
  id uuid primary key default gen_random_uuid(), payment_intent_id uuid references public.payment_intents(id) on delete cascade,
  checkout_intent_id uuid, reviewed_by uuid, review_status text, internal_comment text, visible_comment text, metadata jsonb);
create table public.tax_documents (
  id uuid primary key default gen_random_uuid(), organization_id uuid, checkout_intent_id uuid,
  payment_intent_id uuid references public.payment_intents(id) on delete set null,
  billing_period_id uuid, status text, customer_tax_id text, customer_tax_id_country text, customer_name text,
  customer_email text, customer_address text, concept text, subtotal_usd numeric(10,2), tax_usd numeric(10,2),
  total_usd numeric(10,2), seller_snapshot jsonb not null default '{}'::jsonb, metadata jsonb default '{}'::jsonb);
create unique index tax_documents_payment_intent_uidx on public.tax_documents(payment_intent_id) where payment_intent_id is not null;
create table public.billing_notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  billing_period_id uuid references public.organization_billing_periods(id) on delete cascade,
  cycle_due_at timestamptz not null, event_code text not null, template_code text not null,
  recipient_email text not null, fallback_email text, recipient_source text not null default 'billing_profile',
  status text not null default 'queued', scheduled_for timestamptz not null default now(), next_attempt_at timestamptz,
  locked_at timestamptz, idempotency_key text not null unique, payload jsonb not null default '{}'::jsonb,
  last_error text, created_at timestamptz default now(), updated_at timestamptz default now());
create unique index billing_notification_event_recipient_uidx
  on public.billing_notification_deliveries(organization_id, cycle_due_at, event_code, lower(recipient_email));
`;

const FEATURES = {
    suspension_v2_enabled: true,
    notifications_enabled: true,
    dry_run: false,
    transactional_notifications_enabled: true,
};
const DUNNING_CFG = { past_due_after_days: 1, suspend_after_days: 8, timezone: "America/Guayaquil", legacy_policy: { past_due_after_days: 5, suspend_after_days: 15 } };

const buildDatabase = async ({ withReopenCard = true } = {}) => {
    const db = new PGlite();
    await db.exec(SCAFFOLD);
    await db.exec(extractFunction(DUNNING_MIGRATION, "create or replace function public.billing_has_active_hold("));
    const original = extractFunction(DUNNING_MIGRATION, "create or replace function public.suspend_overdue_subscriptions()");
    await db.exec(original.replace("public.suspend_overdue_subscriptions()", "public.suspend_overdue_subscriptions_orig()"));
    await db.query("insert into public.billing_settings (key, value) values ('billing_collection_features', $1), ('recurring_dunning', $2)", [
        JSON.stringify(FEATURES),
        JSON.stringify(DUNNING_CFG),
    ]);
    await db.exec(MIGRATION);
    await db.exec(APPROVE_GUARD_MIGRATION);
    if (withReopenCard) await db.exec(REOPEN_CARD_MIGRATION);
    return db;
};

const makeOrg = async (db, { status = "active", email = "negocio@example.test" } = {}) => {
    const { rows } = await db.query("insert into public.organizations (name) values ('Negocio de prueba') returning id");
    const orgId = rows[0].id;
    await db.query("insert into public.organization_subscriptions (organization_id, status) values ($1, $2)", [orgId, status]);
    await db.query("insert into public.organization_billing_profiles (organization_id, billing_email, razon_social, tax_id, tax_id_country) values ($1, $2, 'Razon Inventada SA', '0999999999001', 'EC')", [orgId, email]);
    return orgId;
};

const issue = async (db, orgId, { subtotal = 150, tax = 22.5, number = 2 } = {}) => {
    const { rows } = await db.query("select public.issue_one_time_charge($1, $2, $3, $4) as r", [orgId, number, subtotal, tax]);
    return rows[0].r;
};

const setDueDaysAgo = (db, chargeId, days) =>
    db.query("update public.organization_one_time_charges set due_at = now() - make_interval(days => $2) where id = $1", [chargeId, days]);

const subscriptionStatus = async (db, orgId) =>
    (await db.query("select status from public.organization_subscriptions where organization_id = $1", [orgId])).rows[0].status;

const addIntent = async (db, chargeId, orgId, { status = "pending_review", provider = "manual_bank", metadata = {} } = {}) =>
    (await db.query(
        `insert into public.payment_intents (one_time_charge_id, organization_id, provider, status, amount_subtotal_usd, tax_usd, total_amount_usd, metadata)
         values ($1, $2, $3, $4, 150, 22.5, 172.5, $5) returning id`,
        [chargeId, orgId, provider, status, JSON.stringify(metadata)],
    )).rows[0].id;

test("emitir dos veces deja un solo cobro vivo, con IVA y vencimiento a 7 días", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const first = await issue(db, orgId);
    const second = await issue(db, orgId);
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(second.charge.id, first.charge.id);
    const { rows } = await db.query("select count(*)::int as n, max(total_usd) as total, bool_and(due_at > now() + interval '6 days 23 hours') as due_ok from public.organization_one_time_charges");
    assert.equal(rows[0].n, 1);
    assert.equal(Number(rows[0].total), 172.5);
    assert.equal(rows[0].due_ok, true);
    await assert.rejects(() => db.query("select public.issue_one_time_charge($1, 2, 150, -1)", [orgId]));
});

test("emitir dos veces a la vez tampoco duplica", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    await Promise.all([issue(db, orgId), issue(db, orgId), issue(db, orgId)]);
    const { rows } = await db.query("select count(*)::int as n from public.organization_one_time_charges");
    assert.equal(rows[0].n, 1);
});

test("el pago cuelga de exactamente un origen (CHECK de tres orígenes)", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const { rows: checkout } = await db.query("insert into public.checkout_intents default values returning id");
    const { rows: period } = await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now()) returning id", [orgId]);

    await assert.rejects(() => db.query("insert into public.payment_intents (organization_id) values ($1)", [orgId]), /single_origin/);
    await assert.rejects(
        () => db.query("insert into public.payment_intents (organization_id, one_time_charge_id, billing_period_id) values ($1, $2, $3)", [orgId, charge.id, period[0].id]),
        /single_origin/,
    );
    await assert.rejects(
        () => db.query("insert into public.payment_intents (organization_id, one_time_charge_id, checkout_intent_id) values ($1, $2, $3)", [orgId, charge.id, checkout[0].id]),
        /single_origin/,
    );
    await db.query("insert into public.payment_intents (organization_id, one_time_charge_id) values ($1, $2)", [orgId, charge.id]);
    await db.query("insert into public.payment_intents (organization_id, checkout_intent_id) values ($1, $2)", [orgId, checkout[0].id]);
    await db.query("insert into public.payment_intents (organization_id, billing_period_id) values ($1, $2)", [orgId, period[0].id]);
});

test("un solo intento abierto por cobro; uno terminal no estorba", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    await addIntent(db, charge.id, orgId, { status: "awaiting_payment" });
    await assert.rejects(() => addIntent(db, charge.id, orgId, { status: "pending_review" }), /open_one_time_charge/);
    await db.query("update public.payment_intents set status = 'canceled' where one_time_charge_id = $1", [charge.id]);
    await addIntent(db, charge.id, orgId, { status: "awaiting_payment" });
});

test("aprobar es idempotente: un comprobante de cobro, una revisión, un cobro pagado", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const intentId = await addIntent(db, charge.id, orgId);
    await db.query("insert into public.payment_proofs (payment_intent_id, status) values ($1, 'under_review')", [intentId]);

    const first = (await db.query("select public.approve_one_time_charge_payment($1, null, 'ok') as r", [intentId])).rows[0].r;
    const second = (await db.query("select public.approve_one_time_charge_payment($1, null, 'ok') as r", [intentId])).rows[0].r;
    assert.equal(first.alreadyApproved, false);
    assert.equal(second.alreadyApproved, true);

    const state = (await db.query(
        `select (select status from public.organization_one_time_charges where id = $1) as charge,
                (select paid_at is not null from public.organization_one_time_charges where id = $1) as paid_at,
                (select status from public.payment_intents where id = $2) as intent,
                (select status from public.payment_proofs where payment_intent_id = $2) as proof,
                (select count(*)::int from public.payment_reviews where payment_intent_id = $2) as reviews,
                (select count(*)::int from public.tax_documents where one_time_charge_id = $1) as docs`,
        [charge.id, intentId],
    )).rows[0];
    assert.deepEqual(state, { charge: "paid", paid_at: true, intent: "approved", proof: "approved", reviews: 1, docs: 1 });

    const doc = (await db.query("select concept, subtotal_usd::float as s, tax_usd::float as t, total_usd::float as total, customer_name, status from public.tax_documents")).rows[0];
    assert.equal(doc.concept, "Onboarding SimpliaLeads - Segunda cuota (entrega de MVP)");
    assert.deepEqual([doc.s, doc.t, doc.total, doc.customer_name, doc.status], [150, 22.5, 172.5, "Razon Inventada SA", "pending_issue"]);
});

test("aprobar suprime los avisos en cola y rechaza un intento que no es de un cobro o que no está listo", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    await db.query(
        `insert into public.billing_notification_deliveries (organization_id, one_time_charge_id, cycle_due_at, event_code, template_code, recipient_email, idempotency_key)
         values ($1, $2, now(), 'onetime_overdue_d1', 'COB-15', 'a@example.test', 'k1')`,
        [orgId, charge.id],
    );
    const notReady = await addIntent(db, charge.id, orgId, { status: "awaiting_payment" });
    await assert.rejects(() => db.query("select public.approve_one_time_charge_payment($1)", [notReady]), /no está listo/);
    await db.query("update public.payment_intents set status = 'pending_review' where id = $1", [notReady]);
    await db.query("select public.approve_one_time_charge_payment($1)", [notReady]);
    assert.equal((await db.query("select status from public.billing_notification_deliveries")).rows[0].status, "suppressed");

    const { rows: period } = await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now()) returning id", [orgId]);
    const { rows: periodIntent } = await db.query("insert into public.payment_intents (organization_id, billing_period_id, status) values ($1, $2, 'pending_review') returning id", [orgId, period[0].id]);
    await assert.rejects(() => db.query("select public.approve_one_time_charge_payment($1)", [periodIntent[0].id]), /no pertenece a un cobro/);
});

test("una tarjeta confirmada por el servidor se aprueba sin revisión manual; sin esa marca no", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const unverified = await addIntent(db, charge.id, orgId, { status: "awaiting_payment", provider: "payphone", metadata: { verified_by: "browser" } });
    await assert.rejects(() => db.query("select public.approve_one_time_charge_payment($1)", [unverified]), /no está listo/);
    await db.query("update public.payment_intents set metadata = $2::jsonb where id = $1", [unverified, JSON.stringify({ verified_by: "server" })]);
    const result = (await db.query("select public.approve_one_time_charge_payment($1, null, null, 'payphone_member_card') as r", [unverified])).rows[0].r;
    assert.equal(result.alreadyApproved, false);
    assert.equal((await db.query("select status from public.organization_one_time_charges")).rows[0].status, "paid");
});

test("si otro pago ya saldó el cobro, aprobar la tarjeta responde «ya aprobado» sin aprobarla (Codex, PR #167)", async () => {
    // payments-onboarding-api (wasSettledByAnotherPayment) se apoya en esto: ningún camino aprueba un intento cuyo
    // cobro ya está pagado, así que un intento que sigue sin aprobar tras «ya aprobado» es un posible pago doble.
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    // La ventana de tarjeta quedó cerrada por la transferencia, y PayPhone sí la cobró: el servidor la marca verificada.
    const card = await addIntent(db, charge.id, orgId, { status: "canceled", provider: "payphone", metadata: { verified_by: "server" } });
    const transfer = await addIntent(db, charge.id, orgId);
    await db.query("select public.approve_one_time_charge_payment($1)", [transfer]);

    const result = (await db.query("select public.approve_one_time_charge_payment($1, null, null, 'payphone_member_card') as r", [card])).rows[0].r;
    assert.equal(result.alreadyApproved, true);
    assert.equal(await intentStatus(db, card), "canceled", "la tarjeta no queda aprobada: el cobro ya lo saldó la transferencia");
    assert.equal(await intentStatus(db, transfer), "approved");
    assert.equal((await db.query("select count(*)::int as n from public.payment_reviews where payment_intent_id = $1", [card])).rows[0].n, 0);
});

test("aprobar el pago de un cobro solo lo hace el servidor, aunque alguien vuelva a conceder EXECUTE", async () => {
    // Codex, PR #167: la función no comprobaba auth.role() en el cuerpo, a diferencia de sus vecinas.
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const intentId = await addIntent(db, charge.id, orgId);
    for (const role of ["authenticated", "anon"]) {
        await db.query("select set_config('test.role', $1, false)", [role]);
        await assert.rejects(
            () => db.query("select public.approve_one_time_charge_payment($1)", [intentId]),
            (error) => error.code === "42501",
            `${role} no aprueba`,
        );
    }
    await db.query("select set_config('test.role', '', false)");
    assert.equal((await db.query("select status from public.organization_one_time_charges")).rows[0].status, "pending");
    const result = (await db.query("select public.approve_one_time_charge_payment($1) as r", [intentId])).rows[0].r;
    assert.equal(result.alreadyApproved, false, "el servidor sí aprueba");
    assert.equal((await db.query("select status from public.organization_one_time_charges")).rows[0].status, "paid");
    assert.match(APPROVE_GUARD_MIGRATION, /revoke execute on function public\.approve_one_time_charge_payment\(uuid, uuid, text, text\)\s+from public, anon, authenticated;/);
    assert.doesNotMatch(APPROVE_GUARD_MIGRATION, /grant execute[^;]*to (anon|authenticated)/i);
});

test("la factura de la cuota congela el emisor con las claves que lee la app", async () => {
    // Codex, PR #167: quedaba `{}` y la factura mostraba los datos fiscales de Simplia del día en que se abría.
    const db = await buildDatabase();
    await db.query(
        "insert into public.billing_settings (key, value) values ('invoice_seller', $1)",
        [JSON.stringify({ legal_name: "Emisor Inventado S.A.S.", tax_id: "0999999999001", tax_id_country: "EC", address: "Calle Falsa 123", email: "" })],
    );
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const intentId = await addIntent(db, charge.id, orgId);
    await db.query("select public.approve_one_time_charge_payment($1)", [intentId]);
    const snapshot = (await db.query("select seller_snapshot from public.tax_documents where one_time_charge_id = $1", [charge.id])).rows[0].seller_snapshot;
    assert.deepEqual(snapshot, {
        legalName: "Emisor Inventado S.A.S.",
        taxId: "0999999999001",
        taxIdCountry: "EC",
        address: "Calle Falsa 123",
        email: null,
        phone: null,
    });
    // Cambiar después los datos de Simplia no toca la factura ya creada.
    await db.query("update public.billing_settings set value = '{\"legal_name\":\"Otro Emisor\"}'::jsonb where key = 'invoice_seller'");
    const again = (await db.query("select seller_snapshot from public.tax_documents where one_time_charge_id = $1", [charge.id])).rows[0].seller_snapshot;
    assert.equal(again.legalName, "Emisor Inventado S.A.S.");
});

test("anular: solo si no está pagado, cancela los intentos abiertos y no tira una tarjeta en verificación", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const intentId = await addIntent(db, charge.id, orgId, { status: "awaiting_payment" });
    const voided = (await db.query("select public.void_one_time_charge($1, 'Emitido por error', null) as r", [charge.id])).rows[0].r;
    assert.equal(voided.alreadyVoided, false);
    assert.equal(voided.canceledIntents, 1);
    assert.equal((await db.query("select status from public.payment_intents where id = $1", [intentId])).rows[0].status, "canceled");
    const again = (await db.query("select public.void_one_time_charge($1, 'Emitido por error', null) as r", [charge.id])).rows[0].r;
    assert.equal(again.alreadyVoided, true);
    // Anulado ya no ocupa el lugar: se puede emitir de nuevo.
    const reissued = await issue(db, orgId);
    assert.equal(reissued.created, true);

    const card = await addIntent(db, reissued.charge.id, orgId, { status: "pending_review", provider: "payphone", metadata: { verified_by: "browser" } });
    await assert.rejects(() => db.query("select public.void_one_time_charge($1, 'Intento de anular', null)", [reissued.charge.id]), /tarjeta en verificación/);
    assert.equal((await db.query("select status from public.payment_intents where id = $1", [card])).rows[0].status, "pending_review");

    await db.query("update public.payment_intents set provider = 'manual_bank' where id = $1", [card]);
    await db.query("select public.approve_one_time_charge_payment($1)", [card]);
    await assert.rejects(() => db.query("select public.void_one_time_charge($1, 'Ya está pagado', null)", [reissued.charge.id]), /ya está pagado/);
    await assert.rejects(() => db.query("select public.void_one_time_charge($1, 'x', null)", [reissued.charge.id]), /motivo/);
});

test("reabrir una revisión rechazada de un cobro lo devuelve a «en revisión»", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const intentId = await addIntent(db, charge.id, orgId, { status: "rejected" });
    await db.query("insert into public.payment_proofs (payment_intent_id, status) values ($1, 'rejected')", [intentId]);
    await db.query("update public.organization_one_time_charges set dunning_paused_until = now() + interval '1 day' where id = $1", [charge.id]);
    const result = (await db.query("select public.admin_reopen_payment_review_state($1, null, 'El cliente aclaró') as r", [intentId])).rows[0].r;
    assert.equal(result.status, "pending_review");
    assert.equal(result.oneTimeChargeId, charge.id);
    const row = (await db.query("select status, dunning_paused_until from public.organization_one_time_charges")).rows[0];
    assert.equal(row.status, "in_review");
    assert.equal(row.dunning_paused_until, null);
});

// Una tarjeta que PayPhone cobró y quedó apartada porque el cobro ya tenía un comprobante en revisión
// (recordCardPaymentForReview): Simplia la reabre después de decidir ese comprobante.
const setAsideCard = async (db, { chargeId = null, periodId = null, orgId, transactionId = "tx-tarjeta-1" }) =>
    (await db.query(
        `insert into public.payment_intents (one_time_charge_id, billing_period_id, organization_id, provider, status, external_transaction_id, metadata)
         values ($1, $2, $3, 'payphone', 'canceled', $4, '{"unverified_card_payment": true}'::jsonb) returning id`,
        [chargeId, periodId, orgId, transactionId],
    )).rows[0].id;
const reopen = (db, intentId) =>
    db.query("select public.admin_reopen_payment_review_state($1, null, 'El comprobante no llegó, la tarjeta sí') as r", [intentId]);
const intentStatus = async (db, intentId) =>
    (await db.query("select status from public.payment_intents where id = $1", [intentId])).rows[0].status;

test("una tarjeta cobrada que quedó apartada se reabre cuando el comprobante se rechaza, no antes", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const transfer = await addIntent(db, charge.id, orgId, { status: "pending_review" });
    await db.query("insert into public.payment_proofs (payment_intent_id, status) values ($1, 'under_review')", [transfer]);
    const card = await setAsideCard(db, { chargeId: charge.id, orgId });

    // Con el comprobante todavía en revisión, el error dice qué hacer (no un 23505 crudo).
    await assert.rejects(() => reopen(db, card), /otro pago en revisión para este cobro/);
    assert.equal(await intentStatus(db, card), "canceled");
    assert.equal(await intentStatus(db, transfer), "pending_review");

    // Simplia rechaza el comprobante: la tarjeta pasa a revisión y el rechazado le cede el lugar.
    await db.query("update public.payment_intents set status = 'rejected' where id = $1", [transfer]);
    const result = (await reopen(db, card)).rows[0].r;
    assert.equal(result.status, "pending_review");
    assert.equal(result.previousStatus, "canceled");
    assert.equal(await intentStatus(db, card), "pending_review");
    assert.equal(await intentStatus(db, transfer), "canceled");
    assert.equal((await db.query("select status from public.organization_one_time_charges where id = $1", [charge.id])).rows[0].status, "in_review");
});

test("solo una tarjeta con número de transacción se reabre desde «Cancelado»", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const canceledTransfer = await addIntent(db, charge.id, orgId, { status: "canceled" });
    await db.query("insert into public.payment_proofs (payment_intent_id, status) values ($1, 'uploaded')", [canceledTransfer]);
    await assert.rejects(() => reopen(db, canceledTransfer), /not reopenable/);
    const cardWithoutTransaction = await setAsideCard(db, { chargeId: charge.id, orgId, transactionId: null });
    await assert.rejects(() => reopen(db, cardWithoutTransaction), /not reopenable/);
    const blankTransaction = await setAsideCard(db, { chargeId: charge.id, orgId, transactionId: "   " });
    await assert.rejects(() => reopen(db, blankTransaction), /not reopenable/);
});

test("una tarjeta apartada de una mensualidad ya pagada no se reabre: se devuelve", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const { rows } = await db.query(
        "insert into public.organization_billing_periods (organization_id, period_start, period_end, total_amount_usd, payment_status) values ($1, now() - interval '31 days', now() - interval '1 day', 126.65, 'paid') returning id",
        [orgId],
    );
    const card = await setAsideCard(db, { periodId: rows[0].id, orgId });
    await assert.rejects(() => reopen(db, card), /already paid/);
    assert.equal(await intentStatus(db, card), "canceled");

    await db.query("update public.organization_billing_periods set payment_status = 'pending' where id = $1", [rows[0].id]);
    assert.equal((await reopen(db, card)).rows[0].r.status, "pending_review");
    const hold = (await db.query("select hold_type, reason from public.billing_dunning_holds where billing_period_id = $1 and status = 'active'", [rows[0].id])).rows[0];
    assert.equal(hold.hold_type, "proof_pending", "la cobranza queda en pausa mientras Simplia la revisa");
    assert.match(hold.reason, /tarjeta/);
});

test("una tarjeta sin respuesta de PayPhone se reabre desde abierta o vencida, pero nunca sin número de transacción", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    // `undetermined`: el intento quedó como estaba, con la transacción guardada (Codex, PR #167).
    const open = await addIntent(db, charge.id, orgId, { status: "awaiting_payment", provider: "payphone", metadata: { undetermined_return: true } });
    await db.query("update public.payment_intents set external_transaction_id = 'tx-sin-respuesta' where id = $1", [open]);
    assert.equal((await reopen(db, open)).rows[0].r.previousStatus, "awaiting_payment");
    assert.equal(await intentStatus(db, open), "pending_review");

    const other = (await issue(db, await makeOrg(db))).charge;
    const expired = await setAsideCard(db, { chargeId: other.id, orgId, transactionId: "tx-vencida" });
    await db.query("update public.payment_intents set status = 'expired' where id = $1", [expired]);
    assert.equal((await reopen(db, expired)).rows[0].r.status, "pending_review");

    const third = (await issue(db, await makeOrg(db))).charge;
    const transferOpen = await addIntent(db, third.id, orgId, { status: "awaiting_payment" });
    await assert.rejects(() => reopen(db, transferOpen), /not reopenable/, "una transferencia abierta no se reabre");
    await db.query("update public.payment_intents set status = 'canceled' where id = $1", [transferOpen]);
    const cardWithoutTransaction = await addIntent(db, third.id, orgId, { status: "awaiting_payment", provider: "payphone" });
    await assert.rejects(() => reopen(db, cardWithoutTransaction), /not reopenable/, "una ventana de tarjeta sin transacción no se reabre");
});

test("sin la migración nueva, una tarjeta apartada no se podía reabrir", async () => {
    const db = await buildDatabase({ withReopenCard: false });
    const orgId = await makeOrg(db);
    const charge = (await issue(db, orgId)).charge;
    const card = await setAsideCard(db, { chargeId: charge.id, orgId });
    await assert.rejects(() => reopen(db, card), /not reopenable/);
});

test("mora: día 0 activa, días 1 y 7 en mora, día 8 suspendida", async () => {
    const expectations = [[0, "active"], [1, "past_due"], [7, "past_due"], [8, "suspended"], [20, "suspended"]];
    const db = await buildDatabase();
    const orgs = [];
    for (const [days] of expectations) {
        const orgId = await makeOrg(db);
        const charge = (await issue(db, orgId)).charge;
        await setDueDaysAgo(db, charge.id, days);
        orgs.push(orgId);
    }
    await db.query("select public.suspend_overdue_subscriptions()");
    for (const [index, [days, expected]] of expectations.entries()) {
        assert.equal(await subscriptionStatus(db, orgs[index]), expected, `cobro vencido hace ${days} días`);
    }
});

test("un cobro en revisión o con pausa vigente no escala; con la pausa vencida sí", async () => {
    const db = await buildDatabase();
    const inReview = await makeOrg(db);
    const paused = await makeOrg(db);
    const expired = await makeOrg(db);
    for (const [orgId, patch] of [
        [inReview, "status = 'in_review'"],
        [paused, "dunning_paused_until = now() + interval '1 day'"],
        [expired, "dunning_paused_until = now() - interval '1 hour'"],
    ]) {
        const charge = (await issue(db, orgId)).charge;
        await db.query(`update public.organization_one_time_charges set ${patch}, due_at = now() - interval '9 days' where id = $1`, [charge.id]);
    }
    await db.query("select public.suspend_overdue_subscriptions()");
    assert.equal(await subscriptionStatus(db, inReview), "active");
    assert.equal(await subscriptionStatus(db, paused), "active");
    assert.equal(await subscriptionStatus(db, expired), "suspended");
});

test("varias deudas: manda la más vencida que no esté pausada", async () => {
    const db = await buildDatabase();
    const periodLight = await makeOrg(db);
    const chargeHeavy = (await issue(db, periodLight)).charge;
    await setDueDaysAgo(db, chargeHeavy.id, 9);
    await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now() - interval '1 day')", [periodLight]);

    const periodHeavy = await makeOrg(db);
    const chargePaused = (await issue(db, periodHeavy)).charge;
    await db.query("update public.organization_one_time_charges set due_at = now() - interval '9 days', dunning_paused_until = now() + interval '1 day' where id = $1", [chargePaused.id]);
    await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now() - interval '9 days')", [periodHeavy]);

    const periodHeld = await makeOrg(db);
    const chargeOnTop = (await issue(db, periodHeld)).charge;
    await setDueDaysAgo(db, chargeOnTop.id, 9);
    const { rows: held } = await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now() - interval '20 days') returning id", [periodHeld]);
    await db.query("insert into public.billing_dunning_holds (organization_id, billing_period_id, hold_type) values ($1, $2, 'proof_pending')", [periodHeld, held[0].id]);

    await db.query("select public.suspend_overdue_subscriptions()");
    assert.equal(await subscriptionStatus(db, periodLight), "suspended", "el cobro de 9 días pesa más que el período de 1");
    assert.equal(await subscriptionStatus(db, periodHeavy), "suspended", "el período de 9 días suspende aunque el cobro esté pausado");
    assert.equal(await subscriptionStatus(db, periodHeld), "suspended", "el hold del período no congela al cobro vencido");
});

test("se reactiva solo cuando no queda ninguna deuda", async () => {
    const db = await buildDatabase();
    const suspendedMeta = JSON.stringify({ billing_dunning: true });
    const makeSuspended = async () => {
        const orgId = await makeOrg(db, { status: "suspended" });
        await db.query("update public.organization_subscriptions set metadata = $2::jsonb where organization_id = $1", [orgId, suspendedMeta]);
        return orgId;
    };

    const paidOnly = await makeSuspended();
    const paidCharge = (await issue(db, paidOnly)).charge;
    await db.query("update public.organization_one_time_charges set status = 'paid', paid_at = now() where id = $1", [paidCharge.id]);

    const reviewing = await makeSuspended();
    const reviewCharge = (await issue(db, reviewing)).charge;
    await db.query("update public.organization_one_time_charges set status = 'in_review', due_at = now() - interval '3 days' where id = $1", [reviewCharge.id]);

    const stillOwes = await makeSuspended();
    const settled = (await issue(db, stillOwes)).charge;
    await db.query("update public.organization_one_time_charges set status = 'paid', paid_at = now() where id = $1", [settled.id]);
    await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now() - interval '9 days')", [stillOwes]);

    const voided = await makeSuspended();
    const voidCharge = (await issue(db, voided)).charge;
    await db.query("select public.void_one_time_charge($1, 'Anulado de prueba', null)", [voidCharge.id]);

    await db.query("select public.suspend_overdue_subscriptions()");
    assert.equal(await subscriptionStatus(db, paidOnly), "active");
    assert.equal(await subscriptionStatus(db, reviewing), "suspended", "en revisión y vencida sigue siendo deuda");
    assert.equal(await subscriptionStatus(db, stillOwes), "suspended", "el período impago mantiene la suspensión");
    assert.equal(await subscriptionStatus(db, voided), "active");
});

test("pagar la mensualidad reactiva si la segunda cuota todavía no vence; si ya venció sigue bloqueado; al anularla se reactiva", async () => {
    const db = await buildDatabase();
    const suspendedWithPeriod = async () => {
        const orgId = await makeOrg(db, { status: "suspended" });
        await db.query("update public.organization_subscriptions set metadata = $2::jsonb where organization_id = $1", [orgId, JSON.stringify({ billing_dunning: true })]);
        const { rows } = await db.query("insert into public.organization_billing_periods (organization_id, period_end) values ($1, now() - interval '9 days') returning id", [orgId]);
        return { orgId, periodId: rows[0].id };
    };
    const payPeriod = (periodId) => db.query("update public.organization_billing_periods set payment_status = 'paid' where id = $1", [periodId]);

    const notDue = await suspendedWithPeriod();
    const notDueCharge = (await issue(db, notDue.orgId)).charge;
    await db.query("update public.organization_one_time_charges set due_at = now() + interval '5 days' where id = $1", [notDueCharge.id]);

    const overdue = await suspendedWithPeriod();
    const overdueCharge = (await issue(db, overdue.orgId)).charge;
    await setDueDaysAgo(db, overdueCharge.id, 3);

    const reviewing = await suspendedWithPeriod();
    const reviewingCharge = (await issue(db, reviewing.orgId)).charge;
    await db.query("update public.organization_one_time_charges set status = 'in_review', due_at = now() - interval '3 days' where id = $1", [reviewingCharge.id]);

    for (const item of [notDue, overdue, reviewing]) await payPeriod(item.periodId);
    await db.query("select public.suspend_overdue_subscriptions()");
    assert.equal(await subscriptionStatus(db, notDue.orgId), "active", "cuota sin vencer: no mantiene la suspensión");
    assert.equal(await subscriptionStatus(db, overdue.orgId), "suspended", "cuota vencida: sigue bloqueado");
    assert.equal(await subscriptionStatus(db, reviewing.orgId), "suspended", "cuota vencida en revisión: sigue bloqueado");

    await db.query("select public.void_one_time_charge($1, 'Cuota anulada por Simplia', null)", [overdueCharge.id]);
    await db.query("select public.suspend_overdue_subscriptions()");
    assert.equal(await subscriptionStatus(db, overdue.orgId), "active", "al anular la cuota vencida se reactiva");
    assert.equal(await subscriptionStatus(db, reviewing.orgId), "suspended");
});

test("un negocio sin cobros recibe lo mismo que con la función anterior", async () => {
    const db = await buildDatabase();
    const scenarios = [];
    const periodScenario = async (status, daysAgo, { hold = false, policy = 2, metadata = {} } = {}) => {
        const orgId = await makeOrg(db, { status });
        await db.query("update public.organization_subscriptions set metadata = $2::jsonb where organization_id = $1", [orgId, JSON.stringify(metadata)]);
        if (daysAgo !== null) {
            const { rows } = await db.query(
                "insert into public.organization_billing_periods (organization_id, period_end, dunning_policy_version) values ($1, now() - make_interval(days => $2), $3) returning id",
                [orgId, daysAgo, policy],
            );
            if (hold) await db.query("insert into public.billing_dunning_holds (organization_id, billing_period_id, hold_type) values ($1, $2, 'proof_pending')", [orgId, rows[0].id]);
        }
        scenarios.push(orgId);
        return orgId;
    };
    for (const days of [0, 1, 4, 5, 7, 8, 14, 15, 40]) {
        await periodScenario("active", days);
        await periodScenario("active", days, { policy: 1 });
        await periodScenario("past_due", days, { metadata: { billing_dunning: true } });
    }
    await periodScenario("active", 12, { hold: true });
    await periodScenario("suspended", null, { metadata: { billing_dunning: true } });
    await periodScenario("suspended", null);
    await periodScenario("active", null);

    const snapshot = async () =>
        (await db.query("select organization_id, status, metadata from public.organization_subscriptions order by organization_id")).rows
            .map((row) => `${row.organization_id}|${row.status}|${JSON.stringify(row.metadata)}`);
    const before = await snapshot();
    const originalChanged = (await db.query("select public.suspend_overdue_subscriptions_orig() as n")).rows[0].n;
    const afterOriginal = await snapshot();
    // Vuelve al punto de partida y corre la nueva.
    for (const row of before) {
        const [orgId, status, metadata] = row.split("|");
        await db.query("update public.organization_subscriptions set status = $2, metadata = $3::jsonb where organization_id = $1", [orgId, status, metadata]);
    }
    assert.deepEqual(await snapshot(), before);
    const newChanged = (await db.query("select public.suspend_overdue_subscriptions() as n")).rows[0].n;
    assert.deepEqual(await snapshot(), afterOriginal);
    assert.equal(newChanged, originalChanged);
    assert.ok(originalChanged > 10, "el escenario sí mueve estados");
});

test("recordatorios: días 1, 3 y 5, una vez cada uno", async () => {
    const db = await buildDatabase();
    const orgId = await makeOrg(db);
    await db.query("insert into public.user_profiles (id, email) values (gen_random_uuid(), 'dueno@example.test')");
    const charge = (await issue(db, orgId)).charge;

    const run = async (daysAgo) => {
        await setDueDaysAgo(db, charge.id, daysAgo);
        return (await db.query("select public.enqueue_one_time_charge_reminders() as r")).rows[0].r;
    };
    const events = async () =>
        (await db.query("select event_code, template_code, one_time_charge_id::text as charge, payload ->> 'kind' as kind from public.billing_notification_deliveries order by event_code")).rows;

    assert.equal((await run(0)).queuedCount, 0, "el día del vencimiento no avisa");
    assert.equal((await run(1)).queuedCount, 1);
    assert.equal((await run(1)).queuedCount, 0, "idempotente");
    assert.equal((await run(2)).queuedCount, 0, "el día 2 repite la etapa 1: ya existe");
    assert.equal((await run(3)).queuedCount, 1);
    assert.equal((await run(5)).queuedCount, 1);
    assert.equal((await run(12)).queuedCount, 0, "después del día 5 no hay otra etapa");
    const rows = await events();
    assert.deepEqual(rows.map((row) => row.event_code), ["onetime_overdue_d1", "onetime_overdue_d3", "onetime_overdue_d5"]);
    assert.ok(rows.every((row) => row.template_code === "COB-15" && row.charge === charge.id && row.kind === "one_time_charge"));
});

test("recordatorios: no salen en revisión, pausado, pagado, anulado ni con los avisos apagados", async () => {
    const db = await buildDatabase();
    const buildCase = async (patch) => {
        const orgId = await makeOrg(db, { email: `${Math.random().toString(36).slice(2)}@example.test` });
        const charge = (await issue(db, orgId)).charge;
        await db.query(`update public.organization_one_time_charges set due_at = now() - interval '3 days'${patch ? `, ${patch}` : ""} where id = $1`, [charge.id]);
        return orgId;
    };
    await buildCase("status = 'in_review'");
    await buildCase("dunning_paused_until = now() + interval '1 day'");
    await buildCase("status = 'paid', paid_at = now()");
    await buildCase("status = 'void', voided_at = now()");
    assert.equal((await db.query("select (public.enqueue_one_time_charge_reminders() ->> 'queuedCount')::int as n")).rows[0].n, 0);

    const live = await buildCase("");
    assert.equal((await db.query("select (public.enqueue_one_time_charge_reminders(now(), true) ->> 'queuedCount')::int as n")).rows[0].n, 0, "ensayo: no encola");
    await db.query("update public.billing_settings set value = jsonb_set(value, '{notifications_enabled}', 'false') where key = 'billing_collection_features'");
    assert.equal((await db.query("select (public.enqueue_one_time_charge_reminders() ->> 'queuedCount')::int as n")).rows[0].n, 0, "sin notificaciones no encola");
    await db.query("update public.billing_settings set value = jsonb_set(value, '{notifications_enabled}', 'true') where key = 'billing_collection_features'");
    assert.equal((await db.query("select (public.enqueue_one_time_charge_reminders() ->> 'queuedCount')::int as n")).rows[0].n, 1);
    assert.equal((await db.query("select organization_id::text as o from public.billing_notification_deliveries")).rows[0].o, live);
});

test("la migración enciende la tarjeta de los miembros sin romper una base sin ese ajuste", async () => {
    const db = await buildDatabase();
    const features = (await db.query("select value from public.billing_settings where key = 'billing_collection_features'")).rows[0].value;
    assert.equal(features.payphone_box_member_enabled, true);
    assert.equal(features.notifications_enabled, true, "conserva lo que ya tenía");

    const empty = new PGlite();
    await empty.exec(SCAFFOLD);
    await empty.exec(extractFunction(DUNNING_MIGRATION, "create or replace function public.billing_has_active_hold("));
    await empty.exec(MIGRATION);
    assert.equal((await empty.query("select count(*)::int as n from public.billing_settings")).rows[0].n, 0);
});

test("la tabla nueva solo concede lectura a authenticated y nada a anon", () => {
    assert.match(MIGRATION, /revoke all on public\.organization_one_time_charges from anon, authenticated;/);
    assert.match(MIGRATION, /grant select on public\.organization_one_time_charges to authenticated;/);
    assert.doesNotMatch(MIGRATION, /grant (all|truncate)[^;]*to (anon|authenticated)/i);
    assert.match(MIGRATION, /alter table public\.organization_one_time_charges enable row level security;/);
});
