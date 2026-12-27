-- Simplia actúa como el administrador que elige (decisión del dueño, 2026-12-27).
-- docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §3 bis · docs/operacion/BANDEJAS_Y_APROBACIONES.md
--
-- 1. `x-acting-for-user` solo vale para un administrador activo del negocio (Propietario, Administrador o
--    Administrador de proyecto), igual que `ACTING_FOR_ROLES` en `_shared/lead-actor.ts` y `isLeadAdminRole` en el
--    navegador. Lo leen `save_manual_sale_v2`, `send_lead_to_history` y `assign_lead_to_member`.
-- 2. Una aprobación que decide Simplia queda a nombre de ese administrador (`decided_by`); quién pulsó de verdad
--    queda en `decided_actor_user_id`, solo para la auditoría.

-- 1 ------------------------------------------------------------------------------------------------------------
create or replace function public.lead_acting_for_member(p_organization_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_header text;
    v_user uuid;
begin
    if not public.check_is_platform_admin() then
        return null;
    end if;
    v_header := nullif(btrim(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-acting-for-user', '')), '');
    if v_header is null or v_header !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        return null;
    end if;
    v_user := v_header::uuid;
    if not exists (
        select 1 from public.organization_members m
        where m.organization_id = p_organization_id
          and m.user_id = v_user
          and m.status = 'active'
          and m.role in ('company_owner', 'company_admin', 'project_admin')
    ) then
        raise exception using errcode = '42501', message = 'Elige a un administrador activo del negocio: esa persona no lo es.';
    end if;
    return v_user;
end;
$$;

revoke all on function public.lead_acting_for_member(uuid) from public, anon, authenticated;
grant execute on function public.lead_acting_for_member(uuid) to service_role;

-- 2 ------------------------------------------------------------------------------------------------------------
alter table public.lead_approval_requests
    add column if not exists decided_actor_user_id uuid references auth.users(id) on delete set null;

comment on column public.lead_approval_requests.decided_actor_user_id is
    'Quién pulsó «Aprobar»/«Rechazar» cuando no es quien cuenta: Simplia, que decide a nombre del administrador de decided_by (2026-12-27). Nulo si decidió la misma persona.';
