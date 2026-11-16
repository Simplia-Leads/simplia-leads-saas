-- El cron 'partner-rewards-second-period-scan' se renombró a
-- 'partner-rewards-third-period-scan' el 2026-11-09
-- (20261109150000_partner_referrals_third_period.sql), pero su fila de latido
-- quedó en cron_job_heartbeats. Nadie la actualiza, así que
-- cron-heartbeat-monitor avisaba a diario «sin heartbeat exitoso».
--
-- Esa migración la dejó a propósito suponiendo que el monitor solo mira jobs
-- presentes en cron.job: no es así, revisa todas las filas de latido. Y no
-- conviene cambiarlo, porque un job borrado por error debe seguir avisando.
-- La regla vigente (CLAUDE.md, Crons): al renombrar un job, se borra su fila
-- vieja en el mismo despliegue.
delete from public.cron_job_heartbeats
where job_name = 'partner-rewards-second-period-scan'
  and not exists (select 1 from cron.job where jobname = 'partner-rewards-second-period-scan');
