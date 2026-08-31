-- Expiración real de approval_requests (Fase 2 del roadmap de confiabilidad).
--
-- Contexto: approval_requests.status ya tenía 'expired' en su CHECK desde que
-- se creó la tabla (20260827130000_maker_checker_approvals.sql) — el esquema
-- estaba preparado, pero nada la escribía nunca. decide_approval_request solo
-- comprueba expires_at de forma perezosa (al intentar decidir), así que una
-- solicitud que nadie mira se queda en 'pending' para siempre, sin ningún
-- aviso de que ya venció. Este barrido la marca de verdad y, junto con
-- notifyApprovers() en _shared/approvals.ts (ver ese archivo), cierra las dos
-- mitades del hueco: aviso al crearse + expiración real si nadie decide.

create or replace function public.expire_stale_approval_requests()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    expired_count integer;
begin
    update public.approval_requests
    set status = 'expired'
    where status = 'pending'
      and expires_at < now();
    get diagnostics expired_count = row_count;

    perform public.record_cron_heartbeat('approval-requests-expire', 15, true, null, jsonb_build_object('expired_count', expired_count));
    return expired_count;
exception when others then
    perform public.record_cron_heartbeat('approval-requests-expire', 15, false, sqlerrm, null);
    raise;
end;
$function$;

comment on function public.expire_stale_approval_requests() is
    'Marca como expired las approval_requests pendientes cuyo expires_at ya pasó. Antes de esta migración, nada lo hacía nunca — quedaban pending indefinidamente pese a que decide_approval_request ya las rechazaba igual (chequeo perezoso).';

revoke all on function public.expire_stale_approval_requests() from public, anon, authenticated;
grant execute on function public.expire_stale_approval_requests() to service_role;

select cron.schedule(
    'approval-requests-expire',
    '*/15 * * * *',
    $$select public.expire_stale_approval_requests();$$
);
