-- Retira las 4 copias forenses del corte a tenant-safe v2
-- (cw.forensic_conversations_legacy_20260820, _contacts_, _messages_,
-- _label_events_), creadas en 20260820130000 como "evidencia inmutable, no
-- reemplazo de un backup" del estado de las tablas legacy justo antes del
-- corte documentado en docs/operations/ESTABILIZACION_CHATWOOT_BACKUP_RUNBOOK.md.
--
-- Por qué es seguro borrarlas ahora (2026-09-30, ~41 días después del corte):
-- 1. El corte fue verificado en vivo durante 72+ horas (paso 8 del runbook) y
--    las propias tablas legacy (dual-write) que estas copias retrataban ya
--    fueron retiradas por completo el 2026-09-28 (ver CLAUDE.md, "Legacy cw.*
--    tables are GONE").
-- 2. Su único lector real, cw.isolate_legacy_qa_conversation_fixtures(uuid,
--    bigint[]), se invocó una sola vez con la lista cerrada de 12 IDs
--    sintéticos del runbook (900001..900012) — verificado en producción:
--    cw.qa_conversation_fixtures ya tiene exactamente esas 12 filas. No queda
--    ningún ID pendiente de aislar.
-- 3. No hay FKs de otras tablas hacia estas 4, ni vistas que dependan de
--    ellas (verificado contra pg_constraint/pg_depend antes de escribir esto).
-- 4. Nada en supabase/functions/, src/ ni scripts/ las referencia — solo el
--    archivo de tipos autogenerado y este mismo runbook, como paso ya
--    ejecutado.
--
-- Se borra también la función que solo existe para leerlas, para no dejar
-- una función rota apuntando a tablas que ya no existen.

drop function if exists cw.isolate_legacy_qa_conversation_fixtures(uuid, bigint[]);

drop table if exists cw.forensic_conversations_legacy_20260820;
drop table if exists cw.forensic_contacts_legacy_20260820;
drop table if exists cw.forensic_messages_legacy_20260820;
drop table if exists cw.forensic_label_events_legacy_20260820;
