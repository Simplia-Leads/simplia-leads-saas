-- Los restos de solo conversación también dejan marca contra la reinserción.
--
-- `purge_orphan_lead_data` (migración 20261223180000) dejaba tombstone por cada contacto positivo, pero una
-- conversación cuyo contacto ya no se conoce no quedaba marcada: `cw.block_purged_contact_reingest` solo bloquea
-- un contacto con tombstone o una conversación que esté en el arreglo `chatwoot_conversation_ids` de alguna, y
-- `purge_lead_rows` borra también su `conversation_source_tombstones`. Un webhook o un sync atrasado la habría
-- vuelto a insertar.
--
-- Ahora cada conversación de restos entra en una fila centinela del contacto 0 (ningún contacto real tiene ese
-- id), que el disparador ya lee sin cambios. Observación de la revisión del PR #136.
-- Doc: docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md §10.

create or replace function public.purge_orphan_lead_data(
    p_organization_id uuid,
    p_conversation_ids bigint[],
    p_contact_ids bigint[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, pg_catalog
as $$
declare
    v_conversation_ids bigint[] := coalesce(p_conversation_ids, '{}'::bigint[]);
    v_contact_ids bigint[] := coalesce(p_contact_ids, '{}'::bigint[]);
    v_conversation_text_ids text[] := '{}';
    v_contact_text_ids text[] := '{}';
    v_account_id bigint;
    v_marked_conversation_ids bigint[] := '{}';
    v_storage jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_organization_id is null then
        raise exception 'Invalid orphan purge target' using errcode = '22023';
    end if;
    if cardinality(v_conversation_ids) = 0 and cardinality(v_contact_ids) = 0 then
        return jsonb_build_object('conversations', 0, 'contacts', 0, 'storageTargets', '{}'::jsonb);
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':orphan-leads', 0));

    -- Solo restos: lo que sigue en la copia viva se borra con su contacto, que borra también en Chatwoot.
    if exists (
        select 1 from cw.conversations_current_v2
         where organization_id = p_organization_id
           and chatwoot_conversation_id = any(v_conversation_ids)
    ) then
        raise exception 'Una de esas conversaciones sigue en la copia: se borra con su contacto (purge_contact_data).' using errcode = '22023';
    end if;
    if exists (
        select 1 from cw.contacts_current_v2
         where organization_id = p_organization_id
           and chatwoot_contact_id = any(v_contact_ids)
    ) then
        raise exception 'Uno de esos contactos sigue en la copia: se borra con purge_contact_data.' using errcode = '22023';
    end if;

    select coalesce(array_agg(value::text), '{}'::text[]) into v_conversation_text_ids from unnest(v_conversation_ids) value;
    select coalesce(array_agg(value::text), '{}'::text[]) into v_contact_text_ids from unnest(v_contact_ids) value;
    -- lead_payment_intents guarda su propio contact_id, sin llave hacia la copia: se mira por los dos lados.
    if exists (
        select 1 from public.lead_payment_intents
         where organization_id = p_organization_id
           and (conversation_id = any(v_conversation_text_ids) or contact_id = any(v_contact_text_ids))
           and status in ('paid', 'partially_paid', 'refunded')
    ) or exists (
        select 1 from public.lead_sales_documents d
          join public.lead_payment_intents p on p.id = d.lead_payment_intent_id
         where p.organization_id = p_organization_id
           and (p.conversation_id = any(v_conversation_text_ids) or p.contact_id = any(v_contact_text_ids))
           and (d.issued_at is not null or nullif(trim(d.document_number), '') is not null)
    ) then
        raise exception 'Hay pagos finalizados o documentos emitidos en esas conversaciones o contactos.' using errcode = '23514';
    end if;

    -- Marcas contra la reinserción (cw.block_purged_contact_reingest):
    --   - cada contacto positivo, con su propia fila, igual que purge_contact_data (las ventas manuales no);
    --   - cada conversación de Chatwoot, en la fila centinela del contacto 0, que ningún contacto real tiene. Un
    --     resto de solo conversación no tiene contacto conocido, y sin marca un webhook o un sync atrasado la
    --     reinsertaría (purge_lead_rows borra también su conversation_source_tombstones). Las de venta manual (id
    --     negativo) no: la app reutiliza ese id si se registra la misma venta otra vez, y la marca la ocultaría.
    v_marked_conversation_ids := array(select value from unnest(v_conversation_ids) value where value > 0 order by value);
    if exists (select 1 from unnest(v_contact_ids) value where value > 0) or cardinality(v_marked_conversation_ids) > 0 then
        select chatwoot_account_id into v_account_id
          from public.organization_chatwoot_accounts
         where organization_id = p_organization_id;
        if v_account_id is null then
            raise exception 'Organization has no Chatwoot account' using errcode = '22023';
        end if;
    end if;
    insert into cw.contact_purge_tombstones (
        organization_id, chatwoot_account_id, chatwoot_contact_id, chatwoot_conversation_ids, requested_by, purged_at
    )
    select p_organization_id, v_account_id, value, '{}'::bigint[], null, now()
      from unnest(v_contact_ids) value
     where value > 0
    on conflict (organization_id, chatwoot_contact_id) do update set purged_at = excluded.purged_at;
    if cardinality(v_marked_conversation_ids) > 0 then
        insert into cw.contact_purge_tombstones (
            organization_id, chatwoot_account_id, chatwoot_contact_id, chatwoot_conversation_ids, requested_by, purged_at
        ) values (
            p_organization_id, v_account_id, 0, v_marked_conversation_ids, null, now()
        )
        on conflict (organization_id, chatwoot_contact_id) do update set
            chatwoot_conversation_ids = array(
                select distinct value
                  from unnest(cw.contact_purge_tombstones.chatwoot_conversation_ids || excluded.chatwoot_conversation_ids) value
                 order by value
            ),
            purged_at = excluded.purged_at;
    end if;

    v_storage := public.purge_lead_rows(p_organization_id, v_conversation_ids, v_contact_ids);

    return jsonb_build_object(
        'conversations', cardinality(v_conversation_ids),
        'contacts', cardinality(v_contact_ids),
        'storageTargets', v_storage
    );
end;
$$;

revoke all on function public.purge_orphan_lead_data(uuid, bigint[], bigint[]) from public, anon, authenticated;
grant execute on function public.purge_orphan_lead_data(uuid, bigint[], bigint[]) to service_role;
