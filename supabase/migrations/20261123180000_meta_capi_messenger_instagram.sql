-- Meta CAPI: un dataset por canal de mensajeria, asignacion a la cuenta publicitaria y el
-- lugar del cierre de una venta manual. Aqui todo es por negocio (organization_id).
--
-- La documentacion oficial de Conversions API for Business Messaging define un conjunto de
-- datos distinto por canal, colgado de un activo distinto y creado con su propia llamada:
--   whatsapp  -> POST /<waba-id>/dataset        permiso whatsapp_business_manage_events
--   messenger -> POST /<page-id>/dataset        permiso page_events
--   instagram -> POST /<ig-user-id>/dataset     permiso instagram_manage_events
-- Ninguno se puede crear desde Events Manager, y solo se puede vincular un dataset por pagina.
--
-- Los identificadores tambien cambian por canal: WhatsApp usa whatsapp_business_account_id +
-- ctwa_clid; Messenger usa page_id + page_scoped_user_id (el PSID); Instagram usa
-- instagram_business_account_id + ig_sid (el IGSID, que es el id del usuario en la
-- conversacion, no un identificador de clic). Messenger e Instagram no exigen que la
-- conversacion venga de un anuncio.

alter table cw.meta_capi_configs
    add column if not exists messenger_dataset_id text,
    add column if not exists instagram_account_id text,
    add column if not exists instagram_dataset_id text,
    add column if not exists dataset_assignment jsonb not null default '{}'::jsonb;

comment on column cw.meta_capi_configs.messenger_dataset_id is
    'Dataset vinculado a la pagina de Facebook del negocio (POST /{page-id}/dataset). Vacio = las conversaciones de Messenger se envian como chat al dataset principal.';
comment on column cw.meta_capi_configs.instagram_account_id is
    'Cuenta de Instagram Business del negocio, descubierta desde su pagina de Facebook.';
comment on column cw.meta_capi_configs.instagram_dataset_id is
    'Dataset vinculado a la cuenta de Instagram (POST /{ig-user-id}/dataset). Vacio = las conversaciones de Instagram se envian como chat al dataset principal.';
comment on column cw.meta_capi_configs.dataset_assignment is
    'Estado de la asignacion de cada dataset a la cuenta publicitaria del negocio: {"<dataset-id>":{"assigned":true,"ad_account_id":"...","at":"...","error":""}}. Crear un dataset no basta: sin asignarlo no sirve para optimizar campanas ni para las columnas de Ads Manager.';

-- El lugar donde se cerro una venta registrada a mano. El asesor lo elige en "Registrar Venta
-- Manual" y es el action_source del evento. Sin esta columna, un reintento del barrido pierde
-- esa eleccion y la venta sale como system_generated.
alter table cw.conversations_current_v2
    add column if not exists sale_origin text;

comment on column cw.conversations_current_v2.sale_origin is
    'Donde se concreto la venta: chat, phone_call, physical_store o website. Viaja como action_source y como custom_data.sale_origin.';

-- Identificador de la persona dentro del canal, tal como lo guarda Chatwoot en
-- contact_inbox.source_id: el PSID en Messenger, el IGSID en Instagram. Meta lo exige para
-- atribuir una conversacion de esos dos canales.
alter table cw.conversations_current_v2
    add column if not exists contact_source_id text;

comment on column cw.conversations_current_v2.contact_source_id is
    'source_id del contact_inbox de Chatwoot: PSID en Messenger, IGSID en Instagram. Es el identificador que Meta pide para esos canales.';
