-- Todos los grupos del equipo con el mismo formato (decisión del dueño, 2026-12-23).
--
-- El nombre del grupo pasa a ser lo que la app muestra de cada asesor («Operador 1»), así que todos los negocios deben
-- usar el formato de 20261208120000: el nombre del rol y un número («Operador 3», «Marketing 1», «Administrador de
-- proyecto 1»), o «Propietario» sin número.
--
-- 1. Toda membresía sin grupo (activa o desactivada) recibe uno nuevo con el nombre de su rol y el siguiente número
--    libre de su negocio, por orden de llegada. Una desactivada también: su grupo es el registro de qué fue.
-- 2. Un grupo cuyo nombre no sigue el formato (por ejemplo, el nombre de una persona) se renombra con el nombre del
--    rol de quien lo ocupa y el siguiente número libre. Un nombre que ya tiene el formato no se toca, aunque no
--    coincida con el rol actual: el grupo es un puesto, no el rol.
-- 3. Cada cambio queda en Actividad del negocio, a nombre de Simplia.
--
-- La fecha del archivo es anterior a la de las migraciones que esperan en `staging`: así, cuando suban a producción,
-- este archivo no queda «en medio» del historial. Es genérica: sobre una base vacía no hace nada.

do $$
declare
    v_member record;
    v_group record;
    v_word text;
    v_name text;
    v_n integer;
    v_group_id uuid;
    v_role text;
    v_format constant text :=
        '^(Propietario|Administrador|Administrador de proyecto|Marketing|Operador|Solo lectura|Miembro)( [0-9]+)?$';
begin
    -- 1. Membresías sin grupo ---------------------------------------------------------------------------------------
    for v_member in
        select m.organization_id, m.user_id, m.role::text as role, m.status
          from public.organization_members m
         where m.group_id is null
         order by m.organization_id, m.created_at, m.user_id
    loop
        v_word := case v_member.role
            when 'company_owner' then 'Propietario'
            when 'company_admin' then 'Administrador'
            when 'project_admin' then 'Administrador de proyecto'
            when 'marketing' then 'Marketing'
            when 'operator' then 'Operador'
            when 'viewer' then 'Solo lectura'
            else 'Miembro'
        end;

        if v_word = 'Propietario' and not exists (
            select 1 from public.organization_member_groups g
             where g.organization_id = v_member.organization_id and lower(btrim(g.name)) = 'propietario'
        ) then
            v_name := 'Propietario';
        else
            select coalesce(max((regexp_match(btrim(g.name), '^' || v_word || ' ([0-9]+)$', 'i'))[1]::integer), 0) + 1
              into v_n
              from public.organization_member_groups g
             where g.organization_id = v_member.organization_id;
            v_name := v_word || ' ' || v_n;
        end if;

        insert into public.organization_member_groups (organization_id, name)
        values (v_member.organization_id, v_name)
        returning id into v_group_id;

        update public.organization_members
           set group_id = v_group_id
         where organization_id = v_member.organization_id
           and user_id = v_member.user_id;

        insert into public.organization_action_log (
            organization_id, actor_user_id, actor_role, source, action,
            resource_type, resource_id, previous_value, new_value, result
        )
        values (
            v_member.organization_id, null, 'platform_admin', 'migration', 'set_member_group',
            'member', v_member.user_id::text,
            jsonb_build_object('group', null),
            jsonb_build_object('group', v_name, 'group_id', v_group_id, 'status', v_member.status,
                               'reason', 'Todos los grupos con el mismo formato'),
            'success'
        );
    end loop;

    -- 2. Grupos con un nombre fuera del formato --------------------------------------------------------------------
    for v_group in
        select g.id, g.organization_id, g.name
          from public.organization_member_groups g
         where btrim(g.name) !~* v_format
         order by g.organization_id, g.created_at, g.id
    loop
        -- El rol de quien lo ocupa; si nadie, el de la invitación pendiente; si no, el último que lo ocupó.
        select coalesce(
                   (select m.role::text from public.organization_members m
                     where m.group_id = v_group.id and m.status = 'active' limit 1),
                   (select i.role::text from public.organization_invitations i
                     where i.group_id = v_group.id and i.status = 'pending' limit 1),
                   (select m.role::text from public.organization_members m
                     where m.group_id = v_group.id order by m.created_at desc limit 1),
                   'operator')
          into v_role;

        v_word := case v_role
            when 'company_owner' then 'Propietario'
            when 'company_admin' then 'Administrador'
            when 'project_admin' then 'Administrador de proyecto'
            when 'marketing' then 'Marketing'
            when 'operator' then 'Operador'
            when 'viewer' then 'Solo lectura'
            else 'Miembro'
        end;

        if v_word = 'Propietario' and not exists (
            select 1 from public.organization_member_groups g
             where g.organization_id = v_group.organization_id and lower(btrim(g.name)) = 'propietario'
        ) then
            v_name := 'Propietario';
        else
            select coalesce(max((regexp_match(btrim(g.name), '^' || v_word || ' ([0-9]+)$', 'i'))[1]::integer), 0) + 1
              into v_n
              from public.organization_member_groups g
             where g.organization_id = v_group.organization_id;
            v_name := v_word || ' ' || v_n;
        end if;

        update public.organization_member_groups
           set name = v_name
         where id = v_group.id;

        insert into public.organization_action_log (
            organization_id, actor_user_id, actor_role, source, action,
            resource_type, resource_id, previous_value, new_value, result
        )
        values (
            v_group.organization_id, null, 'platform_admin', 'migration', 'rename_member_group',
            'member_group', v_group.id::text,
            jsonb_build_object('name', v_group.name),
            jsonb_build_object('name', v_name, 'reason', 'Todos los grupos con el mismo formato'),
            'success'
        );
    end loop;
end;
$$;
