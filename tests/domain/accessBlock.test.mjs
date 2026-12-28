/**
 * Qué pantalla de bloqueo ve cada persona al entrar (2026-12-28, incidente de Metrovalores).
 *
 * Pedido del dueño: a quien no puede pagar (asesor, marketing, administrador de proyecto, solo lectura) nunca le sale
 * «Ir a checkout» ni un botón de pago: le sale un mensaje simple que dice qué pasa y quién lo resuelve. Solo el
 * propietario, el administrador del negocio y Simplia entrando como administrador ven cómo pagar.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { canPayForBusiness, isAccountAccessBlock, resolveBlockScreen, teamBlockCopy } = jiti("../../src/domain/auth/accessBlock.ts");

const PAYERS = ["company_owner", "company_admin"];
const NON_PAYERS = ["project_admin", "marketing", "operator", "viewer"];
const ORG = "00000000-0000-0000-0000-00000000000a";
const ANY_ROUTE = { isHelp: false, isBilling: false, isSettingsRoot: false, isActivationPlan: false };

const gate = (overrides) => resolveBlockScreen({
    role: "operator",
    isAdminViewingAs: false,
    organizationId: ORG,
    accessState: { status: "active", reason: null },
    subscriptionStatus: "active",
    paymentGateSatisfied: true,
    route: ANY_ROUTE,
    ...overrides,
});

test("solo pagan el propietario, el administrador del negocio y Simplia entrando como administrador", () => {
    for (const role of PAYERS) assert.equal(canPayForBusiness(role, false), true, role);
    for (const role of NON_PAYERS) assert.equal(canPayForBusiness(role, false), false, role);
    assert.equal(canPayForBusiness(null, false), false);
    assert.equal(canPayForBusiness("operator", true), true);
});

test("negocio suspendido: quien paga ve cómo pagar; los demás, el mensaje simple sin pagos", () => {
    const suspended = { subscriptionStatus: "suspended", accessState: { status: "suspended", reason: null } };
    for (const role of PAYERS) {
        assert.deepEqual(gate({ ...suspended, role }), { screen: "suspended", status: "suspended" }, role);
        // Facturación queda abierta para que pueda pagar.
        assert.equal(gate({ ...suspended, role, route: { ...ANY_ROUTE, isBilling: true } }), null, role);
    }
    for (const role of NON_PAYERS) {
        assert.deepEqual(gate({ ...suspended, role }), { screen: "team", reason: "payment_pending" }, role);
        // Ni entrando a Facturación por la URL: el mensaje es el mismo.
        assert.deepEqual(gate({ ...suspended, role, route: { ...ANY_ROUTE, isBilling: true } }), { screen: "team", reason: "payment_pending" }, role);
    }
    // Ayuda siempre abierta, para todos.
    for (const role of [...PAYERS, ...NON_PAYERS]) {
        assert.equal(gate({ ...suspended, role, route: { ...ANY_ROUTE, isHelp: true } }), null, role);
    }
});

test("suscripción cancelada: lo mismo, con su propio mensaje", () => {
    const canceled = { subscriptionStatus: "canceled", accessState: { status: "canceled", reason: null } };
    assert.deepEqual(gate({ ...canceled, role: "company_owner" }), { screen: "suspended", status: "canceled" });
    assert.deepEqual(gate({ ...canceled, role: "marketing" }), { screen: "team", reason: "canceled" });
});

test("prueba gratuita terminada: el checkout solo para quien paga", () => {
    for (const status of ["payment_due", "payment_review"]) {
        const ended = { subscriptionStatus: null, accessState: { status, reason: null } };
        for (const role of PAYERS) {
            assert.deepEqual(gate({ ...ended, role }), { screen: "trial_payment" }, `${role} ${status}`);
            assert.equal(gate({ ...ended, role, route: { ...ANY_ROUTE, isActivationPlan: true } }), null, `${role} ${status}`);
        }
        for (const role of NON_PAYERS) {
            const expected = status === "payment_due" ? "trial_ended" : "payment_review";
            assert.deepEqual(gate({ ...ended, role }), { screen: "team", reason: expected }, `${role} ${status}`);
            assert.deepEqual(gate({ ...ended, role, route: { ...ANY_ROUTE, isActivationPlan: true } }), { screen: "team", reason: expected });
        }
    }
});

test("el caso de Gabriela: acceso desactivado, nunca un pago, para cualquier rol", () => {
    for (const role of [...PAYERS, ...NON_PAYERS]) {
        const block = gate({ role, accessState: { status: "no_access", reason: "member_disabled" }, subscriptionStatus: null, paymentGateSatisfied: false });
        assert.deepEqual(block, { screen: "team", reason: "member_disabled" }, role);
        assert.equal(isAccountAccessBlock(block), true);
    }
    assert.deepEqual(
        gate({ accessState: { status: "no_access", reason: "not_member" }, subscriptionStatus: null }),
        { screen: "team", reason: "no_business" },
    );
    assert.deepEqual(gate({ organizationId: null, accessState: null, paymentGateSatisfied: false }), { screen: "team", reason: "no_business" });
});

test("si no se pudo leer el acceso, se dice eso: nunca «Pago inicial pendiente»", () => {
    const block = gate({ accessState: null, paymentGateSatisfied: false, subscriptionStatus: null });
    assert.deepEqual(block, { screen: "team", reason: "check_failed" });
    assert.equal(isAccountAccessBlock(block), false);
    // Con el pago confirmado y sin estado, la app sigue como antes.
    assert.equal(gate({ accessState: null, paymentGateSatisfied: true }), null);
});

test("un negocio al día no bloquea a nadie", () => {
    for (const role of [...PAYERS, ...NON_PAYERS]) {
        for (const status of ["active", "past_due", "trial_active", "onboarding"]) {
            assert.equal(gate({ role, accessState: { status, reason: null }, subscriptionStatus: status === "past_due" ? "past_due" : "active" }), null, `${role} ${status}`);
        }
    }
});

test("los textos para el equipo dicen quién lo resuelve y nunca mandan a pagar", () => {
    const reasons = ["member_disabled", "no_business", "check_failed", "payment_pending", "canceled", "trial_ended", "payment_review"];
    for (const reason of reasons) {
        const copy = teamBlockCopy(reason, "Metro Ejemplo");
        const text = `${copy.title} ${copy.body} ${copy.retryLabel ?? ""}`;
        assert.ok(copy.title && copy.body, reason);
        assert.doesNotMatch(text, /checkout|Ir a pagar|Pagar ahora|Pago inicial/i, reason);
    }
    const pending = teamBlockCopy("payment_pending", "Metro Ejemplo");
    assert.equal(pending.title, "Metro Ejemplo tiene un pago pendiente");
    assert.match(pending.body, /el propietario o un administrador debe pagarlo en Ajustes → Facturación/);
    assert.match(pending.body, /vuelves a entrar normal/);
    assert.equal(teamBlockCopy("member_disabled", "Metro Ejemplo").title, "Tu acceso a Metro Ejemplo está desactivado");
    // Sin nombre de negocio, la frase sigue siendo correcta.
    assert.equal(teamBlockCopy("payment_pending", null).title, "Tu negocio tiene un pago pendiente");
    assert.equal(teamBlockCopy("canceled", "").title, "La suscripción de tu negocio está cancelada");
});
