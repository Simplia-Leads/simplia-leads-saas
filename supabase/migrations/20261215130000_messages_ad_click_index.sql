-- Selector de clics de anuncio (Integraciones -> Meta Ads y CAPI -> «Consultar ctwa_clid»).
--
-- La accion `list_ad_clicks` de `meta-capi` recorre los mensajes de un negocio que traen un
-- `ctwa_clid` en su referral, del mas reciente al mas antiguo. Sin indice recorria toda
-- `cw.messages_v2` del negocio. El indice es PARCIAL (solo esos mensajes, que son una fraccion
-- minima) y su predicado es literalmente el filtro que arma PostgREST
-- (`content_attributes->referral->>ctwa_clid is not null`), para que el planificador lo use.
-- Tambien sirve a `readLatestAdClick` (prueba «WhatsApp con anuncio»).
--
-- `if not exists`: se puede aplicar sobre una base vacia y volver a aplicar sin error.
create index if not exists messages_v2_ad_click_idx
    on cw.messages_v2 (organization_id, created_at_chatwoot desc, chatwoot_message_id desc)
    where ((content_attributes -> 'referral' ->> 'ctwa_clid') is not null);

comment on index cw.messages_v2_ad_click_idx is
    'Mensajes con ctwa_clid en el referral, por negocio y fecha. Alimenta el selector de clics de anuncio de Meta CAPI.';
