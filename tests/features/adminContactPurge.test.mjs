import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

const migration = read("supabase/migrations/20261022160000_admin_contact_purge.sql");
const edge = read("supabase/functions/organization-integrations-api/index.ts");
const panel = read("src/features/admin/ui/operations/ContactPurgePanel.tsx");
const operations = read("src/features/admin/ui/operations/OperationsTab.tsx");
const approvals = read("src/features/admin/ui/security/ApprovalsPanel.tsx");

test("el borrado crea una tombstone sin PII y bloquea reingestas concurrentes", () => {
    assert.match(migration, /create table if not exists cw\.contact_purge_tombstones/i);
    assert.match(migration, /contacts_current_v2_block_purged/i);
    assert.match(migration, /conversations_current_v2_block_purged/i);
    assert.doesNotMatch(
        migration.match(/create table if not exists cw\.contact_purge_tombstones[\s\S]*?\);/i)?.[0] ?? "",
        /\b(name|email|phone|identifier)\b/i,
    );
});

test("la purga cubre Chatwoot local, memoria n8n, calificación, citas y archivos", () => {
    for (const expected of [
        "public.n8n_chat_histories",
        "cw.n8n_chat_histories",
        "public.scheduled_appointments",
        "public.qualification_requests",
        "public.lead_assignments",
        "cw.raw_ingest_v2",
        "cw.reporting_events_v2",
        "cw.conversations_current_v2",
        "cw.contacts_current_v2",
        "lead-request-private",
        "lead-payment-proofs",
    ]) {
        assert.match(migration, new RegExp(expected.replaceAll(".", "\\."), "i"), expected);
    }
});

test("los registros contables finalizados bloquean el borrado operativo", () => {
    assert.match(migration, /status in \('paid', 'partially_paid', 'refunded'\)/i);
    assert.match(migration, /blockedByFinancialRecords/i);
    assert.match(edge, /pagos finalizados o documentos emitidos/i);
    assert.match(panel, /Borrado bloqueado por registros contables/i);
});

test("Chatwoot se elimina antes de ejecutar la transacción local", () => {
    const executor = edge.match(/registerApprovalExecutor\("purge_contact"[\s\S]*?\n\}\);/i)?.[0] ?? "";
    const previewIndex = executor.indexOf('supabase.rpc("preview_contact_purge"');
    const remoteIndex = executor.indexOf("deleteChatwootContact");
    const localIndex = executor.indexOf('supabase.rpc("purge_contact_data"');
    assert.ok(previewIndex >= 0 && previewIndex < remoteIndex, "debe repetir la guarda financiera antes del DELETE remoto");
    assert.ok(remoteIndex >= 0, "falta DELETE remoto");
    assert.ok(localIndex > remoteIndex, "la purga local debe ocurrir después de Chatwoot");
    assert.match(edge, /response\.status === 404[\s\S]*alreadyMissing: true/i);
});

test("la solicitud exige confirmación exacta, MFA y aprobación N3", () => {
    assert.match(edge, /confirmation !== `BORRAR \$\{chatwootContactId\}`/i);
    assert.match(edge, /requireVerifiedStepUp[\s\S]*actionType: "purge_contact"/i);
    assert.match(edge, /createApprovalRequest[\s\S]*actionType: "purge_contact"[\s\S]*riskLevel: "N3"/i);
    assert.match(approvals, /"purge_contact"/i);
});

test("el módulo vive únicamente en Operación del portal interno", () => {
    assert.match(operations, /TabsTrigger value="contact-purge">Borrado de contactos/i);
    assert.match(operations, /hasInternalCapability\(internalRoles, "manage_operations"\)/i);
    assert.match(panel, /adminSearchContactPurgeCandidates/i);
    assert.match(panel, /adminPreviewContactPurge/i);
    assert.match(panel, /adminRequestContactPurge/i);
});

