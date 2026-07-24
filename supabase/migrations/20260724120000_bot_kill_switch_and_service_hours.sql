-- Módulo Ajustes (ampliación de la Fase D) — kill switch del bot + horario de atención.
-- Diseño canónico: docs/ajustes/PLAN_MODULO_AJUSTES_SETTINGS_BOT.md (sección "Disponibilidad del bot").
--
-- Ambos valores son RUNTIME (los evalúa n8n en cada mensaje, en el nodo Code
-- "activation schedule" que YA existe en los workflows de citas y reuniones) y
-- deliberadamente NO forman parte del prompt compilado: son reglas deterministas,
-- no interpretadas por el modelo, igual que el resto de validaciones críticas del
-- proyecto (fechas, horarios de agenda, etc.). Por eso no generan una nueva
-- prompt_version ni pasan por el ciclo candidate/published — se aplican de inmediato.
--
-- bot_enabled = false ⇒ el bot no responde absolutamente nada hasta reactivarse.
-- service_hours ausente (sin fila) ⇒ SIN restricción de horario, para no afectar
-- retroactivamente a negocios que no han configurado esta función todavía
-- (el workflow de reuniones está activo en producción).

alter table bre.projects
    add column if not exists bot_enabled boolean not null default true;

create table if not exists bre.service_hours (
    project_id uuid primary key references bre.projects(id) on delete cascade,
    timezone text not null default 'America/Guayaquil',
    weekday_enabled boolean not null default true,
    weekday_start time not null default '09:00',
    weekday_end time not null default '18:00',
    saturday_enabled boolean not null default false,
    saturday_start time,
    saturday_end time,
    sunday_enabled boolean not null default false,
    sunday_start time,
    sunday_end time,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

drop trigger if exists update_service_hours_updated_at on bre.service_hours;
create trigger update_service_hours_updated_at
before update on bre.service_hours
for each row execute function public.update_updated_at();

-- Mismo patrón que bre.template_overrides: RLS activa sin políticas — solo
-- accesible vía onboarding-bre-api con service_role.
alter table bre.service_hours enable row level security;
