-- Fase 2 (Google por negocio): correos de notificación del bot POR TIPO.
-- Antes había un único bot_events_email + toggles. Ahora el negocio configura
-- a qué correo llega cada tipo de aviso: dudas (pide asesor), errores (el bot no
-- pudo atender) y cancelaciones (cita/reunión cancelada). Pueden ser el mismo.
-- Los consumen los nodos Gmail (ahora Code) de los workflows de n8n vía
-- "Resolve Business" → "Variables" (ver N8N_WORKFLOW.md).

alter table public.organization_notification_settings
  add column if not exists doubts_email text,
  add column if not exists error_email text,
  add column if not exists cancellation_email text;

-- Backfill desde el correo único existente para no perder la configuración de
-- negocios que ya lo habían puesto.
update public.organization_notification_settings
set doubts_email = coalesce(doubts_email, bot_events_email),
    error_email = coalesce(error_email, bot_events_email),
    cancellation_email = coalesce(cancellation_email, bot_events_email)
where bot_events_email is not null;
