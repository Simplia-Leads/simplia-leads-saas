-- Aviso por correo al asesor cuando un administrador le envía un lead (pedido del dueño, 2026-12-26;
-- docs/operacion/BANDEJAS_Y_APROBACIONES.md §5 «Avisarle por correo»).
--
-- Qué agrega:
--   1. organization_notification_settings.notify_advisor_on_assignment: si la casilla «Avisarle por correo» viene
--      marcada al enviar un lead a un asesor (Enviar a un asesor, Enviar a otro asesor, el reparto al aprobar una
--      ausencia). Encendido por defecto. El que envía puede desmarcarla cada vez; el asesor que pide un lead él mismo
--      nunca recibe correo.
--   2. Su cambio queda en Actividad (`set_advisor_assignment_notice`), escrito por la base como el recordatorio.
--   3. public.lead_notice_context(org, asesor, conversaciones): lo que necesita un correo al asesor, al enviarle un
--      lead y en el recordatorio: el ajuste, el nombre del negocio, el asesor (solo si está activo) con su correo y,
--      por lead, su nombre, el producto, los atributos del contacto (la marca de prueba silenciosa) y la ventana de
--      respuesta con la misma regla de canales que Campañas (campaign_channel_*). Solo service_role.
--
-- Reproducible sobre una base vacía: una columna con default, una función y un disparador.

-- 1 ---------------------------------------------------------------------------------------------------------
alter table public.organization_notification_settings
    add column if not exists notify_advisor_on_assignment boolean not null default true;

comment on column public.organization_notification_settings.notify_advisor_on_assignment is
    'Si «Avisarle por correo» viene marcada al enviar un lead a un asesor. Quien envía la puede cambiar cada vez.';

-- 2 ---------------------------------------------------------------------------------------------------------
create or replace function public.log_advisor_assignment_notice_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor uuid := auth.uid();
    v_role text;
begin
    if tg_op = 'UPDATE' then
        if old.notify_advisor_on_assignment is not distinct from new.notify_advisor_on_assignment then
            return null;
        end if;
    elsif new.notify_advisor_on_assignment then
        -- Una fila nueva con el valor por defecto (se guardaron los correos por primera vez): nada que registrar.
        return null;
    end if;

    if v_actor is not null then
        select m.role::text into v_role
          from public.organization_members m
         where m.organization_id = new.organization_id and m.user_id = v_actor and m.status = 'active';
        if v_role is null and public.check_is_platform_admin() then
            v_role := 'platform_admin';
        end if;
    end if;

    insert into public.organization_action_log (
        organization_id, actor_user_id, actor_role, source, action,
        resource_type, resource_id, previous_value, new_value, result
    )
    values (
        new.organization_id, v_actor, v_role, 'dashboard', 'set_advisor_assignment_notice',
        'notification_settings', new.organization_id::text,
        case when tg_op = 'UPDATE' then jsonb_build_object('marcada', old.notify_advisor_on_assignment) end,
        jsonb_build_object('marcada', new.notify_advisor_on_assignment),
        'success'
    );
    return null;
end;
$$;

revoke all on function public.log_advisor_assignment_notice_change() from public, anon, authenticated;

drop trigger if exists log_advisor_assignment_notice_change on public.organization_notification_settings;
create trigger log_advisor_assignment_notice_change
after insert or update on public.organization_notification_settings
for each row execute function public.log_advisor_assignment_notice_change();

-- 3 ---------------------------------------------------------------------------------------------------------
-- Un solo jsonb: lo lee una función Deno con un parser puro (`_shared/lead-assigned-notice.ts`).
--   { notifyDefault, organizationName, advisor: {userId, email, name} | null,
--     leads: [{conversationId, leadName, product, contactAttributes, channelKind, lastIncomingAt, windowHours}] }
-- `windowHours` null = el canal no cierra (Telegram) o no aplica (sitio web): el correo no dice nada de la ventana.
create or replace function public.lead_notice_context(
    p_organization_id uuid,
    p_advisor_user_id uuid,
    p_conversation_ids text[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_result jsonb;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    select jsonb_build_object(
        'notifyDefault', coalesce((
            select ns.notify_advisor_on_assignment
            from public.organization_notification_settings ns
            where ns.organization_id = p_organization_id
        ), true),
        'organizationName', (select o.name::text from public.organizations o where o.id = p_organization_id),
        'advisor', (
            select jsonb_build_object(
                'userId', m.user_id,
                'email', up.email,
                'name', coalesce(nullif(btrim(up.display_name), ''), up.email)
            )
            from public.organization_members m
            join public.user_profiles up on up.id = m.user_id
            where m.organization_id = p_organization_id
              and m.user_id = p_advisor_user_id
              and m.status = 'active'
        ),
        'leads', coalesce((
            select jsonb_agg(jsonb_build_object(
                'conversationId', ids.conv_id,
                'leadName', coalesce(req.lead_name, nullif(btrim(cv.nombre_completo), '')),
                'product', coalesce(nullif(btrim(la.product_value), ''), req.product),
                'contactAttributes', coalesce(cv.contact_custom_attributes, '{}'::jsonb),
                'channelKind', public.campaign_channel_kind(cv.channel_type),
                'lastIncomingAt', incoming.last_at,
                'windowHours', public.campaign_channel_window_hours(public.campaign_channel_kind(cv.channel_type))
            ) order by ids.ord)
            from unnest(coalesce(p_conversation_ids, array[]::text[])) with ordinality as ids(conv_id, ord)
            join cw.conversations_current_v2 cv
              on cv.organization_id = p_organization_id
             and ids.conv_id ~ '^[0-9]{1,18}$'
             and cv.chatwoot_conversation_id = ids.conv_id::bigint
            left join lateral (
                select la2.product_value
                from public.lead_assignments la2
                where la2.organization_id = p_organization_id
                  and la2.conversation_id = ids.conv_id
                  and la2.status = 'open'
                order by la2.assigned_at desc nulls last
                limit 1
            ) la on true
            left join lateral (
                select max(m.created_at_chatwoot) as last_at
                from cw.messages_v2 m
                where m.organization_id = p_organization_id
                  and m.chatwoot_conversation_id = cv.chatwoot_conversation_id
                  and m.message_direction = 'incoming'
                  and coalesce(m.is_private, false) = false
            ) incoming on true
            left join lateral (
                select
                    (select v.field_value #>> '{}' from public.lead_request_values v
                      where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
                    r.state->'captures'->>'producto_interes' as product
                from public.qualification_requests r
                where r.organization_id = p_organization_id and r.conversation_id = ids.conv_id
                order by r.opened_at desc
                limit 1
            ) req on true
        ), '[]'::jsonb)
    )
    into v_result;

    return v_result;
end;
$$;

revoke all on function public.lead_notice_context(uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.lead_notice_context(uuid, uuid, text[]) to service_role;
