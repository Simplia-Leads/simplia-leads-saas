-- Temporary MVP support channel: customer requests are sent by email.
-- The address remains data-driven so it can be replaced without a frontend deploy.

update public.help_center_settings
set support_email = 'justin.gomezcoello@simpliaconsulting.com'
where id = 'default';

update public.support_channels
set
    status = 'archived',
    notes = concat_ws(
        E'\n',
        nullif(trim(coalesce(notes, '')), ''),
        'Archivado temporalmente: el soporte MVP se atenderá únicamente por correo.'
    )
where channel_type in ('whatsapp_group', 'whatsapp_general')
    and status = 'active';

update public.support_channels
set
    label = 'Soporte por correo',
    destination = 'justin.gomezcoello@simpliaconsulting.com',
    status = 'active'
where organization_id is null
    and channel_type = 'email'
    and status = 'active';

insert into public.support_channels (
    organization_id,
    channel_type,
    label,
    destination,
    status
)
select
    null,
    'email',
    'Soporte por correo',
    'justin.gomezcoello@simpliaconsulting.com',
    'active'
where not exists (
    select 1
    from public.support_channels
    where organization_id is null
        and channel_type = 'email'
        and status = 'active'
);
