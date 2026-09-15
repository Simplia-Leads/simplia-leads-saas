-- Programa de partners — extensión 2026-09-15 (mismo día que
-- 20260915090000/20260915110000): la pestaña "Vinculados" solo mostraba el
-- snapshot mínimo (empresa/contacto/email/whatsapp/cobro) capturado al
-- vincular, y el usuario pidió ver "toda la info que se recogió" del partner
-- al decidir la recompensa — sin volver a depender del proyecto externo
-- (mismo principio que el resto del snapshot: la decisión de recompensa
-- nunca debe bloquearse porque bojwhgsmqfybvrikrowp esté caído o lento).

alter table public.partner_referrals
    add column partner_city text,
    add column partner_type text,
    add column partner_active_clients text,
    add column partner_fit text,
    add column partner_web_profile text,
    add column partner_potential_client text,
    add column partner_source_page text,
    add column partner_signup_created_at timestamptz;

comment on column public.partner_referrals.partner_city is 'Snapshot de partner_signups.city al vincular.';
comment on column public.partner_referrals.partner_type is 'Snapshot de partner_signups.partner_type (tipo de partner, ej. "Agencia de marketing") al vincular.';
comment on column public.partner_referrals.partner_active_clients is 'Snapshot de partner_signups.active_clients (clientes activos que dice manejar) al vincular.';
comment on column public.partner_referrals.partner_fit is 'Snapshot de partner_signups.fit (autoevaluación de encaje con el programa) al vincular.';
comment on column public.partner_referrals.partner_web_profile is 'Snapshot de partner_signups.web_profile (sitio/perfil que dejó el partner) al vincular.';
comment on column public.partner_referrals.partner_potential_client is 'Snapshot de partner_signups.potential_client (descripción libre de a qué negocio refiere) al vincular — ya usado para decidir a qué organización vincular, se conserva para consulta posterior.';
comment on column public.partner_referrals.partner_source_page is 'Snapshot de partner_signups.source_page (desde qué página del sitio se registró) al vincular.';
comment on column public.partner_referrals.partner_signup_created_at is 'Snapshot de partner_signups.created_at (cuándo se registró el partner en la landing externa, no cuándo se vinculó aquí) al vincular.';
