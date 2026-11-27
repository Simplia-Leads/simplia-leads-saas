-- Los asesores del selector salen del EQUIPO, no de quién ya tiene un lead.
--
-- Como estaba, la función listaba `distinct assigned_user_id` de `lead_assignments`: un asesor recién
-- invitado no aparecía hasta que le cayera su primer lead. El dueño escribiría el nombre de Lukas en
-- Ajustes → Equipo, volvería a Seguimiento, no vería ninguna pastilla y concluiría que nombrar
-- asesores no funciona.
--
-- Ahora es «quién puede recibir leads en este negocio»: miembro activo que cubre algún producto, o
-- que ya tiene alguna asignación, o cuyo rol es `operator`. Se excluyen los miembros desactivados,
-- que es lo mismo que hace `assign_lead_to_advisor` al repartir.
--
-- Mismo nombre y mismas tres columnas a propósito: `FollowupResponseClient.listAdvisors` y
-- `_shared/database.types.ts` siguen válidos sin regenerar nada.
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
    select m.user_id,
        coalesce(nullif(trim(up.display_name), ''), up.email, 'Asesor'),
        (select count(*) from public.lead_assignments la
          where la.organization_id = p_organization_id
            and la.assigned_user_id = m.user_id
            and la.status = 'open')::bigint
    from public.organization_members m
    left join public.user_profiles up on up.id = m.user_id
    where m.organization_id = p_organization_id
      and m.status = 'active'
      and (
          m.role = 'operator'::public.app_role
          or exists (select 1 from public.organization_member_products omp
                      where omp.organization_id = p_organization_id and omp.user_id = m.user_id)
          or exists (select 1 from public.lead_assignments la2
                      where la2.organization_id = p_organization_id and la2.assigned_user_id = m.user_id)
      )
    order by 2;
end;
$$;

revoke all on function public.lead_assignment_advisors(uuid) from public, anon;
grant execute on function public.lead_assignment_advisors(uuid) to authenticated, service_role;
