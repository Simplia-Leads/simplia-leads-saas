-- Nombre y correo del equipo, con historia (2026-12-23).
--
-- Decisión del dueño (2026-12-22): un administrador cambia el nombre y el correo de una persona del equipo, y la
-- persona cambia su propio nombre desde su perfil. **Lo fechado conserva el nombre y el correo de su momento**
-- (Actividad, Aprobaciones, Historial de leads); lo de hoy (Equipo, desplegables, Rendimiento) usa el actual.
-- El correo que cambia un administrador **no cambia hasta que la persona abre el enlace que le llega al correo
-- nuevo** (`member-email-change-confirm`).
--
-- Hasta hoy el nombre se leía en vivo de `user_profiles` y la historia solo guardaba `user_id`: renombrar a alguien
-- reescribía su pasado. Y `user_profiles.email` no seguía a `auth.users.email`: quien cambiaba su correo seguía
-- apareciendo con el viejo en el equipo.
--
-- Doc: docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 ter. Prueba: tests/features/memberIdentityHistory.test.mjs.
-- Se aplica sobre una base vacía (ENTORNO_DE_PRUEBAS.md §12): ningún paso supone filas.

-- 1. La historia --------------------------------------------------------------------------------------------------
--
-- Una versión por cambio: `valid_from` ≤ momento < `valid_to` (abierta = la de hoy). La primera versión de quien ya
-- existía arranca en '-infinity': de su pasado solo se sabe el nombre de hoy.

create table if not exists public.user_identity_history (
    id bigint generated always as identity primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    display_name text,
    email text,
    valid_from timestamptz not null default now(),
    valid_to timestamptz,
    changed_by uuid,
    source text not null default 'system',
    created_at timestamptz not null default now(),
    constraint user_identity_history_range check (valid_to is null or valid_to >= valid_from)
);

comment on table public.user_identity_history is
    'Nombre y correo de cada persona a lo largo del tiempo. Lo escriben los disparadores de user_profiles; se lee con organization_member_identity_history.';

create unique index if not exists user_identity_history_one_open
    on public.user_identity_history (user_id) where valid_to is null;
create index if not exists user_identity_history_user_from
    on public.user_identity_history (user_id, valid_from);

alter table public.user_identity_history enable row level security;
revoke all on table public.user_identity_history from anon, authenticated;

-- 2. Quién cambió y por qué camino --------------------------------------------------------------------------------
--
-- Los disparadores no reciben parámetros: quien escribe deja `simplia.identity_source` y `simplia.identity_changed_by`
-- en la transacción (set_config local). Sin ellos: la persona misma si hay sesión, el sistema si no.

create or replace function public.record_user_identity_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_now timestamptz := clock_timestamp();
    v_source text := nullif(current_setting('simplia.identity_source', true), '');
    v_changed_by uuid := coalesce(nullif(current_setting('simplia.identity_changed_by', true), '')::uuid, auth.uid());
begin
    if tg_op = 'UPDATE'
        and new.display_name is not distinct from old.display_name
        and new.email is not distinct from old.email then
        return new;
    end if;

    update public.user_identity_history
       set valid_to = v_now
     where user_id = new.id
       and valid_to is null;

    insert into public.user_identity_history (user_id, display_name, email, valid_from, changed_by, source)
    values (
        new.id,
        nullif(btrim(new.display_name), ''),
        new.email,
        v_now,
        v_changed_by,
        case
            when tg_op = 'INSERT' then 'created'
            else coalesce(v_source, case when auth.uid() is null then 'system' else 'self' end)
        end
    );
    return new;
end;
$$;

revoke all on function public.record_user_identity_version() from public, anon, authenticated;

-- 3. El correo del perfil sigue al de Auth ------------------------------------------------------------------------
--
-- Auth cambia `auth.users.email` cuando se confirma un cambio (el de la persona desde su perfil, o el enlace que pidió
-- un administrador). Sin esto, `user_profiles.email` se quedaba con el viejo.

create or replace function public.sync_user_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.email is not null and new.email is distinct from old.email then
        perform set_config('simplia.identity_source', 'email_change', true);
        update public.user_profiles
           set email = new.email
         where id = new.id
           and email is distinct from new.email;
        perform set_config('simplia.identity_source', '', true);
    end if;
    return new;
end;
$$;

revoke all on function public.sync_user_profile_email() from public, anon, authenticated;

-- Arreglo único de los que ya difieren, antes de la historia: así su primera versión ya trae el correo real.
update public.user_profiles up
   set email = u.email
  from auth.users u
 where u.id = up.id
   and u.email is not null
   and up.email is distinct from u.email;

-- Relleno: una versión abierta por persona que aún no tenga.
insert into public.user_identity_history (user_id, display_name, email, valid_from, source)
select up.id, nullif(btrim(up.display_name), ''), up.email, '-infinity'::timestamptz, 'backfill'
  from public.user_profiles up
 where exists (select 1 from auth.users u where u.id = up.id)
   and not exists (select 1 from public.user_identity_history h where h.user_id = up.id and h.valid_to is null);

drop trigger if exists user_profiles_identity_history on public.user_profiles;
create trigger user_profiles_identity_history
    after insert or update of display_name, email on public.user_profiles
    for each row execute function public.record_user_identity_version();

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
    after update of email on auth.users
    for each row execute function public.sync_user_profile_email();

-- 4. Lectura para la pantalla -------------------------------------------------------------------------------------
--
-- Toda la historia de quienes son o fueron del negocio. `valid_from` = null significa «desde siempre».

create or replace function public.organization_member_identity_history(p_organization_id uuid)
returns table (
    user_id uuid,
    display_name text,
    email text,
    valid_from timestamptz,
    valid_to timestamptz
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
    select h.user_id,
        h.display_name,
        h.email,
        case when h.valid_from = '-infinity'::timestamptz then null else h.valid_from end,
        h.valid_to
    from public.user_identity_history h
    where h.user_id in (
        select m.user_id from public.organization_members m where m.organization_id = p_organization_id
    )
    order by h.user_id, h.valid_from;
end;
$$;

revoke all on function public.organization_member_identity_history(uuid) from public, anon;
grant execute on function public.organization_member_identity_history(uuid) to authenticated, service_role;

-- 5. La persona cambia su propio nombre ---------------------------------------------------------------------------

create or replace function public.set_my_display_name(p_display_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_name text := nullif(btrim(coalesce(p_display_name, '')), '');
    v_previous text;
    v_organization_id uuid;
begin
    if v_user_id is null then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_name is null then
        raise exception 'Escribe tu nombre.' using errcode = '22023';
    end if;
    if char_length(v_name) > 120 then
        raise exception 'El nombre no puede pasar de 120 caracteres.' using errcode = '22023';
    end if;

    select nullif(btrim(display_name), ''), current_organization_id
      into v_previous, v_organization_id
      from public.user_profiles
     where id = v_user_id;
    if not found then
        raise exception 'No encontramos tu perfil.' using errcode = 'P0002';
    end if;
    if v_previous is not distinct from v_name then
        return v_name;
    end if;

    perform set_config('simplia.identity_source', 'self', true);
    perform set_config('simplia.identity_changed_by', v_user_id::text, true);
    update public.user_profiles set display_name = v_name where id = v_user_id;

    if v_organization_id is not null then
        insert into public.organization_action_log (
            organization_id, actor_user_id, source, action, resource_type, resource_id, previous_value, new_value
        ) values (
            v_organization_id, v_user_id, 'set_my_display_name', 'update_own_display_name', 'user_profile',
            v_user_id::text, jsonb_build_object('display_name', v_previous), jsonb_build_object('display_name', v_name)
        );
    end if;
    return v_name;
end;
$$;

revoke all on function public.set_my_display_name(text) from public, anon;
grant execute on function public.set_my_display_name(text) to authenticated;

-- 6. Un administrador cambia el nombre de alguien del equipo ------------------------------------------------------
--
-- Solo `service_role`: la llama invite-organization-member, que ya comprobó que la persona es del equipo y que quien
-- pide es administrador. Existe para que la historia diga quién lo cambió.

create or replace function public.set_member_display_name_as(
    p_user_id uuid,
    p_display_name text,
    p_changed_by uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_name text := nullif(btrim(coalesce(p_display_name, '')), '');
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_name is not null and char_length(v_name) > 120 then
        raise exception 'El nombre no puede pasar de 120 caracteres.' using errcode = '22023';
    end if;
    perform set_config('simplia.identity_source', 'admin', true);
    perform set_config('simplia.identity_changed_by', coalesce(p_changed_by::text, ''), true);
    update public.user_profiles set display_name = v_name where id = p_user_id;
    if not found then
        raise exception 'No encontramos a esa persona.' using errcode = 'P0002';
    end if;
    return v_name;
end;
$$;

revoke all on function public.set_member_display_name_as(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_member_display_name_as(uuid, text, uuid) to service_role;

-- 7. Cambio de correo pedido por un administrador -----------------------------------------------------------------
--
-- El correo no cambia al pedirlo: se manda un enlace al correo nuevo y cambia cuando la persona lo abre y confirma.
-- Solo se guarda el hash del token. Vence a las 48 horas; una sola solicitud pendiente por persona. Solo la tocan las
-- funciones (service_role). Es estado vivo y corto, no un log: no se purga por edad
-- (docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md).

create table if not exists public.organization_member_email_changes (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    old_email text not null,
    new_email text not null,
    token_hash text not null,
    status text not null default 'pending'
        check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
    requested_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    resolved_at timestamptz,
    constraint organization_member_email_changes_token_hash_key unique (token_hash)
);

create unique index if not exists organization_member_email_changes_one_pending
    on public.organization_member_email_changes (user_id) where status = 'pending';
create index if not exists organization_member_email_changes_org
    on public.organization_member_email_changes (organization_id, status);

alter table public.organization_member_email_changes enable row level security;
revoke all on table public.organization_member_email_changes from anon, authenticated;
