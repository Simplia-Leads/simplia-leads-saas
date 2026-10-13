-- Buffer de mensajes entrantes del asistente, independiente del prompt y del objetivo.
-- Los negocios existentes conservan los 90 segundos que ya usaban ambos workflows.
alter table bre.projects
  add column if not exists response_wait_seconds integer not null default 90;

alter table bre.projects
  add constraint projects_response_wait_seconds_range
  check (response_wait_seconds between 10 and 180);

comment on column bre.projects.response_wait_seconds is
  'Segundos que n8n espera para agrupar mensajes seguidos antes de responder (citas y reuniones). Configurable por negocio; 90 por defecto.';
