-- Recordatorio al asesor por los leads que siguen sin respuesta en «Leads por atender» (2026-12-24).
--
-- Decisión del dueño: un correo SOLO al asesor asignado (nunca a administradores ni a otros asesores) cuando un lead
-- de su bandeja lleva N horas DE SU TURNO sin que nadie le responda desde la app. N es una por negocio (1 a 72) y el
-- negocio elige con casillas de qué ORIGEN tienen que venir los leads. Un solo recordatorio por asignación.
--
-- Qué deja esta migración:
--   1. Los ajustes en `organization_notification_settings` (apagado por defecto) y la hora en que se encendió: el
--      reloj nunca cuenta desde antes, así que encenderlo no dispara recordatorios atrasados.
--   2. `lead_assignments.origin`: de dónde vino cada asignación. El disparador `lead_assignments_fill_origin` lo llena
--      desde `assigned_by` (admin / transfer / claim) y lo limpia cuando la fila pasa a ser OTRA asignación; los
--      llamadores de Deno ponen `assistant_handoff` y `followup_queue`, que `assigned_by` no distingue. Ninguna
--      firma de función SQL cambia. Las filas viejas quedan con `origin` nulo: `lead_assignment_effective_origin`
--      las lee por `assigned_by`, y `auto` (el reparto de la derivación) cuenta como «Derivado por el asistente».
--   3. `lead_attend_reminders`: un renglón por recordatorio (enviado, fallido u omitido), solo inserción.
--   4. `attend_reminder_candidates`: los leads que podrían tocar. Las horas DE TURNO las calcula la función
--      `lead-attend-reminder-sweep` con `_shared/attend-reminder.ts` (espejo de `weeklyShift.ts`).
--   5. Cambiar el recordatorio queda en Actividad (`organization_action_log`, acción `set_attend_reminder`).
--   6. El cron cada 15 min (minutos 11, 26, 41 y 56: residuo 1, el de la sonda liviana de proveedores).
--
-- Doc: docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md §«Recordatorio al asesor».

-- 1. Ajustes del negocio -------------------------------------------------------------------------------------
alter table public.organization_notification_settings
    add column if not exists attend_reminder_enabled boolean not null default false,
    add column if not exists attend_reminder_hours integer not null default 2,
    add column if not exists attend_reminder_origins text[] not null
        default array['assistant_handoff', 'followup_queue', 'admin', 'transfer']::text[],
    add column if not exists attend_reminder_enabled_at timestamptz;

alter table public.organization_notification_settings
    drop constraint if exists organization_notification_settings_attend_reminder_hours_check;
alter table public.organization_notification_settings
    add constraint organization_notification_settings_attend_reminder_hours_check
    check (attend_reminder_hours between 1 and 72);

alter table public.organization_notification_settings
    drop constraint if exists organization_notification_settings_attend_reminder_origins_check;
alter table public.organization_notification_settings
    add constraint organization_notification_settings_attend_reminder_origins_check
    check (attend_reminder_origins <@ array['assistant_handoff', 'followup_queue', 'admin', 'transfer', 'claim']::text[]);

comment on column public.organization_notification_settings.attend_reminder_enabled is
    'Recordatorio al asesor por leads sin respuesta en «Leads por atender». Lo lee lead-attend-reminder-sweep.';
comment on column public.organization_notification_settings.attend_reminder_hours is
    'Horas DEL TURNO del asesor (o de la agenda del negocio, o corridas si no hay ninguno) antes del recordatorio.';
comment on column public.organization_notification_settings.attend_reminder_origins is
    'Orígenes de la asignación que disparan el recordatorio (lead_assignments.origin).';
comment on column public.organization_notification_settings.attend_reminder_enabled_at is
    'Cuándo se encendió por última vez. El reloj de cada lead arranca en el más tardío entre su asignación y esto. Lo pone el disparador.';

-- La fecha de encendido la pone la base, no el navegador: nadie la mueve a mano.
create or replace function public.attend_reminder_track_enabled_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if not new.attend_reminder_enabled then
        new.attend_reminder_enabled_at := null;
    elsif tg_op = 'INSERT' or not coalesce(old.attend_reminder_enabled, false) then
        new.attend_reminder_enabled_at := now();
    else
        new.attend_reminder_enabled_at := coalesce(old.attend_reminder_enabled_at, now());
    end if;
    return new;
end;
$$;

drop trigger if exists attend_reminder_track_enabled_at on public.organization_notification_settings;
create trigger attend_reminder_track_enabled_at
before insert or update on public.organization_notification_settings
for each row execute function public.attend_reminder_track_enabled_at();

-- 2. De dónde vino cada asignación ----------------------------------------------------------------------------
alter table public.lead_assignments add column if not exists origin text;

alter table public.lead_assignments drop constraint if exists lead_assignments_origin_check;
alter table public.lead_assignments
    add constraint lead_assignments_origin_check
    check (origin is null or origin in ('assistant_handoff', 'followup_queue', 'admin', 'transfer', 'claim'));

comment on column public.lead_assignments.origin is
    'De dónde vino ESTA asignación: assistant_handoff, followup_queue, admin, transfer o claim. Nulo = fila vieja o reparto automático sin origen (cuenta como assistant_handoff, ver lead_assignment_effective_origin).';

-- Una fila de lead_assignments por conversación: reasignar o reabrir la reescribe. Si cambió la asignación (otra
-- fecha, otra persona, otro `assigned_by`, o se reabrió) y quien escribió no dijo el origen, el anterior ya no
-- vale: se vuelve a leer de `assigned_by`. `auto` queda nulo; quien sabe de dónde vino lo pone después.
create or replace function public.lead_assignments_fill_origin()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if tg_op = 'UPDATE'
       and new.origin is not distinct from old.origin
       and (new.assigned_at is distinct from old.assigned_at
            or new.assigned_user_id is distinct from old.assigned_user_id
            or new.assigned_by is distinct from old.assigned_by
            or (new.status = 'open' and old.status is distinct from 'open')) then
        new.origin := null;
    end if;
    if new.origin is null then
        new.origin := case new.assigned_by
            when 'admin' then 'admin'
            when 'transfer' then 'transfer'
            when 'claim' then 'claim'
            else null
        end;
    end if;
    return new;
end;
$$;

drop trigger if exists lead_assignments_fill_origin on public.lead_assignments;
create trigger lead_assignments_fill_origin
before insert or update on public.lead_assignments
for each row execute function public.lead_assignments_fill_origin();

-- Espejo de `effectiveAssignmentOrigin` (src/domain/assignment/attendReminder.ts).
create or replace function public.lead_assignment_effective_origin(p_origin text, p_assigned_by text)
returns text
language sql
immutable
set search_path = public
as $$
    select case
        when p_origin in ('assistant_handoff', 'followup_queue', 'admin', 'transfer', 'claim') then p_origin
        when p_assigned_by in ('admin', 'transfer', 'claim') then p_assigned_by
        else 'assistant_handoff'
    end
$$;

revoke all on function public.lead_assignment_effective_origin(text, text) from public, anon, authenticated;
grant execute on function public.lead_assignment_effective_origin(text, text) to service_role;

-- 3. Los recordatorios ---------------------------------------------------------------------------------------
-- Solo inserción. Es lo que evita un segundo recordatorio de la misma asignación: nunca se purga por antigüedad
-- (docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md). Borrar el contacto lo lleva en cascada con su asignación.
create table if not exists public.lead_attend_reminders (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    assignment_id uuid not null references public.lead_assignments(id) on delete cascade,
    -- La asignación es una fila por conversación que se reescribe: (assignment_id, assigned_at) es UNA asignación.
    assigned_at timestamptz not null,
    conversation_id text not null,
    advisor_user_id uuid references auth.users(id) on delete set null,
    origin text not null check (origin in ('assistant_handoff', 'followup_queue', 'admin', 'transfer', 'claim')),
    in_shift_hours numeric(8, 2) not null default 0,
    threshold_hours integer not null check (threshold_hours between 1 and 72),
    schedule_source text check (schedule_source in ('advisor', 'agenda', 'none')),
    status text not null check (status in ('sent', 'failed', 'skipped')),
    error text,
    sent_at timestamptz,
    created_at timestamptz not null default now()
);

comment on table public.lead_attend_reminders is
    'Recordatorios al asesor por leads sin respuesta en «Leads por atender» (lead-attend-reminder-sweep). Solo inserción; uno enviado u omitido por asignación, y hasta 3 intentos fallidos.';

-- Uno enviado (u omitido a propósito) por asignación. Un intento fallido no bloquea el siguiente barrido.
create unique index if not exists lead_attend_reminders_one_per_assignment
    on public.lead_attend_reminders (assignment_id, assigned_at)
    where status in ('sent', 'skipped');
create index if not exists lead_attend_reminders_assignment_idx
    on public.lead_attend_reminders (assignment_id, assigned_at);
create index if not exists lead_attend_reminders_org_created_idx
    on public.lead_attend_reminders (organization_id, created_at desc);

alter table public.lead_attend_reminders enable row level security;
revoke all on public.lead_attend_reminders from anon, authenticated;
grant select, insert on public.lead_attend_reminders to service_role;

-- 4. Los candidatos ------------------------------------------------------------------------------------------
-- Lo mismo que lista `leads_to_attend` (etiqueta viva tiene_dudas/gestion_humana, fuera del Historial, sin salida
-- desde esta asignación) con asesor activo y no Ausente, sin respuesta humana desde la asignación, de un origen que
-- el negocio marcó y sin recordatorio de esta asignación. Las horas de TURNO las cuenta la función: aquí solo se
-- descarta lo que ni en horas corridas llegó al plazo (el turno nunca suma más que el reloj).
-- Leads importados sin conversación (id negativo) no entran: nadie puede responderles desde la app.
create or replace function public.attend_reminder_candidates(p_limit integer default 200)
returns table (
    organization_id uuid,
    organization_name text,
    assignment_id uuid,
    assigned_at timestamptz,
    clock_started_at timestamptz,
    conversation_id text,
    advisor_user_id uuid,
    advisor_email text,
    advisor_name text,
    origin text,
    threshold_hours integer,
    timezone text,
    advisor_settings jsonb,
    agenda_weekly_hours jsonb,
    lead_name text,
    product text,
    contact_attributes jsonb,
    failed_attempts integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if coalesce(auth.role(), 'service_role') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    with enabled as (
        select ns.organization_id as org_id,
            ns.attend_reminder_hours as hours,
            ns.attend_reminder_origins as origins,
            ns.attend_reminder_enabled_at as enabled_since
        from public.organization_notification_settings ns
        where ns.attend_reminder_enabled
          and cardinality(ns.attend_reminder_origins) > 0
    ),
    open_rows as (
        select la.id as a_id,
            la.organization_id as a_org,
            la.conversation_id as a_conv,
            la.assigned_user_id as a_user,
            la.assigned_at as a_at,
            la.bre_project_id as a_project,
            la.product_value as a_product,
            public.lead_assignment_effective_origin(la.origin, la.assigned_by) as a_origin,
            greatest(la.assigned_at, coalesce(en.enabled_since, la.assigned_at)) as a_clock,
            en.hours as a_hours
        from enabled en
        join public.lead_assignments la on la.organization_id = en.org_id
        where la.status = 'open'
          and la.assigned_user_id is not null
          and la.conversation_id ~ '^[0-9]{1,18}$'
          and public.lead_assignment_effective_origin(la.origin, la.assigned_by) = any (en.origins)
          and greatest(la.assigned_at, coalesce(en.enabled_since, la.assigned_at)) <= now() - make_interval(hours => en.hours)
    ),
    waiting as (
        select o.*,
            cv.nombre_completo as cv_name,
            cv.contact_custom_attributes as cv_contact_attrs
        from open_rows o
        join cw.conversations_current_v2 cv
          on cv.organization_id = o.a_org
         and cv.chatwoot_conversation_id = (case when o.a_conv ~ '^[0-9]{1,18}$' then o.a_conv::bigint end)
         and cv.labels && array['tiene_dudas', 'gestion_humana']
        join public.organization_members m
          on m.organization_id = o.a_org and m.user_id = o.a_user and m.status = 'active'
        left join public.organization_member_lead_settings ms
          on ms.organization_id = o.a_org and ms.user_id = o.a_user
        where coalesce(ms.available, true)
          and not exists (
            select 1 from public.lead_history_entries e
            where e.organization_id = o.a_org and e.conversation_id = o.a_conv and e.returned_at is null
          )
          and not exists (
            select 1 from public.lead_attend_outcomes oc
            where oc.organization_id = o.a_org and oc.conversation_id = o.a_conv and oc.created_at >= o.a_at
          )
          and not exists (
            select 1 from public.lead_human_replies h
            where h.organization_id = o.a_org and h.conversation_id = o.a_conv and h.replied_at >= o.a_at
          )
          and not exists (
            select 1 from public.lead_attend_reminders r
            where r.assignment_id = o.a_id and r.assigned_at = o.a_at and r.status in ('sent', 'skipped')
          )
    )
    select w.a_org,
        org.name::text,
        w.a_id,
        w.a_at,
        w.a_clock,
        w.a_conv,
        w.a_user,
        up.email::text,
        coalesce(nullif(btrim(up.display_name), ''), up.email)::text,
        w.a_origin,
        w.a_hours,
        coalesce(nullif(btrim(agenda.tz), ''), 'America/Guayaquil'),
        (select to_jsonb(ms2) from public.organization_member_lead_settings ms2
          where ms2.organization_id = w.a_org and ms2.user_id = w.a_user),
        agenda.weekly_hours,
        coalesce(req.lead_name, nullif(btrim(w.cv_name), ''))::text,
        coalesce(nullif(btrim(w.a_product), ''), req.product)::text,
        w.cv_contact_attrs::jsonb,
        failed.attempts
    from waiting w
    join public.organizations org on org.id = w.a_org
    left join public.user_profiles up on up.id = w.a_user
    left join lateral (
        select ac.timezone as tz, ac.weekly_hours
        from bre.agenda_configs ac
        where ac.project_id = coalesce(w.a_project, (
            select p.id from bre.projects p
            where p.organization_id = w.a_org
            order by p.created_at asc
            limit 1
        ))
        limit 1
    ) agenda on true
    left join lateral (
        select
            (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
            r.state->'captures'->>'producto_interes' as product
        from public.qualification_requests r
        where r.organization_id = w.a_org and r.conversation_id = w.a_conv
        order by r.opened_at desc
        limit 1
    ) req on true
    cross join lateral (
        select count(*)::integer as attempts
        from public.lead_attend_reminders r
        where r.assignment_id = w.a_id and r.assigned_at = w.a_at and r.status = 'failed'
    ) failed
    where failed.attempts < 3
    order by w.a_clock asc
    limit greatest(least(coalesce(p_limit, 200), 500), 1);
end;
$$;

revoke all on function public.attend_reminder_candidates(integer) from public, anon, authenticated;
grant execute on function public.attend_reminder_candidates(integer) to service_role;

-- 5. Actividad -----------------------------------------------------------------------------------------------
-- El negocio guarda sus ajustes directo por PostgREST (la RLS deja solo a dueño y administrador); el registro lo
-- escribe la base para que ningún camino lo salte. Solo si cambió el recordatorio: guardar los correos no cuenta.
create or replace function public.log_attend_reminder_settings_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor uuid := auth.uid();
    v_role text;
    v_previous jsonb;
    v_next jsonb;
begin
    v_next := jsonb_build_object(
        'activo', new.attend_reminder_enabled,
        'horas', new.attend_reminder_hours,
        'origenes', to_jsonb(new.attend_reminder_origins)
    );
    if tg_op = 'UPDATE' then
        v_previous := jsonb_build_object(
            'activo', old.attend_reminder_enabled,
            'horas', old.attend_reminder_hours,
            'origenes', to_jsonb(old.attend_reminder_origins)
        );
        if v_previous = v_next then
            return null;
        end if;
    elsif v_next = jsonb_build_object(
        'activo', false,
        'horas', 2,
        'origenes', to_jsonb(array['assistant_handoff', 'followup_queue', 'admin', 'transfer']::text[])
    ) then
        -- Una fila nueva con los valores por defecto (se guardaron los correos por primera vez): nada que contar.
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
        new.organization_id, v_actor, v_role, 'dashboard', 'set_attend_reminder',
        'notification_settings', new.organization_id::text, v_previous, v_next, 'success'
    );
    return null;
end;
$$;

drop trigger if exists log_attend_reminder_settings_change on public.organization_notification_settings;
create trigger log_attend_reminder_settings_change
after insert or update on public.organization_notification_settings
for each row execute function public.log_attend_reminder_settings_change();

-- 6. El cron -------------------------------------------------------------------------------------------------
-- Cada 15 min en el residuo 1 mod 5 (11, 26, 41, 56). No queda residuo libre de jobs HTTP de 5 min (0 marketing,
-- 1 provider-status-chatwoot, 2 reconcile-chatwoot-inventory, 3 send-scheduled-reports, 4 campaign-dispatch-worker):
-- comparte minuto solo con provider-status-chatwoot, liviano, nunca con reconcile-chatwoot-inventory. La URL sale de Vault
-- y los encabezados de public.cron_service_headers(), como todo cron HTTP desde la Fase 4.
do $$
begin
    if exists (select 1 from cron.job where jobname = 'lead-attend-reminder-sweep') then
        perform cron.unschedule('lead-attend-reminder-sweep');
    end if;
end
$$;

select cron.schedule(
    'lead-attend-reminder-sweep',
    '11-59/15 * * * *',
    $command$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/lead-attend-reminder-sweep',
        headers := public.cron_service_headers(),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    ) as request_id;
$command$
);
