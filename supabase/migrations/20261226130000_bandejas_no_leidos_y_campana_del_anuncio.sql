-- Bandejas, parte 2 (pedido del dueño, 2026-12-26; docs/operacion/BANDEJAS_Y_APROBACIONES.md §5 «Presentación»).
--
-- Qué agrega:
--   1. public.lead_inbox_reads + public.mark_lead_read(): cuándo abrió cada PERSONA cada conversación. Es por
--      persona porque todos los salientes llevan el único token de Chatwoot del negocio: el `unread_count` de
--      Chatwoot es el mismo para todos y no sirve para el punto verde de «Leads por atender».
--   2. public.lead_ad_attributions + public.record_lead_ad_attribution(): de qué anuncio vino cada conversación, con
--      el id de la campaña de Meta. La escribe chatwoot-label-webhook con cada mensaje entrante que trae `referral`,
--      aunque `campana` ya tenga valor. La columna «Campaña» y su filtro leen solo esta tabla.
--      Se llena hacia atrás con el `referral` que ya guarda cw.messages_v2.content_attributes (solo el título o el
--      id del anuncio: el nombre de Graph llega con el siguiente mensaje que traiga el referral).
--   3. public.leads_to_attend v5: la misma v4 más `last_incoming_at` (último mensaje del cliente, para la ventana
--      de 24 h), `unread_count` (mensajes del cliente después de la última vez que ESTA persona la abrió) y
--      `channel_type`.
--   4. public.lead_ad_attribution_list(): las atribuciones del negocio, para la columna y el filtro.
--   5. public.lead_ad_campaign_outcomes(): leads, citas y ventas por campaña de Meta, para cruzar con Meta Ads.
--   6. public.organization_catalog_products(): los productos del catálogo (y los de las preguntas filtro), para el
--      filtro de producto de las tres vistas, a cualquier miembro.
--
-- Reproducible sobre una base vacía: tablas nuevas, funciones y un relleno que no encuentra nada que copiar.
-- Las dos tablas cuelgan de cw.conversations_current_v2 con ON DELETE CASCADE: borrar la conversación (o el
-- contacto, o el negocio) las borra.

-- 1 ---------------------------------------------------------------------------------------------------------
create table if not exists public.lead_inbox_reads (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    chatwoot_conversation_id bigint not null,
    last_read_at timestamptz not null default now(),
    primary key (organization_id, user_id, chatwoot_conversation_id),
    constraint lead_inbox_reads_conversation_fk
        foreign key (organization_id, chatwoot_conversation_id)
        references cw.conversations_current_v2 (organization_id, chatwoot_conversation_id)
        on delete cascade
);

comment on table public.lead_inbox_reads is
    'Cuándo abrió cada persona cada conversación (punto verde de «Leads por atender»). Solo por mark_lead_read y leads_to_attend.';

alter table public.lead_inbox_reads enable row level security;
revoke all on public.lead_inbox_reads from anon, authenticated;
grant select, insert, update, delete on public.lead_inbox_reads to service_role;

-- `p_read_up_to`: hasta dónde vio la persona (el último mensaje que la ventana mostraba). Lo que llegó después, con la
-- ventana abierta, sigue sin leer (comentario de Codex en el PR #151). Nunca más tarde que ahora.
create or replace function public.mark_lead_read(
    p_organization_id uuid,
    p_conversation_id bigint,
    p_read_up_to timestamptz default null
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user uuid := auth.uid();
    v_now timestamptz := least(clock_timestamp(), coalesce(p_read_up_to, clock_timestamp()));
begin
    if v_user is null then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if not (public.is_organization_member(p_organization_id) or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    -- Una conversación que todavía no está en la base no se marca (la llave la exige); se marcará al abrirla otra vez.
    insert into public.lead_inbox_reads (organization_id, user_id, chatwoot_conversation_id, last_read_at)
    select p_organization_id, v_user, p_conversation_id, v_now
    where exists (
        select 1 from cw.conversations_current_v2 c
        where c.organization_id = p_organization_id
          and c.chatwoot_conversation_id = p_conversation_id
    )
    on conflict (organization_id, user_id, chatwoot_conversation_id)
    do update set last_read_at = greatest(public.lead_inbox_reads.last_read_at, excluded.last_read_at);

    return v_now;
end;
$$;

revoke all on function public.mark_lead_read(uuid, bigint, timestamptz) from public, anon;
grant execute on function public.mark_lead_read(uuid, bigint, timestamptz) to authenticated, service_role;

-- 2 ---------------------------------------------------------------------------------------------------------
create table if not exists public.lead_ad_attributions (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_conversation_id bigint not null,
    channel text not null default 'other',
    ad_id text,
    campaign_id text,
    campaign_name text not null,
    name_source text not null check (name_source in ('graph', 'headline', 'source_id')),
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    primary key (organization_id, chatwoot_conversation_id),
    constraint lead_ad_attributions_conversation_fk
        foreign key (organization_id, chatwoot_conversation_id)
        references cw.conversations_current_v2 (organization_id, chatwoot_conversation_id)
        on delete cascade
);

comment on table public.lead_ad_attributions is
    'De qué anuncio de Meta vino cada conversación (primer anuncio). La escribe chatwoot-label-webhook; la lee la columna «Campaña».';

create index if not exists lead_ad_attributions_campaign_idx
    on public.lead_ad_attributions (organization_id, campaign_id, first_seen_at)
    where campaign_id is not null;

alter table public.lead_ad_attributions enable row level security;
revoke all on public.lead_ad_attributions from anon, authenticated;
grant select, insert, update, delete on public.lead_ad_attributions to service_role;

-- La regla de la atribución: se queda el PRIMER anuncio (primer contacto). Lo único que mejora después es el
-- nombre del mismo anuncio: un título o un id se cambian por el nombre de la campaña de Graph cuando llega.
create or replace function public.record_lead_ad_attribution(
    p_organization_id uuid,
    p_conversation_id bigint,
    p_channel text,
    p_ad_id text,
    p_campaign_id text,
    p_campaign_name text,
    p_name_source text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_rows integer;
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    if nullif(btrim(coalesce(p_campaign_name, '')), '') is null
        or coalesce(p_name_source, '') not in ('graph', 'headline', 'source_id') then
        return false;
    end if;

    insert into public.lead_ad_attributions as a (
        organization_id, chatwoot_conversation_id, channel, ad_id, campaign_id, campaign_name, name_source,
        first_seen_at, last_seen_at
    )
    -- Sin canal, el de la conversación (el referral de Facebook e Instagram tiene la misma forma).
    select p_organization_id, p_conversation_id,
        coalesce(nullif(btrim(coalesce(p_channel, '')), ''), public.campaign_channel_kind(c.channel_type)),
        nullif(btrim(coalesce(p_ad_id, '')), ''), nullif(btrim(coalesce(p_campaign_id, '')), ''),
        left(btrim(p_campaign_name), 120), p_name_source, now(), now()
    from cw.conversations_current_v2 c
    where c.organization_id = p_organization_id
      and c.chatwoot_conversation_id = p_conversation_id
    on conflict (organization_id, chatwoot_conversation_id) do update set
        last_seen_at = now(),
        campaign_id = case
            when a.campaign_id is null and excluded.campaign_id is not null
                 and (a.ad_id is null or a.ad_id = excluded.ad_id) then excluded.campaign_id
            else a.campaign_id end,
        campaign_name = case
            when a.campaign_id is null and excluded.campaign_id is not null
                 and (a.ad_id is null or a.ad_id = excluded.ad_id) then excluded.campaign_name
            when a.name_source = 'source_id' and excluded.name_source = 'headline'
                 and a.ad_id is not distinct from excluded.ad_id then excluded.campaign_name
            else a.campaign_name end,
        name_source = case
            when a.campaign_id is null and excluded.campaign_id is not null
                 and (a.ad_id is null or a.ad_id = excluded.ad_id) then excluded.name_source
            when a.name_source = 'source_id' and excluded.name_source = 'headline'
                 and a.ad_id is not distinct from excluded.ad_id then excluded.name_source
            else a.name_source end,
        ad_id = coalesce(a.ad_id, excluded.ad_id);

    get diagnostics v_rows = row_count;
    return v_rows > 0;
end;
$$;

revoke all on function public.record_lead_ad_attribution(uuid, bigint, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_lead_ad_attribution(uuid, bigint, text, text, text, text, text) to service_role;

-- Relleno: el primer mensaje entrante con el referral de un anuncio de cada conversación. Las mismas reglas que
-- `readAdReferral` (_shared/campaign-from-referral.ts): Messenger/Instagram con `source` distinto de «ADS» no es un
-- anuncio; WhatsApp con `source_type` «post» no tiene id de anuncio. En una base vacía no inserta nada.
with referrals as (
    select m.organization_id, m.chatwoot_conversation_id, m.created_at_chatwoot as seen_at,
        c.channel_type,
        m.content_attributes->'referral' as r
    from cw.messages_v2 m
    join cw.conversations_current_v2 c
      on c.organization_id = m.organization_id
     and c.chatwoot_conversation_id = m.chatwoot_conversation_id
    where m.message_direction = 'incoming'
      and jsonb_typeof(m.content_attributes->'referral') = 'object'
),
parsed as (
    select organization_id, chatwoot_conversation_id, seen_at, channel_type,
        (r ? 'source' or r ? 'ad_id' or r ? 'ads_context_data') as is_messenger,
        upper(btrim(coalesce(r->>'source', ''))) as messenger_source,
        case when r ? 'source' or r ? 'ad_id' or r ? 'ads_context_data'
             then btrim(coalesce(r->>'ad_id', ''))
             else btrim(coalesce(r->>'source_id', '')) end as source_id,
        case when r ? 'source' or r ? 'ad_id' or r ? 'ads_context_data'
             then 'ad'
             else lower(btrim(coalesce(r->>'source_type', ''))) end as source_type,
        left(btrim(regexp_replace(coalesce(
            case when r ? 'source' or r ? 'ad_id' or r ? 'ads_context_data'
                 then r->'ads_context_data'->>'ad_title'
                 else r->>'headline' end, ''), '\s+', ' ', 'g')), 120) as headline
    from referrals
),
ads as (
    select distinct on (organization_id, chatwoot_conversation_id)
        organization_id, chatwoot_conversation_id, seen_at, channel_type, source_id, source_type, headline
    from parsed
    where (not is_messenger or messenger_source in ('', 'ADS'))
      and (source_id <> '' or headline <> '')
    order by organization_id, chatwoot_conversation_id, seen_at asc nulls last
)
insert into public.lead_ad_attributions (
    organization_id, chatwoot_conversation_id, channel, ad_id, campaign_id, campaign_name, name_source,
    first_seen_at, last_seen_at
)
select organization_id, chatwoot_conversation_id,
    public.campaign_channel_kind(channel_type),
    case when source_type <> 'post' and source_id ~ '^\d{5,25}$' then source_id end,
    null,
    case when headline <> '' then headline else left(source_id, 120) end,
    case when headline <> '' then 'headline' else 'source_id' end,
    coalesce(seen_at, now()), coalesce(seen_at, now())
from ads
on conflict (organization_id, chatwoot_conversation_id) do nothing;

-- 3 ---------------------------------------------------------------------------------------------------------
-- «Leads por atender» v5: la v4 de 20261216100000 sin un cambio de reglas, más tres columnas. La salida cambia, así
-- que la firma vieja se borra exacta antes (`drop … if exists` de otra firma no avisa).
drop function if exists public.leads_to_attend(uuid, integer, integer);

create or replace function public.leads_to_attend(p_organization_id uuid, p_days integer default 30, p_limit integer default 200)
returns table (
    conversation_id text,
    reason text,
    priority smallint,
    waiting_since timestamptz,
    product text,
    lead_name text,
    contact text,
    missing_fields text[],
    appointment_date date,
    appointment_time time,
    assigned_user_id uuid,
    assigned_user_name text,
    last_human_reply_at timestamptz,
    assigned_by text,
    last_incoming_at timestamptz,
    unread_count integer,
    channel_type text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    -- Nulo = ve todo el negocio. Si no, solo los leads asignados a esta persona (el asesor).
    v_scope_user uuid;
    -- Quién mira: el punto verde es por persona.
    v_reader uuid := auth.uid();
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;
    v_scope_user := case when public.lead_attend_sees_everything(p_organization_id) then null else auth.uid() end;

    return query
    with labelled as (
        select cv.chatwoot_conversation_id::text as conv_id,
            cv.chatwoot_conversation_id as conv_num,
            cv.channel_type as cv_channel_type,
            case when cv.labels && array['tiene_dudas'] then 'tiene_dudas' else 'gestion_humana' end as lead_label,
            cv.nombre_completo as cv_name,
            cv.celular as cv_phone,
            cv.correo as cv_email,
            coalesce(cv.last_message_at, cv.last_activity_at_chatwoot, cv.created_at_chatwoot, cv.created_at) as seen_at
        from cw.conversations_current_v2 cv
        where cv.organization_id = p_organization_id
          and cv.labels && array['tiene_dudas', 'gestion_humana']
    ),
    placed as (
        select l.*,
            la.assigned_user_id as owner_id,
            la.assigned_at as owner_since,
            la.assigned_by as owner_by,
            la.product_value as owner_product,
            case when l.lead_label = 'tiene_dudas' then 'asked_for_person'
                 when la.assigned_by in ('admin', 'transfer', 'claim') then 'assigned'
                 else 'handed_off' end as lead_reason,
            (case when l.lead_label = 'tiene_dudas' then 1
                  when la.assigned_by in ('admin', 'transfer', 'claim') then 2
                  else 3 end)::smallint as lead_rank
        from labelled l
        left join public.lead_assignments la
          on la.organization_id = p_organization_id
         and la.conversation_id = l.conv_id
         and la.status = 'open'
        where not exists (
            select 1 from public.lead_history_entries e
            where e.organization_id = p_organization_id
              and e.conversation_id = l.conv_id
              and e.returned_at is null
        )
          and not exists (
            select 1 from public.lead_attend_outcomes o
            where o.organization_id = p_organization_id
              and o.conversation_id = l.conv_id
              and o.created_at >= coalesce(la.assigned_at, '-infinity'::timestamptz)
        )
    ),
    final as (
        select p.conv_id, p.lead_reason, p.lead_rank,
            coalesce(p.owner_since, p.seen_at) as since,
            coalesce(p.owner_product, req.product) as lead_product,
            coalesce(req.lead_name, nullif(btrim(p.cv_name), '')) as lead_display_name,
            coalesce(req.contact, nullif(btrim(p.cv_phone), ''), nullif(btrim(p.cv_email), '')) as lead_contact,
            p.owner_id,
            coalesce(nullif(btrim(up.display_name), ''), up.email) as owner_name,
            (select max(h.replied_at) from public.lead_human_replies h
              where h.organization_id = p_organization_id
                and h.conversation_id = p.conv_id
                and h.replied_at >= coalesce(p.owner_since, p.seen_at)) as last_reply,
            p.owner_by,
            incoming.last_at as last_incoming,
            incoming.unread as unread,
            p.cv_channel_type as channel
        from placed p
        left join public.user_profiles up on up.id = p.owner_id
        left join public.lead_inbox_reads rd
          on rd.organization_id = p_organization_id
         and rd.user_id = v_reader
         and rd.chatwoot_conversation_id = p.conv_num
        left join lateral (
            select max(m.created_at_chatwoot) as last_at,
                (count(*) filter (where m.created_at_chatwoot > coalesce(rd.last_read_at, '-infinity'::timestamptz)))::integer as unread
            from cw.messages_v2 m
            where m.organization_id = p_organization_id
              and m.chatwoot_conversation_id = p.conv_num
              and m.message_direction = 'incoming'
              and coalesce(m.is_private, false) = false
        ) incoming on true
        left join lateral (
            select
                (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'full_name') as lead_name,
                coalesce((select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'phone'),
                    (select v.field_value #>> '{}' from public.lead_request_values v where v.request_id = r.id and v.field_key = 'email')) as contact,
                r.state->'captures'->>'producto_interes' as product
            from public.qualification_requests r
            where r.organization_id = p_organization_id and r.conversation_id = p.conv_id
            order by r.opened_at desc
            limit 1
        ) req on true
        where v_scope_user is null or p.owner_id = v_scope_user
    )
    select f.conv_id, f.lead_reason, f.lead_rank, f.since, f.lead_product, f.lead_display_name, f.lead_contact,
        '{}'::text[], null::date, null::time, f.owner_id, f.owner_name, f.last_reply, f.owner_by,
        f.last_incoming, coalesce(f.unread, 0), f.channel
    from final f
    order by f.lead_rank, f.since asc
    limit greatest(p_limit, 1);
end;
$$;

revoke all on function public.leads_to_attend(uuid, integer, integer) from public, anon;
grant execute on function public.leads_to_attend(uuid, integer, integer) to authenticated, service_role;

-- 4 ---------------------------------------------------------------------------------------------------------
create or replace function public.lead_ad_attribution_list(p_organization_id uuid)
returns table (
    conversation_id text,
    channel text,
    ad_id text,
    campaign_id text,
    campaign_name text,
    name_source text,
    first_seen_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select a.chatwoot_conversation_id::text, a.channel, a.ad_id, a.campaign_id, a.campaign_name, a.name_source,
        a.first_seen_at
    from public.lead_ad_attributions a
    where a.organization_id = p_organization_id;
end;
$$;

revoke all on function public.lead_ad_attribution_list(uuid) from public, anon;
grant execute on function public.lead_ad_attribution_list(uuid) to authenticated, service_role;

-- 5 ---------------------------------------------------------------------------------------------------------
-- Leads que trajo cada campaña de Meta (por su id, el mismo de Meta Ads Insights), cuántos tienen cita y cuántos
-- compraron. Cita = etiqueta de cita o de venta (una venta pasó por una cita); venta = `venta_exitosa`. Se cuentan
-- los leads que llegaron en el rango (por su primer anuncio).
create or replace function public.lead_ad_campaign_outcomes(
    p_organization_id uuid,
    p_from timestamptz default null,
    p_to timestamptz default null
)
returns table (
    campaign_id text,
    campaign_name text,
    leads integer,
    appointments integer,
    sales integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    return query
    select a.campaign_id,
        max(a.campaign_name),
        count(*)::integer,
        (count(*) filter (where c.labels && array['cita_agendada', 'cita_agendada_humano', 'venta_exitosa']))::integer,
        (count(*) filter (where c.labels && array['venta_exitosa']))::integer
    from public.lead_ad_attributions a
    join cw.conversations_current_v2 c
      on c.organization_id = a.organization_id
     and c.chatwoot_conversation_id = a.chatwoot_conversation_id
    where a.organization_id = p_organization_id
      and a.campaign_id is not null
      and (p_from is null or a.first_seen_at >= p_from)
      and (p_to is null or a.first_seen_at < p_to)
    group by a.campaign_id;
end;
$$;

revoke all on function public.lead_ad_campaign_outcomes(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.lead_ad_campaign_outcomes(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- 6 ---------------------------------------------------------------------------------------------------------
-- Los productos para el filtro: los del catálogo activo y los valores de `producto_interes` de las preguntas filtro,
-- del primer proyecto del negocio (el mismo que usa el reparto, invite-organization-member). La pantalla los une y
-- quita repetidos con `deriveAssignableProducts`.
create or replace function public.organization_catalog_products(p_organization_id uuid)
returns table (
    product text,
    category text,
    source text
)
language plpgsql
stable
security definer
set search_path = public, bre
as $$
declare
    v_project uuid;
begin
    if not (coalesce(auth.role(), '') = 'service_role'
        or public.is_organization_member(p_organization_id)
        or public.check_is_platform_admin()) then
        raise exception 'No autorizado' using errcode = '42501';
    end if;

    select p.id into v_project
    from bre.projects p
    where p.organization_id = p_organization_id
    order by p.created_at asc
    limit 1;
    if v_project is null then
        return;
    end if;

    return query
    select ci.name::text, ci.category::text, 'catalog'::text
    from bre.catalog_items ci
    where ci.project_id = v_project
      and coalesce(ci.is_active, true)
      and nullif(btrim(ci.name), '') is not null
    union all
    select qo.capture_value::text, null::text, 'qualifying'::text
    from bre.qualifying_options qo
    where qo.project_id = v_project
      and qo.capture_variable = 'producto_interes'
      and nullif(btrim(qo.capture_value), '') is not null;
end;
$$;

revoke all on function public.organization_catalog_products(uuid) from public, anon;
grant execute on function public.organization_catalog_products(uuid) to authenticated, service_role;
