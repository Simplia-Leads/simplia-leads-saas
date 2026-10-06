-- La cuenta de WhatsApp Business tambien se puede dejar lista durante el onboarding.
--
-- Es el unico dato que hace falta para que Meta pueda atribuir una conversion al anuncio de
-- clic a WhatsApp: con ella el servidor crea el conjunto de datos de mensajeria, que no se
-- puede crear desde Events Manager porque cuelga de la propia cuenta de WhatsApp. Si el
-- negocio la deja vacia, todo funciona como hasta ahora y la puede llenar despues desde
-- Integraciones.
alter table public.organization_pending_meta_configs
    add column if not exists whatsapp_business_account_id text not null default '';

comment on column public.organization_pending_meta_configs.whatsapp_business_account_id is
    'Cuenta de WhatsApp Business del negocio. Al activar la organizacion se copia a '
    'cw.meta_capi_configs y con ella se resuelve el conjunto de datos de mensajeria.';
