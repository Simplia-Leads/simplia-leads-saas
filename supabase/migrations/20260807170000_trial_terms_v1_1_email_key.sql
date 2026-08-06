-- SL-LEGAL-TRIAL v1.1 — corrige la cláusula 1 tras el cambio de llave
-- antifraude de RUC a correo (docs/business/SL-PMO-012). La v1.0 seguía
-- diciendo "una única prueba gratuita por RUC" incluso después de que
-- 20260807130000_trial_email_identity.sql movió esa llave a
-- email_fingerprint — texto legal desactualizado mostrado en /register.
--
-- La versión anterior NO se modifica: queda archivada para auditoría, porque
-- ya pudo haber sido aceptada con ese texto exacto (legal_acceptances guarda
-- terms_document_id, no una copia del contenido).
update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = 'SL-LEGAL-TRIAL'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    'SL-LEGAL-TRIAL',
    '1.1',
    'Términos de la prueba gratuita SimpliaLeads',
    E'# Prueba gratuita SimpliaLeads\n\n'
    || E'1. El registro reserva una única prueba gratuita por correo electrónico.\n'
    || E'2. El negocio dispone de 7 días para completar su onboarding. El tiempo de espera atribuible a la activación técnica de Simplia no consume ese plazo.\n'
    || E'3. La prueba dura 120 horas desde que el dashboard queda técnicamente activo.\n'
    || E'4. No se solicita tarjeta para iniciar. El negocio puede elegir y pagar un plan en cualquier momento.\n'
    || E'5. Al vencer la prueba, el dashboard se bloquea y existe una ventana de 25 horas para iniciar el pago. Un comprobante enviado a revisión pausa la eliminación.\n'
    || E'6. Si no existe pago o revisión vigente, Simplia eliminará la cuenta operativa y conservará únicamente identificadores pseudonimizados para impedir pruebas repetidas y los registros exigidos por obligaciones legales.\n'
    || E'7. Los datos se tratarán para prestar la prueba, activar integraciones, prevenir abuso (incluida una verificación automática de que el registro lo realiza una persona), gestionar soporte y, si el negocio contrata, facturar el servicio.\n',
    'active',
    now(),
    '{"document_code":"SL-LEGAL-TRIAL","requires_legal_approval":true,"supersedes":"1.0","change_reason":"RUC ya no es la llave antifraude del free trial (SL-PMO-012)"}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
