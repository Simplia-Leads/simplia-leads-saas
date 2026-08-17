-- El índice de cita activa única confundía dos espacios de identificadores.
--
-- QUÉ PASABA
-- La clave era `coalesce(contact_id, conversation_id)`. El razonamiento de
-- 20260815120000 es correcto DENTRO de un espacio ("una conversación pertenece a
-- un solo lead, así que sirve de identidad cuando falta el contacto"), pero se
-- le escapó que las dos columnas son espacios DISTINTOS y sus valores colisionan:
-- ambos son enteros pequeños guardados como texto.
--
-- CASO REAL (Hela Spa, 2026-08-17):
--
--   fila antigua:  contact_id = NULL   conversation_id = '1'   -> clave '1'
--   fila nueva:    contact_id = '1'    conversation_id = '7'   -> clave '1'
--
-- Personas distintas, misma clave. El insert de la segunda fue rechazado con
-- 23505 y el cliente se quedó sin cita habiendo cupo libre — después de que el
-- bot le hubiera dicho "su cita ha sido agendada con éxito".
--
-- No es un caso de laboratorio: los `contact_id` y los `conversation_id` bajos
-- son justamente los más comunes en cualquier cuenta de Chatwoot, así que la
-- colisión es probable, no teórica.
--
-- ARREGLO
-- Se separa el espacio con un prefijo. `c:` para contacto y `v:` para
-- conversación, de modo que un contacto 1 y una conversación 1 no puedan chocar.
--
-- Cambiar la clave así sólo puede SEPARAR grupos existentes, nunca unirlos, así
-- que no hace falta deduplicar otra vez: ninguna pareja de filas que hoy tenga
-- claves distintas puede pasar a compartirla.

set constraints all immediate;

drop index if exists public.scheduled_appointments_activa_unica;

create unique index scheduled_appointments_activa_unica
    on public.scheduled_appointments (
        bre_project_id,
        appointment_date,
        appointment_time,
        (case
            when contact_id is not null then 'c:' || contact_id
            else 'v:' || conversation_id
        end)
    )
    where status in ('scheduled', 'rescheduled')
      and coalesce(contact_id, conversation_id) is not null;

comment on index public.scheduled_appointments_activa_unica is
    'Impide que la misma persona ocupe dos veces el mismo bloque. La identidad va '
    'PREFIJADA (c: contacto, v: conversacion) porque los dos espacios de ids '
    'colisionan entre si: un contacto 1 y una conversacion 1 compartian clave y '
    'bloqueaban a clientes distintos. El aforo (capacity_per_slot) es otra cosa y '
    'lo decide la consulta de n8n. Ver 20260815120000 y 20260817060000.';
