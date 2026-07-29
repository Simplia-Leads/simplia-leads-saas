-- SL-PMO-007 — Cobranzas recurrentes v2.
--
-- Objetivos:
--   * Cadencia oficial America/Guayaquil: D-7, D-3, D-1, D0, D+1, D+3, D+5,
--     suspensión D+8, escalamiento interno D+15 y revisión manual D+30.
--   * Outbox durable y auditable para correo (organization_billing_periods.reminders_sent queda legacy).
--   * Pausas de cobranza, casos internos e intentos PayPhone auditables.
--   * Las facturas abiertas antes de esta migración conservan política v1; las nuevas usan v2.
--   * PayPhone mensual/tokenizado queda preparado, pero desactivado por feature flags.

-- ============================================================
-- 1. Política versionada y feature flags
-- ============================================================

insert into public.billing_settings (key, value, is_public)
values (
    'recurring_dunning',
    jsonb_build_object(
        'policy_version', 2,
        'timezone', 'America/Guayaquil',
        'send_local_time', '08:00',
        'preventive_days_before', jsonb_build_array(7, 3, 1),
        'due_day', 0,
        'collection_days_after', jsonb_build_array(1, 3, 5),
        'past_due_after_days', 1,
        'suspend_after_days', 8,
        'escalate_after_days', 15,
        'cancellation_review_after_days', 30,
        'requires_information_grace_hours', 48,
        'rejected_correction_grace_hours', 24,
        'legacy_policy', jsonb_build_object(
            'past_due_after_days', 5,
            'suspend_after_days', 15,
            'reminder_days', jsonb_build_array(0, 3, 7, 12)
        ),
        'activated_at', now()
    ),
    false
)
on conflict (key) do update
set value = excluded.value,
    is_public = false,
    updated_at = now();

insert into public.billing_settings (key, value, is_public)
values (
    'billing_collection_features',
    jsonb_build_object(
        'notifications_enabled', false,
        'suspension_v2_enabled', false,
        'inbound_proof_enabled', false,
        'payphone_single_charge_enabled', false,
        'payphone_tokenized_enabled', false,
        'dry_run', true
    ),
    false
)
on conflict (key) do nothing;

-- Los períodos ya abiertos quedan explícitamente en v1. Los inserts posteriores toman v2.
alter table public.organization_billing_periods
    add column if not exists dunning_policy_version integer;

update public.organization_billing_periods
set dunning_policy_version = 1
where dunning_policy_version is null;

alter table public.organization_billing_periods
    alter column dunning_policy_version set default 2,
    alter column dunning_policy_version set not null;

alter table public.organization_billing_periods
    drop constraint if exists organization_billing_periods_dunning_policy_version_check;
alter table public.organization_billing_periods
    add constraint organization_billing_periods_dunning_policy_version_check
    check (dunning_policy_version in (1, 2));

-- Nuevo límite acordado: hasta 10 MB por archivo. El límite total de 20 MB y máximo
-- cinco archivos se aplica de forma transaccional en payments-onboarding-api/inbound.
alter table public.payment_proofs
    drop constraint if exists payment_proofs_file_size_bytes_check;
alter table public.payment_proofs
    add constraint payment_proofs_file_size_bytes_check
    check (file_size_bytes > 0 and file_size_bytes <= 10485760);

-- ============================================================
-- 2. Outbox, inbound, pausas, casos e intentos
-- ============================================================

create table if not exists public.billing_notification_deliveries (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    billing_period_id uuid references public.organization_billing_periods(id) on delete cascade,
    cycle_due_at timestamptz not null,
    event_code text not null,
    template_code text not null,
    template_version integer not null default 1 check (template_version > 0),
    channel text not null default 'email' check (channel = 'email'),
    recipient_email text not null,
    fallback_email text,
    recipient_source text not null default 'billing_profile'
        check (recipient_source in ('billing_profile', 'company_owner', 'fallback')),
    payment_rail text not null default 'manual_bank'
        check (payment_rail in ('manual_bank', 'payphone_single', 'payphone_tokenized')),
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'sent', 'delivered', 'bounced', 'complained', 'failed', 'suppressed')),
    scheduled_for timestamptz not null default now(),
    next_attempt_at timestamptz,
    attempt_count integer not null default 0 check (attempt_count >= 0),
    locked_at timestamptz,
    resend_email_id text,
    provider_event_id text,
    idempotency_key text not null unique,
    reply_token_hash text,
    reply_token_expires_at timestamptz,
    subject text,
    payload jsonb not null default '{}'::jsonb,
    last_error text,
    sent_at timestamptz,
    delivered_at timestamptz,
    bounced_at timestamptz,
    complained_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists billing_notification_queue_idx
    on public.billing_notification_deliveries(status, coalesce(next_attempt_at, scheduled_for), created_at)
    where status in ('queued', 'failed', 'processing');
create index if not exists billing_notification_org_idx
    on public.billing_notification_deliveries(organization_id, cycle_due_at desc);
create unique index if not exists billing_notification_event_recipient_uidx
    on public.billing_notification_deliveries(
        organization_id,
        cycle_due_at,
        event_code,
        lower(recipient_email)
    );
create index if not exists billing_notification_provider_idx
    on public.billing_notification_deliveries(resend_email_id)
    where resend_email_id is not null;

alter table public.billing_notification_deliveries enable row level security;
drop policy if exists billing_notification_member_read on public.billing_notification_deliveries;
create policy billing_notification_member_read on public.billing_notification_deliveries
    for select to authenticated
    using (
        public.has_organization_role(
            organization_id,
            array['company_owner', 'company_admin']::public.app_role[]
        )
        or public.check_is_platform_admin()
    );
grant select on public.billing_notification_deliveries to authenticated;
grant all on public.billing_notification_deliveries to service_role;

drop trigger if exists update_billing_notification_deliveries_updated_at
    on public.billing_notification_deliveries;
create trigger update_billing_notification_deliveries_updated_at
    before update on public.billing_notification_deliveries
    for each row execute function public.update_updated_at();

create table if not exists public.billing_inbound_messages (
    id uuid primary key default gen_random_uuid(),
    provider text not null default 'resend' check (provider = 'resend'),
    provider_event_id text not null unique,
    provider_email_id text not null,
    message_id text,
    organization_id uuid references public.organizations(id) on delete cascade,
    billing_period_id uuid references public.organization_billing_periods(id) on delete cascade,
    notification_delivery_id uuid references public.billing_notification_deliveries(id) on delete set null,
    payment_intent_id uuid references public.payment_intents(id) on delete set null,
    sender_email text,
    recipient_email text,
    subject text,
    attachment_count integer not null default 0 check (attachment_count >= 0 and attachment_count <= 5),
    total_attachment_bytes integer not null default 0 check (total_attachment_bytes >= 0 and total_attachment_bytes <= 20971520),
    content_hash text,
    status text not null default 'received'
        check (status in ('received', 'processing', 'processed', 'duplicate', 'no_attachment', 'quarantined', 'rejected', 'error')),
    error_message text,
    metadata jsonb not null default '{}'::jsonb,
    received_at timestamptz not null default now(),
    processed_at timestamptz,
    created_at timestamptz not null default now()
);

create unique index if not exists billing_inbound_message_id_uidx
    on public.billing_inbound_messages(message_id)
    where message_id is not null;
create unique index if not exists billing_inbound_content_hash_uidx
    on public.billing_inbound_messages(content_hash)
    where content_hash is not null and status = 'processed';
create index if not exists billing_inbound_org_idx
    on public.billing_inbound_messages(organization_id, received_at desc);

alter table public.billing_inbound_messages enable row level security;
drop policy if exists billing_inbound_admin_read on public.billing_inbound_messages;
create policy billing_inbound_admin_read on public.billing_inbound_messages
    for select to authenticated
    using (public.check_is_platform_admin());
grant select on public.billing_inbound_messages to authenticated;
grant all on public.billing_inbound_messages to service_role;

create table if not exists public.billing_dunning_holds (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    billing_period_id uuid not null references public.organization_billing_periods(id) on delete cascade,
    hold_type text not null
        check (hold_type in ('proof_pending', 'requires_information', 'rejected_correction', 'manual_admin')),
    status text not null default 'active' check (status in ('active', 'released', 'expired')),
    reason text not null check (char_length(trim(reason)) between 3 and 1000),
    starts_at timestamptz not null default now(),
    expires_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    released_at timestamptz,
    released_by uuid references auth.users(id) on delete set null,
    release_reason text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint billing_manual_hold_expiry_check check (
        hold_type <> 'manual_admin'
        or (
            expires_at is not null
            and expires_at > starts_at
            and expires_at <= starts_at + interval '30 days'
        )
    )
);

create unique index if not exists billing_dunning_holds_active_uidx
    on public.billing_dunning_holds(billing_period_id, hold_type)
    where status = 'active';
create index if not exists billing_dunning_holds_lookup_idx
    on public.billing_dunning_holds(billing_period_id, status, expires_at);

alter table public.billing_dunning_holds enable row level security;
drop policy if exists billing_dunning_holds_member_read on public.billing_dunning_holds;
create policy billing_dunning_holds_member_read on public.billing_dunning_holds
    for select to authenticated
    using (
        public.has_organization_role(
            organization_id,
            array['company_owner', 'company_admin']::public.app_role[]
        )
        or public.check_is_platform_admin()
    );
grant select on public.billing_dunning_holds to authenticated;
grant all on public.billing_dunning_holds to service_role;

drop trigger if exists update_billing_dunning_holds_updated_at on public.billing_dunning_holds;
create trigger update_billing_dunning_holds_updated_at
    before update on public.billing_dunning_holds
    for each row execute function public.update_updated_at();

create table if not exists public.billing_collection_cases (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    billing_period_id uuid not null references public.organization_billing_periods(id) on delete cascade,
    stage text not null check (stage in ('escalation_d15', 'cancellation_review_d30', 'recipient_missing', 'delivery_failed')),
    status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'dismissed')),
    priority text not null default 'high' check (priority in ('normal', 'high', 'urgent')),
    assigned_to uuid references auth.users(id) on delete set null,
    next_action_at timestamptz,
    resolution text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    resolved_at timestamptz,
    unique (billing_period_id, stage)
);

create index if not exists billing_collection_cases_queue_idx
    on public.billing_collection_cases(status, priority, next_action_at, created_at);

alter table public.billing_collection_cases enable row level security;
drop policy if exists billing_collection_cases_admin_all on public.billing_collection_cases;
create policy billing_collection_cases_admin_all on public.billing_collection_cases
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());
grant select, insert, update on public.billing_collection_cases to authenticated;
grant all on public.billing_collection_cases to service_role;

drop trigger if exists update_billing_collection_cases_updated_at on public.billing_collection_cases;
create trigger update_billing_collection_cases_updated_at
    before update on public.billing_collection_cases
    for each row execute function public.update_updated_at();

create table if not exists public.billing_collection_case_notes (
    id uuid primary key default gen_random_uuid(),
    collection_case_id uuid not null references public.billing_collection_cases(id) on delete cascade,
    author_id uuid references auth.users(id) on delete set null,
    note text not null check (char_length(trim(note)) between 3 and 2000),
    created_at timestamptz not null default now()
);
create index if not exists billing_collection_case_notes_case_idx
    on public.billing_collection_case_notes(collection_case_id, created_at desc);
alter table public.billing_collection_case_notes enable row level security;
drop policy if exists billing_collection_case_notes_admin_all on public.billing_collection_case_notes;
create policy billing_collection_case_notes_admin_all on public.billing_collection_case_notes
    for all to authenticated
    using (public.check_is_platform_admin())
    with check (public.check_is_platform_admin());
grant select, insert on public.billing_collection_case_notes to authenticated;
grant all on public.billing_collection_case_notes to service_role;

create table if not exists public.billing_charge_attempts (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    billing_period_id uuid not null references public.organization_billing_periods(id) on delete cascade,
    payment_intent_id uuid not null references public.payment_intents(id) on delete cascade,
    attempt_number integer not null check (attempt_number between 0 and 3),
    scheduled_for timestamptz not null,
    executed_at timestamptz,
    result text not null default 'scheduled'
        check (result in ('scheduled', 'processing', 'succeeded', 'declined', 'error', 'canceled')),
    failure_class text check (failure_class is null or failure_class in ('soft', 'hard', 'unknown')),
    provider_code text,
    provider_reference text,
    error_message text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (billing_period_id, attempt_number)
);

create index if not exists billing_charge_attempts_due_idx
    on public.billing_charge_attempts(result, scheduled_for)
    where result = 'scheduled';

alter table public.billing_charge_attempts enable row level security;
drop policy if exists billing_charge_attempts_member_read on public.billing_charge_attempts;
create policy billing_charge_attempts_member_read on public.billing_charge_attempts
    for select to authenticated
    using (
        public.has_organization_role(
            organization_id,
            array['company_owner', 'company_admin']::public.app_role[]
        )
        or public.check_is_platform_admin()
    );
grant select on public.billing_charge_attempts to authenticated;
grant all on public.billing_charge_attempts to service_role;

drop trigger if exists update_billing_charge_attempts_updated_at on public.billing_charge_attempts;
create trigger update_billing_charge_attempts_updated_at
    before update on public.billing_charge_attempts
    for each row execute function public.update_updated_at();

-- Barreras de idempotencia financiera. Un mismo intento puede tener varias
-- revisiones informativas/rechazadas, pero una sola aprobación definitiva; un
-- pago o período sólo puede originar un documento tributario.
create unique index if not exists payment_reviews_one_approval_uidx
    on public.payment_reviews(payment_intent_id)
    where review_status = 'approved';
create unique index if not exists tax_documents_payment_intent_uidx
    on public.tax_documents(payment_intent_id)
    where payment_intent_id is not null;
create unique index if not exists tax_documents_billing_period_uidx
    on public.tax_documents(billing_period_id)
    where billing_period_id is not null;
create unique index if not exists payment_intents_one_open_recurring_uidx
    on public.payment_intents(billing_period_id)
    where billing_period_id is not null
      and status in (
          'created', 'awaiting_payment', 'proof_uploaded', 'pending_review',
          'requires_information', 'rejected'
      );

-- ============================================================
-- 3. Helpers atómicos para outbox, pausa y automatización
-- ============================================================

create or replace function public.billing_has_active_hold(
    p_billing_period_id uuid,
    p_now timestamptz default now()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.billing_dunning_holds h
        where h.billing_period_id = p_billing_period_id
          and h.status = 'active'
          and (h.expires_at is null or h.expires_at > p_now)
    );
$$;

revoke execute on function public.billing_has_active_hold(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.billing_has_active_hold(uuid, timestamptz) to service_role;

create or replace function public.claim_billing_notification_deliveries(
    p_limit integer default 25,
    p_now timestamptz default now()
)
returns setof public.billing_notification_deliveries
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Recupera claims abandonados sin crear otro correo.
    update public.billing_notification_deliveries
    set status = 'failed',
        locked_at = null,
        next_attempt_at = p_now,
        last_error = coalesce(last_error, 'Claim expirado; reintento seguro.')
    where status = 'processing'
      and locked_at < p_now - interval '15 minutes';

    return query
    with due as (
        select d.id
        from public.billing_notification_deliveries d
        where d.status in ('queued', 'failed')
          and coalesce(d.next_attempt_at, d.scheduled_for) <= p_now
          and d.attempt_count < 5
        order by coalesce(d.next_attempt_at, d.scheduled_for), d.created_at
        for update skip locked
        limit greatest(1, least(coalesce(p_limit, 25), 100))
    )
    update public.billing_notification_deliveries d
    set status = 'processing',
        locked_at = p_now,
        attempt_count = d.attempt_count + 1,
        updated_at = p_now
    from due
    where d.id = due.id
    returning d.*;
end;
$$;

revoke execute on function public.claim_billing_notification_deliveries(integer, timestamptz)
    from public, anon, authenticated;
grant execute on function public.claim_billing_notification_deliveries(integer, timestamptz)
    to service_role;

create or replace function public.can_run_organization_automation(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((
        select s.status in ('active', 'past_due')
        from public.organization_subscriptions s
        where s.organization_id = p_organization_id
    ), false);
$$;

revoke execute on function public.can_run_organization_automation(uuid) from public, anon, authenticated;
grant execute on function public.can_run_organization_automation(uuid) to service_role;

create or replace function public.register_payment_proof(
    p_payment_intent_id uuid,
    p_checkout_intent_id uuid,
    p_organization_id uuid,
    p_storage_path text,
    p_original_file_name text,
    p_content_type text,
    p_file_size_bytes integer,
    p_amount_declared_usd numeric default null,
    p_transfer_date date default null,
    p_source_bank text default null,
    p_transfer_reference text default null,
    p_comment text default null,
    p_status text default 'uploaded',
    p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    proof_count integer;
    proof_bytes bigint;
    proof_id uuid;
begin
    -- Serializa todas las cargas del mismo intento. El archivo ya fue subido al
    -- bucket; el caller debe borrarlo si esta función rechaza el registro.
    perform 1
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if not found then
        raise exception 'El intento de pago no existe.';
    end if;

    select count(*)::integer, coalesce(sum(file_size_bytes), 0)
    into proof_count, proof_bytes
    from public.payment_proofs
    where payment_intent_id = p_payment_intent_id;

    if proof_count >= 5 then
        raise exception 'Solo se permiten cinco comprobantes por intento.';
    end if;
    if p_file_size_bytes <= 0 or p_file_size_bytes > 10485760 then
        raise exception 'Cada comprobante debe pesar entre 1 byte y 10 MB.';
    end if;
    if proof_bytes + p_file_size_bytes > 20971520 then
        raise exception 'Los comprobantes no pueden superar 20 MB en total.';
    end if;

    insert into public.payment_proofs (
        payment_intent_id, checkout_intent_id, organization_id,
        storage_path, original_file_name, content_type, file_size_bytes,
        amount_declared_usd, transfer_date, source_bank, transfer_reference,
        comment, status, metadata
    )
    values (
        p_payment_intent_id, p_checkout_intent_id, p_organization_id,
        p_storage_path, p_original_file_name, p_content_type, p_file_size_bytes,
        p_amount_declared_usd, p_transfer_date, nullif(trim(p_source_bank), ''),
        nullif(trim(p_transfer_reference), ''), nullif(trim(p_comment), ''),
        p_status, coalesce(p_metadata, '{}'::jsonb)
    )
    returning id into proof_id;
    return proof_id;
end;
$$;

revoke execute on function public.register_payment_proof(
    uuid, uuid, uuid, text, text, text, integer, numeric, date, text, text, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.register_payment_proof(
    uuid, uuid, uuid, text, text, text, integer, numeric, date, text, text, text, text, jsonb
) to service_role;

create or replace function public.approve_recurring_billing_payment(
    p_payment_intent_id uuid,
    p_reviewer_user_id uuid default null,
    p_internal_comment text default null,
    p_source text default 'recurring_manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    payment_row public.payment_intents%rowtype;
    period_row public.organization_billing_periods%rowtype;
    subscription_row public.organization_subscriptions%rowtype;
    billing_profile_row public.organization_billing_profiles%rowtype;
    already_approved boolean := false;
    was_dunning_suspended boolean := false;
begin
    select * into payment_row
    from public.payment_intents
    where id = p_payment_intent_id
    for update;
    if payment_row.id is null or payment_row.billing_period_id is null then
        raise exception 'El intento no pertenece a un período recurrente.';
    end if;

    select * into period_row
    from public.organization_billing_periods
    where id = payment_row.billing_period_id
    for update;
    if period_row.id is null then
        raise exception 'El período recurrente no existe.';
    end if;

    select * into subscription_row
    from public.organization_subscriptions
    where organization_id = period_row.organization_id
    for update;
    was_dunning_suspended := coalesce(
        subscription_row.status = 'suspended'
        and coalesce((subscription_row.metadata ->> 'billing_dunning')::boolean, false),
        false
    );

    already_approved := payment_row.status = 'approved' or period_row.payment_status = 'paid';
    if not already_approved then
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

        update public.organization_billing_periods
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, p_reviewer_user_id),
            payment_note = coalesce(nullif(trim(p_internal_comment), ''), 'Pago recurrente aprobado por Simplia.')
        where id = period_row.id;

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

        update public.billing_dunning_holds
        set status = 'released',
            released_at = now(),
            released_by = p_reviewer_user_id,
            release_reason = 'Pago aprobado.'
        where billing_period_id = period_row.id
          and status = 'active';

        update public.billing_notification_deliveries
        set status = 'suppressed',
            locked_at = null,
            next_attempt_at = null,
            last_error = 'Suprimido porque el pago fue aprobado.'
        where billing_period_id = period_row.id
          and status in ('queued', 'processing', 'failed');

        update public.billing_charge_attempts
        set result = 'canceled',
            executed_at = coalesce(executed_at, now()),
            error_message = 'Pago confirmado por otra vía.'
        where billing_period_id = period_row.id
          and result in ('scheduled', 'processing');

        select * into billing_profile_row
        from public.organization_billing_profiles
        where organization_id = period_row.organization_id;

        if not exists (
            select 1 from public.tax_documents
            where billing_period_id = period_row.id
               or payment_intent_id = payment_row.id
        ) then
            insert into public.tax_documents (
                billing_period_id, payment_intent_id, organization_id, status,
                customer_ruc, customer_name, customer_email, customer_address,
                concept, subtotal_usd, tax_usd, total_usd, metadata
            )
            values (
                period_row.id, payment_row.id, period_row.organization_id, 'pending_issue',
                billing_profile_row.ruc, billing_profile_row.razon_social,
                billing_profile_row.billing_email, billing_profile_row.direccion,
                format('Mensualidad SimpliaLeads - Plan %s', period_row.plan_code),
                payment_row.amount_subtotal_usd, payment_row.tax_usd,
                payment_row.total_amount_usd,
                jsonb_build_object('source', p_source)
            );
        end if;
    end if;

    return jsonb_build_object(
        'ok', true,
        'alreadyApproved', already_approved,
        'organizationId', period_row.organization_id,
        'billingPeriodId', period_row.id,
        'cycleDueAt', period_row.period_end,
        'totalAmountUsd', period_row.total_amount_usd,
        'wasDunningSuspended', was_dunning_suspended
    );
end;
$$;

revoke execute on function public.approve_recurring_billing_payment(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.approve_recurring_billing_payment(uuid, uuid, text, text)
    to service_role;

-- ============================================================
-- 4. Encolado diario. No envía correos ni cambia estados.
-- ============================================================

create or replace function public.enqueue_billing_dunning_events(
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
    local_today date;
    notifications_enabled boolean;
    rec record;
    days_before integer;
    overdue_days integer;
    event_code text;
    template_code text;
    recipient_email text;
    fallback_email text;
    recipient_source text;
    candidate_count integer := 0;
    inserted_count integer := 0;
    case_count integer := 0;
    row_count_value integer;
begin
    local_today := (p_now at time zone tz)::date;
    notifications_enabled := coalesce((features ->> 'notifications_enabled')::boolean, false);

    -- Preventivos: no se envían si ya existe deuda abierta del negocio.
    for rec in
        select
            s.organization_id,
            s.next_renewal_at as cycle_due_at,
            s.current_period_start,
            p.code as plan_code,
            p.monthly_price_usd,
            p.included_qualified_leads,
            p.extra_lead_price_usd,
            p.included_whatsapp_messages,
            p.extra_whatsapp_message_price_usd,
            coalesce(bp.billing_email, owner.email) as email,
            owner.email as owner_email,
            case when bp.billing_email is not null then 'billing_profile' else 'company_owner' end as email_source,
            (
                select count(*)::integer
                from public.billing_qualified_leads bql
                where bql.organization_id = s.organization_id
                  and bql.first_qualified_at >= s.current_period_start
                  and bql.first_qualified_at < s.next_renewal_at
            ) as leads_count,
            public.count_whatsapp_messages(
                s.organization_id,
                s.current_period_start,
                least(s.next_renewal_at, p_now)
            ) as whatsapp_count
        from public.organization_subscriptions s
        join public.subscription_plans p on p.id = s.plan_id
        left join public.organization_billing_profiles bp on bp.organization_id = s.organization_id
        left join lateral (
            select up.email
            from public.organization_members om
            join public.user_profiles up on up.id = om.user_id
            where om.organization_id = s.organization_id
              and om.role = 'company_owner'
              and om.status = 'active'
            order by om.created_at
            limit 1
        ) owner on true
        where s.status = 'active'
          and not exists (
              select 1 from public.organization_billing_periods open_period
              where open_period.organization_id = s.organization_id
                and open_period.payment_status = 'pending'
          )
    loop
        days_before := ((rec.cycle_due_at at time zone tz)::date - local_today);
        if days_before not in (7, 3, 1) then
            continue;
        end if;

        candidate_count := candidate_count + 1;
        event_code := 'upcoming_d' || days_before::text;
        template_code := case days_before when 7 then 'COB-01' when 3 then 'COB-02' else 'COB-03' end;
        recipient_email := nullif(trim(coalesce(rec.email, '')), '');
        fallback_email := nullif(trim(coalesce(rec.owner_email, '')), '');
        recipient_source := coalesce(rec.email_source, 'fallback');

        if recipient_email is null then
            if not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, metadata
                )
                select rec.organization_id, period.id, 'recipient_missing', 'urgent',
                    jsonb_build_object('cycle_due_at', rec.cycle_due_at, 'event_code', event_code)
                from public.organization_billing_periods period
                where period.organization_id = rec.organization_id
                order by period.period_end desc
                limit 1
                on conflict (billing_period_id, stage) do nothing;
            end if;
            continue;
        end if;

        if not p_dry_run and notifications_enabled then
            insert into public.billing_notification_deliveries (
                organization_id, cycle_due_at, event_code, template_code,
                recipient_email, fallback_email, recipient_source, scheduled_for,
                idempotency_key, payload
            )
            values (
                rec.organization_id,
                rec.cycle_due_at,
                event_code,
                template_code,
                recipient_email,
                fallback_email,
                recipient_source,
                p_now,
                format('billing/%s/%s/%s/%s', rec.organization_id, rec.cycle_due_at::date, event_code, lower(recipient_email)),
                jsonb_build_object(
                    'policy_version', 2,
                    'is_estimate', true,
                    'estimate_cutoff_at', p_now,
                    'plan_code', rec.plan_code,
                    'leads_count', rec.leads_count,
                    'whatsapp_count', rec.whatsapp_count,
                    'estimated_amount_usd', round(
                        rec.monthly_price_usd
                        + greatest(0, rec.leads_count - rec.included_qualified_leads) * rec.extra_lead_price_usd
                        + greatest(0, rec.whatsapp_count - rec.included_whatsapp_messages) * rec.extra_whatsapp_message_price_usd,
                        2
                    )
                )
            )
            on conflict (idempotency_key) do nothing;
            get diagnostics row_count_value = row_count;
            inserted_count := inserted_count + row_count_value;
        end if;
    end loop;

    -- Vencidos: una sola comunicación consolidada por negocio, gobernada por el período
    -- impago más antiguo y detenida si ese período está bajo hold.
    for rec in
        select
            oldest.*,
            coalesce(bp.billing_email, owner.email) as email,
            owner.email as owner_email,
            case when bp.billing_email is not null then 'billing_profile' else 'company_owner' end as email_source,
            (
                select jsonb_agg(
                    jsonb_build_object(
                        'id', p2.id,
                        'period_start', p2.period_start,
                        'period_end', p2.period_end,
                        'plan_code', p2.plan_code,
                        'total_amount_usd', p2.total_amount_usd
                    )
                    order by p2.period_end
                )
                from public.organization_billing_periods p2
                where p2.organization_id = oldest.organization_id
                  and p2.payment_status = 'pending'
            ) as open_periods,
            (
                select coalesce(sum(p3.total_amount_usd), 0)
                from public.organization_billing_periods p3
                where p3.organization_id = oldest.organization_id
                  and p3.payment_status = 'pending'
            ) as outstanding_total_usd
        from (
            select distinct on (p.organization_id)
                p.id as billing_period_id,
                p.organization_id,
                p.period_start,
                p.period_end,
                p.plan_code,
                p.total_amount_usd,
                p.dunning_policy_version
            from public.organization_billing_periods p
            join public.organization_subscriptions s on s.organization_id = p.organization_id
            where p.payment_status = 'pending'
              and s.status <> 'canceled'
            order by p.organization_id, p.period_end asc
        ) oldest
        left join public.organization_billing_profiles bp on bp.organization_id = oldest.organization_id
        left join lateral (
            select up.email
            from public.organization_members om
            join public.user_profiles up on up.id = om.user_id
            where om.organization_id = oldest.organization_id
              and om.role = 'company_owner'
              and om.status = 'active'
            order by om.created_at
            limit 1
        ) owner on true
    loop
        overdue_days := greatest(0, local_today - (rec.period_end at time zone tz)::date);

        if public.billing_has_active_hold(rec.billing_period_id, p_now) then
            continue;
        end if;

        -- Política v1 sólo conserva su calendario previo hasta que el período se resuelva.
        if rec.dunning_policy_version = 1 then
            if overdue_days not in (0, 3, 7, 12) then
                continue;
            end if;
            event_code := 'legacy_overdue_d' || overdue_days::text;
            template_code := 'COB-L1';
        else
            -- Los casos usan umbral (no día exacto) para recuperarse de una
            -- indisponibilidad del cron sin perder el escalamiento.
            if overdue_days >= 15 and not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, next_action_at, metadata
                )
                values (
                    rec.organization_id, rec.billing_period_id, 'escalation_d15', 'high', p_now,
                    jsonb_build_object(
                        'overdue_days', overdue_days,
                        'outstanding_total_usd', rec.outstanding_total_usd,
                        'open_periods', rec.open_periods
                    )
                )
                on conflict (billing_period_id, stage) do nothing;
                get diagnostics row_count_value = row_count;
                case_count := case_count + row_count_value;
            end if;
            if overdue_days >= 30 and not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, next_action_at, metadata
                )
                values (
                    rec.organization_id, rec.billing_period_id, 'cancellation_review_d30', 'urgent', p_now,
                    jsonb_build_object(
                        'overdue_days', overdue_days,
                        'outstanding_total_usd', rec.outstanding_total_usd,
                        'open_periods', rec.open_periods
                    )
                )
                on conflict (billing_period_id, stage) do nothing;
                get diagnostics row_count_value = row_count;
                case_count := case_count + row_count_value;
            end if;

            -- Ventanas por etapa: si el cron estuvo caído el día exacto, se
            -- encola únicamente la etapa vigente (no todo el backlog).
            event_code := case
                when overdue_days >= 8 then 'suspended_d8'
                when overdue_days >= 5 then 'overdue_d5'
                when overdue_days >= 3 then 'overdue_d3'
                when overdue_days >= 1 then 'overdue_d1'
                else 'due_d0'
            end;
            template_code := case
                when overdue_days >= 8 then 'COB-08'
                when overdue_days >= 5 then 'COB-07'
                when overdue_days >= 3 then 'COB-06'
                when overdue_days >= 1 then 'COB-05'
                else 'COB-04'
            end;
        end if;

        candidate_count := candidate_count + 1;
        recipient_email := nullif(trim(coalesce(rec.email, '')), '');
        fallback_email := nullif(trim(coalesce(rec.owner_email, '')), '');
        recipient_source := coalesce(rec.email_source, 'fallback');

        if recipient_email is null then
            if not p_dry_run then
                insert into public.billing_collection_cases (
                    organization_id, billing_period_id, stage, priority, metadata
                )
                values (
                    rec.organization_id,
                    rec.billing_period_id,
                    'recipient_missing',
                    'urgent',
                    jsonb_build_object('event_code', event_code, 'overdue_days', overdue_days)
                )
                on conflict (billing_period_id, stage) do nothing;
            end if;
            continue;
        end if;

        if not p_dry_run and notifications_enabled then
            insert into public.billing_notification_deliveries (
                organization_id, billing_period_id, cycle_due_at, event_code, template_code,
                recipient_email, fallback_email, recipient_source, scheduled_for,
                idempotency_key, payload
            )
            values (
                rec.organization_id,
                rec.billing_period_id,
                rec.period_end,
                event_code,
                template_code,
                recipient_email,
                fallback_email,
                recipient_source,
                p_now,
                format('billing/%s/%s/%s/%s', rec.organization_id, rec.period_end::date, event_code, lower(recipient_email)),
                jsonb_build_object(
                    'policy_version', rec.dunning_policy_version,
                    'is_estimate', false,
                    'overdue_days', overdue_days,
                    'outstanding_total_usd', rec.outstanding_total_usd,
                    'open_periods', rec.open_periods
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
        'notificationsEnabled', notifications_enabled,
        'candidateCount', candidate_count,
        'queuedCount', inserted_count,
        'caseCount', case_count,
        'evaluatedAt', p_now,
        'timezone', tz
    );
end;
$$;

revoke execute on function public.enqueue_billing_dunning_events(timestamptz, boolean)
    from public, anon, authenticated;
grant execute on function public.enqueue_billing_dunning_events(timestamptz, boolean)
    to service_role;

-- ============================================================
-- 5. Suspensión/reconciliación: v1 preservada, v2 D+1/D+8 y holds.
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
    sub record;
    oldest_unpaid record;
    overdue_days integer;
    past_due_days integer;
    suspend_days integer;
    target_status text;
    rank_current integer;
    rank_target integer;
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

        if oldest_unpaid.id is null then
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

        if public.billing_has_active_hold(oldest_unpaid.id, now()) then
            continue;
        end if;

        overdue_days := greatest(
            0,
            (now() at time zone coalesce(cfg ->> 'timezone', 'America/Guayaquil'))::date
            - (oldest_unpaid.period_end at time zone coalesce(cfg ->> 'timezone', 'America/Guayaquil'))::date
        );

        if oldest_unpaid.dunning_policy_version = 1 or not v2_enabled then
            past_due_days := coalesce((cfg #>> '{legacy_policy,past_due_after_days}')::integer, 5);
            suspend_days := coalesce((cfg #>> '{legacy_policy,suspend_after_days}')::integer, 15);
        else
            past_due_days := coalesce((cfg ->> 'past_due_after_days')::integer, 1);
            suspend_days := coalesce((cfg ->> 'suspend_after_days')::integer, 8);
        end if;

        if overdue_days >= suspend_days then
            target_status := 'suspended';
        elsif overdue_days >= past_due_days then
            target_status := 'past_due';
        else
            target_status := 'active';
        end if;

        rank_current := case sub.status when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else 0 end;
        rank_target := case target_status when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else 0 end;

        if rank_target > rank_current then
            update public.organization_subscriptions
            set status = target_status,
                metadata = jsonb_set(
                    jsonb_set(coalesce(metadata, '{}'::jsonb), '{billing_dunning}', 'true'::jsonb),
                    '{billing_dunning_policy_version}',
                    to_jsonb(oldest_unpaid.dunning_policy_version)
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
