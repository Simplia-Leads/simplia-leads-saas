-- Apagarse con aprobación y reparto de los leads del asesor (decisión del dueño, 2026-12-01, fase B).
--
-- Lo que pidió el dueño: un asesor ya no se puede marcar Ausente solo. Al apagar «Disponible para recibir leads»
-- envía una SOLICITUD a los administradores. Al aprobarla, el administrador ve cuántos «Leads por atender» tiene
-- ese asesor y elige cómo repartirlos: todo a uno, parejo entre varios, cantidades a mano (50 / 40 / 10) o
-- aleatorio. La app le recomienda primero a los asesores más parecidos (los que cubren los productos de esos
-- leads). Desde ese momento los elegidos son los responsables.
--
-- Cambios:
--   1. public.lead_availability_requests: la solicitud y su resolución (estado vivo + evidencia; no se purga).
--   2. public.lead_advisor_attend_conversations(): los «Leads por atender» de un asesor (sus asignaciones abiertas
--      que no son de la Cola de Trabajo Diaria). Es exactamente lo que leads_to_attend v3 le muestra: lo del motor
--      con asesor y lo asignado (20261201150000).
--   3. public.lead_redistribution_preview(): esos leads y los asesores candidatos, ya ordenados por recomendación.
--   4. public.approve_lead_availability_request(): todo en una transacción — valida el plan, mueve cada lead
--      (assigned_by = 'transfer'), deja al asesor Ausente y cierra la solicitud.
--   5. public.set_my_lead_availability(): sigue prendiendo; apagar ya no se puede desde aquí. Cuerpo base:
--      20261130110000 (comprobado idéntico al vivo, md5 1e2ba300…, antes de reemplazarlo).
--
-- Todo lo nuevo es de service_role: lo llama la Edge Function lead-availability-api, que autentica, decide quién es
-- administrador, avisa por correo y deja la fila en organization_action_log (auditedAction).

-- 1 ---------------------------------------------------------------------------------------------------------
create table if not exists public.lead_availability_requests (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
    note text check (note is null or length(note) <= 500),
    -- true = la abrió un administrador al apagar a alguien desde Ajustes → Equipo (se aprueba en el mismo paso).
    admin_initiated boolean not null default false,
    requested_at timestamptz not null default now(),
    decided_at timestamptz,
    decided_by uuid references auth.users(id) on delete set null,
    decision_note text check (decision_note is null or length(decision_note) <= 500),
    -- {"<user_id>": <cuántos leads recibió>} y el total movido, tal como quedaron al aprobar.
    distribution jsonb,
    moved_count integer
);

create unique index if not exists lead_availability_requests_one_pending
    on public.lead_availability_requests (organization_id, user_id) where status = 'pending';
create index if not exists lead_availability_requests_recent
    on public.lead_availability_requests (organization_id, status, requested_at desc);

comment on table public.lead_availability_requests is
    'Solicitudes de un asesor para dejar de recibir leads y cómo las resolvió un administrador (a quién pasaron sus leads). Solo service_role (lead-availability-api).';

alter table public.lead_availability_requests enable row level security;
revoke all on table public.lead_availability_requests from anon, authenticated;

-- 2 ---------------------------------------------------------------------------------------------------------
create or replace function public.lead_advisor_attend_conversations(p_organization_id uuid, p_user_id uuid)
returns table (conversation_id text, product_value text, assigned_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
    select la.conversation_id, la.product_value, la.assigned_at
    from public.lead_assignments la
    where la.organization_id = p_organization_id
      and la.status = 'open'
      and la.assigned_user_id = p_user_id
      -- La Cola de Trabajo Diaria es de todo el equipo (Seguimiento), salvo que un administrador se la haya mandado.
      and (la.assigned_by = 'admin' or not exists (
          select 1 from cw.conversations_current_v2 cv
          where cv.organization_id = p_organization_id
            and cv.chatwoot_conversation_id::text = la.conversation_id
            and cv.labels && array['seguimiento_humano']
      ));
$$;

revoke all on function public.lead_advisor_attend_conversations(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lead_advisor_attend_conversations(uuid, uuid) to service_role;

-- 3 ---------------------------------------------------------------------------------------------------------
-- Asesor candidato = el mismo criterio que el reparto: miembro activo con rol operator o con algún producto, que no
-- esté Ausente. Orden de recomendación: cuántos de esos leads cubre por producto → cuántos productos comparte con
-- quien se va → generalista → menos cargado según su peso.
create or replace function public.lead_redistribution_preview(p_organization_id uuid, p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
    with leads as (
        select * from public.lead_advisor_attend_conversations(p_organization_id, p_user_id)
    ),
    departing_products as (
        select p.product_value from public.organization_member_products p
        where p.organization_id = p_organization_id and p.user_id = p_user_id
    ),
    candidates as (
        select m.user_id,
            coalesce(nullif(btrim(up.display_name), ''), nullif(split_part(coalesce(up.email, ''), '@', 1), ''), 'Asesor') as name,
            coalesce((select array_agg(p.product_value order by p.product_value)
                      from public.organization_member_products p
                      where p.organization_id = p_organization_id and p.user_id = m.user_id), '{}'::text[]) as products,
            coalesce(s.weight, 1)::numeric as weight,
            (select count(*) from public.lead_assignments la2
              where la2.organization_id = p_organization_id and la2.assigned_user_id = m.user_id and la2.status = 'open')::int as open_leads
        from public.organization_members m
        left join public.user_profiles up on up.id = m.user_id
        left join public.organization_member_lead_settings s
          on s.organization_id = m.organization_id and s.user_id = m.user_id
        where m.organization_id = p_organization_id
          and m.status = 'active'
          and m.user_id <> p_user_id
          and coalesce(s.available, true)
          and (m.role::text = 'operator' or exists (
              select 1 from public.organization_member_products p
              where p.organization_id = p_organization_id and p.user_id = m.user_id))
    ),
    scored as (
        select c.*,
            (select count(*) from leads l where l.product_value is not null and l.product_value = any(c.products))::int as covers,
            (select count(*) from departing_products d where d.product_value = any(c.products))::int as shared_products,
            cardinality(c.products) = 0 as generalist,
            (c.open_leads + 1) / nullif(c.weight, 0) as load
        from candidates c
    )
    select jsonb_build_object(
        'leads', coalesce((
            select jsonb_agg(jsonb_build_object('conversationId', l.conversation_id, 'product', l.product_value) order by l.assigned_at)
            from leads l), '[]'::jsonb),
        'candidates', coalesce((
            select jsonb_agg(jsonb_build_object(
                'userId', s.user_id, 'name', s.name, 'products', to_jsonb(s.products), 'weight', s.weight,
                'openLeads', s.open_leads, 'covers', s.covers, 'sharedProducts', s.shared_products, 'generalist', s.generalist
            ) order by s.covers desc, s.shared_products desc, s.generalist desc, s.load asc nulls last, s.name)
            from scored s), '[]'::jsonb)
    );
$$;

revoke all on function public.lead_redistribution_preview(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lead_redistribution_preview(uuid, uuid) to service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
create or replace function public.approve_lead_availability_request(
    p_request_id uuid,
    p_plan jsonb,
    p_decided_by uuid,
    p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_request public.lead_availability_requests%rowtype;
    v_mode text := coalesce(p_plan->>'mode', '');
    v_targets jsonb := coalesce(p_plan->'targets', '[]'::jsonb);
    v_ids uuid[] := '{}';
    v_remaining int[] := '{}';
    v_item jsonb;
    v_user uuid;
    v_count int;
    v_total int;
    v_sum int := 0;
    v_n int;
    v_i int;
    v_best int;
    v_lead record;
    v_distribution jsonb := '{}'::jsonb;
    v_moved int := 0;
begin
    select * into v_request from public.lead_availability_requests where id = p_request_id for update;
    if not found or v_request.status <> 'pending' then
        raise exception using errcode = 'P0001', message = 'La solicitud ya no está pendiente.';
    end if;
    if v_mode not in ('one', 'even', 'manual', 'random') then
        raise exception using errcode = '22023', message = 'Elige cómo repartir los leads.';
    end if;
    if jsonb_typeof(v_targets) <> 'array' then
        raise exception using errcode = '22023', message = 'Plan de reparto inválido.';
    end if;

    select count(*) into v_total
      from public.lead_advisor_attend_conversations(v_request.organization_id, v_request.user_id);

    -- Destinos: miembros activos del negocio, nunca quien se va, sin repetir.
    for v_item in select * from jsonb_array_elements(v_targets) loop
        begin
            v_user := (v_item->>'userId')::uuid;
        exception when others then
            raise exception using errcode = '22023', message = 'Plan de reparto inválido.';
        end;
        v_count := coalesce(nullif(v_item->>'count', '')::int, 0);
        if v_user = v_request.user_id then
            raise exception using errcode = '22023', message = 'No se le pueden pasar los leads a la misma persona.';
        end if;
        if v_user = any(v_ids) then
            raise exception using errcode = '22023', message = 'Un asesor aparece dos veces en el reparto.';
        end if;
        if v_count < 0 then
            raise exception using errcode = '22023', message = 'Las cantidades no pueden ser negativas.';
        end if;
        if not exists (
            select 1 from public.organization_members m
            where m.organization_id = v_request.organization_id and m.user_id = v_user and m.status = 'active'
        ) then
            raise exception using errcode = '22023', message = 'Uno de los asesores elegidos ya no es miembro activo.';
        end if;
        v_ids := v_ids || v_user;
        v_remaining := v_remaining || v_count;
        v_sum := v_sum + v_count;
    end loop;

    if v_total > 0 then
        if v_mode = 'random' then
            -- Aleatorio: sin destinos elegidos, entre todos los candidatos de la vista previa. El reparto es parejo y
            -- el orden de los leads, al azar.
            if cardinality(v_ids) = 0 then
                select coalesce(array_agg((c->>'userId')::uuid), '{}') into v_ids
                  from jsonb_array_elements(public.lead_redistribution_preview(v_request.organization_id, v_request.user_id)->'candidates') c;
            end if;
            v_n := cardinality(v_ids);
            if v_n = 0 then
                raise exception using errcode = 'P0001', message = 'No hay otro asesor disponible para recibir esos leads.';
            end if;
            select coalesce(array_agg(x.id order by random()), '{}') into v_ids from unnest(v_ids) as x(id);
            v_remaining := '{}';
            for v_i in 1..v_n loop
                v_remaining := v_remaining || (v_total / v_n + case when v_i <= v_total % v_n then 1 else 0 end);
            end loop;
        else
            if cardinality(v_ids) = 0 then
                raise exception using errcode = '22023', message = 'Elige al menos un asesor.';
            end if;
            if v_sum <> v_total then
                raise exception using errcode = 'P0001',
                    message = format('Las cantidades suman %s y el asesor tiene %s leads por atender. Revisa el reparto.', v_sum, v_total);
            end if;
        end if;

        v_n := cardinality(v_ids);
        for v_lead in
            select l.conversation_id, l.product_value
              from public.lead_advisor_attend_conversations(v_request.organization_id, v_request.user_id) l
             order by case when v_mode = 'random' then random() else 0 end, l.assigned_at
        loop
            v_best := null;
            -- Primero un destino con cupo que cubra el producto del lead (salvo en aleatorio); si no, el de más cupo.
            if v_mode <> 'random' and v_lead.product_value is not null then
                for v_i in 1..v_n loop
                    if v_remaining[v_i] > 0 and exists (
                        select 1 from public.organization_member_products p
                        where p.organization_id = v_request.organization_id
                          and p.user_id = v_ids[v_i]
                          and p.product_value = v_lead.product_value
                    ) and (v_best is null or v_remaining[v_i] > v_remaining[v_best]) then
                        v_best := v_i;
                    end if;
                end loop;
            end if;
            if v_best is null then
                for v_i in 1..v_n loop
                    if v_remaining[v_i] > 0 and (v_best is null or v_remaining[v_i] > v_remaining[v_best]) then
                        v_best := v_i;
                    end if;
                end loop;
            end if;
            exit when v_best is null;

            update public.lead_assignments
               set assigned_user_id = v_ids[v_best],
                   assigned_by = 'transfer',
                   assigned_at = now(),
                   updated_at = now()
             where organization_id = v_request.organization_id
               and conversation_id = v_lead.conversation_id
               and status = 'open';
            v_remaining[v_best] := v_remaining[v_best] - 1;
            v_moved := v_moved + 1;
            v_distribution := jsonb_set(
                v_distribution, array[v_ids[v_best]::text],
                to_jsonb(coalesce((v_distribution->>v_ids[v_best]::text)::int, 0) + 1)
            );
        end loop;
    end if;

    -- Ausente: el reparto ya no le da leads nuevos. Lo que tenía ya pasó a los elegidos.
    insert into public.organization_member_lead_settings (
        organization_id, user_id, available, availability_changed_at, availability_changed_by, updated_by
    ) values (
        v_request.organization_id, v_request.user_id, false, now(), p_decided_by, p_decided_by
    )
    on conflict (organization_id, user_id) do update
        set available = false,
            availability_changed_at = now(),
            availability_changed_by = p_decided_by,
            updated_by = p_decided_by;

    update public.lead_availability_requests
       set status = 'approved',
           decided_at = now(),
           decided_by = p_decided_by,
           decision_note = nullif(btrim(coalesce(p_note, '')), ''),
           distribution = v_distribution,
           moved_count = v_moved
     where id = p_request_id;

    return jsonb_build_object('moved', v_moved, 'distribution', v_distribution, 'mode', v_mode);
end;
$$;

revoke all on function public.approve_lead_availability_request(uuid, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.approve_lead_availability_request(uuid, jsonb, uuid, text) to service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
create or replace function public.set_my_lead_availability(
    p_organization_id uuid,
    p_available boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_user uuid := auth.uid();
    v_role text;
    v_previous boolean;
begin
    if v_user is null then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if p_organization_id is null or p_available is null then
        raise exception 'Faltan datos' using errcode = '22023';
    end if;

    select m.role::text into v_role
      from public.organization_members m
     where m.organization_id = p_organization_id
       and m.user_id = v_user
       and m.status = 'active';
    if not found then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    -- Mismo criterio de «asesor» que el reparto: marcarse ausente no tiene sentido para quien nunca
    -- recibe leads, y no debe poder crear filas a nombre de cualquier miembro.
    if not (v_role = 'operator' or exists (
        select 1 from public.organization_member_products omp
         where omp.organization_id = p_organization_id and omp.user_id = v_user)) then
        raise exception 'Solo los asesores reciben leads' using errcode = '42501';
    end if;

    -- Apagarse pasa por un administrador (2026-12-01): sus leads por atender tienen que quedar con alguien.
    -- La solicitud la abre lead-availability-api (request_off). Prenderse sigue siendo directo.
    if not p_available then
        raise exception using errcode = 'P0001',
            message = 'Para dejar de recibir leads, envía la solicitud a un administrador.';
    end if;

    select s.available into v_previous
      from public.organization_member_lead_settings s
     where s.organization_id = p_organization_id and s.user_id = v_user;

    insert into public.organization_member_lead_settings (
        organization_id, user_id, available, availability_changed_at, availability_changed_by, updated_by
    )
    values (p_organization_id, v_user, p_available, now(), v_user, v_user)
    on conflict (organization_id, user_id) do update
        set available = excluded.available,
            availability_changed_at = now(),
            availability_changed_by = v_user,
            updated_by = v_user;

    -- Prenderse cierra cualquier solicitud que quedara abierta: ya no tiene sentido aprobarla.
    update public.lead_availability_requests
       set status = 'cancelled', decided_at = now(), decided_by = v_user
     where organization_id = p_organization_id and user_id = v_user and status = 'pending';

    -- `auditedAction()` vive en Deno; desde SQL se escribe la fila a mano con la misma forma.
    insert into public.organization_action_log (
        organization_id, actor_user_id, actor_role, source, action,
        resource_type, resource_id, previous_value, new_value, result
    )
    values (
        p_organization_id, v_user, v_role, 'rpc', 'set_my_lead_availability',
        'member', v_user::text,
        jsonb_build_object('available', coalesce(v_previous, true)),
        jsonb_build_object('available', p_available),
        'success'
    );

    return jsonb_build_object('available', p_available);
end;
$function$;

revoke all on function public.set_my_lead_availability(uuid, boolean) from public, anon;
grant execute on function public.set_my_lead_availability(uuid, boolean) to authenticated, service_role;
