import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

for (const file of [".env", ".env.production", ".env.qa"]) {
    dotenv.config({ path: file, override: false, quiet: true });
}

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE;
if (!url || !serviceRole) throw new Error("Faltan SUPABASE_URL/VITE_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY/SUPABASE_SERVICE_ROLE.");

const db = createClient(url, serviceRole, { auth: { persistSession: false } });
const { data: authPage, error: authError } = await db.auth.admin.listUsers({ page: 1, perPage: 1 });
if (authError) throw authError;
const qaOwnerId = authPage.users[0]?.id;
if (!qaOwnerId) throw new Error("No existe un usuario de Auth para enlazar el proyecto sintético de QA.");
const suffix = Date.now();
const organizationId = randomUUID();
const otherOrganizationId = randomUUID();
const projectId = randomUUID();
const accountId = 8_700_000_000 + (suffix % 100_000_000);
const contactId = 8_800_000_000 + (suffix % 100_000_000);
const conversationId = 8_900_000_000 + (suffix % 100_000_000);
const messageId = 9_000_000_000 + (suffix % 100_000_000);
const paymentIntentId = randomUUID();
const otherAccountId = accountId + 1;
const otherContactId = contactId + 1;

const insert = async (schema, table, value) => {
    const query = schema === "public" ? db.from(table) : db.schema(schema).from(table);
    const { error } = await query.insert(value);
    if (error) throw new Error(`${schema}.${table}: ${error.message}`);
};

try {
    await insert("public", "organizations", {
        id: organizationId,
        name: `QA Contact Purge ${suffix}`,
        slug: `qa-contact-purge-${suffix}`,
    });
    await insert("public", "organization_chatwoot_accounts", {
        organization_id: organizationId,
        chatwoot_account_id: accountId,
    });
    await insert("public", "organizations", {
        id: otherOrganizationId,
        name: `QA Contact Purge Other ${suffix}`,
        slug: `qa-contact-purge-other-${suffix}`,
    });
    await insert("public", "organization_chatwoot_accounts", {
        organization_id: otherOrganizationId,
        chatwoot_account_id: otherAccountId,
    });
    await insert("cw", "contacts_current_v2", {
        organization_id: otherOrganizationId,
        chatwoot_contact_id: otherContactId,
        chatwoot_account_id: otherAccountId,
        name: "Contacto QA Otro Negocio",
    });
    await insert("bre", "projects", {
        id: projectId,
        organization_id: organizationId,
        name: `QA Contact Purge ${suffix}`,
        created_by: qaOwnerId,
    });
    await insert("cw", "contacts_current_v2", {
        organization_id: organizationId,
        chatwoot_contact_id: contactId,
        chatwoot_account_id: accountId,
        name: "Contacto QA Eliminable",
        email: `qa-contact-purge-${suffix}@example.invalid`,
    });
    await insert("cw", "conversations_current_v2", {
        organization_id: organizationId,
        chatwoot_conversation_id: conversationId,
        chatwoot_contact_id: contactId,
        chatwoot_account_id: accountId,
    });
    await insert("cw", "messages_v2", {
        organization_id: organizationId,
        chatwoot_message_id: messageId,
        chatwoot_conversation_id: conversationId,
        chatwoot_contact_id: contactId,
        chatwoot_account_id: accountId,
        content: "Mensaje sintético para QA",
    });
    await insert("public", "n8n_chat_histories", {
        organization_id: organizationId,
        bre_project_id: projectId,
        conversation_id: String(conversationId),
        session_id: String(conversationId),
        contact_id: String(contactId),
        message: { type: "human", content: "Memoria sintética" },
    });
    await insert("public", "scheduled_appointments", {
        organization_id: organizationId,
        bre_project_id: projectId,
        conversation_id: String(conversationId),
        contact_id: String(contactId),
        appointment_date: "2099-01-01",
        appointment_time: "10:00",
    });
    await insert("public", "lead_assignments", {
        organization_id: organizationId,
        bre_project_id: projectId,
        conversation_id: String(conversationId),
    });
    await insert("public", "lead_payment_intents", {
        id: paymentIntentId,
        organization_id: organizationId,
        bre_project_id: projectId,
        conversation_id: String(conversationId),
        contact_id: String(contactId),
        status: "paid",
        currency: "USD",
        amount_expected_cents: 100,
        amount_confirmed_cents: 100,
        concept: "Pago sintético que debe bloquear el borrado",
    });

    const { data: searchRows, error: searchError } = await db.rpc("admin_search_contact_purge_candidates", {
        p_organization_id: organizationId,
        p_query: String(conversationId),
        p_limit: 21,
        p_offset: 0,
    });
    if (searchError) throw searchError;
    assert.equal(searchRows.length, 1);
    assert.equal(Number(searchRows[0].chatwoot_contact_id), contactId);
    const { data: crossTenantRows, error: crossTenantError } = await db.rpc("admin_search_contact_purge_candidates", {
        p_organization_id: organizationId,
        p_query: String(otherContactId),
        p_limit: 21,
        p_offset: 0,
    });
    if (crossTenantError) throw crossTenantError;
    assert.equal(crossTenantRows.length, 0);
    const { data: recentRows, error: recentError } = await db.rpc("admin_search_contact_purge_candidates", {
        p_organization_id: organizationId,
        p_query: "",
        p_limit: 21,
        p_offset: 0,
    });
    if (recentError) throw recentError;
    assert.equal(Number(recentRows[0].chatwoot_contact_id), contactId);
    const { data: profile, error: profileError } = await db.rpc("get_contact_purge_profile", {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
    });
    if (profileError) throw profileError;
    assert.equal(Number(profile.leadProfile.contactId), contactId);
    assert.equal(Number(profile.latestConversation.conversationId), conversationId);

    const { data: blockedPreview, error: blockedPreviewError } = await db.rpc("preview_contact_purge", {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
    });
    if (blockedPreviewError) throw blockedPreviewError;
    assert.equal(blockedPreview.blockedByFinancialRecords, true);
    const { error: blockedPurgeError } = await db.rpc("purge_contact_data", {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
        p_requested_by: null,
    });
    assert.match(blockedPurgeError?.message ?? "", /pagos finalizados o documentos emitidos/i);
    const { error: removePaymentError } = await db.from("lead_payment_intents").delete().eq("id", paymentIntentId);
    if (removePaymentError) throw removePaymentError;

    const { data: preview, error: previewError } = await db.rpc("preview_contact_purge", {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
    });
    if (previewError) throw previewError;
    assert.equal(preview.conversations, 1);
    assert.equal(preview.messages, 1);
    assert.equal(preview.memoryRows, 1);
    assert.equal(preview.appointments, 1);
    assert.equal(preview.operationalRows, 1);
    assert.equal(preview.blockedByFinancialRecords, false);

    const { data: purge, error: purgeError } = await db.rpc("purge_contact_data", {
        p_organization_id: organizationId,
        p_chatwoot_contact_id: contactId,
        p_requested_by: null,
    });
    if (purgeError) throw purgeError;
    assert.equal(purge.alreadyPurged, false);

    const checks = await Promise.all([
        db.schema("cw").from("contacts_current_v2").select("chatwoot_contact_id", { count: "exact", head: true }).eq("organization_id", organizationId),
        db.schema("cw").from("conversations_current_v2").select("chatwoot_conversation_id", { count: "exact", head: true }).eq("organization_id", organizationId),
        db.schema("cw").from("messages_v2").select("chatwoot_message_id", { count: "exact", head: true }).eq("organization_id", organizationId),
        db.from("n8n_chat_histories").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
        db.from("scheduled_appointments").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
        db.from("lead_assignments").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
        db.schema("cw").from("contact_purge_tombstones").select("chatwoot_contact_id", { count: "exact", head: true }).eq("organization_id", organizationId),
    ]);
    for (const result of checks) if (result.error) throw result.error;
    assert.deepEqual(checks.slice(0, 6).map((result) => result.count), [0, 0, 0, 0, 0, 0]);
    assert.equal(checks[6].count, 1);

    // Un payload atrasado de un sync no puede resucitar la identidad.
    const { error: staleInsertError } = await db.schema("cw").from("contacts_current_v2").insert({
        organization_id: organizationId,
        chatwoot_contact_id: contactId,
        chatwoot_account_id: accountId,
        name: "Payload atrasado",
    });
    if (staleInsertError) throw staleInsertError;
    const { count: resurrected, error: resurrectedError } = await db.schema("cw")
        .from("contacts_current_v2")
        .select("chatwoot_contact_id", { count: "exact", head: true })
        .eq("organization_id", organizationId);
    if (resurrectedError) throw resurrectedError;
    assert.equal(resurrected, 0);

    console.log(JSON.stringify({ ok: true, assertions: 21 }));
} finally {
    const { error } = await db.from("organizations").delete().eq("id", organizationId);
    if (error) console.error(`QA cleanup failed for ${organizationId}: ${error.message}`);
    const { error: otherError } = await db.from("organizations").delete().eq("id", otherOrganizationId);
    if (otherError) console.error(`QA cleanup failed for ${otherOrganizationId}: ${otherError.message}`);
}

