/**
 * `database.types.ts` lleva parches a mano que hay que conservar al regenerar.
 *
 * Por qué existe: `supabase gen types` NO modela la nulabilidad de los
 * ARGUMENTOS de una función. Deduce required/optional del DEFAULT de la firma
 * SQL y jamás emite `| null`. Pero varios parámetros de
 * `public.register_payment_proof` aceptan NULL de verdad — el cobro recurrente
 * llama sin checkout (ver 20260812130000_recurring_payment_reviews_nullable_checkout)
 * — y tanto `billing-email-webhook` como `payments-onboarding-api` los pasan
 * como `null`. `public.record_cron_heartbeat` (20260829130000_cron_heartbeat_monitor.sql)
 * tiene el mismo caso: `_shared/cron-heartbeat.ts` pasa `p_error`/`p_result`
 * como `null` en la rama de fallo.
 *
 * Sin esos `| null` el ratchet de `npm run check` cae. Ya ocurrió una vez con
 * register_payment_proof: el parche estaba en el archivo pero sin ninguna
 * nota, así que una regeneración rutinaria lo borró sin que nada avisara — el
 * ratchet lo detectó, pero sin explicar por qué ni cómo arreglarlo. Este test
 * es data-driven (una entrada por función parcheada) justamente para que
 * agregar el próximo parche sea sumar una entrada, no reinventar el test.
 *
 * La invariante que se protege: los argumentos que el código pasa como null
 * siguen tipados como nullable. Si regeneras el archivo, vuelve a aplicar los
 * parches (el comentario "CONSERVAR AL REGENERAR" en database.types.ts explica
 * cada uno).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const typesPath = path.join(root, "supabase", "functions", "_shared", "database.types.ts");
const types = readFileSync(typesPath, "utf8");

/** El bloque Args de una función, ubicado por su nombre literal en el archivo. */
const readArgsBlock = (functionName) => {
    const start = types.indexOf(`${functionName}: {`);
    assert.notEqual(start, -1, `No se encontró ${functionName} en database.types.ts.`);
    const argsStart = types.indexOf("Args: {", start);
    const end = types.indexOf("}", argsStart);
    assert.ok(end > argsStart, `No se pudo delimitar el bloque Args de ${functionName}.`);
    return types.slice(argsStart, end);
};

/**
 * Una entrada por función con argumentos parcheados a mano. `nullableArgs` son
 * los que el código real pasa como `null` — justo los que rompen el tipado si
 * pierden el `| null`.
 */
const PATCHED_FUNCTIONS = [
    {
        functionName: "register_payment_proof",
        nullableArgs: [
            "p_checkout_intent_id",
            "p_organization_id",
            "p_amount_declared_usd",
            "p_transfer_date",
            "p_source_bank",
            "p_transfer_reference",
            "p_comment",
        ],
    },
    {
        functionName: "record_cron_heartbeat",
        nullableArgs: ["p_error", "p_result"],
    },
];

for (const { functionName, nullableArgs } of PATCHED_FUNCTIONS) {
    test(`los argumentos nullables de ${functionName} conservan el | null`, () => {
        const block = readArgsBlock(functionName);

        // Guarda anti-vacío: si el anclaje falla y el bloque sale minúsculo, los
        // asserts de abajo no probarían nada.
        assert.ok(
            block.length > 30,
            `El bloque Args de ${functionName} salió de ${block.length} caracteres; el anclaje de este test se rompió.`,
        );

        const perdidos = nullableArgs.filter(
            (arg) => !new RegExp(`${arg}\\??:\\s*[^\\n]*\\|\\s*null`).test(block),
        );

        assert.deepEqual(
            perdidos,
            [],
            `Estos argumentos de ${functionName} perdieron su \`| null\` en database.types.ts:\n`
            + `${perdidos.map((arg) => `  - ${arg}`).join("\n")}\n`
            + "Pasa casi siempre por regenerar el archivo con `supabase gen types`, que no sabe "
            + "que los argumentos pueden ser null: vuelve a aplicar el parche a mano.",
        );
    });
}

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
