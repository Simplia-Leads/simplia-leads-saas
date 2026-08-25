-- Amplía appointment_status a los 7 estados completos de
-- DEFINICION_OPERATIVA_SQL_v1.0.md §5 (hasta ahora solo not_started/scheduled/
-- cancelled). Los 4 nuevos:
--
-- - proposed / pending_data: se detectan igual que sql_status — desde la
--   MISMA plantilla que ya dispara el turno (N8N_WORKFLOW.md §43), sin nodo
--   nuevo aparte de un gate + insert, mismo patrón que §42.
-- - completed / no_show: NO tienen ninguna señal automática en el producto —
--   nadie sabe hoy si el cliente realmente llegó a la cita. Se marcan a mano
--   por el asesor desde el dashboard (Seguimiento), no desde n8n. Por eso
--   created_by existe: NULL cuando lo escribe n8n (automático), con valor
--   cuando lo escribe una persona desde la UI.

alter table public.lead_appointment_status_events
    drop constraint lead_appointment_status_events_appointment_status_check;

alter table public.lead_appointment_status_events
    add constraint lead_appointment_status_events_appointment_status_check
    check (appointment_status in (
        'not_started', 'proposed', 'pending_data', 'scheduled',
        'completed', 'cancelled', 'no_show'
    ));

alter table public.lead_appointment_status_events
    add column if not exists created_by uuid references auth.users(id) on delete set null;

comment on column public.lead_appointment_status_events.created_by is
    'NULL cuando el evento lo escribe n8n automáticamente (proposed/pending_data/scheduled/cancelled). Con valor cuando un asesor lo marca a mano desde el dashboard (completed/no_show — no existe forma automática de saber si el cliente llegó a la cita).';

-- El marcado manual de completed/no_show NO se escribe directo desde el
-- navegador (a diferencia de otras tablas `public.*`): esta tabla requiere
-- `bre_project_id`, y el schema `bre` no es accesible desde `authenticated`
-- (solo vía `onboarding-bre-api` con `service_role`, ver CLAUDE.md). La acción
-- de marcar se resuelve en una Edge Function (con `service_role`, que sí
-- puede leer `bre.projects` para resolver `bre_project_id` desde
-- `organization_id`), no con una policy de INSERT para `authenticated` aquí.
