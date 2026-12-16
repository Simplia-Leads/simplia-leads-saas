-- Bandejas y aprobaciones, fase 9: inscribir un lead del Historial en el seguimiento automático
-- (docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md «Inscribir desde el Historial», docs/operacion/BANDEJAS_Y_APROBACIONES.md §5-§6).
--
-- Cuando un asesor resuelve un lead con «solicita información» o «interesado», puede pedir que el seguimiento
-- automático le escriba (los dos recordatorios de Campañas) mientras el lead sigue en el Historial. Si el lead responde,
-- vuelve al Listado y el asistente lo retoma; sin inscripción, vuelve a «Leads por atender» de su asesor.
--
-- Esta migración solo guarda la inscripción y reúne los datos para explicar si se puede. NO cambia
-- `claim_due_followups` ni el flujo de n8n (ver docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md: son un cambio aparte,
-- coordinado, que se enciende con `billing_settings.followup_enrollment.delivery_enabled`). Mientras esa llave esté
-- apagada, la pantalla explica la elegibilidad pero no deja inscribir.
--
-- Qué hace:
--   1. `public.followup_enrollments`: evidencia de cada inscripción (quién, cuándo, con qué elegibilidad y cómo
--      terminó: respondió, se canceló o venció). Solo la lee/escribe `lead-workflow-api` con `service_role`.
--   2. Disparador sobre `lead_history_entries`: cuando el lead sale del Historial, la inscripción se cierra
--      (`replied` si lo sacó el sistema porque respondió; `cancelled` si lo sacó una persona; `expired` si ya vencía).
--   3. `lead_workflow_enroll_followup`: inscribe (una sola vigente por lead).
--   4. `followup_enrollment_context`: lo que hace falta para explicar la elegibilidad, en una sola consulta.
--   5. La llave `billing_settings.followup_enrollment` (apagada).
--
-- Reproducible sobre una base vacía: una tabla nueva, funciones y una fila de configuración.

-- 1 ---------------------------------------------------------------------------------------------------------
create table if not exists public.followup_enrollments (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    conversation_id text not null check (conversation_id ~ '^[0-9]+$'),
    -- La entrada del Historial con la que se inscribió. Nula si esa entrada se borrara algún día.
    history_entry_id uuid references public.lead_history_entries(id) on delete set null,
    -- Solo estas dos etiquetas se inscriben: «desinteresado» no recibe recordatorios y cita/venta ya cerraron.
    exit_label text not null check (exit_label in ('solicita_informacion', 'interesado')),
    status text not null default 'active' check (status in ('active', 'replied', 'cancelled', 'expired')),
    -- Quién pulsó y a nombre de quién (el asesor dueño del lead si lo hizo un administrador o Simplia).
    enrolled_by uuid references auth.users(id) on delete set null,
    owner_user_id uuid references auth.users(id) on delete set null,
    on_behalf_of_user_id uuid references auth.users(id) on delete set null,
    channel_kind text,
    -- El reloj de los recordatorios corre desde el último mensaje del cliente; se guarda el que se usó.
    last_incoming_at timestamptz not null,
    -- Hasta cuándo, si responde, vuelve al Listado (24 h del último mensaje: el corte del traspaso).
    expires_at timestamptz not null,
    -- La explicación que vio quien inscribió (pasos y motivos), como evidencia. Nunca datos del cliente.
    eligibility jsonb not null default '{}'::jsonb check (jsonb_typeof(eligibility) = 'object'),
    ended_at timestamptz,
    end_reason text,
    created_at timestamptz not null default now()
);

-- Una sola inscripción vigente por lead. Parcial: las terminadas no cuentan, y todo `on conflict` sobre este índice
-- debe llevar el mismo predicado (42P10 si no).
create unique index if not exists followup_enrollments_one_active
    on public.followup_enrollments (organization_id, conversation_id)
    where status = 'active';
create index if not exists followup_enrollments_org_created_idx
    on public.followup_enrollments (organization_id, created_at desc);

comment on table public.followup_enrollments is
    'Leads del Historial que una persona inscribió en el seguimiento automático. Evidencia de gestión: nunca se purga por antigüedad. La escribe lead-workflow-api con service_role.';

alter table public.followup_enrollments enable row level security;
-- Sin políticas: se lee y se escribe por lead-workflow-api (service_role).
revoke all on table public.followup_enrollments from anon, authenticated;

-- 2 ---------------------------------------------------------------------------------------------------------
create or replace function public.close_followup_enrollment_on_history_return()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if old.returned_at is null and new.returned_at is not null then
        update public.followup_enrollments e
           set status = case
                   when new.returned_by is not null then 'cancelled'
                   when e.expires_at <= now() then 'expired'
                   else 'replied'
               end,
               ended_at = now(),
               end_reason = case
                   when new.returned_by is not null then 'returned_by_person'
                   when e.expires_at <= now() then 'expired'
                   else 'lead_replied'
               end
         where e.organization_id = new.organization_id
           and e.conversation_id = new.conversation_id
           and e.status = 'active';
    end if;
    return new;
end;
$$;

revoke all on function public.close_followup_enrollment_on_history_return() from public, anon, authenticated;

drop trigger if exists close_followup_enrollment_on_history_return on public.lead_history_entries;
create trigger close_followup_enrollment_on_history_return
after update of returned_at on public.lead_history_entries
for each row execute function public.close_followup_enrollment_on_history_return();

-- 3 ---------------------------------------------------------------------------------------------------------
-- Inscribe un lead que está en el Historial. Devuelve el id de la inscripción vigente (la que ya había, si la
-- había y no vencía). `expired` se escribe aquí cuando una vigente ya venció, para que no estorbe a la nueva.
create or replace function public.lead_workflow_enroll_followup(
    p_organization_id uuid,
    p_conversation_id text,
    p_exit_label text,
    p_enrolled_by uuid default null,
    p_owner_user_id uuid default null,
    p_on_behalf_of_user_id uuid default null,
    p_channel_kind text default null,
    p_last_incoming_at timestamptz default null,
    p_expires_at timestamptz default null,
    p_eligibility jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_entry uuid;
    v_id uuid;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_conversation is null or v_conversation !~ '^[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;
    if p_exit_label not in ('solicita_informacion', 'interesado') then
        raise exception using errcode = '22023', message = 'Esta etiqueta no se inscribe en el seguimiento automático.';
    end if;
    if p_last_incoming_at is null or p_expires_at is null then
        raise exception using errcode = '22023', message = 'Falta el último mensaje del cliente.';
    end if;

    select e.id into v_entry
      from public.lead_history_entries e
     where e.organization_id = p_organization_id
       and e.conversation_id = v_conversation
       and e.returned_at is null;
    if v_entry is null then
        raise exception using errcode = '22023', message = 'El lead no está en el Historial.';
    end if;

    update public.followup_enrollments f
       set status = 'expired', ended_at = now(), end_reason = 'expired'
     where f.organization_id = p_organization_id
       and f.conversation_id = v_conversation
       and f.status = 'active'
       and f.expires_at <= now();

    insert into public.followup_enrollments (
        organization_id, conversation_id, history_entry_id, exit_label, enrolled_by, owner_user_id,
        on_behalf_of_user_id, channel_kind, last_incoming_at, expires_at, eligibility
    ) values (
        p_organization_id, v_conversation, v_entry, p_exit_label, p_enrolled_by, p_owner_user_id,
        p_on_behalf_of_user_id, p_channel_kind, p_last_incoming_at, p_expires_at,
        case when jsonb_typeof(p_eligibility) = 'object' then p_eligibility else '{}'::jsonb end
    )
    on conflict (organization_id, conversation_id) where status = 'active' do nothing
    returning id into v_id;

    if v_id is null then
        select f.id into v_id
          from public.followup_enrollments f
         where f.organization_id = p_organization_id
           and f.conversation_id = v_conversation
           and f.status = 'active';
    end if;
    return v_id;
end;
$$;

revoke all on function public.lead_workflow_enroll_followup(uuid, text, text, uuid, uuid, uuid, text, timestamptz, timestamptz, jsonb)
    from public, anon, authenticated;
grant execute on function public.lead_workflow_enroll_followup(uuid, text, text, uuid, uuid, uuid, text, timestamptz, timestamptz, jsonb)
    to service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
-- Todo lo que `evaluateFollowupEligibility` necesita saber de una conversación, en una consulta. Devuelve siempre una
-- fila (con nulos si la conversación no existe en la base).
create or replace function public.followup_enrollment_context(p_organization_id uuid, p_conversation_id text)
returns table (
    channel_kind text,
    channel_bot_enabled boolean,
    last_incoming_at timestamptz,
    campaign_enabled boolean,
    enabled_at timestamptz,
    step_1_delay_minutes integer,
    step_2_delay_minutes integer,
    grace_minutes integer,
    quiet_recent_minutes integer,
    has_step_1_message boolean,
    has_step_2_message boolean,
    sent_keys text[],
    already_enrolled boolean,
    delivery_available boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_conversation text := nullif(btrim(coalesce(p_conversation_id, '')), '');
    v_conv_id bigint;
    v_inbox bigint;
    v_channel_type text;
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_conversation is null or v_conversation !~ '^[0-9]+$' then
        raise exception using errcode = '22023', message = 'Conversación inválida.';
    end if;
    v_conv_id := v_conversation::bigint;

    select cv.chatwoot_inbox_id into v_inbox
      from cw.conversations_current_v2 cv
     where cv.organization_id = p_organization_id and cv.chatwoot_conversation_id = v_conv_id;
    if v_inbox is not null then
        select i.channel_type into v_channel_type
          from cw.inboxes_v2 i
         where i.organization_id = p_organization_id and i.chatwoot_inbox_id = v_inbox;
    end if;

    return query
    select
        public.campaign_channel_kind(v_channel_type),
        -- Sin fila de ajuste = encendido (`organization_channel_bot_settings`).
        not exists (
            select 1 from public.organization_channel_bot_settings s
             where s.organization_id = p_organization_id and s.chatwoot_inbox_id = v_inbox and not s.bot_enabled
        ),
        (select max(m.created_at_chatwoot)
           from cw.messages_v2 m
          where m.organization_id = p_organization_id
            and m.chatwoot_conversation_id = v_conv_id
            and m.message_direction = 'incoming'
            and not coalesce(m.is_private, false)),
        coalesce(ocs.enabled, false),
        ocs.enabled_at,
        ocs.step_1_delay_minutes,
        ocs.step_2_delay_minutes,
        ocs.grace_minutes,
        ocs.quiet_recent_minutes,
        coalesce(btrim(ocs.step_1_message), '') <> '',
        coalesce(btrim(ocs.step_2_message), '') <> '',
        coalesce((select array_agg(distinct f.followup_key)
                    from public.n8n_followups_sent f
                   where f.organization_id = p_organization_id and f.conversation_id = v_conversation), array[]::text[]),
        exists (
            select 1 from public.followup_enrollments e
             where e.organization_id = p_organization_id and e.conversation_id = v_conversation
               and e.status = 'active' and e.expires_at > now()
        ),
        coalesce((select (bs.value ->> 'delivery_enabled')::boolean
                    from public.billing_settings bs where bs.key = 'followup_enrollment'), false)
    from (select 1) one
    left join public.organization_campaign_settings ocs on ocs.organization_id = p_organization_id;
end;
$$;

revoke all on function public.followup_enrollment_context(uuid, text) from public, anon, authenticated;
grant execute on function public.followup_enrollment_context(uuid, text) to service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
-- Apagada: el envío de recordatorios a un lead del Historial exige el cambio de `claim_due_followups` y del flujo de
-- n8n (docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md). Se enciende SOLO después de desplegar los dos.
insert into public.billing_settings (key, value, is_public)
values ('followup_enrollment', '{"delivery_enabled": false}'::jsonb, false)
on conflict (key) do nothing;
