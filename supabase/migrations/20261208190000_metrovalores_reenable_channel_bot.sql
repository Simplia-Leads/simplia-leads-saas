-- Vuelve a encender el asistente en el canal «Simplialeads» de Metrovalores Casa de Valores (2026-12-08).
--
-- Qué pasó: el 2026-12-02 a las 17:44 UTC un platform_admin apagó «Asistente de Ventas» en tres canales de
-- Metrovalores (set_channel_bot_enabled, organization_action_log: 161679, 162082 y 162396, todos venían de true).
-- Coincide con la prueba en producción del interruptor por canal, que se publicó ese día. Desde entonces
-- chatwoot-label-webhook no encola nada de esos canales en bot_event_deliveries (es la única entrada al asistente):
-- las conversaciones 7 a 12 del 2026-12-08 llegaron a cw.messages_v2 y nunca a n8n. El interruptor general
-- (bre.projects.bot_enabled) estaba encendido, por eso parecía «activo».
--
-- Solo se enciende el canal donde el dueño está probando (161679). Los otros dos responden a clientes reales de
-- Instagram/Facebook y quedan como están hasta que el dueño decida. Sin fila = encendido; se actualiza la fila en vez
-- de borrarla para conservar quién la tocó por última vez.
update public.organization_channel_bot_settings
   set bot_enabled = true,
       updated_at = now()
 where organization_id = '6300f698-7fe9-4c1a-8717-90ae1d3cfced'
   and chatwoot_inbox_id = 161679
   and bot_enabled = false;
