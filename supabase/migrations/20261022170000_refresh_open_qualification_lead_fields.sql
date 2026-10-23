-- Publishing a lead-field edit must reach conversations that are still open.
-- The qualifying tree remains frozen per request, so no visitor changes route
-- halfway through the funnel; only the still-pending lead-field policy is
-- refreshed. Closed requests remain immutable historical evidence.
create or replace function public.refresh_open_qualification_lead_fields(
    p_project_id uuid,
    p_prompt_version_id uuid
) returns integer
language plpgsql
security definer
set search_path = public, bre
as $$
declare
    v_fields jsonb;
    v_updated integer := 0;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;

    select lead_fields_snapshot
      into v_fields
      from bre.prompt_versions
     where id = p_prompt_version_id
       and project_id = p_project_id
       and status = 'published';

    if v_fields is null or jsonb_typeof(v_fields) <> 'array' then
        raise exception 'Published lead-fields snapshot not found' using errcode = '22023';
    end if;

    update public.qualification_requests
       set lead_fields_snapshot = v_fields
     where project_id = p_project_id
       and closed_at is null;

    get diagnostics v_updated = row_count;
    return v_updated;
end;
$$;

revoke all on function public.refresh_open_qualification_lead_fields(uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.refresh_open_qualification_lead_fields(uuid, uuid)
    to service_role;

-- One-time repair for conversations that were opened before this contract.
-- It makes the already-published title/configuration effective without asking
-- the business to publish a second time.
with latest_published as (
    select distinct on (project_id)
        project_id,
        lead_fields_snapshot
    from bre.prompt_versions
    where status = 'published'
      and lead_fields_snapshot is not null
      and jsonb_typeof(lead_fields_snapshot) = 'array'
    order by project_id, version_number desc
)
update public.qualification_requests as request
   set lead_fields_snapshot = published.lead_fields_snapshot
  from latest_published as published
 where request.project_id = published.project_id
   and request.closed_at is null;
