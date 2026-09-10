-- Cobros en el Chat — Servicios (SL-PMO-016), Fase 1: datos.
--
-- El lead le paga al NEGOCIO dentro del chat. Dirección de dinero OPUESTA a
-- payment_intents/tax_documents (negocio -> Simplia). Por eso el prefijo
-- lead_payment_* es obligatorio y nunca se reutilizan esas tablas existentes.
--
-- Referencia de diseño: docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md
--
-- Verificado contra el esquema real antes de escribir esta migración (no contra
-- el documento, que tenía una versión simplificada del índice único de
-- scheduled_appointments):
--   - scheduled_appointments_status_check real: scheduled/cancelled/rescheduled/completed/no_show
--   - scheduled_appointments_activa_unica real: usa CASE para la clave
--     ('c:'||contact_id o 'v:'||conversation_id) + WHERE COALESCE(...) IS NOT NULL
--     (fix de colisión de IDs del 2026-08-17, 20260817060000_activa_unica_sin_colision_de_ids.sql)
--   - Funciones RLS reutilizadas tal cual existen: is_organization_member(uuid),
--     check_is_platform_admin(), organization_plan_tier(uuid),
--     get_organization_secret(uuid,text)/set_organization_secret(uuid,text,text)
--   - Trigger de updated_at reutilizado: public.update_updated_at()
--   - Bucket payment-proofs como referencia de límites: privado, 5 MB,
--     png/jpeg/pdf — se replica el mismo tope.
--
-- Decisión de RLS que refina lo escrito en el documento (§13.13): las escrituras
-- que cambian estado financiero (aprobar/rechazar/marcar pagado) NO se hacen vía
-- PostgREST autenticado con un rol chequeado en RLS — van por la función de
-- borde de la Fase 3 con service_role, que aplica el chequeo de rol en código,
-- igual que ya hace payments-onboarding-api con payment_intents/payment_reviews.
-- Las tablas de aquí son de solo lectura para usuarios autenticados; la única
-- excepción es organization_payment_settings, que sigue el mismo patrón de
-- configuración directa por PostgREST que organization_campaign_settings
-- (lectura de miembros, escritura solo si el plan es pagado).

begin;

-- ---------------------------------------------------------------------------
-- 1. organization_payment_settings — configuración por negocio
-- ---------------------------------------------------------------------------

create table public.organization_payment_settings (
    organization_id        uuid primary key references public.organizations(id) on delete cascade,
    enabled                boolean     not null default false,
    enabled_at             timestamptz,
    enabled_methods        text[]      not null default '{}',
    default_currency       text        not null default 'USD' check (char_length(default_currency) = 3),
    amount_mode            text        not null default 'fixed'
        check (amount_mode in ('fixed', 'percentage', 'catalog_price')),
    fixed_amount_cents     integer     check (fixed_amount_cents is null or fixed_amount_cents > 0),
    percentage_bps         integer     check (percentage_bps is null
                                              or percentage_bps between 100 and 10000),
    bank_accounts          jsonb       not null default '[]'::jsonb,
    payment_window_hours   integer     not null default 24  check (payment_window_hours between 1 and 72),
    reminder_offsets_min   integer[]   not null default '{60,360}',
    review_sla_hours       integer     not null default 24  check (review_sla_hours between 4 and 72),
    auto_approve_enabled   boolean     not null default false,
    refund_policy_text     text,
    updated_by             uuid references auth.users(id),
    created_at             timestamptz not null default now(),
    updated_at             timestamptz not null default now()
);

comment on table public.organization_payment_settings is
    'Config del módulo de Cobros por negocio (SL-PMO-016). El dinero fluye del lead al negocio: nunca confundir con billing_settings/organization_billing_profiles, que son negocio -> Simplia.';

-- enabled_at: no-retroactividad (RN-25) — solo un trigger lo escribe, nunca la app.
create or replace function public.set_payment_settings_enabled_at()
returns trigger
language plpgsql
as $$
begin
    if new.enabled = true and (old.enabled is distinct from true) then
        new.enabled_at := now();
    elsif new.enabled = false then
        new.enabled_at := null;
    end if;
    return new;
end;
$$;

create trigger organization_payment_settings_enabled_at
    before insert or update on public.organization_payment_settings
    for each row execute function public.set_payment_settings_enabled_at();

create trigger organization_payment_settings_updated_at
    before update on public.organization_payment_settings
    for each row execute function public.update_updated_at();

alter table public.organization_payment_settings enable row level security;

create policy organization_payment_settings_select on public.organization_payment_settings
    for select
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- Igual que organization_campaign_settings: escritura directa por PostgREST,
-- pero solo si el plan es pagado. La prueba gratuita no puede cobrar dinero
-- real a consumidores reales (SL-PMO-016 §13.12).
create policy organization_payment_settings_write on public.organization_payment_settings
    for all
    using (
        public.check_is_platform_admin()
        or (public.is_organization_member(organization_id)
            and public.organization_plan_tier(organization_id) = 'paid')
    )
    with check (
        public.check_is_platform_admin()
        or (public.is_organization_member(organization_id)
            and public.organization_plan_tier(organization_id) = 'paid')
    );

-- ---------------------------------------------------------------------------
-- 2. lead_payment_intents — la fila central
-- ---------------------------------------------------------------------------

-- Respalda la referencia corta (§11.5): un valor de secuencia codificado en
-- base 36 en vez de un recorte de UUID, para tener unicidad garantizada y no
-- solo probabilística.
create sequence public.lead_payment_short_ref_seq;

create table public.lead_payment_intents (
    id                      uuid primary key default gen_random_uuid(),
    organization_id         uuid not null references public.organizations(id) on delete cascade,
    bre_project_id          uuid references bre.projects(id) on delete set null,
    conversation_id         text not null,
    contact_id              text,
    -- Nullable: draft/awaiting_method (§6.1) existen ANTES de que el lead
    -- elija método de pago — "provider not null" habría sido incompatible
    -- con esos dos estados.
    provider                text
        check (provider in ('bank_transfer','payphone_link','kushki_link',
                            'datafast_link','deuna_link','manual_link')),
    status                  text not null default 'draft'
        check (status in ('draft','awaiting_method','awaiting_payment','proof_submitted',
                          'under_review','paid','partially_paid','rejected',
                          'expired','canceled','refunded')),
    currency                text    not null check (char_length(currency) = 3),
    amount_expected_cents   integer not null check (amount_expected_cents > 0),
    amount_confirmed_cents  integer check (amount_confirmed_cents is null
                                          or amount_confirmed_cents >= 0),
    concept                 text    not null,
    catalog_item_id         uuid references bre.catalog_items(id) on delete set null,
    provider_reference      text,
    short_reference         text,
    pay_url                 text,
    bank_account_snapshot   jsonb,
    expires_at              timestamptz,
    reminders_sent          integer not null default 0,
    claimed_at              timestamptz,
    claimed_until           timestamptz,
    reviewed_by             uuid references auth.users(id),
    reviewed_at             timestamptz,
    review_note             text,
    metadata                jsonb not null default '{}'::jsonb,
    created_at              timestamptz not null default now(),
    updated_at              timestamptz not null default now()
);

comment on table public.lead_payment_intents is
    'Un cobro en curso del lead al negocio. Estado y transiciones: SL-PMO-016 §6.';
comment on column public.lead_payment_intents.metadata is
    'Incluye pending_appointment cuando la compuerta de pago difirió crear la cita (SL-PMO-016 §13.17).';

-- Idempotencia: dos webhooks del mismo pago no crean dos filas.
create unique index lead_payment_intents_provider_ref_uidx
    on public.lead_payment_intents (organization_id, provider, provider_reference)
    where provider_reference is not null;

-- Una sola intención viva por conversación.
create unique index lead_payment_intents_one_open_per_conversation_uidx
    on public.lead_payment_intents (organization_id, conversation_id)
    where status in ('draft','awaiting_method','awaiting_payment',
                     'proof_submitted','under_review','partially_paid');

create unique index lead_payment_intents_short_ref_uidx
    on public.lead_payment_intents (organization_id, short_reference)
    where short_reference is not null;

create index lead_payment_intents_org_status_idx
    on public.lead_payment_intents (organization_id, status);

create trigger lead_payment_intents_updated_at
    before update on public.lead_payment_intents
    for each row execute function public.update_updated_at();

alter table public.lead_payment_intents enable row level security;

create policy lead_payment_intents_select on public.lead_payment_intents
    for select
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- Sin insert/update/delete autenticado: las mutaciones van por la función de
-- borde (Fase 3) con service_role, que aplica el chequeo de rol para aprobar/
-- rechazar en código, no en RLS.

-- ---------------------------------------------------------------------------
-- 3. lead_payment_proofs — un comprobante subido
-- ---------------------------------------------------------------------------

create table public.lead_payment_proofs (
    id                            uuid primary key default gen_random_uuid(),
    lead_payment_intent_id        uuid not null references public.lead_payment_intents(id) on delete cascade,
    organization_id               uuid not null references public.organizations(id) on delete cascade,
    storage_bucket                text not null default 'lead-payment-proofs',
    storage_path                  text not null,
    content_type                  text not null,
    file_size_bytes               integer not null check (file_size_bytes > 0
                                                          and file_size_bytes <= 5242880),
    vision_payload                jsonb,
    extracted_amount_cents        integer,
    extracted_paid_at             date,
    extracted_currency            text,
    extracted_bank                text,
    extracted_account_last4       text,
    extracted_document_number     text,
    extracted_confidence          numeric(4,3),
    check_amount_matches          boolean,
    check_account_is_ours         boolean,
    check_document_number_unused  boolean,
    check_currency_matches        boolean,
    status                        text not null default 'submitted'
        check (status in ('submitted','accepted','rejected','illegible','duplicate')),
    submitted_at                  timestamptz not null default now(),
    metadata                      jsonb not null default '{}'::jsonb
);

comment on table public.lead_payment_proofs is
    'Comprobante de transferencia subido por el lead. Verificación en tres pasos: SL-PMO-016 §5.7.';

-- Anti-replay: el control con mejor relación costo/beneficio del módulo.
create unique index lead_payment_proofs_document_number_uidx
    on public.lead_payment_proofs (organization_id, extracted_document_number)
    where extracted_document_number is not null;

create index lead_payment_proofs_intent_idx
    on public.lead_payment_proofs (lead_payment_intent_id);

alter table public.lead_payment_proofs enable row level security;

create policy lead_payment_proofs_select on public.lead_payment_proofs
    for select
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- ---------------------------------------------------------------------------
-- 4. lead_payment_events — auditoría insert-only
-- ---------------------------------------------------------------------------

create table public.lead_payment_events (
    id                      uuid primary key default gen_random_uuid(),
    organization_id         uuid not null references public.organizations(id) on delete cascade,
    lead_payment_intent_id  uuid not null references public.lead_payment_intents(id) on delete cascade,
    previous_status         text,
    new_status              text not null,
    caused_by               text not null,
    reason                  text,
    metadata                jsonb not null default '{}'::jsonb,
    created_at              timestamptz not null default now()
);

comment on table public.lead_payment_events is
    'Auditoría de solo inserción de cada transición de estado de un cobro. caused_by: bot | webhook | user:<uuid> | cron.';

create index lead_payment_events_intent_idx
    on public.lead_payment_events (lead_payment_intent_id, created_at);

alter table public.lead_payment_events enable row level security;

create policy lead_payment_events_select on public.lead_payment_events
    for select
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- ---------------------------------------------------------------------------
-- 5. lead_payment_webhook_events — callbacks crudos del proveedor
-- ---------------------------------------------------------------------------

create table public.lead_payment_webhook_events (
    id                      uuid primary key default gen_random_uuid(),
    organization_id         uuid references public.organizations(id) on delete cascade,
    lead_payment_intent_id  uuid references public.lead_payment_intents(id) on delete set null,
    provider                text not null,
    event_type              text,
    payload                 jsonb not null,
    headers                 jsonb,
    status                  text not null default 'received'
        check (status in ('received','processed','ignored','error')),
    error_message           text,
    received_at             timestamptz not null default now(),
    processed_at            timestamptz
);

comment on table public.lead_payment_webhook_events is
    'Tabla propia, NO provider_webhook_events (esa es negocio -> Simplia). SL-PMO-016 §11.2.';

create index lead_payment_webhook_events_intent_idx
    on public.lead_payment_webhook_events (lead_payment_intent_id);

alter table public.lead_payment_webhook_events enable row level security;

-- Solo platform_admin puede leer eventos crudos de webhook (pueden traer datos
-- sensibles del proveedor); el resto del acceso es service_role únicamente.
create policy lead_payment_webhook_events_admin_select on public.lead_payment_webhook_events
    for select
    using (public.check_is_platform_admin());

-- ---------------------------------------------------------------------------
-- 6. lead_sales_documents — comprobante/factura del negocio a su cliente
-- ---------------------------------------------------------------------------

create table public.lead_sales_documents (
    id                          uuid primary key default gen_random_uuid(),
    organization_id             uuid not null references public.organizations(id) on delete cascade,
    lead_payment_intent_id      uuid references public.lead_payment_intents(id) on delete set null,
    document_number             text,
    sri_authorization_number    text,
    customer_name               text,
    customer_tax_id              text,
    customer_tax_id_country     text,
    customer_email               text,
    concept                      text,
    currency                    text check (currency is null or char_length(currency) = 3),
    subtotal_cents               integer,
    tax_cents                    integer,
    total_cents                  integer,
    line_items                   jsonb not null default '[]'::jsonb,
    pdf_storage_path             text,
    issued_at                    timestamptz,
    metadata                     jsonb not null default '{}'::jsonb,
    created_at                   timestamptz not null default now(),
    updated_at                   timestamptz not null default now()
);

comment on table public.lead_sales_documents is
    'Paralela a tax_documents pero para negocio -> SU cliente. Nunca la misma tabla (SL-PMO-016 §15).';

create index lead_sales_documents_intent_idx
    on public.lead_sales_documents (lead_payment_intent_id);

create trigger lead_sales_documents_updated_at
    before update on public.lead_sales_documents
    for each row execute function public.update_updated_at();

alter table public.lead_sales_documents enable row level security;

create policy lead_sales_documents_select on public.lead_sales_documents
    for select
    using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

-- ---------------------------------------------------------------------------
-- 7. Bucket de comprobantes
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lead-payment-proofs', 'lead-payment-proofs', false, 5242880,
        array['image/png','image/jpeg','application/pdf'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 8. scheduled_appointments: nuevo estado pending_payment
-- ---------------------------------------------------------------------------

alter table public.scheduled_appointments
    drop constraint scheduled_appointments_status_check,
    add  constraint scheduled_appointments_status_check
         check (status = any (array['scheduled','cancelled','rescheduled',
                                     'completed','no_show','pending_payment']));

-- El índice único parcial real usa una expresión CASE para la clave (fix de
-- colisión de IDs, 20260817060000) — se replica exacta, solo se agrega el
-- estado nuevo a la lista del WHERE. Sin esto, dos leads podrían reservar y
-- pagar el mismo cupo mientras uno está en pending_payment.
drop index public.scheduled_appointments_activa_unica;

create unique index scheduled_appointments_activa_unica
    on public.scheduled_appointments (
        bre_project_id, appointment_date, appointment_time,
        (case
            when contact_id is not null then 'c:' || contact_id
            else 'v:' || conversation_id
        end)
    )
    where status in ('scheduled', 'rescheduled', 'pending_payment')
      and coalesce(contact_id, conversation_id) is not null;

-- ---------------------------------------------------------------------------
-- 9. Motor de reclamo (patrón de Campañas: Postgres decide, n8n solo ejecuta)
-- ---------------------------------------------------------------------------

create table public.n8n_lead_payments_sent (
    lead_payment_intent_id  uuid not null references public.lead_payment_intents(id) on delete cascade,
    step_key                text not null,
    sent_at                 timestamptz not null default now(),
    primary key (lead_payment_intent_id, step_key)
);

comment on table public.n8n_lead_payments_sent is
    'Garantía de entrega como máximo una vez para recordatorios/avisos de cobro. INSERT ... ON CONFLICT DO NOTHING es la garantía, no una sola ejecución viva.';

create or replace function public.claim_due_lead_payments(p_limit integer default 50)
returns table (
    lead_payment_intent_id  uuid,
    organization_id         uuid,
    bre_project_id          uuid,
    conversation_id         text,
    step_key                text,
    url_chatwoot            text,
    chatwoot_api_token      text
)
language plpgsql
security definer
set search_path = public, bre, cw
as $$
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'claim_due_lead_payments: solo service_role o conexión directa';
    end if;

    return query
    with candidates as (
        select
            lpi.id as lead_payment_intent_id,
            lpi.organization_id,
            lpi.bre_project_id,
            lpi.conversation_id,
            lpi.reminders_sent,
            lpi.expires_at,
            ops.reminder_offsets_min,
            lpi.created_at
        from public.lead_payment_intents lpi
        join public.organization_payment_settings ops
            on ops.organization_id = lpi.organization_id
        where lpi.status = 'awaiting_payment'
          and ops.enabled = true
          and public.organization_plan_tier(lpi.organization_id) = 'paid'
          -- no-retroactividad: solo intenciones creadas tras activar Cobros
          and (ops.enabled_at is null or lpi.created_at >= ops.enabled_at)
    ),
    due as (
        select
            c.*,
            ('reminder_' || idx)::text as step_key,
            c.created_at + (offset_min || ' minutes')::interval as due_at
        from candidates c
        cross join lateral unnest(c.reminder_offsets_min) with ordinality as o(offset_min, idx)
        where c.reminders_sent < idx
    ),
    eligible as (
        select d.*
        from due d
        where now() >= d.due_at
          and not exists (
              select 1 from public.n8n_lead_payments_sent s
              where s.lead_payment_intent_id = d.lead_payment_intent_id
                and s.step_key = d.step_key
          )
        order by d.due_at
        limit p_limit
    ),
    claimed as (
        insert into public.n8n_lead_payments_sent (lead_payment_intent_id, step_key)
        select e.lead_payment_intent_id, e.step_key from eligible e
        on conflict do nothing
        returning lead_payment_intent_id, step_key
    )
    select
        cl.lead_payment_intent_id,
        e.organization_id,
        e.bre_project_id,
        e.conversation_id,
        cl.step_key,
        rtrim(coalesce(oca.chatwoot_base_url, 'https://app.chatwoot.com'), '/')
            || '/api/v1/accounts/' || oca.chatwoot_account_id || '/' as url_chatwoot,
        public.get_organization_secret(e.organization_id, 'chatwoot_api_token') as chatwoot_api_token
    from claimed cl
    join eligible e on e.lead_payment_intent_id = cl.lead_payment_intent_id
    join public.organization_chatwoot_accounts oca on oca.organization_id = e.organization_id;
end;
$$;

revoke all on function public.claim_due_lead_payments(integer) from public, anon, authenticated;
grant execute on function public.claim_due_lead_payments(integer) to service_role;

create or replace function public.release_lead_payment_claim(
    p_lead_payment_intent_id uuid,
    p_step_key text,
    p_outcome text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not (auth.role() is null or auth.role() = 'service_role') then
        raise exception 'release_lead_payment_claim: solo service_role o conexión directa';
    end if;

    if p_outcome not in ('sent', 'skipped', 'failed') then
        raise exception 'release_lead_payment_claim: outcome inválido %', p_outcome;
    end if;

    if p_outcome = 'failed' then
        delete from public.n8n_lead_payments_sent
        where lead_payment_intent_id = p_lead_payment_intent_id
          and step_key = p_step_key;
    else
        update public.lead_payment_intents
        set reminders_sent = reminders_sent + 1
        where id = p_lead_payment_intent_id;
    end if;
end;
$$;

revoke all on function public.release_lead_payment_claim(uuid, text, text) from public, anon, authenticated;
grant execute on function public.release_lead_payment_claim(uuid, text, text) to service_role;

commit;
