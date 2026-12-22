-- Unir un lead importado con su conversación real (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, «Importar leads»).
--
-- Un lead que entra por la importación de Excel nace SINTÉTICO (conversación e id de contacto NEGATIVOS, fuera de
-- Chatwoot). Cuando esa persona escribe de verdad por un canal, Chatwoot abre su propia conversación (id positivo) y,
-- sin esta unión, el lead aparecía dos veces: la importada en «Leads por atender» del asesor y la real en el Listado.
-- `chatwoot-label-webhook` cruza la conversación real con la sintética por teléfono y, si no, por correo
-- (`_shared/lead-import-merge.ts`) y usa estas dos funciones:
--
--   1. public.lead_import_merge_candidates(): qué leads importados todavía sintéticos coinciden con ese teléfono o
--      correo, con su asesor, si siguen en el Historial y lo que trajo el Excel (resumen, última interacción, cédula).
--      Solo las importaciones (`source_system = 'lead_import'`): la venta manual también es sintética, pero es una
--      venta cerrada en el Historial de su responsable y no se funde con una conversación nueva.
--   2. public.lead_import_retire_synthetic(): una vez que la conversación real tiene al asesor y la etiqueta,
--      retira la sintética (su asignación, sus eventos y su contacto) para que el lead quede una sola vez.
--
-- Reproducible sobre una base vacía: solo funciones, nada depende de datos. No toca tablas.

-- 1 ---------------------------------------------------------------------------------------------------------
create or replace function public.lead_import_merge_candidates(
    p_organization_id uuid,
    p_phone_tails text[] default '{}',
    p_emails text[] default '{}'
)
returns table (
    conversation_id bigint,
    contact_id bigint,
    phone text,
    email text,
    owner_user_id uuid,
    history_open boolean,
    summary text,
    last_interaction text,
    cedula text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if cardinality(coalesce(p_phone_tails, '{}')) = 0 and cardinality(coalesce(p_emails, '{}')) = 0 then
        return;
    end if;

    return query
    select cv.chatwoot_conversation_id,
        cv.chatwoot_contact_id,
        coalesce(nullif(btrim(cv.celular), ''), nullif(btrim(ct.phone_number), '')),
        nullif(btrim(coalesce(cv.correo, ct.email)), ''),
        (select la.assigned_user_id
           from public.lead_assignments la
          where la.organization_id = cv.organization_id
            and la.conversation_id = cv.chatwoot_conversation_id::text
            and la.status = 'open'
          limit 1),
        exists (select 1
                  from public.lead_history_entries e
                 where e.organization_id = cv.organization_id
                   and e.conversation_id = cv.chatwoot_conversation_id::text
                   and e.returned_at is null),
        nullif(btrim(cv.conversation_custom_attributes ->> 'resumen_historial'), ''),
        nullif(btrim(cv.conversation_custom_attributes ->> 'ultima_interaccion'), ''),
        nullif(btrim(cv.conversation_custom_attributes ->> 'cedula'), '')
    from cw.conversations_current_v2 cv
    left join cw.contacts_current_v2 ct
      on ct.organization_id = cv.organization_id and ct.chatwoot_contact_id = cv.chatwoot_contact_id
    where cv.organization_id = p_organization_id
      -- Los ids negativos son solo de leads que nunca estuvieron en Chatwoot: el recorrido es corto.
      and cv.chatwoot_conversation_id < 0
      and cv.source_system = 'lead_import'
      and (
          right(regexp_replace(coalesce(nullif(btrim(cv.celular), ''), ct.phone_number, ''), '\D', '', 'g'), 8) = any (p_phone_tails)
          or lower(btrim(coalesce(cv.correo, ct.email, ''))) = any (p_emails)
      );
end;
$$;

revoke all on function public.lead_import_merge_candidates(uuid, text[], text[]) from public, anon, authenticated;
grant execute on function public.lead_import_merge_candidates(uuid, text[], text[]) to service_role;

-- 2 ---------------------------------------------------------------------------------------------------------
-- Devuelve true si retiró la sintética; false si no hay nada que retirar (otra llamada ya lo hizo), si la conversación
-- real todavía no está guardada (no se borra lo único que queda del lead) o si la sintética sigue en el Historial.
-- Repetirla es seguro. Los eventos de etiqueta y de atributos de la sintética caen por `on delete cascade`.
create or replace function public.lead_import_retire_synthetic(
    p_organization_id uuid,
    p_synthetic_conversation_id bigint,
    p_real_conversation_id bigint
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_contact_id bigint;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if p_synthetic_conversation_id is null or p_synthetic_conversation_id >= 0
       or p_real_conversation_id is null or p_real_conversation_id <= 0 then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;

    if not exists (
        select 1 from cw.conversations_current_v2 r
         where r.organization_id = p_organization_id and r.chatwoot_conversation_id = p_real_conversation_id
    ) then
        return false;
    end if;

    select s.chatwoot_contact_id into v_contact_id
      from cw.conversations_current_v2 s
     where s.organization_id = p_organization_id
       and s.chatwoot_conversation_id = p_synthetic_conversation_id
       and s.source_system = 'lead_import';
    if not found then
        return false;
    end if;

    if exists (
        select 1 from public.lead_history_entries e
         where e.organization_id = p_organization_id
           and e.conversation_id = p_synthetic_conversation_id::text
           and e.returned_at is null
    ) then
        return false;
    end if;

    delete from public.lead_assignments
     where organization_id = p_organization_id and conversation_id = p_synthetic_conversation_id::text;

    delete from cw.conversations_current_v2
     where organization_id = p_organization_id and chatwoot_conversation_id = p_synthetic_conversation_id;

    -- El contacto sintético solo se va si ninguna otra conversación lo usa.
    if v_contact_id is not null and v_contact_id < 0 and not exists (
        select 1 from cw.conversations_current_v2 c
         where c.organization_id = p_organization_id and c.chatwoot_contact_id = v_contact_id
    ) then
        delete from cw.contacts_current_v2
         where organization_id = p_organization_id and chatwoot_contact_id = v_contact_id;
    end if;

    return true;
end;
$$;

revoke all on function public.lead_import_retire_synthetic(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.lead_import_retire_synthetic(uuid, bigint, bigint) to service_role;
