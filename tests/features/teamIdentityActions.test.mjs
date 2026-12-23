/**
 * Equipo: quién entró, reenviar la invitación (2026-12-23).
 *
 * `handle_new_user` da de alta la membresía en el instante en que se invita, así que un invitado que nunca abrió el
 * correo ya figura como miembro activo. En pruebas, la guarda de correos retuvo la invitación de tres operadores
 * cuya dirección no estaba permitida, y después de permitirla no había cómo mandársela otra vez. Esta prueba fija:
 *   - que la lista diga quién no ha entrado (solo `auth.users` lo sabe);
 *   - que reenviar exista en el servidor, se audite, rechace a quien ya entró y avise si pruebas retiene el correo;
 *   - que la pantalla ofrezca el botón solo a quien no ha entrado.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8").replace(/\r\n/g, "\n");

const inviteFn = read("supabase", "functions", "invite-organization-member", "index.ts");
const teamClient = read("src", "infrastructure", "supabase", "TeamClient.ts");
const teamPage = read("src", "pages", "Team.tsx");

const actionBlock = (source, action) => {
    const start = source.indexOf(`if (action === "${action}")`);
    assert.ok(start >= 0, `falta la acción ${action}`);
    const next = source.indexOf("if (action === ", start + 10);
    return source.slice(start, next < 0 ? undefined : next);
};

test("la lista dice quién no ha entrado, leyendo auth.users solo de los activos", () => {
    const list = actionBlock(inviteFn, "list");
    assert.match(list, /auth\.admin\.getUserById/);
    assert.match(list, /email_confirmed_at \|\| data\.user\.last_sign_in_at/);
    assert.match(list, /cleanText\(m\.status\) === "active"/, "solo se pregunta por los activos");
    assert.match(list, /accessConfirmed: accessConfirmedByUser\.get/);
    // Un fallo de Auth no tumba la lista: el dato queda en null.
    assert.match(list, /error \|\| !data\?\.user \? null/);
});

test("reenviar: miembro activo del negocio, nunca a quien ya entró, auditado y con aviso de pruebas", () => {
    const resend = actionBlock(inviteFn, "resend_invitation");
    assert.match(resend, /auditedAction\(auditContext\("resend_member_invitation"\)/);
    assert.match(resend, /\.eq\("organization_id", profile\.organizationId\)\s*\.eq\("user_id", targetUserId\)/);
    assert.match(resend, /!== "active"/);
    assert.match(resend, /email_confirmed_at \|\| authUser\.user\.last_sign_in_at/);
    assert.match(resend, /409/);
    assert.match(resend, /inviteUserByEmail\(email/);
    assert.match(resend, /isRetainedInStaging\(email\)/);
    // El correo sale del registro de Auth, nunca del cuerpo de la petición.
    assert.doesNotMatch(resend, /body\.email/);
    // auditContext se define antes que la acción: sin eso, la acción revienta en tiempo de ejecución.
    assert.ok(inviteFn.indexOf("const auditContext") < inviteFn.indexOf('if (action === "resend_invitation")'));
});

test("el cliente manda la ruta de /reset-password y la pantalla ofrece el botón solo a quien no ha entrado", () => {
    assert.match(teamClient, /action: "resend_invitation", userId, redirectTo: invitationRedirect\(\)/);
    assert.match(teamClient, /accessConfirmed: typeof member\.accessConfirmed === "boolean"/);
    assert.match(teamPage, /member\.accessConfirmed === false && !isSelf \?/);
    assert.match(teamPage, /Reenviar invitación/);
    assert.match(teamPage, /Aún no entra/);
});
