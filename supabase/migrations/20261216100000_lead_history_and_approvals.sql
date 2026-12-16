-- Bandejas y aprobaciones, fase 4 (datos y API): Historial de leads v2, solicitudes de aprobación y
-- «Leads por atender» v4 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5-§7, decisiones P-1 a P-3 del dueño).
--
-- Qué cambia:
--   1. public.lead_history_entries: cada lead que una persona cerró. Un lead está «en el Historial» mientras su
--      entrada no tenga `returned_at`. Reemplaza a lead_attend_outcomes como fuente del Historial (la vieja se
--      conserva como evidencia y `lead_history()` todavía lee lo que ella siga recibiendo).
--   2. public.lead_approval_requests: lo que un asesor pide y un administrador decide. Evidencia: no se purga.
--   3. Funciones internas `lead_workflow_*` (solo service_role): las usa la Edge Function `lead-workflow-api`.
--      NO se reutilizan `assign_lead_to_member` ni `close_lead_to_history` porque leen `auth.uid()` (la función corre
--      con service_role, donde es nulo) y la segunda escribe la tabla vieja.
--   4. public.leads_to_attend() v4: la bandeja sale de la ETIQUETA VIVA (`tiene_dudas` y `gestion_humana`) y de la
--      asignación abierta, ya no del motor de calificación. Misma forma de salida que la v3 (20261201150000): la
--      pantalla no cambia. Fuera de horario y fallas del modelo (P-3) ya no entran: van al Listado.
--   5. public.lead_history() v2: lee las entradas (más lo que lead_attend_outcomes siga recibiendo), con la etiqueta
--      de salida, el origen y los datos de la cita o la venta.
--   6. public.lead_previous_lead(): el lead anterior de la misma persona (la ficha del «lead extra»).
--
-- Reproducible sobre una base vacía: solo tablas nuevas y funciones; nada depende de datos.

-- 1 ---------------------------------------------------------------------------------------------------------
create table if not exists public.lead_history_entries (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    conversation_id text not null check (conversation_id ~ '^-?[0-9]+$'),
    chatwoot_contact_id bigint,
    -- A quién se le cuenta (el asesor dueño del lead; si lo hizo un administrador, igual el dueño).
    owner_user_id uuid references auth.users(id) on delete set null,
    -- La etiqueta con la que salió: solicita_informacion, interesado, desinteresado, cita_agendada_humano,
    -- venta_exitosa o venta_perdida. Sin CHECK a propósito: los datos migrados traen la que tenían.
    exit_label text not null check (btrim(exit_label) <> ''),
    origin text not null check (origin in ('resolved', 'sale', 'lost', 'migration', 'sent_to_history')),
    -- Monto de una venta; fecha y hora de una cita o de una venta.
    amount numeric check (amount is null or amount >= 0),
    event_date date,
    event_time time,
    -- Quién pulsó de verdad, y a nombre de quién si lo hizo Simplia o un administrador por el asesor.
    actor_user_id uuid references auth.users(id) on delete set null,
    on_behalf_of_user_id uuid references auth.users(id) on delete set null,
    closed_at timestamptz not null default now(),
    -- Cuando el lead vuelve a «Leads por atender». Nulo = sigue en el Historial.
    returned_at timestamptz,
    returned_by uuid references auth.users(id) on delete set null,
    -- La conversación anterior de la misma persona (el «lead extra» nace de una conversación resuelta).
    previous_conversation_id text,
    -- La entrada que reemplazó a una fila de lead_attend_outcomes: evita repetirla al migrar y al listar.
    legacy_outcome_id uuid,
    -- Cuándo se reflejó en Chatwoot (etiqueta, `en_historial` y conversación resuelta). Nulo = pendiente: lo
    -- recoge la acción `sync_history_mirror` de lead-workflow-api (los datos migrados nacen así).
    chatwoot_synced_at timestamptz,
    created_at timestamptz not null default now()
);

-- Un lead está una sola vez en el Historial a la vez. Parcial: las entradas que ya volvieron no cuentan, y todo
-- `on conflict` sobre este índice debe llevar el mismo predicado (42P10 si no).
create unique index if not exists lead_history_entries_one_open
    on public.lead_history_entries (organization_id, conversation_id)
    where returned_at is null;
create unique index if not exists lead_history_entries_legacy_outcome
    on public.lead_history_entries (legacy_outcome_id)
    where legacy_outcome_id is not null;
create index if not exists lead_history_entries_recent_idx
    on public.lead_history_entries (organization_id, closed_at desc);
create index if not exists lead_history_entries_owner_idx
    on public.lead_history_entries (organization_id, owner_user_id, closed_at desc);
create index if not exists lead_history_entries_contact_idx
    on public.lead_history_entries (organization_id, chatwoot_contact_id)
    where chatwoot_contact_id is not null;
create index if not exists lead_history_entries_unsynced_idx
    on public.lead_history_entries (organization_id)
    where chatwoot_synced_at is null and returned_at is null;

comment on table public.lead_history_entries is
    'Leads que una persona cerró (Historial de leads). Abierta = returned_at nulo. Evidencia de gestión: nunca se purga por antigüedad. Se lee con lead_history(); la escribe lead-workflow-api con service_role.';

alter table public.lead_history_entries enable row level security;
-- Sin políticas: se lee con lead_history() y se escribe con lead_workflow_open_history().
revoke all on table public.lead_history_entries from anon, authenticated;

-- 2 ---------------------------------------------------------------------------------------------------------
create table if not exists public.lead_approval_requests (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    type text not null check (type in (
        'listado_request', 'send_to_listado', 'send_to_advisor', 'follow_up_request', 'history_send_to_advisor',
        'history_request', 'sale_won', 'sale_lost', 'manual_sale', 'import_leads', 'availability'
    )),
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'obsolete')),
    -- Nulo en los tipos que no son de un lead (venta manual, importación, disponibilidad).
    conversation_id text check (conversation_id is null or conversation_id ~ '^-?[0-9]+$'),
    -- Quién lo pide y a quién se le cuenta; si lo pidió Simplia por un asesor, `actor_user_id` es Simplia.
    requester_user_id uuid references auth.users(id) on delete set null,
    actor_user_id uuid references auth.users(id) on delete set null,
    on_behalf_of_user_id uuid references auth.users(id) on delete set null,
    payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
    decided_by uuid references auth.users(id) on delete set null,
    decided_at timestamptz,
    -- El motivo del rechazo o de por qué «Ya no aplica».
    decision_reason text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Una sola solicitud pendiente por lead y tipo. Parcial: las resueltas no cuentan. Sin conversación (venta
-- manual, importación) los nulos no chocan entre sí, y esos tipos se limitan en su propia función.
create unique index if not exists lead_approval_requests_one_pending
    on public.lead_approval_requests (organization_id, conversation_id, type)
    where status = 'pending';
create index if not exists lead_approval_requests_pending_idx
    on public.lead_approval_requests (organization_id, created_at desc)
    where status = 'pending';
create index if not exists lead_approval_requests_requester_idx
    on public.lead_approval_requests (organization_id, requester_user_id, created_at desc);

comment on table public.lead_approval_requests is
    'Solicitudes del asesor que decide un administrador (Aprobaciones). Se revalidan al aprobar: si el lead ya cambió, quedan obsolete con su motivo. Evidencia: nunca se purga por antigüedad.';

alter table public.lead_approval_requests enable row level security;
revoke all on table public.lead_approval_requests from anon, authenticated;

-- 3 ---------------------------------------------------------------------------------------------------------
-- Una fecha de texto de Chatwoot que puede venir mal escrita: nunca aborta, devuelve nulo.
create or replace function public.lead_workflow_safe_date(p_value text)
returns date
language plpgsql
stable
set search_path = public
as $$
begin
    if p_value is null or left(btrim(p_value), 10) !~ '^\d{4}-\d{2}-\d{2}$' then
        return null;
    end if;
    return left(btrim(p_value), 10)::date;
exception when others then
    return null;
end;
$$;

revoke all on function public.lead_workflow_safe_date(text) from public, anon, authenticated;
grant execute on function public.lead_workflow_safe_date(text) to service_role;

-- Pone (o cambia) al asesor de un lead. Es `assign_lead_to_member` con el actor explícito: aquella lee auth.uid(),
-- que con service_role es nulo. `assigned_at` nuevo es lo que hace reaparecer al lead en «Leads por atender».
create or replace function public.lead_workflow_assign(
    p_organization_id uuid,
    p_conversation_id text,
    p_user_id uuid,
    p_assigned_by text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_previous uuid;
    v_previous_status text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;
    if p_assigned_by not in ('auto', 'admin', 'transfer', 'claim') then
        raise exception using errcode = '22023', message = 'Origen de asignación inválido.';
    end if;
    if p_user_id is null or not exists (
        select 1 from public.organization_members m
        where m.organization_id = p_organization_id and m.user_id = p_user_id and m.status = 'active'
    ) then
        raise exception using errcode = '22023', message = 'Esa persona no es miembro activo del negocio.';
    end if;

    select la.assigned_user_id, la.status into v_previous, v_previous_status
      from public.lead_assignments la
     where la.organization_id = p_organization_id and la.conversation_id = v_conversation;

    insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by, assigned_at)
    values (p_organization_id, v_conversation, p_user_id, 'open', p_assigned_by, now())
    on conflict (organization_id, conversation_id) do update
       set assigned_user_id = excluded.assigned_user_id,
           status = 'open',
           assigned_by = excluded.assigned_by,
           assigned_at = now(),
           closed_at = null,
           updated_at = now();

    return jsonb_build_object('previous_user_id', v_previous, 'previous_status', v_previous_status);
end;
$$;

revoke all on function public.lead_workflow_assign(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.lead_workflow_assign(uuid, text, uuid, text) to service_role;

-- Reparte con la escalera de siempre (assign_lead_to_advisor) y, si no hay ningún asesor que lo reciba, cae en el
-- administrador con menos leads abiertos: ningún lead que necesita a una persona se queda sin dueño.
create or replace function public.lead_workflow_assign_auto(
    p_organization_id uuid,
    p_conversation_id text,
    p_product_value text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_chosen uuid;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;

    v_chosen := public.assign_lead_to_advisor(p_organization_id, v_conversation, p_product_value, null);
    if v_chosen is not null then
        return v_chosen;
    end if;

    select m.user_id into v_chosen
      from public.organization_members m
      left join public.organization_member_lead_settings s
        on s.organization_id = m.organization_id and s.user_id = m.user_id
     where m.organization_id = p_organization_id
       and m.status = 'active'
       and m.role = any (array['company_owner', 'company_admin', 'project_admin']::public.app_role[])
       and coalesce(s.available, true)
     order by (select count(*) from public.lead_assignments la
                where la.organization_id = p_organization_id
                  and la.assigned_user_id = m.user_id
                  and la.status = 'open') asc,
              random()
     limit 1;

    if v_chosen is not null then
        insert into public.lead_assignments (organization_id, conversation_id, assigned_user_id, status, assigned_by, assigned_at)
        values (p_organization_id, v_conversation, v_chosen, 'open', 'auto', now())
        on conflict (organization_id, conversation_id) do update
           set assigned_user_id = excluded.assigned_user_id,
               status = 'open',
               assigned_by = 'auto',
               assigned_at = now(),
               closed_at = null,
               updated_at = now();
    end if;
    return v_chosen;
end;
$$;

revoke all on function public.lead_workflow_assign_auto(uuid, text, text) from public, anon, authenticated;
grant execute on function public.lead_workflow_assign_auto(uuid, text, text) to service_role;

-- Pasa un lead al Historial: crea la entrada (o actualiza la abierta, por ejemplo una cita que pasa a venta) y
-- cierra su asignación, lo que libera al asesor en el reparto.
create or replace function public.lead_workflow_open_history(
    p_organization_id uuid,
    p_conversation_id text,
    p_exit_label text,
    p_origin text,
    p_owner_user_id uuid default null,
    p_actor_user_id uuid default null,
    p_on_behalf_of_user_id uuid default null,
    p_amount numeric default null,
    p_event_date date default null,
    p_event_time time default null,
    p_contact_id bigint default null,
    p_mirror_synced boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_contact bigint := p_contact_id;
    v_previous text;
    v_id uuid;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;
    if p_origin not in ('resolved', 'sale', 'lost', 'migration', 'sent_to_history') then
        raise exception using errcode = '22023', message = 'Origen inválido.';
    end if;
    if nullif(btrim(coalesce(p_exit_label, '')), '') is null then
        raise exception using errcode = '22023', message = 'Falta la etiqueta de salida.';
    end if;

    if v_contact is null and v_conversation ~ '^[0-9]+$' then
        select cv.chatwoot_contact_id into v_contact
          from cw.conversations_current_v2 cv
         where cv.organization_id = p_organization_id and cv.chatwoot_conversation_id = v_conversation::bigint;
    end if;

    -- El lead anterior de la misma persona: el «lead extra» nace de una conversación resuelta (cita, venta o
    -- venta perdida), y su ficha enlaza a ese.
    if v_contact is not null then
        select e.conversation_id into v_previous
          from public.lead_history_entries e
         where e.organization_id = p_organization_id
           and e.chatwoot_contact_id = v_contact
           and e.conversation_id <> v_conversation
           and e.exit_label in ('cita_agendada_humano', 'venta_exitosa', 'venta_perdida')
         order by e.closed_at desc
         limit 1;
    end if;

    insert into public.lead_history_entries (
        organization_id, conversation_id, chatwoot_contact_id, owner_user_id, exit_label, origin, amount,
        event_date, event_time, actor_user_id, on_behalf_of_user_id, previous_conversation_id, chatwoot_synced_at
    ) values (
        p_organization_id, v_conversation, v_contact, p_owner_user_id, btrim(p_exit_label), p_origin, p_amount,
        p_event_date, p_event_time, p_actor_user_id, p_on_behalf_of_user_id, v_previous,
        case when p_mirror_synced then now() end
    )
    on conflict (organization_id, conversation_id) where returned_at is null
    do update set
        exit_label = excluded.exit_label,
        origin = excluded.origin,
        owner_user_id = coalesce(excluded.owner_user_id, public.lead_history_entries.owner_user_id),
        amount = coalesce(excluded.amount, public.lead_history_entries.amount),
        event_date = coalesce(excluded.event_date, public.lead_history_entries.event_date),
        event_time = coalesce(excluded.event_time, public.lead_history_entries.event_time),
        chatwoot_contact_id = coalesce(excluded.chatwoot_contact_id, public.lead_history_entries.chatwoot_contact_id),
        actor_user_id = excluded.actor_user_id,
        on_behalf_of_user_id = excluded.on_behalf_of_user_id,
        closed_at = now(),
        chatwoot_synced_at = excluded.chatwoot_synced_at
    returning id into v_id;

    perform public.close_lead_assignment(p_organization_id, v_conversation);
    return v_id;
end;
$$;

revoke all on function public.lead_workflow_open_history(uuid, text, text, text, uuid, uuid, uuid, numeric, date, time, bigint, boolean) from public, anon, authenticated;
grant execute on function public.lead_workflow_open_history(uuid, text, text, text, uuid, uuid, uuid, numeric, date, time, bigint, boolean) to service_role;

-- Saca al lead del Historial (vuelve a «Leads por atender»). Devuelve la entrada, o nulo si no estaba en el Historial.
create or replace function public.lead_workflow_return_history(
    p_organization_id uuid,
    p_conversation_id text,
    p_returned_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_id uuid;
    v_owner uuid;
    v_label text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_conversation is null or v_conversation !~ '^-?[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;

    update public.lead_history_entries e
       set returned_at = now(), returned_by = p_returned_by
     where e.organization_id = p_organization_id
       and e.conversation_id = v_conversation
       and e.returned_at is null
    returning e.id, e.owner_user_id, e.exit_label into v_id, v_owner, v_label;
    if v_id is null then
        return null;
    end if;
    return jsonb_build_object('entry_id', v_id, 'owner_user_id', v_owner, 'exit_label', v_label);
end;
$$;

revoke all on function public.lead_workflow_return_history(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.lead_workflow_return_history(uuid, text, uuid) to service_role;

-- «Enviar al Listado» saca la solicitud de calificación del estado `handoff`. Sin esto, authorize_booking sigue
-- bloqueando la reserva aunque el lead ya esté en el Listado. Es la misma transición que hace el motor cuando el
-- cliente retoma una derivación pedida desde los datos (status `qualified`, sin las marcas de derivación). La
-- revisión sube para que un turno en curso reintente en vez de pisar el cambio.
create or replace function public.lead_workflow_release_handoff(p_organization_id uuid, p_conversation_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_released integer;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    update public.qualification_requests r
       set status = 'qualified',
           revision = r.revision + 1,
           state = case
               when r.state is null or jsonb_typeof(r.state) <> 'object' then r.state
               else jsonb_set(
                   r.state - 'handoffReason' - 'handoffNodeKey' - 'handoffFromData' - 'handoffAfterData' - 'handoffFieldKeys',
                   '{status}', '"qualified"'::jsonb
               )
           end
     where r.organization_id = p_organization_id
       and r.conversation_id = p_conversation_id
       and r.closed_at is null
       and r.status = 'handoff';
    get diagnostics v_released = row_count;
    return v_released;
end;
$$;

revoke all on function public.lead_workflow_release_handoff(uuid, text) from public, anon, authenticated;
grant execute on function public.lead_workflow_release_handoff(uuid, text) to service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
-- «Leads por atender» v4. Misma forma de salida que la v3: no se borra la función, se reemplaza.
--   * Entran los leads con la etiqueta viva `tiene_dudas` (lo pidió el cliente) o `gestion_humana` (lo pasó el árbol
--     o una persona), cada uno con su asesor de lead_assignments. Sin asesor sale «Sin asignar» para el administrador.
--   * Un asesor (operator) solo recibe lo suyo; lo recorta el servidor (lead_attend_sees_everything).
--   * Sale cuando hay una entrada abierta en el Historial, o una salida de lead_attend_outcomes más nueva que su
--     asignación (la pantalla vieja todavía puede escribirla).
--   * Fuera de horario y fallas del modelo (P-3) ya no se listan: van al Listado. Los motivos `assistant_failed`,
--     `out_of_hours`, `data_*`, `postponed` y `booked` ya no se producen; el tipo de la pantalla los conserva.
--   * p_days se conserva por compatibilidad y se ignora: la etiqueta no caduca.
create or replace function public.leads_to_attend(p_organization_id uuid, p_days integer default 30, p_limit integer default 200)
returns table (
    conversation_id text,
    reason text,
    priority smallint,
    waiting_since timestamptz,
    product text,
    lead_name text,
    contact text,
    missing_fields text[],
    appointment_date date,
    appointment_time time,
    assigned_user_id uuid,
    assigned_user_name text,
    last_human_reply_at timestamptz,
    assigned_by text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    -- Nulo = ve todo el negocio. Si no, solo los leads asignados a esta persona (el asesor).
    v_scope_user uuid;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_scope_user := case when public.lead_attend_sees_everything(p_organization_id) then null else auth.uid() end;

    return query
    with labelled as (
        select cv.chatwoot_conversation_id::text as conv_id,
            case when cv.labels && array['tiene_dudas'] then 'tiene_dudas' else 'gestion_humana' end as lead_label,
            cv.nombre_completo as cv_name,
            cv.celular as cv_phone,
            cv.correo as cv_email,
            coalesce(cv.last_message_at, cv.last_activity_at_chatwoot, cv.created_at_chatwoot, cv.created_at) as seen_at
        from cw.conversations_current_v2 cv
        where cv.organization_id = p_organization_id
          and cv.labels && array['tiene_dudas', 'gestion_humana']
    ),
    placed as (
        select l.*,
            la.assigned_user_id as owner_id,
            la.assigned_at as owner_since,
            la.assigned_by as owner_by,
            la.product_value as owner_product,
            case when l.lead_label = 'tiene_dudas' then 'asked_for_person'
                 when la.assigned_by in ('admin', 'transfer', 'claim') then 'assigned'
                 else 'handed_off' end as lead_reason,
            (case when l.lead_label = 'tiene_dudas' then 1
                  when la.assigned_by in ('admin', 'transfer', 'claim') then 2
                  else 3 end)::smallint as lead_rank
        from labelled l
        left join public.lead_assignments la
          on la.organization_id = p_organization_id
         and la.conversation_id = l.conv_id
         and la.status = 'open'
        where not exists (
            select 1 from public.lead_history_entries e
            where e.organization_id = p_organization_id
              and e.conversation_id = l.conv_id
              and e.returned_at is null
        )
          and not exists (
            select 1 from public.lead_attend_outcomes o
            where o.organization_id = p_organization_id
              and o.conversation_id = l.conv_id
              and o.created_at >= coalesce(la.assigned_at, '-infinity'::timestamptz)
        )
    ),
    final as (
        select p.conv_id, p.lead_reason, p.lead_rank,
            coalesce(p.owner_since, p.seen_at) as since,
            coalesce(p.owner_product, req.product) as lead_product,
            coalesce(req.lead_name, nullif(btrim(p.cv_name), '')) as lead_display_name,
            coalesce(req.contact, nullif(btrim(p.cv_phone), ''), nullif(btrim(p.cv_email), '')) as lead_contact,
            p.owner_id,
            coalesce(nullif(btrim(up.display_name), ''), up.email) as owner_name,
            (select max(h.replied_at) from public.lead_human_replies h
              where h.organization_id = p_organization_id
                and h.conversation_id = p.conv_id
                and h.replied_at >= coalesce(p.owner_since, p.seen_at)) as last_reply,
            p.owner_by
        from placed p
        left join public.user_profiles up on up.id = p.owner_id
        left join lateral (
            select
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
                coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'phone'),
                    (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'email')) as contact,
                r.state->'captures'->>'producto_interes' as product
            from public.qualification_requests r
            where r.organization_id = p_organization_id and r.conversation_id = p.conv_id
            order by r.opened_at desc
            limit 1
        ) req on true
        where v_scope_user is null or p.owner_id = v_scope_user
    )
    select f.conv_id, f.lead_reason, f.lead_rank, f.since, f.lead_product, f.lead_display_name, f.lead_contact,
        '{}'::text[], null::date, null::time, f.owner_id, f.owner_name, f.last_reply, f.owner_by
    from final f
    order by f.lead_rank, f.since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
-- La firma de salida cambia (suma la etiqueta, el origen y los datos de la cita o la venta): hay que borrar la
-- vieja con su firma exacta (`drop … if exists` de otra firma no avisa).
drop function if exists public.lead_history(uuid, timestamptz, timestamptz, integer);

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
            e.event_date as src_date, e.event_time as src_time
        from public.lead_history_entries e
        where e.organization_id = p_organization_id
          and e.returned_at is null
        union all
        -- Lo que la pantalla vieja todavía escribe en lead_attend_outcomes y aún no es una entrada.
        select o.conversation_id, null::uuid,
            case o.outcome when 'appointment' then 'cita_agendada_humano' when 'sale' then 'venta_exitosa' else null end,
            case o.outcome when 'sale' then 'sale' when 'appointment' then 'resolved' else 'sent_to_history' end,
            o.credited_user_id, o.created_at, null::numeric, null::date, null::time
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
        select distinct on (s.conv_id) s.*
        from sources s
        where (p_from is null or s.src_at >= p_from)
          and (p_to is null or s.src_at < p_to)
        order by s.conv_id, s.src_at desc
    )
    select l.conv_id,
        case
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
        coalesce(req.product, la.product_value),
        l.src_id, l.src_label, l.src_origin, l.src_amount, l.src_date, l.src_time
    from latest l
    left join public.user_profiles up on up.id = l.src_owner
    left join public.lead_assignments la
      on la.organization_id = p_organization_id and la.conversation_id = l.conv_id
    left join cw.conversations_current_v2 cv
      on cv.organization_id = p_organization_id
     and cv.chatwoot_conversation_id = case when l.conv_id ~ '^[0-9]+$' then l.conv_id::bigint end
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

-- 6 ---------------------------------------------------------------------------------------------------------
-- El lead anterior de la misma persona (la ficha del «lead extra»): la conversación más reciente de ese contacto
-- que una persona cerró con cita, venta o venta perdida. Un asesor ve el enlace pero la conversación ajena no se
-- le abre (conversationsView).
create or replace function public.lead_previous_lead(p_organization_id uuid, p_conversation_id text)
returns table (
    previous_conversation_id text,
    exit_label text,
    closed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if p_conversation_id is null or p_conversation_id !~ '^[0-9]+$' then
        return;
    end if;

    return query
    select e.conversation_id, e.exit_label, e.closed_at
      from cw.conversations_current_v2 cur
      join public.lead_history_entries e
        on e.organization_id = cur.organization_id
       and e.chatwoot_contact_id = cur.chatwoot_contact_id
     where cur.organization_id = p_organization_id
       and cur.chatwoot_conversation_id = p_conversation_id::bigint
       and cur.chatwoot_contact_id is not null
       and e.conversation_id <> p_conversation_id
       and e.exit_label in ('cita_agendada_humano', 'venta_exitosa', 'venta_perdida')
     order by e.closed_at desc
     limit 1;
end;
$$;

revoke all on function public.lead_previous_lead(uuid, text) from public, anon;
grant execute on function public.lead_previous_lead(uuid, text) to authenticated, service_role;
