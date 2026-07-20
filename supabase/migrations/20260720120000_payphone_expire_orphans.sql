-- PayPhone: expiración automática de intents huérfanos.
--
-- Un pago PayPhone que se prepara pero nunca se confirma (el cliente cierra la
-- pestaña antes del Confirm client-side, o abandona el "prepare") deja un
-- payment_intents en 'awaiting_payment' colgado. PayPhone reversa la
-- autorización a los ~5 min; nuestra fila queda huérfana. Aunque
-- 'awaiting_payment' ya se oculta de la cola de Revisión de pago
-- (NON_ACTIONABLE_PAYMENT_STATUSES en payments-onboarding-api), la fila sigue
-- existiendo y no refleja la realidad (el usuario: "eso nunca debe pasar").
--
-- Esta función marca 'canceled' los intents PayPhone vencidos (due_at, +1h al
-- preparar). Cancelar NO bloquea una aprobación posterior: un webhook/confirm
-- tardío reconcilia igual por provider_reference (ver reconcilePayphoneTransaction).
-- Sólo toca provider='payphone' — los manual_bank tienen otro flujo/plazo (+7d).

create or replace function public.expire_stale_payphone_intents()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    canceled_count integer := 0;
begin
    with expired as (
        update public.payment_intents
        set status = 'canceled',
            updated_at = now(),
            metadata = coalesce(metadata, '{}'::jsonb)
                       || jsonb_build_object('expired_by', 'system', 'expired_at', now())
        where provider = 'payphone'
          and status in ('created', 'awaiting_payment')
          and due_at is not null
          and due_at < now()
        returning id
    )
    select count(*) into canceled_count from expired;
    return canceled_count;
end $$;

comment on function public.expire_stale_payphone_intents() is
    'Cancela intents PayPhone vencidos (due_at < now) en created/awaiting_payment. Idempotente. Corre por cron y lazy desde el backend.';

revoke all on function public.expire_stale_payphone_intents() from public;
grant execute on function public.expire_stale_payphone_intents() to service_role;

-- Cron cada 15 min (mismo cadence que el metering de qualified leads).
do $$
declare
    job record;
begin
    for job in
        select jobid from cron.job where jobname = 'billing-expire-payphone-intents'
    loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'billing-expire-payphone-intents',
    '*/15 * * * *',
    $$select public.expire_stale_payphone_intents();$$
)
where not exists (
    select 1 from cron.job where jobname = 'billing-expire-payphone-intents'
);
