-- A handoff is a business event even when Chatwoot has no teams. Persist its
-- notification in the same transaction as the qualification turn.
alter table public.qualification_runtime_rollouts
    drop constraint if exists qualification_rollout_handoff_team_required;

create table public.qualification_handoff_offers (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    conversation_id text not null,
    message_id text not null,
    offered_at timestamptz not null default now(),
    primary key (organization_id, conversation_id)
);
alter table public.qualification_handoff_offers enable row level security;
grant all on public.qualification_handoff_offers to service_role;

create table public.qualification_handoff_notifications (
    request_id uuid primary key references public.qualification_requests(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    conversation_id text not null,
    reason text not null,
    status text not null default 'pending'
        check (status in ('pending', 'processing', 'sent', 'failed', 'no_recipient')),
    attempts integer not null default 0,
    next_attempt_at timestamptz not null default now(),
    lease_until timestamptz,
    last_error text,
    provider_message_id text,
    chatwoot_label_status text not null default 'pending'
        check (chatwoot_label_status in ('pending', 'processing', 'sent', 'failed')),
    chatwoot_label_attempts integer not null default 0,
    next_label_attempt_at timestamptz not null default now(),
    chatwoot_label_error text,
    created_at timestamptz not null default now(),
    sent_at timestamptz
);
create index qualification_handoff_notifications_due
    on public.qualification_handoff_notifications(next_attempt_at)
    where status in ('pending', 'failed', 'processing');
alter table public.qualification_handoff_notifications enable row level security;
grant all on public.qualification_handoff_notifications to service_role;

create or replace function public.queue_qualification_handoff()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_request public.qualification_requests%rowtype;
begin
    if new.action <> 'handoff' then return new; end if;
    select * into v_request from public.qualification_requests where id = new.request_id;
    insert into public.qualification_handoff_notifications
        (request_id, organization_id, conversation_id, reason)
    values (new.request_id, v_request.organization_id, v_request.conversation_id,
        case when new.node_key_before is null
            then 'El visitante solicitó atención de una persona del equipo.'
            else 'Una respuesta del filtro requiere seguimiento del equipo.' end)
    on conflict (request_id) do nothing;
    return new;
end $$;
create trigger queue_qualification_handoff_after_turn
after insert on public.qualification_turns for each row
execute function public.queue_qualification_handoff();

-- Recover the already committed handoff for Prodeseg Test conversation 7.
insert into public.qualification_handoff_notifications
    (request_id, organization_id, conversation_id, reason)
select r.id, r.organization_id, r.conversation_id,
    'El visitante pidió hablar con una persona del equipo.'
from public.qualification_requests r
where r.id = '5add7a03-b0ad-43c9-b9a4-1e55e4089899'
  and r.status = 'handoff'
on conflict (request_id) do nothing;

create or replace function public.claim_qualification_handoff_notifications(
    p_request_id uuid default null, p_limit integer default 10
) returns setof public.qualification_handoff_notifications
language plpgsql security definer set search_path = public as $$
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    return query
    with due as (
        select n.request_id from public.qualification_handoff_notifications n
        where (p_request_id is null or n.request_id = p_request_id)
          and (n.status in ('pending','failed') and n.next_attempt_at <= now()
               or n.status = 'processing' and n.lease_until < now())
        order by n.created_at limit greatest(1, least(p_limit, 25))
        for update skip locked
    )
    update public.qualification_handoff_notifications n
    set status = 'processing', attempts = n.attempts + 1,
        lease_until = now() + interval '2 minutes', last_error = null
    from due where n.request_id = due.request_id returning n.*;
end $$;
revoke all on function public.claim_qualification_handoff_notifications(uuid, integer)
    from public, anon, authenticated;
grant execute on function public.claim_qualification_handoff_notifications(uuid, integer) to service_role;

create or replace function public.claim_qualification_handoff_labels(
    p_request_id uuid default null, p_limit integer default 10
)
returns setof public.qualification_handoff_notifications
language plpgsql security definer set search_path = public as $$
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    return query
    with due as (
        select n.request_id from public.qualification_handoff_notifications n
        where n.status = 'sent'
          and (p_request_id is null or n.request_id = p_request_id)
          and n.chatwoot_label_status in ('pending','failed','processing')
          and n.next_label_attempt_at <= now()
        order by n.created_at limit greatest(1, least(p_limit, 25))
        for update skip locked
    )
    update public.qualification_handoff_notifications n
    set chatwoot_label_status = 'processing',
        chatwoot_label_attempts = n.chatwoot_label_attempts + 1,
        next_label_attempt_at = now() + interval '2 minutes'
    from due where n.request_id = due.request_id returning n.*;
end $$;
revoke all on function public.claim_qualification_handoff_labels(uuid, integer)
    from public, anon, authenticated;
grant execute on function public.claim_qualification_handoff_labels(uuid, integer) to service_role;

select cron.schedule('qualification-handoff-notifications', '*/2 * * * *', $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'chatwoot_sync_project_url') || '/functions/v1/qualification-handoff-dispatcher',
        headers := jsonb_build_object('Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret
                from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')),
        body := '{}'::jsonb, timeout_milliseconds := 60000
    ) as request_id;
$$);
