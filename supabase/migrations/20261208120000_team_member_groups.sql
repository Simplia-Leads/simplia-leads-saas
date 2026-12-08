-- Grupos del equipo (P0 del 2026-12-08, docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 bis).
--
-- Cada miembro pertenece a un grupo («Operador 1», «Propietario»…). Hoy un grupo tiene UNA sola persona activa
-- (decisión del dueño: varios por grupo «será en un futuro»). Sirve para que, cuando alguien se va, el negocio
-- «actualiza el contacto» del grupo: entra otra persona con su nombre y correo, recibe lo que el anterior tenía en
-- «Leads por atender», y todo el historial sigue a nombre de quien lo hizo.
--
-- Invitar exige grupo (lo valida invite-organization-member). Los 16 miembros activos de hoy reciben un grupo con
-- el nombre de su rol («Operador 1…n»); se pueden renombrar. Un miembro desactivado conserva su grupo: es el
-- registro de a qué grupo perteneció.

-- 1. Grupos ----------------------------------------------------------------------------------------------------

create table public.organization_member_groups (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    name text not null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint organization_member_groups_name_check check (char_length(btrim(name)) between 1 and 80),
    -- Destino de las llaves compuestas de más abajo: un miembro o una invitación solo puede apuntar a un grupo de
    -- SU negocio.
    constraint organization_member_groups_id_organization_key unique (id, organization_id)
);

comment on table public.organization_member_groups is
    'Grupos del equipo (2026-12-08). Una persona activa por grupo; «Actualizar contacto» la reemplaza conservando el historial del anterior.';

create unique index organization_member_groups_name_key
    on public.organization_member_groups (organization_id, lower(btrim(name)));

alter table public.organization_member_groups enable row level security;
revoke all on table public.organization_member_groups from anon, authenticated;
grant select, insert, update, delete on table public.organization_member_groups to service_role;

create trigger update_organization_member_groups_updated_at
    before update on public.organization_member_groups
    for each row execute function public.update_updated_at();

-- 2. Miembros e invitaciones --------------------------------------------------------------------------------------

alter table public.organization_members add column group_id uuid;

-- NO ACTION (no RESTRICT): al borrar un negocio, la cascada desde `organizations` borra miembros y grupos en la
-- misma sentencia, y NO ACTION se comprueba al final. Con RESTRICT, `purge_organization_data` fallaría si el grupo
-- se borra antes que su miembro. Fuera de eso, un grupo con historial (aunque sea de un miembro desactivado) no se
-- puede borrar: se renombra.
alter table public.organization_members
    add constraint organization_members_group_fkey
    foreign key (group_id, organization_id)
    references public.organization_member_groups (id, organization_id);

-- Una persona activa por grupo.
create unique index organization_members_active_group_key
    on public.organization_members (group_id)
    where status = 'active' and group_id is not null;

create index organization_members_group_idx
    on public.organization_members (group_id)
    where group_id is not null;

comment on column public.organization_members.group_id is
    'Grupo del miembro. Un desactivado lo conserva (historial). Una sola persona activa por grupo.';

alter table public.organization_invitations add column group_id uuid;

alter table public.organization_invitations
    add constraint organization_invitations_group_fkey
    foreign key (group_id, organization_id)
    references public.organization_member_groups (id, organization_id)
    on delete set null (group_id);

-- Un grupo solo puede esperar a una persona.
create unique index organization_invitations_pending_group_key
    on public.organization_invitations (group_id)
    where status = 'pending' and group_id is not null;

-- 3. Relleno: un grupo por cada miembro activo de hoy ------------------------------------------------------------

do $$
declare
    v_row record;
    v_group_id uuid;
begin
    for v_row in
        with ranked as (
            select m.organization_id,
                   m.user_id,
                   m.role::text as role,
                   row_number() over (partition by m.organization_id, m.role order by m.created_at, m.user_id) as n,
                   count(*) over (partition by m.organization_id, m.role) as total
              from public.organization_members m
             where m.status = 'active'
               and m.group_id is null
        )
        select organization_id,
               user_id,
               (case role
                    when 'company_owner' then 'Propietario'
                    when 'company_admin' then 'Administrador'
                    when 'project_admin' then 'Administrador de proyecto'
                    when 'marketing' then 'Marketing'
                    when 'operator' then 'Operador'
                    when 'viewer' then 'Solo lectura'
                    else 'Miembro'
                end)
               || case when role = 'company_owner' and total = 1 then '' else ' ' || n end as group_name
          from ranked
         order by organization_id, role, n
    loop
        v_group_id := null;

        insert into public.organization_member_groups (organization_id, name)
        values (v_row.organization_id, v_row.group_name)
        on conflict do nothing
        returning id into v_group_id;

        if v_group_id is null then
            select id into v_group_id
              from public.organization_member_groups
             where organization_id = v_row.organization_id
               and lower(btrim(name)) = lower(btrim(v_row.group_name));
        end if;

        update public.organization_members
           set group_id = v_group_id
         where organization_id = v_row.organization_id
           and user_id = v_row.user_id;
    end loop;
end;
$$;

-- 4. Nombres del equipo con su grupo --------------------------------------------------------------------------
--
-- Cambia la forma del resultado, así que se borra y se crea (CREATE OR REPLACE no puede cambiar columnas). El único
-- llamador es OrganizationActionLogClient.listOrganizationMemberNames, que ignora lo que no conoce.

drop function if exists public.organization_member_names(uuid);

create function public.organization_member_names(p_organization_id uuid)
returns table (
    user_id uuid,
    display_name text,
    email text,
    role text,
    status text,
    group_id uuid,
    group_name text
)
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
        m.role::text,
        m.status,
        m.group_id,
        g.name
    from public.organization_members m
    left join public.user_profiles up on up.id = m.user_id
    left join public.organization_member_groups g on g.id = m.group_id
    where m.organization_id = p_organization_id;
end;
$$;

revoke all on function public.organization_member_names(uuid) from public, anon;
grant execute on function public.organization_member_names(uuid) to authenticated, service_role;

-- 5. «Actualizar contacto»: la persona nueva toma el lugar de la anterior en su grupo ----------------------------
--
-- La llama invite-organization-member DESPUÉS de invitar al nuevo (inviteUserByEmail ya creó su membresía activa,
-- vía handle_new_user). En una transacción:
--   - el anterior queda desactivado y conserva su grupo (historial);
--   - el nuevo entra al grupo, con el rol del anterior;
--   - recibe lo que el anterior tenía en «Leads por atender» (assigned_by = 'transfer');
--   - hereda cómo recibía leads: productos, peso, disponibilidad y turno.
-- El Historial, las ventas, las citas y la auditoría siguen a nombre del anterior.

create or replace function public.replace_group_member(
    p_organization_id uuid,
    p_old_user_id uuid,
    p_new_user_id uuid,
    p_actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_old public.organization_members%rowtype;
    v_new public.organization_members%rowtype;
    v_moved integer := 0;
    v_products integer := 0;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Solo el servidor puede reemplazar a un miembro.' using errcode = '42501';
    end if;
    if p_old_user_id = p_new_user_id then
        raise exception 'La persona nueva es la misma que la anterior.';
    end if;

    select * into v_old
      from public.organization_members
     where organization_id = p_organization_id and user_id = p_old_user_id
     for update;
    if v_old.user_id is null then
        raise exception 'Esa persona no es parte de tu equipo.';
    end if;
    if v_old.status <> 'active' then
        raise exception 'Esa persona ya no tiene acceso.';
    end if;
    if v_old.group_id is null then
        raise exception 'Esa persona no tiene grupo. Asígnale uno antes de actualizar el contacto.';
    end if;
    if v_old.role = 'company_owner' then
        raise exception 'El contacto del propietario no se reemplaza desde aquí.';
    end if;

    select * into v_new
      from public.organization_members
     where organization_id = p_organization_id and user_id = p_new_user_id
     for update;
    if v_new.user_id is null or v_new.status <> 'active' then
        raise exception 'La persona nueva no quedó en el equipo.';
    end if;

    -- El orden importa por la llave «una persona activa por grupo»: primero sale el anterior.
    update public.organization_members
       set status = 'disabled'
     where organization_id = p_organization_id and user_id = p_old_user_id;

    update public.organization_members
       set group_id = v_old.group_id, role = v_old.role
     where organization_id = p_organization_id and user_id = p_new_user_id;

    -- Las Edge Functions leen organization_members.role y el frontend user_profiles.role: van las dos.
    update public.user_profiles
       set role = v_old.role
     where id = p_new_user_id;

    insert into public.organization_member_products (organization_id, user_id, product_value, created_by)
    select p_organization_id, p_new_user_id, p.product_value, p_actor_user_id
      from public.organization_member_products p
     where p.organization_id = p_organization_id and p.user_id = p_old_user_id
    on conflict do nothing;
    get diagnostics v_products = row_count;

    -- Igual que al eliminar: si el anterior vuelve, nadie lo mete al reparto sin decidirlo.
    delete from public.organization_member_products
     where organization_id = p_organization_id and user_id = p_old_user_id;

    insert into public.organization_member_lead_settings (
        organization_id, user_id, weight, available, availability_changed_at, availability_changed_by, has_schedule,
        monday_enabled, monday_start, monday_end, tuesday_enabled, tuesday_start, tuesday_end,
        wednesday_enabled, wednesday_start, wednesday_end, thursday_enabled, thursday_start, thursday_end,
        friday_enabled, friday_start, friday_end, saturday_enabled, saturday_start, saturday_end,
        sunday_enabled, sunday_start, sunday_end, updated_by
    )
    select organization_id, p_new_user_id, weight, available, availability_changed_at, availability_changed_by,
        has_schedule,
        monday_enabled, monday_start, monday_end, tuesday_enabled, tuesday_start, tuesday_end,
        wednesday_enabled, wednesday_start, wednesday_end, thursday_enabled, thursday_start, thursday_end,
        friday_enabled, friday_start, friday_end, saturday_enabled, saturday_start, saturday_end,
        sunday_enabled, sunday_start, sunday_end, p_actor_user_id
      from public.organization_member_lead_settings
     where organization_id = p_organization_id and user_id = p_old_user_id
    on conflict (organization_id, user_id) do update set
        weight = excluded.weight,
        available = excluded.available,
        availability_changed_at = excluded.availability_changed_at,
        availability_changed_by = excluded.availability_changed_by,
        has_schedule = excluded.has_schedule,
        monday_enabled = excluded.monday_enabled, monday_start = excluded.monday_start, monday_end = excluded.monday_end,
        tuesday_enabled = excluded.tuesday_enabled, tuesday_start = excluded.tuesday_start, tuesday_end = excluded.tuesday_end,
        wednesday_enabled = excluded.wednesday_enabled, wednesday_start = excluded.wednesday_start, wednesday_end = excluded.wednesday_end,
        thursday_enabled = excluded.thursday_enabled, thursday_start = excluded.thursday_start, thursday_end = excluded.thursday_end,
        friday_enabled = excluded.friday_enabled, friday_start = excluded.friday_start, friday_end = excluded.friday_end,
        saturday_enabled = excluded.saturday_enabled, saturday_start = excluded.saturday_start, saturday_end = excluded.saturday_end,
        sunday_enabled = excluded.sunday_enabled, sunday_start = excluded.sunday_start, sunday_end = excluded.sunday_end,
        updated_by = excluded.updated_by;

    v_moved := public.transfer_lead_assignments(p_organization_id, p_old_user_id, p_new_user_id);

    -- Una solicitud de «apagarse» del anterior ya no tiene a quién aplicarse.
    update public.lead_availability_requests
       set status = 'cancelled',
           decided_at = now(),
           decided_by = p_actor_user_id,
           decision_note = 'Se actualizó el contacto del grupo: la persona ya no está en el equipo.'
     where organization_id = p_organization_id
       and user_id = p_old_user_id
       and status = 'pending';

    return jsonb_build_object(
        'groupId', v_old.group_id,
        'transferredLeads', coalesce(v_moved, 0),
        'products', v_products
    );
end;
$$;

revoke all on function public.replace_group_member(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.replace_group_member(uuid, uuid, uuid, uuid) to service_role;
