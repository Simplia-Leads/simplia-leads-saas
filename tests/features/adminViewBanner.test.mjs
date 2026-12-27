/**
 * La banda «Viendo la app de {negocio} como administrador de Simplia» + «Volver al portal» (view-as) vive en un
 * solo componente. La configuración inicial (`/configuracion-inicial`) no está dentro de CustomerAppShell, así que
 * antes un platform_admin en el onboarding no veía de qué negocio era ni podía volver al portal (2026-12-15).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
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

const banner = read("src/components/AdminViewBanner.tsx");
const shell = read("src/components/CustomerAppShell.tsx");
const wizard = read("src/features/onboarding-bre/ui/ProjectWizard.tsx");

test("el componente limpia el view-as y vuelve a /admin", () => {
    // `exitAdminView()` suelta el negocio y su cuenta de Chatwoot; lo comparte la barra del onboarding (2026-12-27).
    const context = read("src/lib/adminViewContext.ts");
    assert.match(context, /export const exitAdminView = \(\) => \{\s*setAdminViewTarget\(null\);\s*setChatwootAccountId\(null\);\s*setChatwootBaseUrl\(null\);/);
    assert.match(banner, /exitAdminView\(\);/);
    assert.match(banner, /navigate\('\/admin', \{ replace: true \}\)/, "Atrás no debe devolver a la app del negocio");
    assert.match(banner, /Volver al portal/);
    assert.match(banner, /isAdminViewingAs\)\s*return null/, "sin view-as no pinta nada");
});

test("ProjectWizard monta su propia barra de Simplia, también con «Ver onboarding» (2026-12-27)", () => {
    assert.match(wizard, /import \{ OnboardingAdminBar \} from "@\/features\/onboarding-bre\/ui\/OnboardingAdminBar"/);
    assert.match(wizard, /<OnboardingAdminBar organizationId=\{project\.organizationId \?\? null\} \/>/);
});

test("CustomerAppShell usa el componente y ya no duplica el JSX", () => {
    assert.match(shell, /<AdminViewBanner \/>/);
    assert.ok(!shell.includes("Volver al portal"), "el texto del botón vive solo en AdminViewBanner");
    assert.ok(!shell.includes("handleExitAdminView"));
    assert.ok(!shell.includes("setAdminViewTarget"));
    assert.ok(!shell.includes("ActingForMemberSelect"));
});

// La vista por pestaña y a qué rutas puede entrar Simplia sin ella.
await import("./adminViewSession.test.mjs");
