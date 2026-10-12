-- The human decision and its reason commit in the same transaction.
create table public.qualification_human_reasons (
    request_id uuid primary key references public.qualification_requests(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    actor_id uuid not null references auth.users(id),
    reason text not null check (char_length(trim(reason)) between 10 and 500),
    created_at timestamptz not null default now()
);
alter table public.qualification_human_reasons enable row level security;
grant all on public.qualification_human_reasons to service_role;

create or replace function public.record_human_qualification(
    p_request_id uuid, p_actor_id uuid, p_reason text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_result jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if char_length(trim(coalesce(p_reason, ''))) not between 10 and 500 then
        raise exception 'Reason must contain 10 to 500 characters' using errcode = '22023';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found then return jsonb_build_object('recorded', false, 'reason', 'request_not_found'); end if;
    if v_request.conversation_id !~ '^[0-9]+$' then
        return jsonb_build_object('recorded', false, 'reason', 'invalid_conversation');
    end if;
    if not exists (
        select 1 from public.qualification_billing_cutovers
        where organization_id = v_request.organization_id and effective_at <= now()
    ) then
        return jsonb_build_object('recorded', false, 'reason', 'new_rule_not_active');
    end if;
    if exists (
        select 1 from public.billing_qualified_leads
        where organization_id = v_request.organization_id
          and chatwoot_conversation_id = v_request.conversation_id::bigint
    ) or exists (
        select 1 from public.qualification_billing_events
        where organization_id = v_request.organization_id
          and conversation_id = v_request.conversation_id::bigint
    ) then
        return jsonb_build_object('recorded', false, 'reason', 'already_qualified');
    end if;
    v_result := public.record_qualification_billing_event(p_request_id, 'authorized_human', p_actor_id);
    if coalesce((v_result->>'recorded')::boolean, false) then
        insert into public.qualification_human_reasons
            (request_id, organization_id, actor_id, reason)
        values (p_request_id, v_request.organization_id, p_actor_id, trim(p_reason));
    end if;
    return v_result;
end $$;
revoke all on function public.record_human_qualification(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_human_qualification(uuid, uuid, text) to service_role;
