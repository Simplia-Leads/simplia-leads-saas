-- Coordinación obligatoria antes de las tres partes del onboarding.
-- El cliente nunca consulta `bre` directamente: onboarding-bre-api valida el
-- proyecto de la sesión y expone únicamente el DTO necesario.

create table if not exists bre.onboarding_coordination_requests (
    project_id uuid primary key references bre.projects(id) on delete cascade,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    requested_by uuid references auth.users(id) on delete set null,
    contact_method text not null check (contact_method in ('phone', 'email')),
    phone_country_code text,
    phone_number text,
    email text,
    consent_at timestamptz not null,
    requested_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint onboarding_coordination_contact_check check (
        (
            contact_method = 'phone'
            and phone_country_code ~ '^\+[1-9][0-9]{0,3}$'
            and phone_number ~ '^[0-9]{7,15}$'
            and email is null
        )
        or (
            contact_method = 'email'
            and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'
            and char_length(email) <= 240
            and phone_country_code is null
            and phone_number is null
        )
    )
);

create index if not exists onboarding_coordination_organization_idx
    on bre.onboarding_coordination_requests (organization_id, requested_at desc);

drop trigger if exists onboarding_coordination_requests_updated_at on bre.onboarding_coordination_requests;
create trigger onboarding_coordination_requests_updated_at
before update on bre.onboarding_coordination_requests
for each row execute function bre.set_updated_at();

alter table bre.onboarding_coordination_requests enable row level security;
revoke all on table bre.onboarding_coordination_requests from public, anon, authenticated;
grant select, insert, update, delete on table bre.onboarding_coordination_requests to service_role;

comment on table bre.onboarding_coordination_requests is
    'Medio autorizado para coordinar las sesiones de onboarding antes de iniciar el recorrido guiado.';

