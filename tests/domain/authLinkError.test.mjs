/**
 * Un enlace de invitación o de cambio de contraseña que no sirve debe decirlo y ofrecer uno nuevo.
 *
 * Incidente del 2026-12-23 (Metrovalores): tres personas invitadas abrieron el enlace después de 1 hora
 * (`mailer_otp_exp = 3600` en producción). Supabase las devolvió a /reset-password con
 * `#error=access_denied&error_code=otp_expired`, y la página se quedaba para siempre en «Validando enlace...»:
 * no leía el error, solo esperaba una sesión que nunca iba a llegar.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { AUTH_LINK_PROBLEM_COPY, classifyAuthLinkError, readAuthLinkError } = jiti("../../src/domain/auth/authLinkError.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const page = readFileSync(path.join(root, "src/pages/ResetPassword.tsx"), "utf8");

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

// Forma real de `AuthImplicitGrantRedirectError` de @supabase/auth-js (message = error_description, details = {error, code}).
const supabaseError = (description, error, code) => Object.assign(new Error(description), { name: "AuthImplicitGrantRedirectError", details: { error, code } });

test("un enlace vencido (otp_expired) se clasifica como vencido", () => {
    const parsed = readAuthLinkError(supabaseError("Email link is invalid or has expired", "access_denied", "otp_expired"));
    assert.deepEqual(parsed, { code: "otp_expired", error: "access_denied", description: "Email link is invalid or has expired" });
    assert.equal(classifyAuthLinkError(parsed), "expired");
});

test("sin código pero con la descripción de vencido, también es vencido", () => {
    assert.equal(classifyAuthLinkError(readAuthLinkError(supabaseError("Email link is invalid or has expired", "access_denied", ""))), "expired");
});

test("otro error del enlace es «inválido»", () => {
    assert.equal(classifyAuthLinkError(readAuthLinkError(supabaseError("Error in URL with unspecified error_description", "unspecified_error", "unspecified_code"))), "invalid");
});

test("sin error (initialize devolvió null) y sin sesión es «sin enlace»", () => {
    assert.equal(readAuthLinkError(null), null);
    assert.equal(readAuthLinkError(undefined), null);
    assert.equal(readAuthLinkError({}), null);
    assert.equal(classifyAuthLinkError(null), "missing");
});

test("cada caso tiene título y texto, y ninguno promete una duración fija del enlace", () => {
    for (const problem of ["expired", "invalid", "missing"]) {
        const copy = AUTH_LINK_PROBLEM_COPY[problem];
        assert.ok(copy?.title && copy?.body, problem);
        // La duración es un ajuste del proyecto (`mailer_otp_exp`): escrita aquí, mentiría al cambiarlo.
        assert.doesNotMatch(`${copy.title} ${copy.body}`, /\d+\s*(hora|minuto)/i, problem);
    }
});

test("la página lee el error del enlace con initialize() y no se queda esperando una sesión", () => {
    assert.match(page, /supabase\.auth\.initialize\(\)/, "debe leer el resultado del canje del enlace");
    assert.match(page, /readAuthLinkError\(/);
    assert.match(page, /classifyAuthLinkError\(/);
    assert.match(page, /AUTH_LINK_PROBLEM_COPY\[linkProblem\]/, "debe explicar qué pasó con el enlace");
});

test("desde un enlace que no sirve se puede pedir uno nuevo sin salir de la página", () => {
    assert.match(page, /resetPassword\(newLinkEmail/, "el formulario pide un enlace nuevo por la vía de «¿Olvidaste tu contraseña?»");
    assert.match(page, /Enviarme un enlace nuevo/);
});

test("con error en la URL nunca se muestra el formulario de contraseña, aunque la pestaña tenga otra sesión", () => {
    assert.match(page, /if \(parsed \|\| !session\)/, "un error del enlace gana sobre una sesión previa de la pestaña");
});
