-- Bandejas y aprobaciones, fase 5 (pantallas): «Consultar citas agendadas de otro asesor» en el Historial de leads
-- (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
--
-- `lead_history()` entrega a un asesor solo lo suyo (`lead_attend_sees_everything`), y con razón: el Historial es su
-- trabajo. Pero el asesor tiene que poder PEDIR una cita que agendó otra persona, y para pedirla tiene que
-- encontrarla. Esta función es esa búsqueda, y nada más:
--   - solo citas agendadas por una persona (`cita_agendada_humano`) que siguen abiertas en el Historial;
--   - hace falta escribir al menos 3 caracteres y devuelve como mucho 20: no sirve para listar los leads ajenos;
--   - busca por nombre, celular (los dígitos), id de conversación o fecha de la cita (AAAA-MM-DD);
--   - un asesor no recibe sus propias citas (ya las ve en su Historial); un administrador recibe todas.
-- Lo único que se puede hacer con un resultado es «Pedir este lead» (`request_lead` de lead-workflow-api, con
-- aprobación del administrador).
--
-- Reproducible sobre una base vacía: solo una función.

create or replace function public.search_human_appointments(
    p_organization_id uuid,
    p_query text,
    p_limit integer default 20
)
returns table (
    conversation_id text,
    lead_name text,
    contact text,
    product text,
    owner_user_id uuid,
    owner_name text,
    event_date date,
    event_time time,
    closed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_query text := lower(btrim(coalesce(p_query, '')));
    v_digits text;
    v_id text;
    v_date date;
    v_sees_everything boolean;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    -- Sin texto suficiente no hay búsqueda: así la función no sirve para listar.
    if char_length(v_query) < 3 then
        return;
    end if;

    v_digits := regexp_replace(v_query, '\D', '', 'g');
    v_id := nullif(regexp_replace(v_query, '^(#|id\s*)', ''), '');
    if v_query ~ '^\d{4}-\d{2}-\d{2}$' then
        begin
            v_date := v_query::date;
        exception when others then
            v_date := null;
        end;
    end if;
    v_sees_everything := public.lead_attend_sees_everything(p_organization_id);

    return query
    select e.conversation_id,
        coalesce(req.lead_name, nullif(btrim(cv.nombre_completo), '')),
        coalesce(req.contact, nullif(btrim(cv.celular), ''), nullif(btrim(cv.correo), '')),
        coalesce(req.product, la.product_value),
        e.owner_user_id,
        coalesce(nullif(btrim(up.display_name), ''), up.email),
        e.event_date,
        e.event_time,
        e.closed_at
    from public.lead_history_entries e
    left join public.user_profiles up on up.id = e.owner_user_id
    left join public.lead_assignments la
      on la.organization_id = p_organization_id and la.conversation_id = e.conversation_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = p_organization_id
     and cv.chatwoot_conversation_id = case when e.conversation_id ~ '^[0-9]+$' then e.conversation_id::bigint end
    left join lateral (
        select
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'email')) as contact,
            r.state->'captures'->>'producto_interes' as product
        from public.qualification_requests r
        where r.organization_id = p_organization_id and r.conversation_id = e.conversation_id
        order by r.opened_at desc
        limit 1
    ) req on true
    where e.organization_id = p_organization_id
      and e.returned_at is null
      and e.exit_label = 'cita_agendada_humano'
      and (v_sees_everything or e.owner_user_id is distinct from auth.uid())
      and (
          e.conversation_id = v_id
          -- `position` y no `like`: lo que escribe la persona nunca es un comodín.
          or position(v_query in lower(coalesce(req.lead_name, cv.nombre_completo, ''))) > 0
          or (char_length(v_digits) >= 4
              and position(v_digits in regexp_replace(coalesce(req.contact, cv.celular, ''), '\D', '', 'g')) > 0)
          or (v_date is not null and e.event_date = v_date)
      )
    order by e.closed_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 20);
end;
$$;

revoke all on function public.search_human_appointments(uuid, text, integer) from public, anon;
grant execute on function public.search_human_appointments(uuid, text, integer) to authenticated, service_role;
