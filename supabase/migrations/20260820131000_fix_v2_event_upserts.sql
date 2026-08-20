-- PostgREST/Supabase upsert infers ON CONFLICT from a non-partial unique
-- constraint. The initial v2 indexes excluded NULL event keys, which made
-- ON CONFLICT (organization_id, event_key) impossible to infer even though
-- every application-generated event key is non-null.

drop index if exists cw.conversation_label_events_v2_event_key;
create unique index conversation_label_events_v2_event_key
    on cw.conversation_label_events_v2 (organization_id, event_key);

drop index if exists cw.conversation_attribute_history_v2_event_key;
create unique index conversation_attribute_history_v2_event_key
    on cw.conversation_attribute_history_v2 (organization_id, event_key);
