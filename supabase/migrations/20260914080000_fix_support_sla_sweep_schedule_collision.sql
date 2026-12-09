-- Seguimiento del incidente 2026-09-10/14 (ver 20260914060000_stagger_cron_schedules.sql).
-- Tras repartir los 11 jobs colisionantes, `support-sla-sweep` siguió
-- fallando en el 100% de sus corridas (4/4), incluso ya aislado del "thundering
-- herd" original. Diagnosticado en vivo (function_logs, 2026-09-14): el error
-- real es `Error: Gateway Timeout`, lanzado por un `select ... .single()`
-- trivial contra PostgREST — confirmado también, de forma independiente, en
-- `provider-status-api` (`getChatwootSource`). `cron_job_heartbeats.last_error`
-- NO estaba mal etiquetado (se descartó esa hipótesis): el mensaje ya era el
-- real; lo engañoso era el status HTTP externo (400 genérico del catch de
-- cada función, no un 504 real).
--
-- Causa raíz de por qué ESTE job en particular fallaba SIEMPRE y no solo
-- ocasionalmente: el reparto de 2026-09-14 06:00 UTC le asignó el minuto 12
-- (`12-59/30`, dispara en :12 y :42). Todo job de cadencia N minutos con N
-- múltiplo de 5 cae siempre en el mismo residuo módulo 5 — y 12 mod 5 = 2,
-- exactamente el residuo de `reconcile-chatwoot-inventory` (`2-59/5`, offset
-- 2). Como ese job de chatwoot-sync es el más pesado del lote (~10s de
-- ejecución, visto en function_edge_logs), support-sla-sweep colisionaba con
-- él en el 100% de sus disparos, no "como máximo un job", como asumía el
-- comentario de la migración anterior (ese razonamiento en realidad aplica a
-- 6 de los 7 jobs del grupo de 15 min también — colisión permanente por
-- construcción modular, no ocasional; no se tocan ahora por falta de evidencia
-- de fallo real en ellos, solo se corrige el que sí tiene fallos confirmados).
--
-- Fix de agenda: mover a un minuto con residuo 4 mod 5 (14/44), el único
-- residuo que ningún job de 5 minutos ocupa (offsets 0-3 ya están tomados).
-- Distinto además del minuto exacto de cron-heartbeat-monitor (9/24/39/54),
-- el único otro job que ya vivía en ese residuo, para no crear una colisión
-- nueva. Complementado con un reintento a nivel de código para el fallo
-- transitorio en sí (`_shared/postgrest-retry.ts`, aplicado en support-api y
-- provider-status-api) — la agenda reduce la probabilidad de contención, el
-- reintento la tolera cuando igual ocurre (con otro job cualquiera).
--
-- Solo si el job existe: `cron.alter_job` con un id nulo aborta la migración
-- en un proyecto nuevo (docs/operacion/ENTORNO_DE_PRUEBAS.md §12).
do $reschedule$
declare
    v_job record;
    v_jobid bigint;
    v_found boolean;
begin
    for v_job in
        select * from (values ('support-sla-sweep', '14-59/30 * * * *')) as wanted(jobname, schedule)
    loop
        v_found := false;
        for v_jobid in select jobid from cron.job where jobname = v_job.jobname loop
            perform cron.alter_job(v_jobid, schedule => v_job.schedule);
            v_found := true;
        end loop;
        if not v_found then
            raise notice 'El job % no existe en esta base: no se reprograma.', v_job.jobname;
        end if;
    end loop;
end;
$reschedule$;
