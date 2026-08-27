-- Fase B del RBAC interno (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md): 2FA
-- nativo de Supabase, step-up antes de acciones sensibles, y un panel de
-- sesiones propias.
--
-- No se construye TOTP/passkey propio: se usa el MFA nativo de Supabase Auth
-- (`auth.mfa_factors`, `auth.sessions.aal`), decisión ya confirmada con el
-- usuario. `auth`/`auth.sessions`/`auth.mfa_factors` no están expuestos a
-- PostgREST (y no se van a exponer — mismo motivo que el schema `admin`
-- descartado en la Fase A), así que todo acceso pasa por funciones
-- SECURITY DEFINER en `public`, propiedad del rol `postgres` (que sí tiene
-- privilegios sobre `auth.*`, verificado antes de escribir esta migración).

-- Retos de step-up: atados a una acción/recurso/payload concretos, expiran a
-- los 5 minutos (doc §8.2). Solo el propio usuario puede leer sus retos;
-- crear/confirmar pasa siempre por internal-admin-api (service_role).
create table public.step_up_challenges (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    action_type text not null,
    resource_type text,
    resource_id text,
    payload_hash text not null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '5 minutes'),
    verified_at timestamptz,
    consumed_at timestamptz
);

comment on table public.step_up_challenges is
    'Reautenticación reforzada (step-up) antes de una acción sensible: se crea al iniciar la acción, se verifica reautenticando MFA, y se consume una sola vez al ejecutar. Ver _shared/step-up.ts.';

create index step_up_challenges_user_idx on public.step_up_challenges (user_id, created_at desc);

alter table public.step_up_challenges enable row level security;

create policy step_up_challenges_read_own on public.step_up_challenges
for select to authenticated
using (user_id = auth.uid());

grant select on public.step_up_challenges to authenticated;
grant select, insert, update on public.step_up_challenges to service_role;

-- Estado de MFA del usuario autenticado. Nunca selecciona `secret` (el seed
-- TOTP crudo) — ni siquiera para uso interno, no hay necesidad legítima de
-- leerlo fuera de GoTrue.
create or replace function public.get_my_mfa_status()
returns table(factor_id uuid, factor_type text, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
    select id, factor_type::text, status::text, created_at
    from auth.mfa_factors
    where user_id = auth.uid()
    order by created_at desc;
$$;

-- Visión de seguridad/propietario sobre quién de su staff ya activó MFA
-- ("Supervisar el registro de MFA", doc §6.2) — nunca expone factores ajenos
-- en detalle, solo el conteo verificado. Cualquiera puede ver su propia fila.
create or replace function public.list_internal_staff_mfa_status()
returns table(user_id uuid, has_verified_mfa boolean, verified_factor_count integer)
language sql
stable
security definer
set search_path = public
as $$
    select
        up.id as user_id,
        exists(
            select 1 from auth.mfa_factors mf
            where mf.user_id = up.id and mf.status = 'verified'
        ) as has_verified_mfa,
        (
            select count(*)::int from auth.mfa_factors mf
            where mf.user_id = up.id and mf.status = 'verified'
        ) as verified_factor_count
    from public.user_profiles up
    where up.role = 'platform_admin'::public.app_role
      and (
          public.check_has_internal_role(array['platform_owner', 'security_admin'])
          or auth.uid() = up.id
      );
$$;

-- Sesiones activas del usuario autenticado (doc §8.3: "Visualización de
-- dispositivos y sesiones activas"). Alcance deliberadamente propio, no
-- cruzado entre usuarios: `auth.admin` no ofrece un listado de sesiones por
-- id de usuario, y forzar la revocación de la sesión de OTRO usuario
-- requeriría su propio JWT — fuera de alcance de esta fase.
create or replace function public.list_my_sessions()
returns table(
    id uuid,
    created_at timestamptz,
    updated_at timestamptz,
    aal text,
    not_after timestamptz,
    user_agent text,
    ip text
)
language sql
stable
security definer
set search_path = public
as $$
    select id, created_at, updated_at, aal::text, not_after, user_agent, ip::text
    from auth.sessions
    where user_id = auth.uid()
    order by coalesce(updated_at, created_at) desc;
$$;

-- Revocar una sesión propia. Borrar la fila es el mecanismo real de GoTrue:
-- invalida el próximo refresh; el access token ya emitido sigue siendo
-- válido hasta su expiración natural (limitación conocida y documentada del
-- propio modelo JWT de GoTrue, no un defecto de esta función).
create or replace function public.revoke_my_session(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_deleted boolean := false;
begin
    delete from auth.sessions
    where id = p_session_id and user_id = auth.uid();
    if found then
        v_deleted := true;
    end if;
    return v_deleted;
end;
$$;

grant execute on function public.get_my_mfa_status() to authenticated;
grant execute on function public.list_internal_staff_mfa_status() to authenticated;
grant execute on function public.list_my_sessions() to authenticated;
grant execute on function public.revoke_my_session(uuid) to authenticated;
