-- Conversaciones de prueba silenciosas (2026-12-10, pedido del dueño).
--
-- Una prueba en vivo en un negocio real no le avisa nada a ese negocio. El contacto de prueba lleva
-- `simplia_prueba = silenciosa` (lo pone el arnés de QA antes del primer mensaje) y
-- `qualification-handoff-dispatcher` deja su aviso en `test_silenced`: sin correo al asesor ni al negocio y
-- sin asignar asesor. `qualification-runtime-api` no registra su incidente (sin aviso en la app ni correo).
-- Código: supabase/functions/_shared/silent-test-conversation.ts. Doc: docs/qa/BATERIA_CONVERSACIONAL.md.
--
-- Fechada antes de las migraciones pendientes de la rama del entorno de pruebas (2026-12-09/10), para que esas
-- sigan en orden cuando se suban.

alter table public.qualification_handoff_notifications
    drop constraint if exists qualification_handoff_notifications_status_check;
alter table public.qualification_handoff_notifications
    add constraint qualification_handoff_notifications_status_check
    check (status = any (array['pending', 'processing', 'sent', 'failed', 'no_recipient', 'test_silenced']));

alter table public.lead_team_notices
    drop constraint if exists lead_team_notices_status_check;
alter table public.lead_team_notices
    add constraint lead_team_notices_status_check
    check (status = any (array['pending', 'processing', 'sent', 'failed', 'no_recipient', 'test_silenced']));
