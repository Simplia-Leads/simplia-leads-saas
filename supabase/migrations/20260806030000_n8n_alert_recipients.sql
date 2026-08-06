-- Avisos técnicos de n8n: destinatarios parametrizables + dos fallos que la
-- primera prueba real del manejador de errores destapó (2026-08-05).
--
-- Contexto: se rompió a propósito el nodo `activation schedule` del workflow de
-- reuniones. El WhatsApp llegó correctamente y con el nombre del flujo bien
-- puesto ("Onborading Meeting scheduling"), pero al mirar la ejecución con
-- detalle salieron dos cosas que el "Succeeded" verde tapaba:
--
--   1. `Log Error` NO escribió: `violates check constraint
--      n8n_error_logs_tenant_linkage_required`. Ese CHECK exige organization_id
--      Y bre_project_id, y se escribió dando por hecho que todo error pertenece
--      a un negocio. No es cierto: un error de sintaxis en un nodo, o un cron
--      que no arranca, es un fallo de plataforma y no tiene negocio. El aviso de
--      error de n8n tampoco lo lleva en su payload. Resultado: la tabla de
--      errores llevaba vacía desde siempre, ahora por una razón distinta.
--
--   2. `Notify by Email` falló con `Credential ... does not exist`: el workflow
--      apuntaba a una credencial de Gmail borrada. **El correo nunca salió.** Se
--      arregla en el workflow, no aquí, pero queda anotado porque el síntoma era
--      el mismo: ejecución en verde, aviso a medias.

-- =============================================================================
-- 1. Los errores de plataforma pueden no tener negocio
-- =============================================================================
alter table public.n8n_error_logs drop constraint if exists n8n_error_logs_tenant_linkage_required;

alter table public.n8n_error_logs
    add constraint n8n_error_logs_tenant_linkage_required check (
        (organization_id is not null and bre_project_id is not null)
        or (organization_id is null and bre_project_id is null)
    ) not valid;

comment on constraint n8n_error_logs_tenant_linkage_required on public.n8n_error_logs is
    'O el error está atribuido a un negocio (las dos columnas) o es de plataforma (ninguna). Lo que se prohíbe es la fila a medias, que no se podría filtrar ni por negocio ni por plataforma.';

-- Fuga que venía de antes: la policy dejaba leer CUALQUIER fila con
-- organization_id nulo a cualquier usuario autenticado. Con el arreglo de arriba
-- esas filas pasan a ser justo las de plataforma —trazas, mensajes de error y
-- payloads internos de Simplia—, así que la fuga habría empezado a tener
-- contenido real. Se restringen a platform_admin.
drop policy if exists organization_member_access on public.n8n_error_logs;
drop policy if exists n8n_error_logs_read on public.n8n_error_logs;
create policy n8n_error_logs_read
on public.n8n_error_logs
for select
to authenticated
using (
    public.check_is_platform_admin()
    or (organization_id is not null and public.is_organization_member(organization_id))
);

revoke all on public.n8n_error_logs from anon;
revoke insert, update, delete on public.n8n_error_logs from authenticated;
grant select on public.n8n_error_logs to authenticated;
grant all on public.n8n_error_logs to service_role;

alter table public.n8n_error_logs enable row level security;

-- =============================================================================
-- 2. Quién recibe los avisos técnicos
-- =============================================================================
-- Antes el correo y el número de WhatsApp estaban escritos dentro de los nodos
-- de n8n, así que sumar a alguien del equipo exigía entrar al workflow. Ahora es
-- una tabla que se administra desde /admin → Operación.
create table if not exists public.n8n_alert_recipients (
    id uuid primary key default gen_random_uuid(),
    channel text not null check (channel in ('email', 'whatsapp')),
    -- Correo, o teléfono en formato internacional (+593…).
    destination text not null,
    label text,
    enabled boolean not null default true,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (channel, destination),
    constraint n8n_alert_recipients_destination_format check (
        case channel
            when 'email' then destination ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
            when 'whatsapp' then destination ~ '^\+[1-9][0-9]{7,14}$'
            else false
        end
    )
);

comment on table public.n8n_alert_recipients is
    'Destinatarios de los avisos técnicos de n8n (workflow Technical Support Simplia Leads). Es una lista de Simplia, NO del negocio: los errores de los workflows son internos. Si está vacía, el workflow cae a sus destinatarios por defecto para que un descuido no deje los avisos mudos.';

create index if not exists n8n_alert_recipients_enabled_idx
    on public.n8n_alert_recipients (channel, enabled);

drop trigger if exists update_n8n_alert_recipients_updated_at on public.n8n_alert_recipients;
create trigger update_n8n_alert_recipients_updated_at
before update on public.n8n_alert_recipients
for each row execute function public.update_updated_at();

alter table public.n8n_alert_recipients enable row level security;

-- Solo Simplia. Un negocio no tiene nada que ver con esta lista.
revoke all on public.n8n_alert_recipients from anon, authenticated;
grant all on public.n8n_alert_recipients to service_role;

drop policy if exists n8n_alert_recipients_platform_admin on public.n8n_alert_recipients;
create policy n8n_alert_recipients_platform_admin
on public.n8n_alert_recipients
for all
to authenticated
using (public.check_is_platform_admin())
with check (public.check_is_platform_admin());

grant select, insert, update, delete on public.n8n_alert_recipients to authenticated;

-- Semilla: los destinatarios que hasta ahora estaban escritos a mano dentro de
-- los nodos, para que el comportamiento no cambie al desplegar.
insert into public.n8n_alert_recipients (channel, destination, label)
values
    ('email', 'justin.gomezcoello@simpliaconsulting.com', 'Soporte técnico Simplia'),
    ('whatsapp', '+593980267544', 'Soporte técnico Simplia')
on conflict (channel, destination) do nothing;

-- =============================================================================
-- 3. La consulta que hace n8n
-- =============================================================================
-- Devuelve UNA fila: los correos ya unidos por coma (el nodo de Gmail acepta esa
-- forma) y los teléfonos como array (un nodo de WhatsApp envía a un número por
-- item, así que el workflow los reparte después).
--
-- Los `coalesce` son deliberados: si alguien vacía la tabla o desactiva a todo
-- el mundo, los avisos NO se quedan mudos — caen a los destinatarios por
-- defecto. Un aviso de más es recuperable; uno que nunca llega, no.
create or replace function public.n8n_alert_targets()
returns table (emails text, whatsapp_numbers text[], configured boolean)
language sql
stable
security definer
set search_path to 'public'
as $function$
    select
        coalesce(
            nullif(string_agg(r.destination, ',') filter (where r.channel = 'email'), ''),
            'justin.gomezcoello@simpliaconsulting.com'
        ) as emails,
        coalesce(
            array_agg(r.destination) filter (where r.channel = 'whatsapp'),
            array['+593980267544']::text[]
        ) as whatsapp_numbers,
        count(*) filter (where r.enabled) > 0 as configured
    from public.n8n_alert_recipients r
    where r.enabled;
$function$;

comment on function public.n8n_alert_targets() is
    'Destinatarios activos de los avisos técnicos de n8n, en el formato que consume cada nodo. Nunca devuelve vacío: si no hay nadie configurado cae a los valores por defecto para que los avisos no se queden mudos.';

grant execute on function public.n8n_alert_targets() to service_role, authenticated;
