/**
 * Fin de una prueba pagado con tarjeta que el servidor no pudo confirmar (C2, docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md §5).
 *
 * La tarjeta queda «en verificación» (`pending_review`) y la prueba debe quedar en revisión igual que con un comprobante:
 * si no, la prueba sigue en su gracia, la app le pide pagar de nuevo y la limpieza podría borrar el negocio mientras
 * Simplia verifica un pago real. `submit_trial_payment_for_review` (migración 20261229120000) acepta ahora esa tarjeta;
 * con una transferencia sigue igual. La función se extrae del SQL real y se prueba en PGlite.
 *
 * Y «Reabrir revisión» (`admin_reopen_payment_review_state`, migración 20261229121000) no baja un checkout ya pagado: un
 * pago repetido que Simplia reabre se revisa, pero el checkout sigue pagado y quien pagó puede crear su cuenta (Codex,
 * PR #179).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
const OLD = read("../../supabase/migrations/20260808120000_tax_id_contract.sql");
const NEW = read("../../supabase/migrations/20261229120000_tarjeta_del_checkout_en_revision.sql");

const extractFunction = (sql) => {
    const start = sql.indexOf("create or replace function public.submit_trial_payment_for_review(");
    assert.ok(start >= 0, "no encontré submit_trial_payment_for_review");
    const end = sql.indexOf("\n$function$;", start);
    assert.ok(end > start);
    return sql.slice(start, end + "\n$function$;".length);
};

const SCAFFOLD = `
create role service_role;
create schema auth;
create function auth.role() returns text language sql as $$ select 'service_role' $$;
create table public.checkout_intents (
  id uuid primary key default gen_random_uuid(), organization_id uuid, checkout_kind text, status text);
create table public.organization_trials (
  organization_id uuid primary key, status text, email_fingerprint text);
create table public.payment_intents (
  id uuid primary key default gen_random_uuid(), checkout_intent_id uuid, provider text, status text, organization_id uuid);
create table public.payment_proofs (
  id uuid primary key default gen_random_uuid(), payment_intent_id uuid, status text, organization_id uuid);
create table public.trial_lifecycle_events (
  id bigserial primary key, organization_id uuid, checkout_intent_id uuid, identity_fingerprint text, event_name text, details jsonb);
`;

const ORG = "11111111-1111-1111-1111-111111111111";
const CHECKOUT = "22222222-2222-2222-2222-222222222222";
const PAYMENT = "33333333-3333-3333-3333-333333333333";

const setup = async (functionSql, payment) => {
    const db = new PGlite();
    await db.exec(SCAFFOLD);
    await db.exec(functionSql);
    await db.query("insert into public.checkout_intents (id, organization_id, checkout_kind, status) values ($1, $2, 'trial_conversion', 'awaiting_payment')", [CHECKOUT, ORG]);
    await db.query("insert into public.organization_trials (organization_id, status, email_fingerprint) values ($1, 'grace', 'fp')", [ORG]);
    await db.query("insert into public.payment_intents (id, checkout_intent_id, provider, status) values ($1, $2, $3, $4)", [PAYMENT, CHECKOUT, payment.provider, payment.status]);
    return db;
};

const submit = (db) => db.query("select public.submit_trial_payment_for_review($1, $2) as ok", [CHECKOUT, PAYMENT]);
const state = async (db) => {
    const { rows: [row] } = await db.query(`
        select (select status from public.organization_trials where organization_id = $1) as trial,
               (select status from public.checkout_intents where id = $2) as checkout,
               (select status from public.payment_intents where id = $3) as payment,
               (select organization_id from public.payment_intents where id = $3) as payment_org,
               (select details ->> 'payment_provider' from public.trial_lifecycle_events order by id desc limit 1) as event_provider`,
    [ORG, CHECKOUT, PAYMENT]);
    return row;
};

test("con la función de antes, una tarjeta en verificación no protegía la prueba (el hueco)", async () => {
    const db = await setup(extractFunction(OLD), { provider: "payphone", status: "pending_review" });
    await assert.rejects(submit(db), /no tiene un comprobante listo/);
    assert.equal((await state(db)).trial, "grace");
});

test("una tarjeta en verificación deja la prueba y el checkout en revisión", async () => {
    const db = await setup(extractFunction(NEW), { provider: "payphone", status: "pending_review" });
    assert.equal((await submit(db)).rows[0].ok, true);
    assert.deepEqual(await state(db), {
        trial: "payment_review",
        checkout: "pending_review",
        payment: "pending_review",
        payment_org: ORG,
        event_provider: "payphone",
    });
});

test("con una transferencia sigue igual: el comprobante cargado pasa a revisión", async () => {
    const db = await setup(extractFunction(NEW), { provider: "manual_bank", status: "proof_uploaded" });
    assert.equal((await submit(db)).rows[0].ok, true);
    assert.equal((await state(db)).trial, "payment_review");
    assert.equal((await state(db)).payment, "pending_review");
});

test("no protege una tarjeta que no está en verificación ni una transferencia sin comprobante", async () => {
    for (const payment of [
        { provider: "payphone", status: "awaiting_payment" },
        { provider: "payphone", status: "canceled" },
        { provider: "manual_bank", status: "pending_review" },
        { provider: "manual_bank", status: "awaiting_payment" },
    ]) {
        const db = await setup(extractFunction(NEW), payment);
        await assert.rejects(submit(db), /no tiene un comprobante listo/, JSON.stringify(payment));
        assert.equal((await state(db)).trial, "grace", JSON.stringify(payment));
    }
});

const REOPEN_OLD = read("../../supabase/migrations/20261228141000_reabrir_pago_con_tarjeta_apartado.sql");
const REOPEN_NEW = read("../../supabase/migrations/20261229121000_reabrir_sin_bajar_checkout_pagado.sql");

const extractReopen = (sql) => {
    const start = sql.indexOf("create or replace function public.admin_reopen_payment_review_state(");
    assert.ok(start >= 0, "no encontré admin_reopen_payment_review_state");
    const end = sql.indexOf("\n$$;", start);
    assert.ok(end > start);
    return sql.slice(start, end + "\n$$;".length);
};

const REOPEN_SCAFFOLD = `
create role service_role;
create schema auth;
create function auth.role() returns text language sql as $$ select 'service_role' $$;
create table public.checkout_intents (id uuid primary key default gen_random_uuid(), status text);
create table public.organization_billing_periods (id uuid primary key default gen_random_uuid(), organization_id uuid, payment_status text);
create table public.organization_one_time_charges (
  id uuid primary key default gen_random_uuid(), organization_id uuid, status text, dunning_paused_until timestamptz);
create table public.payment_intents (
  id uuid primary key default gen_random_uuid(), checkout_intent_id uuid, billing_period_id uuid, one_time_charge_id uuid,
  organization_id uuid, provider text, status text, external_transaction_id text, rejected_at timestamptz);
create table public.payment_proofs (id uuid primary key default gen_random_uuid(), payment_intent_id uuid, status text);
create table public.billing_dunning_holds (
  id uuid primary key default gen_random_uuid(), organization_id uuid, billing_period_id uuid, hold_type text, reason text,
  status text default 'active', released_at timestamptz, released_by uuid, release_reason text, created_by uuid, metadata jsonb);
`;

const reopenCase = async (functionSql, checkoutStatus) => {
    const db = new PGlite();
    await db.exec(REOPEN_SCAFFOLD);
    await db.exec(functionSql);
    await db.query("insert into public.checkout_intents (id, status) values ($1, $2)", [CHECKOUT, checkoutStatus]);
    // La tarjeta repetida: quedó cerrada con su número de transacción (la evidencia que deja reabrirla).
    await db.query("insert into public.payment_intents (id, checkout_intent_id, provider, status, external_transaction_id) values ($1, $2, 'payphone', 'canceled', '777')", [PAYMENT, CHECKOUT]);
    await db.query("select public.admin_reopen_payment_review_state($1, null, 'PayPhone sí la cobró')", [PAYMENT]);
    const { rows: [row] } = await db.query(`
        select (select status from public.checkout_intents where id = $1) as checkout,
               (select status from public.payment_intents where id = $2) as payment`, [CHECKOUT, PAYMENT]);
    return row;
};

test("con la función de antes, reabrir un pago repetido bajaba el checkout ya pagado (el hueco)", async () => {
    assert.deepEqual(await reopenCase(extractReopen(REOPEN_OLD), "approved"), { checkout: "pending_review", payment: "pending_review" });
});

test("reabrir un pago repetido no baja un checkout pagado; uno sin pagar vuelve a revisión como antes", async () => {
    for (const paid of ["approved", "converted"]) {
        assert.deepEqual(await reopenCase(extractReopen(REOPEN_NEW), paid), { checkout: paid, payment: "pending_review" }, paid);
    }
    assert.deepEqual(await reopenCase(extractReopen(REOPEN_NEW), "awaiting_payment"), { checkout: "pending_review", payment: "pending_review" });
});
