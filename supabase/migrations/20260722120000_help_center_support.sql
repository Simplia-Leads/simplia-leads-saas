-- Help Center, internal support operations, and billing-profile audit trail.
-- Customer-facing help remains disabled until approved content is published.

create table if not exists public.help_center_settings (
    id text primary key default 'default' check (id = 'default'),
    is_enabled boolean not null default false,
    minimum_published_videos integer not null default 12 check (minimum_published_videos >= 12),
    support_email text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.help_videos (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    title text not null check (char_length(trim(title)) between 2 and 180),
    description text not null default '',
    category text not null check (category in ('start', 'onboarding', 'integrations', 'dashboard', 'billing', 'team', 'settings', 'support')),
    priority text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
    duration_seconds integer check (duration_seconds is null or duration_seconds between 1 and 300),
    video_url text,
    thumbnail_url text,
    transcript text,
    audience_roles text[] not null default array['company_owner', 'company_admin', 'project_admin', 'marketing', 'operator', 'viewer']::text[],
    display_order integer not null default 0,
    is_start_here boolean not null default false,
    status text not null default 'draft' check (status in ('draft', 'published', 'future', 'archived')),
    content_version integer not null default 1 check (content_version > 0),
    last_reviewed_at timestamptz,
    published_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.help_faq_items (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    category text not null check (category in ('start', 'onboarding', 'integrations', 'dashboard', 'billing', 'team', 'settings', 'support')),
    question text not null check (char_length(trim(question)) between 4 and 240),
    answer text not null check (char_length(trim(answer)) between 2 and 4000),
    related_video_id uuid references public.help_videos(id) on delete set null,
    audience_roles text[] not null default array['company_owner', 'company_admin', 'project_admin', 'marketing', 'operator', 'viewer']::text[],
    display_order integer not null default 0,
    status text not null default 'draft' check (status in ('draft', 'published', 'future', 'archived')),
    content_version integer not null default 1 check (content_version > 0),
    last_reviewed_at timestamptz,
    published_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.help_center_events (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    event_name text not null check (event_name in (
        'help_center_viewed',
        'tutorial_video_clicked',
        'faq_category_opened',
        'faq_item_opened',
        'support_contact_clicked'
    )),
    metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
    created_at timestamptz not null default now()
);

create table if not exists public.support_channels (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid references public.organizations(id) on delete cascade,
    channel_type text not null check (channel_type in ('whatsapp_group', 'whatsapp_general', 'email')),
    label text not null check (char_length(trim(label)) between 2 and 120),
    destination text not null check (char_length(trim(destination)) between 4 and 1000),
    status text not null default 'active' check (status in ('active', 'migrated', 'archived')),
    assigned_owner_id uuid references auth.users(id) on delete set null,
    notes text,
    migrated_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create sequence if not exists public.support_ticket_number_seq start with 1;

create table if not exists public.support_tickets (
    id uuid primary key default gen_random_uuid(),
    ticket_number text not null unique default ('SUP-' || lpad(nextval('public.support_ticket_number_seq')::text, 6, '0')),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    requester_user_id uuid references auth.users(id) on delete set null,
    contact_name text,
    contact_phone text,
    contact_email text,
    source_channel text not null default 'internal' check (source_channel in ('whatsapp_group', 'whatsapp_general', 'dashboard', 'email', 'internal')),
    module text not null check (char_length(trim(module)) between 2 and 80),
    category text not null check (category in (
        'platform_usage', 'data_metrics', 'reports', 'conversations', 'followup',
        'billing', 'payments', 'plan_change', 'cancellation', 'technical_error',
        'configuration', 'feature_request'
    )),
    priority text not null default 'p2' check (priority in ('p0', 'p1', 'p2', 'p3')),
    status text not null default 'new' check (status in (
        'new', 'in_review', 'waiting_customer', 'escalated_technical',
        'escalated_commercial', 'resolved', 'closed'
    )),
    title text not null check (char_length(trim(title)) between 4 and 180),
    description text not null check (char_length(trim(description)) between 4 and 8000),
    assigned_to uuid references auth.users(id) on delete set null,
    first_response_due_at timestamptz,
    resolution_due_at timestamptz,
    first_responded_at timestamptz,
    resolution_notes text,
    should_be_faq boolean not null default false,
    should_be_video boolean not null default false,
    should_be_bug boolean not null default false,
    should_be_improvement boolean not null default false,
    created_by uuid references auth.users(id) on delete set null,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    resolved_at timestamptz,
    closed_at timestamptz
);

create table if not exists public.support_ticket_updates (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.support_tickets(id) on delete cascade,
    actor_user_id uuid references auth.users(id) on delete set null,
    update_type text not null check (update_type in ('created', 'note', 'status_change', 'assignment', 'priority_change', 'resolution', 'attachment')),
    body text,
    metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
    is_internal boolean not null default true,
    created_at timestamptz not null default now()
);

create table if not exists public.support_ticket_attachments (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.support_tickets(id) on delete cascade,
    storage_path text not null unique,
    file_name text not null,
    content_type text not null,
    size_bytes bigint not null check (size_bytes between 1 and 10485760),
    uploaded_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create table if not exists public.organization_billing_profile_audit (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    changed_by uuid references auth.users(id) on delete set null,
    previous_values jsonb not null,
    new_values jsonb not null,
    created_at timestamptz not null default now()
);

create index if not exists help_videos_public_idx on public.help_videos(status, display_order);
create index if not exists help_faq_items_public_idx on public.help_faq_items(status, category, display_order);
create index if not exists help_center_events_org_date_idx on public.help_center_events(organization_id, created_at desc);
create index if not exists help_center_events_name_date_idx on public.help_center_events(event_name, created_at desc);
create index if not exists support_channels_org_status_idx on public.support_channels(organization_id, status);
create unique index if not exists support_channels_active_org_type_idx
    on public.support_channels(organization_id, channel_type)
    where organization_id is not null and status = 'active';
create unique index if not exists support_channels_active_global_type_idx
    on public.support_channels(channel_type)
    where organization_id is null and status = 'active';
create index if not exists support_tickets_queue_idx on public.support_tickets(status, priority, resolution_due_at);
create index if not exists support_tickets_org_date_idx on public.support_tickets(organization_id, created_at desc);
create index if not exists support_ticket_updates_ticket_idx on public.support_ticket_updates(ticket_id, created_at);
create index if not exists billing_profile_audit_org_idx on public.organization_billing_profile_audit(organization_id, created_at desc);

alter table public.help_center_settings enable row level security;
alter table public.help_videos enable row level security;
alter table public.help_faq_items enable row level security;
alter table public.help_center_events enable row level security;
alter table public.support_channels enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_ticket_updates enable row level security;
alter table public.support_ticket_attachments enable row level security;
alter table public.organization_billing_profile_audit enable row level security;

revoke all on public.help_center_settings, public.help_videos, public.help_faq_items,
    public.help_center_events, public.support_channels, public.support_tickets,
    public.support_ticket_updates, public.support_ticket_attachments,
    public.organization_billing_profile_audit from anon, authenticated;
grant all on public.help_center_settings, public.help_videos, public.help_faq_items,
    public.help_center_events, public.support_channels, public.support_tickets,
    public.support_ticket_updates, public.support_ticket_attachments,
    public.organization_billing_profile_audit to service_role;
grant usage, select on sequence public.support_ticket_number_seq to service_role;

drop trigger if exists update_help_center_settings_updated_at on public.help_center_settings;
create trigger update_help_center_settings_updated_at before update on public.help_center_settings
    for each row execute function public.update_updated_at();
drop trigger if exists update_help_videos_updated_at on public.help_videos;
create trigger update_help_videos_updated_at before update on public.help_videos
    for each row execute function public.update_updated_at();
drop trigger if exists update_help_faq_items_updated_at on public.help_faq_items;
create trigger update_help_faq_items_updated_at before update on public.help_faq_items
    for each row execute function public.update_updated_at();
drop trigger if exists update_support_channels_updated_at on public.support_channels;
create trigger update_support_channels_updated_at before update on public.support_channels
    for each row execute function public.update_updated_at();
drop trigger if exists update_support_tickets_updated_at on public.support_tickets;
create trigger update_support_tickets_updated_at before update on public.support_tickets
    for each row execute function public.update_updated_at();

create or replace function public.audit_organization_billing_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if old.ruc is distinct from new.ruc
        or old.razon_social is distinct from new.razon_social
        or old.direccion is distinct from new.direccion
        or old.telefono is distinct from new.telefono
        or old.billing_email is distinct from new.billing_email then
        insert into public.organization_billing_profile_audit (
            organization_id,
            changed_by,
            previous_values,
            new_values
        ) values (
            new.organization_id,
            auth.uid(),
            jsonb_build_object(
                'ruc', old.ruc,
                'razon_social', old.razon_social,
                'direccion', old.direccion,
                'telefono', old.telefono,
                'billing_email', old.billing_email
            ),
            jsonb_build_object(
                'ruc', new.ruc,
                'razon_social', new.razon_social,
                'direccion', new.direccion,
                'telefono', new.telefono,
                'billing_email', new.billing_email
            )
        );
    end if;
    return new;
end;
$$;

revoke execute on function public.audit_organization_billing_profile_change() from public, anon, authenticated;
grant execute on function public.audit_organization_billing_profile_change() to service_role;

drop trigger if exists audit_organization_billing_profile_update on public.organization_billing_profiles;
create trigger audit_organization_billing_profile_update
    after update on public.organization_billing_profiles
    for each row execute function public.audit_organization_billing_profile_change();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'support-attachments',
    'support-attachments',
    false,
    10485760,
    array['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'video/mp4']
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into public.help_center_settings (id, is_enabled, minimum_published_videos, support_email)
values ('default', false, 12, 'soporte@simpliaconsulting.com')
on conflict (id) do nothing;

insert into public.support_channels (organization_id, channel_type, label, destination, status)
values (null, 'email', 'Correo de soporte', 'soporte@simpliaconsulting.com', 'active')
on conflict do nothing;

insert into public.help_videos (
    slug, title, description, category, priority, duration_seconds,
    display_order, is_start_here, status, audience_roles
) values
    ('bienvenida-simplia-leads', 'Bienvenida a SimpliaLeads', 'Qué es la plataforma, para qué sirve y cómo debe usarla Gerencia.', 'start', 'critical', 180, 1, true, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('acceso-navegacion-filtros-exportacion', 'Acceso, navegación, filtros y exportación', 'Login, navegación, filtros, fechas, actualización y exportación.', 'start', 'critical', 300, 2, true, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('ruta-general-onboarding', 'Ruta general del onboarding', 'Recorrido desde el pago aprobado hasta la activación y el dashboard.', 'onboarding', 'high', 240, 3, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('fuentes-contexto-negocio', 'Fuentes y contexto del negocio', 'Cómo se recopila y valida el contexto comercial del negocio.', 'onboarding', 'high', 240, 4, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('objetivo-agenda-sedes-campos', 'Objetivo, agenda, sedes y campos del lead', 'Configuración del objetivo comercial y de los datos que debe solicitar el asistente.', 'onboarding', 'high', 300, 5, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('estilo-asistente-generacion', 'Estilo del asistente y generación', 'Tono, estilo y revisión de la configuración del asistente.', 'onboarding', 'high', 240, 6, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('integracion-meta-ads-insights', 'Integración Meta Ads Insights', 'Account ID, token y uso de los datos de campañas.', 'integrations', 'high', 300, 7, false, 'draft', array['company_owner','company_admin']),
    ('integracion-meta-capi', 'Integración Meta CAPI', 'Dataset ID y envío de eventos de conversión a Meta.', 'integrations', 'high', 300, 8, false, 'draft', array['company_owner']),
    ('integracion-google-calendar', 'Integración Google Calendar', 'Conexión de agenda para negocios que trabajan con reuniones.', 'integrations', 'medium', 240, 9, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('leer-estrategia', 'Cómo leer Estrategia', 'KPIs comerciales, conversiones, ganancias y datos en cero.', 'dashboard', 'critical', 300, 10, true, 'draft', array['company_owner','company_admin','project_admin','viewer']),
    ('leer-embudo', 'Cómo leer Embudo', 'Etapas, pérdida de oportunidades y cuellos de botella.', 'dashboard', 'high', 300, 11, false, 'draft', array['company_owner','company_admin','project_admin','marketing','viewer']),
    ('usar-operacion', 'Cómo usar Operación', 'Tiempo de respuesta, responsables y desempeño operativo.', 'dashboard', 'high', 300, 12, false, 'draft', array['company_owner','company_admin','project_admin','viewer']),
    ('usar-seguimiento', 'Cómo usar Seguimiento', 'Cola diaria, acciones humanas, citas y venta manual.', 'dashboard', 'critical', 300, 13, true, 'draft', array['company_owner','company_admin','project_admin','operator']),
    ('revisar-conversaciones', 'Cómo revisar Conversaciones', 'Historial, búsqueda, auditoría y contexto del lead.', 'dashboard', 'critical', 300, 14, true, 'draft', array['company_owner','company_admin','project_admin']),
    ('rendimiento-humano', 'Cómo leer Rendimiento Humano', 'Citas, ventas, intervención humana y conversión.', 'dashboard', 'medium', 300, 15, false, 'draft', array['company_owner','company_admin','project_admin','operator','viewer']),
    ('tendencias-calidad', 'Cómo leer Tendencias y Calidad', 'Canales, campañas, patrones, scoring y calidad de leads.', 'dashboard', 'high', 300, 16, false, 'draft', array['company_owner','company_admin','project_admin','marketing','viewer']),
    ('descargar-usar-reportes', 'Cómo descargar y usar Reportes', 'Exportaciones, reportes gerenciales y reportes programados.', 'dashboard', 'high', 300, 17, false, 'draft', array['company_owner','company_admin','project_admin','marketing','operator']),
    ('datos-facturacion-pagos-comprobantes', 'Datos de facturación, pagos y comprobantes', 'Cómo actualizar datos fiscales, revisar periodos y enviar un comprobante.', 'billing', 'critical', 300, 18, true, 'draft', array['company_owner','company_admin']),
    ('equipo-permisos-ajustes', 'Equipo, permisos y ajustes', 'Invitación de usuarios, roles, permisos y ajustes futuros.', 'team', 'medium', 240, 19, false, 'draft', array['company_owner','company_admin']),
    ('soporte-problemas-comunes', 'Soporte y problemas comunes', 'Cómo usar Ayuda, preparar el contexto y escalar correctamente.', 'support', 'critical', 240, 20, true, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer'])
on conflict (slug) do nothing;

insert into public.help_faq_items (slug, category, question, answer, display_order, status, audience_roles) values
    ('donde-ingreso', 'start', '¿Dónde ingreso a SimpliaLeads?', 'Desde el enlace entregado por Simplia después del registro y la activación correspondiente.', 1, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('no-veo-seccion', 'start', '¿Por qué no veo una sección?', 'Algunas secciones dependen del rol asignado. La plataforma muestra únicamente las funciones necesarias para cada perfil.', 2, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('onboarding-contexto', 'onboarding', '¿Por qué debo completar fuentes y contexto?', 'Porque esa información permite configurar el asistente y adaptar su comportamiento al negocio.', 1, 'draft', array['company_owner','company_admin','project_admin']),
    ('onboarding-finalizado', 'onboarding', '¿Qué sucede al terminar el onboarding?', 'Simplia recibe la solicitud de activación y completa la conexión técnica antes de habilitar el dashboard.', 2, 'draft', array['company_owner','company_admin','project_admin']),
    ('integraciones-cliente', 'integrations', '¿Qué integraciones configura el cliente?', 'Meta Ads Insights, Meta CAPI y Google Calendar cuando el objetivo comercial requiere reuniones.', 1, 'draft', array['company_owner','company_admin','project_admin']),
    ('chatwoot-whatsapp', 'integrations', '¿Debo configurar Chatwoot o WhatsApp?', 'No. Simplia configura internamente Chatwoot y la conexión operativa de WhatsApp.', 2, 'draft', array['company_owner','company_admin','project_admin']),
    ('openai-api-key', 'integrations', '¿Debo ingresar una API key de OpenAI?', 'No. La configuración actual utiliza una clave global administrada por Simplia.', 3, 'draft', array['company_owner','company_admin','project_admin']),
    ('datos-en-cero', 'dashboard', '¿Por qué veo datos en cero?', 'Revisa el periodo, el canal seleccionado y si existen leads o movimientos para esa etapa.', 1, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('que-es-sql', 'dashboard', '¿Qué es un SQL?', 'Es un lead que cumple los criterios comerciales definidos para considerarlo calificado.', 2, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('revisar-dashboard', 'dashboard', '¿Cada cuánto debo revisar el dashboard?', 'Seguimiento debe revisarse a diario; Estrategia, Embudo y Operación al menos semanalmente.', 3, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('actualizar-datos-fiscales', 'billing', '¿Dónde cambio mis datos fiscales?', 'En Facturación, dentro de Datos de facturación. Los cambios aplican a documentos futuros.', 1, 'draft', array['company_owner','company_admin']),
    ('facturas-emitidas', 'billing', '¿Cambiar mis datos modifica facturas ya emitidas?', 'No. La actualización se utiliza para documentos futuros y no reemplaza documentos ya emitidos.', 2, 'draft', array['company_owner','company_admin']),
    ('enviar-comprobante', 'billing', '¿Cómo envío un comprobante?', 'Abre el periodo pendiente, selecciona el archivo y envíalo a revisión de Simplia.', 3, 'draft', array['company_owner','company_admin']),
    ('invitar-equipo', 'team', '¿Quién puede invitar integrantes?', 'El propietario y los administradores del negocio pueden gestionar el equipo.', 1, 'draft', array['company_owner','company_admin']),
    ('primer-paso-soporte', 'support', '¿Cuál es el primer paso si tengo una duda?', 'Busca primero el tutorial o la FAQ relacionada con el módulo.', 1, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('cuando-whatsapp', 'support', '¿Cuándo debo escribir por WhatsApp?', 'Cuando la duda continúa después de revisar Ayuda o cuando existe un problema técnico o administrativo.', 2, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('informacion-soporte', 'support', '¿Qué debo enviar al pedir soporte?', 'Indica empresa, módulo, descripción, urgencia y agrega una captura cuando corresponda.', 3, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer'])
on conflict (slug) do nothing;

comment on table public.help_videos is 'Global Help Center video catalog. Customer API returns published rows only.';
comment on table public.support_tickets is 'Internal Simplia support system. WhatsApp remains a communication channel, not the source of truth.';
comment on table public.organization_billing_profile_audit is 'Immutable audit of customer billing-profile edits.';
