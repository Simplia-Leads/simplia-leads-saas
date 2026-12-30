/**
 * Bandejas y aprobaciones, fase 7: lo que no se ve en una prueba de reglas y rompe en producción sin ruido.
 *   1. `lead-workflow-api` tiene las acciones `manual_sale` e `import_leads`, solo para administradores (2026-12-26):
 *      el administrador ejecuta al momento y el asesor recibe 403. Las solicitudes que ya estaban pendientes las
 *      EJECUTA `decide_approval` con el mismo código, una sola vez y reintentable (idempotente).
 *   2. El navegador ya no escribe ventas ni leads: todo pasa por el cliente de `lead-workflow-api`, y la RPC de venta
 *      manual solo la ejecuta `service_role`.
 *   3. «Importar leads» y la venta manual viven solo en la cabecera del Listado; el asesor los ve con candado.
 *   4. La plantilla de venta manual exige Responsable y el desplegable del formulario lo exige también.
 *   5. La Aprobaciones muestra el detalle de las dos categorías.
 *   6. La migración se aplica sobre una base vacía, no abre tablas y solo `service_role` ejecuta lo nuevo.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const rules = jiti("../../supabase/functions/_shared/lead-workflow-rules.ts");
const model = jiti("../../src/features/approvals/model/approvalsModel.ts");

const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8").replace(/\r\n/g, "\n");
const strip = (sql) => sql.replace(/--[^\n]*/g, "");
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);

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

const api = read("supabase", "functions", "lead-workflow-api", "index.ts");
const MIGRATION = "20261217140000_bulk_leads_import_and_manual_sale.sql";
const sql = strip(read("supabase", "migrations", MIGRATION));

test("la función tiene las dos acciones, solo para administradores: el asesor recibe 403 y no deja solicitud (2026-12-26)", () => {
    assert.match(api, /action === "manual_sale" \|\| action === "import_leads"/);
    const start = api.indexOf('if (action === "manual_sale" || action === "import_leads")');
    const branch = api.slice(start, api.indexOf("// ===== Decidir una solicitud"));
    assert.match(branch, /^if \(action === "manual_sale" \|\| action === "import_leads"\) \{\s*if \(!caller\.isLeadAdmin\) return fail\(403, LEAD_WORK_ADMIN_ONLY\);/);
    assert.doesNotMatch(branch, /lead_approval_requests|mode: "approval"|pidio_aprobacion/, "un asesor ya no guarda la carga para aprobación");
    assert.match(branch, /assertBulkSize\(rawRows\)/);
    assert.match(branch, /mode: "direct"/);
    assert.match(branch, /executeImportRows\(ports, rawRows/);
    assert.match(branch, /executeManualSaleRows\(ports, rawRows\)/);
    // El 403 dice lo mismo que la pantalla junto a los botones con candado.
    const serverText = api.match(/const LEAD_WORK_ADMIN_ONLY = "([^"]+)";/)?.[1];
    const screenText = read("src/features/conversations/components/LockedLeadWorkActions.tsx").match(/LOCKED_LEAD_WORK_HINT\s*=\s*"([^"]+)"/)?.[1];
    assert.ok(serverText && screenText, "los dos textos existen");
    assert.equal(serverText, screenText);
});

test("la RPC de venta manual solo la ejecuta el servidor: una sesión de asesor no se salta el 403 (2026-12-26)", () => {
    const revoke = strip(read("supabase", "migrations", "20261226120000_manual_sale_rpc_service_only.sql"));
    assert.match(revoke, /revoke execute on function cw\.save_manual_sale_v2\([\s\S]*?\) from authenticated, anon, public;/);
    assert.match(revoke, /grant execute on function cw\.save_manual_sale_v2\([\s\S]*?\) to service_role;/);
    // Ninguna migración posterior se lo vuelve a dar a `authenticated`.
    const later = fs.readdirSync(path.join(root, "supabase", "migrations")).filter((file) => file > "20261226120000");
    for (const file of later) {
        assert.doesNotMatch(strip(read("supabase", "migrations", file)), /save_manual_sale_v2[\s\S]{0,300}to authenticated/, file);
    }
});

test("decide_approval ejecuta las cargas: una vez, con el mismo código y reintentable", () => {
    const start = api.indexOf("isBulkType(type)");
    assert.ok(start > 0, "decide_approval tiene su rama de cargas");
    const branch = api.slice(start, start + 6500);
    assert.match(branch, /settle\("approved", reason\)/, "se marca aprobada con una actualización condicional (una sola vez)");
    assert.match(branch, /executeImportRows\(ports, bulkRows/);
    assert.match(branch, /executeManualSaleRows\(ports, bulkRows\)/);
    assert.match(branch, /hasRetryableFailure\(outcomes\)/);
    assert.match(branch, /revertToPending\(\)/, "un fallo técnico la devuelve a pendiente");
    assert.match(branch, /creditedUserId: requesterId/, "se le cuenta al asesor que la pidió");
    assert.match(branch, /buildBulkResultRecord\(outcomes\)/, "el resultado queda guardado en la solicitud");
});

test("una solicitud de carga no caduca por lead: se revalida como válida", () => {
    for (const type of ["manual_sale", "import_leads"]) {
        assert.ok(rules.APPROVAL_TYPES.includes(type), type);
        const snapshot = { labels: [], enHistorial: false, ownerUserId: null, historyOpen: false, historyExitLabel: null };
        const result = rules.revalidateApproval(type, { ownerAtRequest: null }, snapshot);
        assert.equal(result.valid, true, type);
    }
});

test("la lista de solicitudes trae el detalle de las cargas y los nombres de los responsables", () => {
    assert.match(api, /bulk:/);
    assert.match(api, /BULK_PREVIEW_ROWS/);
    assert.match(api, /responsibleNames/);
});

test("el navegador no escribe ventas ni leads: ni supabase.from ni la RPC de venta manual", () => {
    const files = [...walk("src/features/manual-sale"), ...walk("src/features/import")].filter((file) => /\.(ts|tsx)$/.test(file));
    for (const file of files) {
        const source = read(file);
        assert.ok(!/supabase\s*\.\s*(from|rpc|schema)\(/.test(source), `${file}: sin supabase.from/rpc`);
        assert.ok(!/save_manual_sale_v2/.test(source), `${file}: la RPC solo la llama el servidor`);
        assert.ok(!/from ['"]@\/lib\/supabase['"]/.test(source), `${file}: no importa el cliente de Supabase`);
    }
    assert.match(read("src/features/manual-sale/infrastructure/ManualSaleRepository.ts"), /leadWorkflowClient\.submitManualSales/);
    assert.match(read("src/features/import/infrastructure/LeadImportRepository.ts"), /leadWorkflowClient\.submitLeadImport/);
    const client = read("src/infrastructure/supabase/LeadWorkflowClient.ts");
    assert.match(client, /action: ['"]manual_sale['"]/);
    assert.match(client, /action: ['"]import_leads['"]/);
});

test("«Importar leads» y la venta manual viven solo en el Listado de Conversaciones; el asesor los ve con candado", () => {
    assert.ok(!/LeadImportWizard|features\/import/.test(read("src/features/reporting/components/ReportingLayer.tsx")));
    for (const gone of [
        "src/features/import/components/LeadImportWizard",
        "src/features/import/hooks/useLeadImportWizard.ts",
        "src/features/import/infrastructure/importPersistence.ts",
        "src/features/import/model/importMapper.ts",
        "src/features/import/model/importRowBuilders.ts",
    ]) assert.ok(!fs.existsSync(path.join(root, gone)), `${gone} ya no existe`);
    const layer = read("src/features/conversations/components/ConversationsLayer.tsx");
    assert.match(layer, /<LeadImportDialog /);
    assert.match(layer, /<ManualSaleDialog /);
    assert.match(layer, /const showLeadWorkActions = canRegisterLeadWork\(role, isAdminViewingAs\);/);
    assert.match(layer, /const showLockedLeadWork = showsLockedLeadWork\(role, isAdminViewingAs\);/);
    // Una sola vez, en la cabecera del Listado (dueño, 2026-12-26: «eso se repite»).
    assert.equal(layer.split("<LeadImportDialog ").length - 1, 1);
    assert.equal(layer.split("<ManualSaleDialog ").length - 1, 1);
    assert.match(layer, /view === 'listado' && showLeadWorkActions && \(/);
    assert.match(layer, /view === 'listado' && showLockedLeadWork && <LockedLeadWorkActions \/>/);
    // Seguimiento ya no los repite.
    const queue = read("src/features/followup/components/LeadActionQueue.tsx");
    assert.doesNotMatch(queue, /<ManualSaleDialog |<LeadImportDialog |canRegisterLeadWork/);
    // El asesor ve los dos botones desactivados y a quién pedírselo.
    const locked = read("src/features/conversations/components/LockedLeadWorkActions.tsx");
    assert.match(locked, /Importar leads/);
    assert.match(locked, /Registrar venta manual/);
    assert.match(locked, /<Button [^>]*\bdisabled>/, "los botones están desactivados");
    assert.doesNotMatch(locked, /onClick|Dialog/, "no abren nada");
});

test("el diálogo de importar pide asesor, canal en desplegable, y teléfono o correo", () => {
    const dialog = read("src/features/import/components/LeadImportDialog.tsx");
    assert.match(dialog, /<ResponsableSelect/);
    assert.match(dialog, /IMPORT_CHANNELS\.map/);
    assert.match(dialog, /<Select /);
    assert.match(dialog, /teléfono o correo, uno es obligatorio/);
    assert.match(dialog, /useOrganizationMembers/);
    const columns = read("src/features/import/domain/leadImportTypes.ts");
    // La carga masiva ya no trae asesor (2026-12-29): se elige en la pantalla antes de subir; «Un lead» sí lo pide.
    assert.doesNotMatch(columns, /key: "asesor"/);
    assert.match(columns, /key: "canal",[^}]*required: true/);
    assert.ok(!/\bbot\b/i.test(dialog + columns), "la interfaz dice «asistente», nunca «bot»");
});

test("la venta manual pide un responsable del equipo: desplegable en el formulario y columna obligatoria en el Excel", () => {
    const dialog = read("src/features/manual-sale/components/ManualSaleDialog.tsx");
    assert.match(dialog, /<ResponsableSelect/);
    assert.ok(!/placeholder="Ej\. Carlos Asesor"/.test(dialog), "ya no es un campo de texto libre");
    assert.match(dialog, /Responsable <span className="text-destructive">\*<\/span>/);
    const columns = read("src/features/manual-sale/domain/manualSaleBulkTypes.ts");
    assert.match(columns, /key: "responsable",[\s\S]*?required: true/);
});

test("el formulario de una venta ya no admite `responsable` como texto opcional", () => {
    const types = read("src/features/manual-sale/domain/manualSaleTypes.ts");
    assert.match(types, /responsable: string;/);
    assert.ok(!/responsable\?: string/.test(types));
});

test("Aprobaciones describe las cargas: cuántas filas, el total, las personas y el resultado", () => {
    const item = (type, extra = {}) => ({
        type, conversationId: null, leadName: null, leadContact: null, requesterName: "Asesor Uno",
        detail: {},
        bulk: { rowCount: 3, totalAmount: 4500, responsibleNames: ["Asesor Uno", "Asesor Dos"], rows: [], result: null, ...extra },
    });
    const sale = model.describeApprovalRequest(item("manual_sale"));
    assert.match(sale, /3/);
    assert.match(model.approvalLeadTitle(item("manual_sale")), /Venta manual de 3 filas/);
    assert.match(model.approvalLeadTitle(item("import_leads")), /Importación de 3 leads/);
    const imported = model.describeApprovalRequest(item("import_leads"));
    assert.match(imported, /Asesor Uno/);
    const done = item("import_leads", { result: { summary: { created: 2, updated: 0, moved: 1, skipped: 0, invalid: 0, error: 0 }, problems: [] } });
    assert.match(model.describeBulkResult(done), /2 nuevas/);
    assert.equal(model.describeBulkResult(item("manual_sale")), null);
    const many = item("import_leads", { result: { summary: {}, problems: Array.from({ length: 8 }, (_, index) => ({ row: index + 1, status: "skipped", reason: "motivo" })) } });
    const problems = model.describeBulkProblems(many);
    assert.equal(problems.lines.length, 5);
    assert.equal(problems.hidden, 3);
    assert.match(model.describeBulkRow({ name: "Ana Ruiz", amount: 1500, date: "2026-12-05", channel: null, responsibleName: "Asesor Uno" }), /Ana Ruiz · .*Responsable: Asesor Uno/);
});

test("la migración no abre tablas: solo funciones; lo nuevo es de service_role y la venta lo admite", () => {
    assert.ok(!/create table/i.test(sql), "no crea tablas (no hay nada que decidir en clone-plan)");
    assert.ok(!/truncate/i.test(sql), "sin permisos de vaciado");
    assert.match(sql, /revoke all on function public\.lead_workflow_match_candidates\(uuid, text\[\], text\[\]\) from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.lead_workflow_match_candidates\(uuid, text\[\], text\[\]\) to service_role;/);
    assert.match(sql, /coalesce\(auth\.role\(\), ''\) = 'service_role' or public\.can_access_organization_data\(p_organization_id\)/);
    assert.match(sql, /lead_acting_for_member\(p_organization_id\)/, "la venta sigue resolviendo «a nombre de» en la base");
    assert.match(sql, /'\^-\?\[0-9\]\+\$'/, "el Historial une también las conversaciones de id negativo");
    assert.ok(!/https?:\/\//.test(sql), "sin direcciones fijas de un proyecto");
});

test("el prefijo de la migración es único y posterior a las de la fase anterior", () => {
    const files = fs.readdirSync(path.join(root, "supabase", "migrations")).filter((file) => file.endsWith(".sql"));
    const prefix = MIGRATION.slice(0, 14);
    assert.equal(files.filter((file) => file.startsWith(prefix)).length, 1);
    // Solo las de las fases 4 y 5 (20261216…) van antes: esta migración redefine `lead_history` y `save_manual_sale_v2`
    // y es la única de la fase 7. Las de la fase 9 (20261217200000 en adelante) no tocan esas funciones.
    const previous = files.filter((file) => file.startsWith("20261216")).sort().pop();
    assert.ok(previous < MIGRATION, `${previous} debe ir antes`);
});
