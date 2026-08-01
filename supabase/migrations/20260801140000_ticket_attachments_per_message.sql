-- Adjuntos por mensaje dentro de la conversación de un ticket.
--
-- Hasta ahora `support_ticket_attachments` solo apuntaba al ticket, así que un
-- archivo solo podía subirse al abrir el caso (cliente) o desde la sección
-- "Adjuntos" (Simplia): al responder no se podía adjuntar nada, y los archivos
-- quedaban sueltos, sin saber a qué mensaje pertenecían.
--
-- Con `update_id` cada archivo puede colgar del mensaje que lo acompaña y
-- renderizarse dentro de esa burbuja de la conversación. Los adjuntos ya
-- existentes quedan con `update_id = null`, que significa "pertenece a la
-- solicitud original" — se siguen mostrando en el bloque de archivos de arriba.
--
-- `on delete set null`: borrar una entrada del historial no debe borrar el
-- archivo del caso; solo lo desvincula de ese mensaje.

alter table public.support_ticket_attachments
    add column if not exists update_id uuid references public.support_ticket_updates(id) on delete set null;

create index if not exists support_ticket_attachments_update_idx
    on public.support_ticket_attachments(update_id)
    where update_id is not null;

comment on column public.support_ticket_attachments.update_id is
    'Mensaje de la conversación al que acompaña este archivo. NULL = adjunto de la solicitud original (se muestra en el bloque de archivos del ticket, no dentro de un mensaje).';
