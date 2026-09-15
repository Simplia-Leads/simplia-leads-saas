-- Programa de partners — extensión 2026-09-15 (mismo día que
-- 20260915090000, corrección de alcance tras verificar en vivo el esquema
-- REAL del proyecto externo bojwhgsmqfybvrikrowp): partner_signups ganó una
-- máquina de estado de onboarding que no existía cuando se diseñó la Fase 1
-- (assets_status/assets_uploaded_at/contract_*/payout_*). Dos cambios:
--
-- 1) El snapshot cacheado al vincular (mismo principio que
--    partner_company/partner_email de la migración anterior — la decisión de
--    recompensa nunca debe depender de que el proyecto externo esté
--    disponible) gana los 3 campos de cobro del partner, para que el staff
--    los tenga a mano en /admin sin volver a leer el proyecto externo cuando
--    le toque depositar.
-- 2) La decisión "pagado" ahora exige subir el comprobante de la
--    transferencia — reward_proof_path + bucket privado, mismo patrón que
--    lead_payment_proofs (20260909120000_lead_payments_services_phase1.sql).

alter table public.partner_referrals
    add column partner_payout_bank text,
    add column partner_payout_account_number text,
    add column partner_payout_payment_link text,
    add column reward_proof_path text;

comment on column public.partner_referrals.partner_payout_bank is 'Snapshot de partner_signups.payout_bank al vincular. Dato operativo para que el staff sepa a qué cuenta depositar — ningún cálculo del sistema lo usa.';
comment on column public.partner_referrals.partner_payout_account_number is 'Snapshot de partner_signups.payout_account_number al vincular.';
comment on column public.partner_referrals.partner_payout_payment_link is 'Snapshot de partner_signups.payout_payment_link al vincular (link de pago alternativo, si el partner lo dejó en vez de una cuenta bancaria).';
comment on column public.partner_referrals.reward_proof_path is 'Ruta en el bucket privado partner-reward-proofs del comprobante de la transferencia. Obligatorio al decidir reward_status = paid, congelado en el payload de la solicitud de aprobación (maker/checker) igual que el resto de la decisión.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partner-reward-proofs', 'partner-reward-proofs', false, 5242880,
        array['image/png', 'image/jpeg', 'application/pdf'])
on conflict (id) do nothing;
