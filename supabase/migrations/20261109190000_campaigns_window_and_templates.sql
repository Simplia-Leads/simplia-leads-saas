-- Campañas puntuales: ventana abierta (‑24 h), plantillas de WhatsApp (+24 h)
-- e importación de Excel. Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md
--
-- Misma regla que el seguimiento automático: Postgres decide quién recibe qué
-- y cuándo (`claim_campaign_recipients`), y un worker (Edge Function
-- `campaign-dispatch-worker`, no n8n) solo envía. Lo que se envió, a quién y si
-- respondió vive en estas tablas, no en Chatwoot: si alguien borra el contacto
-- allá, la evidencia de la campaña sigue aquí.
--
-- Escrituras: solo `service_role` (la Edge Function `campaigns-api` valida rol,
-- plan y transiciones). La UI solo lee, filtrada por
-- `can_access_organization_data`, igual que `cw.*_v2`.

set constraints all immediate;

-- ---------------------------------------------------------------------------
-- 1. Token de WhatsApp Cloud en Vault
-- ---------------------------------------------------------------------------

alter table public.organization_integration_secrets
    drop constraint if exists organization_integration_secrets_secret_key_check;

alter table public.organization_integration_secrets
    add constraint organization_integration_secrets_secret_key_check
    check (secret_key = any (array[
        'chatwoot_api_token', 'chatwoot_account_id', 'chatwoot_webhook_secret', 'chatwoot_bot_webhook_secret',
        'chatwoot_admin_password', 'chatwoot_platform_api_key',
        'openai_api_key', 'openai_api_key_app', 'openai_api_key_bot',
        'google_calendar_client_id', 'google_calendar_client_secret', 'google_oauth_refresh_token',
        'microsoft_client_id', 'microsoft_client_secret', 'microsoft_tenant_id', 'microsoft_oauth_refresh_token',
        'meta_ads_access_token', 'meta_capi_access_token',
        'payphone_link_token', 'payphone_link_store_id',
        'onboarding_telegram_bot_token',
        'whatsapp_cloud_access_token'
    ]));

-- ---------------------------------------------------------------------------
-- 2. Cuenta de WhatsApp Cloud del negocio (sin el token)
-- ---------------------------------------------------------------------------

create table if not exists public.organization_whatsapp_cloud_accounts (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    chatwoot_inbox_id bigint,
    phone_number_id text not null,
    waba_id text not null,
    display_phone_number text,
    verified_name text,
    status text not null default 'unchecked'
        check (status in ('unchecked', 'connected', 'invalid_token', 'missing_permission', 'error')),
    last_checked_at timestamptz,
    last_error text,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint organization_whatsapp_cloud_accounts_phone_number_id_key unique (phone_number_id)
);

comment on table public.organization_whatsapp_cloud_accounts is
    'Phone Number ID y WABA del WhatsApp Cloud del negocio, para plantillas y campañas +24 h. '
    'El token permanente vive en Vault (organization_integration_secrets, whatsapp_cloud_access_token).';

drop trigger if exists update_organization_whatsapp_cloud_accounts_updated_at on public.organization_whatsapp_cloud_accounts;
create trigger update_organization_whatsapp_cloud_accounts_updated_at
before update on public.organization_whatsapp_cloud_accounts
for each row execute function public.update_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Plantillas de WhatsApp
-- ---------------------------------------------------------------------------

create table if not exists public.whatsapp_templates (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    waba_id text not null,
    meta_template_id text,
    name text not null,
    language text not null,
    category_requested text,
    category text,
    parameter_format text not null default 'NAMED' check (parameter_format in ('NAMED', 'POSITIONAL')),
    status text not null default 'PENDING',
    rejected_reason text,
    quality_score text,
    header_text text not null default '',
    body_text text not null default '',
    footer_text text not null default '',
    buttons jsonb not null default '[]'::jsonb,
    variables jsonb not null default '[]'::jsonb,
    -- 'simplialeads' si se creó aquí; 'meta' si se importó de Business Manager al sincronizar.
    origin text not null default 'simplialeads' check (origin in ('simplialeads', 'meta')),
    created_by uuid references auth.users(id) on delete set null,
    last_synced_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists whatsapp_templates_org_name_language_key
    on public.whatsapp_templates (organization_id, name, language)
    where deleted_at is null;
create index if not exists whatsapp_templates_pending_idx
    on public.whatsapp_templates (status, last_synced_at)
    where deleted_at is null;

drop trigger if exists update_whatsapp_templates_updated_at on public.whatsapp_templates;
create trigger update_whatsapp_templates_updated_at
before update on public.whatsapp_templates
for each row execute function public.update_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Campañas, importaciones, destinatarios y exclusiones
-- ---------------------------------------------------------------------------

create table if not exists public.campaigns (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    kind text not null check (kind in ('window', 'template')),
    audience_source text not null check (audience_source in ('conversations', 'import')),
    name text not null check (char_length(name) between 1 and 120),
    status text not null default 'draft'
        check (status in ('draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled')),
    message_text text not null default '',
    template_id uuid references public.whatsapp_templates(id) on delete set null,
    variable_mapping jsonb not null default '{}'::jsonb,
    audience_filters jsonb not null default '{}'::jsonb,
    batch_size integer not null default 100 check (batch_size between 1 and 5000),
    batch_interval_minutes integer not null default 10 check (batch_interval_minutes between 0 and 1440),
    scheduled_at timestamptz,
    started_at timestamptz,
    paused_at timestamptz,
    completed_at timestamptz,
    cancelled_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    updated_by uuid references auth.users(id) on delete set null,
    deleted_at timestamptz,
    deleted_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint campaigns_window_source check (kind <> 'window' or audience_source = 'conversations')
);

create index if not exists campaigns_org_created_idx on public.campaigns (organization_id, created_at desc);
create index if not exists campaigns_dispatch_idx on public.campaigns (status) where deleted_at is null;

drop trigger if exists update_campaigns_updated_at on public.campaigns;
create trigger update_campaigns_updated_at
before update on public.campaigns
for each row execute function public.update_updated_at();

create table if not exists public.campaign_imports (
    id uuid primary key default gen_random_uuid(),
    campaign_id uuid not null references public.campaigns(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    file_name text not null default '',
    columns jsonb not null default '[]'::jsonb,
    phone_column text not null default '',
    name_column text not null default '',
    default_calling_code text not null default '',
    total_rows integer not null default 0,
    valid_rows integer not null default 0,
    invalid_rows integer not null default 0,
    duplicate_rows integer not null default 0,
    excluded_rows integer not null default 0,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists campaign_imports_campaign_idx on public.campaign_imports (campaign_id);

create table if not exists public.campaign_recipients (
    id uuid primary key default gen_random_uuid(),
    campaign_id uuid not null references public.campaigns(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    import_id uuid references public.campaign_imports(id) on delete set null,
    phone_e164 text,
    display_name text not null default '',
    -- Columnas originales de la fila del Excel; las variables se resuelven al enviar.
    source_data jsonb not null default '{}'::jsonb,
    chatwoot_conversation_id bigint,
    chatwoot_contact_id bigint,
    channel text not null default 'whatsapp',
    batch_number integer not null default 0,
    scheduled_for timestamptz,
    status text not null default 'pending' check (status in ('pending', 'claimed', 'sent', 'failed', 'skipped')),
    skip_reason text,
    attempts integer not null default 0,
    claimed_at timestamptz,
    provider_message_id text,
    rendered_text text,
    sent_at timestamptz,
    error_message text,
    replied_at timestamptz,
    reply_conversation_id bigint,
    first_reply_preview text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint campaign_recipients_target check (phone_e164 is not null or chatwoot_conversation_id is not null)
);

create unique index if not exists campaign_recipients_campaign_phone_key
    on public.campaign_recipients (campaign_id, phone_e164) where phone_e164 is not null;
create unique index if not exists campaign_recipients_campaign_conversation_key
    on public.campaign_recipients (campaign_id, chatwoot_conversation_id) where chatwoot_conversation_id is not null;
create index if not exists campaign_recipients_due_idx
    on public.campaign_recipients (scheduled_for) where status = 'pending';
create index if not exists campaign_recipients_claimed_idx
    on public.campaign_recipients (claimed_at) where status = 'claimed';
create index if not exists campaign_recipients_reply_idx
    on public.campaign_recipients (organization_id, sent_at) where status = 'sent' and replied_at is null;
create index if not exists campaign_recipients_campaign_status_idx
    on public.campaign_recipients (campaign_id, status);

drop trigger if exists update_campaign_recipients_updated_at on public.campaign_recipients;
create trigger update_campaign_recipients_updated_at
before update on public.campaign_recipients
for each row execute function public.update_updated_at();

create table if not exists public.campaign_suppressions (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    phone_e164 text not null,
    reason text not null default '',
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    constraint campaign_suppressions_org_phone_key unique (organization_id, phone_e164)
);

-- Cruce de respuestas por celular: Chatwoot guarda el número en formatos distintos.
create index if not exists contacts_current_v2_phone_digits_idx
    on cw.contacts_current_v2 (organization_id, (regexp_replace(coalesce(phone_number, ''), '\D', '', 'g')));

-- ---------------------------------------------------------------------------
-- 5. RLS y grants: la UI lee, nunca escribe
-- ---------------------------------------------------------------------------

alter table public.organization_whatsapp_cloud_accounts enable row level security;
alter table public.whatsapp_templates enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_imports enable row level security;
alter table public.campaign_recipients enable row level security;
alter table public.campaign_suppressions enable row level security;

do $$
declare
    t text;
begin
    foreach t in array array[
        'organization_whatsapp_cloud_accounts', 'whatsapp_templates', 'campaigns',
        'campaign_imports', 'campaign_recipients', 'campaign_suppressions'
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

-- ---------------------------------------------------------------------------
-- 6. Canal y ventana (espejo de src/domain/campaigns/channelWindows.ts)
-- ---------------------------------------------------------------------------

create or replace function public.campaign_channel_kind(p_channel_type text)
returns text
language sql
immutable
as $$
    select case coalesce(p_channel_type, '')
        when 'Channel::Whatsapp' then 'whatsapp'
        when 'Channel::Instagram' then 'instagram'
        when 'Channel::FacebookPage' then 'facebook'
        when 'Channel::Tiktok' then 'tiktok'
        when 'Channel::Telegram' then 'telegram'
        when 'Channel::WebWidget' then 'web'
        else 'other'
    end;
$$;

-- Horas de ventana; null = no caduca. Solo aplica a canales que admiten campañas.
create or replace function public.campaign_channel_window_hours(p_kind text)
returns integer
language sql
immutable
as $$
    select case p_kind
        when 'whatsapp' then 24
        when 'instagram' then 24
        when 'facebook' then 24
        when 'tiktok' then 48
        else null
    end;
$$;

create or replace function public.campaign_channel_supports_window(p_kind text)
returns boolean
language sql
immutable
as $$
    select coalesce(p_kind in ('whatsapp', 'instagram', 'facebook', 'tiktok', 'telegram'), false);
$$;

-- ---------------------------------------------------------------------------
-- 7. Candidatos desde conversaciones
-- ---------------------------------------------------------------------------

-- p_mode = 'open'   → ventana abierta ahora (canales que admiten campañas).
-- p_mode = 'closed' → WhatsApp con la ventana ya cerrada y celular conocido (para plantillas).
-- p_filters: {channels: [..], includeLabels: [..], excludeLabels: [..], lastIncomingFrom, lastIncomingTo}
-- excludeLabels por defecto: ["desinteresado"].
create or replace function public.campaign_conversation_candidates(
    p_organization_id uuid,
    p_mode text,
    p_filters jsonb default '{}'::jsonb
)
returns table (
    chatwoot_conversation_id bigint,
    chatwoot_contact_id bigint,
    channel text,
    contact_name text,
    phone_e164 text,
    labels text[],
    last_incoming_at timestamptz,
    window_expires_at timestamptz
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
    v_from timestamptz;
    v_to timestamptz;
begin
    if not (auth.role() = 'service_role' or auth.role() is null or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_mode not in ('open', 'closed') then
        raise exception 'invalid mode %', p_mode using errcode = '22023';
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
    v_from := nullif(v_filters ->> 'lastIncomingFrom', '')::timestamptz;
    v_to := nullif(v_filters ->> 'lastIncomingTo', '')::timestamptz;

    return query
    with base as (
        select
            c.chatwoot_conversation_id as conv_id,
            c.chatwoot_contact_id as contact_id,
            public.campaign_channel_kind(i.channel_type) as kind,
            coalesce(nullif(ct.name, ''), nullif(c.nombre_completo, ''), nullif(c.meta -> 'sender' ->> 'name', ''), '') as person,
            coalesce(nullif(ct.phone_number, ''), nullif(c.meta -> 'sender' ->> 'phone_number', ''), nullif(c.celular, '')) as raw_phone,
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
    ),
    shaped as (
        select
            b.*,
            case
                when public.campaign_channel_window_hours(b.kind) is null then null::timestamptz
                else b.last_in + make_interval(hours => public.campaign_channel_window_hours(b.kind))
            end as expires,
            case
                when regexp_replace(coalesce(b.raw_phone, ''), '\D', '', 'g') ~ '^[1-9][0-9]{7,14}$'
                    then '+' || regexp_replace(b.raw_phone, '\D', '', 'g')
                else null
            end as phone
        from base b
        where b.last_in is not null
    )
    select s.conv_id, s.contact_id, s.kind, s.person, s.phone, s.conv_labels, s.last_in, s.expires
    from shaped s
    where (cardinality(v_channels) = 0 or s.kind = any(v_channels))
      and (cardinality(v_include) = 0 or s.conv_labels && v_include)
      and not (s.conv_labels && v_exclude)
      and (v_from is null or s.last_in >= v_from)
      and (v_to is null or s.last_in <= v_to)
      and (
          (p_mode = 'open'
              and public.campaign_channel_supports_window(s.kind)
              and (s.expires is null or s.expires > now()))
          or
          (p_mode = 'closed'
              and s.kind = 'whatsapp'
              and s.expires <= now()
              and s.phone is not null)
      )
    order by s.last_in desc;
end;
$$;

revoke all on function public.campaign_conversation_candidates(uuid, text, jsonb) from public, anon;
grant execute on function public.campaign_conversation_candidates(uuid, text, jsonb) to authenticated, service_role;

-- Contador en vivo de la pestaña «Ventana abierta». Visible también en prueba (adelanto).
create or replace function public.campaign_window_audience(
    p_organization_id uuid,
    p_filters jsonb default '{}'::jsonb,
    p_limit integer default 100,
    p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, cw
as $$
declare
    v_result jsonb;
begin
    if not (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id)) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    with candidates as (
        select * from public.campaign_conversation_candidates(p_organization_id, 'open', coalesce(p_filters, '{}'::jsonb))
    ),
    by_channel as (
        select
            cd.channel as kind,
            count(*) as total,
            count(*) filter (where cd.window_expires_at is not null and cd.window_expires_at <= now() + interval '1 hour') as expiring_1h,
            count(*) filter (where cd.window_expires_at is not null and cd.window_expires_at <= now() + interval '6 hours') as expiring_6h
        from candidates cd
        group by cd.channel
    ),
    page as (
        select cd.*
        from candidates cd
        order by cd.window_expires_at asc nulls last, cd.last_incoming_at desc
        limit greatest(1, least(coalesce(p_limit, 100), 500))
        offset greatest(0, coalesce(p_offset, 0))
    )
    select jsonb_build_object(
        'generatedAt', now(),
        'total', (select count(*) from candidates),
        'expiring1h', coalesce((select sum(bc.expiring_1h) from by_channel bc), 0),
        'expiring6h', coalesce((select sum(bc.expiring_6h) from by_channel bc), 0),
        'byChannel', coalesce((select jsonb_agg(jsonb_build_object(
            'channel', bc.kind, 'total', bc.total, 'expiring1h', bc.expiring_1h, 'expiring6h', bc.expiring_6h
        ) order by bc.total desc) from by_channel bc), '[]'::jsonb),
        'rows', coalesce((select jsonb_agg(jsonb_build_object(
            'conversationId', pg.chatwoot_conversation_id,
            'channel', pg.channel,
            'name', pg.contact_name,
            'labels', to_jsonb(pg.labels),
            'lastIncomingAt', pg.last_incoming_at,
            'windowExpiresAt', pg.window_expires_at
        )) from page pg), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$$;

revoke all on function public.campaign_window_audience(uuid, jsonb, integer, integer) from public, anon;
grant execute on function public.campaign_window_audience(uuid, jsonb, integer, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Destinatarios y tandas (solo service_role: lo llama campaigns-api)
-- ---------------------------------------------------------------------------

-- Copia los candidatos de conversaciones a campaign_recipients. Un número, un
-- mensaje, aunque tenga varias conversaciones. Devuelve cuántos se agregaron.
create or replace function public.campaign_materialize_conversation_recipients(p_campaign_id uuid, p_max integer)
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
    if not found or v_campaign.audience_source <> 'conversations' then
        raise exception 'campaign not found or not conversation-based' using errcode = 'P0002';
    end if;

    insert into public.campaign_recipients (
        campaign_id, organization_id, phone_e164, display_name, chatwoot_conversation_id, chatwoot_contact_id, channel
    )
    select
        v_campaign.id,
        v_campaign.organization_id,
        d.phone_e164,
        d.contact_name,
        d.chatwoot_conversation_id,
        d.chatwoot_contact_id,
        d.channel
    from (
        select distinct on (coalesce(c.phone_e164, c.chatwoot_conversation_id::text)) c.*
        from public.campaign_conversation_candidates(
            v_campaign.organization_id,
            case when v_campaign.kind = 'window' then 'open' else 'closed' end,
            v_campaign.audience_filters
        ) c
        order by coalesce(c.phone_e164, c.chatwoot_conversation_id::text), c.last_incoming_at desc
    ) d
    where d.phone_e164 is null or not exists (
        select 1 from public.campaign_suppressions s
        where s.organization_id = v_campaign.organization_id and s.phone_e164 = d.phone_e164
    )
    limit greatest(1, coalesce(p_max, 5000))
    on conflict do nothing;

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.campaign_materialize_conversation_recipients(uuid, integer) from public, anon, authenticated;
grant execute on function public.campaign_materialize_conversation_recipients(uuid, integer) to service_role;

-- Reparte los pendientes en tandas desde p_start. Se llama al lanzar y al reanudar.
create or replace function public.campaign_schedule_batches(p_campaign_id uuid, p_start timestamptz)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_campaign public.campaigns%rowtype;
    v_count integer;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    select * into v_campaign from public.campaigns where id = p_campaign_id;
    if not found then
        raise exception 'campaign not found' using errcode = 'P0002';
    end if;

    with ordered as (
        select r.id, ((row_number() over (order by r.created_at, r.id) - 1) / v_campaign.batch_size)::integer as batch
        from public.campaign_recipients r
        where r.campaign_id = p_campaign_id and r.status = 'pending'
    )
    update public.campaign_recipients r
    set batch_number = o.batch,
        scheduled_for = p_start + make_interval(mins => o.batch * v_campaign.batch_interval_minutes)
    from ordered o
    where r.id = o.id;

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.campaign_schedule_batches(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.campaign_schedule_batches(uuid, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 9. Reclamar, liberar y cerrar (worker)
-- ---------------------------------------------------------------------------

create or replace function public.claim_campaign_recipients(p_limit integer default 100)
returns table (
    recipient_id uuid,
    campaign_id uuid,
    organization_id uuid,
    kind text,
    channel text,
    chatwoot_conversation_id bigint,
    phone_e164 text,
    display_name text,
    source_data jsonb,
    message_text text,
    variable_mapping jsonb,
    template_name text,
    template_language text,
    template_header text,
    template_body text,
    attempts integer
)
language plpgsql
security definer
set search_path = public, cw
as $$
#variable_conflict use_column
declare
    v_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    -- Programadas cuya hora llegó.
    update public.campaigns
    set status = 'sending', started_at = coalesce(started_at, now())
    where status = 'scheduled' and deleted_at is null and scheduled_at <= now();

    -- Un worker que murió a mitad no reintenta: a lo sumo una vez es mejor que dos.
    update public.campaign_recipients
    set status = 'failed', error_message = 'El envío se interrumpió antes de confirmarse; no se reintenta para no duplicar.'
    where status = 'claimed' and claimed_at < now() - interval '15 minutes';

    -- Ventana cerrada antes de su turno (solo campañas de ventana abierta).
    update public.campaign_recipients r
    set status = 'skipped', skip_reason = 'window_closed'
    from public.campaigns cp
    where cp.id = r.campaign_id
      and cp.kind = 'window'
      and cp.status = 'sending'
      and r.status = 'pending'
      and r.scheduled_for <= now()
      and public.campaign_channel_window_hours(r.channel) is not null
      and coalesce((
          select max(m.created_at_chatwoot)
          from cw.messages_v2 m
          where m.organization_id = r.organization_id
            and m.chatwoot_conversation_id = r.chatwoot_conversation_id
            and m.message_direction = 'incoming'
            and not coalesce(m.is_private, false)
      ), '-infinity'::timestamptz) + make_interval(hours => public.campaign_channel_window_hours(r.channel)) <= now();

    -- Excluidos después de cargarse la lista.
    update public.campaign_recipients r
    set status = 'skipped', skip_reason = 'suppressed'
    from public.campaign_suppressions s
    where r.status = 'pending'
      and r.phone_e164 is not null
      and s.organization_id = r.organization_id
      and s.phone_e164 = r.phone_e164;

    return query
    with due as (
        select r.id
        from public.campaign_recipients r
        join public.campaigns cp on cp.id = r.campaign_id
        left join public.whatsapp_templates t on t.id = cp.template_id
        where r.status = 'pending'
          and r.scheduled_for <= now()
          and cp.status = 'sending'
          and cp.deleted_at is null
          and public.organization_plan_tier(cp.organization_id) = 'paid'
          and public.can_run_organization_automation(cp.organization_id)
          -- Una plantilla que Meta pausó o rechazó detiene la campaña sin consumir destinatarios.
          and (cp.kind = 'window' or (t.status = 'APPROVED' and t.deleted_at is null))
        order by r.scheduled_for, r.id
        limit v_limit
        for update of r skip locked
    ),
    claimed as (
        update public.campaign_recipients r
        set status = 'claimed', claimed_at = now(), attempts = r.attempts + 1
        from due
        where r.id = due.id
        returning r.id as rid, r.campaign_id as cid, r.organization_id as oid, r.channel as ch,
                  r.chatwoot_conversation_id as conv, r.phone_e164 as phone, r.display_name as person,
                  r.source_data as data, r.attempts as tries
    )
    select
        c.rid, c.cid, c.oid, cp.kind, c.ch, c.conv, c.phone, c.person, c.data,
        cp.message_text, cp.variable_mapping, t.name, t.language, t.header_text, t.body_text, c.tries
    from claimed c
    join public.campaigns cp on cp.id = c.cid
    left join public.whatsapp_templates t on t.id = cp.template_id;
end;
$$;

revoke all on function public.claim_campaign_recipients(integer) from public, anon, authenticated;
grant execute on function public.claim_campaign_recipients(integer) to service_role;

-- p_status: sent | failed | skipped | retry (vuelve a pending en 5 min; a los 3 intentos, failed).
create or replace function public.release_campaign_recipient(
    p_recipient_id uuid,
    p_status text,
    p_skip_reason text default null,
    p_provider_message_id text default null,
    p_rendered_text text default null,
    p_error text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_status not in ('sent', 'failed', 'skipped', 'retry') then
        raise exception 'invalid status %', p_status using errcode = '22023';
    end if;

    update public.campaign_recipients
    set status = case
            when p_status = 'retry' and attempts >= 3 then 'failed'
            when p_status = 'retry' then 'pending'
            else p_status
        end,
        scheduled_for = case when p_status = 'retry' then now() + interval '5 minutes' else scheduled_for end,
        skip_reason = case when p_status = 'skipped' then p_skip_reason else skip_reason end,
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        rendered_text = coalesce(p_rendered_text, rendered_text),
        sent_at = case when p_status = 'sent' then now() else sent_at end,
        error_message = case when p_status in ('failed', 'retry') then left(p_error, 1500) else error_message end
    where id = p_recipient_id and status = 'claimed';
end;
$$;

revoke all on function public.release_campaign_recipient(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.release_campaign_recipient(uuid, text, text, text, text, text) to service_role;

create or replace function public.complete_finished_campaigns()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count integer;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    update public.campaigns cp
    set status = 'completed', completed_at = now()
    where cp.status = 'sending'
      and not exists (
          select 1 from public.campaign_recipients r
          where r.campaign_id = cp.id and r.status in ('pending', 'claimed')
      );
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.complete_finished_campaigns() from public, anon, authenticated;
grant execute on function public.complete_finished_campaigns() to service_role;

-- ---------------------------------------------------------------------------
-- 10. ¿Respondió? Cruce por conversación o por celular
-- ---------------------------------------------------------------------------

create or replace function public.reconcile_campaign_replies(p_limit integer default 2000)
returns integer
language plpgsql
security definer
set search_path = public, cw
as $$
declare
    v_count integer;
begin
    if not (auth.role() = 'service_role' or auth.role() is null) then
        raise exception 'forbidden' using errcode = '42501';
    end if;

    with pending as (
        select r.id, r.organization_id, r.chatwoot_conversation_id, r.phone_e164, r.sent_at
        from public.campaign_recipients r
        where r.status = 'sent'
          and r.replied_at is null
          and r.sent_at > now() - interval '30 days'
        order by r.sent_at desc
        limit greatest(1, least(coalesce(p_limit, 2000), 10000))
    ),
    matched as (
        select p.id, reply.chatwoot_conversation_id, reply.created_at_chatwoot, reply.content
        from pending p
        join lateral (
            select m.chatwoot_conversation_id, m.created_at_chatwoot, m.content
            from cw.messages_v2 m
            where m.organization_id = p.organization_id
              and m.message_direction = 'incoming'
              and not coalesce(m.is_private, false)
              and m.created_at_chatwoot > p.sent_at
              and (
                  m.chatwoot_conversation_id = p.chatwoot_conversation_id
                  or (
                      p.phone_e164 is not null
                      and m.chatwoot_conversation_id in (
                          select c.chatwoot_conversation_id
                          from cw.contacts_current_v2 ct
                          join cw.conversations_current_v2 c
                            on c.organization_id = ct.organization_id and c.chatwoot_contact_id = ct.chatwoot_contact_id
                          where ct.organization_id = p.organization_id
                            and regexp_replace(coalesce(ct.phone_number, ''), '\D', '', 'g')
                                = regexp_replace(p.phone_e164, '\D', '', 'g')
                      )
                  )
              )
            order by m.created_at_chatwoot asc
            limit 1
        ) reply on true
    )
    update public.campaign_recipients r
    set replied_at = matched.created_at_chatwoot,
        reply_conversation_id = matched.chatwoot_conversation_id,
        first_reply_preview = left(coalesce(matched.content, ''), 280)
    from matched
    where r.id = matched.id;

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

revoke all on function public.reconcile_campaign_replies(integer) from public, anon, authenticated;
grant execute on function public.reconcile_campaign_replies(integer) to service_role;

-- Conteos por campaña para la lista y el detalle.
create or replace function public.campaign_stats(p_organization_id uuid, p_campaign_ids uuid[] default null)
returns table (
    campaign_id uuid,
    total bigint,
    pending bigint,
    sent bigint,
    failed bigint,
    skipped bigint,
    replied bigint,
    next_batch_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
    select
        r.campaign_id,
        count(*),
        count(*) filter (where r.status in ('pending', 'claimed')),
        count(*) filter (where r.status = 'sent'),
        count(*) filter (where r.status = 'failed'),
        count(*) filter (where r.status = 'skipped'),
        count(*) filter (where r.replied_at is not null),
        min(r.scheduled_for) filter (where r.status = 'pending')
    from public.campaign_recipients r
    where r.organization_id = p_organization_id
      and (p_campaign_ids is null or r.campaign_id = any(p_campaign_ids))
      and (auth.role() = 'service_role' or public.can_access_organization_data(p_organization_id))
    group by r.campaign_id;
$$;

revoke all on function public.campaign_stats(uuid, uuid[]) from public, anon;
grant execute on function public.campaign_stats(uuid, uuid[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 11. Límites (datos, no código) y cron
-- ---------------------------------------------------------------------------

insert into public.billing_settings (key, value, is_public)
values (
    'campaign_limits',
    jsonb_build_object(
        'maxRecipientsPerCampaign', 5000,
        'maxImportRows', 5000,
        'maxActiveCampaigns', 5,
        'maxBatchSize', 500,
        'minBatchIntervalMinutes', 5,
        'maxBatchIntervalMinutes', 1440,
        'maxWindowMessageLength', 2000
    ),
    false
)
on conflict (key) do nothing;

-- Residuo 4 mod 5: el único libre de jobs HTTP de 5 min (0 marketing-campaign-sender,
-- 1 provider-status-chatwoot, 2 reconcile-chatwoot-inventory, 3 send-scheduled-reports).
-- Comparte minuto con jobs de 15/30 min, el mismo trade-off aceptado en
-- docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md.
do $$
begin
    if exists (select 1 from cron.job where jobname = 'campaign-dispatch-worker') then
        perform cron.unschedule('campaign-dispatch-worker');
    end if;
end $$;

select cron.schedule(
    'campaign-dispatch-worker',
    '4-59/5 * * * *',
    $$
    select
        net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/campaign-dispatch-worker',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
            ),
            body := '{}'::jsonb,
            timeout_milliseconds := 150000
        ) as request_id;
    $$
);
