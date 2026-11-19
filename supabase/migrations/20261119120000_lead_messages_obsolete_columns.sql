-- «Pedir los datos en varios mensajes» queda como interruptor (Plan 7, paso 2, 2026-11-19).
--
-- El dueño pidió que no se configure por dato: el reparto lo decide el código para todos
-- (_shared/lead-field-grouping.ts, leadMessageChunks: con más de 5 datos, primero los generales y después los
-- de la ruta, en tandas parejas de 5 como máximo). El encabezado propio del segundo mensaje y los grupos por
-- dato se retiran. Fase 1: nadie las lee ni las escribe y se vacían; las versiones publicadas que aún traigan
-- esas claves se leen igual, porque el runtime las ignora. Fase 2 (otra migración, ya con las funciones
-- redesplegadas): borrar las dos columnas. Comprobado antes: ningún negocio tenía valores propios en ellas.

set constraints all immediate;

update bre.qualifying_config
set second_message_lead = null,
    lead_message_groups = '{}'::jsonb
where second_message_lead is not null
   or lead_message_groups <> '{}'::jsonb;

comment on column bre.qualifying_config.second_message_lead is
    'OBSOLETA desde 2026-11-19: el encabezado lo decide el código (leadChunkHeading). Se borra en la fase 2.';
comment on column bre.qualifying_config.lead_message_groups is
    'OBSOLETA desde 2026-11-19: el reparto lo decide el código (leadMessageChunks). Se borra en la fase 2.';
