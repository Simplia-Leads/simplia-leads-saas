-- No organization changes billing rules merely by applying this migration.
-- Enable an organization only after its active tree has explicit, reviewed
-- outcomes and both booking workflows have passed observation testing.
create table public.qualification_billing_cutovers (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    effective_at timestamptz not null,
    reviewed_at timestamptz not null default now(),
    reviewed_by uuid references auth.users(id),
    notes text
);
alter table public.qualification_billing_cutovers enable row level security;
grant all on public.qualification_billing_cutovers to service_role;

create table public.qualification_billing_events (
    id bigint generated always as identity primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    request_id uuid not null references public.qualification_requests(id) on delete cascade,
    conversation_id bigint not null,
    cause text not null check (cause in ('qualified_branch', 'confirmed_booking_no_tree', 'authorized_human')),
    prompt_version_id uuid not null references bre.prompt_versions(id) on delete cascade,
    occurred_at timestamptz not null default now(),
    actor_id uuid references auth.users(id),
    evidence jsonb not null default '{}'::jsonb,
    unique (organization_id, conversation_id, cause, request_id)
);
create index qualification_billing_events_org_time
    on public.qualification_billing_events(organization_id, occurred_at);
alter table public.qualification_billing_events enable row level security;
grant all on public.qualification_billing_events to service_role;
grant usage, select on sequence public.qualification_billing_events_id_seq to service_role;

alter table public.billing_qualified_leads
    add column if not exists rule_source text not null default 'legacy_label',
    add column if not exists qualification_event_id bigint references public.qualification_billing_events(id);
alter table public.billing_qualified_leads
    add constraint billing_qualified_leads_rule_source_check
    check (rule_source in ('legacy_label', 'qualification_event'));

create or replace function public.record_qualification_billing_event(
    p_request_id uuid,
    p_cause text,
    p_actor_id uuid default null
) returns jsonb language plpgsql security definer set search_path = public, bre as $$
declare
    v_request public.qualification_requests%rowtype;
    v_event public.qualification_billing_events%rowtype;
    v_contactable boolean;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found or v_request.conversation_id !~ '^[0-9]+$' then
        return jsonb_build_object('recorded', false, 'reason', 'request_not_found');
    end if;
    select exists (
        select 1 from public.lead_request_values
        where request_id = p_request_id and field_key in ('email', 'phone')
    ) into v_contactable;
    if not v_contactable then
        return jsonb_build_object('recorded', false, 'reason', 'not_contactable');
    end if;
    if p_cause = 'qualified_branch' and v_request.status <> 'qualified' then
        return jsonb_build_object('recorded', false, 'reason', 'branch_not_qualified');
    elsif p_cause = 'confirmed_booking_no_tree' and (
        v_request.status <> 'reserved'
        or coalesce((v_request.tree_snapshot->'config'->>'enabled')::boolean, false)
    ) then
        return jsonb_build_object('recorded', false, 'reason', 'booking_not_confirmed');
    elsif p_cause = 'authorized_human' and (
        p_actor_id is null or not (
            exists (select 1 from public.organization_members m
                where m.organization_id = v_request.organization_id
                  and m.user_id = p_actor_id and m.status = 'active'
                  and m.role in ('company_owner', 'company_admin', 'project_admin', 'operator'))
            or exists (select 1 from public.user_profiles u
                where u.id = p_actor_id and u.role = 'platform_admin')
        )
    ) then
        return jsonb_build_object('recorded', false, 'reason', 'human_actor_required');
    elsif p_cause not in ('qualified_branch', 'confirmed_booking_no_tree', 'authorized_human') then
        raise exception 'Invalid qualification cause' using errcode = '22023';
    end if;
    insert into public.qualification_billing_events (
        organization_id, request_id, conversation_id, cause, prompt_version_id, actor_id,
        evidence
    ) values (
        v_request.organization_id, v_request.id, v_request.conversation_id::bigint,
        p_cause, v_request.prompt_version_id, p_actor_id,
        jsonb_build_object('requestRevision', v_request.revision, 'status', v_request.status)
    ) on conflict (organization_id, conversation_id, cause, request_id) do nothing
    returning * into v_event;
    return jsonb_build_object('recorded', v_event.id is not null,
        'alreadyRecorded', v_event.id is null);
end $$;

revoke all on function public.record_qualification_billing_event(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.record_qualification_billing_event(uuid, text, uuid) to service_role;

create or replace function public.confirm_qualification_booking(
    p_request_id uuid, p_external_booking_id text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_request public.qualification_requests%rowtype;
    v_gate jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if trim(coalesce(p_external_booking_id, '')) = '' then
        raise exception 'External booking id required' using errcode = '22023';
    end if;
    select * into v_request from public.qualification_requests where id = p_request_id for update;
    if not found then return jsonb_build_object('confirmed', false, 'reason', 'request_not_found'); end if;
    if v_request.status = 'reserved' and v_request.booking_external_id = p_external_booking_id then
        return jsonb_build_object('confirmed', true, 'duplicate', true);
    end if;
    v_gate := public.authorize_qualification_booking(p_request_id);
    if not coalesce((v_gate->>'allowed')::boolean, false) then
        return jsonb_build_object('confirmed', false, 'reason', v_gate->>'reason',
            'missingFields', v_gate->'missingFields');
    end if;
    update public.qualification_requests set status = 'reserved',
        booked_at = now(), booking_external_id = p_external_booking_id,
        closed_at = now()
    where id = p_request_id;
    if not coalesce((v_request.tree_snapshot->'config'->>'enabled')::boolean, false) then
        perform public.record_qualification_billing_event(p_request_id, 'confirmed_booking_no_tree');
    end if;
    return jsonb_build_object('confirmed', true, 'duplicate', false);
end $$;

revoke all on function public.confirm_qualification_booking(uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_qualification_booking(uuid, text) to service_role;

create or replace function public.run_qualified_leads_metering()
returns integer language plpgsql security definer set search_path to 'public', 'cw' as $$
declare inserted_count integer := 0;
begin
    with org_tags as (
        select oca.organization_id, oca.chatwoot_account_id,
            coalesce((select array_agg(tag)
                from jsonb_array_elements_text(dts.settings -> 'sqlTags') as tag),
                array['interesado', 'crear_confianza', 'crear_urgencia']) as sql_tags,
            cut.effective_at as cutover_at
        from public.organization_chatwoot_accounts oca
        left join cw.dashboard_tag_settings dts on dts.organization_id = oca.organization_id
        left join public.qualification_billing_cutovers cut on cut.organization_id = oca.organization_id
    ),
    legacy_first as (
        select ot.organization_id, ot.chatwoot_account_id, e.chatwoot_conversation_id,
            min(e.occurred_at) as first_qualified_at
        from cw.conversation_label_events_v2 e
        join cw.conversations_current_v2 c
            on c.organization_id = e.organization_id
           and c.chatwoot_conversation_id = e.chatwoot_conversation_id
        join org_tags ot on ot.organization_id = e.organization_id
        where (ot.cutover_at is null or e.occurred_at < ot.cutover_at)
          and (coalesce(e.added_labels, '{}'::text[]) && ot.sql_tags
               or (coalesce(e.next_labels, '{}'::text[]) && ot.sql_tags
                   and not (coalesce(e.previous_labels, '{}'::text[]) && ot.sql_tags)))
        group by 1, 2, 3
    ),
    explicit_first as (
        select distinct on (ev.organization_id, ev.conversation_id)
            ev.organization_id, ot.chatwoot_account_id,
            ev.conversation_id as chatwoot_conversation_id,
            ev.occurred_at as first_qualified_at, ev.id as qualification_event_id
        from public.qualification_billing_events ev
        join org_tags ot on ot.organization_id = ev.organization_id
        where ot.cutover_at is not null and ev.occurred_at >= ot.cutover_at
        order by ev.organization_id, ev.conversation_id, ev.occurred_at, ev.id
    ),
    candidates as (
        select organization_id, chatwoot_account_id, chatwoot_conversation_id,
            first_qualified_at, 'legacy_label'::text as rule_source,
            null::bigint as qualification_event_id from legacy_first
        union all
        select organization_id, chatwoot_account_id, chatwoot_conversation_id,
            first_qualified_at, 'qualification_event'::text, qualification_event_id from explicit_first
    )
    insert into public.billing_qualified_leads (
        organization_id, chatwoot_account_id, chatwoot_conversation_id,
        first_qualified_at, rule_source, qualification_event_id
    )
    select distinct on (organization_id, chatwoot_conversation_id)
        organization_id, chatwoot_account_id, chatwoot_conversation_id,
        first_qualified_at, rule_source, qualification_event_id
    from candidates
    order by organization_id, chatwoot_conversation_id, first_qualified_at
    on conflict (organization_id, chatwoot_conversation_id) do nothing;
    get diagnostics inserted_count = row_count;
    return inserted_count;
end $$;

create or replace function public.qualified_leads_rule_breakdown(
    p_organization_id uuid, p_from timestamptz, p_to timestamptz
) returns table(rule_source text, lead_count bigint)
language plpgsql stable security definer set search_path = public as $$
begin
    if auth.role() <> 'service_role'
        and not public.is_organization_member(p_organization_id)
        and not public.check_is_platform_admin() then
        raise exception 'Not authorized' using errcode = '42501';
    end if;
    return query select b.rule_source, count(*)::bigint
        from public.billing_qualified_leads b
        where b.organization_id = p_organization_id
          and b.first_qualified_at >= p_from and b.first_qualified_at < p_to
        group by b.rule_source;
end $$;

revoke all on function public.qualified_leads_rule_breakdown(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.qualified_leads_rule_breakdown(uuid, timestamptz, timestamptz) to authenticated, service_role;
