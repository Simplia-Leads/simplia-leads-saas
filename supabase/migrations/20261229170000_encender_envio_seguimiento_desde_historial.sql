-- Envío del seguimiento automático a los leads inscritos desde el Historial: encendido (2026-12-29).
--
-- La llave `billing_settings.followup_enrollment.delivery_enabled` nació apagada en 20261217210000 y se enciende
-- solo cuando ya están vivas las dos piezas que la usan (docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md, «Encendido»):
--   1. `claim_due_followups` v2, que reclama también las inscripciones (migración 20261221180000);
--   2. el flujo de campañas de n8n con «Lead Still Eligible?» (scripts/n8n_followup_campaigns_workflow.mjs).
-- Las dos llegaron a producción con la publicación del 2026-12-29. En pruebas la llave está encendida desde el
-- 2026-12-23, y el dueño pidió que producción quede igual que pruebas («a producción», 2026-12-29).
--
-- Encender no envía nada por sí solo: el reclamo toma una inscripción solo después de que una persona inscribe un
-- lead del Historial («Inscribir en el seguimiento automático» o la casilla de «Resuelto»), y respeta la campaña,
-- la ventana del canal y el asistente apagado de cada negocio.
--
-- Marcha atrás: el mismo `update` con 'false'::jsonb detiene todo al instante; las piezas 1 y 2 son inertes sin ella.
-- Sobre una base vacía, 20261217210000 crea la fila apagada y aquí se enciende: el mismo estado de los dos entornos.
update public.billing_settings
   set value = jsonb_set(value, '{delivery_enabled}', 'true'::jsonb),
       updated_at = now()
 where key = 'followup_enrollment'
   and (value ->> 'delivery_enabled') is distinct from 'true';
