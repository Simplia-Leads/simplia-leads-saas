-- Cobro recurrente manual (A4): auto-suspensión por impago + reactivación al pagar.
--
-- Espejo del dominio puro src/domain/billing/recurringDunning.ts (test: tests/domain/recurringDunning.test.mjs):
-- para el período impago MÁS ANTIGUO de cada negocio, según su antigüedad y la config
-- billing_settings.recurring_dunning: >= past_due_after_days -> 'past_due', >= suspend_after_days -> 'suspended'.
-- ProtectedRoute ya bloquea el dashboard en 'suspended'/'canceled'.
--
-- SEGURIDAD ANTI-CLOBBER: sólo ESCALA (active -> past_due -> suspended); nunca degrada una
-- suspensión hecha a mano por el admin. Estampa metadata.billing_dunning=true en las transiciones
-- que hace por morosidad, y sólo reactiva (a 'active') las suscripciones con esa marca cuando ya
-- no queda ningún período impago. Idempotente: correr dos veces no cambia nada extra.

create or replace function public.suspend_overdue_subscriptions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    cfg jsonb;
    past_due_days integer;
    suspend_days integer;
    sub record;
    oldest_unpaid record;
    overdue_days integer;
    target_status text;
    rank_current integer;
    rank_target integer;
    changed integer := 0;
begin
    cfg := coalesce((select value from public.billing_settings where key = 'recurring_dunning'), '{}'::jsonb);
    past_due_days := coalesce((cfg ->> 'past_due_after_days')::integer, 5);
    suspend_days := coalesce((cfg ->> 'suspend_after_days')::integer, 15);

    for sub in
        select s.*
        from public.organization_subscriptions s
        where s.status in ('active', 'past_due', 'suspended')
        for update of s skip locked
    loop
        select p.* into oldest_unpaid
        from public.organization_billing_periods p
        where p.organization_id = sub.organization_id
          and p.payment_status = 'pending'
        order by p.period_end asc
        limit 1;

        -- Sin períodos impagos: reactivar SÓLO si nosotros lo suspendimos por morosidad.
        if oldest_unpaid.id is null then
            if sub.status in ('past_due', 'suspended')
               and coalesce((sub.metadata ->> 'billing_dunning')::boolean, false) then
                update public.organization_subscriptions
                set status = 'active',
                    metadata = (coalesce(metadata, '{}'::jsonb) - 'billing_dunning'),
                    updated_at = now()
                where id = sub.id;
                changed := changed + 1;
            end if;
            continue;
        end if;

        overdue_days := floor(extract(epoch from (now() - oldest_unpaid.period_end)) / 86400.0);

        if overdue_days >= suspend_days then
            target_status := 'suspended';
        elsif overdue_days >= past_due_days then
            target_status := 'past_due';
        else
            target_status := 'active';  -- dentro de gracia: no accionar
        end if;

        -- Sólo escalar (nunca degradar; no tocar una suspensión manual).
        rank_current := case sub.status when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else 0 end;
        rank_target  := case target_status when 'active' then 0 when 'past_due' then 1 when 'suspended' then 2 else 0 end;

        if rank_target > rank_current then
            update public.organization_subscriptions
            set status = target_status,
                metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{billing_dunning}', 'true'::jsonb),
                updated_at = now()
            where id = sub.id;
            changed := changed + 1;
        end if;
    end loop;

    return changed;
end;
$$;

revoke execute on function public.suspend_overdue_subscriptions() from public, anon, authenticated;
grant execute on function public.suspend_overdue_subscriptions() to service_role;

-- Cron diario 05:20 UTC (después del cierre de períodos 05:10). Patrón idempotente de 20260706124000.
do $$
declare job record;
begin
    for job in select jobid from cron.job where jobname = 'billing-suspend-overdue' loop
        perform cron.unschedule(job.jobid);
    end loop;
end $$;

select cron.schedule(
    'billing-suspend-overdue',
    '20 5 * * *',
    $$select public.suspend_overdue_subscriptions();$$
)
where not exists (select 1 from cron.job where jobname = 'billing-suspend-overdue');
