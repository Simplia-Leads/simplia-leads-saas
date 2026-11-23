-- =============================================================================
-- Campañas por correo, enviadas desde el buzón del propio negocio
-- Doc: docs/campaigns/CAMPANAS_POR_CORREO.md
--
-- Decisión del dueño (2026-11-20): los correos salen SOLO del Gmail o
-- Microsoft 365 que el negocio ya conectó en /integraciones?tab=correo (los
-- permisos gmail.send / Mail.Send ya se piden para las citas). No se usa el SES
-- de Simplia: una campaña con quejas no puede poner en riesgo los correos de
-- inicio de sesión y facturación de todos los negocios.
--
-- Misma regla que las campañas de WhatsApp: Postgres decide quién recibe qué y
-- cuándo (`claim_email_campaign_recipients`, que respeta el cupo diario del
-- buzón y el calentamiento) y `campaign-dispatch-worker` solo envía.
--
-- Escrituras: solo `service_role` (la Edge Function `campaigns-api`). La UI lee
-- por PostgREST, filtrada por `can_access_organization_data`.
-- =============================================================================

set constraints all immediate;

-- ---------------------------------------------------------------------------
-- 1. Plantillas de correo (editor por bloques; sin HTML libre)
-- ---------------------------------------------------------------------------

create table if not exists public.email_templates (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    name text not null check (char_length(name) between 1 and 80),
    subject text not null default '',
    preheader text not null default '',
    -- {accentColor, logoUrl, footerText}
    design jsonb not null default '{}'::jsonb,
    -- [{id, type: heading|paragraph|button|image|divider, ...}] (src/domain/campaigns/emailTemplate.ts)
    blocks jsonb not null default '[]'::jsonb,
    variables text[] not null default array[]::text[],
    created_by uuid references auth.users(id) on delete set null,
    updated_by uuid references auth.users(id) on delete set null,
    deleted_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table public.email_templates is
    'Plantillas de Campañas por correo, armadas con bloques. El HTML lo genera renderEmailTemplate '
    '(src/domain/campaigns/emailTemplate.ts ↔ _shared/email-template.ts); aquí nunca se guarda HTML.';

create unique index if not exists email_templates_org_name_key
    on public.email_templates (organization_id, lower(name))
    where deleted_at is null;

drop trigger if exists update_email_templates_updated_at on public.email_templates;
create trigger update_email_templates_updated_at
before update on public.email_templates
for each row execute function public.update_updated_at();

-- Imágenes subidas para las plantillas (bucket público campaign-email-assets).
-- La tabla existe para que el borrado de negocio sepa qué objetos de Storage
-- quitar: SQL no puede borrar objetos, solo devolver sus rutas.
create table if not exists public.campaign_email_assets (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    storage_path text not null unique,
    public_url text not null,
    content_type text not null,
    size_bytes integer not null check (size_bytes > 0),
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists campaign_email_assets_org_idx on public.campaign_email_assets (organization_id, created_at desc);

-- «Enviarme una prueba»: cuenta en el cupo diario del buzón y tiene su propio tope.
create table if not exists public.campaign_email_test_sends (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    template_id uuid references public.email_templates(id) on delete set null,
    sent_by uuid references auth.users(id) on delete set null,
    to_email text not null,
    sent_at timestamptz not null default now()
);

create index if not exists campaign_email_test_sends_org_idx on public.campaign_email_test_sends (organization_id, sent_at desc);

-- Estado de envío del buzón: calentamiento y bloqueos. El proveedor, la cuenta y
-- su tipo NO se guardan aquí: se leen en vivo de la integración (pueden cambiar
-- al reconectar) en public.email_campaign_readiness.
create table if not exists public.organization_email_sending_state (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    first_campaign_send_at timestamptz,
    blocked_until timestamptz,
    block_reason text check (block_reason is null or block_reason in ('email_auth_failed', 'email_blocked', 'rate_limited', 'daily_limit')),
    last_error text,
    last_error_at timestamptz,
    updated_at timestamptz not null default now()
);

comment on table public.organization_email_sending_state is
    'Calentamiento (first_campaign_send_at) y bloqueos del buzón de Campañas por correo. '
    'blocked_until = infinity hasta reconectar cuando el token dejó de servir (email_auth_failed).';

-- ---------------------------------------------------------------------------
-- 2. Campañas, destinatarios, importaciones y exclusiones con correo
-- ---------------------------------------------------------------------------

alter table public.campaigns drop constraint if exists campaigns_kind_check;
alter table public.campaigns
    add constraint campaigns_kind_check check (kind in ('window', 'template', 'email'));

-- Sin CHECK que exija la plantilla: al borrar un negocio, la cascada de
-- email_templates pone email_template_id en null antes de borrar la campaña, y
-- un CHECK así haría fallar el borrado. La API valida la plantilla al lanzar.
alter table public.campaigns
    add column if not exists email_template_id uuid references public.email_templates(id) on delete set null,
    -- La plantilla congelada al lanzar: editarla después no cambia una campaña en curso.
    add column if not exists email_snapshot jsonb,
    add column if not exists sender_name text not null default '',
    add column if not exists reply_to text not null default '',
    -- Por qué se pausó sola (email_auth_failed, email_blocked); null si la pausó una persona.
    add column if not exists pause_reason text;

alter table public.campaign_recipients
    add column if not exists email text,
    add column if not exists unsubscribed_at timestamptz;

alter table public.campaign_recipients drop constraint if exists campaign_recipients_target;
alter table public.campaign_recipients
    add constraint campaign_recipients_target
    check (phone_e164 is not null or chatwoot_conversation_id is not null or email is not null);

-- PostgREST traduce `upsert(..., { onConflict: 'campaign_id,phone_e164' })` a
-- `ON CONFLICT (campaign_id, phone_e164)`, y Postgres no puede usar un índice
-- PARCIAL como árbitro sin el predicado (42P10: «there is no unique or exclusion
-- constraint matching the ON CONFLICT specification»). La importación de Excel
-- de WhatsApp dependía de ese índice parcial. Una restricción única completa es
-- equivalente (los NULL no chocan entre sí) y sí sirve de árbitro.
drop index if exists public.campaign_recipients_campaign_phone_key;
alter table public.campaign_recipients drop constraint if exists campaign_recipients_campaign_phone_key;
alter table public.campaign_recipients
    add constraint campaign_recipients_campaign_phone_key unique (campaign_id, phone_e164);

alter table public.campaign_recipients drop constraint if exists campaign_recipients_campaign_email_key;
alter table public.campaign_recipients
    add constraint campaign_recipients_campaign_email_key unique (campaign_id, email);

create index if not exists campaign_recipients_email_due_idx
    on public.campaign_recipients (organization_id, scheduled_for)
    where status = 'pending' and email is not null;

alter table public.campaign_imports
    add column if not exists email_column text not null default '',
    -- La lista de Excel de una campaña por correo exige que el negocio declare el consentimiento.
    add column if not exists consent_attested_by uuid references auth.users(id) on delete set null,
    add column if not exists consent_attested_at timestamptz;

alter table public.campaign_suppressions alter column phone_e164 drop not null;
alter table public.campaign_suppressions
    add column if not exists email text,
    add column if not exists source_campaign_id uuid references public.campaigns(id) on delete set null;

alter table public.campaign_suppressions drop constraint if exists campaign_suppressions_target;
alter table public.campaign_suppressions
    add constraint campaign_suppressions_target check (phone_e164 is not null or email is not null);

alter table public.campaign_suppressions drop constraint if exists campaign_suppressions_org_email_key;
alter table public.campaign_suppressions
    add constraint campaign_suppressions_org_email_key unique (organization_id, email);

-- ---------------------------------------------------------------------------
-- 3. RLS y grants: la UI lee, nunca escribe
-- ---------------------------------------------------------------------------

alter table public.email_templates enable row level security;
alter table public.campaign_email_assets enable row level security;
alter table public.campaign_email_test_sends enable row level security;
alter table public.organization_email_sending_state enable row level security;

do $$
declare
    t text;
begin
    foreach t in array array[
        'email_templates', 'campaign_email_assets', 'campaign_email_test_sends', 'organization_email_sending_state'
    ] loop
        execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
        execute format(
            'create policy %I on public.%I for select to authenticated using (public.can_access_organization_data(organization_id))',
            t || '_member_read', t
        );
        execute format('revoke all on public.%I from anon, authenticated', t);
        execute format('grant select on public.%I to authenticated', t);
        execute format('grant all on public.%I to service_role', t);
    end loop;
end $$;

-- Bucket público: las imágenes se ven en el correo de cualquier destinatario.
-- Solo service_role escribe (campaigns-api valida tipo y tamaño).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campaign-email-assets', 'campaign-email-assets', true, 1048576,
    array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Cupo del buzón (datos, no código)
-- ---------------------------------------------------------------------------

-- Límites investigados el 2026-11-20 (fuentes en docs/campaigns/CAMPANAS_POR_CORREO.md §2).
-- El cupo de SimpliaLeads queda por debajo del tope del proveedor porque ese
-- mismo buzón envía las confirmaciones del asistente.
update public.billing_settings
set value = value || jsonb_build_object('email', jsonb_build_object(
    'tiers', jsonb_build_object(
        'gmail_consumer', jsonb_build_object('providerDailyLimit', 500, 'dailyCap', 300, 'perMinute', 15),
        'google_workspace', jsonb_build_object('providerDailyLimit', 2000, 'dailyCap', 1500, 'perMinute', 20),
        'microsoft_365', jsonb_build_object('providerDailyLimit', 10000, 'dailyCap', 3000, 'perMinute', 20)
    ),
    'warmup', jsonb_build_array(50, 100, 200, 400, 800),
    'runSeconds', 90,
    'testEmailsPerDay', 10
))
where key = 'campaign_limits' and not (value ? 'email');

-- Entero positivo de un jsonb de configuración; cualquier otra cosa → el valor por defecto.
create or replace function public.email_campaign_cfg_int(p_config jsonb, p_key text, p_default integer)
returns integer
language sql
immutable
as $$
    select case
        when coalesce(p_config ->> p_key, '') ~ '^[0-9]{1,9}$' then (p_config ->> p_key)::integer
        else p_default
    end;
$$;

-- Todo lo que la pestaña «Campañas por correo» necesita saber para habilitar el
-- envío, y el cupo que respeta el claim. Una sola fuente: la UI y el worker leen
-- lo mismo.
create or replace function public.email_campaign_readiness(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_provider text;
    v_integration text;
    v_secret_keys text[];
    v_meta jsonb;
    v_has_secrets boolean;
    v_connected boolean;
    v_mailbox text;
    v_tier text;
    v_cfg jsonb;
    v_tier_cfg jsonb;
    v_provider_limit integer;
    v_tier_cap integer;
    v_per_minute integer;
    v_run_seconds integer;
    v_tests_per_day integer;
    v_warmup jsonb;
    v_warmup_day integer;
    v_warmup_cap integer;
    v_daily_cap integer;
    v_sent integer;
    v_tests integer;
    v_state public.organization_email_sending_state%rowtype;
    v_business text;
    v_blocked boolean;
begin
    if not (auth.role() = 'service_role' or auth.role() is null or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    -- Sin fila, todo cae a Google (igual que n8n: coalesce(..., 'google')).
    select coalesce(nullif(p.email_provider, ''), 'google') into v_provider
    from public.organization_integration_providers p
    where p.organization_id = p_organization_id;
    v_provider := coalesce(v_provider, 'google');
    v_integration := case when v_provider = 'microsoft' then 'microsoft_graph_oauth' else 'google_calendar_oauth' end;
    v_secret_keys := case when v_provider = 'microsoft'
        then array['microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token']
        else array['google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token']
    end;

    select ipi.metadata into v_meta
    from public.integration_project_ids ipi
    where ipi.organization_id = p_organization_id and ipi.integration = v_integration
    order by ipi.updated_at desc nulls last
    limit 1;

    select count(distinct s.secret_key) = cardinality(v_secret_keys) into v_has_secrets
    from public.organization_integration_secrets s
    where s.organization_id = p_organization_id and s.secret_key = any(v_secret_keys);

    v_connected := coalesce(v_meta ->> 'status', '') = 'connected' and coalesce(v_has_secrets, false);
    v_mailbox := nullif(lower(btrim(coalesce(v_meta ->> 'connectedMailbox', ''))), '');
    -- Sin cuenta conocida (Google conectado antes de pedir `openid email`) se asume
    -- el cupo más bajo: el de un Gmail gratuito.
    v_tier := case
        when v_provider = 'microsoft' then 'microsoft_365'
        when v_mailbox is null or split_part(v_mailbox, '@', 2) in ('gmail.com', 'googlemail.com') then 'gmail_consumer'
        else 'google_workspace'
    end;

    select coalesce(bs.value -> 'email', '{}'::jsonb) into v_cfg
    from public.billing_settings bs
    where bs.key = 'campaign_limits';
    v_cfg := coalesce(v_cfg, '{}'::jsonb);
    v_tier_cfg := coalesce(v_cfg -> 'tiers' -> v_tier, '{}'::jsonb);
    v_provider_limit := public.email_campaign_cfg_int(v_tier_cfg, 'providerDailyLimit',
        case v_tier when 'gmail_consumer' then 500 when 'google_workspace' then 2000 else 10000 end);
    v_tier_cap := public.email_campaign_cfg_int(v_tier_cfg, 'dailyCap',
        case v_tier when 'gmail_consumer' then 300 when 'google_workspace' then 1500 else 3000 end);
    -- Techo de 30/min: es el límite de envío por minuto de Exchange Online.
    v_per_minute := least(30, greatest(1, public.email_campaign_cfg_int(v_tier_cfg, 'perMinute',
        case v_tier when 'gmail_consumer' then 15 else 20 end)));
    v_run_seconds := least(100, greatest(30, public.email_campaign_cfg_int(v_cfg, 'runSeconds', 90)));
    v_tests_per_day := public.email_campaign_cfg_int(v_cfg, 'testEmailsPerDay', 10);
    v_warmup := case
        when jsonb_typeof(v_cfg -> 'warmup') = 'array' then v_cfg -> 'warmup'
        else '[50, 100, 200, 400, 800]'::jsonb
    end;

    select * into v_state from public.organization_email_sending_state st where st.organization_id = p_organization_id;
    v_warmup_day := case
        when v_state.first_campaign_send_at is null then 1
        else floor(extract(epoch from (now() - v_state.first_campaign_send_at)) / 86400)::integer + 1
    end;
    v_warmup_cap := case
        when v_warmup_day <= jsonb_array_length(v_warmup) and coalesce(v_warmup ->> (v_warmup_day - 1), '') ~ '^[0-9]{1,9}$'
            then (v_warmup ->> (v_warmup_day - 1))::integer
        else null
    end;
    v_daily_cap := case when v_warmup_cap is null then v_tier_cap else least(v_tier_cap, v_warmup_cap) end;

    -- Enviados y reclamados en 24 h (ventana móvil, como la de Google y Microsoft).
    select count(*) into v_sent
    from public.campaign_recipients r
    where r.organization_id = p_organization_id
      and r.email is not null
      and ((r.status = 'sent' and r.sent_at > now() - interval '24 hours')
           or (r.status = 'claimed' and r.claimed_at > now() - interval '24 hours'));

    select count(*) into v_tests
    from public.campaign_email_test_sends t
    where t.organization_id = p_organization_id and t.sent_at > now() - interval '24 hours';

    select o.name into v_business from public.organizations o where o.id = p_organization_id;
    v_blocked := v_state.blocked_until is not null and v_state.blocked_until > now();

    return jsonb_build_object(
        'planTier', public.organization_plan_tier(p_organization_id),
        'businessName', coalesce(v_business, ''),
        'provider', v_provider,
        'connected', v_connected,
        'mailbox', v_mailbox,
        'tier', v_tier,
        'providerDailyLimit', v_provider_limit,
        'tierDailyCap', v_tier_cap,
        'warmupDay', v_warmup_day,
        'warmupCap', v_warmup_cap,
        'warmupSchedule', v_warmup,
        'dailyCap', v_daily_cap,
        'sentLast24h', v_sent + v_tests,
        'remainingToday', greatest(0, v_daily_cap - v_sent - v_tests),
        'perMinute', v_per_minute,
        'perRun', greatest(1, floor(v_per_minute * v_run_seconds / 60.0)::integer),
        'testEmailsToday', v_tests,
        'testEmailsPerDay', v_tests_per_day,
        'blockedUntil', case when v_blocked then v_state.blocked_until else null end,
        'blockReason', case when v_blocked then v_state.block_reason else null end,
        'lastError', v_state.last_error,
        'lastErrorAt', v_state.last_error_at,
        'firstCampaignSendAt', v_state.first_campaign_send_at
    );
end;
$$;

revoke all on function public.email_campaign_readiness(uuid) from public, anon;
grant execute on function public.email_campaign_readiness(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Audiencia desde los leads del dashboard (cualquier canal)
-- ---------------------------------------------------------------------------

-- Todas las conversaciones que cumplen los filtros, con su correo si lo tienen
-- (null si falta o no parece un correo). Sin concepto de ventana: el correo no vence.
-- p_filters: {channels, includeLabels, excludeLabels (["desinteresado"] por defecto),
--             lastIncomingFrom, lastIncomingTo, excludeConversationIds}
create or replace function public.campaign_email_audience(
    p_organization_id uuid,
    p_filters jsonb default '{}'::jsonb
)
returns table (
    chatwoot_conversation_id bigint,
    chatwoot_contact_id bigint,
    channel text,
    contact_name text,
    email text,
    labels text[],
    last_incoming_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, cw
as $$
#variable_conflict use_column
declare
    v_filters jsonb := coalesce(p_filters, '{}'::jsonb);
    v_channels text[];
    v_include text[];
    v_exclude text[];
    v_excluded_conversations bigint[];
    v_from timestamptz;
    v_to timestamptz;
begin
    if not (auth.role() = 'service_role' or auth.role() is null or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    v_channels := coalesce(
        (select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'channels', '[]'::jsonb)) as x),
        array[]::text[]
    );
    v_include := coalesce(
        (select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'includeLabels', '[]'::jsonb)) as x),
        array[]::text[]
    );
    v_exclude := coalesce(
        (select array_agg(x) from jsonb_array_elements_text(coalesce(v_filters -> 'excludeLabels', '["desinteresado"]'::jsonb)) as x),
        array[]::text[]
    );
    v_excluded_conversations := coalesce(
        (select array_agg(x::bigint)
         from jsonb_array_elements_text(coalesce(v_filters -> 'excludeConversationIds', '[]'::jsonb)) as x
         where x ~ '^[0-9]{1,18}$'),
        array[]::bigint[]
    );
    v_from := nullif(v_filters ->> 'lastIncomingFrom', '')::timestamptz;
    v_to := nullif(v_filters ->> 'lastIncomingTo', '')::timestamptz;

    return query
    with base as (
        select
            c.chatwoot_conversation_id as conv_id,
            c.chatwoot_contact_id as contact_id,
            public.campaign_channel_kind(i.channel_type) as kind,
            coalesce(nullif(ct.name, ''), nullif(c.nombre_completo, ''), nullif(c.meta -> 'sender' ->> 'name', ''), '') as person,
            -- Mismo orden que getLeadEmail() del dashboard: el atributo `correo` que
            -- llena el asistente y, si no, el correo del contacto en Chatwoot.
            lower(btrim(coalesce(
                nullif(btrim(c.correo), ''),
                nullif(btrim(ct.email), ''),
                nullif(btrim(c.meta -> 'sender' ->> 'email'), ''),
                ''
            ))) as raw_email,
            coalesce(c.labels, array[]::text[]) as conv_labels,
            (
                select max(m.created_at_chatwoot)
                from cw.messages_v2 m
                where m.organization_id = c.organization_id
                  and m.chatwoot_conversation_id = c.chatwoot_conversation_id
                  and m.message_direction = 'incoming'
                  and not coalesce(m.is_private, false)
            ) as last_in
        from cw.conversations_current_v2 c
        join cw.inboxes_v2 i
          on i.organization_id = c.organization_id and i.chatwoot_inbox_id = c.chatwoot_inbox_id
        left join cw.contacts_current_v2 ct
          on ct.organization_id = c.organization_id and ct.chatwoot_contact_id = c.chatwoot_contact_id
        where c.organization_id = p_organization_id
          and c.chatwoot_conversation_id > 0
          and not (c.chatwoot_conversation_id = any(v_excluded_conversations))
    )
    select
        b.conv_id,
        b.contact_id,
        b.kind,
        b.person,
        case
            when b.raw_email ~ '^[^@\s<>"(),;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,63}$' and length(b.raw_email) <= 254
                then b.raw_email
            else null
        end,
        b.conv_labels,
        b.last_in
    from base b
    where b.last_in is not null
      and (cardinality(v_channels) = 0 or b.kind = any(v_channels))
      and (cardinality(v_include) = 0 or b.conv_labels && v_include)
      and not (b.conv_labels && v_exclude)
      and (v_from is null or b.last_in >= v_from)
      and (v_to is null or b.last_in <= v_to)
    order by b.last_in desc;
end;
$$;

revoke all on function public.campaign_email_audience(uuid, jsonb) from public, anon;
grant execute on function public.campaign_email_audience(uuid, jsonb) to authenticated, service_role;

-- Solo los que tienen correo: lista del selector manual y conteo del editor.
create or replace function public.campaign_email_candidates(
    p_organization_id uuid,
    p_filters jsonb default '{}'::jsonb
)
returns table (
    chatwoot_conversation_id bigint,
    chatwoot_contact_id bigint,
    channel text,
    contact_name text,
    email text,
    labels text[],
    last_incoming_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
    select a.chatwoot_conversation_id, a.chatwoot_contact_id, a.channel, a.contact_name, a.email, a.labels, a.last_incoming_at
    from public.campaign_email_audience(p_organization_id, p_filters) a
    where a.email is not null;
$$;

revoke all on function public.campaign_email_candidates(uuid, jsonb) from public, anon;
grant execute on function public.campaign_email_candidates(uuid, jsonb) to authenticated, service_role;

-- «312 leads cumplen los filtros, 128 tienen correo, 3 se dieron de baja».
create or replace function public.campaign_email_audience_stats(
    p_organization_id uuid,
    p_filters jsonb default '{}'::jsonb
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
    with audience as (
        select * from public.campaign_email_audience(p_organization_id, p_filters)
    ),
    emails as (
        select distinct a.email from audience a where a.email is not null
    )
    select jsonb_build_object(
        'matching', (select count(*) from audience),
        'withEmail', (select count(*) from audience where email is not null),
        'distinctEmails', (select count(*) from emails),
        'suppressed', (
            select count(*) from emails e
            where exists (
                select 1 from public.campaign_suppressions s
                where s.organization_id = p_organization_id and s.email = e.email
            )
        ),
        'eligible', (
            select count(*) from emails e
            where not exists (
                select 1 from public.campaign_suppressions s
                where s.organization_id = p_organization_id and s.email = e.email
            )
        )
    );
$$;

revoke all on function public.campaign_email_audience_stats(uuid, jsonb) from public, anon;
grant execute on function public.campaign_email_audience_stats(uuid, jsonb) to authenticated, service_role;

-- Copia los candidatos a campaign_recipients al lanzar. Un correo, un envío,
-- aunque tenga varias conversaciones. Devuelve cuántos se agregaron.
create or replace function public.campaign_materialize_email_recipients(p_campaign_id uuid, p_max integer)
returns integer
language plpgsql
security definer
set search_path = public, cw
as $$
declare
    v_campaign public.campaigns%rowtype;
    v_count integer;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    select * into v_campaign from public.campaigns where id = p_campaign_id for update;
    if not found or v_campaign.kind <> 'email' or v_campaign.audience_source <> 'conversations' then
        raise exception 'campaign not found or not a conversation-based email campaign' using errcode = 'P0002';
    end if;

    insert into public.campaign_recipients (
        campaign_id, organization_id, email, display_name, chatwoot_conversation_id, chatwoot_contact_id, channel, source_data
    )
    select
        v_campaign.id,
        v_campaign.organization_id,
        d.email,
        d.contact_name,
        d.chatwoot_conversation_id,
        d.chatwoot_contact_id,
        'email',
        jsonb_build_object('__lead', public.campaign_lead_fields(v_campaign.organization_id, d.chatwoot_conversation_id))
    from (
        select distinct on (c.email) c.*
        from public.campaign_email_candidates(v_campaign.organization_id, v_campaign.audience_filters) c
        order by c.email, c.last_incoming_at desc
    ) d
    where not exists (
        select 1 from public.campaign_suppressions s
        where s.organization_id = v_campaign.organization_id and s.email = d.email
    )
    limit greatest(1, coalesce(p_max, 5000))
    on conflict do nothing;

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.campaign_materialize_email_recipients(uuid, integer) from public, anon, authenticated;
grant execute on function public.campaign_materialize_email_recipients(uuid, integer) to service_role;

-- ¿A cuántos les falta cada dato de la plantilla? Igual que
-- campaign_variable_coverage (20261116120000), con la audiencia de correo.
create or replace function public.campaign_email_variable_coverage(
    p_organization_id uuid,
    p_campaign_id uuid default null,
    p_filters jsonb default '{}'::jsonb,
    p_mapping jsonb default '{}'::jsonb,
    p_keys text[] default array[]::text[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, cw
as $$
declare
    v_campaign public.campaigns%rowtype;
    v_use_recipients boolean := false;
    v_result jsonb;
begin
    if not (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    if p_campaign_id is not null then
        select * into v_campaign from public.campaigns
        where id = p_campaign_id and organization_id = p_organization_id;
        if found then
            v_use_recipients := v_campaign.audience_source = 'import' or v_campaign.status <> 'draft';
        end if;
    end if;

    with targets as (
        select r.display_name as person, r.source_data as data
        from public.campaign_recipients r
        where v_use_recipients
          and r.campaign_id = p_campaign_id
          and r.status in ('pending', 'claimed')
        union all
        select d.contact_name, jsonb_build_object('__lead', public.campaign_lead_fields(p_organization_id, d.chatwoot_conversation_id))
        from (
            select distinct on (c.email) c.*
            from public.campaign_email_candidates(p_organization_id, coalesce(p_filters, '{}'::jsonb)) c
            where not v_use_recipients
            order by c.email, c.last_incoming_at desc
        ) d
        where not exists (
            select 1 from public.campaign_suppressions s
            where s.organization_id = p_organization_id and s.email = d.email
        )
    ),
    evaluated as (
        select
            k.key,
            case coalesce(p_mapping -> k.key ->> 'type', '')
                when 'lead_name' then case
                    when btrim(coalesce(t.person, '')) = '' or btrim(t.person) ~ '^\+?\d[\d\s]*$' then ''
                    else 'x'
                end
                when 'lead_field' then btrim(coalesce(t.data -> '__lead' ->> (p_mapping -> k.key ->> 'field'), ''))
                when 'column' then btrim(coalesce(t.data ->> (p_mapping -> k.key ->> 'column'), ''))
                when 'fixed' then btrim(coalesce(p_mapping -> k.key ->> 'value', ''))
                else ''
            end as value
        from targets t
        cross join unnest(coalesce(p_keys, array[]::text[])) as k(key)
    )
    select jsonb_build_object(
        'total', (select count(*) from targets),
        'keys', coalesce((
            select jsonb_object_agg(x.key, x.missing)
            from (select e.key, count(*) filter (where e.value = '') as missing from evaluated e group by e.key) x
        ), '{}'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

revoke all on function public.campaign_email_variable_coverage(uuid, uuid, jsonb, jsonb, text[]) from public, anon;
grant execute on function public.campaign_email_variable_coverage(uuid, uuid, jsonb, jsonb, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Reclamar y pausar (worker)
-- ---------------------------------------------------------------------------

-- `claim_campaign_recipients` (WhatsApp) NUNCA reclama un destinatario de correo:
-- su condición `cp.kind = 'window' or (t.status = 'APPROVED' ...)` es falsa
-- para kind = 'email', que no tiene plantilla de WhatsApp. Lo vigila
-- tests/features/campaignsParity.test.mjs.
--
-- Este claim respeta, por negocio: plan pagado, automatización permitida, buzón
-- conectado, ningún bloqueo vigente, el cupo de hoy (calentamiento incluido) y
-- cuántos caben en una corrida al ritmo por minuto del proveedor.
create or replace function public.claim_email_campaign_recipients(p_total integer default 200)
returns table (
    recipient_id uuid,
    campaign_id uuid,
    organization_id uuid,
    email text,
    display_name text,
    chatwoot_conversation_id bigint,
    audience_source text,
    source_data jsonb,
    variable_mapping jsonb,
    email_snapshot jsonb,
    sender_name text,
    reply_to text,
    per_minute integer,
    attempts integer
)
language plpgsql
security definer
set search_path = public, cw
as $$
#variable_conflict use_column
declare
    v_total integer := greatest(1, least(coalesce(p_total, 200), 1000));
    v_claimed integer := 0;
    v_org uuid;
    v_ready jsonb;
    v_take integer;
    v_ids uuid[];
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    -- Programadas cuya hora llegó.
    update public.campaigns
    set status = 'sending', started_at = coalesce(started_at, now())
    where kind = 'email' and status = 'scheduled' and deleted_at is null and scheduled_at <= now();

    -- A lo sumo una vez: un reclamo que no se confirmó en 15 min no se reintenta.
    update public.campaign_recipients r
    set status = 'failed', error_message = 'El envío se interrumpió antes de confirmarse; no se reintenta para no duplicar.'
    from public.campaigns cp
    where cp.id = r.campaign_id
      and cp.kind = 'email'
      and r.status = 'claimed'
      and r.claimed_at < now() - interval '15 minutes';

    -- Se dieron de baja (o se excluyeron) después de cargarse la lista.
    update public.campaign_recipients r
    set status = 'skipped', skip_reason = 'suppressed'
    from public.campaign_suppressions s
    where r.status = 'pending'
      and r.email is not null
      and s.organization_id = r.organization_id
      and s.email = r.email;

    for v_org in
        select distinct r.organization_id
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        where r.status = 'pending'
          and r.email is not null
          and r.scheduled_for <= now()
          and cp.kind = 'email'
          and cp.status = 'sending'
          and cp.deleted_at is null
    loop
        exit when v_claimed >= v_total;
        if public.organization_plan_tier(v_org) <> 'paid' or not public.can_run_organization_automation(v_org) then
            continue;
        end if;
        v_ready := public.email_campaign_readiness(v_org);
        if not coalesce((v_ready ->> 'connected')::boolean, false) or (v_ready ->> 'blockedUntil') is not null then
            continue;
        end if;
        v_take := least((v_ready ->> 'perRun')::integer, (v_ready ->> 'remainingToday')::integer, v_total - v_claimed);
        if v_take <= 0 then
            continue;
        end if;

        with due as (
            select r.id
            from public.campaign_recipients r
            join public.campaigns cp on cp.id = r.campaign_id
            where r.organization_id = v_org
              and r.status = 'pending'
              and r.email is not null
              and r.scheduled_for <= now()
              and cp.kind = 'email'
              and cp.status = 'sending'
              and cp.deleted_at is null
            order by r.scheduled_for, r.id
            limit v_take
            for update of r skip locked
        ),
        claimed as (
            update public.campaign_recipients r
            set status = 'claimed', claimed_at = now(), attempts = r.attempts + 1
            from due
            where r.id = due.id
            returning r.id
        )
        select coalesce(array_agg(claimed.id), array[]::uuid[]) into v_ids from claimed;

        if cardinality(v_ids) = 0 then
            continue;
        end if;
        v_claimed := v_claimed + cardinality(v_ids);

        -- El calentamiento cuenta desde el primer envío de campaña del buzón.
        insert into public.organization_email_sending_state as st (organization_id, first_campaign_send_at)
        values (v_org, now())
        on conflict (organization_id) do update
            set first_campaign_send_at = coalesce(st.first_campaign_send_at, excluded.first_campaign_send_at),
                updated_at = now();

        return query
        select
            r.id, r.campaign_id, r.organization_id, r.email, r.display_name, r.chatwoot_conversation_id,
            cp.audience_source, r.source_data, cp.variable_mapping, cp.email_snapshot, cp.sender_name, cp.reply_to,
            (v_ready ->> 'perMinute')::integer, r.attempts
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        where r.id = any(v_ids);
    end loop;
end;
$$;

revoke all on function public.claim_email_campaign_recipients(integer) from public, anon, authenticated;
grant execute on function public.claim_email_campaign_recipients(integer) to service_role;

-- El proveedor rechazó el envío por algo que no es del destinatario:
-- - email_auth_failed: el token dejó de servir (bloqueo hasta reconectar, blocked_until = infinity).
-- - email_blocked: Google o Microsoft bloquearon el envío del buzón.
-- - rate_limited / daily_limit: cupo del proveedor; se reanuda solo al vencer blocked_until.
-- Los destinatarios reclamados vuelven a la cola SIN gastar un intento. Devuelve
-- cuántas campañas se pausaron (para avisar al negocio una sola vez).
create or replace function public.pause_email_sending(
    p_organization_id uuid,
    p_reason text,
    p_blocked_until timestamptz,
    p_error text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_paused integer := 0;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_reason not in ('email_auth_failed', 'email_blocked', 'rate_limited', 'daily_limit') then
        raise exception 'invalid reason %', p_reason using errcode = '22023';
    end if;

    insert into public.organization_email_sending_state as st (organization_id, blocked_until, block_reason, last_error, last_error_at)
    values (p_organization_id, p_blocked_until, p_reason, left(p_error, 1000), now())
    on conflict (organization_id) do update
        set blocked_until = excluded.blocked_until,
            block_reason = excluded.block_reason,
            last_error = excluded.last_error,
            last_error_at = excluded.last_error_at,
            updated_at = now();

    update public.campaign_recipients r
    set status = 'pending', claimed_at = null, attempts = greatest(0, r.attempts - 1)
    from public.campaigns cp
    where cp.id = r.campaign_id
      and cp.kind = 'email'
      and r.organization_id = p_organization_id
      and r.status = 'claimed';

    if p_reason in ('email_auth_failed', 'email_blocked') then
        update public.campaigns
        set status = 'paused', paused_at = now(), pause_reason = p_reason
        where organization_id = p_organization_id
          and kind = 'email'
          and status in ('scheduled', 'sending')
          and deleted_at is null;
        get diagnostics v_paused = row_count;
    end if;
    return v_paused;
end;
$$;

revoke all on function public.pause_email_sending(uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.pause_email_sending(uuid, text, timestamptz, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Borrado de negocio: también las imágenes de las plantillas de correo
-- ---------------------------------------------------------------------------

-- La lógica completa sigue en purge_organization_data_legacy_20260820
-- (20260813180000 + 20260820130000). Este contenedor conserva la protección de
-- cuentas de Chatwoot compartidas y suma las rutas del bucket
-- campaign-email-assets, que hay que leer ANTES de que la cascada borre
-- campaign_email_assets. Docs: docs/operacion/BORRADO_DE_NEGOCIO.md.
create or replace function public.purge_organization_data(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, bre
as $$
declare
    account_id bigint;
    account_owner_count integer := 0;
    email_asset_paths jsonb := '[]'::jsonb;
    storage_targets jsonb;
begin
    select coalesce(jsonb_agg(distinct asset.storage_path), '[]'::jsonb)
    into email_asset_paths
    from public.campaign_email_assets asset
    where asset.organization_id = p_organization_id;

    select mapping.chatwoot_account_id
    into account_id
    from public.organization_chatwoot_accounts mapping
    where mapping.organization_id = p_organization_id;

    if account_id is not null then
        select count(*)
        into account_owner_count
        from public.organization_chatwoot_accounts mapping
        where mapping.chatwoot_account_id = account_id;

        if account_owner_count > 1 then
            delete from public.organization_chatwoot_accounts mapping
            where mapping.organization_id = p_organization_id;
        end if;
    end if;

    storage_targets := coalesce(public.purge_organization_data_legacy_20260820(p_organization_id), '{}'::jsonb);
    if jsonb_array_length(email_asset_paths) > 0 then
        storage_targets := storage_targets || jsonb_build_object('campaign-email-assets', email_asset_paths);
    end if;
    return storage_targets;
end;
$$;

revoke all on function public.purge_organization_data(uuid) from public, anon, authenticated;
grant execute on function public.purge_organization_data(uuid) to service_role;
