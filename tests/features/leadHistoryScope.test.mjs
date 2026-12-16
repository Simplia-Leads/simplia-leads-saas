/**
 * Conversaciones por rol e «Historial de leads» (decisión del dueño, 2026-12-01, migración 20261201150000).
 *
 * Lo que se protege:
 *   1. El asesor solo recibe SUS «Leads por atender» y SU «Historial de leads», y eso lo recorta el SERVIDOR: si el
 *      filtro viviera solo en la pantalla, cualquier asesor vería la bandeja de los demás llamando a la RPC.
 *   2. Cita, venta y «Enviar al historial» sacan al lead de la bandeja y cierran su asignación (hasta entonces una
 *      derivación nunca se cerraba y el asesor quedaba «cargado» para siempre en el reparto).
 *   3. Quién «ve todo» es lo mismo en la base y en la pantalla: si divergieran, un rol vería pastillas que el
 *      servidor le vacía, o al revés.
 *   4. Cada RPC que recibe el encabezado «a nombre de» lo lee de verdad (`lead_acting_for_member`).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const migrationsDir = path.join(root, "supabase", "migrations");
const MIGRATION = "20261201150000_lead_history_and_attend_scope.sql";

const { leadAttendOutcome } = jiti("../../supabase/functions/chatwoot-proxy/leadActions.ts");
const { leadAttendStatus, parseLeadHistoryOutcome, describeLeadToAttend } = jiti("../../src/domain/lead/leadCard.ts");
const { ACTING_FOR_RPCS } = jiti("../../src/lib/adminViewContext.ts");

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

const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");
const sql = stripComments(fs.readFileSync(path.join(migrationsDir, MIGRATION), "utf8"));
const functionBody = (name) => {
    const start = sql.indexOf(`create or replace function public.${name}(`);
    assert.ok(start >= 0, `falta public.${name}`);
    const end = sql.indexOf("$$;", start);
    return sql.slice(start, end);
};

test("la bandeja y el historial se recortan en el servidor para quien no ve todo", () => {
    const attend = functionBody("leads_to_attend");
    assert.match(attend, /v_scope_user := case when public\.lead_attend_sees_everything\(p_organization_id\) then null else auth\.uid\(\) end/);
    assert.match(attend, /v_scope_user is null or la\.assigned_user_id = v_scope_user/);
    const history = functionBody("lead_history");
    assert.match(history, /v_scope_user is null or l\.credited_user_id = v_scope_user/);
});

test("lo que ya salió no vuelve a la bandeja, salvo que entre de nuevo después", () => {
    const attend = functionBody("leads_to_attend");
    assert.match(attend, /from public\.lead_attend_outcomes o/);
    assert.match(attend, /o\.created_at >= greatest\(a\.waiting_since, coalesce\(la\.assigned_at, a\.waiting_since\)\)/);
    // Lo que manda un administrador entra a la bandeja aunque el motor no lo liste.
    assert.match(attend, /assigned_rows as \(/);
});

test("salir al historial cierra la asignación, y solo el servidor puede escribir la salida", () => {
    const close = functionBody("close_lead_to_history");
    assert.match(close, /perform public\.close_lead_assignment\(p_organization_id, v_conversation\)/);
    assert.match(sql, /revoke all on function public\.close_lead_to_history\(uuid, text, text, uuid, uuid, uuid\) from public, anon, authenticated;/);
    assert.match(sql, /revoke all on table public\.lead_attend_outcomes from anon, authenticated;/);
});

test("un asesor solo envía al historial lo suyo y solo un administrador manda leads a un asesor", () => {
    assert.match(functionBody("send_lead_to_history"), /not public\.lead_attend_sees_everything\(p_organization_id\) and v_owner is distinct from v_actor/);
    assert.match(functionBody("assign_lead_to_member"), /if not public\.lead_attend_sees_everything\(p_organization_id\) then/);
});

test("quién ve todo es lo mismo en la base y en la pantalla", () => {
    const sees = functionBody("lead_attend_sees_everything");
    const roles = [...sees.matchAll(/'(company_owner|company_admin|project_admin|operator|marketing|viewer)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(roles, ["company_admin", "company_owner", "project_admin"]);
    assert.match(sees, /check_is_platform_admin\(\)/);
    const hook = fs.readFileSync(path.join(root, "src", "hooks", "useQueueAssignments.ts"), "utf8");
    assert.match(hook, /const seesEverything = isAdmin\(role\) \|\| isAdminViewingAs \|\| role === "project_admin";/);
});

test("cada RPC que recibe «a nombre de» lo lee y valida en la base", () => {
    const files = fs.readdirSync(migrationsDir).sort();
    for (const rpc of ACTING_FOR_RPCS) {
        const schema = rpc === "save_manual_sale_v2" ? "cw" : "public";
        const latest = files.filter((file) =>
            fs.readFileSync(path.join(migrationsDir, file), "utf8").includes(`create or replace function ${schema}.${rpc}(`)).pop();
        assert.ok(latest, `ninguna migración define ${schema}.${rpc}`);
        const source = fs.readFileSync(path.join(migrationsDir, latest), "utf8");
        const start = source.indexOf(`create or replace function ${schema}.${rpc}(`);
        const end = source.indexOf("$$;", start);
        assert.match(source.slice(start, end > start ? end : undefined), /lead_acting_for_member\(p_organization_id\)/,
            `${latest}: ${rpc} recibe el encabezado pero no resuelve el miembro`);
    }
});

test("una cita o una venta registrada por una persona pasa el lead al historial", () => {
    assert.equal(leadAttendOutcome("schedule_human_appointment"), "appointment");
    assert.equal(leadAttendOutcome("register_sale"), "sale");
    assert.equal(leadAttendOutcome("change_lead_stage"), null);
    assert.equal(leadAttendOutcome("reply_to_lead"), null, "responder no lo saca de la bandeja: lo pone Activo");
    const proxy = fs.readFileSync(path.join(root, "supabase", "functions", "chatwoot-proxy", "index.ts"), "utf8");
    assert.match(proxy, /supabase\.rpc\("close_lead_to_history"/);
});

test("Sin responder → Activo en cuanto una persona le responde desde la app", () => {
    assert.equal(leadAttendStatus({ lastHumanReplyAt: null }), "Sin responder");
    assert.equal(leadAttendStatus({ lastHumanReplyAt: "2026-12-01T10:00:00Z" }), "Activo");
});

test("el historial entiende las tres salidas y un lead asignado explica qué hacer", () => {
    assert.equal(parseLeadHistoryOutcome("appointment"), "appointment");
    assert.equal(parseLeadHistoryOutcome("sale"), "sale");
    assert.equal(parseLeadHistoryOutcome("sent_to_history"), "sent_to_history");
    const base = { conversationId: "9", reason: "assigned", priority: 2, waitingSince: "2026-12-01T10:00:00Z", product: null,
        leadName: null, contact: null, missingFields: [], appointmentDate: null, appointmentTime: null, assignedUserName: null,
        lastHumanReplyAt: null };
    assert.match(describeLeadToAttend({ ...base, assignedUserId: null, assignedBy: "auto" }), /mándeselo a un asesor/);
    assert.match(describeLeadToAttend({ ...base, assignedUserId: "u1", assignedBy: "admin" }), /administrador/);
    assert.match(describeLeadToAttend({ ...base, assignedUserId: "u1", assignedBy: "transfer" }), /traspasaron/);
});

// Bandejas y aprobaciones, fase 4 (docs/operacion/BANDEJAS_Y_APROBACIONES.md): se registran aquí porque package.json no se toca.
await import("./leadWorkflowRules.test.mjs");
await import("./leadWorkflowSql.test.mjs");
await import("./leadWorkflowApiGuards.test.mjs");
// Fase 9 (reingreso, campañas de asesor y seguimiento desde el Historial): mismo motivo, package.json no se toca.
await import("./leadReentryAndFollowup.test.mjs");
await import("./followupEnrollmentsSql.test.mjs");
await import("./campaignAdvisorRoutingSql.test.mjs");

// Bandejas y aprobaciones, fase 7 (docs/operacion/BANDEJAS_Y_APROBACIONES.md): importar leads y venta manual con responsable.
await import("./leadBulkRules.test.mjs");
await import("./leadBulkExecutor.test.mjs");
await import("./leadBulkApiGuards.test.mjs");
await import("./leadBulkSql.test.mjs");
