-- Admin portal reorganization ("Portal interno de Simplia") — schema support.
--
-- 1. Manual payment marker for recurring billing periods (Facturas tab).
-- 2. Batch WhatsApp usage aggregate to remove the N+1 in admin_list_subscriptions.
-- 3. Atomic discount redemption increment (Planes > Descuentos, used by
--    createCheckoutIntent in Task 5).

-- ============================================================
-- 1. Marcador manual de pago para períodos recurrentes (Facturas).
--    No existe hoy ningún cobro automático de organization_billing_periods.
-- ============================================================
alter table public.organization_billing_periods
    add column if not exists payment_status text not null default 'pending'
        check (payment_status in ('pending', 'paid', 'waived')),
    add column if not exists paid_at timestamptz,
    add column if not exists paid_by uuid references auth.users(id) on delete set null,
    add column if not exists payment_note text;

comment on column public.organization_billing_periods.payment_status is
    'Marcador manual desde /admin -> Facturas. No hay cobro automático de periodos recurrentes todavia.';

create index if not exists organization_billing_periods_payment_status_idx
    on public.organization_billing_periods(payment_status, period_start desc);

-- Sin cambios de RLS: la política de SELECT ya existente (miembro de la
-- organización o platform_admin) cubre la lectura; las escrituras del nuevo
-- marcador pasan exclusivamente por admin_update_billing_period_payment con
-- el cliente service_role de la Edge Function, igual que el resto de
-- escrituras admin de este portal. organization_billing_periods no tiene
-- columna updated_at (ver 20260706122000_subscription_billing_model.sql,
-- definición de la tabla) y esta migración no le agrega una: no hace falta
-- trigger de updated_at aquí.

-- ============================================================
-- 2. RPC agregada de WhatsApp para eliminar el N+1 en admin_list_subscriptions.
--    Reproduce EXACTAMENTE el mismo join/filtro que
--    public.count_whatsapp_messages(p_organization_id, p_from, p_to)
--    (definición vigente en
--    20260709170000_fix_count_whatsapp_messages_authz_and_trigger_grant.sql,
--    líneas 27-56: cw.messages m join cw.conversations_current c on
--    c.chatwoot_conversation_id = m.chatwoot_conversation_id, resolviendo la
--    cuenta de Chatwoot vía public.organization_chatwoot_accounts, filtrando
--    m.message_direction = 'outgoing', not coalesce(m.is_private, false) y
--    coalesce(c.canal, '') ilike '%whatsapp%', con fecha
--    coalesce(m.created_at_chatwoot, m.created_at)), solo que agregada para
--    TODAS las organizaciones con suscripción en una sola consulta en vez de
--    N llamadas RPC individuales, usando current_period_start/next_renewal_at
--    de organization_subscriptions como rango en vez de p_from/p_to.
--    organization_subscriptions.organization_id es UNIQUE (ver
--    20260706122000_subscription_billing_model.sql línea 181), así que hay
--    a lo sumo una fila de salida por organización sin necesidad de GROUP BY.
-- ============================================================
create or replace function public.count_whatsapp_messages_for_subscriptions()
returns table (organization_id uuid, whatsapp_messages_count integer)
language sql
stable
security definer
set search_path = public, cw
as $$
    select
        s.organization_id,
        coalesce((
            select count(*)::integer
            from cw.messages m
            join cw.conversations_current c
                on c.chatwoot_conversation_id = m.chatwoot_conversation_id
            where m.chatwoot_account_id = oca.chatwoot_account_id
              and m.message_direction = 'outgoing'
              and not coalesce(m.is_private, false)
              and coalesce(c.canal, '') ilike '%whatsapp%'
              and coalesce(m.created_at_chatwoot, m.created_at) >= s.current_period_start
              and coalesce(m.created_at_chatwoot, m.created_at) < s.next_renewal_at
        ), 0) as whatsapp_messages_count
    from public.organization_subscriptions s
    left join public.organization_chatwoot_accounts oca
        on oca.organization_id = s.organization_id;
$$;

revoke execute on function public.count_whatsapp_messages_for_subscriptions() from public, anon, authenticated;
grant execute on function public.count_whatsapp_messages_for_subscriptions() to service_role;

-- ============================================================
-- 3. Incremento atómico de redenciones de descuento (Planes > Descuentos).
--    billing_discounts.redeemed_count existe desde 20260710120000 pero
--    nunca se incrementa en ningún lado — se usa en createCheckoutIntent
--    en la Tarea 5.
-- ============================================================
create or replace function public.increment_discount_redemption(p_discount_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
    update public.billing_discounts
    set redeemed_count = redeemed_count + 1, updated_at = now()
    where id = p_discount_id;
$$;

revoke execute on function public.increment_discount_redemption(uuid) from public, anon, authenticated;
grant execute on function public.increment_discount_redemption(uuid) to service_role;
