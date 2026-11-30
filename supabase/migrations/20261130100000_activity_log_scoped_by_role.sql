-- Ajustes → Actividad: un asesor ve las acciones sobre leads, no las del dueño.
--
-- La política anterior dejaba leer TODO el registro a cualquier miembro del negocio. Hasta ahora daba
-- igual porque solo había acciones de configuración y nadie entraba a esa pantalla. Desde el
-- 2026-11-27 se registran las acciones sobre leads (`resource_type = 'lead'`), así que un asesor
-- entrará a ver quién atendió qué — y de paso se encontraría los movimientos del dueño:
-- `start_recurring_payment`, `upload_recurring_proof`, `save_chatwoot_credentials`,
-- `save_bot_openai_key`, las campañas.
--
-- Quién ve qué:
--   · Dueño, company_admin, project_admin y platform_admin: todo, como antes.
--   · Cualquier otro miembro (asesor, marketing, viewer): las acciones sobre LEADS, más las suyas
--     propias. Lo segundo importa porque nadie debería perder de vista su propio historial, y porque
--     es lo que le permite comprobar que lo que hizo quedó bien registrado.
--
-- No se filtra en la consulta del cliente a propósito: eso sería una sugerencia. Aquí es la base la
-- que no entrega las filas.
drop policy if exists organization_action_log_read on public.organization_action_log;
create policy organization_action_log_read
on public.organization_action_log
for select to authenticated
using (
    public.check_is_platform_admin()
    or (
        public.is_organization_member(organization_id)
        and (
            resource_type = 'lead'
            or actor_user_id = auth.uid()
            or public.has_organization_role(
                organization_id,
                array['company_owner', 'company_admin', 'project_admin']::public.app_role[]
            )
        )
    )
);
