-- Fase E del RBAC interno (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md,
-- PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md §13): plataforma de marketing por
-- correo de SIMPLIA hacia SUS PROPIOS prospectos/clientes — no confundir con
-- `organization_campaign_settings`/"Campañas de Seguimiento", que es una
-- feature del NEGOCIO CLIENTE hacia sus propios leads (docs/campaigns/).
--
-- Tablas en `public` con prefijo `mkt_`, NO en un schema `mkt` nuevo: la
-- primera versión de esta migración sí creaba un schema `mkt` separado, y se
-- revirtió antes de aplicarse — exponer un schema nuevo a PostgREST exige un
-- cambio de configuración del proyecto (Dashboard → API → Exposed schemas)
-- que ninguna migración SQL puede hacer, EXACTAMENTE la misma lección que ya
-- dejó escrita la Fase A sobre por qué el RBAC interno vive en
-- `public.internal_*` y no en un schema `admin` (ver
-- 20260826120000_internal_admin_rbac_foundation.sql). Sin esto,
-- `supabase.schema('mkt').from(...)` desde marketing-api habría fallado con
-- cualquier clave, incluida service_role — la restricción de "exposed
-- schemas" de PostgREST aplica a TODA request HTTP contra su API, sin
-- importar el rol con el que se autentique.
--
-- Acceso: nunca RLS por organización (no hay organización dueña de estos
-- datos, son la base de contactos de Simplia) — RLS habilitada pero SIN
-- políticas para `authenticated`/`anon` en ninguna tabla (deny-all por
-- defecto): todo el acceso pasa por marketing-api (service_role), que aplica
-- el control real vía el RBAC interno (manage_marketing/operate_marketing/
-- approve_marketing_campaign/view_analytics). A diferencia de
-- internal_role_assignments/audit_events (Fase A), aquí no hay ningún caso
-- de autoservicio que justifique una política de lectura directa.

-- ============================================================
-- 1. Contactos
-- ============================================================

create table public.mkt_contact_sources (
    id uuid primary key default gen_random_uuid(),
    code text not null unique check (char_length(trim(code)) between 2 and 60),
    label text not null,
    description text,
    created_at timestamptz not null default now()
);
comment on table public.mkt_contact_sources is 'De dónde vino un contacto: alta de prueba, formulario de newsletter, importación manual, base de clientes, etc.';

insert into public.mkt_contact_sources (code, label, description) values
    ('trial_signup', 'Alta de prueba gratuita', 'Se registró para la prueba gratuita de SimpliaLeads.'),
    ('customer_base', 'Base de clientes activos', 'Organización con suscripción activa u onboarding en curso.'),
    ('manual_import', 'Importación manual', 'Cargado a mano desde /admin (evento, lista externa, etc.).'),
    ('newsletter_form', 'Formulario de newsletter', 'Se suscribió voluntariamente desde un formulario público.');

create table public.mkt_contacts (
    id uuid primary key default gen_random_uuid(),
    email text not null unique check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
    first_name text,
    last_name text,
    company_name text,
    source_id uuid not null references public.mkt_contact_sources(id) on delete restrict,
    -- Vínculo opcional a una organización real, cuando se conoce (p. ej.
    -- viene de customer_base) — NUNCA obligatorio: muchos contactos de
    -- marketing no son ni serán clientes.
    organization_id uuid references public.organizations(id) on delete set null,
    status text not null default 'active' check (status in ('active', 'unsubscribed', 'bounced', 'complained')),
    tags text[] not null default '{}'::text[],
    notes text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index mkt_contacts_source_idx on public.mkt_contacts (source_id);
create index mkt_contacts_organization_idx on public.mkt_contacts (organization_id) where organization_id is not null;
create index mkt_contacts_status_idx on public.mkt_contacts (status);
create index mkt_contacts_tags_idx on public.mkt_contacts using gin (tags);

drop trigger if exists update_mkt_contacts_updated_at on public.mkt_contacts;
create trigger update_mkt_contacts_updated_at
    before update on public.mkt_contacts
    for each row execute function public.update_updated_at();

create table public.mkt_contact_consents (
    id uuid primary key default gen_random_uuid(),
    contact_id uuid not null references public.mkt_contacts(id) on delete cascade,
    consent_given boolean not null,
    method text not null check (method in ('signup_checkbox', 'existing_customer_relationship', 'manual_import', 'admin_override')),
    source_detail text,
    ip text,
    recorded_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);
comment on table public.mkt_contact_consents is 'Rastro histórico de consentimiento — insert-only, nunca se actualiza una fila existente; el estado vigente es la más reciente por contact_id.';
create index mkt_contact_consents_contact_idx on public.mkt_contact_consents (contact_id, created_at desc);

-- Suprimidos: NUNCA se les envía nada, sin importar segmento/campaña. Se
-- llena automáticamente desde eventos del proveedor (rebote duro, queja,
-- baja) y también admite entradas manuales. Es la ÚLTIMA barrera, aplicada
-- justo antes de cada envío — nunca solo al armar el segmento.
create table public.mkt_suppression_entries (
    id uuid primary key default gen_random_uuid(),
    email text not null unique check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
    reason text not null check (reason in ('unsubscribed', 'hard_bounce', 'complaint', 'manual')),
    detail text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);
comment on table public.mkt_suppression_entries is 'Lista de supresión — se consulta por email normalizado justo antes de cada envío, nunca se borra (solo se referencia).';

-- ============================================================
-- 2. Segmentos
-- ============================================================

create table public.mkt_segments (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    description text,
    -- Reglas como jsonb estructurado y deliberadamente simple (no un query
    -- builder genérico): { sourceIds?: uuid[], statuses?: text[], tags?: text[],
    -- organizationIdIsNull?: boolean, search?: string }. Todas las claves
    -- presentes se combinan con AND; un array vacío/ausente no filtra por esa
    -- clave. Validado en el backend, no con un CHECK (la forma es más rica
    -- que lo que un CHECK puede expresar con claridad).
    rules jsonb not null default '{}'::jsonb,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
drop trigger if exists update_mkt_segments_updated_at on public.mkt_segments;
create trigger update_mkt_segments_updated_at
    before update on public.mkt_segments
    for each row execute function public.update_updated_at();

-- ============================================================
-- 3. Plantillas
-- ============================================================

create table public.mkt_email_templates (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    subject text not null,
    html_body text not null,
    -- Variables disponibles para interpolar en subject/html_body, p. ej.
    -- ["firstName","companyName"] — documental, no valida el contenido.
    variables text[] not null default '{}'::text[],
    is_active boolean not null default true,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
drop trigger if exists update_mkt_email_templates_updated_at on public.mkt_email_templates;
create trigger update_mkt_email_templates_updated_at
    before update on public.mkt_email_templates
    for each row execute function public.update_updated_at();

-- ============================================================
-- 4. Remitentes verificados
-- ============================================================

-- Registro de qué remitentes ya están verificados del lado de Resend
-- (dominio/dirección) — NO hace la verificación DNS/DKIM en sí (eso vive en
-- el dashboard de Resend); solo evita que una campaña use un remitente que
-- todavía no puede entregar.
create table public.mkt_sender_domains (
    id uuid primary key default gen_random_uuid(),
    from_address text not null unique,
    display_name text not null,
    is_verified boolean not null default false,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

-- ============================================================
-- 5. Campañas
-- ============================================================

create table public.mkt_campaigns (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    template_id uuid not null references public.mkt_email_templates(id) on delete restrict,
    segment_id uuid not null references public.mkt_segments(id) on delete restrict,
    sender_domain_id uuid not null references public.mkt_sender_domains(id) on delete restrict,
    status text not null default 'draft' check (status in (
        'draft', 'pending_approval', 'approved', 'scheduled', 'sending', 'sent', 'paused', 'canceled', 'failed'
    )),
    -- Se marca sola al calcular la audiencia (ver la lógica de
    -- resolveAudienceAndMassFlag en marketing-api) — nunca la elige quien
    -- crea la campaña, para que no se pueda evadir el umbral de aprobación
    -- simplemente desmarcando una casilla.
    is_mass boolean not null default false,
    scheduled_at timestamptz,
    sent_at timestamptz,
    approval_request_id uuid references public.approval_requests(id) on delete set null,
    created_by uuid not null references auth.users(id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index mkt_campaigns_status_idx on public.mkt_campaigns (status);
drop trigger if exists update_mkt_campaigns_updated_at on public.mkt_campaigns;
create trigger update_mkt_campaigns_updated_at
    before update on public.mkt_campaigns
    for each row execute function public.update_updated_at();

-- Snapshot de la audiencia resuelta — se recalcula justo antes de cada envío
-- (nunca se reutiliza un snapshot viejo), así que esta tabla siempre refleja
-- el intento de envío más reciente de esa campaña.
create table public.mkt_campaign_audiences (
    id uuid primary key default gen_random_uuid(),
    campaign_id uuid not null references public.mkt_campaigns(id) on delete cascade,
    contact_id uuid not null references public.mkt_contacts(id) on delete cascade,
    resolved_at timestamptz not null default now(),
    unique (campaign_id, contact_id)
);
create index mkt_campaign_audiences_campaign_idx on public.mkt_campaign_audiences (campaign_id);

create table public.mkt_campaign_messages (
    id uuid primary key default gen_random_uuid(),
    campaign_id uuid not null references public.mkt_campaigns(id) on delete cascade,
    contact_id uuid not null references public.mkt_contacts(id) on delete cascade,
    provider_message_id text,
    status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'bounced', 'failed', 'suppressed')),
    error_message text,
    created_at timestamptz not null default now(),
    unique (campaign_id, contact_id)
);
create index mkt_campaign_messages_campaign_idx on public.mkt_campaign_messages (campaign_id);
create index mkt_campaign_messages_provider_id_idx on public.mkt_campaign_messages (provider_message_id) where provider_message_id is not null;

-- Eventos de entregabilidad, alimentados por el webhook de Resend.
create table public.mkt_email_events (
    id uuid primary key default gen_random_uuid(),
    campaign_message_id uuid not null references public.mkt_campaign_messages(id) on delete cascade,
    event_type text not null check (event_type in ('sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed')),
    payload jsonb not null default '{}'::jsonb,
    occurred_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);
create index mkt_email_events_message_idx on public.mkt_email_events (campaign_message_id);
create index mkt_email_events_type_idx on public.mkt_email_events (event_type);

-- Registro MANUAL de conversión (p. ej. "este contacto pasó a ser cliente
-- pagante después de esta campaña") — deliberadamente sin atribución
-- automática, que exigiría un modelo de atribución completo fuera de
-- alcance de esta fase.
create table public.mkt_campaign_conversions (
    id uuid primary key default gen_random_uuid(),
    campaign_id uuid not null references public.mkt_campaigns(id) on delete cascade,
    contact_id uuid not null references public.mkt_contacts(id) on delete cascade,
    conversion_type text not null check (conversion_type in ('trial_started', 'subscription_started', 'other')),
    notes text,
    recorded_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

-- ============================================================
-- 6. Configuración
-- ============================================================

-- Mismo patrón clave→jsonb que public.billing_settings.
create table public.mkt_marketing_settings (
    key text primary key,
    value jsonb not null,
    updated_at timestamptz not null default now()
);
insert into public.mkt_marketing_settings (key, value) values
    ('mass_campaign_threshold', '{"minRecipients": 5000, "minPercentOfBase": 50}'::jsonb);
comment on table public.mkt_marketing_settings is 'Config de marketing (umbral de campaña masiva, etc.) — ajustable sin redeploy, mismo patrón que public.billing_settings.';

-- ============================================================
-- 7. RLS — deny-all para authenticated/anon, todo vía service_role
-- ============================================================

do $$
declare
    t text;
begin
    foreach t in array array[
        'mkt_contact_sources', 'mkt_contacts', 'mkt_contact_consents', 'mkt_suppression_entries',
        'mkt_segments', 'mkt_email_templates', 'mkt_sender_domains', 'mkt_campaigns',
        'mkt_campaign_audiences', 'mkt_campaign_messages', 'mkt_email_events',
        'mkt_campaign_conversions', 'mkt_marketing_settings'
    ]
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant all on public.%I to service_role', t);
    end loop;
end $$;
