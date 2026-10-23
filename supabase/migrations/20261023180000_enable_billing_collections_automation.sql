-- Activa la cadencia automática de cobranza una vez cerradas sus compuertas:
-- - SES transaccional y de cobranza operativo;
-- - outbox idempotente;
-- - crons/heartbeats instalados;
-- - portal conserva Ayuda y Facturación durante suspensión;
-- - citas y reuniones cortan toda automatización mediante
--   can_run_organization_automation().
--
-- No activa PayPhone recurrente/tokenizado ni recepción de comprobantes por
-- correo: esas superficies tienen compuertas externas independientes.

insert into public.billing_settings (key, value, is_public)
values (
    'billing_collection_features',
    jsonb_build_object(
        'notifications_enabled', true,
        'transactional_notifications_enabled', true,
        'suspension_v2_enabled', true,
        'inbound_proof_enabled', false,
        'payphone_single_charge_enabled', false,
        'payphone_tokenized_enabled', false,
        'dry_run', false
    ),
    false
)
on conflict (key) do update
set value = coalesce(public.billing_settings.value, '{}'::jsonb)
    || jsonb_build_object(
        'notifications_enabled', true,
        'transactional_notifications_enabled', true,
        'suspension_v2_enabled', true,
        'inbound_proof_enabled', false,
        'payphone_single_charge_enabled', false,
        'payphone_tokenized_enabled', false,
        'dry_run', false
    ),
    is_public = false,
    updated_at = now();
