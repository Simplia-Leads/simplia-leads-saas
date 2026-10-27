-- Quitar un código de descuento asignado a un negocio (2026-10-26).
--
-- Contraparte de apply_discount_to_organization (20261026150000). La usa la
-- sección «Código de descuento» de /admin → Empresas → Suscripciones, a través
-- del ejecutor maker/checker `set_organization_discount` de
-- organization-integrations-api.
--
-- Borra la asignación y apaga la parte recurrente del snapshot de la
-- suscripción: desde el próximo cierre, el periodo sale a precio real. Los
-- periodos ya cerrados no se tocan, porque son historial facturado.

create or replace function public.remove_discount_from_organization(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_removed text;
begin
    if auth.role() is not null and auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede quitar códigos de descuento.' using errcode = '42501';
    end if;
    delete from public.organization_assigned_discounts a
    using public.billing_discounts d
    where a.organization_id = p_organization_id and d.id = a.discount_id
    returning d.code into v_removed;

    update public.organization_subscriptions
    set discount_snapshot = (coalesce(discount_snapshot, '{}'::jsonb)
            - 'recurring_discount_scope' - 'recurring_ends_at' - 'recurring_duration')
            || jsonb_build_object('recurring_plan_discount_percent', 0, 'removed_code', v_removed, 'removed_at', now()),
        updated_at = now()
    where organization_id = p_organization_id;

    return jsonb_build_object('removed_code', v_removed);
end;
$function$;
revoke all on function public.remove_discount_from_organization(uuid) from public, anon, authenticated;
grant execute on function public.remove_discount_from_organization(uuid) to service_role;

-- Al volver a asignar un código se limpian las marcas que dejó quitarlo.
create or replace function public.apply_discount_to_organization(
    p_organization_id uuid,
    p_code text,
    p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_discount public.billing_discounts%rowtype;
    v_snapshot jsonb;
begin
    if auth.role() is not null and auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede asignar códigos de descuento.' using errcode = '42501';
    end if;
    select * into v_discount from public.billing_discounts where code = p_code;
    if v_discount.id is null then
        raise exception 'El código % no existe.', p_code;
    end if;
    insert into public.organization_assigned_discounts (organization_id, discount_id, note)
    values (p_organization_id, v_discount.id, p_note)
    on conflict (organization_id) do update set
        discount_id = excluded.discount_id, note = excluded.note, assigned_at = now();
    v_snapshot := jsonb_build_object(
        'code', v_discount.code,
        'label', v_discount.label,
        'recurring_plan_discount_percent', v_discount.recurring_plan_discount_percent,
        'recurring_discount_scope', v_discount.recurring_discount_scope,
        'recurring_ends_at', v_discount.recurring_ends_at,
        'recurring_duration', case when v_discount.recurring_ends_at is null then 'lifetime' else 'until_date' end,
        'assigned_at', now()
    );
    update public.organization_subscriptions
    set discount_snapshot = (coalesce(discount_snapshot, '{}'::jsonb) - 'removed_code' - 'removed_at') || v_snapshot,
        updated_at = now()
    where organization_id = p_organization_id;
    return v_snapshot;
end;
$function$;
revoke all on function public.apply_discount_to_organization(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apply_discount_to_organization(uuid, text, text) to service_role;
