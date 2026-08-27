-- Política de sesión (Fase F, doc §19) — duración máxima de una sesión de
-- staff interno: 8 horas seguidas, sin importar cuánto se refresque el
-- access token mientras tanto.
--
-- Por qué NO se hizo como un chequeo por-request del JWT: el `iat` de un
-- access token de Supabase cambia en CADA refresh silencioso (~cada hora),
-- así que comprobar "iat > 8h" nunca dispara mientras el navegador siga
-- abierto y usándose — mediría "tiempo desde el último refresh", no "tiempo
-- desde el login". `auth.sessions.created_at`, en cambio, es la fecha real
-- de inicio de sesión y NO cambia con los refrescos (solo `updated_at` lo
-- hace) — es la única fuente confiable de "cuánto lleva esta sesión viva".
--
-- Por qué un barrido periódico y no una función RPC que el frontend llame:
-- revocar de verdad (borrar la fila de auth.sessions, el mismo mecanismo que
-- ya usa revoke_my_session) fuerza un re-login real la próxima vez que el
-- refresh token intente usarse — un chequeo por-request solo podría rechazar
-- ESA llamada puntual, dejando el JWT todavía válido para todo lo demás
-- hasta que expirara por su cuenta.
--
-- Alcance deliberado: SOLO sesiones de platform_admin. Un cliente del
-- dashboard nunca debería tener que volver a iniciar sesión cada 8 horas por
-- una política pensada para el personal interno de Simplia.
create or replace function public.enforce_admin_session_max_duration(p_max_hours integer default 8)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_deleted_count integer;
begin
    delete from auth.sessions s
    using public.user_profiles p
    where s.user_id = p.id
      and p.role = 'platform_admin'
      and s.created_at < now() - make_interval(hours => p_max_hours);
    get diagnostics v_deleted_count = row_count;
    return v_deleted_count;
end;
$$;

-- Solo service_role la ejecuta (el cron); nadie más necesita revocar
-- sesiones ajenas por este camino.
revoke all on function public.enforce_admin_session_max_duration(integer) from public, anon, authenticated;
grant execute on function public.enforce_admin_session_max_duration(integer) to service_role;

do $$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'enforce-admin-session-max-duration'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'enforce-admin-session-max-duration',
    '*/15 * * * *',
    $$select public.enforce_admin_session_max_duration(8);$$
)
where not exists (
    select 1 from cron.job where jobname = 'enforce-admin-session-max-duration'
);

comment on function public.enforce_admin_session_max_duration(integer) is
    'Fase F (doc §19): revoca (borra de auth.sessions) toda sesión de un platform_admin con más de p_max_hours de antigüedad real (auth.sessions.created_at, no el iat del JWT, que cambia en cada refresh). Corre cada 15 min vía pg_cron.';
