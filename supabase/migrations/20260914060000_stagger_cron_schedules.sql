-- Incidente 2026-09-10/14: alud de correos "job(s) sin latido" / Gateway
-- Timeout en cron-heartbeat-monitor, para funciones completamente distintas
-- entre sí (provider-status-api, chatwoot-sync, marketing-api, support-api,
-- send-scheduled-reports, cleanup-expired-trials...). Diagnosticado en logs
-- reales (function_edge_logs / function_logs, ventana 2026-09-14 04:00-05:35
-- UTC): el error real es un "Gateway Timeout" que surge de una consulta
-- PostgREST trivial (select ... where provider_key = 'chatwoot' .single()),
-- no de la lógica de cada función. Causa raíz: 11 jobs (`*/15 * * * *`,
-- `*/5 * * * *`, más `support-sla-sweep` cada 30 min) estaban TODOS
-- agendados para disparar en el mismo segundo en los minutos múltiplos de
-- 15 (:00/:15/:30/:45) — un "thundering herd" que satura brevemente
-- PostgREST/el pooler y hace que cualquier función atrapada en la ráfaga
-- reciba un 504 al primer intento (se autorecupera en el siguiente ciclo,
-- por eso el patrón intermitente y no una caída total).
--
-- Fix: repartir cada job en un minuto distinto dentro de su propio
-- intervalo, vía cron.alter_job (conserva jobid/historial, no recrea el
-- job). Los 4 jobs de 5 min quedan en offsets 0-3; los 7 de 15 min en
-- offsets 5-11 (nunca coinciden entre sí, y cada uno comparte minuto como
-- máximo con UN job del grupo de 5 min, nunca con los otros 6); el de 30
-- min y el horario quedan en 12 y 13. Máximo 2 jobs coincidiendo en el
-- mismo minuto, nunca 11.
begin;

select cron.alter_job((select jobid from cron.job where jobname = 'marketing-campaign-sender'), schedule => '*/5 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'provider-status-chatwoot'), schedule => '1-59/5 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'reconcile-chatwoot-inventory'), schedule => '2-59/5 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'send-scheduled-reports'), schedule => '3-59/5 * * * *');

select cron.alter_job((select jobid from cron.job where jobname = 'approval-requests-expire'), schedule => '5-59/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'billing-expire-payphone-intents'), schedule => '6-59/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'billing-qualified-leads-metering'), schedule => '7-59/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'cleanup-expired-trials'), schedule => '8-59/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'cron-heartbeat-monitor'), schedule => '9-59/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'enforce-admin-session-max-duration'), schedule => '10-59/15 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'usage-alerts-sweep'), schedule => '11-59/15 * * * *');

select cron.alter_job((select jobid from cron.job where jobname = 'support-sla-sweep'), schedule => '12-59/30 * * * *');
select cron.alter_job((select jobid from cron.job where jobname = 'operational-reminders-sweep'), schedule => '13 * * * *');

-- Ganancia menor de paso: separa dos jobs diarios que coincidían al minuto
-- (05:20 UTC), aunque una colisión de 2 jobs una vez al día no era la causa
-- del incidente.
select cron.alter_job((select jobid from cron.job where jobname = 'billing-suspend-overdue'), schedule => '25 5 * * *');

commit;
