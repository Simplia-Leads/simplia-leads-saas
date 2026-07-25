-- Delete tenant-owned rows before exclusive auth users. BRE and CW tables can
-- hold NO ACTION references to those users until the organization disappears.
create or replace function public.purge_organization_data(p_organization_id uuid)
returns text[]
language plpgsql
security definer
set search_path = public, cw, bre
as $function$
declare
    acc bigint;
    r record;
    candidate_user_ids uuid[] := '{}'::uuid[];
    storage_paths text[] := '{}'::text[];
begin
    if not exists (select 1 from public.organizations where id = p_organization_id) then
        raise exception 'La organización % no existe.', p_organization_id;
    end if;

    select chatwoot_account_id into acc
    from public.organization_chatwoot_accounts
    where organization_id = p_organization_id;

    select coalesce(array_agg(sd.storage_path), '{}'::text[]) into storage_paths
    from bre.source_documents sd
    join bre.projects p on p.id = sd.project_id
    where p.organization_id = p_organization_id
      and sd.storage_path is not null;

    select coalesce(array_agg(distinct om.user_id), '{}'::uuid[])
    into candidate_user_ids
    from public.organization_members om
    where om.organization_id = p_organization_id
      and not exists (
          select 1
          from public.organization_members other_membership
          where other_membership.user_id = om.user_id
            and other_membership.organization_id <> p_organization_id
      )
      and not exists (
          select 1
          from public.user_profiles up
          where up.id = om.user_id
            and up.role = 'platform_admin'
      );

    delete from public.n8n_error_logs
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.n8n_chat_histories
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.n8n_followups_sent
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);
    delete from public.scheduled_appointments
    where organization_id = p_organization_id
       or bre_project_id in (select id from bre.projects where organization_id = p_organization_id);

    if acc is not null then
        for r in
            select distinct c.table_name, c.column_name
            from information_schema.columns c
            join information_schema.tables t
              on t.table_schema = c.table_schema
             and t.table_name = c.table_name
            where c.table_schema = 'cw'
              and t.table_type = 'BASE TABLE'
              and c.column_name in ('chatwoot_account_id', 'account_id')
        loop
            execute format('delete from cw.%I where %I = $1', r.table_name, r.column_name) using acc;
        end loop;
    end if;

    for r in
        select distinct c.table_name
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema
         and t.table_name = c.table_name
        where c.table_schema = 'cw'
          and t.table_type = 'BASE TABLE'
          and c.column_name = 'organization_id'
    loop
        execute format('delete from cw.%I where organization_id = $1', r.table_name) using p_organization_id;
    end loop;

    delete from vault.secrets
    where name like 'org:' || p_organization_id::text || ':%';

    -- Cascades BRE/public tenant rows and removes memberships before auth.
    delete from public.organizations where id = p_organization_id;

    delete from auth.users target_user
    where target_user.id = any(candidate_user_ids)
      and not exists (
          select 1
          from public.organization_members remaining_membership
          where remaining_membership.user_id = target_user.id
      )
      and not exists (
          select 1
          from public.user_profiles up
          where up.id = target_user.id
            and up.role = 'platform_admin'
      );

    return storage_paths;
end;
$function$;

revoke execute on function public.purge_organization_data(uuid)
    from public, anon, authenticated;
grant execute on function public.purge_organization_data(uuid)
    to service_role;
