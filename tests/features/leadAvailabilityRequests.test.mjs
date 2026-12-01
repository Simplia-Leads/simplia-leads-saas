/**
 * Apagarse con aprobación y reparto de los leads (decisión del dueño, 2026-12-01, migración 20261201160000 +
 * Edge Function lead-availability-api).
 *
 * Lo que se protege:
 *   1. Un asesor ya no se marca Ausente solo: la RPC lo rechaza y la solicitud va a los administradores.
 *   2. El servidor valida el reparto (las cantidades suman el total, nadie se recibe a sí mismo) y lo hace todo en una
 *      transacción: si el plan no cuadra, ningún lead se mueve y el asesor sigue disponible.
 *   3. Todo lo nuevo es de service_role: el navegador no puede aprobar su propia solicitud llamando a la RPC.
 *   4. Quién aprueba es la misma lista que «ve todo» en Conversaciones.
 *   5. La función acepta «Entrar como administrador» (si no, Simplia recibiría 401 mirando un negocio).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");

const MIGRATION = "supabase/migrations/20261201160000_lead_availability_requests.sql";
const sql = stripComments(read(MIGRATION));
const fn = read("supabase/functions/lead-availability-api/index.ts");

/** El cuerpo de una función de la migración, hasta su cierre ($$ o $function$). */
const body = (name) => {
    const start = sql.indexOf(`create or replace function public.${name}(`);
    assert.ok(start >= 0, `falta public.${name}`);
    const ends = ["$$;", "$function$;"].map((marker) => sql.indexOf(marker, start)).filter((index) => index > start);
    return sql.slice(start, Math.min(...ends));
};

test("el asesor ya no puede apagarse solo; prenderse sigue siendo directo", () => {
    const rpc = body("set_my_lead_availability");
    assert.match(rpc, /if not p_available then\s+raise exception/);
    assert.match(rpc, /envía la solicitud a un administrador/);
    // Prenderse cierra la solicitud que quedara abierta.
    assert.match(rpc, /set status = 'cancelled'/);
});

test("el servidor valida el reparto antes de mover nada", () => {
    const approve = body("approve_lead_availability_request");
    assert.match(approve, /v_request\.status <> 'pending'/);
    assert.match(approve, /if v_sum <> v_total then/);
    assert.match(approve, /No se le pueden pasar los leads a la misma persona/);
    assert.match(approve, /Un asesor aparece dos veces/);
    assert.match(approve, /assigned_by = 'transfer'/);
    assert.match(approve, /set available = false/);
    // Primero a quien cubre el producto del lead (salvo en aleatorio).
    assert.match(approve, /p\.product_value = v_lead\.product_value/);
});

test("todo lo nuevo es de service_role", () => {
    for (const signature of [
        "lead_advisor_attend_conversations(uuid, uuid)",
        "lead_redistribution_preview(uuid, uuid)",
        "approve_lead_availability_request(uuid, jsonb, uuid, text)",
    ]) {
        assert.ok(sql.includes(`revoke all on function public.${signature} from public, anon, authenticated;`), signature);
        assert.ok(sql.includes(`grant execute on function public.${signature} to service_role;`), signature);
    }
    assert.match(sql, /revoke all on table public\.lead_availability_requests from anon, authenticated;/);
    assert.match(sql, /lead_availability_requests_one_pending[\s\S]*?where status = 'pending'/);
});

test("los leads a repartir son la bandeja del asesor, sin la Cola de Trabajo Diaria", () => {
    const leads = body("lead_advisor_attend_conversations");
    assert.match(leads, /la\.status = 'open'/);
    assert.match(leads, /la\.assigned_by = 'admin' or not exists/);
    assert.match(leads, /array\['seguimiento_humano'\]/);
});

test("aprueba la misma gente que «ve todo» en Conversaciones", () => {
    assert.match(fn, /const MANAGER_ROLES = \["company_owner", "company_admin", "project_admin"\];/);
    const scope = read("supabase/migrations/20261201150000_lead_history_and_attend_scope.sql");
    assert.match(scope, /array\['company_owner', 'company_admin', 'project_admin'\]::public\.app_role\[\]/);
    // Una acción de administrador nunca corre sin comprobarlo.
    const managerGate = fn.indexOf("if (!caller.isManager) return forbidden();");
    assert.ok(managerGate > 0);
    for (const action of ["list_pending", "preview", "approve", "reject"]) {
        assert.ok(fn.indexOf(`action === "${action}"`) > managerGate, `${action} va después del candado de administrador`);
    }
});

test("la función acepta «Entrar como administrador»", () => {
    const client = read("src/lib/supabase.ts");
    const start = client.indexOf("const ADMIN_VIEW_EDGE_FUNCTIONS");
    assert.match(client.slice(start, client.indexOf("];", start)), /"lead-availability-api"/);
    assert.match(fn, /x-admin-view-organization/);
    assert.match(fn, /resolveRequestOrganization\(/);
});

test("el correo a los administradores dice quién, cuántos leads y lleva a Conversaciones", () => {
    const { buildAvailabilityRequestEmail, availabilityRequestLink } = jiti("../../supabase/functions/_shared/availability-request-email.ts");
    const email = buildAvailabilityRequestEmail({
        businessName: "Test 3", advisorName: "Paolo", note: "Vacaciones <del 5 al 12>", pendingLeads: 7,
        dashboardUrl: "https://simplialeads.com/",
    });
    assert.equal(availabilityRequestLink("https://simplialeads.com/"), "https://simplialeads.com/?tab=chats&view=atender");
    assert.equal(email.link, "https://simplialeads.com/?tab=chats&view=atender");
    assert.match(email.subject, /Paolo pidió dejar de recibir leads – Test 3/);
    assert.match(email.text, /7 leads por atender/);
    assert.match(email.text, /Revisar/);
    assert.match(email.html, /Vacaciones &lt;del 5 al 12&gt;/, "el motivo se escapa");
});
