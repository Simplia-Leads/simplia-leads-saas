import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

const migration = read("supabase/migrations/20261022160000_admin_contact_purge.sql");
const scopedMigration = read("supabase/migrations/20261022163000_scope_contact_purge_to_admin_view.sql");
const edge = read("supabase/functions/organization-integrations-api/index.ts");
const panel = read("src/features/admin/ui/operations/ContactPurgePanel.tsx");
const operations = read("src/features/admin/ui/operations/OperationsTab.tsx");
const shell = read("src/components/CustomerAppShell.tsx");
const router = read("src/app/AppRouter.tsx");
const page = read("src/features/admin/ui/AdminContactPurgePage.tsx");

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
    const executor = edge.match(/const executeContactPurge =[\s\S]*?registerApprovalExecutor\("purge_contact"/i)?.[0] ?? "";
    const previewIndex = executor.indexOf('supabase.rpc("preview_contact_purge"');
    const remoteIndex = executor.indexOf("deleteChatwootContact");
    const localIndex = executor.indexOf('supabase.rpc("purge_contact_data"');
    assert.ok(previewIndex >= 0 && previewIndex < remoteIndex, "debe repetir la guarda financiera antes del DELETE remoto");
    assert.ok(remoteIndex >= 0, "falta DELETE remoto");
    assert.ok(localIndex > remoteIndex, "la purga local debe ocurrir después de Chatwoot");
    assert.match(edge, /response\.status === 404[\s\S]*alreadyMissing: true/i);
});

test("el borrado directo exige confirmación exacta y MFA sin aprobación de otra persona", () => {
    assert.match(edge, /confirmation !== `BORRAR \$\{chatwootContactId\}`/i);
    assert.match(edge, /requireVerifiedStepUp[\s\S]*actionType: "purge_contact"/i);
    const directAction = edge.match(/if \(action === "admin_execute_contact_purge"\)[\s\S]*?if \(action === "admin_list_trials"\)/i)?.[0] ?? "";
    assert.match(directAction, /executeContactPurge/i);
    assert.doesNotMatch(directAction, /createApprovalRequest/i);
    assert.match(panel, /Después de verificar el MFA[\s\S]*se eliminarán de inmediato/i);
    assert.doesNotMatch(panel, /aprobación de otra persona|Solicitar borrado/i);
});

test("el módulo vive dentro del negocio abierto con Entrar como administrador", () => {
    assert.doesNotMatch(operations, /ContactPurgePanel|contact-purge|Borrado de contactos/i);
    assert.match(shell, /Herramientas de Simplia/i);
    assert.match(shell, /\/administracion\/contactos/i);
    assert.match(router, /path="\/administracion\/contactos"/i);
    assert.match(page, /role !== "platform_admin" \|\| !isAdminViewingAs \|\| !canPurge/i);
    assert.match(panel, /adminSearchContactPurgeCandidates/i);
    assert.match(panel, /adminPreviewContactPurge/i);
    assert.match(panel, /adminExecuteContactPurge/i);
});

test("listado y acciones se aíslan al negocio activo del view-as", () => {
    assert.match(edge, /!adminViewOrganizationId \|\| profile\.organizationId !== adminViewOrganizationId/i);
    assert.match(edge, /p_organization_id: profile\.organizationId/i);
    assert.doesNotMatch(
        edge.match(/if \(action === "admin_preview_contact_purge"\)[\s\S]*?if \(action === "admin_execute_contact_purge"\)/i)?.[0] ?? "",
        /body\.organizationId/i,
    );
    assert.match(scopedMigration, /where c\.organization_id = p_organization_id/i);
});

test("muestra recientes por páginas y la ficha del lead sin historial de mensajes", () => {
    assert.match(scopedMigration, /p_offset integer default 0/i);
    assert.match(scopedMigration, /last_activity_at_chatwoot[\s\S]*desc nulls last/i);
    assert.match(scopedMigration, /get_contact_purge_profile/i);
    assert.doesNotMatch(scopedMigration.match(/get_contact_purge_profile[\s\S]*?\$\$;/i)?.[0] ?? "", /cw\.messages_v2/i);
    assert.match(panel, /useInfiniteQuery/i);
    assert.match(panel, /IntersectionObserver/i);
    assert.match(panel, /Se cargan 20 por página al desplazarte/i);
    assert.match(panel, /Sin historial de mensajes/i);
});


test("una venta manual (id negativo, nunca estuvo en Chatwoot) también se puede borrar", () => {
    // Hasta el 2026-12-23 el id se normalizaba como cuenta (> 0) y la SQL rechazaba todo id <= 0: la ficha de
    // una venta manual respondía «El contacto de destino es inválido».
    for (const action of ["admin_preview_contact_purge", "admin_execute_contact_purge"]) {
        const block = edge.match(new RegExp(`if \\(action === "${action}"\\)[\\s\\S]*?const chatwootContactId = (\\w+)\\(`, "i"));
        assert.equal(block?.[1], "normalizeContactId", `${action} debe aceptar ids negativos`);
    }
    const executor = edge.match(/const executeContactPurge =[\s\S]*?registerApprovalExecutor\("purge_contact"/i)?.[0] ?? "";
    assert.match(executor, /normalizeContactId\(payload\.chatwootContactId\)/i);
    assert.match(executor, /contactId > 0 \? await deleteChatwootContact\(access, contactId\) : \{ alreadyMissing: true \}/i);
    assert.match(edge, /const normalizeContactId = [\s\S]*?numeric !== 0/i);
});
