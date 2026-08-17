-- Una misma persona no puede ocupar dos veces el mismo bloque.
--
-- POR QUÉ
-- `public.scheduled_appointments` no tenía ninguna restricción de unicidad (la
-- DDL base, 20260630120000, solo crea índices NO únicos). La única defensa era
-- el nodo n8n `Does that appointment already exist?`, que en citas cuenta la
-- ocupación del bloque contra `capacity_per_slot`:
--
--     capacity > 0 and booked >= capacity   -- por (proyecto, fecha, hora, agency)
--
-- Esa consulta limita el AFORO, pero no mira QUIÉN reserva. Con cupo > 1 la
-- misma persona puede ocupar varios huecos del mismo bloque, y eso no es
-- legítimo con ningún cupo.
--
-- CASO REAL que motivó esta migración (Hela Spa, cupo 2, 2026-08-13):
--
--   8f6e6e9d…  14:00:34.263  conversation_id=2  Jose Vergara  Hela Spa Polanco
--   977930aa…  14:00:37.744  conversation_id=2  Jose Vergara  Hela Spa Polanco
--
-- 3,5 s de diferencia: la primera ya había hecho commit, así que la segunda
-- contó booked=1 contra capacity=2 y pasó. NO fue una condición de carrera —
-- fue el comportamiento diseñado, con el cupo de 2 haciendo visible el hueco.
-- Por eso se arregla con un índice y no con un cerrojo: es determinista.
--
-- CÓMO CONVIVE CON EL CUPO
-- El contacto forma parte de la clave, así que el índice NO interfiere con el
-- aforo configurado en el onboarding: con `capacity_per_slot = 3` o `= 0`
-- (ilimitado), tres personas distintas comparten bloque sin problema porque su
-- clave difiere. Lo único que este índice prohíbe es la misma persona dos veces.
-- El aforo lo sigue decidiendo la consulta de n8n + la regla `capacity_per_slot`.

set constraints all immediate;

-- 1) Deduplicar, o el índice no se puede crear.
--    Se conserva SIEMPRE la fila más antigua. Las sobrantes son duplicados
--    exactos de esa (misma persona, mismo bloque), así que no hay pérdida de
--    información: la superviviente tiene los mismos datos.
with ordenadas as (
    select
        id,
        row_number() over (
            partition by
                bre_project_id,
                appointment_date,
                appointment_time,
                coalesce(contact_id, conversation_id)
            order by created_at, id
        ) as posicion
    from public.scheduled_appointments
    where status in ('scheduled', 'rescheduled')
      and coalesce(contact_id, conversation_id) is not null
)
delete from public.scheduled_appointments sa
using ordenadas o
where sa.id = o.id
  and o.posicion > 1;

-- 2) El índice.
--
--    PARCIAL sobre `status`: cancelar y volver a reservar el mismo hueco es un
--    flujo real (el bot exige cancelar antes de reprogramar). Un índice total
--    lo prohibiría.
--
--    `coalesce(contact_id, conversation_id)`: ambas columnas son NULLABLE y hoy
--    en producción `contact_id` viene NULL y `conversation_id` trae el id de la
--    conversación de Chatwoot. Una conversación pertenece a un solo lead, así
--    que sirve de identidad cuando falta el contacto.
--
--    `is not null` en el WHERE: sin esa guarda, todas las filas sin contacto NI
--    conversación colapsarían a una sola clave y se perderían citas legítimas.
--
--    SIN `agency` en la clave: incluirla dejaría que la misma persona se
--    duplicara en dos sedes a la misma hora, que es igual de imposible.
create unique index if not exists scheduled_appointments_activa_unica
    on public.scheduled_appointments (
        bre_project_id,
        appointment_date,
        appointment_time,
        coalesce(contact_id, conversation_id)
    )
    where status in ('scheduled', 'rescheduled')
      and coalesce(contact_id, conversation_id) is not null;

comment on index public.scheduled_appointments_activa_unica is
    'Impide que la misma persona ocupe dos veces el mismo bloque. El aforo '
    '(capacity_per_slot) es otra cosa y lo sigue decidiendo la consulta de n8n: '
    'como el contacto va en la clave, N personas distintas comparten bloque sin '
    'colisionar. Ver 20260815120000 para el caso real que lo motivó.';
