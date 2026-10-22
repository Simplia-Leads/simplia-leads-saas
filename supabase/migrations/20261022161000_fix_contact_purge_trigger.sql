-- La primera versión del trigger accedía a NEW.chatwoot_conversation_id aun
-- cuando corría sobre contacts_current_v2, donde esa columna no existe. Un
-- registro polimórfico de trigger resuelve sus campos en runtime, por lo que
-- el AND de SQL no evitaba el error. Leer el campo opcional desde JSONB hace
-- que la misma función sea válida para ambas tablas.
create or replace function cw.block_purged_contact_reingest()
returns trigger
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $$
declare
    v_conversation_id bigint := nullif(to_jsonb(new)->>'chatwoot_conversation_id', '')::bigint;
begin
    if exists (
        select 1
        from cw.contact_purge_tombstones t
        where t.organization_id = new.organization_id
          and (
              t.chatwoot_contact_id = new.chatwoot_contact_id
              or (v_conversation_id is not null and v_conversation_id = any(t.chatwoot_conversation_ids))
          )
    ) then
        return null;
    end if;
    return new;
end;
$$;

revoke all on function cw.block_purged_contact_reingest() from public, anon, authenticated;

