-- Reparto por producto, bloque 5 (docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md v3.0).
--
-- Decisiones del dueño (2026-12-20):
--   * Con producto: solo a los asesores que lo tienen. Si nadie lo tiene o todos están ausentes, primero los que no
--     tienen producto y después todos.
--   * Sin producto (casilla «¿Relacionar este flujo con un producto?» apagada, o pidió un asesor fuera de las
--     preguntas): solo a los asesores SIN productos. Si todos tienen uno, a todos los disponibles.
--   * Un lead ABIERTO que vuelve a pasar con otro producto: el producto se reemplaza y el lead pasa al asesor del
--     producto nuevo. El asesor anterior lo ve en su Historial de leads con «Cambió de producto».
--   * La ficha del lead dice «Producto relacionado: X» o «Sin producto relacionado».
--   * Borrar un producto del catálogo no toca el historial ni los leads abiertos (`product_value` es texto).
--
-- Qué cambia aquí:
--   1. `lead_history_entries.origin` suma `product_change` y la tabla suma `product_value` (el producto que el asesor
--      anterior tenía). Una entrada de cambio de producto nace YA devuelta (`returned_at` puesto): el lead no está en el
--      Historial, sigue vivo con el asesor nuevo, y por eso no la ve ningún lector de «lead en el Historial» (la
--      bandeja, el regreso por mensaje, la inscripción en seguimiento, el cobro). `returned_by` es el asesor nuevo.
--   2. `assign_lead_to_advisor` v4: la escalera de grupo es la de siempre (producto → sin producto → todos); lo nuevo
--      es el reemplazo del producto en un lead abierto con asesor.
--   3. `lead_history()` suma esas entradas, cada una a nombre del asesor que lo perdió.
--   4. `qualification_sql_case_open()`: un cambio de producto NO cierra el caso (el lead sigue en manos del equipo).
--   5. `lead_card()` suma `relatedProduct`.
--
-- Reproducible sobre una base vacía: solo funciones y una columna con CHECK nuevo; nada depende de datos.

-- 1 ---------------------------------------------------------------------------------------------------------
alter table public.lead_history_entries drop constraint if exists lead_history_entries_origin_check;
alter table public.lead_history_entries add constraint lead_history_entries_origin_check
    check (origin in ('resolved', 'sale', 'lost', 'migration', 'sent_to_history', 'product_change'));

alter table public.lead_history_entries add column if not exists product_value text;

comment on column public.lead_history_entries.product_value is
    'Solo en origin = product_change: el producto que el lead tenía con el asesor anterior (nulo si no tenía). El nuevo vive en lead_assignments.product_value.';

-- 2 ---------------------------------------------------------------------------------------------------------
-- La escalera, que `src/domain/assignment/leadRouting.ts` (selectAdvisor, planOpenLeadProduct) repite caso por caso:
--   a. Candidatos: asesores activos (rol operador o con productos) y NO ausentes.
--   b. Grupo: con producto, quienes lo cubren; si no hay, los sin productos; si no hay, todos. Sin producto, los sin
--      productos; si no hay, todos. Productos EXCLUSIVOS.
--   c. Dentro del grupo, quien está en turno; si nadie lo está, el grupo entero (el producto gana al turno).
--   d. Menor carga relativa al peso `(abiertos + 1) / peso`; `random()` solo desempata.
--
-- Una asignación ABIERTA CON asesor se respeta (`assigned_at` es el reloj del tiempo de respuesta) salvo que esta
-- llamada traiga un producto DISTINTO: entonces el producto se reemplaza y se vuelve a repartir con el producto nuevo.
--   * Sin producto en la llamada (casilla apagada, un asesor pedido fuera de las preguntas): no cambia nada. Un
--     producto conocido no se pierde porque la llamada no lo traiga.
--   * Si el reparto elige al mismo asesor, o a nadie (todos ausentes), el lead se queda con quien lo tiene y solo
--     cambia el producto; el reloj no se mueve.
--   * Si elige a otro, el lead pasa a él (`assigned_by = 'auto'`, `assigned_at = now()`) y el asesor anterior recibe la
--     entrada «Cambió de producto» en su Historial. La carga cuenta sin este lead: no pesa en quien lo tiene hoy.
-- Una fila cerrada, o abierta sin asesor, se reevalúa como siempre (las reglas de lead duplicado o regreso).
create or replace function public.assign_lead_to_advisor(
    p_organization_id uuid,
    p_conversation_id text,
    p_product_value text default null,
    p_bre_project_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_has_row boolean;
    v_existing_user uuid;
    v_existing_status text;
    v_existing_product text;
    v_incoming text := nullif(btrim(coalesce(p_product_value, '')), '');
    v_product text;
    v_changing boolean := false;
    v_project uuid := p_bre_project_id;
    v_timezone text;
    v_pool text;
    v_chosen uuid;
    v_chosen_on_shift boolean;
    v_contact bigint;
begin
    if p_organization_id is null or nullif(trim(coalesce(p_conversation_id, '')), '') is null then
        return null;
    end if;

    -- Dos derivaciones simultáneas del mismo negocio leerían la misma carga y caerían en el mismo
    -- asesor. Serializar por negocio cuesta nada: es una asignación por lead que necesita persona.
    perform pg_advisory_xact_lock(hashtextextended('assign_lead_to_advisor:' || p_organization_id::text, 0));

    select assigned_user_id, status, product_value
      into v_existing_user, v_existing_status, v_existing_product
      from public.lead_assignments
     where organization_id = p_organization_id
       and conversation_id = p_conversation_id;
    v_has_row := found;
    v_existing_product := nullif(btrim(coalesce(v_existing_product, '')), '');

    if v_has_row and v_existing_status = 'open' and v_existing_user is not null then
        -- Sin producto nuevo, o el mismo: nadie le quita el lead a quien ya lo trabaja.
        if v_incoming is null or lower(v_incoming) = lower(coalesce(v_existing_product, '')) then
            return v_existing_user;
        end if;
        -- Otro producto: se reemplaza y se vuelve a repartir con él.
        v_changing := true;
        v_product := v_incoming;
    else
        -- Un producto detectado antes no se pierde porque esta llamada no lo traiga.
        v_product := coalesce(v_incoming, v_existing_product);
    end if;

    if v_project is null then
        select id into v_project
          from bre.projects
         where organization_id = p_organization_id
         order by created_at asc
         limit 1;
    end if;

    -- El huso del negocio es el de su agenda, NO el de bre.service_hours (CLAUDE.md, «Husos»). En
    -- Test 3 son distintos: America/Bogota frente a America/Guayaquil.
    select nullif(btrim(ac.timezone), '') into v_timezone
      from bre.agenda_configs ac
     where ac.project_id = v_project;

    with candidates as (
        -- Asesor = miembro ACTIVO con rol `operator` o con algún producto: el mismo criterio que
        -- `lead_assignment_advisors`, menos quien solo aparece por tener una asignación vieja.
        select m.user_id,
               coalesce(s.weight, 1)::numeric as weight,
               exists (select 1 from public.organization_member_products omp
                        where omp.organization_id = p_organization_id
                          and omp.user_id = m.user_id) as has_products,
               (v_product is not null and exists (
                   select 1 from public.organization_member_products omp
                    where omp.organization_id = p_organization_id
                      and omp.user_id = m.user_id
                      and omp.product_value = v_product)) as covers,
               public.advisor_on_shift_at(s, v_timezone, now()) as on_shift,
               -- Sin este lead: el que se reevalúa no pesa en quien lo tiene hoy.
               (select count(*) from public.lead_assignments la
                 where la.organization_id = p_organization_id
                   and la.assigned_user_id = m.user_id
                   and la.status = 'open'
                   and la.conversation_id <> p_conversation_id) as open_leads
          from public.organization_members m
          left join public.organization_member_lead_settings s
            on s.organization_id = m.organization_id
           and s.user_id = m.user_id
         where m.organization_id = p_organization_id
           and m.status = 'active'
           -- Ausente no recibe nada, ni como último recurso: está de vacaciones.
           and coalesce(s.available, true)
           and (m.role = 'operator'::public.app_role
                or exists (select 1 from public.organization_member_products omp
                            where omp.organization_id = p_organization_id
                              and omp.user_id = m.user_id))
    ),
    pool_kind as (
        -- Productos exclusivos: con producto, quienes lo cubren; si nadie, los sin productos; si no hay, todos.
        -- Sin producto (`covers` nunca es verdadero), los sin productos; si todos tienen uno, todos.
        select case
                   when exists (select 1 from candidates where covers) then 'product'
                   when exists (select 1 from candidates where not has_products) then 'generalist'
                   else 'all'
               end as kind
    ),
    pooled as (
        select c.*, k.kind
          from candidates c
         cross join pool_kind k
         where case k.kind
                   when 'product' then c.covers
                   when 'generalist' then not c.has_products
                   else true
               end
    ),
    ranked as (
        -- Dentro del grupo se prefiere a quien está en turno. Si NADIE lo está (un domingo a las
        -- 23:00), se reparte igual entre el grupo: decisión del dueño, ningún lead sin dueño.
        select p.*, bool_or(p.on_shift) over () as anyone_on_shift
          from pooled p
    )
    select r.user_id, r.kind, r.on_shift
      into v_chosen, v_pool, v_chosen_on_shift
      from ranked r
     where r.on_shift or not r.anyone_on_shift
     -- Carga relativa al peso: con peso 2 se «llena» a la mitad de ritmo, así que recibe el doble.
     -- `random()` solo desempata.
     order by (r.open_leads + 1)::numeric / r.weight asc, random()
     limit 1;

    if v_changing then
        -- Nadie disponible, o el mismo asesor: el lead se queda con quien lo tiene y solo cambia el producto. El reloj
        -- (`assigned_at`) no se mueve: nadie le contestó de nuevo por esto.
        if v_chosen is null or v_chosen = v_existing_user then
            update public.lead_assignments
               set product_value = v_product,
                   bre_project_id = coalesce(v_project, bre_project_id),
                   routing_pool = case when v_chosen is null then routing_pool else v_pool end,
                   routing_off_shift = case when v_chosen is null then routing_off_shift else not v_chosen_on_shift end
             where organization_id = p_organization_id
               and conversation_id = p_conversation_id;
            return v_existing_user;
        end if;

        -- Pasa al asesor del producto nuevo. El anterior lo conserva en su Historial como «Cambió de producto»: una
        -- entrada que nace devuelta, porque el lead sigue abierto con el asesor nuevo.
        if p_conversation_id ~ '^[0-9]+$' then
            select cv.chatwoot_contact_id into v_contact
              from cw.conversations_current_v2 cv
             where cv.organization_id = p_organization_id
               and cv.chatwoot_conversation_id = p_conversation_id::bigint;
        end if;
        insert into public.lead_history_entries (
            organization_id, conversation_id, chatwoot_contact_id, owner_user_id, exit_label, origin, product_value,
            closed_at, returned_at, returned_by, chatwoot_synced_at
        ) values (
            p_organization_id, p_conversation_id, v_contact, v_existing_user, 'cambio_de_producto', 'product_change',
            v_existing_product, now(), now(), v_chosen, now()
        );

        update public.lead_assignments
           set assigned_user_id = v_chosen,
               product_value = v_product,
               bre_project_id = coalesce(v_project, bre_project_id),
               status = 'open',
               assigned_at = now(),
               closed_at = null,
               assigned_by = 'auto',
               routing_pool = v_pool,
               routing_off_shift = not v_chosen_on_shift
         where organization_id = p_organization_id
           and conversation_id = p_conversation_id;
        return v_chosen;
    end if;

    -- Se inserta SIEMPRE, incluso sin asesor: la fila con assigned_user_id nulo es lo que hace
    -- visible el lead en la bandeja «Sin asignar». Sin ella desaparecería de la vista de todos.
    insert into public.lead_assignments (
        organization_id, bre_project_id, conversation_id, product_value, assigned_user_id,
        assigned_by, status, routing_pool, routing_off_shift
    )
    values (
        p_organization_id, v_project, p_conversation_id, v_product, v_chosen,
        'auto', 'open',
        case when v_chosen is null then null else v_pool end,
        case when v_chosen is null then null else not v_chosen_on_shift end
    )
    on conflict (organization_id, conversation_id) do update
        set assigned_user_id  = excluded.assigned_user_id,
            product_value     = excluded.product_value,
            bre_project_id    = coalesce(excluded.bre_project_id, public.lead_assignments.bre_project_id),
            status            = 'open',
            assigned_at       = now(),
            closed_at         = null,
            assigned_by       = 'auto',
            routing_pool      = excluded.routing_pool,
            routing_off_shift = excluded.routing_off_shift;

    return v_chosen;
end;
$function$;

comment on function public.assign_lead_to_advisor(uuid, text, text, uuid) is
    'Reparte una conversación a un asesor: con producto, quienes lo cubren (si nadie, los sin productos; si no hay, todos); sin producto, los sin productos (si todos tienen uno, todos). Sin ausentes, prefiriendo a quien está en turno, y por menor carga relativa al peso. Una asignación abierta con asesor se respeta salvo que traiga OTRO producto: entonces el producto se reemplaza y el lead pasa al asesor del producto nuevo (el anterior lo ve en su Historial como «Cambió de producto»). Una abierta sin asesor, o cerrada, se vuelve a evaluar. Devuelve el asesor o NULL (la fila se crea igual).';

revoke all on function public.assign_lead_to_advisor(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.assign_lead_to_advisor(uuid, text, text, uuid) to service_role;

-- 3 ---------------------------------------------------------------------------------------------------------
-- Cuerpo de 20261217140000 (sección 3), idéntico salvo:
--   * suma las entradas `product_change` (nacen devueltas): una por conversación y asesor anterior, a su nombre, con el
--     producto que tenía. Se ocultan mientras el lead esté otra vez con ese mismo asesor.
--   * `latest` deja una fila por conversación, más una por cada asesor que perdió el lead por un cambio de producto:
--     el asesor anterior conserva «Cambió de producto» aunque después el lead cierre con otro.
create or replace function public.lead_history(
    p_organization_id uuid,
    p_from timestamptz default null,
    p_to timestamptz default null,
    p_limit integer default 500
)
returns table (
    conversation_id text,
    outcome text,
    outcome_at timestamptz,
    credited_user_id uuid,
    credited_user_name text,
    lead_name text,
    contact text,
    product text,
    entry_id uuid,
    exit_label text,
    origin text,
    amount numeric,
    event_date date,
    event_time time
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_scope_user uuid;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_scope_user := case when public.lead_attend_sees_everything(p_organization_id) then null else auth.uid() end;

    return query
    with sources as (
        select e.conversation_id as conv_id, e.id as src_id, e.exit_label as src_label, e.origin as src_origin,
            e.owner_user_id as src_owner, e.closed_at as src_at, e.amount as src_amount,
            e.event_date as src_date, e.event_time as src_time, e.product_value as src_product
        from public.lead_history_entries e
        where e.organization_id = p_organization_id
          and (
              e.returned_at is null
              or (e.origin = 'product_change'
                  and not exists (
                      select 1 from public.lead_assignments la
                       where la.organization_id = p_organization_id
                         and la.conversation_id = e.conversation_id
                         and la.status = 'open'
                         and la.assigned_user_id = e.owner_user_id
                  ))
          )
        union all
        -- Lo que la pantalla vieja todavía escribe en lead_attend_outcomes y aún no es una entrada.
        select o.conversation_id, null::uuid,
            case o.outcome when 'appointment' then 'cita_agendada_humano' when 'sale' then 'venta_exitosa' else null end,
            case o.outcome when 'sale' then 'sale' when 'appointment' then 'resolved' else 'sent_to_history' end,
            o.credited_user_id, o.created_at, null::numeric, null::date, null::time, null::text
        from (
            select distinct on (x.conversation_id) x.*
            from public.lead_attend_outcomes x
            where x.organization_id = p_organization_id
            order by x.conversation_id, x.created_at desc
        ) o
        where not exists (
            select 1 from public.lead_history_entries e
            where e.organization_id = p_organization_id
              and (e.legacy_outcome_id = o.id
                   or (e.returned_at is null and e.conversation_id = o.conversation_id and e.closed_at >= o.created_at))
        )
    ),
    latest as (
        select distinct on (s.conv_id, case when s.src_origin = 'product_change' then s.src_owner::text else '' end) s.*
        from sources s
        where (p_from is null or s.src_at >= p_from)
          and (p_to is null or s.src_at < p_to)
        order by s.conv_id, case when s.src_origin = 'product_change' then s.src_owner::text else '' end, s.src_at desc
    )
    select l.conv_id,
        case
            when l.src_origin = 'product_change' then 'product_change'
            when l.src_origin = 'sale' then 'sale'
            when l.src_origin = 'lost' then 'lost'
            when l.src_label = 'cita_agendada_humano' then 'appointment'
            when l.src_origin = 'migration' then 'migration'
            when l.src_origin = 'sent_to_history' then 'sent_to_history'
            else 'resolved'
        end,
        l.src_at,
        l.src_owner,
        coalesce(nullif(btrim(up.display_name), ''), up.email),
        coalesce(req.lead_name, nullif(btrim(cv.nombre_completo), '')),
        coalesce(req.contact, nullif(btrim(cv.celular), ''), nullif(btrim(cv.correo), '')),
        -- Un cambio de producto muestra el que el asesor anterior tenía, no el nuevo.
        case when l.src_origin = 'product_change' then l.src_product else coalesce(req.product, la.product_value) end,
        l.src_id, l.src_label, l.src_origin, l.src_amount, l.src_date, l.src_time
    from latest l
    left join public.user_profiles up on up.id = l.src_owner
    left join public.lead_assignments la
      on la.organization_id = p_organization_id and la.conversation_id = l.conv_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = p_organization_id
     and cv.chatwoot_conversation_id = case when l.conv_id ~ '^-?[0-9]+$' then l.conv_id::bigint end
    left join lateral (
        select
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
            coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'phone'),
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'email')) as contact,
            r.state->'captures'->>'producto_interes' as product
        from public.qualification_requests r
        where r.organization_id = p_organization_id and r.conversation_id = l.conv_id
        order by r.opened_at desc
        limit 1
    ) req on true
    where v_scope_user is null or l.src_owner = v_scope_user
    order by l.src_at desc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.lead_history(uuid, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.lead_history(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
-- Cuerpo de 20261220130000 (sección 3), idéntico salvo dos condiciones `origin <> 'product_change'`: el lead que pasa
-- a otro asesor por un cambio de producto sigue en manos del equipo, así que NO cierra el caso del SQL.
create or replace function public.qualification_sql_case_open(
    p_organization_id uuid,
    p_project_id uuid,
    p_conversation_ids text[],
    p_contact_id bigint,
    p_since timestamptz,
    p_at timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_timezone text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    -- Tiene una cita o reunión por delante: lo que haga ahora es reagendarla, aunque la haya reservado antes de la v3.
    if exists (
        select 1 from public.scheduled_appointments a
         where a.organization_id = p_organization_id
           and (a.conversation_id = any (p_conversation_ids) or a.contact_id = p_contact_id::text)
           and a.status <> 'cancelled'
           and a.created_at < p_at
           and ((a.appointment_date + a.appointment_time) at time zone public.billing_safe_timezone(
                coalesce(nullif(a.business_timezone, ''), a.appointment_timezone))) > p_at
    ) then
        return true;
    end if;
    if p_since is null then
        return false;
    end if;

    select public.billing_safe_timezone(ac.timezone) into v_timezone
      from bre.agenda_configs ac where ac.project_id = p_project_id limit 1;
    -- Una persona le agendó una cita que todavía no llega.
    if exists (
        select 1 from public.lead_history_entries e
         where e.organization_id = p_organization_id
           and (e.conversation_id = any (p_conversation_ids) or e.chatwoot_contact_id = p_contact_id)
           and e.exit_label = 'cita_agendada_humano'
           and e.closed_at > p_since
           and e.event_date >= (p_at at time zone coalesce(v_timezone, 'UTC'))::date
    ) then
        return true;
    end if;

    return not (
        exists (
            select 1 from public.scheduled_appointments a
             where a.organization_id = p_organization_id
               and (a.conversation_id = any (p_conversation_ids) or a.contact_id = p_contact_id::text)
               and a.status <> 'cancelled'
               and a.created_at >= p_since
        )
        -- Si volvió porque el cliente escribió otra vez (`returned_by` nulo), el caso anterior igual quedó cerrado. Si lo
        -- devolvió una persona, no estaba resuelto.
        or exists (
            select 1 from public.lead_history_entries e
             where e.organization_id = p_organization_id
               and (e.conversation_id = any (p_conversation_ids) or e.chatwoot_contact_id = p_contact_id)
               and e.origin <> 'product_change'
               and e.closed_at > p_since and e.closed_at <= p_at
               and (e.returned_at is null or e.returned_by is null or e.returned_at >= p_at)
        )
        -- La pantalla anterior todavía escribe aquí. Una asignación más nueva significa que el lead volvió.
        or exists (
            select 1 from public.lead_attend_outcomes o
             where o.organization_id = p_organization_id
               and o.conversation_id = any (p_conversation_ids)
               and o.created_at > p_since and o.created_at <= p_at
               and not exists (
                   select 1 from public.lead_assignments la
                    where la.organization_id = o.organization_id and la.conversation_id = o.conversation_id
                      and la.status = 'open' and la.assigned_at > o.created_at and la.assigned_at < p_at
               )
               and not exists (
                   select 1 from public.lead_history_entries e
                    where e.organization_id = o.organization_id and e.conversation_id = o.conversation_id
                      and e.origin <> 'product_change'
                      and e.closed_at >= o.created_at
               )
        )
    );
end;
$$;

revoke all on function public.qualification_sql_case_open(uuid, uuid, text[], bigint, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.qualification_sql_case_open(uuid, uuid, text[], bigint, timestamptz, timestamptz) to service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
-- Cuerpo de 20261105140000, idéntico salvo la clave `relatedProduct`: el producto con el que se repartió el lead
-- (`lead_assignments.product_value`) o, sin asignación, el de la salida del árbol que lo pasó al equipo. Nulo = «Sin
-- producto relacionado». Borrar la ficha del catálogo no lo cambia: es el texto que quedó guardado.
create or replace function public.lead_card(p_organization_id uuid, p_conversation_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_request public.qualification_requests%rowtype;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    select * into v_request from public.qualification_requests
    where organization_id = p_organization_id and conversation_id = p_conversation_id
    order by opened_at desc limit 1;
    if not found then
        return null;
    end if;

    return jsonb_build_object(
        'status', v_request.status,
        'objective', v_request.objective,
        'openedAt', v_request.opened_at,
        'closedAt', v_request.closed_at,
        'bookedAt', v_request.booked_at,
        'relatedProduct', coalesce(
            (select nullif(btrim(la.product_value), '') from public.lead_assignments la
              where la.organization_id = p_organization_id and la.conversation_id = p_conversation_id),
            nullif(btrim(v_request.state->'exit'->>'relatedProductName'), '')
        ),
        'state', jsonb_build_object(
            'nodeKey', v_request.state->'nodeKey',
            'path', coalesce(v_request.state->'path', '[]'::jsonb),
            'captures', coalesce(v_request.state->'captures', '{}'::jsonb),
            'handoffReason', v_request.state->'handoffReason'
        ),
        'questions', coalesce((
            select jsonb_agg(jsonb_build_object(
                'nodeKey', q.value->>'nodeKey',
                'question', q.value->>'question',
                'answerKind', q.value->>'answerKind',
                'captureVariable', q.value->>'captureVariable',
                'options', coalesce((
                    select jsonb_agg(jsonb_build_object('optionKey', o.value->>'optionKey', 'label', o.value->>'label'))
                    from jsonb_array_elements(coalesce(q.value->'options', '[]'::jsonb)) o
                ), '[]'::jsonb)
            ))
            from jsonb_array_elements(coalesce(v_request.tree_snapshot->'questions', '[]'::jsonb)) q
        ), '[]'::jsonb),
        'fields', coalesce((
            select jsonb_agg(jsonb_build_object(
                'key', case when f.value->>'fieldKey' = 'custom' then f.value->>'customKey' else f.value->>'fieldKey' end,
                'label', f.value->>'label',
                'required', coalesce((f.value->>'required')::boolean, false),
                'applies', public.qualification_field_condition_matches(f.value, v_request.state)
            ))
            from jsonb_array_elements(v_request.lead_fields_snapshot) f
            where coalesce((f.value->>'enabled')::boolean, false)
        ), '[]'::jsonb),
        'skippedFields', to_jsonb(coalesce(v_request.skipped_fields, '{}') || coalesce(v_request.early_skipped_fields, '{}')),
        'missingFields', to_jsonb(public.qualification_missing_fields(v_request.id)),
        'values', coalesce((
            select jsonb_agg(jsonb_build_object('key', v.field_key, 'value', v.field_value #>> '{}',
                'source', v.source, 'receivedAt', v.received_at) order by v.received_at)
            from public.lead_request_values v
            where v.request_id = v_request.id and v.field_key not like '\_%' and v.field_key <> 'full_name_partial'
        ), '[]'::jsonb),
        -- Toda la conversación: una segunda reserva abre otra solicitud, y el recorrido es uno solo.
        'turns', coalesce((
            select jsonb_agg(jsonb_build_object('action', t.action, 'nodeBefore', t.node_key_before, 'nodeAfter', t.node_key_after,
                'optionKeys', t.selected_option_keys, 'response', t.response_value, 'at', t.created_at) order by t.created_at, t.id)
            from public.qualification_turns t
            join public.qualification_requests r on r.id = t.request_id
            where r.organization_id = p_organization_id and r.conversation_id = p_conversation_id
        ), '[]'::jsonb),
        'notice', (
            select jsonb_build_object('status', n.status, 'createdAt', n.created_at, 'sentAt', n.sent_at)
            from public.qualification_handoff_notifications n
            where n.request_id = v_request.id
        ),
        'appointments', coalesce((
            select jsonb_agg(jsonb_build_object('date', a.appointment_date, 'time', a.appointment_time, 'status', a.status,
                'product', a.product, 'createdAt', a.created_at, 'updatedAt', a.updated_at) order by a.created_at)
            from public.scheduled_appointments a
            where a.bre_project_id = v_request.project_id and a.conversation_id = p_conversation_id
        ), '[]'::jsonb)
    );
end;
$$;

revoke all on function public.lead_card(uuid, text) from public, anon;
grant execute on function public.lead_card(uuid, text) to authenticated, service_role;
