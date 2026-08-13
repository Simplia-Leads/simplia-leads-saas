-- /integraciones pasa de 2 canales a 6 (SL-PMO-013).
--
-- public.organization_channels solo responde una pregunta: "¿este inbox lo
-- creó el negocio desde SimpliaLeads?". Es lo que permite que delete_channel
-- nunca pueda borrar el inbox de WhatsApp que Simplia provisiona a mano, y lo
-- que distingue un canal propio de uno creado directamente en Chatwoot. No
-- guarda nombre, URL ni credenciales: Chatwoot es la fuente de verdad y
-- list_channels lo lee en vivo en cada carga.
--
-- El CHECK estaba fijado a ('telegram','web_widget'). Se amplía a los seis
-- slugs del catálogo (src/domain/channels/channelCatalog.ts y su gemelo
-- supabase/functions/_shared/channel-catalog.ts).
--
-- Facebook, Instagram y TikTok se incluyen aunque HOY no sean creables por
-- API — Chatwoot solo acepta web_widget/api/email/line/telegram/whatsapp/sms
-- en POST /inboxes, verificado contra Api::V1::Accounts::InboxesController —
-- porque su conexión asistida termina registrando la procedencia igual: el
-- inbox lo crea Simplia a petición del negocio y esa fila es la que después
-- le permite gestionarlo desde /integraciones.

alter table public.organization_channels
    drop constraint if exists organization_channels_channel_type_check;

alter table public.organization_channels
    add constraint organization_channels_channel_type_check
    check (channel_type in ('telegram', 'web_widget', 'whatsapp', 'facebook', 'instagram', 'tiktok'));

comment on column public.organization_channels.channel_type is
    'Slug del catálogo de canales (channelCatalog.ts). Procedencia únicamente: Chatwoot es la fuente de verdad del canal en sí.';
