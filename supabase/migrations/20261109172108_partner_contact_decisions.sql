-- Gate de "decisión de contacto" para el programa de partners (decisión de
-- negocio, 2026-11-09, ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10).
--
-- Hasta ahora "vincular" un signup a un negocio y "aprobar su ficha pública"
-- eran decisiones sueltas, sin ningún orden obligatorio entre ellas. El
-- usuario pidió separarlas de verdad e introducir un tercer concepto, previo
-- a las dos: ¿Simplia ya se reunió con el negocio que el partner refirió, y
-- ese negocio se suscribió? Solo cuando la respuesta es "sí" tiene sentido
-- (a) vincular el referido a ese negocio, y (b) revisar/publicar la ficha
-- pública del partner. Si la respuesta es "no" (se reunieron pero no se
-- suscribió), el signup queda cerrado: no vincula y no entra a la cola de
-- "Perfil público".
--
-- Vive en el proyecto PRINCIPAL, no en el externo (bojwhgsmqfybvrikrowp):
-- es una decisión de flujo interno de Simplia sobre un registro de partner,
-- no algo que el partner declaró en la landing pública. Sin fila para un
-- partner_signup_id = pendiente (todavía no hubo esa reunión/decisión).

create type public.partner_contact_decision as enum ('approved', 'rejected');

create table public.partner_contact_decisions (
    id uuid primary key default gen_random_uuid(),

    -- Fila de public.partner_signups del proyecto EXTERNO — sin FK real
    -- posible entre proyectos Supabase distintos, mismo patrón que
    -- partner_referrals.partner_signup_id (20260915090000).
    partner_signup_id uuid not null unique,

    decision public.partner_contact_decision not null,
    decision_note text,
    decided_by uuid not null references auth.users(id) on delete set null,
    decided_at timestamptz not null default now(),

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table public.partner_contact_decisions is 'Decisión de Simplia sobre si ya se reunió con el negocio referido por un partner y si ese negocio se suscribió — gate previo a vincular (partner_referrals) y a revisar la ficha pública del partner (partner_public_profiles, proyecto externo). Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10.';

create trigger partner_contact_decisions_set_updated_at
    before update on public.partner_contact_decisions
    for each row execute function public.update_updated_at();

-- RLS: defensa en profundidad, igual que partner_referrals (20260915090000).
-- Toda escritura real pasa por partners-api con service_role.
alter table public.partner_contact_decisions enable row level security;
revoke all on public.partner_contact_decisions from anon, authenticated;
grant all on public.partner_contact_decisions to service_role;
grant select on public.partner_contact_decisions to authenticated;

create policy partner_contact_decisions_platform_admin_read on public.partner_contact_decisions
for select to authenticated
using (public.check_is_platform_admin());
