-- Una prueba gratuita activa también puede usar el bot (2026-10-27).
--
-- Desde la compuerta de cobranza del 2026-10-23 (N8N_WORKFLOW.md §64), citas y
-- reuniones cortan todo si can_run_organization_automation() es false. La
-- función solo miraba organization_subscriptions, y una prueba gratuita no tiene
-- suscripción: el bot de TODA prueba quedó mudo (visto en vivo con «Test 100»,
-- trial_active, que no respondió a nada).
--
-- Ahora también vale una prueba en `trial_active` cuyo plazo no venció. Las
-- otras llamadas (campañas, Meta CAPI) ya excluyen las pruebas por su cuenta con
-- organization_plan_tier(), así que esto solo vuelve a encender el bot.

create or replace function public.can_run_organization_automation(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((
        select s.status in ('active', 'past_due')
        from public.organization_subscriptions s
        where s.organization_id = p_organization_id
    ), false)
    or exists (
        select 1
        from public.organization_trials t
        where t.organization_id = p_organization_id
          and t.status = 'trial_active'
          and (t.trial_ends_at is null or t.trial_ends_at > now())
    );
$$;

revoke execute on function public.can_run_organization_automation(uuid) from public, anon, authenticated;
grant execute on function public.can_run_organization_automation(uuid) to service_role;
