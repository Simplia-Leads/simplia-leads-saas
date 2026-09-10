-- Cobros en el Chat — Servicios (SL-PMO-016), Fase 3: bucket para el
-- comprobante/factura que el NEGOCIO le entrega a su cliente final.
--
-- Privado como tax-documents/payment-proofs; el lead lo recibe vía URL
-- firmada de corta vida generada por la función de borde, nunca por acceso
-- público directo al bucket.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lead-sales-documents', 'lead-sales-documents', false, 2097152, array['application/pdf'])
on conflict (id) do nothing;
