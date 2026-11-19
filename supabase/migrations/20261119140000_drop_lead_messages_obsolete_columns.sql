-- «Pedir los datos en varios mensajes», fase 2 (Plan 7, 2026-11-19).
--
-- La fase 1 (20261119120000) vació y marcó obsoletas estas dos columnas cuando el reparto pasó a decidirlo el
-- código (leadMessageChunks, leadChunkHeading). Comprobado antes de borrarlas, el mismo día:
--   - ninguna fila tenía valores (0 y 0);
--   - ninguna función SQL ni vista las nombra;
--   - las funciones desplegadas (qualification-runtime-api v51, onboarding-bre-api v174) ya no las leen ni
--     las escriben; en el código solo quedaban los tipos generados.
-- Las versiones publicadas que aún traigan `secondMessageLead`/`leadMessageGroups` en su instantánea jsonb se
-- leen igual: el runtime ignora esas claves.

alter table bre.qualifying_config drop column if exists second_message_lead;
alter table bre.qualifying_config drop column if exists lead_message_groups;
