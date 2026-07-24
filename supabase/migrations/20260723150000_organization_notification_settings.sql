-- Módulo Ajustes (Fase C) — sección Notificaciones.
-- Correo destino y toggles de los avisos del bot (cita agendada / lead con dudas) por organización.
-- Hoy solo lo lee/escribe el dashboard (/ajustes). El consumo por los workflows de n8n
-- (join en "Resolve Business" + nodos Gmail) es un cambio manual posterior documentado en
-- N8N_WORKFLOW.md — hasta entonces el comportamiento de los correos del bot no cambia.

create table if not exists public.organization_notification_settings (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    bot_events_email text,
    notify_appointments boolean not null default true,
    notify_doubts boolean not null default true,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

drop trigger if exists update_organization_notification_settings_updated_at on public.organization_notification_settings;
create trigger update_organization_notification_settings_updated_at
before update on public.organization_notification_settings
for each row execute function public.update_updated_at();

alter table public.organization_notification_settings enable row level security;

-- Miembros leen; solo admins del negocio escriben (mismo patrón que public.organizations).
drop policy if exists organization_notification_settings_member_read on public.organization_notification_settings;
create policy organization_notification_settings_member_read
on public.organization_notification_settings
for select
to authenticated
using (public.is_organization_member(organization_id) or public.check_is_platform_admin());

drop policy if exists organization_notification_settings_admin_insert on public.organization_notification_settings;
create policy organization_notification_settings_admin_insert
on public.organization_notification_settings
for insert
to authenticated
with check (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]));

drop policy if exists organization_notification_settings_admin_update on public.organization_notification_settings;
create policy organization_notification_settings_admin_update
on public.organization_notification_settings
for update
to authenticated
using (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]))
with check (public.has_organization_role(organization_id, array['company_owner', 'company_admin']::public.app_role[]));

grant select, insert, update on public.organization_notification_settings to authenticated, service_role;
