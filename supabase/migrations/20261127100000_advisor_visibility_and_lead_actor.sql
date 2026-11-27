-- Ver los leads de cualquier asesor, y dejar registro de quién actuó sobre cada lead.
--
-- Decisión del dueño (2026-11-27): un asesor puede ver y atender el lead de otro. El control no es
-- impedirlo, es que quede constancia de quién lo hizo y de quién era el lead. Así trabaja un equipo
-- comercial de verdad: si Lukas contesta un lead de Paolo porque Paolo no está, eso tiene que poder
-- pasar, y tiene que quedar escrito.

-- 1) Lectura de las asignaciones: cualquier miembro activo del negocio.
--
-- Hasta hoy un asesor solo leía SUS filas, así que no podía ni saber de quién era un lead ajeno —y
-- sin eso las pastillas «Lukas | Paolo | Todas» no pueden existir. Ablandar la LECTURA no toca la
-- protección real: el comentario de la política anterior («sin esto, un operador podría asignarse
-- los leads de otro») habla de la ESCRITURA, que sigue siendo exclusiva de `service_role`.
--
-- Y no expone nada nuevo sobre las conversaciones: `cw.conversations_current_v2` ya tiene una única
-- política por organización (`can_access_organization_data` → `is_organization_member`, ciega al
-- rol), así que cualquier miembro activo podía leer todas las conversaciones del negocio desde antes.
-- Lo que se revela aquí es a quién pertenece cada lead, que es justamente la función pedida.
drop policy if exists lead_assignments_scoped_read on public.lead_assignments;
create policy lead_assignments_scoped_read
on public.lead_assignments
for select to authenticated
using (public.is_organization_member(organization_id));

-- 2) La lista de asesores del selector, también para un asesor.
--
-- Antes exigía los roles que ven todo el negocio y le respondía 42501 a un operador, que es
-- precisamente quien necesita el selector.
create or replace function public.lead_assignment_advisors(p_organization_id uuid)
returns table (user_id uuid, display_name text, open_leads bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.is_organization_member(p_organization_id)) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select a.assigned_user_id,
        coalesce(nullif(trim(up.display_name), ''), up.email, 'Asesor'),
        count(*) filter (where a.status = 'open')::bigint
    from public.lead_assignments a
    left join public.user_profiles up on up.id = a.assigned_user_id
    where a.organization_id = p_organization_id
      and a.assigned_user_id is not null
    group by a.assigned_user_id, up.display_name, up.email
    order by 2;
end;
$$;

revoke all on function public.lead_assignment_advisors(uuid) from public, anon;
grant execute on function public.lead_assignment_advisors(uuid) to authenticated, service_role;

-- 3) Quién cambió la etapa de un lead, y de quién era ese lead.
--
-- `cw.conversation_label_events_v2` es el registro de todo cambio de etapa —la acción más frecuente
-- del producto— y no tenía columna de actor: quedaba `event_source = 'dashboard'` y nada más.
--
-- **Lo estampa Postgres, no el navegador.** Esa tabla la inserta el propio cliente
-- (`LabelEventClient.ts`) y su RLS es `for all to authenticated`, así que una columna rellenada desde
-- el front sería autodeclarada: cualquiera podría atribuir su acción a un compañero. El trigger
-- sobreescribe lo que venga en el payload con `auth.uid()`, así que no hay nada que falsificar.
--
-- Con `service_role` (el webhook de Chatwoot, el sync, n8n) `auth.uid()` es nulo y la fila queda sin
-- actor: son automáticas y así se distinguen de las humanas.
alter table cw.conversation_label_events_v2
    add column if not exists actor_user_id uuid references auth.users(id) on delete set null;

-- La otra mitad del pedido: «aunque era de Paolo». Se congela en el momento del evento porque la
-- asignación puede cambiar después, y entonces el registro contaría otra historia.
alter table cw.conversation_label_events_v2
    add column if not exists assigned_user_id_at_event uuid references auth.users(id) on delete set null;

create index if not exists conversation_label_events_v2_actor_idx
    on cw.conversation_label_events_v2 (organization_id, actor_user_id, occurred_at desc);

create or replace function cw.stamp_label_event_actor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Un usuario con sesión no puede decidir a quién se atribuye su acción.
    if auth.uid() is not null then
        new.actor_user_id := auth.uid();
    end if;

    -- De quién era el lead en este instante. `lead_assignments` es única por
    -- (organization_id, conversation_id), así que es una sola lectura por índice.
    if new.assigned_user_id_at_event is null then
        select a.assigned_user_id into new.assigned_user_id_at_event
        from public.lead_assignments a
        where a.organization_id = new.organization_id
          and a.conversation_id = new.chatwoot_conversation_id::text;
    end if;

    return new;
end;
$$;

drop trigger if exists stamp_label_event_actor on cw.conversation_label_events_v2;
create trigger stamp_label_event_actor
    before insert on cw.conversation_label_events_v2
    for each row execute function cw.stamp_label_event_actor();

-- 4) Los nombres del equipo, para poder mostrar QUIÉN hizo cada cosa.
--
-- `public.user_profiles` tiene RLS de «solo yo» (`auth.uid() = id`), así que el navegador no puede
-- resolver el nombre de un compañero. Ajustes → Actividad ya leía `actor_user_id` y lo descartaba
-- justamente por esto, pese a que la tarjeta promete «quién configuró qué».
--
-- Se entrega solo a miembros del mismo negocio y solo nombre/correo/rol: lo mínimo para poner una
-- cara al lado de una acción.
create or replace function public.organization_member_names(p_organization_id uuid)
returns table (user_id uuid, display_name text, email text, role text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.check_is_platform_admin()
        or public.is_organization_member(p_organization_id)) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select m.user_id,
        nullif(trim(up.display_name), ''),
        up.email,
        m.role::text
    from public.organization_members m
    left join public.user_profiles up on up.id = m.user_id
    where m.organization_id = p_organization_id;
end;
$$;

revoke all on function public.organization_member_names(uuid) from public, anon;
grant execute on function public.organization_member_names(uuid) to authenticated, service_role;

comment on column cw.conversation_label_events_v2.actor_user_id is
    'Persona que provocó el cambio de etapa. Lo estampa el trigger con auth.uid(); nulo cuando lo escribe un proceso automático (webhook, sync, n8n).';
comment on column cw.conversation_label_events_v2.assigned_user_id_at_event is
    'Asesor al que estaba asignado el lead en ese instante. Congelado a propósito: la asignación puede cambiar después.';
