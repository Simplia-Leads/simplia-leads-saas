-- Restaura el canal GLOBAL de correo de soporte (`support_channels`,
-- `organization_id is null`), que desapareció de producción el 2026-07-30
-- (`pg_stat_user_tables` registró 3 inserts y 1 delete sobre la tabla).
--
-- Impacto real mientras faltó: `resolveSupportChannels` devolvía
-- `channel.email = null`, y el Centro de Ayuda usaba ese dato para habilitar
-- el botón "Enviar solicitud" — así que el cliente veía "El servicio de
-- soporte no está disponible en este momento" y NO podía pedir soporte,
-- aunque el backend sí sabía registrar el ticket (tiene un destino por
-- defecto). El frontend ya no depende de este dato para permitir el envío
-- (ver HelpCenterPage.tsx), pero el canal debe existir igual para que el
-- ENRUTAMIENTO del correo sea el correcto y administrable desde
-- /admin > Soporte > Canales, en vez de caer siempre al valor por defecto
-- del código.
--
-- Idempotente: si ya existe un canal `email` global activo, no hace nada.

insert into public.support_channels (organization_id, channel_type, label, destination, status, notes)
select
    null,
    'email',
    'Correo de soporte Simplia',
    coalesce(
        (select nullif(trim(support_email), '') from public.help_center_settings where id = 'default'),
        'justin.gomezcoello@simpliaconsulting.com'
    ),
    'active',
    'Canal global de soporte. Restaurado el 2026-08-01 tras detectarse que su ausencia bloqueaba el envío de solicitudes desde /ayuda.'
where not exists (
    select 1
    from public.support_channels
    where channel_type = 'email'
      and organization_id is null
      and status = 'active'
);
