/**
 * La política de contraseñas del frontend tiene que coincidir con la del
 * proyecto de Supabase (`password_min_length`).
 *
 * Divergían: el frontend validaba 8 y el servidor exige 12. Una contraseña de
 * 10 pasaba la validación del formulario, GoTrue la rechazaba, y el usuario veía
 * "el enlace pudo haber expirado" — porque el catch tragaba el error real. Se
 * perseguía un problema de enlaces que no existía.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { PASSWORD_MIN_LENGTH, PASSWORD_HINT, validatePassword } =
    jiti("../../src/domain/auth/passwordPolicy.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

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

test("el mínimo es el que exige Supabase", () => {
    // Medido contra la config real del proyecto el 2026-08-25.
    // Si se cambia en Supabase, hay que cambiarlo aquí: no se puede leer desde
    // el cliente sin exponer la API de gestión.
    assert.equal(PASSWORD_MIN_LENGTH, 12);
});

test("rechaza por debajo del mínimo", () => {
    assert.ok(validatePassword("a".repeat(PASSWORD_MIN_LENGTH - 1)));
    assert.equal(validatePassword("a".repeat(PASSWORD_MIN_LENGTH)), null);
});

test("detecta que la confirmación no coincide", () => {
    const larga = "a".repeat(PASSWORD_MIN_LENGTH);
    assert.match(validatePassword(larga, `${larga}b`), /no coinciden/i);
    assert.equal(validatePassword(larga, larga), null);
});

test("sin confirmación solo valida la longitud", () => {
    assert.equal(validatePassword("a".repeat(PASSWORD_MIN_LENGTH)), null);
});

test("la pista que ve el usuario dice el número real", () => {
    assert.ok(PASSWORD_HINT.includes(String(PASSWORD_MIN_LENGTH)));
});

test("ninguna pantalla de contraseña valida un mínimo distinto", () => {
    // El bug original estaba repartido en cuatro sitios con el 8 escrito a mano.
    for (const relativo of [
        "src/pages/ResetPassword.tsx",
        "src/pages/Register.tsx",
        "src/features/settings/ui/sections/AccountSection.tsx",
    ]) {
        const source = readFileSync(path.join(root, relativo), "utf8");
        assert.ok(
            !/length\s*<\s*8\b/.test(source),
            `${relativo} sigue validando 8 caracteres a mano`,
        );
        assert.ok(
            !/minLength=\{8\}/.test(source),
            `${relativo} sigue con minLength={8}`,
        );
        assert.ok(
            /PASSWORD_MIN_LENGTH|validatePassword/.test(source),
            `${relativo} no usa la política compartida`,
        );
    }
});
