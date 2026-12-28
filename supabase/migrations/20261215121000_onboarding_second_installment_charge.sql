-- Segunda cuota del onboarding cobrada desde /admin, y pago con tarjeta de cuotas y mensualidades.
--
-- Hasta hoy la segunda cuota de «2 pagos de onboarding» no tenía a nadie que la cobrara: el
-- checkout inicial solo cobra la primera y las mensualidades salen de `organization_billing_periods`.
-- Se modela como un cobro único (`organization_one_time_charges`) que reutiliza TODA la maquinaria de
-- pagos: un `payment_intents` que apunta al cobro (tercer origen), comprobantes, revisión, factura y
-- correo. Postgres decide el monto y el estado; la Edge Function solo orquesta.
--
-- Todo aditivo y aplicable sobre una base vacía. Un negocio sin cobros no cambia de comportamiento:
-- `suspend_overdue_subscriptions()` sigue siendo la versión de 20260725160000 salvo por el cálculo
-- extra de cobros, que sin filas no produce candidatos.

-- ============================================================
-- 1. Tabla de cobros únicos
-- ============================================================
create table if not exists public.organization_one_time_charges (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    kind text not null default 'onboarding_installment'
        check (kind in ('onboarding_installment')),
    installment_number integer not null check (installment_number >= 1),
    source_checkout_intent_id uuid references public.checkout_intents(id) on delete set null,
    currency text not null default 'USD',
    subtotal_usd numeric(10,2) not null check (subtotal_usd >= 0),
    tax_usd numeric(10,2) not null default 0 check (tax_usd >= 0),
    total_usd numeric(10,2) not null check (total_usd >= 0),
    status text not null default 'pending'
        check (status in ('pending', 'in_review', 'paid', 'void')),
    issued_at timestamptz not null default now(),
    due_at timestamptz not null,
    paid_at timestamptz,
    voided_at timestamptz,
    void_reason text,
    dunning_paused_until timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    voided_by uuid references auth.users(id) on delete set null,
    note text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint one_time_charges_total_identity_check
        check (total_usd = subtotal_usd + tax_usd),
    constraint one_time_charges_void_consistency_check
        check (status <> 'void' or voided_at is not null)
);

-- Un solo cobro vivo por negocio, tipo y número de cuota: emitir dos veces devuelve el mismo.
create unique index if not exists one_time_charges_live_uidx
    on public.organization_one_time_charges (organization_id, kind, installment_number)
    where status <> 'void';
create index if not exists one_time_charges_org_idx
    on public.organization_one_time_charges (organization_id, issued_at desc);
create index if not exists one_time_charges_open_due_idx
    on public.organization_one_time_charges (due_at)
    where status in ('pending', 'in_review');

alter table public.organization_one_time_charges enable row level security;
revoke all on public.organization_one_time_charges from anon, authenticated;
drop policy if exists one_time_charges_member_read on public.organization_one_time_charges;
create policy one_time_charges_member_read on public.organization_one_time_charges
    for select to authenticated
    using (
        public.has_organization_role(
            organization_id,
            array['company_owner', 'company_admin']::public.app_role[]
        )
        or public.check_is_platform_admin()
    );
grant select on public.organization_one_time_charges to authenticated;
grant all on public.organization_one_time_charges to service_role;

drop trigger if exists update_one_time_charges_updated_at on public.organization_one_time_charges;
create trigger update_one_time_charges_updated_at
    before update on public.organization_one_time_charges
    for each row execute function public.update_updated_at();

-- ============================================================
-- 2. Tercer origen de un pago: el cobro único
-- ============================================================
alter table public.payment_intents
    add column if not exists one_time_charge_id uuid
    references public.organization_one_time_charges(id) on delete cascade;

alter table public.payment_intents
    drop constraint if exists payment_intents_single_origin_check;
alter table public.payment_intents
    add constraint payment_intents_single_origin_check
    check (num_nonnulls(checkout_intent_id, billing_period_id, one_time_charge_id) = 1);

-- Un solo intento abierto por cobro (mismo criterio que el período recurrente).
create unique index if not exists payment_intents_open_one_time_charge_uidx
    on public.payment_intents (one_time_charge_id)
    where one_time_charge_id is not null
      and status in ('created', 'awaiting_payment', 'proof_uploaded', 'pending_review');
create index if not exists payment_intents_one_time_charge_idx
    on public.payment_intents (one_time_charge_id)
    where one_time_charge_id is not null;

-- Avisos del outbox ligados al cobro, y factura del cobro.
alter table public.billing_notification_deliveries
    add column if not exists one_time_charge_id uuid
    references public.organization_one_time_charges(id) on delete cascade;
create index if not exists billing_notification_one_time_charge_idx
    on public.billing_notification_deliveries (one_time_charge_id)
    where one_time_charge_id is not null;

alter table public.tax_documents
    add column if not exists one_time_charge_id uuid
    references public.organization_one_time_charges(id) on delete set null;
create unique index if not exists tax_documents_one_time_charge_uidx
    on public.tax_documents (one_time_charge_id)
    where one_time_charge_id is not null;

-- La tarjeta (Cajita) de un miembro se enciende con su propio interruptor.
update public.billing_settings
set value = value || jsonb_build_object('payphone_box_member_enabled', true),
    updated_at = now()
where key = 'billing_collection_features';

-- ============================================================
-- 3. Emitir un cobro (idempotente)
-- ============================================================
create or replace function public.issue_one_time_charge(
    p_organization_id uuid,
    p_installment_number integer,
    p_subtotal_usd numeric,
    p_tax_usd numeric,
    p_source_checkout_intent_id uuid default null,
    p_created_by uuid default null,
    p_note text default null,
    p_kind text default 'onboarding_installment'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    existing public.organization_one_time_charges%rowtype;
    created_row public.organization_one_time_charges%rowtype;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_organization_id is null or p_installment_number is null or p_installment_number < 1 then
        raise exception 'Negocio y número de cuota son obligatorios.' using errcode = '22023';
    end if;
    if p_subtotal_usd is null or p_subtotal_usd < 0 or coalesce(p_tax_usd, 0) < 0 then
        raise exception 'Los montos no pueden ser negativos.' using errcode = '22023';
    end if;

    -- Serializa dos emisiones simultáneas del mismo cobro.
    perform pg_advisory_xact_lock(
        hashtextextended(format('one_time_charge:%s:%s:%s', p_organization_id, p_kind, p_installment_number), 0)
    );

    select * into existing
    from public.organization_one_time_charges
    where organization_id = p_organization_id
      and kind = p_kind
      and installment_number = p_installment_number
      and status <> 'void'
    limit 1;
    if existing.id is not null then
        return jsonb_build_object('created', false, 'charge', to_jsonb(existing));
    end if;

    insert into public.organization_one_time_charges (
        organization_id, kind, installment_number, source_checkout_intent_id,
        subtotal_usd, tax_usd, total_usd, status, issued_at, due_at, created_by, note
    )
    values (
        p_organization_id, p_kind, p_installment_number, p_source_checkout_intent_id,
        round(p_subtotal_usd, 2), round(coalesce(p_tax_usd, 0), 2),
        round(p_subtotal_usd, 2) + round(coalesce(p_tax_usd, 0), 2),
        'pending', now(), now() + interval '7 days', p_created_by, nullif(trim(coalesce(p_note, '')), '')
    )
    returning * into created_row;

    return jsonb_build_object('created', true, 'charge', to_jsonb(created_row));
end;
$$;

revoke execute on function public.issue_one_time_charge(uuid, integer, numeric, numeric, uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.issue_one_time_charge(uuid, integer, numeric, numeric, uuid, uuid, text, text)
    to service_role;

-- ============================================================
-- 4. Anular un cobro impago
-- ============================================================
create or replace function public.void_one_time_charge(
    p_charge_id uuid,
    p_reason text,
    p_voided_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    charge_row public.organization_one_time_charges%rowtype;
    canceled_count integer := 0;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if char_length(trim(coalesce(p_reason, ''))) < 4 then
        raise exception 'Indica el motivo de la anulación.' using errcode = '22023';
    end if;

    select * into charge_row
    from public.organization_one_time_charges
    where id = p_charge_id
    for update;
    if charge_row.id is null then
        raise exception 'El cobro no existe.' using errcode = 'P0002';
    end if;
    if charge_row.status = 'void' then
        return jsonb_build_object('ok', true, 'alreadyVoided', true, 'chargeId', charge_row.id);
    end if;
    if charge_row.status = 'paid' then
        raise exception 'El cobro ya está pagado; no se puede anular.' using errcode = '23514';
    end if;
    -- Un pago con tarjeta que el negocio ya hizo y espera verificación no se tira a la basura.
    if exists (
        select 1 from public.payment_intents
        where one_time_charge_id = charge_row.id
          and provider = 'payphone'
          and status = 'pending_review'
    ) then
        raise exception 'Hay un pago con tarjeta en verificación. Revísalo o recházalo antes de anular.'
            using errcode = '23514';
    end if;

    update public.payment_intents
    set status = 'canceled',
        updated_at = now()
    where one_time_charge_id = charge_row.id
      and status in ('created', 'awaiting_payment', 'proof_uploaded', 'pending_review', 'requires_information', 'rejected');
    get diagnostics canceled_count = row_count;

    update public.billing_notification_deliveries
    set status = 'suppressed',
        locked_at = null,
        next_attempt_at = null,
        last_error = 'Suprimido porque el cobro fue anulado.'
    where one_time_charge_id = charge_row.id
      and status in ('queued', 'processing', 'failed');

    update public.organization_one_time_charges
    set status = 'void',
        voided_at = now(),
        voided_by = p_voided_by,
        void_reason = trim(p_reason),
        dunning_paused_until = null
    where id = charge_row.id;

    return jsonb_build_object(
        'ok', true,
        'alreadyVoided', false,
        'chargeId', charge_row.id,
        'organizationId', charge_row.organization_id,
        'canceledIntents', canceled_count
    );
end;
$$;

revoke execute on function public.void_one_time_charge(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.void_one_time_charge(uuid, text, uuid) to service_role;

-- ============================================================
-- 5. Aprobar el pago de un cobro (espejo de approve_recurring_billing_payment)
-- ============================================================
create or replace function public.approve_one_time_charge_payment(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid default null,
    p_internal_comment text default null,
    p_source text default 'one_time_manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    payment_row public.payment_intents%rowtype;
    charge_row public.organization_one_time_charges%rowtype;
    subscription_row public.organization_subscriptions%rowtype;
    billing_profile_row public.organization_billing_profiles%rowtype;
    already_approved boolean := false;
    was_dunning_suspended boolean := false;
begin
    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if payment_row.id is null or payment_row.one_time_charge_id is null then
        raise exception 'El intento no pertenece a un cobro único.';
    end if;

    select * into charge_row
    from public.organization_one_time_charges
    where id = payment_row.one_time_charge_id
    for update;
    if charge_row.id is null then
        raise exception 'El cobro no existe.';
    end if;

    select * into subscription_row
    from public.organization_subscriptions
    where organization_id = charge_row.organization_id
    for update;
    was_dunning_suspended := coalesce(
        subscription_row.status = 'suspended'
        and coalesce((subscription_row.metadata ->> 'billing_dunning')::boolean, false),
        false
    );

    already_approved := payment_row.status = 'approved' or charge_row.status = 'paid';
    if not already_approved then
        if charge_row.status = 'void' then
            raise exception 'El cobro fue anulado; este pago no se puede aprobar.';
        end if;
        if payment_row.status <> 'pending_review'
           and not (
               payment_row.provider = 'payphone'
               and payment_row.metadata ->> 'verified_by' = 'server'
           ) then
            raise exception 'El pago no está listo para aprobación.';
        end if;

        update public.payment_intents
        set status = 'approved',
            approved_at = coalesce(approved_at, now()),
            updated_at = now()
        where id = payment_row.id;

        update public.payment_proofs
        set status = 'approved'
        where payment_intent_id = payment_row.id
          and status = 'under_review';

        update public.organization_one_time_charges
        set status = 'paid',
            paid_at = coalesce(paid_at, now()),
            dunning_paused_until = null
        where id = charge_row.id;

        if not exists (
            select 1 from public.payment_reviews
            where payment_intent_id = payment_row.id
              and review_status = 'approved'
        ) then
            insert into public.payment_reviews (
                payment_intent_id, checkout_intent_id, reviewed_by,
                review_status, internal_comment, visible_comment, metadata
            )
            values (
                payment_row.id, null, p_reviewer_user_id,
                'approved', nullif(trim(p_internal_comment), ''), null,
                jsonb_build_object('source', p_source)
            );
        end if;

        update public.billing_notification_deliveries
        set status = 'suppressed',
            locked_at = null,
            next_attempt_at = null,
            last_error = 'Suprimido porque el pago fue aprobado.'
        where one_time_charge_id = charge_row.id
          and status in ('queued', 'processing', 'failed');

        select * into billing_profile_row
        from public.organization_billing_profiles
        where organization_id = charge_row.organization_id;

        if not exists (
            select 1 from public.tax_documents
            where one_time_charge_id = charge_row.id or payment_intent_id = payment_row.id
        ) then
            insert into public.tax_documents (
                one_time_charge_id, payment_intent_id, organization_id, status,
                customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
                concept, subtotal_usd, tax_usd, total_usd, metadata
            )
            values (
                charge_row.id, payment_row.id, charge_row.organization_id, 'pending_issue',
                billing_profile_row.tax_id,
                upper(coalesce(nullif(trim(billing_profile_row.tax_id_country), ''), 'EC')),
                billing_profile_row.razon_social,
                billing_profile_row.billing_email, billing_profile_row.direccion,
                'Onboarding SimpliaLeads - Segunda cuota (entrega de MVP)',
                payment_row.amount_subtotal_usd, payment_row.tax_usd,
                payment_row.total_amount_usd,
                jsonb_build_object('source', p_source, 'one_time_charge_id', charge_row.id)
            );
        end if;
    end if;

    return jsonb_build_object(
        'ok', true,
        'paymentIntentId', payment_row.id,
        'oneTimeChargeId', charge_row.id,
        'organizationId', charge_row.organization_id,
        'totalAmountUsd', payment_row.total_amount_usd,
        'alreadyApproved', already_approved,
        'wasDunningSuspended', was_dunning_suspended
    );
end;
$$;

revoke execute on function public.approve_one_time_charge_payment(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.approve_one_time_charge_payment(uuid, uuid, text, text)
    to service_role;

-- ============================================================
-- 6. Reabrir una revisión: ahora también para el cobro único
--    (base: 20261023150000; solo cambia la rama del tercer origen)
-- ============================================================
create or replace function public.admin_reopen_payment_review_state(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid,
    p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
    payment_row public.payment_intents%rowtype;
    period_row public.organization_billing_periods%rowtype;
    charge_row public.organization_one_time_charges%rowtype;
    previous_status text;
    resolved_organization_id uuid;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_payment_intent_id is null or char_length(trim(coalesce(p_reason, ''))) < 4 then
        raise exception 'Payment and reason are required' using errcode = '22023';
    end if;

    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if not found then
        raise exception 'Payment not found' using errcode = 'P0002';
    end if;
    previous_status := payment_row.status;
    if previous_status not in ('requires_information', 'rejected') then
        raise exception 'Payment is not reopenable' using errcode = '23514';
    end if;
    if not exists (
        select 1 from public.payment_proofs where payment_intent_id = payment_row.id
    ) then
        raise exception 'Payment has no proof' using errcode = '23514';
    end if;

    update public.payment_intents
    set status = 'pending_review', rejected_at = null
    where id = payment_row.id;

    update public.payment_proofs
    set status = 'under_review'
    where payment_intent_id = payment_row.id
      and status in ('rejected', 'uploaded');

    if payment_row.billing_period_id is not null then
        select * into period_row
        from public.organization_billing_periods
        where id = payment_row.billing_period_id
        for update;
        if not found then
            raise exception 'Billing period not found' using errcode = 'P0002';
        end if;
        resolved_organization_id := coalesce(payment_row.organization_id, period_row.organization_id);

        update public.billing_dunning_holds
        set status = 'released',
            released_at = now(),
            released_by = p_reviewer_user_id,
            release_reason = 'Revisión reabierta: ' || trim(p_reason)
        where billing_period_id = period_row.id
          and status = 'active'
          and hold_type in ('requires_information', 'rejected_correction');

        if not exists (
            select 1 from public.billing_dunning_holds
            where billing_period_id = period_row.id
              and hold_type = 'proof_pending'
              and status = 'active'
        ) then
            insert into public.billing_dunning_holds (
                organization_id, billing_period_id, hold_type, reason,
                created_by, metadata
            ) values (
                resolved_organization_id, period_row.id, 'proof_pending',
                'Comprobante reabierto y pendiente de revisión administrativa.',
                p_reviewer_user_id,
                jsonb_build_object('payment_intent_id', payment_row.id, 'source', 'admin_reopen_review')
            );
        end if;
    elsif payment_row.one_time_charge_id is not null then
        select * into charge_row
        from public.organization_one_time_charges
        where id = payment_row.one_time_charge_id
        for update;
        if not found then
            raise exception 'Charge not found' using errcode = 'P0002';
        end if;
        if charge_row.status in ('paid', 'void') then
            raise exception 'Charge is closed' using errcode = '23514';
        end if;
        resolved_organization_id := charge_row.organization_id;
        update public.organization_one_time_charges
        set status = 'in_review',
            dunning_paused_until = null
        where id = charge_row.id;
    elsif payment_row.checkout_intent_id is not null then
        update public.checkout_intents
        set status = 'pending_review'
        where id = payment_row.checkout_intent_id;
        resolved_organization_id := payment_row.organization_id;
    else
        raise exception 'Payment has no billing period, charge or checkout' using errcode = '23514';
    end if;

    return jsonb_build_object(
        'paymentIntentId', payment_row.id,
        'organizationId', resolved_organization_id,
        'billingPeriodId', payment_row.billing_period_id,
        'oneTimeChargeId', payment_row.one_time_charge_id,
        'previousStatus', previous_status,
        'status', 'pending_review'
    );
end;
$$;

revoke all on function public.admin_reopen_payment_review_state(uuid, uuid, text)
    from public, anon, authenticated;
grant execute on function public.admin_reopen_payment_review_state(uuid, uuid, text)
    to service_role;

-- ============================================================
-- 7. Suspensión por mora: ahora cuenta también un cobro único vencido
--    (base: 20260725160000, última versión)
--
--    - Un cobro `pending` vencido cuenta como una mensualidad: past_due al día 1, suspendida al 8
--      (misma configuración `recurring_dunning`, política v2).
--    - `in_review` o con `dunning_paused_until` futuro no escala por ese cobro.
--    - Varias deudas: manda la más vencida que no esté pausada.
--    - Se reactiva solo cuando no queda ninguna deuda vencida: ni período pendiente ni cobro `pending` o
--      `in_review` ya vencido (un cobro que todavía no vence no mantiene la suspensión).
--    - Quien anula un cobro (`void_one_time_charge`) vuelve a llamar a esta función, como al aprobar un pago.
-- ============================================================
create or replace function public.suspend_overdue_subscriptions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg jsonb := coalesce((select value from public.billing_settings where key = 'recurring_dunning'), '{}'::jsonb);
    features jsonb := coalesce((select value from public.billing_settings where key = 'billing_collection_features'), '{}'::jsonb);
    v2_enabled boolean := coalesce((features ->> 'suspension_v2_enabled')::boolean, false);
    tz text := coalesce(cfg ->> 'timezone', 'America/Guayaquil');
    sub record;
    oldest_unpaid record;
    oldest_charge record;
    overdue_days integer;
    past_due_days integer;
    suspend_days integer;
    period_target text;
    charge_target text;
    target_status text;
    policy_version integer;
    rank_current integer;
    rank_period integer;
    rank_charge integer;
    rank_target integer;
    has_charge_debt boolean;
    changed integer := 0;
begin
    -- Expira pausas con vencimiento antes de decidir estados.
    update public.billing_dunning_holds
    set status = 'expired',
        released_at = now(),
        release_reason = 'Vencimiento automático de la pausa.'
    where status = 'active'
      and expires_at is not null
      and expires_at <= now();

    for sub in
        select s.*
        from public.organization_subscriptions s
        where s.status in ('active', 'past_due', 'suspended')
        for update of s skip locked
    loop
        update public.billing_collection_cases c
        set status = 'resolved',
            resolution = coalesce(c.resolution, 'Período regularizado.'),
            resolved_at = coalesce(c.resolved_at, now())
        from public.organization_billing_periods settled
        where c.billing_period_id = settled.id
          and settled.organization_id = sub.organization_id
          and settled.payment_status in ('paid', 'waived')
          and c.status in ('open', 'in_progress');

        select p.* into oldest_unpaid
        from public.organization_billing_periods p
        where p.organization_id = sub.organization_id
          and p.payment_status = 'pending'
        order by p.period_end asc
        limit 1;

        -- Solo una deuda VENCIDA impide reactivar: un cobro enviado que todavía no vence no deja suspendido
        -- a quien ya pagó lo atrasado.
        select exists (
            select 1 from public.organization_one_time_charges c
            where c.organization_id = sub.organization_id
              and c.status in ('pending', 'in_review')
              and (now() at time zone tz)::date - (c.due_at at time zone tz)::date
                  >= coalesce((cfg ->> 'past_due_after_days')::integer, 1)
        ) into has_charge_debt;

        if oldest_unpaid.id is null and not has_charge_debt then
            if sub.status in ('past_due', 'suspended')
               and coalesce((sub.metadata ->> 'billing_dunning')::boolean, false) then
                update public.organization_subscriptions
                set status = 'active',
                    metadata = (coalesce(metadata, '{}'::jsonb) - 'billing_dunning'),
                    updated_at = now()
                where id = sub.id;
                changed := changed + 1;
            end if;

            update public.billing_collection_cases
            set status = 'resolved',
                resolution = coalesce(resolution, 'Saldo regularizado.'),
                resolved_at = now()
            where organization_id = sub.organization_id
              and status in ('open', 'in_progress');
            continue;
        end if;

        period_target := null;
        charge_target := null;
        policy_version := 2;

        -- Candidato 1: el período impago más antiguo, igual que antes (un hold lo congela).
        if oldest_unpaid.id is not null
           and not public.billing_has_active_hold(oldest_unpaid.id, now()) then
            overdue_days := greatest(
                0,
                (now() at time zone tz)::date - (oldest_unpaid.period_end at time zone tz)::date
            );

            if oldest_unpaid.dunning_policy_version = 1 or not v2_enabled then
                past_due_days := coalesce((cfg #>> '{legacy_policy,past_due_after_days}')::integer, 5);
                suspend_days := coalesce((cfg #>> '{legacy_policy,suspend_after_days}')::integer, 15);
            else
                past_due_days := coalesce((cfg ->> 'past_due_after_days')::integer, 1);
                suspend_days := coalesce((cfg ->> 'suspend_after_days')::integer, 8);
            end if;

            period_target := case
                when overdue_days >= suspend_days then 'suspended'
                when overdue_days >= past_due_days then 'past_due'
                else 'active'
            end;
            policy_version := oldest_unpaid.dunning_policy_version;
        end if;

        -- Candidato 2: el cobro único `pending` más vencido que no esté pausado.
        select c.* into oldest_charge
        from public.organization_one_time_charges c
        where c.organization_id = sub.organization_id
          and c.status = 'pending'
          and (c.dunning_paused_until is null or c.dunning_paused_until <= now())
        order by c.due_at asc
        limit 1;

        if oldest_charge.id is not null then
            overdue_days := greatest(
                0,
                (now() at time zone tz)::date - (oldest_charge.due_at at time zone tz)::date
            );
            past_due_days := coalesce((cfg ->> 'past_due_after_days')::integer, 1);
            suspend_days := coalesce((cfg ->> 'suspend_after_days')::integer, 8);
            charge_target := case
                when overdue_days >= suspend_days then 'suspended'
                when overdue_days >= past_due_days then 'past_due'
                else 'active'
            end;
        end if;

        if period_target is null and charge_target is null then
            continue;
        end if;

        rank_current := case sub.status when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else 0 end;
        rank_period := case period_target when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else -1 end;
        rank_charge := case charge_target when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else -1 end;
        rank_target := greatest(rank_period, rank_charge);
        target_status := case rank_target when 2 then 'suspended' when 1 then 'past_due' else 'active' end;
        if rank_charge > rank_period then
            policy_version := 2;
        end if;

        if rank_target > rank_current then
            update public.organization_subscriptions
            set status = target_status,
                metadata = jsonb_set(
                    jsonb_set(coalesce(metadata, '{}'::jsonb), '{billing_dunning}', 'true'::jsonb),
                    '{billing_dunning_policy_version}',
                    to_jsonb(policy_version)
                ),
                updated_at = now()
            where id = sub.id;
            changed := changed + 1;
        end if;
    end loop;

    return changed;
end;
$$;

revoke execute on function public.suspend_overdue_subscriptions() from public, anon, authenticated;
grant execute on function public.suspend_overdue_subscriptions() to service_role;

-- ============================================================
-- 8. Recordatorios del cobro vencido: días 1, 3 y 5 (COB-15)
--    Mismo criterio que enqueue_billing_dunning_events: por umbral, una sola etapa vigente, idempotente.
-- ============================================================
create or replace function public.enqueue_one_time_charge_reminders(
    p_now timestamptz default now(),
    p_dry_run boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg jsonb := coalesce((select value from public.billing_settings where key = 'recurring_dunning'), '{}'::jsonb);
    features jsonb := coalesce((select value from public.billing_settings where key = 'billing_collection_features'), '{}'::jsonb);
    tz text := coalesce(cfg ->> 'timezone', 'America/Guayaquil');
    local_today date := (p_now at time zone tz)::date;
    notifications_enabled boolean := coalesce((features ->> 'notifications_enabled')::boolean, false);
    rec record;
    overdue_days integer;
    event_code text;
    recipient_email text;
    fallback_email text;
    candidate_count integer := 0;
    inserted_count integer := 0;
    row_count_value integer;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    for rec in
        select
            c.id as charge_id,
            c.organization_id,
            c.installment_number,
            c.total_usd,
            c.due_at,
            coalesce(bp.billing_email, owner.email) as email,
            owner.email as owner_email,
            case when bp.billing_email is not null then 'billing_profile' else 'company_owner' end as email_source
        from public.organization_one_time_charges c
        join public.organization_subscriptions s on s.organization_id = c.organization_id
        left join public.organization_billing_profiles bp on bp.organization_id = c.organization_id
        left join lateral (
            select up.email
            from public.organization_members om
            join public.user_profiles up on up.id = om.user_id
            where om.organization_id = c.organization_id
              and om.role = 'company_owner'
              and om.status = 'active'
            order by om.created_at
            limit 1
        ) owner on true
        where c.status = 'pending'
          and (c.dunning_paused_until is null or c.dunning_paused_until <= p_now)
          and s.status <> 'canceled'
    loop
        overdue_days := local_today - (rec.due_at at time zone tz)::date;
        if overdue_days < 1 then
            continue;
        end if;

        event_code := case
            when overdue_days >= 5 then 'onetime_overdue_d5'
            when overdue_days >= 3 then 'onetime_overdue_d3'
            else 'onetime_overdue_d1'
        end;

        recipient_email := nullif(trim(coalesce(rec.email, '')), '');
        fallback_email := nullif(trim(coalesce(rec.owner_email, '')), '');
        if recipient_email is null then
            continue;
        end if;
        candidate_count := candidate_count + 1;

        if not p_dry_run and notifications_enabled then
            insert into public.billing_notification_deliveries (
                organization_id, one_time_charge_id, cycle_due_at, event_code, template_code,
                recipient_email, fallback_email, recipient_source, scheduled_for,
                idempotency_key, payload
            )
            values (
                rec.organization_id,
                rec.charge_id,
                rec.due_at,
                event_code,
                'COB-15',
                recipient_email,
                fallback_email,
                rec.email_source,
                p_now,
                format('billing/%s/onetime/%s/%s/%s', rec.organization_id, rec.charge_id, event_code, lower(recipient_email)),
                jsonb_build_object(
                    'kind', 'one_time_charge',
                    'one_time_charge_id', rec.charge_id,
                    'installment_number', rec.installment_number,
                    'overdue_days', overdue_days,
                    'total_usd', rec.total_usd,
                    'due_at', rec.due_at
                )
            )
            on conflict (idempotency_key) do nothing;
            get diagnostics row_count_value = row_count;
            inserted_count := inserted_count + row_count_value;
        end if;
    end loop;

    return jsonb_build_object(
        'ok', true,
        'dryRun', p_dry_run or not notifications_enabled,
        'candidateCount', candidate_count,
        'queuedCount', inserted_count,
        'evaluatedAt', p_now
    );
end;
$$;

revoke execute on function public.enqueue_one_time_charge_reminders(timestamptz, boolean)
    from public, anon, authenticated;
grant execute on function public.enqueue_one_time_charge_reminders(timestamptz, boolean)
    to service_role;
