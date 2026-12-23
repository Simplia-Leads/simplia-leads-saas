-- Pruebas: correos del equipo permitidos sin tocar EMAIL_ALLOWED_RECIPIENTS (2026-12-23).
--
-- En el entorno de pruebas solo sale correo a EMAIL_ALLOWED_RECIPIENTS, porque los negocios copiados de producción
-- traen correos de clientes y leads reales (supabase/functions/_shared/staging-email-guard.ts). Eso obligaba a sumar
-- a mano cada correo nuevo del equipo antes de invitarlo; si se olvidaba, la invitación no llegaba.
--
-- Decisión del dueño: en pruebas, el correo que un administrador agrega a su equipo sale igual que en producción.
-- `invite-organization-member` anota aquí la dirección que el administrador escribió (invitar, «Reenviar invitación»,
-- «Actualizar contacto» y el cambio de correo) ANTES de enviar, y `sendSimpliaEmail` la deja pasar
-- (supabase/functions/_shared/staging-team-recipients.ts). Las personas copiadas de producción no entran solas.
--
-- En producción la tabla existe (toda migración se aplica en los dos proyectos) pero nadie la escribe ni la lee:
-- el código solo la usa con APP_ENV=staging.
--
-- Solo la toca service_role desde las funciones. Sin políticas: la RLS cierra todo lo demás.

create table if not exists public.staging_team_email_recipients (
    email text primary key
        check (email = lower(btrim(email)) and email like '_%@_%._%'),
    organization_id uuid references public.organizations(id) on delete cascade,
    added_by uuid references auth.users(id) on delete set null,
    source text not null
        check (source in ('invite', 'resend_invitation', 'replace_member', 'email_change')),
    created_at timestamptz not null default now()
);

comment on table public.staging_team_email_recipients is
    'Solo entorno de pruebas: correos que un administrador agregó a su equipo y que pueden recibir correo sin estar en EMAIL_ALLOWED_RECIPIENTS. En producción queda vacía.';

alter table public.staging_team_email_recipients enable row level security;

revoke all on table public.staging_team_email_recipients from public, anon, authenticated;
grant select, insert, update, delete on table public.staging_team_email_recipients to service_role;
