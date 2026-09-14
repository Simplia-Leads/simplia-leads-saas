-- Programa de partners — Fase 1 (alcance acotado por decisión explícita del
-- usuario 2026-09-15, ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md): NO se
-- construye el sistema completo de los documentos de diseño (oportunidades,
-- detección de duplicados, atribución de 90 días, motor de recompensas de 2
-- modalidades) — solo vincular un negocio a un partner a mano, detectar
-- cuando ese negocio completa su 2º mes pagado, avisar al staff, y dejar que
-- el staff decida a mano pagar/rechazar (maker/checker, mueve dinero real).
--
-- Los registros de partners en sí (`partner_signups`) viven en OTRO proyecto
-- de Supabase (`bojwhgsmqfybvrikrowp`, landing pública separada) — esta
-- tabla solo guarda el vínculo negocio↔partner y el estado de la recompensa,
-- con un snapshot cacheado del partner al momento de vincular para que la
-- decisión de pago nunca dependa de que el otro proyecto esté disponible.

create type public.partner_reward_status as enum (
    'linked',           -- vinculado a una organización; aún no llegó al 2º período pagado
    'flagged',          -- 2º período pagado detectado; aviso interno enviado, decisión pendiente
    'pending_payment',  -- decisión tomada: "va a pagar", transferencia aún no ejecutada
    'paid',             -- "ya se pagó"
    'rejected'          -- "se rechazó"
);

create table public.partner_referrals (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete restrict,

    -- Fila de public.partner_signups del proyecto EXTERNO — sin FK real
    -- posible entre proyectos Supabase distintos, es un uuid "de confianza"
    -- copiado al vincular.
    partner_signup_id uuid not null,

    -- Snapshot cacheado al vincular. La UI y los 3 correos al partner
    -- (pending_payment/paid/rejected) SIEMPRE usan este snapshot, nunca
    -- vuelven a leer el proyecto externo en el momento de decidir.
    partner_company text not null,
    partner_contact_name text not null,
    partner_email text not null,
    partner_whatsapp text,

    reward_status public.partner_reward_status not null default 'linked',
    reward_amount_usd numeric(10,2),

    second_period_flagged_at timestamptz,
    second_period_billing_period_id uuid references public.organization_billing_periods(id) on delete set null,

    decided_at timestamptz,
    decided_by uuid references auth.users(id) on delete set null,
    decision_note text,

    linked_by uuid not null references auth.users(id) on delete set null,
    linked_note text,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    unique (organization_id),
    unique (partner_signup_id)
);

comment on table public.partner_referrals is 'Vínculo negocio (organizations) <-> partner referido (partner_signups del proyecto bojwhgsmqfybvrikrowp) y estado de la recompensa por 2º mes pagado. Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md.';

create index partner_referrals_reward_status_idx on public.partner_referrals (reward_status);

create trigger partner_referrals_set_updated_at
    before update on public.partner_referrals
    for each row execute function public.update_updated_at();

-- RLS: defensa en profundidad. Toda escritura real pasa por partners-api
-- con service_role — la autorización real vive en requireCapabilityForAction
-- del lado de la Edge Function, igual que el resto de /admin.
alter table public.partner_referrals enable row level security;
revoke all on public.partner_referrals from anon, authenticated;
grant all on public.partner_referrals to service_role;
grant select on public.partner_referrals to authenticated;

create policy partner_referrals_platform_admin_read on public.partner_referrals
for select to authenticated
using (public.check_is_platform_admin());

-- Detección del 2º período pagado. organization_billing_periods no tiene
-- columna de ordinal — hay que calcularlo con row_number() sobre las filas
-- payment_status='paid', ordenadas por period_start.
create or replace function public.partner_referrals_pending_second_period_flag()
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
    ) ranked on ranked.paid_rank = 2
    where pr.reward_status = 'linked'
      and pr.second_period_flagged_at is null;
$$;

revoke all on function public.partner_referrals_pending_second_period_flag() from public, anon, authenticated;
grant execute on function public.partner_referrals_pending_second_period_flag() to service_role;

-- Cron diario, mismo patrón net.http_post que support-sla-sweep/
-- operational-reminders-sweep (vault secrets ya existentes, ninguno nuevo
-- para esta mitad). Horario elegido lejos del clúster de las 05:xx de
-- billing y de la agenda ya corregida el 2026-09-14 (ver
-- docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §10).
select cron.schedule(
    'partner-rewards-second-period-scan',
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
        body := '{"action":"cron_flag_second_paid_period"}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
    $$
)
where not exists (select 1 from cron.job where jobname = 'partner-rewards-second-period-scan');
