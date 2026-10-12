-- One randomly generated internal secret shared by n8n and the Edge runtime.
-- The value never appears in this repository or in a migration log.
do $$
begin
    if not exists (select 1 from vault.secrets where name = 'qualification_runtime_shared_secret') then
        perform vault.create_secret(
            replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
            'qualification_runtime_shared_secret',
            'Internal qualification runtime authentication between n8n and Supabase Edge'
        );
    end if;
end $$;

create or replace function public.get_qualification_runtime_secret()
returns text language plpgsql security definer set search_path = public, vault as $$
declare v_secret text;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    select decrypted_secret into v_secret from vault.decrypted_secrets
        where name = 'qualification_runtime_shared_secret';
    return v_secret;
end $$;
revoke all on function public.get_qualification_runtime_secret() from public, anon, authenticated;
grant execute on function public.get_qualification_runtime_secret() to service_role;
