/**
 * Runtime table routing for the tenant-safe Chatwoot read model.
 *
 * The casts preserve the generated legacy row types until the next Supabase
 * type generation pass; runtime values always point at the v2 tables. Keeping
 * this in one module makes the 72-hour rollback a one-line controlled change.
 */
export const CW_DATA_PLANE = {
    conversations: 'conversations_current_v2' as 'conversations_current',
    contacts: 'contacts_current_v2' as 'contacts_current',
    contactInboxes: 'contact_inboxes_v2' as 'contact_inboxes',
    messages: 'messages_v2' as 'messages',
    inboxes: 'inboxes_v2' as 'inboxes',
    teams: 'teams_v2' as 'teams',
    attributeDefinitions: 'attribute_definitions_v2' as 'attribute_definitions',
    labelEvents: 'conversation_label_events_v2' as 'conversation_label_events',
    attributeHistory: 'conversation_attribute_history_v2' as 'conversation_attribute_history',
    labels: 'label_catalog_v2' as 'label_catalog',
    reportingEvents: 'reporting_events_v2' as 'reporting_events',
    syncRuns: 'sync_runs_v2' as 'sync_runs',
    syncCursor: 'sync_cursor_v2' as 'sync_cursor',
    rawIngest: 'raw_ingest_v2' as 'raw_ingest',
} as const;
