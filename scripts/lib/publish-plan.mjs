// Las piezas puras de scripts/publicar.mjs: qué falta subir a un entorno, calculado sin listas a mano.
// Nada aquí lee la red ni escribe; quien llama pasa lo leído (git, la Management API, n8n).
//
// La regla de fondo (pedido del dueño, 2026-12-27): «las cosas que ya se habían hecho ya no se vuelvan a tocar; si es
// que se tocaron, ahí sí». Cada pieza se compara con lo que ya está en el entorno y solo se sube lo que cambió.
import path from "node:path";
import { moduleImports } from "./module-imports.mjs";

export const FUNCTIONS_DIR = "supabase/functions";

/** Entran en el paquete de toda función: si cambian, todas quedan atrasadas. */
export const GLOBAL_FUNCTION_INPUTS = Object.freeze([`${FUNCTIONS_DIR}/deno.lock`]);

/**
 * Los imports de un archivo que existen al correr: sin `import type`, `export type` ni `import("x")` de tipo (se borran
 * al compilar). Un `import { type A }` cuenta, por si acaso: con verbatimModuleSyntax queda como import vacío.
 */
export const runtimeImports = (source, fileName = "index.ts") => moduleImports(source, fileName)
    .filter((entry) => !entry.typeOnly)
    .map((entry) => entry.specifier);

/**
 * Los archivos del repo que entran en el paquete de una función: su index.ts y todo lo que importa al correr, de
 * forma transitiva. Lo remoto (https:, npm:, jsr:) no es del repo. `readText(file)` devuelve el texto o null;
 * `importsCache` guarda los imports de cada archivo entre funciones (los de `_shared` se leen una vez).
 */
export const functionClosure = (slug, readText, importsCache = new Map()) => {
    const seen = new Set();
    const queue = [`${FUNCTIONS_DIR}/${slug}/index.ts`];
    while (queue.length) {
        const file = queue.pop();
        if (seen.has(file)) continue;
        const source = readText(file);
        if (source === null) continue;
        seen.add(file);
        if (!importsCache.has(file)) importsCache.set(file, runtimeImports(source, file));
        for (const specifier of importsCache.get(file)) {
            if (!specifier.startsWith("./") && !specifier.startsWith("../")) continue;
            queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)));
        }
    }
    return [...seen].sort();
};

/**
 * Las funciones que hay que desplegar: las que el entorno no tiene; las que cambian con lo que se publica
 * (`changing`: su paquete difiere entre la rama del entorno y lo que se publica, si no son lo mismo), y aquellas
 * cuyo código, o algo que importan, entró en la rama del entorno después de su último despliegue. `deployed` es
 * slug → updated_at (ms) de la Management API; `lastChange(slug)` devuelve `{ commit, time }` (ms) del último merge
 * de la rama que tocó su paquete, o null. Hasta el 2026-12-27 la lista se armaba a mano, y 13 funciones de pruebas
 * quedaron con un paquete viejo.
 */
export const staleFunctions = ({ slugs, deployed, lastChange, changing = new Set() }) => slugs
    .map((slug) => {
        if (!deployed.has(slug)) return { slug, reason: "nueva" };
        if (changing.has(slug)) return { slug, reason: "cambia con lo que se publica" };
        const change = lastChange(slug);
        if (change && change.time > deployed.get(slug)) {
            return { slug, reason: "cambió", commit: change.commit, changedAt: change.time, deployedAt: deployed.get(slug) };
        }
        return null;
    })
    .filter(Boolean);

/**
 * Lee la salida de scripts/ops/probe-service-caller-auth.mjs (una línea JSON por prueba). `failures`: las líneas que
 * fallaron de verdad, para mostrarlas enteras. `waiting`: las funciones que respondieron 404 y el entorno todavía no
 * tiene (`notDeployed`): en una auditoría no son una falla, se comprueban al desplegarlas. `failed`: cuántas fallaron
 * en total. `complete`: la sonda corrió todas sus pruebas; lo dice su última línea (`done`), que cuenta las mismas que
 * se leyeron. Sin ella se cayó a mitad de camino (un tiempo agotado después de los 404, una llave que no se pudo leer),
 * y lo que no corrió no puede contar como «pasó» (lo señaló Codex en el PR #164).
 */
export const probeVerdict = (output, notDeployed = new Set()) => {
    const results = String(output).split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith("{"))
        .map((line) => {
            try {
                return { line, ...JSON.parse(line) };
            } catch {
                return null;
            }
        })
        .filter(Boolean);
    const checks = results.filter((item) => typeof item.probe === "string");
    const done = results.find((item) => item.done === true);
    const failed = checks.filter((item) => item.ok === false);
    const isWaiting = (item) => item.status === 404 && notDeployed.has(item.name);
    return {
        complete: Boolean(done) && done.checks === checks.length && done.failed === failed.length,
        failed: failed.length,
        failures: failed.filter((item) => !isWaiting(item)).map((item) => item.line),
        waiting: [...new Set(failed.filter(isWaiting).map((item) => item.name))].sort(),
    };
};

/** Las migraciones del repo que el entorno no tiene, y las que tiene sin archivo (una deriva: se detiene). */
export const pendingMigrations = ({ local, remote }) => {
    const applied = new Set(remote);
    const files = new Set(local);
    const pending = [...files].filter((version) => !applied.has(version)).sort();
    const newestApplied = [...applied].sort().at(-1) ?? "";
    return {
        pending,
        unknownRemote: [...applied].filter((version) => !files.has(version)).sort(),
        // Un arreglo urgente dejó en el entorno una migración más nueva que alguna pendiente (ENTORNO_DE_PRUEBAS.md §4, 7).
        needsIncludeAll: pending.some((version) => version < newestApplied),
    };
};

/** Lo que compila la app: si nada de esto cambió entre lo publicado y la rama, la app no se vuelve a publicar. */
export const APP_INPUTS = Object.freeze([
    "src/", "public/", "index.html", "vite.config.ts", "tailwind.config.ts", "postcss.config.js",
    "tsconfig.json", "tsconfig.app.json", "tsconfig.node.json", "package-lock.json", "components.json",
    "scripts/lib/build-environment.mjs",
]);
const APP_INPUTS_BY_ENVIRONMENT = Object.freeze({
    pruebas: [".env.staging", "wrangler.staging.jsonc"],
    produccion: [".env.production", "wrangler.jsonc"],
});

/** De package.json solo cuentan las dependencias y los comandos que compilan; cambiar el de las pruebas no. */
export const packageAffectsApp = (before, after) => {
    const relevant = (pkg) => JSON.stringify({
        dependencies: pkg?.dependencies ?? {},
        devDependencies: pkg?.devDependencies ?? {},
        overrides: pkg?.overrides ?? {},
        type: pkg?.type ?? null,
        build: pkg?.scripts?.build ?? null,
        buildStaging: pkg?.scripts?.["build:staging"] ?? null,
    });
    return relevant(before) !== relevant(after);
};

export const appInputsChanged = ({ changedFiles, environment, packageChanged = false }) => {
    const inputs = [...APP_INPUTS, ...(APP_INPUTS_BY_ENVIRONMENT[environment] ?? [])];
    const touched = changedFiles.filter((file) => inputs.some((input) => (input.endsWith("/") ? file.startsWith(input) : file === input)));
    return packageChanged ? [...touched, "package.json"] : touched;
};

const PATCH_FILE = /^scripts\/n8n_[\w.-]+\.mjs$/;

/**
 * Los parches de citas y reuniones que faltan, en el orden en que se escribieron. `added` son los archivos
 * agregados a la rama después de la versión que está viva (`{ file, time, source }`); solo cuenta lo que exporta
 * `patchWorkflow`. Encadenarlos es lo que describe §14.10 de ENTORNO_DE_PRUEBAS.md.
 */
export const pendingPatchFiles = (added) => added
    .filter(({ file, source }) => PATCH_FILE.test(file) && /export\s+(?:const|function|async function)\s+patchWorkflow\b/.test(source ?? ""))
    .sort((a, b) => a.time - b.time || a.file.localeCompare(b.file))
    .map(({ file }) => file);

/**
 * Desde dónde la cadena de parches da lo versionado: el primer `start` con `reproduces(candidates.slice(start))`.
 * Normalmente 0, la cadena entera; más si un parche ya estaba aplicado (se exportó antes de versionar el script).
 * -1 si ninguno.
 */
export const firstReproducingStart = (candidates, reproduces) => {
    for (let start = 0; start < candidates.length; start += 1) {
        if (reproduces(candidates.slice(start))) return start;
    }
    return -1;
};

/**
 * Agrupa los flujos que necesitan la misma cadena, para desplegarlos juntos. Lo normal es un grupo con citas y
 * reuniones; dos grupos solo si una corrida anterior escribió uno y falló en el otro (cada flujo parte de su versión).
 * `plans`: `[{ key, base, files }]`, en el orden de los flujos.
 */
export const groupWorkflowPlans = (plans) => {
    const groups = new Map();
    for (const plan of plans) {
        const id = plan.files.join("\n");
        if (!groups.has(id)) groups.set(id, { keys: [], bases: [], files: plan.files });
        const group = groups.get(id);
        group.keys.push(plan.key);
        if (!group.bases.includes(plan.base)) group.bases.push(plan.base);
    }
    return [...groups.values()];
};

/** Un módulo que aplica los parches en orden, para pasarlo entero al guardián (`--patch=`). */
export const chainModuleSource = (fileUrls) => {
    if (!fileUrls.length) throw new Error("No hay parches que encadenar.");
    const imports = fileUrls.map((url, index) => `import { patchWorkflow as p${index} } from ${JSON.stringify(url)};`);
    const body = fileUrls.reduce((expression, _url, index) => `p${index}(${expression})`, "workflow");
    return `${imports.join("\n")}\nexport const patchWorkflow = (workflow) => ${body};\n`;
};

// Solo existen en pruebas o tienen un valor de producción en el código: a producción no le faltan.
const NOT_REQUIRED_IN_PRODUCTION = new Set(["EMAIL_ALLOWED_RECIPIENTS", "META_TEST_EVENT_CODE"]);

// Al revés: el plan de pruebas los da por opcionales (`local(false)`) o con valor en el código, pero en producción nada
// los reemplaza y sin ellos la copia de los textos legales a pruebas se apaga sin un error (docs/legal/README.md).
// Faltaron en producción después de la publicación del 2026-12-29, porque esta función no los pedía.
export const REQUIRED_IN_PRODUCTION = Object.freeze(new Set(["LEGAL_SYNC_SECRET", "LEGAL_SYNC_PEER_URL"]));

/**
 * Los secretos que leen las funciones a desplegar y el entorno no tiene (solo nombres). Cuentan los que el código no
 * trae ni pone la plataforma: `generated` y `local` de FUNCTION_SECRET_PLAN. `planFor(name)` lo clasifica. Uno con
 * `fallback` no falta si el entorno tiene ese otro (el código lo lee en su lugar). En producción cuentan además los de
 * REQUIRED_IN_PRODUCTION, sea cual sea su clase en el plan.
 */
export const requiredSecretsMissing = ({ readsByFunction, secretNames, planFor, environment }) => {
    const missing = new Map();
    for (const [slug, names] of readsByFunction) {
        for (const name of names) {
            const plan = planFor(name);
            const requiredHere = environment === "produccion" && REQUIRED_IN_PRODUCTION.has(name);
            if (!requiredHere) {
                if (!plan || !["generated", "local"].includes(plan.source)) continue;
                if (plan.source === "local" && !plan.required) continue;
                if (environment === "produccion" && NOT_REQUIRED_IN_PRODUCTION.has(name)) continue;
            }
            if (secretNames.has(name) || (plan?.fallback && secretNames.has(plan.fallback))) continue;
            missing.set(name, [...(missing.get(name) ?? []), slug]);
        }
    }
    return [...missing].map(([name, slugs]) => ({ name, functions: slugs.sort() })).sort((a, b) => a.name.localeCompare(b.name));
};

/** Los pasos de datos de la subida que faltan en un entorno, en su orden. */
export const pendingDataSteps = (steps, environment) => steps.filter((step) => !step.done?.[environment]);

/** El orden de una publicación (ENTORNO_DE_PRUEBAS.md §4, política 12). */
export const PUBLISH_ORDER = Object.freeze(["migraciones", "funciones", "n8n", "app", "datos", "humo"]);
