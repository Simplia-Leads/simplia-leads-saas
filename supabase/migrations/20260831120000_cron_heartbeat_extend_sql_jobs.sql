-- Extiende el dead man's switch (20260829130000_cron_heartbeat_monitor.sql)
-- a los 4 cron jobs SQL-directos restantes que la Fase 2 dejó como backlog
-- documentado (docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §5).
--
-- Deliberadamente NO se edita el cuerpo de las funciones originales
-- (expire_stale_payphone_intents, run_qualified_leads_metering,
-- suspend_overdue_subscriptions, enforce_admin_session_max_duration) — dos de
-- ellas son lógica financiera/de seguridad delicada (dunning de suspensión,
-- expiración de sesiones de platform_admin) y retipearlas a mano en una
-- migración es un riesgo real de introducir un typo silencioso. En vez de
-- eso, cada una se envuelve en una función *_with_heartbeat() que llama a la
-- original sin tocarla, y los 4 cron.schedule se reprograman (mismo nombre,
-- mismo horario) para llamar al wrapper.

create or replace function public.expire_stale_payphone_intents_with_heartbeat()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.expire_stale_payphone_intents();
    perform public.record_cron_heartbeat('billing-expire-payphone-intents', 15, true, null, jsonb_build_object('canceled_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('billing-expire-payphone-intents', 15, false, sqlerrm, null);
    raise;
end;
$function$;
revoke all on function public.expire_stale_payphone_intents_with_heartbeat() from public, anon, authenticated;
grant execute on function public.expire_stale_payphone_intents_with_heartbeat() to service_role;

create or replace function public.run_qualified_leads_metering_with_heartbeat()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.run_qualified_leads_metering();
    perform public.record_cron_heartbeat('billing-qualified-leads-metering', 15, true, null, jsonb_build_object('inserted_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('billing-qualified-leads-metering', 15, false, sqlerrm, null);
    raise;
end;
$function$;
revoke all on function public.run_qualified_leads_metering_with_heartbeat() from public, anon, authenticated;
grant execute on function public.run_qualified_leads_metering_with_heartbeat() to service_role;

create or replace function public.suspend_overdue_subscriptions_with_heartbeat()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.suspend_overdue_subscriptions();
    perform public.record_cron_heartbeat('billing-suspend-overdue', 1440, true, null, jsonb_build_object('changed_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('billing-suspend-overdue', 1440, false, sqlerrm, null);
    raise;
end;
$function$;
revoke all on function public.suspend_overdue_subscriptions_with_heartbeat() from public, anon, authenticated;
grant execute on function public.suspend_overdue_subscriptions_with_heartbeat() to service_role;

create or replace function public.enforce_admin_session_max_duration_with_heartbeat(p_max_hours integer default 8)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    result integer;
begin
    result := public.enforce_admin_session_max_duration(p_max_hours);
    perform public.record_cron_heartbeat('enforce-admin-session-max-duration', 15, true, null, jsonb_build_object('deleted_count', result));
    return result;
exception when others then
    perform public.record_cron_heartbeat('enforce-admin-session-max-duration', 15, false, sqlerrm, null);
    raise;
end;
$function$;
revoke all on function public.enforce_admin_session_max_duration_with_heartbeat(integer) from public, anon, authenticated;
grant execute on function public.enforce_admin_session_max_duration_with_heartbeat(integer) to service_role;

-- Reprograma los 4 crons (mismo nombre = actualiza, mismo horario que ya
-- tenían) para llamar al wrapper en vez de la función original.
select cron.schedule('billing-expire-payphone-intents', '*/15 * * * *', $$select public.expire_stale_payphone_intents_with_heartbeat();$$);
select cron.schedule('billing-qualified-leads-metering', '*/15 * * * *', $$select public.run_qualified_leads_metering_with_heartbeat();$$);
select cron.schedule('billing-suspend-overdue', '20 5 * * *', $$select public.suspend_overdue_subscriptions_with_heartbeat();$$);
select cron.schedule('enforce-admin-session-max-duration', '*/15 * * * *', $$select public.enforce_admin_session_max_duration_with_heartbeat(8);$$);
