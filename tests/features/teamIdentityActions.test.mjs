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
    // En pruebas el correo del equipo queda permitido antes de reenviar (staging-team-recipients.ts, 2026-12-23).
    assert.match(resend, /trustStagingTeamEmail\(\{/);
    // El correo sale del registro de Auth, nunca del cuerpo de la petición.
    assert.doesNotMatch(resend, /body\.email/);
    // auditContext se define antes que la acción: sin eso, la acción revienta en tiempo de ejecución.
    assert.ok(inviteFn.indexOf("const auditContext") < inviteFn.indexOf('if (action === "resend_invitation")'));
});

test("el cliente manda la ruta de /reset-password y la pantalla ofrece el botón solo a quien no ha entrado", () => {
    assert.match(teamClient, /action: "resend_invitation", userId, redirectTo: invitationRedirect\(\)/);
    assert.match(teamClient, /accessConfirmed: typeof member\.accessConfirmed === "boolean"/);
    assert.match(teamPage, /member\.accessConfirmed === false && !isSelf \?/);
    assert.match(teamPage, /action="resend_invitation"/);
    assert.match(read("src", "features", "team", "model", "memberSections.ts"), /label: "Reenviar invitación"/);
    assert.match(teamPage, /Aún no entra/);
});

// ── Nombre, correo y contraseña (2026-12-23) ─────────────────────────────────────────────────────────────────────
// Decisiones del dueño (2026-12-22): el administrador cambia el nombre y el correo de la misma persona; el correo no
// cambia hasta que la persona confirma desde el correo nuevo; nadie cambia el correo del propietario salvo él mismo; y
// el administrador le manda el correo para cambiar la contraseña.

const confirmFn = read("supabase", "functions", "member-email-change-confirm", "index.ts");
const emailChange = read("supabase", "functions", "_shared", "member-email-change.ts");

test("el nombre que cambia un administrador deja historia con quién lo cambió y queda en Actividad", () => {
    const rename = actionBlock(inviteFn, "set_member_display_name");
    assert.match(rename, /auditedAction\(auditContext\("update_member_display_name"\)/);
    assert.match(rename, /\.rpc\("set_member_display_name_as"/);
    assert.match(rename, /p_changed_by: profile\.userId/);
    assert.match(rename, /\.eq\("organization_id", profile\.organizationId\)/, "solo alguien del equipo");
    assert.match(rename, /platform_admin/, "nunca una cuenta de Simplia");
    assert.doesNotMatch(rename, /from\("user_profiles"\)\s*\.update/, "no escribe el perfil a mano: así la historia sabe quién fue");
});

test("pedir el cambio de correo: guardas, enlace al correo nuevo y reinvitación si nunca entró", () => {
    const request = actionBlock(inviteFn, "request_member_email_change");
    assert.match(request, /auditedAction\(auditContext\("request_member_email_change"\)/);
    assert.match(request, /normalizeEmailAddress\(body\.email\)/);
    assert.match(request, /targetUserId === profile\.userId/, "el propio correo se cambia en Ajustes → Cuenta");
    assert.match(request, /target\.role === "company_owner"/, "nadie cambia el correo del propietario salvo él");
    assert.match(request, /\.eq\("email", newEmail\)/, "correo ya usado → error claro");
    assert.match(request, /if \(!target\.accessConfirmed\)/);
    assert.match(request, /updateUserById\(targetUserId, \{ email: newEmail \}\)/, "nunca entró: se corrige");
    assert.match(request, /inviteUserByEmail\(newEmail/);
    assert.match(request, /token_hash: tokenHash/, "solo el hash del token");
    assert.doesNotMatch(request, /token_hash: token[,\s]/);
    assert.match(request, /sendEmailChangeLink\(newEmail, token\)/);
    // Ya entró: el correo NO cambia aquí, solo al confirmar.
    const linkPath = request.slice(request.indexOf("newEmailChangeToken"));
    assert.doesNotMatch(linkPath, /updateUserById/, "con cuenta usada, el correo solo cambia al confirmar");
    const loader = inviteFn.slice(inviteFn.indexOf("const loadTeamTarget"), inviteFn.indexOf("const organizationName"));
    assert.match(loader, /\.eq\("organization_id", profile\.organizationId\)/);
    assert.match(loader, /!== "active"/);
    assert.match(loader, /platform_admin/);
});

test("reenviar y cancelar el enlace, y el correo de contraseña", () => {
    const resend = actionBlock(inviteFn, "resend_member_email_change");
    assert.match(resend, /newEmailChangeToken\(\)/, "token nuevo: el anterior deja de servir");
    assert.match(resend, /\.eq\("status", "pending"\)/);
    const cancel = actionBlock(inviteFn, "cancel_member_email_change");
    assert.match(cancel, /cancelPendingEmailChanges\(targetUserId\)/);
    assert.match(inviteFn, /const cancelPendingEmailChanges[\s\S]*?\.eq\("organization_id", profile\.organizationId\)/);

    const reset = actionBlock(inviteFn, "send_member_password_reset");
    assert.match(reset, /auditedAction\(auditContext\("send_member_password_reset"\)/);
    assert.match(reset, /resetPasswordForEmail\(target\.email/, "al correo registrado, nunca a uno del cuerpo");
    assert.doesNotMatch(reset, /body\.email/);
    assert.match(reset, /!target\.accessConfirmed/, "a quien nunca entró se le reenvía la invitación");
});

test("el enlace: token aleatorio con hash, 48 horas y una página que pide confirmar", () => {
    assert.match(emailChange, /crypto\.getRandomValues\(new Uint8Array\(32\)\)/);
    assert.match(emailChange, /crypto\.subtle\.digest\("SHA-256"/);
    assert.match(emailChange, /MEMBER_EMAIL_CHANGE_TTL_HOURS = 48/);
    assert.match(emailChange, /\/confirmar-correo\?token=/);
});

test("la confirmación pública: un GET nunca cambia nada; un solo uso; vence; avisa al correo viejo", () => {
    const get = confirmFn.slice(confirmFn.indexOf('if (req.method === "GET")'), confirmFn.indexOf('if (req.method !== "POST")'));
    assert.match(get, /Response\.redirect/);
    assert.doesNotMatch(get, /updateUserById|\.update\(/, "un GET (los escáneres de enlaces) no confirma");
    assert.match(confirmFn, /\.eq\("token_hash", await hashEmailChangeToken\(token\)\)/);
    assert.match(confirmFn, /isEmailChangeExpired\(change\.expires_at\)/);
    assert.match(confirmFn, /cleanText\(member\?\.status\) !== "active"/, "quien ya no tiene acceso no cambia nada");
    // Se reclama (pending → confirmed) ANTES de tocar Auth: dos clics no cambian el correo dos veces.
    const claim = confirmFn.indexOf('.update({ status: "confirmed"');
    const auth = confirmFn.indexOf("auth.admin.updateUserById");
    assert.ok(claim > 0 && auth > claim);
    assert.match(confirmFn, /email_confirm: true/);
    assert.match(confirmFn, /to: \[change\.old_email\]/, "el correo viejo recibe el aviso");
    assert.match(confirmFn, /logOrgActionEvent/);
    // Todo correo sale por sendSimpliaEmail, que pasa por guardOutgoingEmail (pruebas solo a permitidos).
    assert.doesNotMatch(confirmFn + emailChange, /sendSesSmtpEmail/);
});

test("la pantalla: editar distingue de «Actualizar contacto», el cambio pendiente se ve y el perfil edita el nombre", () => {
    // Las etiquetas de los botones de la fila viven en el modelo de Equipo (memberSections.ts, 2026-12-23).
    const teamActions = read("src", "features", "team", "model", "memberSections.ts");
    assert.match(teamActions, /Editar nombre y correo/);
    assert.match(teamPage, /action="edit_identity"/);
    assert.match(teamPage, /Cambio de correo pendiente/);
    assert.match(teamPage, /Reenviar enlace/);
    assert.match(teamActions, /label: "Cambiar contraseña"/);
    assert.match(teamActions, /Le llega un correo con un enlace para crear una contraseña nueva/);
    assert.match(teamPage, /action="password_reset"/);
    assert.match(teamPage, /member\.role === 'company_owner'\) return 'El correo del propietario solo lo cambia él mismo/);
    const dialog = read("src", "features", "team", "components", "EditMemberIdentityDialog.tsx");
    assert.match(dialog, /Si otra persona toma su lugar, usa\s+«Actualizar contacto»/);
    assert.match(teamClient, /action: "request_member_email_change"/);
    assert.match(teamClient, /pendingEmailChange: toPendingEmailChange\(member\.pendingEmailChange\)/);

    const account = read("src", "features", "settings", "ui", "sections", "AccountSection.tsx");
    assert.match(account, /setMyDisplayName\(displayName\)/);
    assert.match(account, /!isAdminViewingAs && user\?\.id/, "Simplia en view-as no renombra su propia cuenta desde aquí");
    const router = read("src", "app", "AppRouter.tsx");
    assert.match(router, /path="\/confirmar-correo"/);
});
