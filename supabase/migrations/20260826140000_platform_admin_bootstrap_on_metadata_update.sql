-- Corrige el bootstrap de platform_admin: verificado en vivo (2026-08-26)
-- que `handle_new_user()` — un trigger AFTER INSERT — deja de detectar
-- `app_metadata.platform_admin` en la versión de GoTrue actualmente en
-- producción. Probado exhaustivamente:
--   * `POST /auth/v1/admin/users` con SOLO `app_metadata:{platform_admin:true}`
--     (sin `user_metadata`) siempre cae en la rama de "prueba gratuita" y
--     aborta con P0001 — el `if` de platform_admin en el trigger nunca se
--     cumple.
--   * `raw_user_meta_data` (user_metadata) SÍ es visible de forma fiable
--     dentro del trigger AFTER INSERT (la rama de invitados, que lee
--     `invited_organization_id` desde ahí, funciona a la primera).
--   * Por tanto GoTrue aplica el `app_metadata` personalizado mediante un
--     UPDATE posterior a `auth.users`, no como parte del INSERT inicial — el
--     trigger AFTER INSERT nunca alcanza a verlo.
--   * Confirmado con `pg_get_functiondef`: el cuerpo vigente de
--     `handle_new_user()` es exactamente el esperado (coincide con la
--     migración `20260808120000`), así que no es un problema de esta base de
--     datos ni de deriva de migraciones — es un cambio de comportamiento de
--     GoTrue posterior al 2026-07-07 (fecha en que se creó el ÚNICO
--     platform_admin existente, cuando aparentemente sí funcionaba en el
--     INSERT).
--
-- Nunca se cambia el flag a `raw_user_meta_data`: ese campo lo puede fijar
-- cualquiera desde el signUp público (`options.data`), así que moverlo ahí
-- reabriría una escalada de privilegios (cualquiera podría auto-declararse
-- platform_admin al registrarse). `app_metadata` sigue siendo la única
-- fuente confiable (solo service_role puede escribirla) — lo que cambia es
-- CUÁNDO se la observa: además del INSERT (que puede seguir funcionando en
-- otras rutas), ahora también se observa en el UPDATE que GoTrue emite justo
-- después. Deliberadamente NO se toca `handle_new_user()` ni su trigger
-- existente: son un flujo de alto riesgo (altas de pago/prueba) ya probado en
-- producción, y esta corrección vive en un trigger nuevo y separado.
create or replace function public.handle_platform_admin_metadata_update()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
    if coalesce(new.raw_app_meta_data ->> 'platform_admin', '') = 'true'
       and coalesce(old.raw_app_meta_data ->> 'platform_admin', '') <> 'true' then
        insert into public.user_profiles (id, email, display_name, role)
        values (
            new.id,
            coalesce(new.email, ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            'platform_admin'::public.app_role
        )
        on conflict (id) do update set
            email = excluded.email,
            role = 'platform_admin'::public.app_role,
            updated_at = now();
    end if;
    return new;
end;
$function$;

drop trigger if exists on_auth_user_app_metadata_updated on auth.users;
create trigger on_auth_user_app_metadata_updated
after update of raw_app_meta_data on auth.users
for each row
execute function public.handle_platform_admin_metadata_update();
