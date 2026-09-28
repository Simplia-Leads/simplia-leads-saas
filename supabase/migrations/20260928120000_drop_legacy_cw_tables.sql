-- Incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md),
-- cierre final de la Fase 3.3: DROP de las tablas cw.* legacy.
--
-- Estaban congeladas desde 20260924150000 (sin acceso de clientes, sin doble
-- escritura). Verificado de nuevo antes de este DROP, el 2026-09-28:
--   - ningún código (Edge Functions, frontend, scripts, n8n) las lee ni las
--     escribe;
--   - ninguna función SQL las referencia salvo dos que también son código
--     muerto (cw.prune_deleted_label_references, cw.resolve_chatwoot_channel_label
--     — 0 disparadores, 0 llamadores en el repo);
--   - public.purge_organization_data_legacy_20260820 las descubre por
--     information_schema en tiempo de ejecución (nunca por nombre fijo), así
--     que se adapta sola sin ningún cambio;
--   - cw.conversations_current_resolve_channel_biu (el trigger que resolvía
--     `canal`) SOLO existía en la tabla legacy, nunca se portó a _v2 — pero
--     los tres escritores (chatwoot-sync, chatwoot-label-webhook,
--     chatwoot-repair-conversations) ya calculan `canal` en TypeScript antes
--     de escribir la fila (resolveConversationChannel()), confirmado con
--     filas reales de _v2 escritas el 2026-09-25 con `canal` ya resuelto. El
--     trigger era redundante, nunca la fuente real.
--
-- Orden: hijos antes que padres, por FK (contact_inboxes/contact_attribute_history
-- → contacts_current; conversation_attribute_history/conversation_label_history/
-- business_stage_history/messages → conversations_current → contacts_current)
-- Y por política RLS (contact_attribute_history, conversation_attribute_history y
-- conversation_label_events tienen su tenant_isolation escrita como un EXISTS
-- contra contacts_current/conversations_current — Postgres bloquea el DROP de
-- la tabla referenciada mientras esa política siga viva en la otra tabla, así
-- que conversation_label_events se dropea aquí, no en el lote independiente de
-- más abajo). Las dos vistas que dependen de tablas legacy van primero, y las
-- funciones huérfanas al final (una de ellas solo queda huérfana una vez cae
-- el trigger, que se va con la tabla).
--
-- docs/reference/supabase_replicacion_simpliale_solo_public_cw_actualizado_20260528.sql
-- sigue mencionando estos objetos: es un snapshot histórico para replicación
-- externa, no código vivo, y se deja intacto a propósito.

-- Las tablas _v2 se crearon copiando los DEFAULT de la legacy (`LIKE ...
-- INCLUDING DEFAULTS`), así que 6 de ellas comparten la MISMA secuencia física
-- con su par legacy en vez de tener una propia — verificado contra pg_attrdef,
-- no asumido. La secuencia sigue siendo "propiedad" (SERIAL ownership) de la
-- columna legacy; sin este paso, DROP TABLE la arrastraría consigo y rompería
-- el DEFAULT de la tabla _v2 que sigue viva. Se le cambia el dueño a la
-- columna _v2 antes de borrar nada.
alter sequence cw.attribute_definitions_id_seq owned by cw.attribute_definitions_v2.id;
alter sequence cw.contact_inboxes_id_seq owned by cw.contact_inboxes_v2.id;
alter sequence cw.conversation_attribute_history_id_seq owned by cw.conversation_attribute_history_v2.id;
alter sequence cw.label_catalog_id_seq owned by cw.label_catalog_v2.id;
alter sequence cw.raw_ingest_id_seq owned by cw.raw_ingest_v2.id;
alter sequence cw.sync_runs_id_seq owned by cw.sync_runs_v2.id;

drop view if exists cw.commercial_audit_events;
drop view if exists cw.sync_health;

drop function if exists cw.prune_deleted_label_references(bigint);

drop table if exists cw.contact_inboxes;
drop table if exists cw.contact_attribute_history;
drop table if exists cw.conversation_attribute_history;
drop table if exists cw.conversation_label_history;
drop table if exists cw.business_stage_history;
drop table if exists cw.messages;
drop table if exists cw.conversation_label_events;
drop table if exists cw.conversations_current;
drop table if exists cw.contacts_current;

drop function if exists cw.set_resolved_chatwoot_channel();
drop function if exists cw.resolve_chatwoot_channel_label(jsonb, jsonb, jsonb, jsonb, text, bigint);

drop table if exists cw.account_config;
drop table if exists cw.attribute_definitions;
drop table if exists cw.attribute_key_catalog;
drop table if exists cw.daily_metrics;
drop table if exists cw.inboxes;
drop table if exists cw.label_catalog;
drop table if exists cw.raw_ingest;
drop table if exists cw.reporting_events;
drop table if exists cw.sync_cursor;
drop table if exists cw.sync_runs;
drop table if exists cw.teams;
