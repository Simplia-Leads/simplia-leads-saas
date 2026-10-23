-- Durable Chatwoot -> n8n delivery.
--
-- A direct Chatwoot webhook is fire-and-forget: if n8n is publishing a new
-- workflow version at that instant, the customer message is lost. The signed
-- synchronization webhook already reaches Supabase and persists the event, so
-- it now also feeds this outbox. Delivery is attempted immediately and a cron
-- worker retries every minute until n8n accepts it.

alter table public.organization_chatwoot_accounts
    add column if not exists bot_delivery_mode text not null default 'direct'
        check (bot_delivery_mode in ('direct', 'durable'));

create table if not exists public.bot_event_deliveries (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_message_id bigint not null,
    chatwoot_conversation_id bigint,
    workflow_key text not null check (workflow_key in ('appointments', 'meetings')),
    payload jsonb not null,
    status text not null default 'pending'
        check (status in ('pending', 'processing', 'delivered')),
    attempts integer not null default 0,
    next_attempt_at timestamptz not null default now(),
    lease_until timestamptz,
    last_error text,
    last_http_status integer,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    delivered_at timestamptz,
    unique (organization_id, chatwoot_message_id, workflow_key)
);

create index if not exists bot_event_deliveries_due_idx
    on public.bot_event_deliveries(next_attempt_at, created_at)
    where status in ('pending', 'processing');

alter table public.bot_event_deliveries enable row level security;
revoke all on public.bot_event_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.bot_event_deliveries to service_role;

create or replace function public.claim_bot_event_deliveries(
    p_delivery_id uuid default null,
    p_limit integer default 10
)
returns setof public.bot_event_deliveries
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    return query
    with due as (
        select d.id
        from public.bot_event_deliveries d
        join public.organization_chatwoot_accounts oca
          on oca.organization_id = d.organization_id
         and oca.bot_delivery_mode = 'durable'
        where (p_delivery_id is null or d.id = p_delivery_id)
          and (
              (d.status = 'pending' and d.next_attempt_at <= now())
              or (d.status = 'processing' and d.lease_until < now())
          )
        order by d.created_at
        limit greatest(1, least(p_limit, 25))
        for update of d skip locked
    )
    update public.bot_event_deliveries d
       set status = 'processing',
           attempts = d.attempts + 1,
           lease_until = now() + interval '2 minutes',
           last_error = null,
           updated_at = now()
      from due
     where d.id = due.id
    returning d.*;
end;
$$;

revoke all on function public.claim_bot_event_deliveries(uuid, integer)
    from public, anon, authenticated;
grant execute on function public.claim_bot_event_deliveries(uuid, integer)
    to service_role;

select cron.schedule('bot-event-delivery-retry', '* * * * *', $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'chatwoot_sync_project_url') || '/functions/v1/bot-delivery-worker',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret
                from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
$$);

