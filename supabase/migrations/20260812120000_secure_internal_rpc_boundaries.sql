-- Defense in depth for internal RPCs consumed by pg_cron, Edge Functions and
-- n8n's direct Postgres connection.
--
-- SECURITY DEFINER functions inherit EXECUTE for PUBLIC unless it is revoked.
-- In production that made internal contact destinations and service-hour data
-- callable with the public anon key. The PayPhone expiration function also had
-- anon/authenticated EXECUTE in the live ACL despite an older local REVOKE.
--
-- Direct database callers (pg_cron and the n8n Postgres credential) have no
-- PostgREST JWT, so auth.role() is NULL. Edge Functions use service_role. Both
-- paths remain allowed; anon/authenticated are rejected twice: by ACL and by
-- the function body.

create or replace function public.expire_stale_payphone_intents()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    canceled_count integer := 0;
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'expire_stale_payphone_intents is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    with expired as (
        update public.payment_intents
        set status = 'canceled',
            updated_at = now(),
            metadata = coalesce(metadata, '{}'::jsonb)
                       || jsonb_build_object('expired_by', 'system', 'expired_at', now())
        where provider = 'payphone'
          and status in ('created', 'awaiting_payment')
          and due_at is not null
          and due_at < now()
        returning id
    )
    select count(*) into canceled_count from expired;
    return canceled_count;
end $$;

create or replace function public.service_hours_open_at(
    p_project_id uuid,
    p_at timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
    v_row bre.service_hours%rowtype;
    v_local timestamp;
    v_dow integer;
    v_minutes integer;
    v_enabled boolean;
    v_start time;
    v_end time;
    v_start_minutes integer;
    v_end_minutes integer;
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'service_hours_open_at is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    select * into v_row from bre.service_hours where project_id = p_project_id;
    if not found then
        return true;
    end if;

    v_local := p_at at time zone coalesce(nullif(btrim(v_row.timezone), ''), 'America/Guayaquil');
    v_dow := extract(dow from v_local)::integer;
    v_minutes := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;

    case v_dow
        when 0 then v_enabled := v_row.sunday_enabled;    v_start := v_row.sunday_start;    v_end := v_row.sunday_end;
        when 1 then v_enabled := v_row.monday_enabled;    v_start := v_row.monday_start;    v_end := v_row.monday_end;
        when 2 then v_enabled := v_row.tuesday_enabled;   v_start := v_row.tuesday_start;   v_end := v_row.tuesday_end;
        when 3 then v_enabled := v_row.wednesday_enabled; v_start := v_row.wednesday_start; v_end := v_row.wednesday_end;
        when 4 then v_enabled := v_row.thursday_enabled;  v_start := v_row.thursday_start;  v_end := v_row.thursday_end;
        when 5 then v_enabled := v_row.friday_enabled;    v_start := v_row.friday_start;    v_end := v_row.friday_end;
        else        v_enabled := v_row.saturday_enabled;  v_start := v_row.saturday_start;  v_end := v_row.saturday_end;
    end case;

    if not coalesce(v_enabled, false) or v_start is null or v_end is null then
        return false;
    end if;

    v_start_minutes := extract(hour from v_start)::integer * 60 + extract(minute from v_start)::integer;
    v_end_minutes := extract(hour from v_end)::integer * 60 + extract(minute from v_end)::integer;

    if v_start_minutes <= v_end_minutes then
        return v_minutes >= v_start_minutes and v_minutes < v_end_minutes;
    end if;
    return v_minutes >= v_start_minutes or v_minutes < v_end_minutes;
end;
$function$;

create or replace function public.n8n_alert_targets()
returns table (emails text, whatsapp_numbers text[], configured boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'n8n_alert_targets is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    return query
    select
        coalesce(
            nullif(string_agg(r.destination, ',') filter (where r.channel = 'email'), ''),
            'justin.gomezcoello@simpliaconsulting.com'
        ) as emails,
        coalesce(
            array_agg(r.destination) filter (where r.channel = 'whatsapp'),
            array['+593980267544']::text[]
        ) as whatsapp_numbers,
        count(*) filter (where r.enabled) > 0 as configured
    from public.n8n_alert_recipients r
    where r.enabled;
end;
$function$;

-- Remove both the implicit PUBLIC privilege and any explicit grants recorded
-- for PostgREST roles in the live database. Re-grant only the backend role.
revoke all on function public.expire_stale_payphone_intents() from public, anon, authenticated;
revoke all on function public.service_hours_open_at(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.n8n_alert_targets() from public, anon, authenticated;
revoke all on function public.claim_due_followups(integer) from public, anon, authenticated;
revoke all on function public.release_followup_claim(uuid, text, text) from public, anon, authenticated;

grant execute on function public.expire_stale_payphone_intents() to service_role;
grant execute on function public.service_hours_open_at(uuid, timestamptz) to service_role;
grant execute on function public.n8n_alert_targets() to service_role;
grant execute on function public.claim_due_followups(integer) to service_role;
grant execute on function public.release_followup_claim(uuid, text, text) to service_role;

comment on function public.n8n_alert_targets() is
    'Destinatarios internos de alertas n8n. Solo conexión Postgres directa o service_role; nunca anon/authenticated.';
comment on function public.service_hours_open_at(uuid, timestamptz) is
    'Espejo del horario del asistente para procesos internos. Solo conexión Postgres directa o service_role.';
comment on function public.expire_stale_payphone_intents() is
    'Cancela intents PayPhone vencidos. Solo pg_cron/conexión directa o service_role; nunca anon/authenticated.';
