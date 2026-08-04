-- Alinea el copy comercial y la configuración de facturación con el modelo de
-- responsabilidad de IA decidido por Dirección el 2026-07-30 (SL-PMO-010).
--
-- Modelo vigente (3 claves con dueños distintos):
--   * onboarding -> OPENAI_API_KEY global de Simplia (Simplia asume el costo).
--   * app        -> clave por-negocio creada por Simplia en un Project propio
--                   de OpenAI; cubre dashboard, reportes y Ajustes -> Bot.
--                   Se carga en /admin al activar (Simplia asume el costo).
--   * bot        -> clave que el propio negocio crea y paga en SU cuenta de
--                   OpenAI; alimenta el bot conversacional de n8n. La ingresa
--                   el negocio en su configuración inicial.
--
-- El texto anterior ("IA/OpenAI con tu propia cuenta") venía del diseño Opción B
-- (migración 20260707120000) y era ambiguo: sugería que TODA la IA corría por
-- cuenta del negocio, cuando solo aplica al bot.

update public.subscription_plans
set features = '["30 SQLs calificados incluidos al mes", "SQL adicional: $4.50", "200 mensajes de WhatsApp incluidos", "Mensaje adicional: $0.05", "IA del bot con tu propia cuenta de OpenAI", "Agente IA especializado", "Dashboard de resultados", "Soporte por grupo de WhatsApp"]'::jsonb,
    updated_at = now()
where code = 'starter';

update public.subscription_plans
set features = '["150 SQLs calificados incluidos al mes", "SQL adicional: $4.00", "1.200 mensajes de WhatsApp incluidos", "Mensaje adicional: $0.04", "IA del bot con tu propia cuenta de OpenAI", "Agente IA especializado", "Dashboard de resultados", "Soporte prioritario"]'::jsonb,
    updated_at = now()
where code = 'growth';

update public.subscription_plans
set features = '["350 SQLs calificados incluidos al mes", "SQL adicional: $3.50", "3.000 mensajes de WhatsApp incluidos", "Mensaje adicional: $0.035", "IA del bot con tu propia cuenta de OpenAI", "Agente IA especializado", "Dashboard de resultados", "Soporte dedicado con SLA"]'::jsonb,
    updated_at = now()
where code = 'scale';

-- La fila decía {"mode": "client_key", "global_fallback": true} desde el
-- 2026-07-07 y ningún código la leía. Se deja como registro declarativo del
-- reparto real de costos por superficie.
update public.billing_settings
set value = jsonb_build_object(
        'mode', 'split_by_surface',
        'onboarding', 'simplia_global_key',
        'app', 'simplia_per_client_key',
        'bot', 'client_own_key'
    ),
    updated_at = now()
where key = 'openai_billing';
