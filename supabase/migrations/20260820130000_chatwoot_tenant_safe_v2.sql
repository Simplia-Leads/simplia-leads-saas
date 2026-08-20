-- SL-DATA-001: tenant-safe Chatwoot data plane.
--
-- Chatwoot entity ids are local to each Chatwoot installation. The legacy
-- cw tables used those ids as global primary keys, so two organizations with
-- conversation/contact/message id=1 overwrote one another. This migration
-- creates a parallel v2 model keyed by organization_id + source id. Legacy
-- tables are intentionally preserved for forensic evidence and rollback.

alter table public.organization_chatwoot_accounts
    add column if not exists integration_id uuid not null default gen_random_uuid(),
    add column if not exists webhook_route_token uuid not null default gen_random_uuid(),
    add column if not exists webhook_routed_at timestamptz;

create unique index if not exists organization_chatwoot_accounts_integration_id_key
    on public.organization_chatwoot_accounts (integration_id);
create unique index if not exists organization_chatwoot_accounts_webhook_route_token_key
    on public.organization_chatwoot_accounts (webhook_route_token);

alter table public.organization_chatwoot_accounts
    drop constraint if exists organization_chatwoot_accounts_chatwoot_account_id_key;

create unique index if not exists organization_chatwoot_accounts_instance_account_key
    on public.organization_chatwoot_accounts (
        lower(rtrim(coalesce(nullif(chatwoot_base_url, ''), 'https://app.chatwoot.com'), '/')),
        chatwoot_account_id
    );

create or replace function public.can_access_organization_data(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select p_organization_id is not null
       and case when public.check_is_platform_admin() then
           coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-admin-view-organization', '')
               ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
           and p_organization_id::text =
               (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-admin-view-organization')
       else public.is_organization_member(p_organization_id)
       end;
$$;

revoke all on function public.can_access_organization_data(uuid) from public, anon;
grant execute on function public.can_access_organization_data(uuid) to authenticated, service_role;

create or replace function public.resolve_chatwoot_webhook_integration(
    p_webhook_route_token uuid,
    p_chatwoot_account_id bigint
)
returns table (
    organization_id uuid,
    integration_id uuid,
    chatwoot_account_id bigint,
    chatwoot_base_url text
)
language sql
stable
security definer
set search_path = public
as $$
    select oca.organization_id,
           oca.integration_id,
           oca.chatwoot_account_id,
           oca.chatwoot_base_url
    from public.organization_chatwoot_accounts oca
    where oca.webhook_route_token = p_webhook_route_token
      and oca.chatwoot_account_id = p_chatwoot_account_id
    limit 1;
$$;

revoke all on function public.resolve_chatwoot_webhook_integration(uuid, bigint) from public, anon, authenticated;
grant execute on function public.resolve_chatwoot_webhook_integration(uuid, bigint) to service_role;

-- Funnel/tag settings were also keyed by the installation-local numeric
-- account id. Preserve only unambiguous legacy ownership and make every new
-- read/write organization-scoped. Ambiguous legacy settings remain forensic
-- and are never returned to an authenticated tenant.
alter table cw.dashboard_tag_settings
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table cw.dashboard_tag_settings
    drop constraint if exists dashboard_tag_settings_account_id_key;

with unique_account_owners as (
    select chatwoot_account_id, min(organization_id::text)::uuid as organization_id
    from public.organization_chatwoot_accounts
    group by chatwoot_account_id
    having count(*) = 1
)
update cw.dashboard_tag_settings settings
set organization_id = owner.organization_id
from unique_account_owners owner
where settings.organization_id is null
  and settings.account_id = owner.chatwoot_account_id;

create unique index if not exists dashboard_tag_settings_organization_key
    on cw.dashboard_tag_settings (organization_id);
drop policy if exists tenant_isolation on cw.dashboard_tag_settings;
create policy tenant_isolation on cw.dashboard_tag_settings
    for all to authenticated
    using (public.can_access_organization_data(organization_id))
    with check (public.can_access_organization_data(organization_id));
grant select, insert, update, delete on cw.dashboard_tag_settings to authenticated;

-- These legacy discovery procedures scan globally keyed cw tables and cannot
-- be made tenant-safe by an account-id argument. V2 writers maintain the
-- organization-scoped catalogs directly, so prevent accidental future calls.
revoke execute on function cw.refresh_dashboard_discovery(bigint) from service_role;
revoke execute on function cw.prune_dashboard_settings_labels(bigint) from service_role;
revoke execute on function cw.prune_deleted_label_references(bigint) from service_role;

-- Scheduled reports previously inherited tenant identity only through the
-- globally-assumed Chatwoot account id. Persist the canonical organization on
-- both configuration and run evidence; ambiguous legacy rows stay disabled.
alter table cw.automated_reports
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table cw.automated_report_runs
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

with unique_account_owners as (
    select chatwoot_account_id, min(organization_id::text)::uuid as organization_id
    from public.organization_chatwoot_accounts
    group by chatwoot_account_id
    having count(*) = 1
)
update cw.automated_reports report
set organization_id = owner.organization_id
from unique_account_owners owner
where report.organization_id is null
  and report.chatwoot_account_id = owner.chatwoot_account_id;

update cw.automated_report_runs run
set organization_id = report.organization_id
from cw.automated_reports report
where run.organization_id is null
  and run.automated_report_id = report.id;

update cw.automated_reports set is_active = false where organization_id is null;
create index if not exists automated_reports_organization_idx
    on cw.automated_reports (organization_id, is_active);
create index if not exists automated_report_runs_organization_idx
    on cw.automated_report_runs (organization_id, started_at desc);

drop policy if exists tenant_isolation on cw.automated_reports;
create policy tenant_isolation on cw.automated_reports
    for all to authenticated
    using (public.can_access_organization_data(organization_id))
    with check (public.can_access_organization_data(organization_id));
drop policy if exists tenant_isolation on cw.automated_report_runs;
create policy tenant_isolation on cw.automated_report_runs
    for all to authenticated
    using (public.can_access_organization_data(organization_id))
    with check (public.can_access_organization_data(organization_id));

-- A forensic copy is immutable application evidence, not a restore backup.
create table if not exists cw.forensic_conversations_legacy_20260820
as table cw.conversations_current with data;
create table if not exists cw.forensic_contacts_legacy_20260820
as table cw.contacts_current with data;
create table if not exists cw.forensic_messages_legacy_20260820
as table cw.messages with data;
create table if not exists cw.forensic_label_events_legacy_20260820
as table cw.conversation_label_events with data;

revoke all on cw.forensic_conversations_legacy_20260820,
    cw.forensic_contacts_legacy_20260820,
    cw.forensic_messages_legacy_20260820,
    cw.forensic_label_events_legacy_20260820
from public, anon, authenticated;
grant all on cw.forensic_conversations_legacy_20260820,
    cw.forensic_contacts_legacy_20260820,
    cw.forensic_messages_legacy_20260820,
    cw.forensic_label_events_legacy_20260820
to service_role;

-- Clone the current column shapes without copying unsafe keys or indexes.
create table if not exists cw.inboxes_v2
    (like cw.inboxes including defaults including generated including identity including storage including comments);
alter table cw.inboxes_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.inboxes_v2 add primary key (organization_id, chatwoot_inbox_id);

create table if not exists cw.teams_v2
    (like cw.teams including defaults including generated including identity including storage including comments);
alter table cw.teams_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.teams_v2 add primary key (organization_id, chatwoot_team_id);

create table if not exists cw.attribute_definitions_v2
    (like cw.attribute_definitions including defaults including generated including identity including storage including comments);
alter table cw.attribute_definitions_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.attribute_definitions_v2 add primary key (organization_id, chatwoot_attribute_id);

create table if not exists cw.contacts_current_v2
    (like cw.contacts_current including defaults including generated including identity including storage including comments);
alter table cw.contacts_current_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.contacts_current_v2 add primary key (organization_id, chatwoot_contact_id);

create table if not exists cw.contact_inboxes_v2
    (like cw.contact_inboxes including defaults including generated including identity including storage including comments);
alter table cw.contact_inboxes_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.contact_inboxes_v2 add primary key (organization_id, id);
alter table cw.contact_inboxes_v2 add constraint contact_inboxes_v2_contact_fk
    foreign key (organization_id, chatwoot_contact_id)
    references cw.contacts_current_v2 (organization_id, chatwoot_contact_id)
    on delete cascade;

create table if not exists cw.conversations_current_v2
    (like cw.conversations_current including defaults including generated including identity including storage including comments);
alter table cw.conversations_current_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.conversations_current_v2 add primary key (organization_id, chatwoot_conversation_id);
alter table cw.conversations_current_v2 add constraint conversations_current_v2_contact_fk
    foreign key (organization_id, chatwoot_contact_id)
    references cw.contacts_current_v2 (organization_id, chatwoot_contact_id)
    on delete no action;

create table if not exists cw.messages_v2
    (like cw.messages including defaults including generated including identity including storage including comments);
alter table cw.messages_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.messages_v2 add primary key (organization_id, chatwoot_message_id);
alter table cw.messages_v2 add constraint messages_v2_conversation_fk
    foreign key (organization_id, chatwoot_conversation_id)
    references cw.conversations_current_v2 (organization_id, chatwoot_conversation_id)
    on delete cascade;

create table if not exists cw.conversation_label_events_v2
    (like cw.conversation_label_events including defaults including generated including identity including storage including comments);
alter table cw.conversation_label_events_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.conversation_label_events_v2 add primary key (organization_id, id);
alter table cw.conversation_label_events_v2 add constraint conversation_label_events_v2_conversation_fk
    foreign key (organization_id, chatwoot_conversation_id)
    references cw.conversations_current_v2 (organization_id, chatwoot_conversation_id)
    on delete cascade;
create unique index if not exists conversation_label_events_v2_event_key
    on cw.conversation_label_events_v2 (organization_id, event_key);

create table if not exists cw.conversation_attribute_history_v2
    (like cw.conversation_attribute_history including defaults including generated including identity including storage including comments);
alter table cw.conversation_attribute_history_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.conversation_attribute_history_v2 add primary key (organization_id, id);
alter table cw.conversation_attribute_history_v2 add constraint conversation_attribute_history_v2_conversation_fk
    foreign key (organization_id, chatwoot_conversation_id)
    references cw.conversations_current_v2 (organization_id, chatwoot_conversation_id)
    on delete cascade;
create unique index if not exists conversation_attribute_history_v2_event_key
    on cw.conversation_attribute_history_v2 (organization_id, event_key);

create table if not exists cw.label_catalog_v2
    (like cw.label_catalog including defaults including generated including identity including storage including comments);
alter table cw.label_catalog_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.label_catalog_v2 add primary key (organization_id, id);
create unique index if not exists label_catalog_v2_title_key
    on cw.label_catalog_v2 (organization_id, normalized_title);

create table if not exists cw.reporting_events_v2
    (like cw.reporting_events including defaults including generated including identity including storage including comments);
alter table cw.reporting_events_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.reporting_events_v2 add primary key (organization_id, chatwoot_reporting_event_id);

create table if not exists cw.raw_ingest_v2
    (like cw.raw_ingest including defaults including generated including identity including storage including comments);
alter table cw.raw_ingest_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.raw_ingest_v2 add primary key (organization_id, id);

create table if not exists cw.sync_runs_v2
    (like cw.sync_runs including defaults including generated including identity including storage including comments);
alter table cw.sync_runs_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.sync_runs_v2 add column if not exists chatwoot_account_id bigint not null;
alter table cw.sync_runs_v2 add primary key (organization_id, id);
create index if not exists sync_runs_v2_account_started_idx
    on cw.sync_runs_v2 (organization_id, chatwoot_account_id, started_at desc);

create table if not exists cw.sync_cursor_v2
    (like cw.sync_cursor including defaults including generated including identity including storage including comments);
alter table cw.sync_cursor_v2 add column if not exists organization_id uuid not null references public.organizations(id) on delete cascade;
alter table cw.sync_cursor_v2 add primary key (organization_id, cursor_name);

create index if not exists conversations_current_v2_created_idx
    on cw.conversations_current_v2 (organization_id, created_at_chatwoot desc);
create index if not exists conversations_current_v2_activity_idx
    on cw.conversations_current_v2 (organization_id, last_activity_at_chatwoot desc);
create index if not exists conversations_current_v2_labels_idx
    on cw.conversations_current_v2 using gin (labels);
create unique index if not exists conversations_current_v2_import_identity_key
    on cw.conversations_current_v2 (organization_id, source_system, external_lead_id)
    where source_system is not null and external_lead_id is not null;
create index if not exists messages_v2_conversation_idx
    on cw.messages_v2 (organization_id, chatwoot_conversation_id, created_at_chatwoot);
create index if not exists label_events_v2_occurred_idx
    on cw.conversation_label_events_v2 (organization_id, occurred_at desc);

create table if not exists cw.chatwoot_data_plane_config (
    singleton boolean primary key default true check (singleton),
    read_model text not null default 'v2' check (read_model in ('legacy', 'v2')),
    dual_write_enabled boolean not null default true,
    cutover_started_at timestamptz,
    rollback_until timestamptz,
    updated_at timestamptz not null default now()
);
insert into cw.chatwoot_data_plane_config (singleton, read_model, dual_write_enabled)
values (true, 'v2', true)
on conflict (singleton) do nothing;

create table if not exists cw.conversation_source_tombstones (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_account_id bigint not null,
    chatwoot_conversation_id bigint not null,
    source_deleted_at timestamptz not null,
    detected_at timestamptz not null default now(),
    deletion_reason text not null default 'missing_from_complete_inventory',
    detection_run_id bigint,
    primary key (organization_id, chatwoot_conversation_id)
);

create table if not exists cw.conversation_inventory_state (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    chatwoot_conversation_id bigint not null,
    chatwoot_account_id bigint not null,
    consecutive_missing_scans integer not null default 0 check (consecutive_missing_scans >= 0),
    last_seen_at timestamptz,
    last_missing_at timestamptz,
    last_run_id bigint,
    updated_at timestamptz not null default now(),
    primary key (organization_id, chatwoot_conversation_id)
);

create table if not exists cw.qa_conversation_fixtures (
    organization_id uuid not null references public.organizations(id) on delete cascade,
    fixture_key text not null,
    original_chatwoot_conversation_id bigint,
    fixture_payload jsonb not null,
    isolated_at timestamptz not null default now(),
    isolation_reason text not null,
    primary key (organization_id, fixture_key)
);

create or replace function cw.isolate_legacy_qa_conversation_fixtures(
    p_organization_id uuid,
    p_conversation_ids bigint[]
)
returns integer
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $$
declare
    isolated integer := 0;
begin
    if p_organization_id is null or cardinality(coalesce(p_conversation_ids, '{}'::bigint[])) = 0 then
        return 0;
    end if;

    insert into cw.qa_conversation_fixtures (
        organization_id, fixture_key, original_chatwoot_conversation_id,
        fixture_payload, isolation_reason
    )
    select p_organization_id,
           'legacy-conversation-' || legacy.chatwoot_conversation_id::text,
           legacy.chatwoot_conversation_id,
           to_jsonb(legacy),
           'synthetic_qa_fixture_removed_from_production_read_model'
    from cw.forensic_conversations_legacy_20260820 legacy
    where legacy.chatwoot_conversation_id = any(p_conversation_ids)
    on conflict (organization_id, fixture_key) do update
    set fixture_payload = excluded.fixture_payload,
        isolation_reason = excluded.isolation_reason,
        isolated_at = now();

    get diagnostics isolated = row_count;
    return isolated;
end;
$$;

revoke all on function cw.isolate_legacy_qa_conversation_fixtures(uuid, bigint[]) from public, anon, authenticated;
grant execute on function cw.isolate_legacy_qa_conversation_fixtures(uuid, bigint[]) to service_role;

create table if not exists cw.archive_runs (
    id bigint generated by default as identity primary key,
    organization_id uuid references public.organizations(id) on delete cascade,
    source_table text not null,
    started_at timestamptz not null default now(),
    finished_at timestamptz,
    status text not null default 'running' check (status in ('running', 'success', 'partial', 'error')),
    watermark_before timestamptz,
    watermark_after timestamptz,
    rows_read bigint not null default 0,
    rows_written bigint not null default 0,
    pages_processed integer not null default 0,
    checksum text,
    error_message text,
    metadata jsonb not null default '{}'::jsonb
);
create index if not exists archive_runs_org_table_started_idx
    on cw.archive_runs (organization_id, source_table, started_at desc);

alter table cw.import_batches
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
alter table cw.import_batch_errors
    add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
create index if not exists import_batches_organization_idx on cw.import_batches (organization_id, started_at desc);
create index if not exists import_batch_errors_organization_idx on cw.import_batch_errors (organization_id, import_batch_id);

-- Change cursors make the application archive update-safe. created_at alone
-- cannot detect edits to an already archived appointment/history row.
create or replace function public.touch_archive_changed_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
    new.archive_changed_at := now();
    return new;
end;
$$;

do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'n8n_error_logs', 'n8n_chat_histories', 'n8n_followups_sent', 'scheduled_appointments'
    ]
    loop
        execute format(
            'alter table public.%I add column if not exists archive_changed_at timestamptz not null default now()',
            table_name
        );
        execute format(
            'alter table cw.%I add column if not exists archive_changed_at timestamptz not null default now()',
            table_name
        );
        execute format('drop trigger if exists touch_archive_changed_at on public.%I', table_name);
        execute format(
            'create trigger touch_archive_changed_at before update on public.%I for each row execute function public.touch_archive_changed_at()',
            table_name
        );
        execute format(
            'create unique index if not exists %I on cw.%I (organization_id, id)',
            table_name || '_archive_org_id_key',
            table_name
        );
    end loop;
end $$;

-- Tenant-scoped RLS for all v2 read models.
do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'inboxes_v2', 'teams_v2', 'attribute_definitions_v2',
        'contacts_current_v2', 'contact_inboxes_v2', 'conversations_current_v2',
        'messages_v2', 'conversation_label_events_v2',
        'conversation_attribute_history_v2', 'label_catalog_v2',
        'reporting_events_v2', 'sync_runs_v2',
        'conversation_source_tombstones', 'archive_runs'
    ]
    loop
        execute format('alter table cw.%I enable row level security', table_name);
        execute format('drop policy if exists tenant_isolation on cw.%I', table_name);
        execute format(
            'create policy tenant_isolation on cw.%I for all to authenticated using (public.can_access_organization_data(organization_id)) with check (public.can_access_organization_data(organization_id))',
            table_name
        );
        execute format('grant select on cw.%I to authenticated', table_name);
        execute format('grant all on cw.%I to service_role', table_name);
    end loop;
end $$;

alter table cw.conversation_inventory_state enable row level security;
alter table cw.qa_conversation_fixtures enable row level security;
alter table cw.raw_ingest_v2 enable row level security;
alter table cw.sync_cursor_v2 enable row level security;
alter table cw.chatwoot_data_plane_config enable row level security;
revoke all on cw.conversation_inventory_state, cw.qa_conversation_fixtures,
    cw.raw_ingest_v2, cw.sync_cursor_v2
from public, anon, authenticated;
grant all on cw.conversation_inventory_state, cw.qa_conversation_fixtures,
    cw.raw_ingest_v2, cw.sync_cursor_v2
to service_role;
grant select on cw.chatwoot_data_plane_config to authenticated;
grant all on cw.chatwoot_data_plane_config to service_role;
create policy authenticated_read_data_plane_config on cw.chatwoot_data_plane_config
    for select to authenticated using (true);

grant usage, select on all sequences in schema cw to service_role;

create or replace function cw.reconcile_conversation_inventory(
    p_organization_id uuid,
    p_chatwoot_account_id bigint,
    p_seen_conversation_ids bigint[],
    p_scan_complete boolean,
    p_run_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $$
declare
    now_value timestamptz := now();
    missing_candidates integer := 0;
    tombstoned integer := 0;
begin
    if not p_scan_complete then
        return jsonb_build_object('scan_complete', false, 'missing_candidates', 0, 'tombstoned', 0);
    end if;

    insert into cw.conversation_inventory_state (
        organization_id, chatwoot_conversation_id, chatwoot_account_id,
        consecutive_missing_scans, last_seen_at, last_run_id, updated_at
    )
    select p_organization_id, seen_id, p_chatwoot_account_id, 0, now_value, p_run_id, now_value
    from unnest(coalesce(p_seen_conversation_ids, '{}'::bigint[])) as seen_id
    on conflict (organization_id, chatwoot_conversation_id) do update
    set consecutive_missing_scans = 0,
        last_seen_at = excluded.last_seen_at,
        last_run_id = excluded.last_run_id,
        updated_at = excluded.updated_at;

    insert into cw.conversation_inventory_state (
        organization_id, chatwoot_conversation_id, chatwoot_account_id,
        consecutive_missing_scans, last_missing_at, last_run_id, updated_at
    )
    select c.organization_id, c.chatwoot_conversation_id, p_chatwoot_account_id,
           1, now_value, p_run_id, now_value
    from cw.conversations_current_v2 c
    where c.organization_id = p_organization_id
      and not (c.chatwoot_conversation_id = any(coalesce(p_seen_conversation_ids, '{}'::bigint[])))
    on conflict (organization_id, chatwoot_conversation_id) do update
    set consecutive_missing_scans = cw.conversation_inventory_state.consecutive_missing_scans + 1,
        last_missing_at = excluded.last_missing_at,
        last_run_id = excluded.last_run_id,
        updated_at = excluded.updated_at;

    get diagnostics missing_candidates = row_count;

    insert into cw.conversation_source_tombstones (
        organization_id, chatwoot_account_id, chatwoot_conversation_id,
        source_deleted_at, detected_at, detection_run_id
    )
    select s.organization_id, s.chatwoot_account_id, s.chatwoot_conversation_id,
           now_value, now_value, p_run_id
    from cw.conversation_inventory_state s
    where s.organization_id = p_organization_id
      and s.consecutive_missing_scans >= 2
      and exists (
          select 1 from cw.conversations_current_v2 current_row
          where current_row.organization_id = s.organization_id
            and current_row.chatwoot_conversation_id = s.chatwoot_conversation_id
      )
    on conflict (organization_id, chatwoot_conversation_id) do update
    set source_deleted_at = excluded.source_deleted_at,
        detected_at = excluded.detected_at,
        detection_run_id = excluded.detection_run_id;

    get diagnostics tombstoned = row_count;

    delete from cw.conversations_current_v2 c
    using cw.conversation_inventory_state s
    where c.organization_id = s.organization_id
      and c.chatwoot_conversation_id = s.chatwoot_conversation_id
      and s.organization_id = p_organization_id
      and s.consecutive_missing_scans >= 2;

    delete from cw.reporting_events_v2 event
    using cw.conversation_source_tombstones tombstone
    where event.organization_id = tombstone.organization_id
      and event.chatwoot_conversation_id = tombstone.chatwoot_conversation_id
      and tombstone.organization_id = p_organization_id
      and tombstone.detection_run_id is not distinct from p_run_id;

    delete from cw.raw_ingest_v2 ingest
    using cw.conversation_source_tombstones tombstone
    where ingest.organization_id = tombstone.organization_id
      and ingest.chatwoot_entity_id = tombstone.chatwoot_conversation_id
      and tombstone.organization_id = p_organization_id
      and tombstone.detection_run_id is not distinct from p_run_id;

    delete from cw.conversation_inventory_state state
    using cw.conversation_source_tombstones tombstone
    where state.organization_id = tombstone.organization_id
      and state.chatwoot_conversation_id = tombstone.chatwoot_conversation_id
      and tombstone.organization_id = p_organization_id
      and tombstone.detection_run_id is not distinct from p_run_id;

    delete from cw.contacts_current_v2 contact
    where contact.organization_id = p_organization_id
      and not exists (
          select 1 from cw.conversations_current_v2 conversation
          where conversation.organization_id = contact.organization_id
            and conversation.chatwoot_contact_id = contact.chatwoot_contact_id
      );

    return jsonb_build_object(
        'scan_complete', true,
        'seen', cardinality(coalesce(p_seen_conversation_ids, '{}'::bigint[])),
        'missing_candidates', missing_candidates,
        'tombstoned', tombstoned
    );
end;
$$;

revoke all on function cw.reconcile_conversation_inventory(uuid, bigint, bigint[], boolean, bigint) from public, anon, authenticated;
grant execute on function cw.reconcile_conversation_inventory(uuid, bigint, bigint[], boolean, bigint) to service_role;

create or replace function cw.mark_conversation_source_deleted(
    p_organization_id uuid,
    p_chatwoot_account_id bigint,
    p_chatwoot_conversation_id bigint,
    p_reason text default 'confirmed_404'
)
returns boolean
language plpgsql
security definer
set search_path = cw, public, pg_catalog
as $$
declare
    removed integer := 0;
begin
    insert into cw.conversation_source_tombstones (
        organization_id, chatwoot_account_id, chatwoot_conversation_id,
        source_deleted_at, detected_at, deletion_reason
    ) values (
        p_organization_id, p_chatwoot_account_id, p_chatwoot_conversation_id,
        now(), now(), coalesce(nullif(p_reason, ''), 'confirmed_404')
    )
    on conflict (organization_id, chatwoot_conversation_id) do update
    set source_deleted_at = excluded.source_deleted_at,
        detected_at = excluded.detected_at,
        deletion_reason = excluded.deletion_reason;

    delete from cw.conversations_current_v2
    where organization_id = p_organization_id
      and chatwoot_conversation_id = p_chatwoot_conversation_id;
    get diagnostics removed = row_count;

    delete from cw.reporting_events_v2
    where organization_id = p_organization_id
      and chatwoot_conversation_id = p_chatwoot_conversation_id;
    delete from cw.raw_ingest_v2
    where organization_id = p_organization_id
      and chatwoot_entity_id = p_chatwoot_conversation_id;
    delete from cw.conversation_inventory_state
    where organization_id = p_organization_id
      and chatwoot_conversation_id = p_chatwoot_conversation_id;

    delete from cw.contacts_current_v2 contact
    where contact.organization_id = p_organization_id
      and not exists (
          select 1 from cw.conversations_current_v2 conversation
          where conversation.organization_id = contact.organization_id
            and conversation.chatwoot_contact_id = contact.chatwoot_contact_id
      );

    return removed > 0;
end;
$$;

revoke all on function cw.mark_conversation_source_deleted(uuid, bigint, bigint, text) from public, anon, authenticated;
grant execute on function cw.mark_conversation_source_deleted(uuid, bigint, bigint, text) to service_role;

create or replace function cw.get_dashboard_freshness_evidence(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = cw, public, pg_catalog
as $$
declare
    latest_sync cw.sync_runs_v2%rowtype;
    last_webhook timestamptz;
    freshest timestamptz;
begin
    if not public.can_access_organization_data(p_organization_id) then
        raise exception 'organization access denied' using errcode = '42501';
    end if;

    select * into latest_sync
    from cw.sync_runs_v2
    where organization_id = p_organization_id
    order by coalesce(finished_at, started_at) desc
    limit 1;

    select max(fetched_at) into last_webhook
    from cw.raw_ingest_v2
    where organization_id = p_organization_id
      and source_type = 'webhook';

    freshest := greatest(coalesce(latest_sync.finished_at, latest_sync.started_at), last_webhook);
    return jsonb_build_object(
        'organizationId', p_organization_id,
        'syncStatus', coalesce(latest_sync.status, 'unknown'),
        'lastSyncAt', coalesce(latest_sync.finished_at, latest_sync.started_at),
        'webhookStatus', case
            when last_webhook is null then 'unknown'
            when last_webhook >= now() - interval '24 hours' then 'healthy'
            else 'stale'
        end,
        'lastWebhookAt', last_webhook,
        'freshnessSeconds', case when freshest is null then null else greatest(0, extract(epoch from now() - freshest)::bigint) end
    );
end;
$$;

revoke all on function cw.get_dashboard_freshness_evidence(uuid) from public, anon;
grant execute on function cw.get_dashboard_freshness_evidence(uuid) to authenticated, service_role;

-- Five-minute complete inventory reconciliation. The existing daily job remains
-- responsible for the heavier message refresh.
do $$
declare
    existing_job record;
begin
    for existing_job in select jobid from cron.job where jobname = 'reconcile-chatwoot-inventory'
    loop
        perform cron.unschedule(existing_job.jobid);
    end loop;
end $$;

select cron.schedule(
    'reconcile-chatwoot-inventory',
    '*/5 * * * *',
    $$
    select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_project_url') || '/functions/v1/chatwoot-sync',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'chatwoot_sync_jwt')
        ),
        body := '{"mode":"full","sync_messages":"none","purpose":"inventory_reconciliation"}'::jsonb,
        timeout_milliseconds := 120000
    );
    $$
);

do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'cw' and tablename = 'conversations_current_v2'
    ) then
        alter publication supabase_realtime add table cw.conversations_current_v2;
    end if;
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'cw' and tablename = 'conversation_label_events_v2'
    ) then
        alter publication supabase_realtime add table cw.conversation_label_events_v2;
    end if;
end $$;

-- The existing purge function predates tenant-safe source ids and dynamically
-- deletes every cw table by chatwoot_account_id before deleting by
-- organization_id. With two installations that both use account id=1, that
-- first pass would erase the other tenant's v2 rows. Preserve the legacy
-- implementation behind a wrapper: for a shared numeric id, remove only this
-- integration mapping first so the legacy account-id pass is skipped; its
-- organization-id pass still deletes every v2 row and tombstone safely.
alter function public.purge_organization_data(uuid)
    rename to purge_organization_data_legacy_20260820;

create function public.purge_organization_data(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, cw, bre
as $$
declare
    account_id bigint;
    account_owner_count integer := 0;
begin
    select mapping.chatwoot_account_id
    into account_id
    from public.organization_chatwoot_accounts mapping
    where mapping.organization_id = p_organization_id;

    if account_id is not null then
        select count(*)
        into account_owner_count
        from public.organization_chatwoot_accounts mapping
        where mapping.chatwoot_account_id = account_id;

        if account_owner_count > 1 then
            delete from public.organization_chatwoot_accounts mapping
            where mapping.organization_id = p_organization_id;
        end if;
    end if;

    return public.purge_organization_data_legacy_20260820(p_organization_id);
end;
$$;

revoke all on function public.purge_organization_data(uuid) from public, anon, authenticated;
grant execute on function public.purge_organization_data(uuid) to service_role;
revoke all on function public.purge_organization_data_legacy_20260820(uuid)
    from public, anon, authenticated, service_role;

comment on table cw.conversations_current_v2 is
    'Tenant-safe Chatwoot current state. Source ids are unique only inside organization_id.';
comment on table cw.conversation_source_tombstones is
    'PII-free audit of conversations confirmed absent from two complete Chatwoot inventories.';
