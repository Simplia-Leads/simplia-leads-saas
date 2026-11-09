-- Permanencia mínima de 3 meses en todos los planes (decisión de negocio,
-- 2026-11-09, ver docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md
-- §16). El hito que dispara la recompensa de partner deja de ser el 2º mes
-- pagado y pasa a ser el 3º: se renombra toda la cadena (columnas, función,
-- cron) de "second_period" a "third_period" en vez de solo cambiar el
-- número, para que el nombre no quede desalineado con lo que hace — ver
-- docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md.

alter table public.partner_referrals
    rename column second_period_flagged_at to third_period_flagged_at;

alter table public.partner_referrals
    rename column second_period_billing_period_id to third_period_billing_period_id;

alter table public.partner_referrals
    rename constraint partner_referrals_second_period_billing_period_id_fkey
    to partner_referrals_third_period_billing_period_id_fkey;

comment on table public.partner_referrals is 'Vínculo negocio (organizations) <-> partner referido (partner_signups del proyecto bojwhgsmqfybvrikrowp) y estado de la recompensa por 3er mes pagado (permanencia mínima de 3 meses). Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md.';

drop function if exists public.partner_referrals_pending_second_period_flag();

-- Detección del 3er período pagado. organization_billing_periods no tiene
-- columna de ordinal — hay que calcularlo con row_number() sobre las filas
-- payment_status='paid', ordenadas por period_start.
create or replace function public.partner_referrals_pending_third_period_flag()
returns table (referral_id uuid, organization_id uuid, billing_period_id uuid, period_start timestamptz)
language sql
stable
security definer
set search_path = 'public'
as $$
    select pr.id, pr.organization_id, ranked.id, ranked.period_start
    from public.partner_referrals pr
    join lateral (
        select bp.id, bp.period_start,
               row_number() over (partition by bp.organization_id order by bp.period_start) as paid_rank
        from public.organization_billing_periods bp
        where bp.organization_id = pr.organization_id
          and bp.payment_status = 'paid'
    ) ranked on ranked.paid_rank = 3
    where pr.reward_status = 'linked'
      and pr.third_period_flagged_at is null;
$$;

revoke all on function public.partner_referrals_pending_third_period_flag() from public, anon, authenticated;
grant execute on function public.partner_referrals_pending_third_period_flag() to service_role;

-- Renombrar el cron: borra la fila vieja en el mismo despliegue (regla de
-- CLAUDE.md §Crons), o el monitor de latidos dispara una falsa alarma por un
-- job que dejó de reportar. Envuelto en DO/exception (mismo patrón que
-- 20260713170000_checkout_access_tokens_and_retention.sql) porque
-- cron.unschedule(text) lanza si el job no existe, y esta migración debe
-- poder reaplicarse sin romper si ya se ejecutó antes.
do $$
begin
    perform cron.unschedule('partner-rewards-second-period-scan');
exception
    when others then null;
end $$;

select cron.schedule(
    'partner-rewards-third-period-scan',
    '30 6 * * *',
    $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url')
            || '/functions/v1/partners-api',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer '
                || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{"action":"cron_flag_third_paid_period"}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $$
)
where not exists (select 1 from cron.job where jobname = 'partner-rewards-third-period-scan');

-- El latido viejo ('partner-rewards-second-period-scan') se deja en
-- cron_job_heartbeats como evidencia histórica — no se borra, no es un log
-- purgable por edad (ver docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md).
-- cron-heartbeat-monitor solo alerta sobre jobs activos en cron.job.
