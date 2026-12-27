/**
 * Quién hizo una acción sobre un lead y a nombre de quién cuenta (fase 2 del rediseño, 2026-12-01).
 *
 * Decisiones del dueño que fija este test:
 *   · Toda acción importante sobre un lead queda con nombre.
 *   · Simplia en «Entrar como administrador» no es del equipo: registra a nombre de un miembro, y sin elegirlo
 *     no puede tocar un lead (409). Las lecturas nunca se bloquean.
 *   · Un miembro normal no puede atribuirle una acción a otro.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "src") } });
const { decideLeadActor, parseActingForHeader } = jiti("../../supabase/functions/_shared/lead-actor.ts");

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

const SIMPLIA = "11111111-1111-4111-8111-111111111111";
const PAOLO = "22222222-2222-4222-8222-222222222222";
const base = {
    realUserId: PAOLO,
    isPlatformAdmin: false,
    viewingAs: false,
    actingForHeader: null,
    actingForIsActiveAdmin: false,
    isLeadWrite: true,
};

test("un miembro actúa a su propio nombre", () => {
    assert.deepEqual(decideLeadActor(base), { ok: true, actorUserId: PAOLO, creditedUserId: PAOLO, onBehalfOfUserId: null });
});

test("Simplia mirando el negocio sin elegir miembro no puede tocar un lead (409)", () => {
    const decision = decideLeadActor({ ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true });
    assert.equal(decision.ok, false);
    assert.equal(decision.status, 409);
    assert.match(decision.error, /a nombre de qué miembro/);
});

test("pero sí puede leer sin elegir: las lecturas no se bloquean", () => {
    const decision = decideLeadActor({ ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true, isLeadWrite: false });
    assert.equal(decision.ok, true);
});

test("Simplia a nombre de un miembro activo: cuenta para el miembro y se guardan los dos", () => {
    const decision = decideLeadActor({
        ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true,
        actingForHeader: PAOLO.toUpperCase(), actingForIsActiveAdmin: true,
    });
    assert.deepEqual(decision, { ok: true, actorUserId: SIMPLIA, creditedUserId: PAOLO, onBehalfOfUserId: PAOLO });
});

test("un miembro que no está activo en el negocio no acredita nada (403)", () => {
    const decision = decideLeadActor({
        ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true,
        actingForHeader: PAOLO, actingForIsActiveAdmin: false,
    });
    assert.equal(decision.ok, false);
    assert.equal(decision.status, 403);
});

test("un miembro normal no puede atribuirle una acción a otro (403)", () => {
    const decision = decideLeadActor({ ...base, actingForHeader: SIMPLIA, actingForIsActiveAdmin: true });
    assert.equal(decision.ok, false);
    assert.equal(decision.status, 403);
});

test("un encabezado que no es un uuid se ignora", () => {
    assert.equal(parseActingForHeader("Paolo"), null);
    assert.equal(parseActingForHeader(""), null);
    assert.equal(parseActingForHeader(null), null);
    assert.equal(parseActingForHeader(` ${PAOLO} `), PAOLO);
});

// --- Solo a nombre de un administrador (decisión del dueño, 2026-12-27) -------------------------------------------
import { readFileSync } from "node:fs";
const readRepo = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const { ACTING_FOR_ROLES } = jiti("../../supabase/functions/_shared/lead-actor.ts");
const { isLeadAdminRole } = jiti("../../src/domain/auth/permissions.ts");
const { actingForCandidates, defaultActingFor, isValidActingFor } = jiti("../../src/domain/team/actingFor.ts");

test("Simplia a nombre de un asesor (no administrador): 403 con el motivo", () => {
    const decision = decideLeadActor({
        ...base, realUserId: SIMPLIA, isPlatformAdmin: true, viewingAs: true,
        actingForHeader: PAOLO, actingForIsActiveAdmin: false,
    });
    assert.equal(decision.status, 403);
    assert.match(decision.error, /administrador activo/);
});

test("los roles «a nombre de» del servidor son exactamente los administradores del navegador", () => {
    for (const role of ACTING_FOR_ROLES) assert.equal(isLeadAdminRole(role), true, role);
    for (const role of ["operator", "marketing", "viewer", "platform_admin"]) {
        assert.equal(ACTING_FOR_ROLES.includes(role), false, role);
        assert.equal(isLeadAdminRole(role), false, role);
    }
});

test("las tres funciones que reciben el encabezado solo aceptan a un administrador activo", () => {
    const proxy = readRepo("supabase/functions/chatwoot-proxy/index.ts");
    const onboarding = readRepo("supabase/functions/onboarding-bre-api/index.ts");
    const workflow = readRepo("supabase/functions/lead-workflow-api/index.ts");
    const executor = readRepo("supabase/functions/_shared/lead-workflow-executor.ts");
    for (const [name, source] of [["chatwoot-proxy", proxy], ["onboarding-bre-api", onboarding]]) {
        assert.match(source, /\.in\("role", \[\.\.\.ACTING_FOR_ROLES\]\)/, name);
        assert.match(source, /actingForIsActiveAdmin,/, name);
    }
    assert.match(workflow, /isActiveLeadAdmin\(supabase, caller\.organizationId, actingFor\)/);
    assert.match(executor, /export const isActiveLeadAdmin[\s\S]{0,400}\.in\("role", \[\.\.\.ACTING_FOR_ROLES\]\)/);
});

const member = (userId, role, groupName, status = "active") => ({ userId, role, groupName, displayName: null, email: `${userId}@x.ec`, status });
const TEAM = [
    member("op1", "operator", "Operador 1"),
    member("adm", "company_admin", "Administración"),
    member("own", "company_owner", "Dirección"),
    member("pa", "project_admin", "Asistente"),
    member("old", "company_admin", "Antiguo", "inactive"),
];

test("la lista «a nombre de»: solo administradores activos y el Propietario primero", () => {
    assert.deepEqual(actingForCandidates(TEAM).map((item) => item.userId), ["own", "adm", "pa"]);
});

test("viene elegido el Propietario; sin Propietario, el primer administrador; sin administradores, nadie", () => {
    assert.equal(defaultActingFor(TEAM).userId, "own");
    assert.equal(defaultActingFor(TEAM.filter((item) => item.role !== "company_owner")).userId, "adm");
    assert.equal(defaultActingFor([member("op1", "operator", "Operador 1")]), null);
});

test("lo elegido deja de valer si es un asesor o ya no está activo", () => {
    assert.equal(isValidActingFor(TEAM, "adm"), true);
    assert.equal(isValidActingFor(TEAM, "op1"), false);
    assert.equal(isValidActingFor(TEAM, "old"), false);
    assert.equal(isValidActingFor(TEAM, null), false);
});
