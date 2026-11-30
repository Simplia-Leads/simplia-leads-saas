-- Reparto por asesor: producto exclusivo, horario, peso y disponibilidad.
--
-- Decisión del dueño (2026-11-30, docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md):
--   · La configuración es POR ASESOR, no un modo del negocio.
--   · Productos EXCLUSIVOS: quien tiene productos recibe solo esos. Sin productos = generalista.
--   · Un lead sin producto —o con un producto que nadie cubre— va a los generalistas; si no hay
--     generalistas, a todos. Hasta hoy iba a «Sin asignar»: en un negocio sin preguntas filtro el
--     asesor NUNCA se enteraba de una derivación.
--   · El producto gana al turno: entre quienes cubren el producto se prefiere a quien está en turno,
--     y si ninguno lo está se reparte igual entre ellos. Ningún lead se queda sin dueño por la hora.
--   · Peso 0.5 / 1 / 2 / 3 («la mitad / normal / el doble / el triple»).
--   · Disponible/Ausente: lo marca el propio asesor o el dueño. Ausente no recibe nada nuevo.

-- =============================================================================
-- 1. Configuración de reparto por asesor
-- =============================================================================
-- No va en `user_profiles`: su política `update_self_profile` deja a cada usuario escribir su propia
-- fila sin mirar la columna, y un asesor podría subirse el peso. Aquí la escritura es solo de
-- `service_role` (Edge Function auditada) y de `set_my_lead_availability`, que solo toca
-- `available` y solo la fila de quien llama.
--
-- Sin fila = peso 1, disponible y siempre en turno: un negocio que nunca abre esta pantalla reparte
-- exactamente como antes.
create table if not exists public.organization_member_lead_settings (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    weight numeric not null default 1 check (weight in (0.5, 1, 2, 3)),
    available boolean not null default true,
    availability_changed_at timestamptz,
    availability_changed_by uuid references auth.users(id) on delete set null,
    -- false = siempre en turno; los días de abajo se ignoran. Así guardar un horario a medias no
    -- deja a un asesor fuera del reparto sin que el dueño lo haya decidido.
    has_schedule boolean not null default false,
    -- Misma forma que bre.service_hours, y misma lectura: un día habilitado sin horas no está en turno,
    -- y start > end cruza la medianoche.
    monday_enabled boolean not null default true,
    monday_start time default '09:00',
    monday_end time default '18:00',
    tuesday_enabled boolean not null default true,
    tuesday_start time default '09:00',
    tuesday_end time default '18:00',
    wednesday_enabled boolean not null default true,
    wednesday_start time default '09:00',
    wednesday_end time default '18:00',
    thursday_enabled boolean not null default true,
    thursday_start time default '09:00',
    thursday_end time default '18:00',
    friday_enabled boolean not null default true,
    friday_start time default '09:00',
    friday_end time default '18:00',
    saturday_enabled boolean not null default false,
    saturday_start time,
    saturday_end time,
    sunday_enabled boolean not null default false,
    sunday_start time,
    sunday_end time,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null,
    primary key (organization_id, user_id)
);

comment on table public.organization_member_lead_settings is
    'Cómo recibe leads cada asesor: peso, disponibilidad y turno semanal (en bre.agenda_configs.timezone). Sin fila = peso 1, disponible y siempre en turno. Lo lee assign_lead_to_advisor.';

drop trigger if exists organization_member_lead_settings_updated_at on public.organization_member_lead_settings;
create trigger organization_member_lead_settings_updated_at
    before update on public.organization_member_lead_settings
    for each row execute function public.update_updated_at();

alter table public.organization_member_lead_settings enable row level security;

-- Lectura para todo el equipo: el asesor necesita ver su propio interruptor, y la pantalla de Equipo
-- muestra la configuración de todos. No hay nada sensible: peso, horario y si está de vacaciones.
drop policy if exists organization_member_lead_settings_read on public.organization_member_lead_settings;
create policy organization_member_lead_settings_read
on public.organization_member_lead_settings
for select to authenticated
using (public.check_is_platform_admin() or public.is_organization_member(organization_id));

-- Una política sin su `grant` es letra muerta (CLAUDE.md). Solo SELECT: las escrituras van por la
-- Edge Function (service_role) y por la RPC de abajo.
grant select on public.organization_member_lead_settings to authenticated;
grant all on public.organization_member_lead_settings to service_role;

-- =============================================================================
-- 2. ¿Está en turno este asesor ahora?
-- =============================================================================
-- Copia literal de la rama por día de `public.service_hours_open_at` (20260805120000), que a su vez
-- es espejo de computeServiceHoursLiveStatus(). Mismo cruce de medianoche, misma regla de «habilitado
-- sin horas = fuera de turno». Paridad: tests/domain/advisorShiftParity.test.mjs.
create or replace function public.advisor_on_shift_at(
    p_settings public.organization_member_lead_settings,
    p_timezone text,
    p_at timestamptz default now()
)
returns boolean
language plpgsql
stable
set search_path to 'public'
as $function$
declare
    v_local timestamp;
    v_dow integer;
    v_minutes integer;
    v_enabled boolean;
    v_start time;
    v_end time;
    v_start_minutes integer;
    v_end_minutes integer;
begin
    -- Sin fila o sin horario cargado: siempre en turno.
    if p_settings.user_id is null or not coalesce(p_settings.has_schedule, false) then
        return true;
    end if;

    v_local := p_at at time zone coalesce(nullif(btrim(p_timezone), ''), 'America/Guayaquil');
    v_dow := extract(dow from v_local)::integer; -- 0 = domingo
    v_minutes := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;

    case v_dow
        when 0 then v_enabled := p_settings.sunday_enabled;    v_start := p_settings.sunday_start;    v_end := p_settings.sunday_end;
        when 1 then v_enabled := p_settings.monday_enabled;    v_start := p_settings.monday_start;    v_end := p_settings.monday_end;
        when 2 then v_enabled := p_settings.tuesday_enabled;   v_start := p_settings.tuesday_start;   v_end := p_settings.tuesday_end;
        when 3 then v_enabled := p_settings.wednesday_enabled; v_start := p_settings.wednesday_start; v_end := p_settings.wednesday_end;
        when 4 then v_enabled := p_settings.thursday_enabled;  v_start := p_settings.thursday_start;  v_end := p_settings.thursday_end;
        when 5 then v_enabled := p_settings.friday_enabled;    v_start := p_settings.friday_start;    v_end := p_settings.friday_end;
        else        v_enabled := p_settings.saturday_enabled;  v_start := p_settings.saturday_start;  v_end := p_settings.saturday_end;
    end case;

    if not coalesce(v_enabled, false) or v_start is null or v_end is null then
        return false;
    end if;

    v_start_minutes := extract(hour from v_start)::integer * 60 + extract(minute from v_start)::integer;
    v_end_minutes := extract(hour from v_end)::integer * 60 + extract(minute from v_end)::integer;

    if v_start_minutes <= v_end_minutes then
        return v_minutes >= v_start_minutes and v_minutes < v_end_minutes;
    end if;

    return v_minutes >= v_start_minutes or v_minutes < v_end_minutes;
end;
$function$;

revoke all on function public.advisor_on_shift_at(public.organization_member_lead_settings, text, timestamptz)
    from public, anon, authenticated;
grant execute on function public.advisor_on_shift_at(public.organization_member_lead_settings, text, timestamptz)
    to service_role;

-- =============================================================================
-- 3. Por qué le tocó a quien le tocó
-- =============================================================================
-- Sin esto, «¿por qué este lead de Seguro Vehicular le llegó a Ana, que no lo cubre?» no tendría
-- respuesta en la base. `routing_off_shift` dice si se le asignó fuera de su turno porque nadie del
-- grupo estaba en turno.
alter table public.lead_assignments
    add column if not exists routing_pool text,
    add column if not exists routing_off_shift boolean;

alter table public.lead_assignments drop constraint if exists lead_assignments_routing_pool_check;
alter table public.lead_assignments add constraint lead_assignments_routing_pool_check
    check (routing_pool is null or routing_pool in ('product', 'generalist', 'all'));

comment on column public.lead_assignments.routing_pool is
    'De qué grupo salió el asesor: product (cubre el producto), generalist (sin productos; lead sin producto o con uno que nadie cubre) o all (no había generalistas). NULL = sin asesor o asignación anterior al 2026-11-30.';

-- =============================================================================
-- 4. Copia al negocio
-- =============================================================================
-- Apagada, el aviso de derivación va solo al asesor CUANDO HAY UNO. Sin asesor, el negocio lo recibe
-- siempre: un «ya avisé al equipo» sin nadie avisado es lo peor que puede pasar (PRODESEG, 2026-11-04).
alter table public.organization_notification_settings
    add column if not exists copy_business_on_handoff boolean not null default true;

-- =============================================================================
-- 5. El reparto
-- =============================================================================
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
    v_existing_user uuid;
    v_existing_status text;
    v_existing_product text;
    v_product text := nullif(trim(coalesce(p_product_value, '')), '');
    v_project uuid := p_bre_project_id;
    v_timezone text;
    v_pool text;
    v_chosen uuid;
    v_chosen_on_shift boolean;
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

    -- Una asignación ABIERTA CON asesor se respeta: reasignar un lead que alguien ya trabaja sería
    -- peor que no hacer nada, y `assigned_at` es el reloj del tiempo de respuesta del asesor.
    -- Una abierta SIN asesor («Sin asignar») sí se vuelve a evaluar: antes quedaba ahí para siempre.
    if found and v_existing_status = 'open' and v_existing_user is not null then
        return v_existing_user;
    end if;

    -- Un producto detectado antes no se pierde porque esta llamada no lo traiga.
    v_product := coalesce(v_product, nullif(trim(coalesce(v_existing_product, '')), ''));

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
               (select count(*) from public.lead_assignments la
                 where la.organization_id = p_organization_id
                   and la.assigned_user_id = m.user_id
                   and la.status = 'open') as open_leads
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
        -- Productos exclusivos: si alguien disponible cubre el producto, solo ellos. Si no, los
        -- generalistas. Si tampoco hay generalistas, todos, para que nadie se quede sin dueño.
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
    'Reparte una conversación a un asesor: productos exclusivos (si nadie lo cubre, generalistas; si no hay, todos), sin ausentes, prefiriendo a quien está en turno, y por menor carga relativa al peso. Una asignación abierta con asesor se respeta; una sin asesor se vuelve a evaluar. Devuelve el asesor o NULL (la fila se crea igual).';

revoke all on function public.assign_lead_to_advisor(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.assign_lead_to_advisor(uuid, text, text, uuid) to service_role;

-- =============================================================================
-- 6. El asesor se marca disponible o ausente
-- =============================================================================
-- Única escritura que un asesor puede hacer sobre su configuración: solo `available`, solo su fila.
-- Peso, horario y productos los decide el dueño (Edge Function `invite-organization-member`).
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
