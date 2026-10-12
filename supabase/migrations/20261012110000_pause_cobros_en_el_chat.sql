-- Pausa únicamente Cobros en el chat (lead -> negocio).
-- El checkout y la facturación de la suscripción (negocio -> Simplia)
-- usan otras tablas y continúan operativos.
begin;

update public.organization_payment_settings
   set enabled = false
 where enabled = true;

alter table public.organization_payment_settings
  add constraint organization_payment_settings_chat_cobros_paused
  check (enabled = false);

comment on constraint organization_payment_settings_chat_cobros_paused
  on public.organization_payment_settings is
  'Cobros en el chat: Próximamente. Quitar mediante una migración revisada antes de reactivar el feature.';

commit;
