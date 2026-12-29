/**
 * Cableado del arreglo del incidente de Metrovalores (2026-12-28,
 * docs/operacion/INCIDENTE_MIEMBRO_REINVITADO_SIN_ACCESO_2026-12-28.md): la regla pura está en
 * tests/domain/accessBlock.test.mjs y el SQL en tests/features/memberReinviteAccess.test.mjs. Aquí se fija que la app
 * y la función de invitar la usan.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");

test("«Pago inicial pendiente» ya no existe: ninguna pantalla lo adivina", () => {
    assert.equal(existsSync(fileURLToPath(new URL("../../src/pages/PaymentRequired.tsx", import.meta.url))), false);
    const route = read("src/components/ProtectedRoute.tsx");
    assert.doesNotMatch(route, /PaymentRequired\b(?<!TrialPaymentRequired)/);
    assert.match(route, /resolveBlockScreen\(/);
});

test("las pantallas con pagos solo salen de las ramas de quien paga", () => {
    const route = read("src/components/ProtectedRoute.tsx");
    assert.match(route, /if \(block\?\.screen === 'suspended'\) \{\n\s*return <SubscriptionSuspended status=\{block\.status\} \/>;/);
    assert.match(route, /if \(block\?\.screen === 'trial_payment' && accessState\) \{\n\s*return <TrialPaymentRequired accessState=\{accessState\} \/>;/);
    assert.equal((route.match(/<SubscriptionSuspended /g) ?? []).length, 1);
    assert.equal((route.match(/<TrialPaymentRequired /g) ?? []).length, 1);
});

test("la pantalla del equipo no tiene enlaces ni botones de pago", () => {
    // Sin comentarios: el que explica la pantalla nombra el checkout para decir que no lo tiene.
    const page = read("src/pages/TeamAccessBlocked.tsx").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(page, /checkout|facturacion|elegir-plan|<Link|href=/i);
    assert.match(page, /Cerrar sesión/);
    assert.match(page, /teamBlockCopy\(/);
});

test("invitar o actualizar contacto con un correo que ya tiene cuenta se decide antes de enviar nada", () => {
    const source = read("supabase/functions/invite-organization-member/index.ts");
    const section = (action) => {
        const start = source.indexOf(`if (action === "${action}")`);
        assert.ok(start > 0, action);
        const next = source.indexOf("if (action === ", start + 20);
        return source.slice(start, next > 0 ? next : undefined);
    };

    const invite = section("invite");
    const lookup = invite.indexOf("findExistingAccount(");
    assert.ok(lookup > 0, "invitar busca la cuenta");
    assert.ok(lookup < invite.indexOf(".upsert("), "antes de crear la invitación");
    assert.ok(invite.indexOf('rpc("accept_member_invitation"') < invite.indexOf("inviteUserByEmail("), "devuelve el acceso antes del correo");
    assert.match(invite, /Esa persona ya es parte de tu equipo\./);
    assert.match(invite, /ACCOUNT_IN_ANOTHER_BUSINESS/);

    const replace = section("replace_member");
    assert.ok(replace.indexOf("findExistingAccount(") > 0);
    assert.ok(replace.indexOf("findExistingAccount(") < replace.indexOf(".upsert("), "antes de crear la invitación");
    assert.match(replace, /usa «Cambiar nombre»/);
});

test("la app vuelve a leer el acceso una vez si se aceptó una invitación al entrar", () => {
    const auth = read("src/context/AuthContext.tsx");
    assert.match(auth, /if \(batch\[4\]\?\.invitationAccepted\) \{[\s\S]*?batch = await readAccess\(\);/);
});

test("Equipo explica qué pasó cuando el correo ya tenía cuenta", () => {
    const team = read("src/pages/Team.tsx");
    assert.match(team, /ya tenía cuenta: le devolvimos el acceso/);
});
