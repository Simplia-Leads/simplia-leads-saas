create table if not exists cw.archived_legacy_chatwoot_conversations as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       c.*
from cw.conversations_current c
where false;

create table if not exists cw.archived_legacy_chatwoot_messages as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       m.*
from cw.messages m
where false;

create table if not exists cw.archived_legacy_chatwoot_label_events as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       e.*
from cw.conversation_label_events e
where false;

create table if not exists cw.archived_legacy_chatwoot_label_history as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       h.*
from cw.conversation_label_history h
where false;

create table if not exists cw.archived_legacy_chatwoot_attribute_history as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       h.*
from cw.conversation_attribute_history h
where false;

create table if not exists cw.archived_legacy_chatwoot_stage_history as
select now()::timestamptz as archived_at,
       'legacy_chatwoot_account_mismatch'::text as archive_reason,
       h.*
from cw.business_stage_history h
where false;

alter table cw.archived_legacy_chatwoot_conversations enable row level security;
alter table cw.archived_legacy_chatwoot_messages enable row level security;
alter table cw.archived_legacy_chatwoot_label_events enable row level security;
alter table cw.archived_legacy_chatwoot_label_history enable row level security;
alter table cw.archived_legacy_chatwoot_attribute_history enable row level security;
alter table cw.archived_legacy_chatwoot_stage_history enable row level security;

revoke all on table
    cw.archived_legacy_chatwoot_conversations,
    cw.archived_legacy_chatwoot_messages,
    cw.archived_legacy_chatwoot_label_events,
    cw.archived_legacy_chatwoot_label_history,
    cw.archived_legacy_chatwoot_attribute_history,
    cw.archived_legacy_chatwoot_stage_history
from anon, authenticated;

grant all on table
    cw.archived_legacy_chatwoot_conversations,
    cw.archived_legacy_chatwoot_messages,
    cw.archived_legacy_chatwoot_label_events,
    cw.archived_legacy_chatwoot_label_history,
    cw.archived_legacy_chatwoot_attribute_history,
    cw.archived_legacy_chatwoot_stage_history
to service_role;

comment on table cw.archived_legacy_chatwoot_conversations is 'Archive table for conversations from a legacy Chatwoot account before SaaS account isolation.';
comment on table cw.archived_legacy_chatwoot_messages is 'Archive table for messages from a legacy Chatwoot account before SaaS account isolation.';
comment on table cw.archived_legacy_chatwoot_label_events is 'Archive table for label events from a legacy Chatwoot account before SaaS account isolation.';
comment on table cw.archived_legacy_chatwoot_label_history is 'Archive table for label history from a legacy Chatwoot account before SaaS account isolation.';
comment on table cw.archived_legacy_chatwoot_attribute_history is 'Archive table for attribute history from a legacy Chatwoot account before SaaS account isolation.';
comment on table cw.archived_legacy_chatwoot_stage_history is 'Archive table for stage history from a legacy Chatwoot account before SaaS account isolation.';
