import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../../supabase/migrations/20260820130000_chatwoot_tenant_safe_v2.sql");
const sync = read("../../supabase/functions/chatwoot-sync/index.ts");
const webhook = read("../../supabase/functions/chatwoot-label-webhook/index.ts");
const dataPlane = read("../../src/infrastructure/supabase/cwDataPlane.ts");
const archive = read("../../supabase/functions/archive-onboarding-live-data/index.ts");
const settingsRepository = read("../../src/infrastructure/settings/DashboardSettingsRepository.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

test("the v2 data plane keys reused Chatwoot ids by organization", () => {
    for (const entityKey of [
        "chatwoot_conversation_id",
        "chatwoot_contact_id",
        "chatwoot_message_id",
        "chatwoot_inbox_id",
    ]) {
        assert.match(migration, new RegExp(`primary key \\(organization_id, ${entityKey}\\)`, "i"));
    }
});

test("tenant RLS requires view-as for platform administrators", () => {
    assert.match(migration, /when public\.check_is_platform_admin\(\) then/i);
    assert.match(migration, /x-admin-view-organization/i);
    assert.doesNotMatch(migration, /else public\.check_is_platform_admin\(\)\s+or/i);
});

test("webhooks resolve an opaque integration route and validate account id", () => {
    assert.match(webhook, /resolve_chatwoot_webhook_integration/);
    assert.match(webhook, /webhookRouteToken/);
    assert.match(migration, /oca\.chatwoot_account_id = p_chatwoot_account_id/);
    assert.match(webhook, /Cuenta de Chatwoot no registrada/i);
});

test("full sync has no temporal window and only reconciles complete inventories", () => {
    assert.match(sync, /if \(mode !== "full"\) \{\s*conversationParams\.since/s);
    assert.match(sync, /inventoryComplete = mode === "full"/);
    assert.match(sync, /reconcile_conversation_inventory/);
    assert.match(sync, /Cross-organization synchronization is not allowed/);
});

test("source deletion cascades content and leaves only a PII-free tombstone", () => {
    assert.match(migration, /conversation_source_tombstones/);
    assert.match(migration, /delete from cw\.conversations_current_v2/i);
    assert.match(migration, /delete from cw\.raw_ingest_v2/i);
    assert.match(migration, /delete from cw\.reporting_events_v2/i);
    assert.match(migration, /on delete cascade/i);
});

test("dashboard reads v2 tables and archive separates schedule evidence from watermarks", () => {
    assert.match(dataPlane, /conversations_current_v2/);
    assert.match(dataPlane, /conversation_label_events_v2/);
    assert.match(archive, /lastSuccessfulRunMap/);
    assert.match(archive, /if \(rowsRead > 0\)/);
});

test("scheduled reports persist canonical organization identity", () => {
    assert.match(migration, /alter table cw\.automated_reports[\s\S]*organization_id uuid/i);
    assert.match(migration, /update cw\.automated_reports set is_active = false where organization_id is null/i);
});

test("funnel settings and their browser fallback are organization scoped", () => {
    assert.match(migration, /dashboard_tag_settings_organization_key/i);
    assert.match(migration, /can_access_organization_data\(organization_id\)/i);
    assert.match(settingsRepository, /\.eq\("organization_id", organizationId\)/);
    assert.match(settingsRepository, /localStorageKey = \(organizationId: string\) => `\$\{TAG_SETTINGS_STORAGE_KEY\}:\$\{organizationId\}`/);
    assert.doesNotMatch(settingsRepository, /onConflict: "account_id"/);
});

test("organization purge cannot delete v2 rows through a shared numeric account id", () => {
    assert.match(migration, /account_owner_count > 1/i);
    assert.match(migration, /delete from public\.organization_chatwoot_accounts mapping/i);
    assert.match(migration, /purge_organization_data_legacy_20260820/i);
    assert.match(migration, /revoke all on function public\.purge_organization_data_legacy_20260820\(uuid\)[\s\S]*service_role/i);
});
