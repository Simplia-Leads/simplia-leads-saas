-- Los avisos del asistente son del negocio. Si no configuró sus correos, van a su dueño, no a una dirección de Simplia.
--
-- Hasta hoy, «un lead solicita ayuda», «una cita fue cancelada» y «necesita revisión manual» de un negocio sin correos
-- configurados salían de su propio buzón hacia un Gmail de Simplia, con datos de sus leads. En citas, además, el aviso de
-- reserva no le llegaba a nadie. n8n lo resuelve en Resolve Business, que corre en cada mensaje de todos los negocios: esta
-- función evita depender de que la conexión de n8n pueda leer auth.users.
create or replace function public.organization_owner_email(p_organization_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
    select u.email::text
    from public.organization_members m
    join auth.users u on u.id = m.user_id
    where m.organization_id = p_organization_id
      and m.role = 'company_owner'
      and m.status = 'active'
    order by m.created_at
    limit 1;
$$;

comment on function public.organization_owner_email(uuid) is
    'Correo del dueño de un negocio. Respaldo de los avisos del asistente cuando el negocio no configuró los suyos.';

revoke all on function public.organization_owner_email(uuid) from public, anon, authenticated;
grant execute on function public.organization_owner_email(uuid) to service_role;
