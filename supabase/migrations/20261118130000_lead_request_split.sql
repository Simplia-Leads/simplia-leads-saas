-- «Pedir los datos en dos mensajes» (Plan 6, parte C, 2026-11-18).
--
-- Cada negocio decide si el asistente pide los datos del lead en un solo mensaje (como hoy) o en dos:
-- primero los de contacto y, cuando los recibe, los del producto. Va en bre.qualifying_config, que
-- existe para todos los proyectos y viaja en qualifying_tree_snapshot.config: así llega a cada
-- solicitud del runtime (qualification_requests.tree_snapshot) sin tocar n8n.
--
-- El grupo de cada dato NO va en bre.lead_capture_fields: esas filas se reescriben con
-- delete-then-insert desde cuatro editores, y una columna que alguno no conozca se perdería al guardar.
-- `lead_message_groups` es {clave del dato: 1|2}; la clave es la del runtime (field_key, o custom_key
-- en un dato propio). Una clave ausente toma el valor por defecto: los datos de una ruta van en el
-- segundo mensaje y el resto en el primero.

alter table bre.qualifying_config
    add column if not exists split_lead_request boolean not null default false,
    add column if not exists second_message_lead text,
    add column if not exists lead_message_groups jsonb not null default '{}'::jsonb;

alter table bre.qualifying_config
    drop constraint if exists qualifying_config_second_message_lead_check,
    add constraint qualifying_config_second_message_lead_check
        check (second_message_lead is null or char_length(second_message_lead) between 1 and 200),
    drop constraint if exists qualifying_config_lead_message_groups_check,
    add constraint qualifying_config_lead_message_groups_check
        check (jsonb_typeof(lead_message_groups) = 'object');

comment on column bre.qualifying_config.split_lead_request is
    'Pide los datos del lead en dos mensajes: primero el grupo 1 y, cuando está completo, el grupo 2.';
comment on column bre.qualifying_config.second_message_lead is
    'Encabezado del segundo mensaje; {producto} se reemplaza por el producto elegido. NULL = texto por defecto.';
comment on column bre.qualifying_config.lead_message_groups is
    'Grupo (1 o 2) de cada dato por su clave de runtime. Sin clave: los datos de ruta van en el 2 y el resto en el 1.';
