-- Los nombres de vault.secrets son únicos (secrets_name_idx). El nombre
-- 'org:<id>:<clave>' de la función original choca con cualquier secreto huérfano
-- que conserve ese nombre (p. ej. filas borradas sin su secreto), y el guardado
-- falla con un 23505 crudo. El nombre es solo una etiqueta: el vínculo real es
-- organization_integration_secrets.vault_secret_id, así que se añade un sufijo
-- único y el nombre deja de ser una restricción de negocio.
create or replace function public.set_organization_secret(
    p_organization_id uuid,
    p_secret_key text,
    p_secret_value text
)
returns void
language plpgsql
security definer
set search_path = public, vault
as $$
declare
    existing_vault_id uuid;
    new_vault_id uuid;
begin
    select vault_secret_id into existing_vault_id
    from public.organization_integration_secrets
    where organization_id = p_organization_id
      and secret_key = p_secret_key;

    if existing_vault_id is not null then
        perform vault.update_secret(existing_vault_id, p_secret_value);
    else
        new_vault_id := vault.create_secret(
            p_secret_value,
            concat('org:', p_organization_id, ':', p_secret_key, ':', gen_random_uuid())
        );

        insert into public.organization_integration_secrets (organization_id, secret_key, vault_secret_id)
        values (p_organization_id, p_secret_key, new_vault_id);
    end if;
end;
$$;
