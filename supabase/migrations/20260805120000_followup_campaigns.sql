-- Módulo Campañas (/campanas) — submódulo "Campañas Activas de Seguimiento"
-- (docs/outbound/Documentacion_Modulo_Outbound_SimpliaLeads_v2.md, spec v0.2).
--
-- Reemplaza el flujo de n8n pre-SaaS "Campañas follow up 20 min - 3h", que era de
-- un solo negocio (Quski Oro) con URL de Chatwoot, textos y etapas del embudo
-- escritos a mano dentro de los nodos.
--
-- La decisión de arquitectura que sostiene todo lo demás: **Postgres decide a
-- quién toca escribirle ahora y n8n solo envía**. El flujo viejo traía a n8n
-- todas las conversaciones vivas de las últimas 24 h y las recorría de una en
-- una (splitInBatches de 1, ~6 llamadas por lead). Con 500 negocios eso son
-- decenas de miles de items por ejecución cada 5 minutos: imposible. Aquí
-- claim_due_followups() devuelve SOLO lo que vence en este tick, ya resuelto con
-- la URL, el token y el texto del mensaje, con un tope duro de filas.
--
-- La garantía de "como máximo un envío" NO depende de que haya una sola
-- ejecución viva: es el índice único de n8n_followups_sent + INSERT ... ON
-- CONFLICT DO NOTHING. Dos ejecuciones simultáneas pueden reclamar en paralelo y
-- solo una gana la fila; la otra recibe 0 filas y no envía nada. Por eso el
-- sistema escala corriendo MÁS ejecuciones si algún día un tick no da abasto.

-- =============================================================================
-- 1. Configuración por negocio
-- =============================================================================
-- Va en `public` y no en `bre` a propósito: es un módulo del producto con su
-- propia entrada de menú, no parte del onboarding del bot. Mismo patrón y misma
-- RLS que public.organization_notification_settings (20260723150000).
create table if not exists public.organization_campaign_settings (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    enabled boolean not null default false,

    -- Paso 1 y paso 2: mensajes reales al lead.
    step_1_delay_minutes integer not null default 20,
    step_1_message text,
    step_2_delay_minutes integer not null default 180,
    step_2_message text,

    -- Traspaso a seguimiento humano: NO manda mensaje, solo etiqueta la
    -- conversación y mueve la etapa, para que un vendedor la retome.
    handoff_enabled boolean not null default true,
    handoff_delay_minutes integer not null default 960,

    -- Cuánto tiempo sigue siendo válido enviar un paso que venció (si la
    -- ejecución se retrasó o el flujo estuvo apagado). Fuera de la ventana no se
    -- manda: un seguimiento de "hace 20 minutos" que llega 3 horas tarde es peor
    -- que no mandarlo.
    grace_minutes integer not null default 10,

    -- Anti-"vum": no escribirle a alguien que acaba de escribir, porque
    -- probablemente sigue en la conversación con el bot.
    quiet_recent_minutes integer not null default 15,

    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    -- La validación de verdad vive aquí, no solo en la UI.
    constraint organization_campaign_settings_step_order check (
        step_1_delay_minutes >= 5
        and step_1_delay_minutes < step_2_delay_minutes
        and step_2_delay_minutes < handoff_delay_minutes
    ),
    -- Tope de 20 h para no rozar el corte de 24 h de WhatsApp: el paso más
    -- tardío tiene que caber holgadamente dentro de la ventana de atención.
    constraint organization_campaign_settings_handoff_cap check (handoff_delay_minutes <= 1200),
    constraint organization_campaign_settings_grace check (grace_minutes between 5 and 60),
    constraint organization_campaign_settings_quiet check (quiet_recent_minutes between 0 and 120),
    -- La espera anti-interrupción tiene que ser MENOR que el primer recordatorio.
    -- Si no, las dos condiciones se excluyen —"han pasado al menos 5 minutos"
    -- contra "no escribas antes de 15"— y la campaña no envía nunca nada, sin
    -- error y sin aviso: el negocio la ve activa y se pregunta por qué no pasa
    -- nada. Los valores por defecto (20 y 15) ya la cumplen.
    constraint organization_campaign_settings_quiet_before_step_1
        check (quiet_recent_minutes < step_1_delay_minutes)
);

-- `create table if not exists` NO aplica constraints nuevos a una tabla que ya
-- existe: los ignora en silencio. Cualquier restricción añadida después de la
-- primera ejecución tiene que ir aquí abajo, o la migración parecerá aplicada y
-- no lo estará (pasó con esta misma el 2026-08-05).
do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'organization_campaign_settings_quiet_before_step_1'
    ) then
        alter table public.organization_campaign_settings
            add constraint organization_campaign_settings_quiet_before_step_1
            check (quiet_recent_minutes < step_1_delay_minutes);
    end if;
end$$;

comment on table public.organization_campaign_settings is
    'Campañas activas de seguimiento por negocio (/campanas). Runtime puro: NO pasa por bre.prompt_versions ni por publicar/restaurar, igual que el kill switch y el horario de atención.';

drop trigger if exists update_organization_campaign_settings_updated_at on public.organization_campaign_settings;
create trigger update_organization_campaign_settings_updated_at
before update on public.organization_campaign_settings
for each row execute function public.update_updated_at();

alter table public.organization_campaign_settings enable row level security;

drop policy if exists organization_campaign_settings_member_read on public.organization_campaign_settings;
create policy organization_campaign_settings_member_read
on public.organization_campaign_settings
for select
to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- El candado de plan (SL-PMO-011: las campañas son de plan pagado) va DENTRO de
-- la policy, no en una Edge Function. Motivo: el negocio escribe esta tabla
-- directamente por PostgREST —mismo patrón que organization_notification_settings—
-- así que un candado que viviera solo en la UI se saltaría desde las
-- herramientas de desarrollo. Este no se puede saltar por ninguna vía de
-- cliente. Es el segundo de tres: el overlay de la UI avisa, esta policy impide
-- guardar, y claim_due_followups vuelve a comprobar el plan antes de enviar.
drop policy if exists organization_campaign_settings_admin_insert on public.organization_campaign_settings;
create policy organization_campaign_settings_admin_insert
on public.organization_campaign_settings
for insert
to authenticated
with check (
    public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
    and public.organization_plan_tier(organization_id) = 'paid'
);

drop policy if exists organization_campaign_settings_admin_update on public.organization_campaign_settings;
create policy organization_campaign_settings_admin_update
on public.organization_campaign_settings
for update
to authenticated
using (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]))
with check (
    public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[])
    and public.organization_plan_tier(organization_id) = 'paid'
);

-- Auditoría. El resto del producto la escribe desde onboarding-bre-api, pero
-- aquí no hay Edge Function de por medio, así que la pone la propia base: si la
-- escritura ocurre, el registro existe, sin depender de que un cliente se
-- acuerde de mandarlo.
create or replace function public.log_campaign_settings_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_project_id uuid;
begin
    select id into v_project_id
    from bre.projects
    where organization_id = new.organization_id
    order by created_at asc
    limit 1;

    if v_project_id is null then
        return new;
    end if;

    insert into bre.audit_logs (project_id, actor_id, actor_type, action, entity_type, entity_id, payload)
    values (
        v_project_id,
        auth.uid(),
        case when auth.uid() is null then 'system' else 'user' end,
        'campaign_settings_updated',
        'organization',
        new.organization_id::text,
        jsonb_build_object(
            'enabled', new.enabled,
            'step_1_delay_minutes', new.step_1_delay_minutes,
            'step_2_delay_minutes', new.step_2_delay_minutes,
            'handoff_enabled', new.handoff_enabled,
            'handoff_delay_minutes', new.handoff_delay_minutes,
            'grace_minutes', new.grace_minutes,
            'quiet_recent_minutes', new.quiet_recent_minutes,
            -- Se guarda la longitud, no el texto: el registro sirve para saber
            -- QUE cambió el mensaje, no para duplicar su contenido en cada edición.
            'step_1_message_length', length(coalesce(new.step_1_message, '')),
            'step_2_message_length', length(coalesce(new.step_2_message, ''))
        )
    );
    return new;
end;
$function$;

drop trigger if exists log_organization_campaign_settings_change on public.organization_campaign_settings;
create trigger log_organization_campaign_settings_change
after insert or update on public.organization_campaign_settings
for each row execute function public.log_campaign_settings_change();

-- Supabase concede por defecto todo el DML a anon/authenticated en `public`, así
-- que un GRANT aditivo dejaría DELETE puesto (y a anon entero). La RLS ya lo
-- tapa, pero el permiso no debe existir: nadie borra la configuración de
-- campañas de un negocio desde el navegador.
revoke all on public.organization_campaign_settings from anon, authenticated;
grant select, insert, update on public.organization_campaign_settings to authenticated;
grant all on public.organization_campaign_settings to service_role;

-- =============================================================================
-- 2. Bitácora de envíos: public.n8n_followups_sent
-- =============================================================================
-- La tabla ya existía con la forma correcta (un evento por envío) y 0 filas.
-- Lo que faltaba: estado del reclamo y una RLS que no deje al propio negocio
-- reescribir su auditoría.
alter table public.n8n_followups_sent
    add column if not exists status text not null default 'sent',
    add column if not exists skip_reason text,
    add column if not exists error_message text;

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'n8n_followups_sent_status_check'
    ) then
        alter table public.n8n_followups_sent
            add constraint n8n_followups_sent_status_check
            check (status in ('claimed', 'sent', 'skipped', 'failed'));
    end if;
end$$;

comment on column public.n8n_followups_sent.status is
    'claimed = reclamado por una ejecución, aún sin enviar. sent = entregado a Chatwoot. skipped = el lead dejó de ser elegible entre el reclamo y el envío (lo tomó un humano, o ya cerró). failed = el envío falló; la fila se borra para que reintente dentro de la ventana de gracia.';

-- El índice único (organization_id, bre_project_id, conversation_id,
-- followup_key) ya existe y es LA garantía de no duplicar. Solo sirve si sus
-- tres primeras columnas no pueden ser NULL: en un índice único, dos NULL nunca
-- colisionan, así que una fila sin organización se podría insertar infinitas
-- veces. La tabla está vacía, así que endurecerlo es gratis.
alter table public.n8n_followups_sent
    alter column organization_id set not null,
    alter column bre_project_id set not null;

-- Historial de /campanas: "los últimos envíos de este negocio".
create index if not exists n8n_followups_sent_organization_sent_idx
    on public.n8n_followups_sent (organization_id, sent_at desc);

-- La RLS anterior era `for all` con `organization_id is null or ...`: un
-- company_admin podía BORRAR o inventar sus propios registros de envío (es
-- decir, su propia auditoría), y cualquier fila sin organización quedaba visible
-- para todo usuario autenticado. Se restringe a lectura; escribe solo n8n
-- (conexión directa) y service_role.
drop policy if exists organization_member_access on public.n8n_followups_sent;
drop policy if exists n8n_followups_sent_member_read on public.n8n_followups_sent;
create policy n8n_followups_sent_member_read
on public.n8n_followups_sent
for select
to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- `anon` arrastraba INSERT/UPDATE/DELETE desde la creación de la tabla. Hoy no
-- es explotable porque no tiene ninguna policy y RLS deniega por defecto, pero
-- es un permiso esperando a que alguien añada una policy permisiva. Se quita.
revoke all on public.n8n_followups_sent from anon;
revoke insert, update, delete on public.n8n_followups_sent from authenticated;
grant select on public.n8n_followups_sent to authenticated;
grant all on public.n8n_followups_sent to service_role;

alter table public.n8n_followups_sent enable row level security;

-- El corte de 24 h de claim_due_followups es un filtro por created_at sobre la
-- tabla más caliente del sistema. La DISTINCT ON por conversación ya está
-- cubierta por idx_n8n_chat_histories_session_created.
create index if not exists n8n_chat_histories_created_at_idx
    on public.n8n_chat_histories (created_at desc);

-- =============================================================================
-- 3. Horario de atención, evaluado en SQL
-- =============================================================================
-- Tercera implementación de la misma regla: ya existe en el nodo Code
-- `activation schedule` de n8n y en computeServiceHoursLiveStatus()
-- (src/features/settings/domain/botSettings.ts). Se replica aquí porque
-- claim_due_followups tiene que filtrar por horario DENTRO de la query, no
-- traerse los leads y descartarlos después.
--
-- Es exactamente la clase de duplicación que ya rompió este proyecto (ver
-- N8N_WORKFLOW.md §9.1), así que se mantiene deliberadamente idéntica al nodo de
-- n8n, incluidos sus dos casos de borde:
--   * sin fila en bre.service_hours => el bot no aplica NINGUNA restricción
--   * rango que cruza medianoche (18:00 -> 09:00) => se evalúa como unión
-- y hay un test que compara ambas implementaciones caso por caso.
create or replace function public.service_hours_open_at(
    p_project_id uuid,
    p_at timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
    v_row bre.service_hours%rowtype;
    v_local timestamp;
    v_dow integer;
    v_minutes integer;
    v_enabled boolean;
    v_start time;
    v_end time;
    v_start_minutes integer;
    v_end_minutes integer;
begin
    select * into v_row from bre.service_hours where project_id = p_project_id;

    -- Igual que `if (!serviceHours.configured) return allow: true` en n8n.
    if not found then
        return true;
    end if;

    v_local := p_at at time zone coalesce(nullif(btrim(v_row.timezone), ''), 'America/Guayaquil');
    v_dow := extract(dow from v_local)::integer; -- 0 = domingo
    v_minutes := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;

    case v_dow
        when 0 then v_enabled := v_row.sunday_enabled;    v_start := v_row.sunday_start;    v_end := v_row.sunday_end;
        when 1 then v_enabled := v_row.monday_enabled;    v_start := v_row.monday_start;    v_end := v_row.monday_end;
        when 2 then v_enabled := v_row.tuesday_enabled;   v_start := v_row.tuesday_start;   v_end := v_row.tuesday_end;
        when 3 then v_enabled := v_row.wednesday_enabled; v_start := v_row.wednesday_start; v_end := v_row.wednesday_end;
        when 4 then v_enabled := v_row.thursday_enabled;  v_start := v_row.thursday_start;  v_end := v_row.thursday_end;
        when 5 then v_enabled := v_row.friday_enabled;    v_start := v_row.friday_start;    v_end := v_row.friday_end;
        else        v_enabled := v_row.saturday_enabled;  v_start := v_row.saturday_start;  v_end := v_row.saturday_end;
    end case;

    if not coalesce(v_enabled, false) or v_start is null or v_end is null then
        return false;
    end if;

    v_start_minutes := extract(hour from v_start)::integer * 60 + extract(minute from v_start)::integer;
    v_end_minutes := extract(hour from v_end)::integer * 60 + extract(minute from v_end)::integer;

    if v_start_minutes <= v_end_minutes then
        return v_minutes >= v_start_minutes and v_minutes < v_end_minutes;
    end if;

    return v_minutes >= v_start_minutes or v_minutes < v_end_minutes;
end;
$function$;

comment on function public.service_hours_open_at(uuid, timestamptz) is
    'Espejo en SQL del nodo Code "activation schedule" de n8n y de computeServiceHoursLiveStatus(). Sin fila en bre.service_hours devuelve true (el negocio nunca configuró horario = sin restricción). Si las tres implementaciones divergen, el bot y las campañas dejan de coincidir con lo que muestra la UI.';

grant execute on function public.service_hours_open_at(uuid, timestamptz) to service_role;

-- =============================================================================
-- 4. El corazón: reclamar los seguimientos que vencen ahora
-- =============================================================================
create or replace function public.claim_due_followups(p_limit integer default 200)
returns table (
    followup_id uuid,
    organization_id uuid,
    bre_project_id uuid,
    conversation_id text,
    followup_key text,
    message text,
    channel text,
    url_chatwoot text,
    chatwoot_api_token text
)
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
-- Los parámetros OUT de esta función (organization_id, conversation_id,
-- followup_key, channel, message) se llaman igual que columnas reales, y en el
-- ON CONFLICT y en el RETURNING PL/pgSQL no sabe a cuál te refieres: aborta con
-- "column reference is ambiguous". Aquí siempre queremos la columna — los OUT
-- solo definen la forma del resultado, nunca se leen dentro.
#variable_conflict use_column
declare
    v_now timestamptz := now();
    v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 1000);
begin
    -- Mismo guard que public.organization_plan_tier: la rama `auth.role() is
    -- null` es la que permite llamarla desde la conexión Postgres directa de
    -- n8n, que no tiene sesión de PostgREST. Ningún usuario autenticado puede
    -- invocarla: reclamaría envíos de su propio negocio a discreción.
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'claim_due_followups is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    return query
    with businesses as (
        -- Un negocio = una organización = un proyecto BRE. Cuando hay más de
        -- uno se toma el más antiguo, exactamente igual que el nodo
        -- "Resolve Business" de los dos workflows del bot.
        select distinct on (ocs.organization_id)
            ocs.organization_id,
            p.id as project_id,
            ocs.step_1_delay_minutes,
            ocs.step_1_message,
            ocs.step_2_delay_minutes,
            ocs.step_2_message,
            ocs.handoff_enabled,
            ocs.handoff_delay_minutes,
            ocs.grace_minutes,
            ocs.quiet_recent_minutes,
            rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/')
                || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot,
            public.get_organization_secret(ocs.organization_id, 'chatwoot_api_token') as chatwoot_api_token
        from public.organization_campaign_settings ocs
        join bre.projects p on p.organization_id = ocs.organization_id
        join public.organization_chatwoot_accounts oca on oca.organization_id = ocs.organization_id
        where ocs.enabled
          and p.bot_enabled
          -- Corte por cobranza (SL-PMO-007): suspendido o cancelado no automatiza.
          and public.can_run_organization_automation(ocs.organization_id)
          -- Free trial (SL-PMO-011): las campañas son de plan pagado. Este es el
          -- tercer candado, después del overlay de la UI y del 403 del backend.
          and public.organization_plan_tier(ocs.organization_id) = 'paid'
          -- Nunca escribir fuera del horario que el negocio configuró en
          -- Ajustes > Bot > Disponibilidad del bot.
          and public.service_hours_open_at(p.id, v_now)
        order by ocs.organization_id, p.created_at asc
    ),
    -- Corte de 24 h. Además de ser la ventana de atención de WhatsApp, es el
    -- filtro que mantiene barata la consulta: sin él habría que recorrer todo el
    -- histórico de chats. Ningún paso legítimo cae fuera porque el CHECK
    -- organization_campaign_settings_handoff_cap topa el más tardío en 20 h.
    recent as (
        select
            h.session_id,
            h.bre_project_id,
            h.conversation_id,
            h.channel,
            h.pipeline_stage,
            h.message,
            h.created_at
        from public.n8n_chat_histories h
        where h.created_at >= v_now - interval '24 hours'
          and h.session_id is not null
          and h.conversation_id is not null
          and h.bre_project_id is not null
    ),
    -- Estado actual de la conversación: la etapa la manda la ÚLTIMA fila, sea
    -- del lead o del bot.
    conversation_state as (
        select distinct on (r.session_id)
            r.session_id, r.bre_project_id, r.conversation_id, r.channel, r.pipeline_stage
        from recent r
        order by r.session_id, r.created_at desc
    ),
    -- El reloj lo marca el último mensaje del LEAD, no el del bot: los
    -- seguimientos se cuentan desde que la persona dejó de responder.
    last_human as (
        select distinct on (r.session_id)
            r.session_id, r.created_at as last_human_at
        from recent r
        where r.message->>'type' = 'human'
        order by r.session_id, r.created_at desc
    ),
    candidates as (
        select
            b.organization_id,
            cs.bre_project_id,
            cs.conversation_id,
            cs.channel,
            lh.last_human_at,
            b.step_1_delay_minutes, b.step_1_message,
            b.step_2_delay_minutes, b.step_2_message,
            b.handoff_enabled, b.handoff_delay_minutes,
            b.grace_minutes,
            b.url_chatwoot, b.chatwoot_api_token
        from conversation_state cs
        join last_human lh on lh.session_id = cs.session_id
        join businesses b on b.project_id = cs.bre_project_id
        where
            -- Etapas terminales: ya agendó, ya dijo que no, o ya pidió hablar
            -- con una persona. Insistirle es contraproducente.
            coalesce(cs.pipeline_stage, '') not in ('cita_agendada', 'desinteresado', 'tiene_dudas')
            -- Anti-"vum".
            and lh.last_human_at <= v_now - make_interval(mins => b.quiet_recent_minutes)
    ),
    -- Los tres pasos como filas, para poder preguntar "¿cuál vence ahora?" una
    -- sola vez en vez de con tres ramas separadas.
    due as (
        select
            c.organization_id,
            c.bre_project_id,
            c.conversation_id,
            c.channel,
            c.url_chatwoot,
            c.chatwoot_api_token,
            step.followup_key,
            step.message,
            step.due_at
        from candidates c
        cross join lateral (
            values
                (
                    'step_1',
                    c.step_1_message,
                    c.last_human_at + make_interval(mins => c.step_1_delay_minutes),
                    c.last_human_at + make_interval(mins => c.step_1_delay_minutes + c.grace_minutes)
                ),
                (
                    'step_2',
                    c.step_2_message,
                    c.last_human_at + make_interval(mins => c.step_2_delay_minutes),
                    c.last_human_at + make_interval(mins => c.step_2_delay_minutes + c.grace_minutes)
                ),
                (
                    -- El traspaso no manda ningún mensaje, así que llegar tarde
                    -- no molesta a nadie: su ventana llega hasta el corte de 24 h.
                    'handoff',
                    null::text,
                    c.last_human_at + make_interval(mins => c.handoff_delay_minutes),
                    c.last_human_at + interval '24 hours'
                )
        ) as step(followup_key, message, due_at, window_end)
        where v_now >= step.due_at
          and v_now < step.window_end
          and (step.followup_key <> 'handoff' or c.handoff_enabled)
          -- Un paso sin texto configurado sencillamente no existe.
          and (step.followup_key = 'handoff' or coalesce(btrim(step.message), '') <> '')
    ),
    eligible as (
        -- Como mucho UN paso por conversación y por ejecución, y si dos vencen a
        -- la vez gana el más avanzado: el momento del anterior ya pasó.
        select distinct on (d.bre_project_id, d.conversation_id) d.*
        from due d
        where not exists (
            select 1
            from public.n8n_followups_sent f
            where f.organization_id = d.organization_id
              and f.bre_project_id = d.bre_project_id
              and f.conversation_id = d.conversation_id
              and f.followup_key = d.followup_key
        )
        order by d.bre_project_id, d.conversation_id, d.due_at desc
        limit v_limit
    ),
    claimed as (
        insert into public.n8n_followups_sent (
            organization_id, bre_project_id, conversation_id, followup_key, channel, status, sent_at, metadata
        )
        select
            e.organization_id, e.bre_project_id, e.conversation_id, e.followup_key, e.channel,
            'claimed', v_now,
            jsonb_build_object('due_at', e.due_at, 'claimed_at', v_now)
        from eligible e
        -- Esto, y no un lock, es lo que hace segura la concurrencia: dos
        -- ejecuciones simultáneas intentan insertar la misma clave y solo una
        -- inserta. La otra no recibe fila y por tanto no envía nada.
        on conflict (organization_id, bre_project_id, conversation_id, followup_key) do nothing
        -- Cualificadas a propósito: sin el prefijo de tabla, PL/pgSQL las
        -- confundiría con los parámetros OUT del mismo nombre (organization_id,
        -- conversation_id, followup_key, channel) y abortaría por ambigüedad.
        returning
            public.n8n_followups_sent.id,
            public.n8n_followups_sent.organization_id,
            public.n8n_followups_sent.bre_project_id,
            public.n8n_followups_sent.conversation_id,
            public.n8n_followups_sent.followup_key,
            public.n8n_followups_sent.channel
    )
    select
        c.id,
        c.organization_id,
        c.bre_project_id,
        c.conversation_id,
        c.followup_key,
        e.message,
        c.channel,
        e.url_chatwoot,
        e.chatwoot_api_token
    from claimed c
    join eligible e
      on e.organization_id = c.organization_id
     and e.bre_project_id = c.bre_project_id
     and e.conversation_id = c.conversation_id
     and e.followup_key = c.followup_key;
end;
$function$;

comment on function public.claim_due_followups(integer) is
    'Devuelve y reclama, de forma atómica, los seguimientos que vencen en este instante. Es toda la lógica del módulo Campañas: el workflow de n8n solo recorre el resultado y llama a Chatwoot. Seguro de ejecutar en paralelo (la exclusión la da el índice único de n8n_followups_sent, no un lock).';

grant execute on function public.claim_due_followups(integer) to service_role;

-- =============================================================================
-- 5. Cerrar el reclamo
-- =============================================================================
create or replace function public.release_followup_claim(
    p_followup_id uuid,
    p_status text,
    p_reason text default null
)
returns void
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'release_followup_claim is not callable by %', coalesce(auth.role(), 'unknown')
            using errcode = '42501';
    end if;

    if p_status not in ('sent', 'skipped', 'failed') then
        raise exception 'invalid follow-up status: %', p_status using errcode = '22023';
    end if;

    -- Un fallo de red o un 5xx de Chatwoot no debe consumir el intento: se borra
    -- el reclamo y el siguiente tick lo vuelve a tomar, siempre que siga dentro
    -- de su ventana de gracia. Pasada la ventana ya no se manda, que es
    -- justamente lo que se quiere.
    if p_status = 'failed' then
        delete from public.n8n_followups_sent where id = p_followup_id and status = 'claimed';
        return;
    end if;

    update public.n8n_followups_sent
    set status = p_status,
        sent_at = case when p_status = 'sent' then now() else sent_at end,
        skip_reason = case when p_status = 'skipped' then p_reason else skip_reason end,
        error_message = case when p_status = 'failed' then p_reason else error_message end
    where id = p_followup_id;
end;
$function$;

comment on function public.release_followup_claim(uuid, text, text) is
    'Cierra un reclamo de claim_due_followups. failed BORRA la fila para que el siguiente tick reintente dentro de la ventana de gracia; skipped la conserva como evidencia de por qué no se envió.';

grant execute on function public.release_followup_claim(uuid, text, text) to service_role;
