/**
 * Simplia dentro de un negocio actúa como el administrador que elige, también en la configuración inicial
 * (decisión del dueño, 2026-12-27; docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md).
 *
 *   1. Toda acción de `onboarding-bre-api` está clasificada: auditada (escribe y la pide una persona) o no, con motivo.
 *   2. La auditoría corre DESPUÉS de responder y nunca bloquea; a nombre de quién, solo un administrador activo.
 *   3. Cada acción auditada tiene su nombre en español en Actividad.
 *   4. «Ver onboarding» muestra a Simplia «Volver al portal» y «a nombre de», con o sin «Entrar como administrador».
 *   5. «Entrar como administrador» ya no pasa por el portal después del código 2FA, y confirma el reto en una sola
 *      petición.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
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

const audit = jiti("../../supabase/functions/_shared/onboarding-audit.ts");
const { ORGANIZATION_ACTION_LABELS } = jiti("../../src/domain/audit/organizationActionLabels.ts");
const api = read("supabase/functions/onboarding-bre-api/index.ts");

const handledActions = new Set([
    ...[...api.matchAll(/action === "([a-z_]+)"/g)].map((match) => match[1]),
    ...[...api.matchAll(/"((?:claim|complete|fail|update|register|submit|get)_(?:worker|catalog|discovered)[a-z_]*)"/g)].map((match) => match[1]),
]);

test("toda acción de onboarding-bre-api está clasificada, una sola vez", () => {
    const audited = audit.ONBOARDING_AUDITED_ACTIONS;
    const unaudited = audit.ONBOARDING_UNAUDITED_ACTIONS;
    for (const action of handledActions) {
        const inAudited = audited.has(action);
        const inUnaudited = Object.prototype.hasOwnProperty.call(unaudited, action);
        assert.ok(inAudited !== inUnaudited, `${action}: debe estar en exactamente una lista (auditada o no auditada con motivo)`);
    }
    for (const action of [...audited, ...Object.keys(unaudited)]) {
        assert.ok(handledActions.has(action) || api.includes(`"${action}"`), `${action} ya no existe en la función: quítalo de la lista`);
    }
    for (const [action, reason] of Object.entries(unaudited)) assert.ok(reason.trim().length > 5, `${action} necesita su motivo`);
});

test("las lecturas y el worker no se auditan; lo que guarda una persona sí", () => {
    for (const action of ["get_project", "get_bot_settings", "claim_worker_job", "submit_catalog_chunks"]) {
        assert.equal(audit.ONBOARDING_AUDITED_ACTIONS.has(action), false, action);
    }
    for (const action of ["save_sources", "save_qualifying_flow", "publish_prompt_version", "toggle_bot_enabled", "update_service_hours"]) {
        assert.equal(audit.ONBOARDING_AUDITED_ACTIONS.has(action), true, action);
    }
});

test("cada acción auditada tiene su nombre en español en Actividad", () => {
    for (const action of audit.ONBOARDING_AUDITED_ACTIONS) {
        assert.ok(ORGANIZATION_ACTION_LABELS[action], `${action} sin etiqueta en organizationActionLabels.ts`);
    }
});

test("el resultado sale de la respuesta, igual que auditedAction()", () => {
    assert.equal(audit.onboardingAuditResult(200), "success");
    assert.equal(audit.onboardingAuditResult(403), "denied");
    assert.equal(audit.onboardingAuditResult(401), "denied");
    assert.equal(audit.onboardingAuditResult(400), "failure");
    assert.equal(audit.onboardingAuditResult(500), "failure");
});

test("la función registra después de responder, sin bloquear, y solo a nombre de un administrador activo", () => {
    assert.match(api, /const response = await handleOnboardingRequest\(req, trail\);\s*await recordOnboardingAction\(trail, response\);\s*return response;/);
    assert.match(api, /trail\.actor = \{[\s\S]{0,300}actingForHeader: req\.headers\.get\(ACTING_FOR_HEADER\)/);
    const recorder = api.slice(api.indexOf("const recordOnboardingAction"), api.indexOf("serve(async (req) =>"));
    assert.match(recorder, /actor\.role === "platform_admin" \? parseActingForHeader/, "solo Simplia manda «a nombre de»");
    assert.match(recorder, /\.in\("role", \[\.\.\.ACTING_FOR_ROLES\]\)/, "solo un administrador activo");
    assert.match(recorder, /catch \(error\) \{\s*console\.error\(/, "una falla al auditar nunca tumba la acción");
    assert.match(api, /organizationId: project\.organization_id \?\? null/, "el proyecto dice de qué negocio es");
});

test("el negocio de la fila sale del proyecto ya autorizado, nunca del projectId del cuerpo (Codex, PR #156)", () => {
    const recorder = api.slice(api.indexOf("const recordOnboardingAction"), api.indexOf("serve(async (req) =>"));
    assert.doesNotMatch(recorder, /from\("projects"\)/, "el registro no busca el proyecto por su cuenta");
    assert.match(recorder, /const project = trail\.project \?\? null;/);
    assert.match(recorder, /: \(actor\.hasOwnOrganization \? actor\.activeOrganizationId : null\);/,
        "sin proyecto autorizado, el negocio propio (o el de la vista); Simplia sin vista no registra");
    const actorBlock = api.slice(api.indexOf("trail.actor = {"), api.indexOf("};", api.indexOf("trail.actor = {")));
    assert.doesNotMatch(actorBlock, /body/, "nada del cuerpo de la petición entra al registro");
    const access = api.slice(api.indexOf("const assertProjectAccess = async"), api.indexOf("const getProjectDto = async"));
    const membership = access.indexOf('assert(membership, "No tienes acceso a este proyecto.", 403);');
    const set = access.indexOf("trail.project = {");
    assert.ok(membership > 0 && set > membership, "el proyecto se anota después de comprobar el acceso");
});

test("«Ver onboarding»: Simplia ve «Volver al portal» y «a nombre de», con o sin «Entrar como administrador»", () => {
    const bar = read("src/features/onboarding-bre/ui/OnboardingAdminBar.tsx");
    const wizard = read("src/features/onboarding-bre/ui/ProjectWizard.tsx");
    assert.match(wizard, /<OnboardingAdminBar organizationId=\{project\.organizationId \?\? null\} \/>/);
    assert.doesNotMatch(wizard, /AdminViewBanner/, "la banda de la app ya no va en el onboarding");
    assert.match(bar, /const isSimplia = role === "platform_admin";/, "sale por el rol, no por la vista armada");
    assert.match(bar, /<ActingForMemberSelect organizationId=\{organizationId\} \/>/);
    assert.match(bar, /Volver al portal/);
    assert.match(bar, /exitAdminView\(\);\s*\/\/[^\n]*\n\s*navigate\("\/admin", \{ replace: true \}\);/);
    assert.match(bar, /setOnboardingAdminScope\(organizationId\);\s*return \(\) => setOnboardingAdminScope\(null\);/);
});

test("«Entrar como administrador»: cerrar el 2FA después de verificar no vuelve al portal", () => {
    const view = read("src/features/admin/ui/AdminOrgDashboardView.tsx");
    const { leaveOnDialogClose } = jiti("../../src/features/admin/model/viewAsEntry.ts");
    assert.equal(leaveOnDialogClose(false, false), true, "Cancelar sigue volviendo al portal");
    assert.equal(leaveOnDialogClose(false, true), false, "después de verificar se está entrando: no vuelve");
    assert.equal(leaveOnDialogClose(true, false), false);
    assert.match(view, /onOpenChange=\{\(open\) => \{ if \(leaveOnDialogClose\(open, verifiedRef\.current\)\) navigate\("\/admin"/);
    assert.match(view, /verifiedRef\.current = true;\s*setArming\(true\);/);
    assert.match(view, /preloadCustomerApp\(\);/, "la app del negocio se descarga mientras se escribe el código");
});

test("«Entrar como administrador»: el reto 2FA se confirma dentro de log_view_as_access (una petición menos)", () => {
    const view = read("src/features/admin/ui/AdminOrgDashboardView.tsx");
    const dialog = read("src/features/admin/ui/security/StepUpDialog.tsx");
    const server = read("supabase/functions/internal-admin-api/index.ts");
    assert.match(view, /deferConfirmation\s/);
    assert.match(view, /logViewAsAccess\(organizationId, challengeId, \{ confirmStepUp: true \}\)/);
    assert.match(dialog, /if \(!deferConfirmation\) await confirmStepUpChallenge\(challengeId\);/);
    const branch = server.slice(server.indexOf('if (action === "log_view_as_access")'), server.indexOf('if (action === "request_break_glass_access")'));
    assert.match(branch, /if \(body\.confirmStepUp === true\) \{\s*await confirmStepUpChallenge\(supabase, ctx, \{ challengeId: stepUpChallengeId \}\);\s*\}\s*await requireVerifiedStepUp\(/,
        "confirma con las mismas comprobaciones y después exige y consume el reto como siempre");
    const router = read("src/app/AppRouter.tsx");
    assert.match(router, /const DashboardLayout = lazy\(loadDashboardLayout\);/, "la ruta usa el mismo cargador que la precarga");
    assert.match(router, /const CustomerAppShell = lazy\(loadCustomerAppShell\);/);
});
