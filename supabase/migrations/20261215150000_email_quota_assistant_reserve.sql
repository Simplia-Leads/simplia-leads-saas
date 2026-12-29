-- =============================================================================
-- Cupo del buzón: el asistente y las campañas lo comparten (2026-12-15)
-- Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §2
--
-- El mismo Gmail o Microsoft 365 envía las confirmaciones del asistente y las
-- campañas por correo, pero el cupo diario solo contaba las campañas. Ahora:
--
--   cupo para campañas = cupo diario del buzón
--                        - lo que las campañas (y sus pruebas) enviaron en 24 h
--                        - max(reserva del asistente, lo que el asistente consumió)
--
-- La reserva es un dato (`billing_settings.campaign_limits.email.assistantReserve`,
-- {percent, min}); lo que el asistente gasta por encima de ella le resta a las
-- campañas. El asistente NO tiene tope propio: nunca se frena por este cupo.
--
-- `claim_email_campaign_recipients` no cambia: lee `remainingToday` de
-- `email_campaign_readiness`, que ahora es el cupo de campañas. La firma de
-- `email_campaign_readiness(uuid) returns jsonb` tampoco cambia (solo suma campos).
-- =============================================================================

-- Aritmética pura del reparto, aparte para probarla sola (tests/features/emailQuotaAssistantReserve.test.mjs
-- la corre en PGlite contra su espejo `splitEmailQuota` de src/domain/campaigns/emailCampaignQuota.ts).
create or replace function public.email_campaign_quota_split(
    p_daily_cap integer,
    p_campaign_used integer,
    p_bookings integer,
    p_emails_per_booking integer,
    p_reserve_cfg jsonb
)
returns jsonb
language sql
immutable
as $$
    with p as (
        select
            greatest(0, coalesce(p_daily_cap, 0)) as cap,
            greatest(0, coalesce(p_campaign_used, 0)) as campaigns_used,
            greatest(0, coalesce(p_bookings, 0)) * greatest(0, coalesce(p_emails_per_booking, 0)) as assistant_used,
            least(100, public.email_campaign_cfg_int(coalesce(p_reserve_cfg, '{}'::jsonb), 'percent', 20)) as pct,
            public.email_campaign_cfg_int(coalesce(p_reserve_cfg, '{}'::jsonb), 'min', 10) as min_reserve
    ),
    r as (
        select p.*, least(p.cap, greatest(p.min_reserve, ceil(p.cap * p.pct / 100.0)::integer)) as reserve
        from p
    )
    select jsonb_build_object(
        'assistantUsed', r.assistant_used,
        'assistantReserve', r.reserve,
        'assistantHeld', least(r.cap, greatest(r.reserve, r.assistant_used)),
        'campaignsRemaining', greatest(0, r.cap - r.campaigns_used - least(r.cap, greatest(r.reserve, r.assistant_used)))
    )
    from r;
$$;

revoke all on function public.email_campaign_quota_split(integer, integer, integer, integer, jsonb) from public, anon;
grant execute on function public.email_campaign_quota_split(integer, integer, integer, integer, jsonb) to authenticated, service_role;

-- Datos: reserva del asistente (20 % del cupo del día, mínimo 10) y correos que manda cada reserva
-- (confirmación al cliente + aviso al negocio). Sin fila `email` (base vacía) la función usa los mismos valores.
update public.billing_settings
set value = jsonb_set(
    value, '{email}',
    (value -> 'email') || jsonb_build_object(
        'assistantReserve', jsonb_build_object('percent', 20, 'min', 10),
        'assistantEmailsPerBooking', 2
    )
)
where key = 'campaign_limits'
  and jsonb_typeof(value -> 'email') = 'object'
  and not ((value -> 'email') ? 'assistantReserve');

-- La estimación cuenta las reservas de las últimas 24 h por negocio.
create index if not exists scheduled_appointments_org_created_idx
    on public.scheduled_appointments (organization_id, created_at desc);

create or replace function public.email_campaign_readiness(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_provider text;
    v_integration text;
    v_secret_keys text[];
    v_meta jsonb;
    v_has_secrets boolean;
    v_connected boolean;
    v_mailbox text;
    v_tier text;
    v_cfg jsonb;
    v_tier_cfg jsonb;
    v_provider_limit integer;
    v_tier_cap integer;
    v_per_minute integer;
    v_run_seconds integer;
    v_tests_per_day integer;
    v_warmup jsonb;
    v_warmup_day integer;
    v_warmup_cap integer;
    v_daily_cap integer;
    v_sent integer;
    v_tests integer;
    v_bookings integer;
    v_per_booking integer;
    v_split jsonb;
    v_state public.organization_email_sending_state%rowtype;
    v_business text;
    v_blocked boolean;
begin
    if not (auth.role() = 'service_role' or auth.role() is null or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    -- Sin fila, todo cae a Google (igual que n8n: coalesce(..., 'google')).
    select coalesce(nullif(p.email_provider, ''), 'google') into v_provider
    from public.organization_integration_providers p
    where p.organization_id = p_organization_id;
    v_provider := coalesce(v_provider, 'google');
    v_integration := case when v_provider = 'microsoft' then 'microsoft_graph_oauth' else 'google_calendar_oauth' end;
    v_secret_keys := case when v_provider = 'microsoft'
        then array['microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token']
        else array['google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token']
    end;

    select ipi.metadata into v_meta
    from public.integration_project_ids ipi
    where ipi.organization_id = p_organization_id and ipi.integration = v_integration
    order by ipi.updated_at desc nulls last
    limit 1;

    select count(distinct s.secret_key) = cardinality(v_secret_keys) into v_has_secrets
    from public.organization_integration_secrets s
    where s.organization_id = p_organization_id and s.secret_key = any(v_secret_keys);

    v_connected := coalesce(v_meta ->> 'status', '') = 'connected' and coalesce(v_has_secrets, false);
    v_mailbox := nullif(lower(btrim(coalesce(v_meta ->> 'connectedMailbox', ''))), '');
    -- Sin cuenta conocida (Google conectado antes de pedir `openid email`) se asume
    -- el cupo más bajo: el de un Gmail gratuito.
    v_tier := case
        when v_provider = 'microsoft' then 'microsoft_365'
        when v_mailbox is null or split_part(v_mailbox, '@', 2) in ('gmail.com', 'googlemail.com') then 'gmail_consumer'
        else 'google_workspace'
    end;

    select coalesce(bs.value -> 'email', '{}'::jsonb) into v_cfg
    from public.billing_settings bs
    where bs.key = 'campaign_limits';
    v_cfg := coalesce(v_cfg, '{}'::jsonb);
    v_tier_cfg := coalesce(v_cfg -> 'tiers' -> v_tier, '{}'::jsonb);
    v_provider_limit := public.email_campaign_cfg_int(v_tier_cfg, 'providerDailyLimit',
        case v_tier when 'gmail_consumer' then 500 when 'google_workspace' then 2000 else 10000 end);
    v_tier_cap := public.email_campaign_cfg_int(v_tier_cfg, 'dailyCap',
        case v_tier when 'gmail_consumer' then 300 when 'google_workspace' then 1500 else 3000 end);
    -- Techo de 30/min: es el límite de envío por minuto de Exchange Online.
    v_per_minute := least(30, greatest(1, public.email_campaign_cfg_int(v_tier_cfg, 'perMinute',
        case v_tier when 'gmail_consumer' then 15 else 20 end)));
    v_run_seconds := least(100, greatest(30, public.email_campaign_cfg_int(v_cfg, 'runSeconds', 90)));
    v_tests_per_day := public.email_campaign_cfg_int(v_cfg, 'testEmailsPerDay', 10);
    v_warmup := case
        when jsonb_typeof(v_cfg -> 'warmup') = 'array' then v_cfg -> 'warmup'
        else '[50, 100, 200, 400, 800]'::jsonb
    end;

    select * into v_state from public.organization_email_sending_state st where st.organization_id = p_organization_id;
    v_warmup_day := case
        when v_state.first_campaign_send_at is null then 1
        else floor(extract(epoch from (now() - v_state.first_campaign_send_at)) / 86400)::integer + 1
    end;
    v_warmup_cap := case
        when v_warmup_day <= jsonb_array_length(v_warmup) and coalesce(v_warmup ->> (v_warmup_day - 1), '') ~ '^[0-9]{1,9}$'
            then (v_warmup ->> (v_warmup_day - 1))::integer
        else null
    end;
    v_daily_cap := case when v_warmup_cap is null then v_tier_cap else least(v_tier_cap, v_warmup_cap) end;

    -- Enviados y reclamados en 24 h (ventana móvil, como la de Google y Microsoft).
    select count(*) into v_sent
    from public.campaign_recipients r
    where r.organization_id = p_organization_id
      and r.email is not null
      and ((r.status = 'sent' and r.sent_at > now() - interval '24 hours')
           or (r.status = 'claimed' and r.claimed_at > now() - interval '24 hours'));

    select count(*) into v_tests
    from public.campaign_email_test_sends t
    where t.organization_id = p_organization_id and t.sent_at > now() - interval '24 hours';

    -- El asistente envía desde ESTE mismo buzón (confirmación al cliente y aviso al negocio al guardar una reserva)
    -- y no deja registro de cada envío: se estima con las reservas que guardó en 24 h por los correos que cada una
    -- manda (`assistantEmailsPerBooking`). Ver docs/campaigns/CAMPANAS_POR_CORREO.md §2.
    v_per_booking := least(10, greatest(1, public.email_campaign_cfg_int(v_cfg, 'assistantEmailsPerBooking', 2)));
    select count(*) into v_bookings
    from public.scheduled_appointments a
    where a.organization_id = p_organization_id and a.created_at > now() - interval '24 hours';
    v_split := public.email_campaign_quota_split(v_daily_cap, v_sent + v_tests, v_bookings, v_per_booking, v_cfg -> 'assistantReserve');

    select o.name into v_business from public.organizations o where o.id = p_organization_id;
    v_blocked := v_state.blocked_until is not null and v_state.blocked_until > now();

    return jsonb_build_object(
        'planTier', public.organization_plan_tier(p_organization_id),
        'businessName', coalesce(v_business, ''),
        'provider', v_provider,
        'connected', v_connected,
        'mailbox', v_mailbox,
        'tier', v_tier,
        'providerDailyLimit', v_provider_limit,
        'tierDailyCap', v_tier_cap,
        'warmupDay', v_warmup_day,
        'warmupCap', v_warmup_cap,
        'warmupSchedule', v_warmup,
        'dailyCap', v_daily_cap,
        'sentLast24h', v_sent + v_tests,
        -- Lo que le queda a las CAMPAÑAS (el claim y la estimación de entrega leen este campo).
        'remainingToday', (v_split ->> 'campaignsRemaining')::integer,
        'assistantBookings24h', v_bookings,
        'assistantEmailsPerBooking', v_per_booking,
        'assistantUsed', (v_split ->> 'assistantUsed')::integer,
        'assistantReserve', (v_split ->> 'assistantReserve')::integer,
        'assistantHeld', (v_split ->> 'assistantHeld')::integer,
        'perMinute', v_per_minute,
        'perRun', greatest(1, floor(v_per_minute * v_run_seconds / 60.0)::integer),
        'testEmailsToday', v_tests,
        'testEmailsPerDay', v_tests_per_day,
        'blockedUntil', case when v_blocked then v_state.blocked_until else null end,
        'blockReason', case when v_blocked then v_state.block_reason else null end,
        'lastError', v_state.last_error,
        'lastErrorAt', v_state.last_error_at,
        'firstCampaignSendAt', v_state.first_campaign_send_at
    );
end;
$$;

revoke all on function public.email_campaign_readiness(uuid) from public, anon;
grant execute on function public.email_campaign_readiness(uuid) to authenticated, service_role;
