-- SL-LEGAL-TRIAL v1.2 — la prueba gratuita queda enganchada al contrato general.
--
-- El registro de /register acepta un documento propio y corto (las reglas de la
-- prueba: plazos, eliminación, huella antifraude), NO el contrato completo. Eso
-- sigue siendo correcto: el negocio de prueba todavía no contrata un plan y el
-- texto que lee tiene que ser el de la prueba.
--
-- Lo que faltaba es la bisagra: publicado SL-LEGAL-001 v1.0 (Términos y
-- Condiciones de Uso y Contratación), el documento de la prueba debe decir que
-- ese contrato también rige el uso de la plataforma durante la prueba y dónde
-- leerlo (/terminos, la misma URL pública que usa PayPhone). Sin esa cláusula,
-- un negocio en prueba usa el producto sin ningún vínculo con el contrato hasta
-- que llega al checkout.
--
-- La versión anterior NO se modifica: queda archivada para auditoría, porque ya
-- fue aceptada con ese texto exacto (legal_acceptances guarda terms_document_id,
-- no una copia del contenido).

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = 'SL-LEGAL-TRIAL'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    'SL-LEGAL-TRIAL',
    '1.2',
    'Términos de la prueba gratuita SimpliaLeads',
    E'# Prueba gratuita SimpliaLeads\n\n'
    || E'1. El registro reserva una única prueba gratuita por correo electrónico.\n'
    || E'2. El negocio dispone de 7 días para completar su onboarding. El tiempo de espera atribuible a la activación técnica de Simplia no consume ese plazo.\n'
    || E'3. La prueba dura 120 horas desde que el dashboard queda técnicamente activo.\n'
    || E'4. No se solicita tarjeta para iniciar. El negocio puede elegir y pagar un plan en cualquier momento.\n'
    || E'5. Al vencer la prueba, el dashboard se bloquea y existe una ventana de 25 horas para iniciar el pago. Un comprobante enviado a revisión pausa la eliminación.\n'
    || E'6. Si no existe pago o revisión vigente, Simplia eliminará la cuenta operativa y conservará únicamente identificadores pseudonimizados para impedir pruebas repetidas y los registros exigidos por obligaciones legales.\n'
    || E'7. Los datos se tratarán para prestar la prueba, activar integraciones, prevenir abuso (incluida una verificación automática de que el registro lo realiza una persona), gestionar soporte y, si el negocio contrata, facturar el servicio.\n'
    || E'8. El uso de la plataforma durante la prueba se rige además por los Términos y Condiciones de Uso y Contratación de SimpliaLeads (SL-LEGAL-001), disponibles en https://simplia-leads-saas.gerencia-49f.workers.dev/terminos. En caso de contratación, esos Términos deberán aceptarse de forma expresa en el checkout.\n',
    'active',
    now(),
    '{"document_code":"SL-LEGAL-TRIAL","requires_legal_approval":true,"supersedes":"1.1","change_reason":"Enlazar la prueba gratuita con SL-LEGAL-001 v1.0"}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
