-- Configuración tunable para el nuevo cron operational-reminders-sweep
-- (supabase/functions/operational-reminders-sweep/index.ts). Cierra el gap
-- documentado en docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §7:
-- "Recordatorio para request_activation sin actuar por Simplia, y para
-- comprobantes de pago manual en revisión" — hoy cada flujo envía UN correo
-- interno cuando el negocio hace su parte (request_activation en
-- organization-integrations-api, submit_payment_for_review en
-- payments-onboarding-api) pero nunca vuelve a avisar si Simplia no actúa.
--
-- No se crea tabla nueva: el estado de "ya se recordó" se guarda en
-- organization_trials.metadata / payment_intents.metadata (ambas ya tienen
-- columna metadata jsonb), mismo patrón que sendLifecycleReminders() en
-- cleanup-expired-trials/index.ts.
insert into public.billing_settings (key, value, is_public)
values (
    'operational_reminders',
    jsonb_build_object(
        'activation_pending_initial_hours', 24,
        'activation_pending_repeat_hours', 24,
        'payment_review_initial_hours', 48,
        'payment_review_repeat_hours', 24
    ),
    false
)
on conflict (key) do nothing;
