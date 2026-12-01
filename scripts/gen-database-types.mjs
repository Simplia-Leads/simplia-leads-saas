/**
 * Regenera supabase/functions/_shared/database.types.ts y vuelve a aplicar los
 * parches que el generador no sabe hacer.
 *
 * Por qué existe: `supabase gen types` NO modela la nulabilidad de los
 * ARGUMENTOS de una función. Deduce required/optional del DEFAULT de la firma
 * SQL y nunca emite `| null`. Pero varios parámetros de
 * `public.register_payment_proof` aceptan NULL de verdad (el cobro recurrente
 * llama sin checkout, ver 20260812130000) y el código los pasa como `null`.
 *
 * Sin esos `| null`, `billing-email-webhook` y `payments-onboarding-api`
 * acumulan 18 errores y el ratchet de `npm run check` cae de 19/19 a 17/19. Ya
 * pasó dos veces al regenerar el archivo a mano. Este script hace que regenerar
 * sea seguro.
 *
 * Además normaliza el FORMATO (scripts/database-types-normalize.mjs): con `--linked` los tipos los genera la
 * API de Supabase, y el 2026-12-01 empezó a emitir `NonNullable<Json>`, `ComputedFields` y
 * `Args: Record<PropertyKey, never>`, con lo que 12 funciones dejaron de pasar `deno check`. Fijar la versión de
 * la CLI no lo evita, porque el formato lo decide el servidor.
 *
 *   node scripts/gen-database-types.mjs
 *
 * Necesita SUPABASE_ACCESS_TOKEN y el proyecto enlazado (`supabase link`).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findForeignFormat, normalizeGeneratedTypes } from "./database-types-normalize.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "supabase", "functions", "_shared", "database.types.ts");

/**
 * Argumentos que el código pasa como `null`. La clave es el nombre del
 * argumento tal y como lo emite el generador dentro del bloque `Args`.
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

const PATCH_NOTE = `        // PARCHE A MANO — CONSERVAR AL REGENERAR ESTE ARCHIVO.
        //
        // \`supabase gen types\` NO modela la nulabilidad de los ARGUMENTOS de una
        // función: deduce required/optional del DEFAULT de la firma SQL y nunca
        // emite \`| null\`. Pero estos parámetros aceptan NULL de verdad
        // (register_payment_proof se llama con checkout_intent_id nulo en el
        // cobro recurrente, ver 20260812130000), y billing-email-webhook y
        // payments-onboarding-api los pasan como null.
        //
        // Sin estos \`| null\` esas dos funciones vuelven a fallar el chequeo de
        // tipos (18 errores) y el ratchet cae de 19/19 a 17/19.
        // Lo aplica scripts/gen-database-types.mjs y lo vigila
        // tests/features/databaseTypesRpcNullability.test.mjs.
`;

console.log("Regenerando tipos desde el proyecto enlazado…");
// `shell: true` en Windows: sin él, spawn de un `.cmd` falla con EINVAL.
const rawGenerated = execFileSync(
    "npx",
    ["supabase", "gen", "types", "typescript", "--linked", "--schema", "public", "--schema", "bre", "--schema", "cw"],
    {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "inherit"],
        shell: process.platform === "win32",
    },
);

// El formato lo decide el servidor de Supabase, no la CLI: se lleva al formato versionado antes de parchear
// (ver scripts/database-types-normalize.mjs). Una construcción que no sepamos normalizar aborta aquí.
const { text: generated, counts: normalized } = normalizeGeneratedTypes(rawGenerated);
const foreign = findForeignFormat(generated);
if (foreign.length > 0) {
    console.error(
        `El generador emitió construcciones que el formato versionado no tiene: ${foreign.join(", ")}.\n`
        + "Revisa scripts/database-types-normalize.mjs antes de escribir el archivo.",
    );
    process.exit(1);
}
console.log(
    `Formato normalizado: ${normalized.nonNullableJson} NonNullable<Json>, ${normalized.computedFields} ComputedFields, `
    + `${normalized.omitComputed} Omit<Row, ComputedFields>, ${normalized.emptyArgs} Args vacíos.`,
);

if (!generated.includes("register_payment_proof")) {
    console.error("El archivo generado no contiene register_payment_proof: no se escribe nada.");
    process.exit(1);
}

const anchor = "      register_payment_proof: {\n        Args: {\n";
if (!generated.includes(anchor)) {
    console.error(
        "No se encontró el bloque Args de register_payment_proof con la forma esperada.\n"
        + "El generador cambió de formato: revisa este script antes de escribir el archivo.",
    );
    process.exit(1);
}

let patched = generated.replace(anchor, `      register_payment_proof: {\n${PATCH_NOTE}        Args: {\n`);

// Solo dentro del bloque Args de esa función, para no tocar columnas homónimas.
const start = patched.indexOf("      register_payment_proof: {");
const argsStart = patched.indexOf("Args: {", start);
const argsEnd = patched.indexOf("\n        }", argsStart);
let argsBlock = patched.slice(argsStart, argsEnd);

let applied = 0;
for (const arg of NULLABLE_ARGS) {
    // El `(\n|$)` final importa: el último argumento del bloque no lleva salto
    // de línea dentro del trozo recortado, y sin esa alternativa se quedaba sin
    // parchear (el script abortaba con 6 de 7, que es justo lo que debe hacer).
    const pattern = new RegExp(`(\\n\\s+${arg}\\??: )([A-Za-z<>\\[\\]| ]+?)(\\n|$)`, "g");
    argsBlock = argsBlock.replace(pattern, (match, prefix, type, suffix) => {
        if (type.includes("null")) return match;
        applied += 1;
        return `${prefix}${type.trimEnd()} | null${suffix}`;
    });
}

patched = patched.slice(0, argsStart) + argsBlock + patched.slice(argsEnd);

if (applied !== NULLABLE_ARGS.length) {
    console.error(
        `Se esperaban ${NULLABLE_ARGS.length} argumentos parcheados y se aplicaron ${applied}.\n`
        + "La firma de register_payment_proof cambió: revisa NULLABLE_ARGS antes de continuar.",
    );
    process.exit(1);
}

// record_cron_heartbeat: p_error/p_result tienen `default null` real
// (20260829130000_cron_heartbeat_monitor.sql) y _shared/cron-heartbeat.ts los
// pasa como null en la rama de fallo. Sin este parche fallan las 16 funciones
// que dejan latido (encontrado al regenerar el 2026-11-09).
const heartbeatStart = patched.indexOf("      record_cron_heartbeat: {");
const heartbeatEnd = heartbeatStart < 0 ? -1 : patched.indexOf("\n        }", patched.indexOf("Args: {", heartbeatStart));
if (heartbeatStart < 0 || heartbeatEnd < 0) {
    console.error("No se encontró el bloque Args de record_cron_heartbeat: revisa este script.");
    process.exit(1);
}
const heartbeatArgs = patched.slice(heartbeatStart, heartbeatEnd)
    .replace(/(\n\s+p_error\?: )string(\n|$)/, "$1string | null$2")
    .replace(/(\n\s+p_result\?: )Json(\n|$)/, "$1Json | null$2");
if (!heartbeatArgs.includes("p_error?: string | null") || !heartbeatArgs.includes("p_result?: Json | null")) {
    console.error("No se pudo marcar p_error/p_result de record_cron_heartbeat como nullables: revisa este script.");
    process.exit(1);
}
const HEARTBEAT_NOTE = "        // PARCHE A MANO — CONSERVAR AL REGENERAR (lo aplica scripts/gen-database-types.mjs):\n"
    + "        // p_error/p_result tienen `default null` y _shared/cron-heartbeat.ts los pasa como null.\n";
patched = patched.slice(0, heartbeatStart)
    + heartbeatArgs.replace("      record_cron_heartbeat: {\n", `      record_cron_heartbeat: {\n${HEARTBEAT_NOTE}`)
    + patched.slice(heartbeatEnd);

writeFileSync(target, patched, "utf8");
console.log(`Escrito ${path.relative(root, target)} (${applied} argumentos marcados como nullables).`);
console.log("Recuerda: npm run typecheck:functions:full debe seguir dando todas las funciones con chequeo completo.");
