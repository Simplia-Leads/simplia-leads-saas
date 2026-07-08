-- "Ver dashboard" para platform_admin (/admin → Suscripciones): el negocio
-- ya funciona con datos reales (conversaciones, métricas), y Simplia necesita
-- poder revisarlo/ajustarlo igual que el propio negocio lo ve, sin mezclar
-- datos de otros negocios.
--
-- Ningún query del dashboard (ConversationsPage, DashboardDataContext,
-- HistoricalTrendLayer, etc.) filtra por chatwoot_account_id explícitamente
-- hoy: todas dependen de RLS para restringirse "al negocio del usuario
-- actual". Para platform_admin, is_member_of_chatwoot_account() siempre
-- devolvía true (bypass total) — si el frontend simplemente abriera esas
-- pantallas, se verían TODOS los negocios mezclados.
--
-- Fix de un solo punto: is_member_of_chatwoot_account() es el helper que usan
-- TODAS las policies de cw.* (RLS de 20260701150000). Si el frontend manda el
-- header x-admin-view-account (solo lo hace la vista "Ver dashboard" de
-- /admin), esta función restringe al platform_admin a ESE account_id
-- exactamente — igual que si fuera un miembro real de ese negocio, ni más ni
-- menos. Sin el header, el comportamiento no cambia (compatibilidad total
-- con hoy: nadie navega hoy a rutas de dashboard como platform_admin).
create or replace function public.is_member_of_chatwoot_account(p_chatwoot_account_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select p_chatwoot_account_id is not null
        and (
            case
                when public.check_is_platform_admin()
                     and nullif(current_setting('request.headers', true)::jsonb ->> 'x-admin-view-account', '') is not null
                then p_chatwoot_account_id = (current_setting('request.headers', true)::jsonb ->> 'x-admin-view-account')::bigint
                else
                    public.check_is_platform_admin()
                    or exists (
                        select 1
                        from public.organization_chatwoot_accounts oca
                        where oca.chatwoot_account_id = p_chatwoot_account_id
                          and public.is_organization_member(oca.organization_id)
                    )
            end
        );
$$;

grant execute on function public.is_member_of_chatwoot_account(bigint) to authenticated, service_role;

comment on function public.is_member_of_chatwoot_account(bigint) is
    'Tenant-scoping helper for cw.* RLS: true if the current user belongs to the organization that owns this Chatwoot account, or is platform_admin. When platform_admin sends the x-admin-view-account header (the /admin "Ver dashboard" feature), access is restricted to exactly that account instead of the usual blanket bypass.';
