-- Descuentos recurrentes con precio real tachado y total $0 (2026-10-26).
--
-- Pedido: todos los negocios actuales son de prueba o test salvo PRODESEG. Nadie
-- debe pagar, pero las facturas tienen que mostrar el precio real, la línea
-- «Descuento <código>» y total $0, para que todo quede facturado y no distorsione
-- las métricas de /admin.
--   - SIMPLIA100: 100 % sin fin, plan + extras. Todos menos PRODESEG.
--   - PRODESEG4: 100 % para PRODESEG, para su historial y para los periodos que
--     EMPIECEN antes del 2027-02-26 (hoy + 4 meses). Desde el 17-mar-2027 paga.
--
-- Modelo: cada periodo guarda BRUTO (list_total_usd), DESCUENTO
-- (discount_amount_usd, discount_code) y NETO (base_price_usd/total_amount_usd,
-- como siempre). Un periodo cuyo neto queda en 0 por descuento nace `waived`, así
-- nunca entra a cobranza ni a suspensión.
--
-- La regla del descuento recurrente está espejada en
-- supabase/functions/_shared/recurring-discount.ts (estimado del mes y métricas);
-- si se cambia una, hay que cambiar la otra.

set constraints all immediate;

-- 1) Catálogo de descuentos: alcance y fecha de fin de lo recurrente.
alter table public.billing_discounts
    add column if not exists recurring_discount_scope text not null default 'base',
    add column if not exists recurring_ends_at timestamptz;
alter table public.billing_discounts drop constraint if exists billing_discounts_recurring_scope_check;
alter table public.billing_discounts add constraint billing_discounts_recurring_scope_check
    check (recurring_discount_scope in ('base', 'total'));
comment on column public.billing_discounts.recurring_discount_scope is
    '«base»: el descuento recurrente cubre solo el plan (FUNDADOR15). «total»: plan + extras de SQL/WhatsApp (SIMPLIA100, PRODESEG4).';
comment on column public.billing_discounts.recurring_ends_at is
    'El descuento recurrente aplica a los periodos que EMPIEZAN antes de esta fecha. Null = sin fin.';

insert into public.billing_discounts (
    code, label, discount_type, value, applies_to, is_active,
    onboarding_price_usd, onboarding_fee_option_code, recurring_plan_discount_percent,
    recurring_discount_scope, recurring_ends_at, metadata
) values
    ('SIMPLIA100', 'Negocios de prueba de Simplia: todo sin costo', 'fixed_amount', 0, 'initial_total', true,
     0, null, 100, 'total', null,
     jsonb_build_object('internal', true, 'created_for', 'simplia_test_businesses_2026_10_26')),
    ('PRODESEG4', 'PRODESEG: sin costo hasta el 26-feb-2027', 'fixed_amount', 0, 'initial_total', true,
     0, null, 100, 'total', '2027-02-26T00:00:00-05:00',
     jsonb_build_object('internal', true, 'created_for', 'prodeseg_2026_10_26', 'free_until', '2027-02-26'))
on conflict (code) do update set
    label = excluded.label,
    onboarding_price_usd = excluded.onboarding_price_usd,
    onboarding_fee_option_code = excluded.onboarding_fee_option_code,
    recurring_plan_discount_percent = excluded.recurring_plan_discount_percent,
    recurring_discount_scope = excluded.recurring_discount_scope,
    recurring_ends_at = excluded.recurring_ends_at,
    is_active = true,
    metadata = public.billing_discounts.metadata || excluded.metadata,
    updated_at = now();

-- 2) Código asignado a un negocio.
create table if not exists public.organization_assigned_discounts (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    discount_id uuid not null references public.billing_discounts(id),
    assigned_at timestamptz not null default now(),
    assigned_by uuid,
    note text
);
comment on table public.organization_assigned_discounts is
    'Código de descuento asignado a un negocio (2026-10-26). Se copia a su suscripción y se aplica solo al convertir una prueba.';
alter table public.organization_assigned_discounts enable row level security;
drop policy if exists organization_assigned_discounts_admin_read on public.organization_assigned_discounts;
create policy organization_assigned_discounts_admin_read on public.organization_assigned_discounts
    for select to authenticated using (public.check_is_platform_admin());
grant select on public.organization_assigned_discounts to authenticated;
grant all on public.organization_assigned_discounts to service_role;

-- 3) Periodos: bruto, descuento y código. El neto sigue en base/total.
alter table public.organization_billing_periods
    add column if not exists list_total_usd numeric(10,2),
    add column if not exists discount_amount_usd numeric(10,2) not null default 0,
    add column if not exists discount_code text;
alter table public.organization_billing_periods drop constraint if exists organization_billing_periods_discount_nonneg_check;
alter table public.organization_billing_periods add constraint organization_billing_periods_discount_nonneg_check
    check (discount_amount_usd >= 0 and (list_total_usd is null or list_total_usd >= 0));

-- 4) Asignar un código a un negocio (y a su suscripción, si ya existe).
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
    set discount_snapshot = coalesce(discount_snapshot, '{}'::jsonb) || v_snapshot,
        updated_at = now()
    where organization_id = p_organization_id;
    return v_snapshot;
end;
$function$;
revoke all on function public.apply_discount_to_organization(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apply_discount_to_organization(uuid, text, text) to service_role;

-- 5) Avisos preventivos («upcoming_*»): no se envían si el próximo cobro sale en
--    $0 por un código con alcance «total» vigente. La mora ya solo mira periodos
--    `pending`, y un periodo `waived` nunca lo es.
create or replace function public.skip_zero_total_upcoming_notice()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_snapshot jsonb;
    v_ends timestamptz;
begin
    if new.event_code not like 'upcoming_%' then
        return new;
    end if;
    select discount_snapshot into v_snapshot
    from public.organization_subscriptions where organization_id = new.organization_id;
    if v_snapshot is null
        or coalesce(nullif(v_snapshot ->> 'recurring_plan_discount_percent', '')::numeric, 0) < 100
        or coalesce(v_snapshot ->> 'recurring_discount_scope', 'base') <> 'total' then
        return new;
    end if;
    v_ends := nullif(v_snapshot ->> 'recurring_ends_at', '')::timestamptz;
    -- El aviso es del periodo que cierra en cycle_due_at; ese periodo empezó un ciclo antes.
    if v_ends is not null and (new.cycle_due_at - interval '1 month') >= v_ends then
        return new;
    end if;
    return null;
end;
$function$;
drop trigger if exists skip_zero_total_upcoming_notice on public.billing_notification_deliveries;
create trigger skip_zero_total_upcoming_notice
    before insert on public.billing_notification_deliveries
    for each row execute function public.skip_zero_total_upcoming_notice();

-- 6) Cierre de periodos con bruto, descuento y neto (base: 20261025120000).
create or replace function public.close_due_billing_periods()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    period_mode text;
    wpp_mode text;
    sub record;
    plan record;
    leads_count integer;
    included_leads integer;
    extra_count integer;
    extras_amount numeric(10,2);
    wpp_count integer;
    included_wpp integer;
    wpp_extra_count integer;
    wpp_extras_amount numeric(10,2);
    list_base_amount numeric(10,2);
    base_amount numeric(10,2);
    recurring_discount_percent numeric(5,2);
    recurring_discount_amount numeric(10,2);
    v_scope text;
    v_ends timestamptz;
    v_code text;
    v_list_total numeric(10,2);
    v_discount_total numeric(10,2);
    v_net_total numeric(10,2);
    next_interval interval;
    closed_count integer := 0;
    v_period_id uuid;
begin
    period_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'billing_period'),
        'subscription_anniversary'
    );
    if period_mode <> 'subscription_anniversary' then
        raise notice 'close_due_billing_periods: unsupported billing_period mode %, skipping', period_mode;
        perform public.record_cron_heartbeat('billing-close-due-periods', 1440, true, null, jsonb_build_object('closed_count', 0, 'skipped_reason', 'unsupported_mode'));
        return 0;
    end if;

    wpp_mode := coalesce(
        (select value ->> 'mode' from public.billing_settings where key = 'whatsapp_message_counting'),
        'outgoing_whatsapp'
    );

    perform public.run_qualified_leads_metering();

    for sub in
        select s.*
        from public.organization_subscriptions s
        where s.next_renewal_at <= now()
          and s.status in ('active', 'past_due')
        order by s.next_renewal_at
        for update of s skip locked
    loop
        select * into plan
        from public.subscription_plans
        where id = sub.plan_id;

        if plan is null then
            raise notice 'close_due_billing_periods: subscription % has no plan, skipping', sub.id;
            continue;
        end if;

        if coalesce(sub.billing_cycle, 'monthly') = 'annual' then
            next_interval := interval '1 year';
            list_base_amount := coalesce(
                plan.annual_price_usd,
                round(plan.monthly_price_usd * 12 * (1 - coalesce(plan.annual_discount_percent, 0) / 100), 2)
            );
            included_leads := plan.included_qualified_leads * 12;
            included_wpp := plan.included_whatsapp_messages * 12;
        else
            next_interval := interval '1 month';
            list_base_amount := plan.monthly_price_usd;
            included_leads := plan.included_qualified_leads;
            included_wpp := plan.included_whatsapp_messages;
        end if;

        recurring_discount_percent := least(
            100,
            greatest(0, coalesce(nullif(sub.discount_snapshot ->> 'recurring_plan_discount_percent', '')::numeric, 0))
        );
        v_scope := case when sub.discount_snapshot ->> 'recurring_discount_scope' = 'total' then 'total' else 'base' end;
        v_ends := nullif(sub.discount_snapshot ->> 'recurring_ends_at', '')::timestamptz;
        if v_ends is not null and sub.current_period_start >= v_ends then
            recurring_discount_percent := 0;
        end if;
        v_code := case when recurring_discount_percent > 0 then nullif(sub.discount_snapshot ->> 'code', '') end;
        recurring_discount_amount := round(list_base_amount * recurring_discount_percent / 100, 2);
        base_amount := round(list_base_amount - recurring_discount_amount, 2);

        select count(*) into leads_count
        from public.billing_qualified_leads bql
        where bql.organization_id = sub.organization_id
          and bql.first_qualified_at >= sub.current_period_start
          and bql.first_qualified_at < sub.next_renewal_at;

        extra_count := greatest(0, leads_count - included_leads);
        extras_amount := round(extra_count * plan.extra_lead_price_usd, 2);

        if wpp_mode = 'outgoing_whatsapp' then
            wpp_count := public.count_whatsapp_messages(sub.organization_id, sub.current_period_start, sub.next_renewal_at);
        else
            raise notice 'close_due_billing_periods: unsupported whatsapp_message_counting mode %, counting 0', wpp_mode;
            wpp_count := 0;
        end if;
        wpp_extra_count := greatest(0, wpp_count - included_wpp);
        wpp_extras_amount := round(wpp_extra_count * plan.extra_whatsapp_message_price_usd, 2);

        v_list_total := round(list_base_amount + extras_amount + wpp_extras_amount, 2);
        v_discount_total := case
            when v_scope = 'total' then round(v_list_total * recurring_discount_percent / 100, 2)
            else recurring_discount_amount
        end;
        v_net_total := round(v_list_total - v_discount_total, 2);

        insert into public.organization_billing_periods (
            organization_id, period_start, period_end,
            plan_code, plan_snapshot,
            included_qualified_leads, qualified_leads_count, extra_leads,
            base_price_usd, extra_lead_price_usd, extras_amount_usd,
            included_whatsapp_messages, whatsapp_messages_count, extra_whatsapp_messages,
            extra_whatsapp_message_price_usd, whatsapp_extras_amount_usd,
            total_amount_usd,
            list_total_usd, discount_amount_usd, discount_code,
            payment_status, paid_at, payment_note
        )
        values (
            sub.organization_id, sub.current_period_start, sub.next_renewal_at,
            plan.code,
            to_jsonb(plan) || jsonb_build_object(
                'billing_cycle', coalesce(sub.billing_cycle, 'monthly'),
                'list_base_price_usd', list_base_amount,
                'recurring_plan_discount_percent', recurring_discount_percent,
                'recurring_discount_amount_usd', v_discount_total,
                'recurring_discount_scope', v_scope,
                'discount_code', v_code
            ),
            included_leads, leads_count, extra_count,
            base_amount, plan.extra_lead_price_usd, extras_amount,
            included_wpp, wpp_count, wpp_extra_count,
            plan.extra_whatsapp_message_price_usd, wpp_extras_amount,
            v_net_total,
            v_list_total, v_discount_total, v_code,
            case when v_net_total = 0 and v_discount_total > 0 then 'waived' else 'pending' end,
            case when v_net_total = 0 and v_discount_total > 0 then now() end,
            case when v_net_total = 0 and v_discount_total > 0 then format('Descuento %s: sin costo.', v_code) end
        )
        on conflict (organization_id, period_start) do nothing
        returning id into v_period_id;

        if v_period_id is null then
            select id into v_period_id
            from public.organization_billing_periods
            where organization_id = sub.organization_id and period_start = sub.current_period_start;
        end if;

        if v_period_id is not null then
            begin
                perform public.create_invoice_for_billing_period(v_period_id);
            exception when others then
                raise notice 'close_due_billing_periods: no se pudo generar el comprobante para el período % (org %): %',
                    v_period_id, sub.organization_id, sqlerrm;
            end;
        end if;

        update public.organization_subscriptions
        set current_period_start = sub.next_renewal_at,
            next_renewal_at = sub.next_renewal_at + next_interval,
            updated_at = now()
        where id = sub.id;

        closed_count := closed_count + 1;
    end loop;

    perform public.record_cron_heartbeat('billing-close-due-periods', 1440, true, null, jsonb_build_object('closed_count', closed_count));
    return closed_count;
exception when others then
    perform public.record_cron_heartbeat('billing-close-due-periods', 1440, false, sqlerrm, jsonb_build_object('closed_count', closed_count));
    return closed_count;
end;
$function$;

comment on function public.close_due_billing_periods() is
    'Cierra periodos guardando bruto (list_total_usd), descuento (discount_amount_usd/discount_code) y neto; un neto 0 por descuento nace waived. Espejo de la regla: _shared/recurring-discount.ts.';

-- 7) Comprobante del periodo: líneas con el precio real y la línea del descuento.
create or replace function public.create_invoice_for_billing_period(p_period_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    period_row public.organization_billing_periods%rowtype;
    profile_row public.organization_billing_profiles%rowtype;
    seller jsonb;
    existing_id uuid;
    new_id uuid;
    v_country text;
    v_subtotal numeric(10,2);
    v_tax numeric(10,2);
    v_list_base numeric(10,2);
    v_lines jsonb;
begin
    if auth.role() <> 'service_role' then
        raise exception 'Solo service_role puede generar comprobantes de cobro.';
    end if;

    select id into existing_id
    from public.tax_documents
    where billing_period_id = p_period_id;
    if existing_id is not null then
        return existing_id;
    end if;

    select * into period_row
    from public.organization_billing_periods
    where id = p_period_id;
    if period_row.id is null then
        raise exception 'El período % no existe.', p_period_id;
    end if;

    select * into profile_row
    from public.organization_billing_profiles
    where organization_id = period_row.organization_id;
    if profile_row.organization_id is null then
        raise exception 'La organización % no tiene perfil de facturación; no se puede generar el comprobante.', period_row.organization_id;
    end if;

    select value into seller from public.billing_settings where key = 'invoice_seller';

    v_country := upper(coalesce(nullif(trim(profile_row.tax_id_country), ''), 'EC'));
    if v_country = 'EC' then
        v_subtotal := round(period_row.total_amount_usd / 1.15, 2);
        v_tax := round(period_row.total_amount_usd - v_subtotal, 2);
    else
        v_subtotal := period_row.total_amount_usd;
        v_tax := 0;
    end if;

    v_list_base := case
        when period_row.discount_amount_usd > 0 and period_row.list_total_usd is not null
            then round(period_row.list_total_usd - period_row.extras_amount_usd - period_row.whatsapp_extras_amount_usd, 2)
        else period_row.base_price_usd
    end;
    v_lines := jsonb_build_array(jsonb_build_object(
        'description', format('Plan %s', period_row.plan_code), 'quantity', 1,
        'unitPriceUsd', v_list_base, 'amountUsd', v_list_base, 'kind', 'charge'));
    if period_row.extra_leads > 0 then
        v_lines := v_lines || jsonb_build_object(
            'description', format('SQLs adicionales (%s)', period_row.extra_leads), 'quantity', period_row.extra_leads,
            'unitPriceUsd', period_row.extra_lead_price_usd, 'amountUsd', period_row.extras_amount_usd, 'kind', 'charge');
    end if;
    if period_row.extra_whatsapp_messages > 0 then
        v_lines := v_lines || jsonb_build_object(
            'description', format('WhatsApp adicional (%s)', period_row.extra_whatsapp_messages), 'quantity', period_row.extra_whatsapp_messages,
            'unitPriceUsd', period_row.extra_whatsapp_message_price_usd, 'amountUsd', period_row.whatsapp_extras_amount_usd, 'kind', 'charge');
    end if;
    if period_row.discount_amount_usd > 0 then
        v_lines := v_lines || jsonb_build_object(
            'description', format('Descuento %s', coalesce(period_row.discount_code, '')), 'quantity', 1,
            'unitPriceUsd', -period_row.discount_amount_usd, 'amountUsd', -period_row.discount_amount_usd, 'kind', 'discount');
    end if;

    insert into public.tax_documents (
        organization_id, billing_period_id, document_type, status,
        customer_tax_id, customer_tax_id_country, customer_name, customer_email, customer_address,
        concept, subtotal_usd, tax_usd, total_usd,
        due_date, period_start, period_end, seller_snapshot, line_items, metadata
    )
    values (
        period_row.organization_id, period_row.id, 'invoice', 'pending_issue',
        profile_row.tax_id, v_country,
        profile_row.razon_social, profile_row.billing_email, profile_row.direccion,
        format('Mensualidad SimpliaLeads - Plan %s', period_row.plan_code),
        v_subtotal, v_tax, period_row.total_amount_usd,
        period_row.period_end::date + 7, period_row.period_start::date, period_row.period_end::date,
        coalesce(seller, '{}'::jsonb),
        v_lines,
        jsonb_build_object('source', 'create_invoice_for_billing_period')
    )
    on conflict (billing_period_id) where billing_period_id is not null do nothing
    returning id into new_id;

    if new_id is null then
        select id into new_id from public.tax_documents where billing_period_id = p_period_id;
    end if;

    return new_id;
end;
$function$;

-- 8) Reescritura del historial: los negocios actuales quedan en $0 con el precio
--    real guardado. Primero se verifica que ningún documento esté emitido en el SRI.
do $migration$
declare
    v_prodeseg uuid;
    v_org record;
    v_code text;
    v_issued integer;
begin
    -- Base nueva (un entorno armado desde cero, docs/operacion/ENTORNO_DE_PRUEBAS.md §12):
    -- sin negocios no hay historial que reescribir ni códigos que asignar.
    if not exists (select 1 from public.organizations) then
        raise notice 'Base sin negocios: no hay historial que reescribir.';
        return;
    end if;

    select id into v_prodeseg from public.organizations where name = 'Prodeseg';
    if v_prodeseg is null then
        raise exception 'No se encontró la organización Prodeseg; se aborta la reescritura.';
    end if;

    select count(*) into v_issued
    from public.tax_documents
    where coalesce(nullif(trim(document_number), ''), nullif(trim(sri_authorization_number), '')) is not null
       or status in ('issued', 'sent');
    if v_issued > 0 then
        raise exception 'Hay % documento(s) ya emitidos en el SRI; no se reescribe el historial.', v_issued;
    end if;

    for v_org in select id from public.organizations loop
        v_code := case when v_org.id = v_prodeseg then 'PRODESEG4' else 'SIMPLIA100' end;
        perform public.apply_discount_to_organization(v_org.id, v_code, 'Asignado al crear los códigos internos (2026-10-26).');

        -- Mensualidades cerradas.
        update public.organization_billing_periods
        set list_total_usd = coalesce(list_total_usd, total_amount_usd),
            discount_amount_usd = coalesce(list_total_usd, total_amount_usd),
            discount_code = v_code,
            base_price_usd = 0,
            total_amount_usd = 0,
            payment_status = 'waived',
            paid_at = coalesce(paid_at, now()),
            payment_note = format('Descuento %s: sin costo.', v_code),
            plan_snapshot = coalesce(plan_snapshot, '{}'::jsonb) || jsonb_build_object(
                'original_amounts', jsonb_build_object('base_price_usd', base_price_usd, 'total_amount_usd', total_amount_usd, 'payment_status', payment_status),
                'discount_code', v_code)
        where organization_id = v_org.id and total_amount_usd > 0;

        -- Comprobantes de esas mensualidades.
        update public.tax_documents td
        set line_items = jsonb_build_array(
                jsonb_build_object('description', format('Plan %s', bp.plan_code), 'quantity', 1,
                    'unitPriceUsd', bp.list_total_usd, 'amountUsd', bp.list_total_usd, 'kind', 'charge'),
                jsonb_build_object('description', format('Descuento %s', v_code), 'quantity', 1,
                    'unitPriceUsd', -bp.list_total_usd, 'amountUsd', -bp.list_total_usd, 'kind', 'discount')),
            subtotal_usd = 0, tax_usd = 0, total_usd = 0,
            pdf_storage_path = null,
            metadata = coalesce(td.metadata, '{}'::jsonb) || jsonb_build_object(
                'original_amounts', jsonb_build_object('subtotal_usd', td.subtotal_usd, 'tax_usd', td.tax_usd, 'total_usd', td.total_usd))
        from public.organization_billing_periods bp
        where td.billing_period_id = bp.id and bp.organization_id = v_org.id and td.total_usd > 0;

        -- Pago inicial: checkout, pago y comprobante.
        update public.tax_documents td
        set metadata = coalesce(td.metadata, '{}'::jsonb) || jsonb_build_object(
                'discount', jsonb_build_object('code', v_code, 'list_total_usd', td.total_usd, 'discount_amount_usd', td.total_usd),
                'original_amounts', jsonb_build_object('subtotal_usd', td.subtotal_usd, 'tax_usd', td.tax_usd, 'total_usd', td.total_usd)),
            subtotal_usd = 0, tax_usd = 0, total_usd = 0,
            pdf_storage_path = null
        where td.organization_id = v_org.id and td.billing_period_id is null and td.total_usd > 0;

        update public.payment_intents pi
        set metadata = coalesce(pi.metadata, '{}'::jsonb) || jsonb_build_object(
                'discount_code', v_code,
                'original_amounts', jsonb_build_object('amount_subtotal_usd', pi.amount_subtotal_usd, 'tax_usd', pi.tax_usd, 'total_amount_usd', pi.total_amount_usd)),
            amount_subtotal_usd = 0, tax_usd = 0, total_amount_usd = 0
        where pi.organization_id = v_org.id and pi.total_amount_usd > 0;

        update public.checkout_intents ci
        set metadata = coalesce(ci.metadata, '{}'::jsonb) || jsonb_build_object(
                'list_total_usd', ci.total_amount_usd,
                'original_amounts', jsonb_build_object('amount_subtotal_usd', ci.amount_subtotal_usd, 'tax_usd', ci.tax_usd, 'total_amount_usd', ci.total_amount_usd)),
            discount_snapshot = coalesce(ci.discount_snapshot, '{}'::jsonb) || jsonb_build_object('code', v_code, 'amount_usd', ci.total_amount_usd),
            amount_subtotal_usd = 0, tax_usd = 0, total_amount_usd = 0
        where coalesce(ci.organization_id, ci.converted_organization_id) = v_org.id and ci.total_amount_usd > 0;
    end loop;
end;
$migration$;
