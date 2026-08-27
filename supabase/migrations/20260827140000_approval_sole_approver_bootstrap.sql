-- Corrige un bloqueo real de la Fase C: con un solo platform_owner en todo
-- el sistema, esa persona nunca podía aprobar NINGUNA solicitud —ni la
-- propia ni una que ella misma hubiera pedido en nombre de otro—, porque no
-- existe nadie más con `approve_critical_action`. Dar de alta al segundo
-- aprobador quedaba entonces solo al alcance de una asignación manual por
-- SQL, permanentemente, no como un paso de arranque de una sola vez.
--
-- La excepción es estrecha a propósito: se permite auto-aprobar ÚNICAMENTE
-- cuando el decisor es, en ese momento, el ÚNICO usuario con una capacidad
-- que otorgue `approve_critical_action` en todo el sistema — en cuanto
-- exista un segundo aprobador, la regla dura ("nunca tu propia solicitud")
-- vuelve a aplicar sin excepción, para siempre. Cada vez que se usa esta
-- vía queda marcado de forma permanente e irreversible en la propia fila
-- (nunca se borra ni se reescribe), para que quede visible en cualquier
-- auditoría futura.
alter table public.approval_requests
    add column self_approved_bootstrap boolean not null default false;

comment on column public.approval_requests.self_approved_bootstrap is
    'true si esta solicitud se autoaprobó bajo la excepción de "único aprobador activo" (ver _shared/approvals.ts, countActiveApprovers). Queda marcado para siempre, incluso si después se suman más aprobadores.';
