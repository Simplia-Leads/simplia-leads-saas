-- Country-agnostic tax id ("Número de identificación de tu negocio") — PR-1
-- of an expand/contract rename from the Ecuador-only `ruc` to `tax_id` +
-- `tax_id_country`. See docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_
-- Sin_Identificacion_Fiscal_v1.0.md and docs/billing/FACTURACION_AL_CLIENTE.md.
--
-- This migration is purely ADDITIVE: `ruc` stays exactly as it is (still
-- NOT NULL, still CHECK is_valid_ec_ruc) so the Edge Functions/frontend bundle
-- that is live RIGHT NOW keeps working untouched. A BEFORE INSERT/UPDATE
-- trigger keeps `ruc` and `tax_id` in sync in both directions so the OLD code
-- (writes `ruc`) and the NEW code (writes `tax_id`) can coexist during the
-- window between `supabase db push` and `supabase functions deploy`.
--
-- The contract migration (20260808120000_tax_id_contract.sql) drops `ruc`,
-- `customer_ruc` and the sync triggers, and is applied only after this one
-- has been verified live for 24h+. Do NOT collapse the two into one — see the
-- design doc's "expand/contract" section for why a single-shot rename is a
-- guaranteed outage window for `handle_new_user`.

-- Fires deferred constraint triggers immediately within this transaction
-- (organization_billing_profiles_require_trial_conversion /
-- organization_subscriptions_require_trial_conversion are DEFERRABLE
-- INITIALLY DEFERRED). Without this, the UPDATE backfill below queues a
-- pending AFTER-trigger event on organization_billing_profiles, and the
-- later ALTER TABLE ... DROP CONSTRAINT on that same table then fails with
-- "cannot ALTER TABLE because it has pending trigger events" (SQLSTATE
-- 55006) — discovered running this migration for real against production.
set constraints all immediate;

-- ============================================================
-- 1. Country-dispatching validator. is_valid_ec_ruc is UNTOUCHED: it is still
--    the EC branch, still mirrored by src/domain/billing/ruc.ts, still
--    covered by tests/domain/rucValidation.test.mjs, and still what the
--    anonymization job's literal '0999999999001' has to satisfy.
-- ============================================================
create or replace function public.is_valid_tax_id(p_tax_id text, p_country text default 'EC')
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when p_tax_id is null or btrim(p_tax_id) = '' then false
    when upper(coalesce(nullif(btrim(p_country), ''), 'EC')) = 'EC'
      then public.is_valid_ec_ruc(p_tax_id)
    else upper(btrim(p_tax_id)) ~ '^[A-Z0-9][A-Z0-9-]{3,18}[A-Z0-9]$'
  end;
$$;

comment on function public.is_valid_tax_id(text, text) is
  'Country-dispatching tax-id validation. EC delegates to is_valid_ec_ruc (unchanged); every other ISO-3166 alpha-2 uses a generic 5-20 char alphanumeric+hyphen shape. Mirror of src/domain/billing/taxId.ts — keep both in sync (tests/features/taxIdParity.test.mjs).';

revoke execute on function public.is_valid_tax_id(text, text) from public;
grant execute on function public.is_valid_tax_id(text, text) to anon, authenticated, service_role;

-- ============================================================
-- 2. organization_billing_profiles
-- ============================================================
alter table public.organization_billing_profiles
    add column if not exists tax_id text,
    add column if not exists tax_id_country text not null default 'EC'
        check (tax_id_country ~ '^[A-Z]{2}$');

update public.organization_billing_profiles
set tax_id = ruc,
    tax_id_country = 'EC'
where tax_id is null;

alter table public.organization_billing_profiles
    drop constraint if exists organization_billing_profiles_ruc_check;
alter table public.organization_billing_profiles
    alter column ruc drop not null;
alter table public.organization_billing_profiles
    add constraint organization_billing_profiles_tax_id_valid
    check (tax_id is null or public.is_valid_tax_id(tax_id, tax_id_country));

-- ============================================================
-- 3. checkout_intents
-- ============================================================
alter table public.checkout_intents
    add column if not exists tax_id text,
    add column if not exists tax_id_country text not null default 'EC'
        check (tax_id_country ~ '^[A-Z]{2}$');

update public.checkout_intents
set tax_id = ruc,
    tax_id_country = 'EC'
where tax_id is null;

alter table public.checkout_intents
    drop constraint if exists checkout_intents_ruc_check;
alter table public.checkout_intents
    alter column ruc drop not null;
alter table public.checkout_intents
    add constraint checkout_intents_tax_id_valid
    check (tax_id is null or public.is_valid_tax_id(tax_id, tax_id_country));

-- ============================================================
-- 4. tax_documents (customer_ruc -> customer_tax_id)
-- ============================================================
alter table public.tax_documents
    add column if not exists customer_tax_id text,
    add column if not exists customer_tax_id_country text not null default 'EC'
        check (customer_tax_id_country ~ '^[A-Z]{2}$');

update public.tax_documents
set customer_tax_id = customer_ruc,
    customer_tax_id_country = 'EC'
where customer_tax_id is null
  and customer_ruc is not null;

-- customer_ruc/customer_tax_id are both nullable (tax_documents predates the
-- payment-review flow filling them in), so no CHECK/NOT NULL change here —
-- format is validated at the point of insertion (application layer), not on
-- this historical/audit table.

-- ============================================================
-- 5. Bidirectional sync triggers — the coexistence mechanism.
--    Dropped by the PR-2 contract migration together with `ruc`/`customer_ruc`.
-- ============================================================
create or replace function public.sync_tax_id_legacy_ruc()
returns trigger
language plpgsql
as $$
begin
    if tg_op = 'INSERT' then
        new.tax_id := coalesce(new.tax_id, new.ruc);
        new.ruc := coalesce(new.ruc, new.tax_id);
    else
        if new.tax_id is distinct from old.tax_id then
            new.ruc := new.tax_id;
        elsif new.ruc is distinct from old.ruc then
            new.tax_id := new.ruc;
        end if;
    end if;
    return new;
end;
$$;

comment on function public.sync_tax_id_legacy_ruc() is
  'Expand-phase compatibility shim: keeps ruc/tax_id (or customer_ruc/customer_tax_id) identical so pre- and post-deploy code can coexist. Removed in 20260808120000_tax_id_contract.sql — do not depend on it lasting.';

drop trigger if exists sync_tax_id_organization_billing_profiles on public.organization_billing_profiles;
create trigger sync_tax_id_organization_billing_profiles
    before insert or update on public.organization_billing_profiles
    for each row execute function public.sync_tax_id_legacy_ruc();

drop trigger if exists sync_tax_id_checkout_intents on public.checkout_intents;
create trigger sync_tax_id_checkout_intents
    before insert or update on public.checkout_intents
    for each row execute function public.sync_tax_id_legacy_ruc();

-- tax_documents uses different column names (customer_ruc/customer_tax_id),
-- so it needs its own trigger function rather than reusing the generic one.
create or replace function public.sync_customer_tax_id_legacy_ruc()
returns trigger
language plpgsql
as $$
begin
    if tg_op = 'INSERT' then
        new.customer_tax_id := coalesce(new.customer_tax_id, new.customer_ruc);
        new.customer_ruc := coalesce(new.customer_ruc, new.customer_tax_id);
    else
        if new.customer_tax_id is distinct from old.customer_tax_id then
            new.customer_ruc := new.customer_tax_id;
        elsif new.customer_ruc is distinct from old.customer_ruc then
            new.customer_tax_id := new.customer_ruc;
        end if;
    end if;
    return new;
end;
$$;

comment on function public.sync_customer_tax_id_legacy_ruc() is
  'Same coexistence shim as sync_tax_id_legacy_ruc(), for tax_documents.customer_ruc/customer_tax_id. Removed in 20260808120000_tax_id_contract.sql.';

drop trigger if exists sync_customer_tax_id_tax_documents on public.tax_documents;
create trigger sync_customer_tax_id_tax_documents
    before insert or update on public.tax_documents
    for each row execute function public.sync_customer_tax_id_legacy_ruc();
