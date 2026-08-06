-- Free trial: drop the tax-id requirement, promote email_fingerprint to the
-- anti-abuse uniqueness key, and add the two new layers (IP rate limit +
-- disposable-domain blocklist) that replace the RUC as the anti-abuse gate.
-- See docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md.
--
-- Must ship in the SAME push as 20260807120000_tax_id_expand.sql: the new
-- frontend stops sending a tax id to create_trial_registration, and
-- trial_registration_requests.ruc is `not null` today — miss this and every
-- trial signup fails the instant the frontend deploys.
--
-- The `ruc`/`ruc_fingerprint` columns on the trial tables are made nullable
-- here but DROPPED only in the PR-2 contract migration (20260808120000),
-- once the email-based flow has been verified live. Until then nothing
-- writes them, matching the documented "don't trust an unused nullable
-- column" lesson from bre.service_hours.weekday_enabled (see CLAUDE.md).

-- ============================================================
-- 1. Trial tables stop requiring a tax id.
-- ============================================================
alter table public.trial_registration_requests
    drop constraint if exists trial_registration_requests_ruc_check;
alter table public.trial_registration_requests
    alter column ruc drop not null;
alter table public.trial_registration_requests
    alter column ruc_fingerprint drop not null;

alter table public.organization_trials
    drop constraint if exists organization_trials_ruc_check;
alter table public.organization_trials
    alter column ruc drop not null;
alter table public.organization_trials
    alter column ruc_fingerprint drop not null;

alter table public.trial_cleanup_events
    alter column ruc_fingerprint drop not null;

-- ============================================================
-- 2. email_fingerprint becomes THE anti-abuse key. Guard first: fail loudly
--    rather than silently collapsing rows if two existing registrations
--    somehow already share an email_fingerprint (they shouldn't — RUC was the
--    unique key until now — but this must never silently drop data).
-- ============================================================
do $$
declare
    v_dupes integer;
begin
    select count(*) - count(distinct email_fingerprint)
    into v_dupes
    from public.trial_identity_registry;

    if v_dupes > 0 then
        raise exception
            'trial_identity_registry: % filas colisionan por email_fingerprint. Resolver a mano antes de aplicar esta migración.',
            v_dupes;
    end if;
end $$;

alter table public.trial_identity_registry
    alter column email_fingerprint set not null;

create unique index if not exists trial_identity_registry_email_fp_uidx
    on public.trial_identity_registry(email_fingerprint);

alter table public.trial_identity_registry
    drop constraint if exists trial_identity_registry_ruc_fingerprint_key;
alter table public.trial_identity_registry
    alter column ruc_fingerprint drop not null;

-- ============================================================
-- 3. Attempt log — every attempt, including rejected ones. The existing
--    trial_registration_requests table only records SUCCESSFUL attempts (the
--    abuse pattern is "try 40 emails"), so it cannot back a rate limit.
-- ============================================================
create table if not exists public.trial_registration_attempts (
    id bigint generated always as identity primary key,
    ip_address inet,
    email_fingerprint text,
    email_domain text,
    outcome text not null check (outcome in (
        'accepted',
        'email_exists',
        'already_reserved',
        'disposable_domain',
        'ip_rate_limited',
        'turnstile_failed',
        'invalid_input',
        'disabled'
    )),
    user_agent text,
    details jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.trial_registration_attempts enable row level security;
grant all on public.trial_registration_attempts to service_role;

create index if not exists trial_registration_attempts_ip_idx
    on public.trial_registration_attempts(ip_address, created_at desc);
create index if not exists trial_registration_attempts_created_idx
    on public.trial_registration_attempts(created_at);

create or replace function public.trial_registration_ip_quota(p_ip text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_cfg jsonb;
    v_hour_count integer;
    v_day_count integer;
    v_ip inet;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede consultar la cuota por IP.';
    end if;

    begin
        v_ip := p_ip::inet;
    exception when others then
        -- Unparseable IP (e.g. a malformed proxy header): don't let a bad
        -- header value block a legitimate signup — the other two anti-abuse
        -- layers (email identity + disposable domain) still apply.
        return jsonb_build_object('allowed', true, 'reason', 'unparseable_ip');
    end;

    select value into v_cfg from public.billing_settings where key = 'free_trial';

    select count(*) into v_hour_count
    from public.trial_registration_attempts
    where ip_address = v_ip and created_at > now() - interval '1 hour';

    select count(*) into v_day_count
    from public.trial_registration_attempts
    where ip_address = v_ip and created_at > now() - interval '24 hours';

    return jsonb_build_object(
        'allowed',
            v_hour_count < coalesce((v_cfg ->> 'ip_max_per_hour')::integer, 3)
            and v_day_count < coalesce((v_cfg ->> 'ip_max_per_day')::integer, 5),
        'lastHour', v_hour_count,
        'lastDay', v_day_count
    );
end;
$$;

revoke execute on function public.trial_registration_ip_quota(text) from public, anon, authenticated;
grant execute on function public.trial_registration_ip_quota(text) to service_role;

-- ============================================================
-- 4. Config: disposable-domain blocklist (NOT public — publishing it hands an
--    abuser the map of what still works) + the free_trial settings gain the
--    Turnstile/rate-limit knobs. Effective blocklist at read time =
--    union(DISPOSABLE_DOMAIN_SEED in code, blocked_domains) - allowed_domains.
-- ============================================================
insert into public.billing_settings (key, value, is_public)
values (
    'trial_email_blocklist',
    '{
      "enabled": true,
      "block_subdomains": true,
      "blocked_domains": [
        "mailinator.com", "yopmail.com", "guerrillamail.com", "10minutemail.com",
        "temp-mail.org", "tempmail.com", "throwawaymail.com", "sharklasers.com",
        "getnada.com", "trashmail.com", "dispostable.com", "maildrop.cc",
        "fakeinbox.com", "mohmal.com", "moakt.com", "emailondeck.com",
        "tempr.email", "spamgourmet.com", "mytemp.email", "1secmail.com",
        "inboxkitten.com", "burnermail.io", "anonaddy.me", "simplelogin.io",
        "duck.com", "33mail.com", "spam4.me", "grr.la", "mailnesia.com",
        "tmpmail.net"
      ],
      "allowed_domains": []
    }'::jsonb,
    false
)
on conflict (key) do update
set value = excluded.value,
    is_public = false,
    updated_at = now();

update public.billing_settings
set value = value || '{
      "turnstile_required": false,
      "ip_max_per_hour": 3,
      "ip_max_per_day": 5,
      "attempt_retention_days": 30
    }'::jsonb,
    updated_at = now()
where key = 'free_trial';
