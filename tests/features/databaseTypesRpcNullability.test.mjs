/**
 * `database.types.ts` lleva un parche a mano que hay que conservar al regenerar.
 *
 * Por qué existe: `supabase gen types` NO modela la nulabilidad de los
 * ARGUMENTOS de una función. Deduce required/optional del DEFAULT de la firma
 * SQL y jamás emite `| null`. Pero varios parámetros de
 * `public.register_payment_proof` aceptan NULL de verdad — el cobro recurrente
 * llama sin checkout (ver 20260812130000_recurring_payment_reviews_nullable_checkout)
 * — y tanto `billing-email-webhook` como `payments-onboarding-api` los pasan
 * como `null`.
 *
 * Sin esos `| null`, esas dos funciones acumulan 18 errores de tipado y el
 * ratchet de `npm run check` cae de 19/19 a 17/19. Ya ocurrió una vez: el
 * parche estaba en el archivo pero sin ninguna nota, así que una regeneración
 * rutinaria lo borró sin que nada avisara — el ratchet lo detectó, pero sin
 * explicar por qué ni cómo arreglarlo.
 *
 * La invariante que se protege: los argumentos que el código pasa como null
 * siguen tipados como nullable. Si regeneras el archivo, vuelve a aplicar el
 * parche (el comentario en database.types.ts explica cuál).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const typesPath = path.join(root, "supabase", "functions", "_shared", "database.types.ts");
const types = readFileSync(typesPath, "utf8");

/** El bloque Args de register_payment_proof. */
const readArgsBlock = () => {
    const start = types.indexOf("register_payment_proof: {");
    assert.notEqual(start, -1, "No se encontró register_payment_proof en database.types.ts.");
    const argsStart = types.indexOf("Args: {", start);
    const end = types.indexOf("}", argsStart);
    assert.ok(end > argsStart, "No se pudo delimitar el bloque Args de register_payment_proof.");
    return types.slice(argsStart, end);
};

/**
 * Los argumentos que billing-email-webhook y payments-onboarding-api pasan como
 * `null`. Son exactamente los que rompen el tipado si pierden el `| null`.
 */
const NULLABLE_ARGS = [
    "p_checkout_intent_id",
    "p_organization_id",
    "p_amount_declared_usd",
    "p_transfer_date",
    "p_source_bank",
    "p_transfer_reference",
    "p_comment",
];

test("los argumentos nullables de register_payment_proof conservan el | null", () => {
    const block = readArgsBlock();

    // Guarda anti-vacío: si el anclaje falla y el bloque sale minúsculo, los
    // asserts de abajo no probarían nada.
    assert.ok(
        block.length > 200,
        `El bloque Args salió de ${block.length} caracteres; el anclaje de este test se rompió.`,
    );

    const perdidos = NULLABLE_ARGS.filter(
        (arg) => !new RegExp(`${arg}\\??:\\s*[^\\n]*\\|\\s*null`).test(block),
    );

    assert.deepEqual(
        perdidos,
        [],
        "Estos argumentos perdieron su `| null` en database.types.ts:\n"
        + `${perdidos.map((arg) => `  - ${arg}`).join("\n")}\n`
        + "Los pasa `null` el código real, así que sin el `| null` billing-email-webhook y "
        + "payments-onboarding-api dejan de tipar y el ratchet cae de 19/19 a 17/19.\n"
        + "Pasa casi siempre por regenerar el archivo con `supabase gen types`, que no sabe "
        + "que los argumentos pueden ser null: vuelve a aplicar el parche a mano.",
    );
});

test("el parche está documentado dentro del propio archivo generado", () => {
    // La causa de que se perdiera la primera vez fue justamente que no había
    // ninguna nota: quien regeneró no tenía forma de saber que existía.
    assert.match(
        types,
        /CONSERVAR AL REGENERAR/,
        "database.types.ts perdió la nota que avisa del parche a mano. Sin ella, la próxima "
        + "regeneración volverá a borrarlo a ciegas.",
    );
});
