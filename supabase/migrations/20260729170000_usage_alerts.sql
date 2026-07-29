-- Alertas de consumo 70/90/100% (SL-PMO-009 / Video 18): el cliente no
-- recibía ningún aviso de que se acercaba o superaba el cupo incluido de
-- SQLs calificados o mensajes de WhatsApp de su plan.
--
-- El 70% se resuelve solo in-app (src/domain/billing/usageAlerts.ts), sin
-- correo — enviar en los tres umbrales es el patrón que más genera fatiga de
-- notificaciones. Esta función encola correo SOLO en 90% y 100%, reutilizando
-- por completo el outbox y el envío ya construidos para dunning
-- (billing_notification_deliveries + send-billing-reminders + Resend +
-- idempotencia), en vez de levantar un sistema de notificación paralelo.
--
-- Se deja como una función NUEVA y separada de enqueue_billing_dunning_events
-- (que ya tiene 1157 líneas) en vez de insertarle otro loop, para no arriesgar
-- la lógica de cobranza existente al tocar ese archivo.
create or replace function public.enqueue_usage_alerts(
    p_now timestamptz default now(),
    p_dry_run boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    features jsonb := coalesce((select value from public.billing_settings where key = 'billing_collection_features'), '{}'::jsonb);
    notifications_enabled boolean;
    rec record;
    threshold_pct integer;
    used_count integer;
    included_count integer;
    event_code text;
    template_code text;
    recipient_email text;
    fallback_email text;
    candidate_count integer := 0;
    queued_count integer := 0;
    inserted_id uuid;
begin
    notifications_enabled := coalesce((features ->> 'notifications_enabled')::boolean, false);

    for rec in
        select
            s.organization_id,
            s.current_period_start,
            s.next_renewal_at,
            p.included_qualified_leads,
            p.included_whatsapp_messages,
            coalesce(bp.billing_email, owner.email) as email,
            owner.email as owner_email
        from public.organization_subscriptions s
        join public.subscription_plans p on p.id = s.plan_id
        left join public.organization_billing_profiles bp on bp.organization_id = s.organization_id
        left join lateral (
            select up.email
            from public.organization_members om
            join public.user_profiles up on up.id = om.user_id
            where om.organization_id = s.organization_id
              and om.role = 'company_owner'
              and om.status = 'active'
            order by om.created_at
            limit 1
        ) owner on true
        where s.status = 'active'
    loop
        recipient_email := nullif(trim(coalesce(rec.email, '')), '');
        fallback_email := nullif(trim(coalesce(rec.owner_email, '')), '');
        if recipient_email is null then
            continue;
        end if;

        -- SQLs calificados del período en curso.
        used_count := (
            select count(*)::integer
            from public.billing_qualified_leads bql
            where bql.organization_id = rec.organization_id
              and bql.first_qualified_at >= rec.current_period_start
              and bql.first_qualified_at < rec.next_renewal_at
        );
        included_count := coalesce(rec.included_qualified_leads, 0);
        if included_count > 0 then
            threshold_pct := null;
            if used_count * 100 >= included_count * 100 then
                threshold_pct := 100;
            elsif used_count * 100 >= included_count * 90 then
                threshold_pct := 90;
            end if;
            if threshold_pct is not null then
                candidate_count := candidate_count + 1;
                event_code := format('usage_alert_leads_%s', threshold_pct);
                template_code := case threshold_pct when 100 then 'CON-02' else 'CON-01' end;
                if not p_dry_run and notifications_enabled then
                    insert into public.billing_notification_deliveries (
                        organization_id, cycle_due_at, event_code, template_code,
                        recipient_email, fallback_email, recipient_source, scheduled_for,
                        idempotency_key, payload
                    )
                    values (
                        rec.organization_id, rec.next_renewal_at, event_code, template_code,
                        recipient_email, fallback_email,
                        case when rec.email = rec.owner_email then 'company_owner' else 'billing_profile' end,
                        p_now,
                        format('usage/%s/%s/leads/%s/%s', rec.organization_id, rec.current_period_start::date, threshold_pct, lower(recipient_email)),
                        jsonb_build_object(
                            'resource', 'qualified_leads',
                            'threshold_pct', threshold_pct,
                            'used_count', used_count,
                            'included_count', included_count
                        )
                    )
                    on conflict (idempotency_key) do nothing
                    returning id into inserted_id;
                    if inserted_id is not null then
                        queued_count := queued_count + 1;
                    end if;
                end if;
            end if;
        end if;

        -- Mensajes de WhatsApp del período en curso.
        used_count := public.count_whatsapp_messages(
            rec.organization_id, rec.current_period_start, least(rec.next_renewal_at, p_now)
        );
        included_count := coalesce(rec.included_whatsapp_messages, 0);
        if included_count > 0 then
            threshold_pct := null;
            if used_count * 100 >= included_count * 100 then
                threshold_pct := 100;
            elsif used_count * 100 >= included_count * 90 then
                threshold_pct := 90;
            end if;
            if threshold_pct is not null then
                candidate_count := candidate_count + 1;
                event_code := format('usage_alert_whatsapp_%s', threshold_pct);
                template_code := case threshold_pct when 100 then 'CON-04' else 'CON-03' end;
                if not p_dry_run and notifications_enabled then
                    insert into public.billing_notification_deliveries (
                        organization_id, cycle_due_at, event_code, template_code,
                        recipient_email, fallback_email, recipient_source, scheduled_for,
                        idempotency_key, payload
                    )
                    values (
                        rec.organization_id, rec.next_renewal_at, event_code, template_code,
                        recipient_email, fallback_email,
                        case when rec.email = rec.owner_email then 'company_owner' else 'billing_profile' end,
                        p_now,
                        format('usage/%s/%s/whatsapp/%s/%s', rec.organization_id, rec.current_period_start::date, threshold_pct, lower(recipient_email)),
                        jsonb_build_object(
                            'resource', 'whatsapp_messages',
                            'threshold_pct', threshold_pct,
                            'used_count', used_count,
                            'included_count', included_count
                        )
                    )
                    on conflict (idempotency_key) do nothing
                    returning id into inserted_id;
                    if inserted_id is not null then
                        queued_count := queued_count + 1;
                    end if;
                end if;
            end if;
        end if;
    end loop;

    return jsonb_build_object(
        'ok', true,
        'dryRun', p_dry_run,
        'notificationsEnabled', notifications_enabled,
        'candidateCount', candidate_count,
        'queuedCount', queued_count,
        'evaluatedAt', p_now
    );
end;
$$;

revoke all on function public.enqueue_usage_alerts(timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.enqueue_usage_alerts(timestamptz, boolean) to service_role;
