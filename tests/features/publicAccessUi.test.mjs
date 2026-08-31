import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const login = read("src/pages/Login.tsx");
const register = read("src/pages/Register.tsx");
const checkout = read("src/pages/CheckoutPage.tsx");
const router = read("src/app/AppRouter.tsx");
const shell = read("src/shared/ui/public-access/PublicAccessShell.tsx");
const styles = read("src/index.css");
const passwordInput = read("src/shared/ui/forms/PasswordInput.tsx");

const listSourceFiles = (dir) => {
    const root = fileURLToPath(new URL(`../../${dir}`, import.meta.url));
    const walk = (current) => readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
        const path = join(current, entry.name);
        if (entry.isDirectory()) return walk(path);
        return path;
    });
    return walk(root).filter((path) => /\.(tsx?|jsx?)$/.test(path) && statSync(path).isFile());
};

test("login separa contratación y prueba gratuita", () => {
    assert.match(login, /<Link to="\/checkout">Crear cuenta<\/Link>/);
    assert.match(login, /<Link to="\/register"[^>]*>[\s\S]*?Crear tu prueba gratuita/);
    assert.match(login, /Prueba SimpliaLeads Gratis/);
    assert.doesNotMatch(login, /5 días|120 horas/i);
});

test("login expone únicamente el enlace legal real", () => {
    const termsLinks = login.match(/to="\/terminos"/g) ?? [];
    assert.equal(termsLinks.length, 1);
    assert.doesNotMatch(login, /\/privacidad|Política de Privacidad/i);
});

test("registro conserva la explicación de duración de la prueba", () => {
    assert.match(register, /5 días/);
    assert.match(register, /120 horas/);
});

test("todas las rutas públicas conservan sus componentes y parámetros", () => {
    for (const route of [
        "/login",
        "/forgot-password",
        "/reset-password",
        "/checkout",
        "/checkout/status",
        "/checkout/status/:token",
        "/register",
        "/register/:token",
        "/terminos",
    ]) {
        assert.match(router, new RegExp(`path=["']${route.replace(/[/:]/g, "\\$&")}["']`));
    }
});

test("el tema público está encapsulado y conserva la paleta aprobada", () => {
    assert.match(shell, /public-access-theme/);
    assert.match(shell, /BrandWordmark/);
    assert.match(shell, /bg-background/);
    assert.match(styles, /\.public-access-theme/);
    assert.match(styles, /#f5f5f8/i);
    assert.match(styles, /#8f64f4/i);
    assert.match(styles, /\.public-access-theme\s*\{[\s\S]*?isolation:\s*isolate/);
    assert.match(styles, /\.public-access-theme::before\s*\{[\s\S]*?z-index:\s*-1/);
});

test("las superficies públicas usan el tema compartido", () => {
    for (const page of [
        "src/pages/ForgotPassword.tsx",
        "src/pages/ResetPassword.tsx",
        "src/pages/CheckoutPage.tsx",
        "src/pages/CheckoutLookupPage.tsx",
        "src/pages/CheckoutStatusPage.tsx",
        "src/pages/Register.tsx",
        "src/pages/TermsPage.tsx",
    ]) {
        assert.match(read(page), /PublicAccess|public-access-theme/, `${page} debe usar el tema público`);
    }
});

test("las superficies públicas usan contenedores fluidos amplios", () => {
    assert.match(shell, /publicWideContainerClass/);
    assert.match(shell, /max-w-\[1680px\]/);
    assert.match(shell, /publicContentContainerClass/);
    assert.match(shell, /max-w-\[1500px\]/);
    assert.match(login, /publicWideContainerClass/);
    assert.doesNotMatch(login, /max-w-\[1480px\]/);
    assert.match(checkout, /publicWideContainerClass/);
    assert.doesNotMatch(checkout, /max-w-6xl/);
    assert.doesNotMatch(register, /grid max-w-5xl/);
});

test("todos los campos de clave usan el PasswordInput con control de revelar", () => {
    assert.match(passwordInput, /type=\{visible \? "text" : "password"\}/);
    assert.match(passwordInput, /type="button"/);
    assert.match(passwordInput, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/);
    assert.doesNotMatch(passwordInput, /disabled=\{props\.disabled\}/);

    const directPasswordInputs = listSourceFiles("src")
        .filter((path) => !path.endsWith("src/shared/ui/forms/PasswordInput.tsx"))
        .flatMap((path) => {
            const source = readFileSync(path, "utf8");
            return /type=\{?["']password["']\}?/.test(source) ? [path] : [];
        });

    assert.deepEqual(directPasswordInputs, []);
});
