-- Un lead importado «por producto» conserva su producto cuando escribe de verdad (Codex, PR #187;
-- docs/operacion/BANDEJAS_Y_APROBACIONES.md §5 «Importar leads y Venta manual»).
--
-- La carga masiva «por producto» (20261229190000) deja el producto en el lead sintético: el atributo `producto` y
-- `lead_assignments.product_value`. Cuando esa persona escribe por su canal, `_shared/lead-import-merge.ts` une la
-- importación con su conversación real y retira la sintética (`lead_import_retire_synthetic`), que se lleva su asignación.
-- Sin esta columna el producto se perdía en la unión. Ahora la candidata lo devuelve y la unión lo pasa a la
-- conversación real, solo si esa no tiene uno (el del asistente manda).
--
-- La función es la misma de 20261221170000 con una columna más, `product`: el atributo de la importación o, sin él, el
-- de su asignación abierta. Cambiar las columnas de un `returns table` exige borrarla y crearla otra vez. La versión de
-- `chatwoot-label-webhook` que ya corre ignora la columna nueva: lee las filas sin tipos.
--
-- Reproducible sobre una base vacía: solo funciones, nada depende de datos. No toca tablas.

drop function if exists public.lead_import_merge_candidates(uuid, text[], text[]);

create function public.lead_import_merge_candidates(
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
    cedula text,
    product text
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
        nullif(btrim(cv.conversation_custom_attributes ->> 'cedula'), ''),
        coalesce(
            nullif(btrim(cv.conversation_custom_attributes ->> 'producto'), ''),
            (select nullif(btrim(la.product_value), '')
               from public.lead_assignments la
              where la.organization_id = cv.organization_id
                and la.conversation_id = cv.chatwoot_conversation_id::text
                and la.status = 'open'
              limit 1))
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

comment on function public.lead_import_merge_candidates(uuid, text[], text[]) is
    'Leads importados que siguen sintéticos y coinciden con un teléfono (últimos 8 dígitos) o un correo: su asesor, si siguen en el Historial y lo que trajo el Excel (resumen, última interacción, cédula y producto). Solo service_role (chatwoot-label-webhook, _shared/lead-import-merge.ts).';
